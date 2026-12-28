using System.Collections.Generic;

namespace Leviathan.Sim;

// The flying warships, as plain numbers. Hull space: x right, y up, z back, in metres from the middle. The nose is at -z.

/// <summary>A solid part of the hull: what you fly into.</summary>
public readonly record struct Box(Vec Min, Vec Max)
{
    public Box(double x0, double x1, double y0, double y1, double z0, double z1) : this(new Vec(x0, y0, z0), new Vec(x1, y1, z1)) { }
    public bool Has(Vec d) => d.X > Min.X && d.X < Max.X && d.Y > Min.Y && d.Y < Max.Y && d.Z < Max.Z && d.Z > Min.Z;
    /// <summary>Does the line from p to p + d pass through?</summary>
    public bool Crossed(Vec p, Vec d)
    {
        double from = 0, to = 1;
        return Slab(p.X, d.X, Min.X, Max.X, ref from, ref to) && Slab(p.Y, d.Y, Min.Y, Max.Y, ref from, ref to) && Slab(p.Z, d.Z, Min.Z, Max.Z, ref from, ref to);
    }
    private static bool Slab(double p, double d, double lo, double hi, ref double from, ref double to)
    {
        if (System.Math.Abs(d) < 1e-9) return p > lo && p < hi;
        double t0 = (lo - p) / d, t1 = (hi - p) / d;
        from = System.Math.Max(from, System.Math.Min(t0, t1)); to = System.Math.Min(to, System.Math.Max(t0, t1));
        return from < to;
    }
}

/// <summary>Both ends of a tunnel through the hull: its half width, half height, and where the doors are.</summary>
public sealed record Tunnel(double X, double Y, double Stern, double Bow, double Thick);

public sealed record Design
{
    public required string Name { get; init; }
    public required double Speed { get; init; }
    public required double Height { get; init; }
    /// <summary>Its route: two straight legs joined by half circles.</summary>
    public required double Leg { get; init; }
    public required double Radius { get; init; }
    /// <summary>Where each kind of part sits, in the order they are added.</summary>
    public required Dictionary<Kind, Vec[]> Mounts { get; init; }
    public required Box[] Hull { get; init; }
    /// <summary>Space other pilots keep out of.</summary>
    public required Box[] KeepOut { get; init; }
    public required Tunnel Tunnel { get; init; }
    /// <summary>Half of its width and length, for spreading explosions.</summary>
    public required (double X, double Z) Spread { get; init; }
    /// <summary>Where its back breaks when it falls (z).</summary>
    public required double BreakAt { get; init; }

    /// <summary>
    /// A carrier 1,100 m long. A tunnel 160 x 90 m and 700 m long runs through it, open at both ends when the doors are.
    /// The size comes from flying a simulated pilot through it. The reactors sit in recesses in the tunnel walls, so they can only be
    /// seen from inside or right behind the stern.
    /// </summary>
    public static readonly Design Drover = new()
    {
        Name = "DROVER", Speed = 95, Height = 1950, Leg = 9500, Radius = 2200, Spread = (130, 480), BreakAt = -110, Tunnel = new(80, 45, 350, -350, 12),
        Mounts = new()
        {
            [Kind.Bay] = [new(137, 0, -190), new(-137, 0, -190), new(137, 0, 190), new(-137, 0, 190)],
            [Kind.Turret] = [new(-95, 101, -290), new(95, 101, -290), new(-95, 101, 290), new(95, 101, 290)],
            [Kind.Vent] = [new(-45, 99, -230), new(45, 99, -230), new(-45, 99, 0), new(45, 99, -60), new(-45, 99, 230), new(45, 99, 230)],
            [Kind.Reactor] = [new(88, 0, 100), new(-88, 0, -230)],
        },
        Hull =
        [
            new(-130, 130, 45, 95, -350, 350), new(-130, 130, -80, -45, -350, 350), // roof and floor
            // Walls, with a recess 85 m long for each reactor.
            new(80, 130, -45, 45, -350, 85), new(108, 130, -45, 45, 85, 170), new(80, 130, -45, 45, 170, 350),
            new(-130, -80, -45, 45, -350, -245), new(-130, -108, -45, 45, -245, -160), new(-130, -80, -45, 45, -160, 350),
            new(90, 135, -55, 40, -550, -350), new(-135, -90, -55, 40, -550, -350), // two prongs at the bow
            new(95, 155, -60, 65, 350, 550), new(-155, -95, -60, 65, 350, 550),     // engine housings at the stern
            new(130, 420, 5, 27, -60, 140), new(-420, -130, 5, 27, -60, 140),       // wings
            new(45, 88, 95, 190, 90, 190), // bridge
        ],
        KeepOut = [new(-200, 200, -150, 260, -620, 620), new(-480, 480, -50, 85, -130, 210)],
    };
}
