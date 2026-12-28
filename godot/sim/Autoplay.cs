using System;
using System.Linq;

namespace Leviathan.Sim;

/// <summary>A plain scripted pilot, for playing whole missions in tests and for taking pictures: goes for what the stage needs, breaks for missiles, pulls away before hitting things.</summary>
public sealed class Autoplay(World w, int seat = 0)
{
    private double away;
    private int i;
    private Seat Me => w.Seats[seat];

    /// <summary>Whether it tells the convoy what to do: stop under bombs, wait before a blocked road.</summary>
    public bool Orders = true;
    private void Command()
    {
        if (w.Convoy is not { Trucks.Count: > 0 } c) return;
        bool blocked = w.Enemies.Any(f => f.Ride is { Parked: true } r && r.At > c.Front && r.At - c.Front < 1300), chased = w.Enemies.Any(f => f.Ride is { Parked: false } r && Math.Abs(r.At - c.Trucks[^1].Ride!.At) < 900);
        var want = blocked && chased ? ConvoyOrder.Hide : w.Combat.Bombs.Count > 0 || blocked ? ConvoyOrder.Stop : ConvoyOrder.Run;
        if (want != c.Order) w.TellConvoy(Me, want);
    }

    private static bool Low(Vec p, double room) => Land.Height(p.X, p.Z) + room > p.Y;

    public Orders Next()
    {
        var p = Me.Fighter; Jet jet = p.Jet; Boss? hull = w.Boss;
        i++;
        var c = Controls.Neutral; var t = new Trigger();
        // Reactors need a flight through the tunnel, which this pilot doesn't dare.
        var foe = w.Needed().Where(f => f.Kind != Kind.Reactor).OrderBy(f => (f.Jet.Pos - jet.Pos).Length).FirstOrDefault();
        foe ??= w.Combat.Fighters.Find(f => f.Alive && f.Unknown) ?? w.Enemies.Where(f => w.Boss == null).OrderBy(f => (f.Jet.Pos - jet.Pos).Length).FirstOrDefault();
        // Fighters first: they don't let anyone aim at the ground in peace.
        if (w.Boss == null && foe is { Ground: true }) foe = w.Enemies.Where(f => !f.Ground && !f.Left && (f.Jet.Pos - jet.Pos).Length < 7000).OrderBy(f => (f.Jet.Pos - jet.Pos).Length).FirstOrDefault() ?? foe;
        if (Orders) Command();
        c.Autopilot = foe == null;
        if (foe != null)
        {
            p.Target = foe;
            double range = (foe.Jet.Pos - jet.Pos).Length;
            c.Aim = (Combat.LeadPoint(p, foe, Weapons.GunSpeed) - jet.Pos).Normal; c.Throttle = range > (foe.Mount != null ? 3500 : 1500) ? 1 : 0.6;
            if (foe.Mount != null && range < 3500 && jet.Speed > 280) { c.Throttle = 0.3; c.Brake = 1; }
            if (foe.Ground && range < (foe.Mount != null ? 450 : 900)) away = 5;
            if (foe.Ground && foe.Mount == null && range < 4000 && jet.Speed > 230) { c.Throttle = 0.2; c.Brake = 1; }
            // Something on the ground: comes in level and dives late.
            Vec flat = new(foe.Jet.Pos.X - jet.Pos.X, 0, foe.Jet.Pos.Z - jet.Pos.Z);
            if (foe.Ground && foe.Mount == null && flat.Length > 1700) c.Aim = (flat.Normal + new Vec(0, M.Clamp((Math.Max(foe.Jet.Pos.Y, Land.Height(jet.Pos.X, jet.Pos.Z)) + 650 - jet.Pos.Y) / 800, -0.4, 0.6), 0)).Normal;
            if ((away -= World.Tick) > 0) { c.Aim = new Vec(jet.Path.X, 0.45, jet.Path.Z).Normal; c.Throttle = 1; }
            else if (!foe.Unknown) { t.Missile = p.Lock >= 1 && i % (foe.Mount == null && foe.Ground ? 60 : 240) == 0; t.Gun = range < 900; }
            if (Low(jet.Pos + jet.Path * 700, foe.Ground && foe.Mount == null ? 60 : 200)) c.Aim = new Vec(jet.Path.X, 0.6, jet.Path.Z).Normal;
        }
        else if (new double[] { 150, 300, 450, 700 }.Any(d => Low(jet.Pos + jet.Path * d, 150))) { c.Autopilot = false; c.Aim = new Vec(jet.Path.X, 0.6, jet.Path.Z).Normal; c.Throttle = 1; }
        if (w.Combat.Threat(p) is { } threat && (threat.Pos - jet.Pos).Length < 700)
        {
            c.Autopilot = false; c.Aim = null; c.StickX = 1; c.Throttle = 1;
            // Hard turns sink, so near the ground it climbs away instead.
            Vec ahead = jet.Pos + jet.Path * 500; double room = jet.Pos.Y - Math.Max(0, Math.Max(Land.Height(jet.Pos.X, jet.Pos.Z), Land.Height(ahead.X, ahead.Z)));
            c.HighG = room > 400; if (room < 600) c.StickY = 1;
            if (w.Boss == null && room < 600) { c.StickX = c.StickY = 0; c.Aim = new Vec(jet.Path.X, 0.6, jet.Path.Z).Normal; t.Flares = true; }
        }
        // Goes round the hull, never through it, and not into the ground on the way.
        if (hull?.WayRound(jet.Pos, jet.Path, jet.Speed, [0.5, 1.2, 2, 3]) is { } round)
        {
            c.Autopilot = c.HighG = false; c.StickX = c.StickY = 0; c.Throttle = 0.7;
            c.Aim = Low(jet.Pos + round * 900, 200) ? new Vec(round.X, 0.5, round.Z).Normal : round;
        }
        return new() { Controls = c, Trigger = t };
    }
}
