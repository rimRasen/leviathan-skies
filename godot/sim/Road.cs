using System;
using System.Collections.Generic;

namespace Leviathan.Sim;

/// <summary>A road across the land, measured in metres from its start. Never changes, so battles share it.</summary>
public sealed class Road
{
    /// <summary>Half the width of the tarmac.</summary>
    public const double Half = 5;
    private const double Verge = 32, Apart = 34; // where trucks hide: metres beside the road, and between them
    public readonly (double X, double Z)[] Points;
    private readonly double[] along;
    public double Length => along[^1];
    /// <summary>Places under trees beside the road, in order.</summary>
    public readonly (double At, double Side)[] Woods;

    public Road(params (double X, double Z)[] rough)
    {
        // Corners cut twice, which rounds them.
        var p = new List<(double X, double Z)>(rough);
        for (int n = 0; n < 3; n++)
        {
            var next = new List<(double X, double Z)> { p[0] };
            for (int i = 0; i + 1 < p.Count; i++) { var (a, b) = (p[i], p[i + 1]); next.Add((a.X * 0.75 + b.X * 0.25, a.Z * 0.75 + b.Z * 0.25)); next.Add((a.X * 0.25 + b.X * 0.75, a.Z * 0.25 + b.Z * 0.75)); }
            next.Add(p[^1]); p = next;
        }
        Points = [.. p]; along = new double[Points.Length];
        for (int i = 1; i < Points.Length; i++) along[i] = along[i - 1] + M.Hypot(Points[i].X - Points[i - 1].X, Points[i].Z - Points[i - 1].Z);
        var woods = new List<(double, double)>(); Span<double> shares = stackalloc double[4];
        for (double s = Apart; s < Length - Apart; s += Apart) foreach (int side in (ReadOnlySpan<int>)[1, -1])
        {
            var (at, _) = Place(s, side * Verge); Regions.Shares(at.X, at.Z, shares);
            if (Land.Forest(at.X, at.Z, shares) > 0.5) woods.Add((s, side * Verge));
        }
        Woods = [.. woods];
    }
    /// <summary>The ground at a place on the road or beside it (right is positive), and the way the road runs there.</summary>
    public (Vec Pos, Vec Way) Place(double at, double side = 0)
    {
        int lo = 0, hi = along.Length - 1; at = M.Clamp(at, 0, Length);
        while (hi - lo > 1) { int mid = (lo + hi) / 2; if (along[mid] <= at) lo = mid; else hi = mid; }
        var (a, b) = (Points[lo], Points[hi]); double t = (at - along[lo]) / Math.Max(1e-9, along[hi] - along[lo]), x = M.Lerp(a.X, b.X, t), z = M.Lerp(a.Z, b.Z, t);
        Vec way = new Vec(b.X - a.X, 0, b.Z - a.Z).Normal; x -= way.Z * side; z += way.X * side;
        return (new Vec(x, Math.Max(1, Land.Height(x, z)), z), way);
    }
}
