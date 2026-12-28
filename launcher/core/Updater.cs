using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading;
using System.Threading.Tasks;

namespace Leviathan.Patching
{
    /// <summary>
    /// Keeps the game in a folder up to date. A new version is put together beside the installed one, from the pieces
    /// the installed one already has and a download of the rest. It only becomes the installed one when it is complete,
    /// so stopping halfway never breaks the game, and the next try carries on from there.
    /// </summary>
    public sealed class Updater
    {
        public const string ManifestName = "game.manifest";
        public const string LauncherName = "LeviathanSkies-Launcher.exe";
        static readonly TimeSpan Patience = TimeSpan.FromSeconds(30);

        readonly string home, games, currentFile;
        readonly Uri from;
        readonly HttpClient http;

        /// <summary>What is happening, and how far along it is from 0 to 1, or less than 0 if that isn't known.</summary>
        public Action<string, double> Report = (text, share) => { };
        /// <summary>Bytes downloaded by the last Install.</summary>
        public long Downloaded { get; private set; }
        public Manifest Installed { get; private set; }

        public Updater(string home, string from)
        {
            this.home = home;
            games = Path.Combine(home, "game");
            currentFile = Path.Combine(home, "current.txt");
            this.from = new Uri(from.TrimEnd('/') + "/");
            http = new HttpClient { Timeout = Patience };
            http.DefaultRequestHeaders.UserAgent.ParseAdd("LeviathanSkies-Launcher");
            Directory.CreateDirectory(games);
            try
            {
                Installed = Manifest.Load(ManifestOf(File.ReadAllText(currentFile).Trim()));
                if (!File.Exists(GameExe)) Installed = null;
            }
            catch (Exception e) when (e is IOException || e is InvalidDataException || e is UnauthorizedAccessException) { }
        }

        public string GameExe => Path.Combine(FolderOf(Installed), Installed.Start);

        string FolderOf(Manifest m) => Path.Combine(games, m.Id);
        string ManifestOf(string id) => Path.Combine(games, id + ".manifest");

        public Manifest Newest()
        {
            Report("Looking for updates", -1);
            return Retry(() =>
            {
                using (var answer = Ask(ManifestName, null))
                using (var body = new MemoryStream(ReadAll(answer))) return Manifest.Load(body);
            });
        }

        /// <summary>True if this version is installed and none of its files is missing or cut short.</summary>
        public bool UpToDate(Manifest newest) => Installed != null && Installed.Id == newest.Id && newest.Files.All(f =>
        {
            var info = new FileInfo(Path.Combine(FolderOf(newest), f.Path));
            return info.Exists && info.Length == f.Length;
        });

        sealed class Spot
        {
            public string File;
            public long At;
        }

        public void Install(Manifest next)
        {
            Downloaded = 0;
            var folder = FolderOf(next);
            var verb = Installed == null ? "Installing" : "Updating";
            RemoveOthers(next);

            // Where the installed version keeps each piece.
            var have = new Dictionary<string, Spot>();
            if (Installed != null)
                foreach (var file in Installed.Files)
                {
                    long at = 0;
                    foreach (var piece in file.Pieces)
                    {
                        have[piece.Hash] = new Spot { File = Path.Combine(FolderOf(Installed), file.Path), At = at };
                        at += piece.Length;
                    }
                }

            // Fill in everything that is already here. What remains has to be downloaded.
            var missing = new Dictionary<string, Piece>();
            var wanted = new Dictionary<string, List<Spot>>();
            long total = Math.Max(1, next.Files.Sum(f => f.Length)), done = 0;
            using (var old = new OpenFiles(FileAccess.Read))
                foreach (var file in next.Files)
                {
                    var path = Path.Combine(folder, file.Path);
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    var info = new FileInfo(path);
                    var begun = info.Exists && info.Length == file.Length;
                    using (var target = new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.Read))
                    {
                        target.SetLength(file.Length);
                        long at = 0;
                        foreach (var piece in file.Pieces)
                        {
                            if (!begun || Read(target, at, piece) == null)
                            {
                                var bytes = have.TryGetValue(piece.Hash, out var spot) && File.Exists(spot.File) ? Read(old.Get(spot.File), spot.At, piece) : null;
                                if (bytes != null) Write(target, at, bytes);
                                else
                                {
                                    missing[piece.Hash] = piece;
                                    if (!wanted.TryGetValue(piece.Hash, out var spots)) wanted[piece.Hash] = spots = new List<Spot>();
                                    spots.Add(new Spot { File = path, At = at });
                                }
                            }
                            at += piece.Length;
                            done += piece.Length;
                        }
                    }
                    Report(verb + ": checking files", (double)done / total);
                }

            Download(next, missing, wanted, verb);

            next.Save(ManifestOf(next.Id));
            File.WriteAllText(currentFile + ".new", next.Id);
            if (File.Exists(currentFile)) File.Replace(currentFile + ".new", currentFile, null);
            else File.Move(currentFile + ".new", currentFile);
            Installed = next;
            RemoveOthers(next);
        }

        void Download(Manifest next, Dictionary<string, Piece> missing, Dictionary<string, List<Spot>> wanted, string verb)
        {
            var total = missing.Values.Sum(p => (long)p.PackedLength);
            void Tell() => Report(verb + ": " + Size(Downloaded) + " of " + Size(total), total == 0 ? 1 : (double)Downloaded / total);
            using (var targets = new OpenFiles(FileAccess.Write))
                while (missing.Count > 0)
                {
                    Tell();
                    Retry(() =>
                    {
                        // One request for each run of pieces that lie next to each other. A retry only asks for what is still missing.
                        var pieces = missing.Values.OrderBy(p => p.PackedAt).ToList();
                        var count = 1;
                        while (count < pieces.Count && pieces[count].PackedAt == pieces[count - 1].PackedAt + pieces[count - 1].PackedLength) count++;
                        var last = pieces[count - 1];
                        var range = new RangeHeaderValue(pieces[0].PackedAt, last.PackedAt + last.PackedLength - 1);
                        using (var answer = Ask(next.Pack, range))
                        using (var body = Wait(answer.Content.ReadAsStreamAsync()))
                            foreach (var piece in pieces.Take(count))
                            {
                                var bytes = Unpack(ReadExactly(body, piece.PackedLength), piece);
                                foreach (var spot in wanted[piece.Hash]) Write(targets.Get(spot.File), spot.At, bytes);
                                missing.Remove(piece.Hash);
                                Downloaded += piece.PackedLength;
                                Tell();
                            }
                        return true;
                    }, () => Downloaded);
                }
        }

        /// <summary>Puts the newest launcher in the game's folder. It is used from the next start.</summary>
        public void UpdateLauncher(Manifest newest, string installedAs, string running)
        {
            string Hash(string path)
            {
                if (!File.Exists(path)) return null;
                var there = File.ReadAllBytes(path);
                return Manifest.HashOf(there, there.Length);
            }
            if (Hash(installedAs) == newest.LauncherHash) return;
            // Written byte by byte: a copy would keep the mark that makes Windows ask about downloaded programs.
            var bytes = Hash(running) == newest.LauncherHash ? File.ReadAllBytes(running) : Retry(() =>
            {
                using (var answer = Ask(LauncherName, null)) return ReadAll(answer);
            });
            if (Manifest.HashOf(bytes, bytes.Length) != newest.LauncherHash) return; // A newer one is being published right now.
            Replace(installedAs, bytes);
        }

        /// <summary>Windows lets a running program be renamed, but not overwritten.</summary>
        public static void Replace(string path, byte[] bytes)
        {
            File.WriteAllBytes(path + ".new", bytes);
            if (File.Exists(path))
            {
                File.Delete(path + ".old");
                File.Move(path, path + ".old");
            }
            File.Move(path + ".new", path);
        }

        void RemoveOthers(Manifest next)
        {
            var keep = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { next.Id, next.Id + ".manifest" };
            if (Installed != null) keep.UnionWith(new[] { Installed.Id, Installed.Id + ".manifest" });
            foreach (var entry in Directory.GetFileSystemEntries(games))
            {
                if (keep.Contains(Path.GetFileName(entry))) continue;
                try
                {
                    if (Directory.Exists(entry))
                    {
                        // Windows refuses to rename the folder of a running game. Deleting would take away the files it hasn't opened yet.
                        var gone = Path.Combine(games, "removed-" + Guid.NewGuid().ToString("N"));
                        Directory.Move(entry, gone);
                        Directory.Delete(gone, true);
                    }
                    else File.Delete(entry);
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { } // Still running. It goes the next time.
            }
        }

        static byte[] Read(FileStream file, long at, Piece piece)
        {
            if (at + piece.Length > file.Length) return null;
            file.Position = at;
            var bytes = ReadExactly(file, piece.Length);
            return Manifest.HashOf(bytes, bytes.Length) == piece.Hash ? bytes : null;
        }

        static void Write(FileStream file, long at, byte[] bytes)
        {
            file.Position = at;
            file.Write(bytes, 0, bytes.Length);
        }

        static byte[] Unpack(byte[] packed, Piece piece)
        {
            var bytes = packed;
            if (piece.PackedLength != piece.Length)
                using (var inflate = new DeflateStream(new MemoryStream(packed), CompressionMode.Decompress)) bytes = ReadExactly(inflate, piece.Length);
            if (Manifest.HashOf(bytes, bytes.Length) != piece.Hash) throw new IOException("Part of the download arrived damaged.");
            return bytes;
        }

        HttpResponseMessage Ask(string name, RangeHeaderValue range)
        {
            var request = new HttpRequestMessage(HttpMethod.Get, new Uri(from, name));
            if (range != null) request.Headers.Range = range;
            var answer = Wait(http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead));
            if (answer.StatusCode == (range == null ? HttpStatusCode.OK : HttpStatusCode.PartialContent)) return answer;
            using (answer) throw new IOException("The download server answered " + (int)answer.StatusCode + " for " + name + ".");
        }

        static byte[] ReadAll(HttpResponseMessage answer)
        {
            using (var body = Wait(answer.Content.ReadAsStreamAsync()))
            using (var all = new MemoryStream())
            {
                var buffer = new byte[1 << 16];
                for (int n; (n = Wait(body.ReadAsync(buffer, 0, buffer.Length))) > 0;) all.Write(buffer, 0, n);
                return all.ToArray();
            }
        }

        static byte[] ReadExactly(Stream stream, int length)
        {
            var bytes = new byte[length];
            for (var at = 0; at < length;)
            {
                // A file answers at once, so only a stalled download can run out of time.
                var n = stream is FileStream ? stream.Read(bytes, at, length - at) : Wait(stream.ReadAsync(bytes, at, length - at));
                if (n == 0) throw new IOException("The download broke off.");
                at += n;
            }
            return bytes;
        }

        static T Wait<T>(Task<T> task)
        {
            try
            {
                if (!task.Wait(Patience)) throw new IOException("The download server stopped answering.");
                return task.Result;
            }
            catch (AggregateException e)
            {
                throw new IOException("No connection to the download server.", e.GetBaseException());
            }
        }

        /// <summary>Gives up after four tries in a row that got nothing further.</summary>
        static T Retry<T>(Func<T> work, Func<long> progress = null)
        {
            for (var tries = 1; ; tries++)
            {
                var before = progress?.Invoke() ?? 0;
                try { return work(); }
                catch (Exception e) when (e is IOException || e is InvalidDataException)
                {
                    // A full disk or a locked file doesn't get better by asking the server again.
                    if (e is IOException && e.HResult != new IOException().HResult) throw;
                    if ((progress?.Invoke() ?? 0) > before) tries = 1;
                    else if (tries == 4) throw;
                    Thread.Sleep(tries * 1000);
                }
            }
        }

        static string Size(long bytes) => bytes < 10_000_000 ? (bytes / 1e6).ToString("0.0") + " MB" : (bytes / 1e6).ToString("0") + " MB";

        sealed class OpenFiles : IDisposable
        {
            readonly FileAccess access;
            readonly Dictionary<string, FileStream> open = new Dictionary<string, FileStream>();
            public OpenFiles(FileAccess access) { this.access = access; }
            public FileStream Get(string path)
            {
                if (!open.TryGetValue(path, out var file)) open[path] = file = new FileStream(path, FileMode.Open, access, FileShare.ReadWrite);
                return file;
            }
            public void Dispose()
            {
                foreach (var file in open.Values) file.Dispose();
            }
        }
    }
}
