using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;

namespace Leviathan.Patching;

/// <summary>Turns a build of the game into what the launcher downloads: a manifest, and one file with all the pieces.</summary>
public static class Packer
{
    const int Smallest = 16 << 10, Largest = 256 << 10;
    /// <summary>A cut comes on average this many bytes after the smallest size. Must be a power of two.</summary>
    const ulong Spacing = 64 << 10;

    public static Manifest Pack(string folder, string start, string launcher, string output, string id, string name)
    {
        Directory.CreateDirectory(output);
        var launcherBytes = File.ReadAllBytes(launcher);
        var made = new Manifest { Id = id, Name = name, Pack = $"game-{id}.pack", Start = start, LauncherHash = Manifest.HashOf(launcherBytes, launcherBytes.Length) };
        var known = new Dictionary<string, Piece>();
        using (var pack = File.Create(Path.Combine(output, made.Pack)))
            foreach (var path in Directory.GetFiles(folder, "*", SearchOption.AllDirectories).Order(StringComparer.Ordinal))
            {
                var file = new GameFile { Path = Path.GetRelativePath(folder, path).Replace('\\', '/') };
                made.Files.Add(file);
                var all = File.ReadAllBytes(path);
                var fresh = new List<(Piece Piece, int At)>();
                for (var at = 0; at < all.Length;)
                {
                    var length = NextCut(all.AsSpan(at));
                    var hash = Manifest.HashOf(all.AsSpan(at, length).ToArray(), length);
                    if (!known.TryGetValue(hash, out var piece))
                    {
                        known[hash] = piece = new Piece { Hash = hash, Length = length };
                        fresh.Add((piece, at));
                    }
                    file.Pieces.Add(piece);
                    at += length;
                }
                // Compressing is the slow part, so it is spread over the processors.
                foreach (var (piece, packed) in fresh.AsParallel().AsOrdered().Select(f => (f.Piece, Deflate(all.AsSpan(f.At, f.Piece.Length).ToArray()))))
                {
                    piece.PackedAt = pack.Position;
                    piece.PackedLength = packed.Length;
                    pack.Write(packed);
                }
            }
        if (!made.Files.Any(f => f.Path == start)) throw new FileNotFoundException("Not in the game folder: " + start);
        made.Save(Path.Combine(output, "game.manifest"));
        return made;
    }

    /// <summary>Gives the bytes back as they are when compressing doesn't make them smaller.</summary>
    static byte[] Deflate(byte[] bytes)
    {
        using var packed = new MemoryStream();
        using (var deflate = new DeflateStream(packed, CompressionLevel.SmallestSize)) deflate.Write(bytes);
        var small = packed.ToArray();
        return small.Length < bytes.Length ? small : bytes;
    }

    static readonly ulong[] Mix = MakeMix();

    /// <summary>
    /// Cuts where the last 64 bytes look a certain way, not at fixed distances. When something in the middle of a file
    /// grows, the cuts after it move along, so those pieces stay the same and don't have to be downloaded again.
    /// </summary>
    static int NextCut(ReadOnlySpan<byte> rest)
    {
        if (rest.Length <= Smallest) return rest.Length;
        var end = Math.Min(rest.Length, Largest);
        ulong seen = 0;
        for (var i = Smallest - 64; i < end; i++)
        {
            seen = (seen << 1) + Mix[rest[i]];
            // The top bits are the ones that depend on all 64 bytes.
            if (i >= Smallest && seen < ulong.MaxValue / Spacing) return i + 1;
        }
        return end;
    }

    /// <summary>Fixed random numbers. Changing them makes every player download the whole game again.</summary>
    static ulong[] MakeMix()
    {
        var mix = new ulong[256];
        ulong state = 1;
        for (var i = 0; i < mix.Length; i++)
        {
            var z = state += 0x9E3779B97F4A7C15;
            z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9;
            z = (z ^ (z >> 27)) * 0x94D049BB133111EB;
            mix[i] = z ^ (z >> 31);
        }
        return mix;
    }
}
