using System;
using System.Collections.Generic;
using System.Linq;

namespace Leviathan.Sim;

/// <summary>A flying warship: follows its route, carrying its parts. It can be flown into, but only the parts take damage.</summary>
public sealed class Boss
{
    private const double DoorSeconds = 5, DoorMargin = 2;
    /// <summary>The fire that runs through the tunnel once it is beaten: seconds before it starts, its speed past the walls, its length in metres.</summary>
    private const double FireWait = 0.8, FireSpeed = 260, FireLength = 330;
    /// <summary>Metres into the first leg where it starts, so that you begin behind it over the right country.</summary>
    private const double Start = 2500;

    public readonly Design Design;
    public Vec Pos, Prev, Path = Vec.Forward;
    public Quat Rot;
    public bool Falling, Gone;
    /// <summary>Beaten, and on fire until it falls. Its doors stay open.</summary>
    public bool Burning;
    /// <summary>Where the front of the fire in the tunnel is (z in hull space), or null. It runs from the stern to the bow.</summary>
    public double? Fire;
    /// <summary>The doors open whenever it flies straight.</summary>
    public bool Unlocked;
    /// <summary>0 shut, 1 open.</summary>
    public double Doors { get; private set; }
    /// <summary>Seconds since it began to fall.</summary>
    public double FallTime;
    private readonly Vec centre;
    private readonly double heading, reach;
    private double fireWait, along = Start, lean, sink;
    private readonly List<Box> boxes = [];

    public Boss(Design design, Vec centre, double heading = 0)
    {
        Design = design; this.centre = centre; this.heading = heading;
        reach = design.Hull.SelectMany(b => new[] { b.Min, b.Max }).Max(p => p.Length);
        Pos = Prev = At(); Rot = Facing();
        SetDoors(0);
    }

    /// <summary>Where it is on its route. Also sets which way it flies and how far it leans into the turn.</summary>
    private Vec At()
    {
        // `u` along the legs, `v` to their right; the turns go right.
        double leg = Design.Leg, r = Design.Radius, half = leg + Math.PI * r, s = along % (2 * half);
        bool back = s >= half;
        double d = back ? s - half : s, t = Math.Max(0, d - leg) / r, side = back ? -1 : 1;
        double u = side * (d < leg ? d - leg / 2 : leg / 2 + r * Math.Sin(t)), v = -side * r * Math.Cos(t), h = heading + (back ? Math.PI : 0) + t;
        Path = new(Math.Sin(h), 0, -Math.Cos(h));
        lean = 0.08 * M.Smooth(0, 400, d - leg) * M.Smooth(0, 400, half - d);
        double sin = Math.Sin(heading), cos = Math.Cos(heading);
        return centre + new Vec(sin * u + cos * v, 0, -cos * u + sin * v);
    }
    private Quat Facing()
    {
        double half = Math.Atan2(-Path.X, -Path.Z) / 2;
        var turn = new Quat(0, Math.Sin(half), 0, Math.Cos(half));
        return Quat.FromRotation(turn.Rotate(new Vec(0, 0, -lean - Math.Min(0.25, FallTime * 0.02)))) * turn;
    }
    /// <summary>Metres of straight flight left on this leg, 0 in a turn.</summary>
    private double Straight => Math.Max(0, Design.Leg - along % (Design.Leg + Math.PI * Design.Radius));
    /// <summary>Seconds until shut doors start to open again, or 0 on a straight leg.</summary>
    public double OpensIn { get { double half = Design.Leg + Math.PI * Design.Radius; return OpenFor > 0 ? 0 : (half - along % half) / Design.Speed; } }
    /// <summary>Seconds until the doors begin to shut, or 0 when they are shut or shutting.</summary>
    public double OpenFor => Burning ? double.PositiveInfinity : Unlocked ? Math.Max(0, Straight / Design.Speed - DoorSeconds - DoorMargin) : 0;

    /// <summary>Beaten: the doors stay open, and a fire starts at the stern and runs out through the bow.</summary>
    public void Ignite() { if (Burning) return; Burning = true; fireWait = FireWait; }
    public bool InFire(Vec p)
    {
        if (Fire is not { } fire) return false;
        var t = Design.Tunnel; var d = Local(p);
        return Math.Abs(d.X) < t.X + 5 && Math.Abs(d.Y) < t.Y + 5 && d.Z > fire && d.Z < Math.Min(fire + FireLength, t.Stern + 40);
    }

    private void SetDoors(double open)
    {
        Doors = open;
        var t = Design.Tunnel;
        boxes.Clear(); boxes.AddRange(Design.Hull);
        // Each door is two halves that slide apart, up and down. Shut, they overlap a little.
        if (open < 1) foreach (double z in new[] { t.Stern - t.Thick, t.Bow }) foreach (int up in new[] { 1, -1 })
        {
            double a = up * (t.Y * open - 0.5), b = up * t.Y;
            boxes.Add(new(-t.X, t.X, Math.Min(a, b), Math.Max(a, b), z, z + t.Thick));
        }
    }
    /// <summary>Gives each part its place on the hull.</summary>
    public void Mount(IEnumerable<Fighter> parts)
    {
        var used = new Dictionary<Kind, int>();
        foreach (var f in parts)
        {
            int n = used.GetValueOrDefault(f.Kind); used[f.Kind] = n + 1;
            f.Mount = Design.Mounts[f.Kind][n];
            f.Jet.Pos = f.PrevPos = Place(f.Mount.Value);
        }
    }
    public void Step(double dt, IEnumerable<Fighter> parts)
    {
        Prev = Pos;
        along += Design.Speed * dt;
        double open = Math.Min(1, Math.Max(0, Doors + (OpenFor > 0 ? 1 : -1) * dt / DoorSeconds));
        if (open != Doors) SetDoors(open);
        if (fireWait > 0 && (fireWait -= dt) <= 0) Fire = Design.Tunnel.Stern;
        if (Fire != null && (Fire -= FireSpeed * dt) < Design.Tunnel.Bow - 200 - FireLength) Fire = null;
        if (Falling) { FallTime += dt; sink += (sink * 0.35 + 9) * dt; }
        Pos = At() - new Vec(0, sink, 0);
        Rot = Facing();
        if (Falling && Pos.Y < Land.Surface(Pos.X, Pos.Z) + 10) Gone = true;
        foreach (var f in parts) if (f.Mount is { } m)
        {
            f.PrevPos = f.Jet.Pos;
            f.Jet.Pos = Place(m);
            f.Jet.Path = Path; f.Jet.Speed = Design.Speed; f.Jet.Rot = f.PrevRot = Broken ? Rot * Half(m.Z).Turn : Rot;
        }
    }
    /// <summary>From hull space to the world.</summary>
    public Vec Place(Vec p)
    {
        if (Broken) { var h = Half(p.Z); p = h.Middle + h.Drift + h.Turn.Rotate(p - h.Middle); }
        return Pos + Rot.Rotate(p);
    }
    /// <summary>From the world to hull space.</summary>
    public Vec Local(Vec p) => Rot.Inverse.Rotate(p - Pos);
    public Vec Ahead(double metres) => Pos + Path * metres;
    public bool Broken => Falling;

    /// <summary>How far each half of a broken hull has tipped and drifted, in hull space: the middle drops first, the ends stay up.</summary>
    public (Vec Middle, Quat Turn, Vec Drift) Half(double z)
    {
        double cut = Design.BreakAt, t = FallTime; bool front = z < cut;
        double end = (front ? -1 : 1) * reach * 0.9, tip = 0.42 * M.Smooth(0, 11, t) * (front ? 1 : -0.8), gap = Math.Min(150, 2 * t * t);
        return (new(0, 0, (cut + end) / 2), new(Math.Sin(tip / 2), 0, 0, Math.Cos(tip / 2)), new(0, 0, front ? -gap : gap * 0.4));
    }
    /// <summary>Is this point inside the hull?</summary>
    public bool Hits(Vec p)
    {
        if ((p - Pos).Length > reach + (Broken ? 200 : 0)) return false; // the halves drift apart
        Vec d = Local(p);
        if (!Broken) { foreach (var b in boxes) if (b.Has(d)) return true; return false; }
        double cut = Design.BreakAt;
        foreach (double z in new[] { cut - 1, cut + 1 })
        {
            var h = Half(z); Vec q = h.Middle + h.Turn.Inverse.Rotate(d - h.Middle - h.Drift);
            if (q.Z < cut == z < cut) foreach (var b in boxes) if (b.Has(q)) return true;
        }
        return false;
    }
    /// <summary>Does the hull stand between these points?</summary>
    public bool Blocks(Vec a, Vec b)
    {
        if (Gone) return false;
        Vec p = Local(a), d = Local(b) - p; double size = d.Dot(d);
        // Nearest the line comes to the middle of the hull: rules out most shots at once.
        double t = size > 0 ? Math.Min(1, Math.Max(0, -p.Dot(d) / size)) : 0;
        if ((p + d * t).Length > reach) return false;
        foreach (var o in boxes) if (o.Crossed(p, d)) return true;
        return false;
    }
    /// <summary>The way out for a pilot who would be in or beside the hull some seconds from now, or null if clear.</summary>
    public Vec? WayRound(Vec pos, Vec path, double speed, ReadOnlySpan<double> seconds)
    {
        if (Gone) return null;
        foreach (double s in seconds)
        {
            Vec d = Local(pos + (path * (speed * s) - Path * (Design.Speed * s)));
            foreach (var b in Design.KeepOut)
            {
                if (!b.Has(d)) continue;
                // Out through the nearest side, but not through the ends: those are too far. Rarely downwards: the hills are there.
                double least = b.Max.X - d.X; Vec way = new(1, 0, 0);
                if (d.X - b.Min.X < least) { least = d.X - b.Min.X; way = new(-1, 0, 0); }
                if (b.Max.Y - d.Y < least) { least = b.Max.Y - d.Y; way = new(0, 1, 0); }
                if ((d.Y - b.Min.Y) * 3 < least) way = new(0, -1, 0);
                return (path + Rot.Rotate(way) * 1.6).Normal;
            }
        }
        return null;
    }
}
