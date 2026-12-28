using System;
using System.Linq;

namespace Leviathan.Sim;

/// <summary>How enemies follow you down low: feel for a clear way near the one they want, turning along a valley before climbing out of it.</summary>
public static class LowFly
{
    /// <summary>Metres above the ground (or sea) that pilots keep when nobody draws them lower.</summary>
    public const double SafeFloor = 180;
    /// <summary>A target below this is worth following down.</summary>
    public const double LowTarget = 250;
    private const double Look = 4, Tick = 0.25, Bank = 0.5; // seconds looked ahead, between samples, and to roll into a turn

    /// <summary>Directions to try, as turn and climb in radians, cheapest first: climbing costs more than turning.</summary>
    private static readonly (double Turn, double Climb, double Cost)[] tries =
        [.. new double[] { 0, 12, -12, 25, -25, 45, -45, 70, -70 }.SelectMany(turn => new double[] { 0, 8, 20, 40 }.Select(climb => (Turn: turn * 0.01745, Climb: climb * 0.01745)))
            .Select(o => (o.Turn, o.Climb, Cost: Math.Abs(o.Turn) + 1.6 * o.Climb)).OrderBy(o => o.Cost)];

    public static double HeightOver(Vec p) => p.Y - Land.Surface(p.X, p.Z);

    /// <summary>Where the path points after turning towards `aim` for one Tick.</summary>
    private static Vec Swing(Vec path, Vec aim, double rate)
    {
        double angle = Math.Acos(M.Clamp(path.Dot(aim), -1, 1));
        return angle <= rate * Tick ? aim : path.Lerp(aim, rate * Tick / angle).Normal;
    }

    /// <summary>Seconds until flying towards `aim` comes closer to the ground than `floor`; Look if it stays clear. `rate`: turn rate in rad/s.</summary>
    private static double ClearFor(Jet jet, Vec aim, double floor, double rate)
    {
        Vec path = jet.Path, p = jet.Pos;
        for (double t = Tick; t <= Look; t += Tick)
        {
            if (t > Bank) path = Swing(path, aim, rate);
            p += path * (jet.Speed * Tick);
            if (p.Y < floor || Land.Under(p.X, p.Y - floor, p.Z)) return t;
        }
        return Look;
    }

    private const double Pull = 7, Margin = 40, Later = 1.5; // seconds a pull-out is followed, metres it must clear, seconds of flying on that must stay possible
    /// <summary>Seconds until the ground when turning to `aim` now and to `up` after `wait`; Pull if it gets away.</summary>
    private static double PullsOut(Jet jet, Vec aim, double wait, Vec up, double rate)
    {
        Vec path = jet.Path, p = jet.Pos;
        for (double t = Tick; t <= Pull; t += Tick)
        {
            if (t <= wait) path = Swing(path, aim, rate); else if (t > wait + Bank) path = Swing(path, up, rate);
            p += path * (jet.Speed * Tick);
            if (p.Y < Margin || Land.Under(p.X, p.Y - Margin, p.Z)) return t;
        }
        return Pull;
    }
    /// <summary>For pilots who dive fast and turn badly. Null while there is still time to fly on towards `aim` and pull out later; else the way to pull out now.</summary>
    public static Vec? PullOut(Jet jet, Vec aim, double rate)
    {
        double flat = jet.Path.Flat; if (flat < 1e-9) flat = 1;
        double x = jet.Path.X / flat, z = jet.Path.Z / flat, longest = 0;
        Vec[] ways = [new Vec(x, 1.3, z).Normal, new Vec(x - z, 1.3, z + x).Normal, new Vec(x + z, 1.3, z - x).Normal]; // straight up, or over either shoulder
        if (ways.Any(up => PullsOut(jet, aim, Later, up, rate) >= Pull)) return null;
        Vec best = ways[0];
        foreach (var up in ways) { double t = PullsOut(jet, aim, 0, up, rate); if (t > longest) { longest = t; best = up; } }
        return best;
    }

    /// <summary>The direction nearest to `want` that keeps `floor` metres off the ground. Prefers to keep to `last`, so it doesn't dither between two ways.</summary>
    public static Vec SteerClear(Jet jet, Vec want, Vec? last, double floor, double rate)
    {
        if (ClearFor(jet, want, floor, rate) >= Look) return want;
        double flat = want.Flat, heading = flat > 0.05 ? Math.Atan2(want.X, -want.Z) : Math.Atan2(jet.Path.X, -jet.Path.Z), rise = Math.Atan2(want.Y, flat);
        var options = tries.Skip(1).Select(o =>
        {
            double up = Math.Min(1.2, rise + o.Climb), a = heading + o.Turn;
            var dir = new Vec(Math.Sin(a) * Math.Cos(up), Math.Sin(up), -Math.Cos(a) * Math.Cos(up));
            return (Dir: dir, Cost: o.Cost + (last is { } l ? 0.4 * Math.Acos(M.Clamp(dir.Dot(l), -1, 1)) : 0));
        }).OrderBy(o => o.Cost);
        Vec best = want; double longest = 0;
        foreach (var (dir, _) in options)
        {
            double t = ClearFor(jet, dir, floor, rate);
            if (t >= Look) return dir;
            if (t > longest) { longest = t; best = dir; }
        }
        return new Vec(best.X, 1.4, best.Z).Normal; // no way through: climb on the side with most room
    }
}
