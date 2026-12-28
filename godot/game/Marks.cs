using System;
using System.Collections.Generic;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>What fire leaves behind: scorched ground, and places that go on burning and smoking.</summary>
public sealed partial class Marks : Node3D
{
    private const int Most = 48;
    private static readonly ImageTexture soot = Soot();
    private readonly List<(Decal Mark, Vec At)> marks = []; private readonly List<(Vec At, double Left, double Size)> fires = []; private int moves; private double wait;
    private readonly Random dice = new(9);

    /// <summary>A black middle, a ragged edge and thrown earth in rays.</summary>
    private static ImageTexture Soot()
    {
        const int n = 256; var o = new byte[n * n * 4]; var d = new Dice(41); var rays = new double[48]; for (int i = 0; i < rays.Length; i++) rays[i] = d.Next();
        for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
        {
            double x = (i + 0.5) / n * 2 - 1, y = (j + 0.5) / n * 2 - 1, r = M.Hypot(x, y), a = (Math.Atan2(y, x) / Math.Tau + 0.5) * 48; int k = (int)a % 48; double ray = M.Lerp(rays[k], rays[(k + 1) % 48], a % 1), rough = Land.Noise(x * 5 + 40, y * 5) * 0.5 + Land.Noise(x * 13, y * 13 + 7) * 0.3;
            double core = 1 - M.Smooth(0.2, 0.62, r + rough * 0.25), thrown = (1 - M.Smooth(0.35, 0.55 + ray * 0.42, r + rough * 0.1)) * 0.6; int at = (j * n + i) * 4;
            double tone = 0.035 + (1 - core) * 0.05; o[at] = (byte)(tone * 255 * 1.15); o[at + 1] = (byte)(tone * 255); o[at + 2] = (byte)(tone * 230); o[at + 3] = (byte)(M.Clamp(Math.Max(core * 0.8, thrown * 0.8), 0, 1) * 255 * (1 - M.Smooth(0.9, 1, r)));
        }
        var image = Image.CreateFromData(n, n, false, Image.Format.Rgba8, o); image.GenerateMipmaps(); return ImageTexture.CreateFromImage(image);
    }
    public void Clear() { foreach (var (m, _) in marks) m.QueueFree(); marks.Clear(); fires.Clear(); }
    /// <summary>`size`: radius in metres.</summary>
    public void Scorch(Vec at, double size)
    {
        double ground = Land.Height(at.X, at.Z); if (ground < 2 || at.Y - ground > size * 2) return; // over water or too high up
        at = at with { Y = ground };
        if (marks.Count >= Most) { marks[0].Mark.QueueFree(); marks.RemoveAt(0); }
        var m = new Decal { TextureAlbedo = soot, Size = new((float)size * 2, (float)size * 2.5f, (float)size * 2), Position = Space.At(at), RotationDegrees = new(0, (float)dice.NextDouble() * 360, 0), UpperFade = 0.05f, LowerFade = 0.05f, CullMask = 1, DistanceFadeEnabled = true, DistanceFadeBegin = 7000, DistanceFadeLength = 2000 };
        AddChild(m); marks.Add((m, at));
    }
    /// <summary>Burns on for a while.</summary>
    public void Burn(Vec at, double seconds, double size) { if (Land.Height(at.X, at.Z) < 1) return; if (fires.Count >= 10) fires.RemoveAt(0); fires.Add((at with { Y = Land.Height(at.X, at.Z) }, seconds, size)); }

    public void Update(double dt, Puffs puffs, Vec eye)
    {
        if (moves != Space.Moves) { moves = Space.Moves; foreach (var (m, at) in marks) m.Position = Space.At(at); }
        if ((wait -= dt) > 0 || dt <= 0) return;
        wait = 0.11;
        for (int i = fires.Count - 1; i >= 0; i--)
        {
            var (at, left, size) = fires[i]; if ((at - eye).Length > 14000) continue;
            double weak = Math.Min(1, left / 15); double R() => dice.NextDouble() - 0.5;
            puffs.Add(at + new Vec(R() * 5 * size, 2, R() * 5 * size), new Vec(11 + R() * 5, 15 + R() * 6, 6 + R() * 4), 9 + dice.NextDouble() * 4, 2.6 * size, (14 + dice.NextDouble() * 10) * size, Puffs.Dark, Puffs.Smoke, (float)(0.8 * weak), 0.12f);
            if (dice.NextDouble() < 0.7) puffs.Add(at + new Vec(R() * 6 * size, 1, R() * 6 * size), new Vec(2, 9, 1), 0.9, 1.6 * size, 2.8 * size, Puffs.Fire, Puffs.Dark, (float)weak);
            fires[i] = (at, left - 0.11, size); if (left < 0.2) fires.RemoveAt(i);
        }
    }
}
