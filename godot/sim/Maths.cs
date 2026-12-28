using System;

namespace Leviathan.Sim;

// Small vector helpers, so the game rules never depend on the engine. Double precision, as in the browser version,
// so both can be compared number for number. Axes match Godot and Three.js: +x right, +y up, a nose points along -z.

public readonly record struct Vec(double X, double Y, double Z)
{
    // The one a record writes for itself would print Normal, and its Normal, without end.
    public override string ToString() => FormattableString.Invariant($"({X}, {Y}, {Z})");
    public static readonly Vec Zero = new(0, 0, 0), Up = new(0, 1, 0), Forward = new(0, 0, -1), Right = new(1, 0, 0);
    public static Vec operator +(Vec a, Vec b) => new(a.X + b.X, a.Y + b.Y, a.Z + b.Z);
    public static Vec operator -(Vec a, Vec b) => new(a.X - b.X, a.Y - b.Y, a.Z - b.Z);
    public static Vec operator *(Vec a, double s) => new(a.X * s, a.Y * s, a.Z * s);
    public double Dot(Vec b) => X * b.X + Y * b.Y + Z * b.Z;
    public Vec Cross(Vec b) => new(Y * b.Z - Z * b.Y, Z * b.X - X * b.Z, X * b.Y - Y * b.X);
    public double Length => Math.Sqrt(Dot(this));
    /// <summary>Length seen from above.</summary>
    public double Flat => Math.Sqrt(X * X + Z * Z);
    public Vec Normal { get { double l = Length; return l > 1e-9 ? this * (1 / l) : Zero; } }
    public Vec Lerp(Vec b, double t) => new(X + (b.X - X) * t, Y + (b.Y - Y) * t, Z + (b.Z - Z) * t);
    /// <summary>The part of this at right angles to the unit vector n.</summary>
    public Vec Perpendicular(Vec n) => this - n * Dot(n);
}

public readonly record struct Quat(double X, double Y, double Z, double W)
{
    public override string ToString() => FormattableString.Invariant($"({X}, {Y}, {Z}, {W})");
    public static readonly Quat Identity = new(0, 0, 0, 1);
    public static Quat operator *(Quat a, Quat b) => new(
        a.W * b.X + a.X * b.W + a.Y * b.Z - a.Z * b.Y,
        a.W * b.Y - a.X * b.Z + a.Y * b.W + a.Z * b.X,
        a.W * b.Z + a.X * b.Y - a.Y * b.X + a.Z * b.W,
        a.W * b.W - a.X * b.X - a.Y * b.Y - a.Z * b.Z);
    public Quat Normal { get { double l = Math.Sqrt(X * X + Y * Y + Z * Z + W * W); if (l == 0) l = 1; return new(X / l, Y / l, Z / l, W / l); } }
    public Quat Inverse => new(-X, -Y, -Z, W);
    /// <summary>Rotation of |v| radians about the direction of v.</summary>
    public static Quat FromRotation(Vec v)
    {
        double angle = v.Length;
        if (angle < 1e-9) return new(v.X / 2, v.Y / 2, v.Z / 2, 1);
        double s = Math.Sin(angle / 2) / angle;
        return new(v.X * s, v.Y * s, v.Z * s, Math.Cos(angle / 2));
    }
    public Vec Rotate(Vec v)
    {
        Vec q = new(X, Y, Z), t = q.Cross(v) * 2;
        return v + t * W + q.Cross(t);
    }
    public Vec Nose => Rotate(Vec.Forward);
    public Vec Top => Rotate(Vec.Up);
    public Vec Side => Rotate(Vec.Right);
}

public static class M
{
    public const double Deg = Math.PI / 180;
    public static double Clamp(double v, double lo, double hi) => v < lo ? lo : v > hi ? hi : v;
    public static double Lerp(double a, double b, double t) => a + (b - a) * t;
    public static double Smooth(double lo, double hi, double v) { double t = Clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); }
    /// <summary>Fraction of the remaining gap to close this step. Independent of step size.</summary>
    public static double Ease(double dt, double seconds) => seconds <= 0 ? 1 : 1 - Math.Exp(-dt / seconds);
    public static double Hypot(double a, double b) => Math.Sqrt(a * a + b * b);
    public static double Hypot(double a, double b, double c) => Math.Sqrt(a * a + b * b + c * c);
}

/// <summary>Repeatable random numbers, so a fight can be replayed exactly. The same sequence as the browser version.</summary>
public struct Dice(uint seed)
{
    private uint seed = seed;
    public double Next() { seed = unchecked(seed * 1664525u + 1013904223u); return seed / 4294967296.0; }
}
