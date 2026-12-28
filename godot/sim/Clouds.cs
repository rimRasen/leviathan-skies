using System;
using System.Collections.Generic;

namespace Leviathan.Sim;

/// <summary>A ball of cloud, flattened: `Clouds.Flat` times wider than tall.</summary>
public readonly record struct Lobe(double X, double Y, double Z, double R);
public sealed record Cloud(double X, double Y, double Z, double R, Lobe[] Lobes) { public Vec Pos => new(X, Y, Z); }

/// <summary>Clouds as clusters of balls. The same balls are drawn and decide what hides you, so cover never lies.</summary>
public static class Clouds
{
    private const double Cell = 2600, Grid = 2000;
    public const double Flat = 1.6;
    public static readonly Cloud[] All = Make();
    private static readonly Dictionary<(int, int), List<Cloud>> near = Sort();

    private static Cloud[] Make()
    {
        var dice = new Dice(20261226);
        var o = new List<Cloud>();
        int n = (int)Math.Ceiling((Land.AreaHalf + 6000) / Cell);
        for (int j = -n; j <= n; j++) for (int i = -n; i <= n; i++)
        {
            double x = (i + dice.Next() * 0.8) * Cell, z = (j + dice.Next() * 0.8) * Cell, big = dice.Next(), lift = dice.Next();
            // Cloudy and clear regions, and open sky where the flight begins.
            if (Land.Noise(x / 14000 + 3.1, z / 14000 - 8.4) + (dice.Next() - 0.5) * 0.9 < -0.08) continue;
            if (M.Hypot(x - Land.CanyonX(0), z) < 2300) continue;
            double ground = 0;
            for (int a = 0; a < 8; a++) ground = Math.Max(ground, Land.Height(x + Math.Cos(a * 0.785) * 700, z + Math.Sin(a * 0.785) * 700));
            double r = 420 + big * 620, y = Math.Max(1350 + lift * 1100, ground + 450 + r * 0.3);
            var lobes = new Lobe[6 + (int)Math.Floor(big * 6)];
            for (int k = 0; k < lobes.Length; k++)
            {
                double a = dice.Next() * 6.283, d = Math.Sqrt(dice.Next()) * r * 0.8, size = r * (0.34 + 0.3 * dice.Next()) * (1 - 0.35 * d / r);
                // Flat underneath, heaped up in the middle.
                lobes[k] = new(x + Math.Cos(a) * d, y + size / Flat + dice.Next() * r * 0.45 * (1 - d / r), z + Math.Sin(a) * d * 0.8, size);
            }
            o.Add(new(x, y + r * 0.35, z, r * 1.25, lobes));
        }
        return [.. o];
    }
    /// <summary>Which clouds could touch each square of the map.</summary>
    private static Dictionary<(int, int), List<Cloud>> Sort()
    {
        var o = new Dictionary<(int, int), List<Cloud>>();
        foreach (var c in All)
            for (int i = (int)Math.Floor((c.X - c.R) / Grid); i <= (int)Math.Floor((c.X + c.R) / Grid); i++)
                for (int j = (int)Math.Floor((c.Z - c.R) / Grid); j <= (int)Math.Floor((c.Z + c.R) / Grid); j++)
                {
                    if (!o.TryGetValue((i, j), out var list)) o[(i, j)] = list = [];
                    list.Add(c);
                }
        return o;
    }

    /// <summary>How thick the cloud is here: 0 clear air, 1 deep inside.</summary>
    public static double At(Vec p)
    {
        if (!near.TryGetValue(((int)Math.Floor(p.X / Grid), (int)Math.Floor(p.Z / Grid)), out var list)) return 0;
        double thick = 0;
        foreach (var c in list) foreach (var l in c.Lobes)
        {
            double d = M.Hypot(p.X - l.X, (p.Y - l.Y) * Flat, p.Z - l.Z) / l.R;
            if (d < 1) thick = Math.Max(thick, M.Clamp((1 - d) * 3, 0, 1));
        }
        return thick;
    }
}
