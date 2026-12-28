using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;

namespace Leviathan.Patching
{
    /// <summary>A stretch of a file, and where its compressed bytes lie in the download.</summary>
    public sealed class Piece
    {
        public string Hash;
        public int Length;
        public long PackedAt;
        /// <summary>Equal to Length when the piece is stored as it is.</summary>
        public int PackedLength;
    }

    public sealed class GameFile
    {
        public string Path;
        public long Length;
        public List<Piece> Pieces = new List<Piece>();
    }

    /// <summary>One version of the game: its files, cut into pieces that are named by their contents.</summary>
    public sealed class Manifest
    {
        const string Header = "leviathan-skies 1";

        /// <summary>Also the name of the folder the version is installed in.</summary>
        public string Id;
        /// <summary>For people.</summary>
        public string Name;
        /// <summary>The file beside the manifest that holds the compressed pieces.</summary>
        public string Pack;
        public string Start;
        public string LauncherHash;
        public List<GameFile> Files = new List<GameFile>();

        public void Save(string path)
        {
            using (var writer = new StreamWriter(new GZipStream(File.Create(path), CompressionLevel.Optimal), new UTF8Encoding(false)) { NewLine = "\n" })
            {
                writer.WriteLine(Header);
                foreach (var line in new[] { Id, Name, Pack, Start, LauncherHash }) writer.WriteLine(line);
                foreach (var file in Files)
                {
                    writer.WriteLine("file " + file.Path);
                    foreach (var p in file.Pieces) writer.WriteLine(FormattableString.Invariant($"{p.Hash} {p.Length} {p.PackedAt} {p.PackedLength}"));
                }
            }
        }

        public static Manifest Load(string path)
        {
            using (var file = File.OpenRead(path)) return Load(file);
        }

        public static Manifest Load(Stream packed)
        {
            using (var reader = new StreamReader(new GZipStream(packed, CompressionMode.Decompress), Encoding.UTF8))
            {
                if (reader.ReadLine() != Header) throw new InvalidDataException("This launcher can't read the list of game files.");
                var m = new Manifest { Id = Safe(reader.ReadLine()), Name = reader.ReadLine(), Pack = Safe(reader.ReadLine()), Start = Safe(reader.ReadLine()), LauncherHash = reader.ReadLine() };
                GameFile file = null;
                for (string line; (line = reader.ReadLine()) != null;)
                {
                    if (line.StartsWith("file ", StringComparison.Ordinal))
                    {
                        m.Files.Add(file = new GameFile { Path = Safe(line.Substring(5)) });
                        continue;
                    }
                    var part = line.Split(' ');
                    var piece = new Piece
                    {
                        Hash = part[0],
                        Length = int.Parse(part[1], CultureInfo.InvariantCulture),
                        PackedAt = long.Parse(part[2], CultureInfo.InvariantCulture),
                        PackedLength = int.Parse(part[3], CultureInfo.InvariantCulture),
                    };
                    file.Pieces.Add(piece);
                    file.Length += piece.Length;
                }
                return m;
            }
        }

        /// <summary>Refuses names that would lead out of the game's folder.</summary>
        static string Safe(string path)
        {
            if (string.IsNullOrEmpty(path) || path.IndexOfAny(new[] { '\\', ':' }) >= 0 || path[0] == '/' || Array.IndexOf(path.Split('/'), "..") >= 0)
                throw new InvalidDataException("Bad file name in the list of game files: " + path);
            return path;
        }

        public static string HashOf(byte[] bytes, int length)
        {
#if NETFRAMEWORK
            using (var sha = new SHA256Cng())
#else
            using (var sha = SHA256.Create())
#endif
                return BitConverter.ToString(sha.ComputeHash(bytes, 0, length)).Replace("-", "").ToLowerInvariant();
        }
    }
}
