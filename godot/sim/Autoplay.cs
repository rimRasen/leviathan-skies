using System;
using System.Linq;

namespace Leviathan.Sim;

/// <summary>A plain scripted pilot, for playing whole missions in tests and for taking pictures: goes for what the stage needs, breaks for missiles, pulls away before hitting things.</summary>
public sealed class Autoplay(World w, int seat = 0)
{
    private double away;
    private int i;
    private Seat Me => w.Seats[seat];

    private static bool Low(Vec p, double room) => Land.Height(p.X, p.Z) + room > p.Y;

    public Orders Next()
    {
        var p = Me.Fighter; Jet jet = p.Jet; Boss? hull = w.Boss;
        i++;
        var c = Controls.Neutral; var t = new Trigger();
        // Reactors need a flight through the tunnel, which this pilot doesn't dare.
        var foe = w.Needed().Where(f => f.Kind != Kind.Reactor).OrderBy(f => (f.Jet.Pos - jet.Pos).Length).FirstOrDefault();
        c.Autopilot = foe == null;
        if (foe != null)
        {
            p.Target = foe;
            double range = (foe.Jet.Pos - jet.Pos).Length;
            c.Aim = (Combat.LeadPoint(p, foe, Weapons.GunSpeed) - jet.Pos).Normal; c.Throttle = range > (foe.Mount != null ? 3500 : 1500) ? 1 : 0.6;
            if (foe.Mount != null && range < 3500 && jet.Speed > 280) { c.Throttle = 0.3; c.Brake = 1; }
            if (foe.Ground && range < (foe.Mount != null ? 450 : 650)) away = 5;
            if ((away -= World.Tick) > 0) { c.Aim = new Vec(jet.Path.X, 0.45, jet.Path.Z).Normal; c.Throttle = 1; }
            else { t.Missile = p.Lock >= 1 && i % 240 == 0; t.Gun = range < 900; }
            if (Low(jet.Pos + jet.Path * 700, 200)) c.Aim = new Vec(jet.Path.X, 0.6, jet.Path.Z).Normal;
        }
        else if (new double[] { 150, 300, 450, 700 }.Any(d => Low(jet.Pos + jet.Path * d, 150))) { c.Autopilot = false; c.Aim = new Vec(jet.Path.X, 0.6, jet.Path.Z).Normal; c.Throttle = 1; }
        if (w.Combat.Threat(p) is { } threat && (threat.Pos - jet.Pos).Length < 700)
        {
            c.Autopilot = false; c.Aim = null; c.StickX = 1; c.Throttle = 1;
            // Hard turns sink, so near the ground it climbs away instead.
            Vec ahead = jet.Pos + jet.Path * 500; double room = jet.Pos.Y - Math.Max(0, Math.Max(Land.Height(jet.Pos.X, jet.Pos.Z), Land.Height(ahead.X, ahead.Z)));
            c.HighG = room > 400; if (room < 600) c.StickY = 1;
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
