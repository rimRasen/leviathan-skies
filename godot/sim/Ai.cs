using System;
using System.Collections.Generic;
using System.Linq;

namespace Leviathan.Sim;

public enum Mood { Formation, Attack, Hold, Evade, Recover, Extend, Defend }

/// <summary>What an AI pilot is thinking.</summary>
public sealed class Mind
{
    public Mood Mood;
    public double Time, Think, MissileWait = 6;
    public Vec Aim = Vec.Forward;
    public Missile? Judged;     // the missile it last reacted to
    public bool Breaks;
    public double Side = 1;
    /// <summary>Formation: who to follow, and where beside them (right, up, forward). No leader: fly on, turning gently.</summary>
    public Fighter? Leader; public Vec Slot;
    /// <summary>Defending: the current move, how many in a row, and the cloud being run to.</summary>
    public Move Move; public int Moves; public Vec? Cloud;
    public double High;         // attacking: swing over (1) or under (-1) the target on the way round behind it
    public double Circling;     // seconds spent trying to get behind the target
    public double Commit;       // seconds left of pressing an attack whatever the angle
    public double BreakWait;    // seconds until it can make another hard break
    /// <summary>Following someone low: whether it is, seconds until it looks at the ground again, and the way round it found.</summary>
    public bool Low; public double Look; public Vec? Way;
    public void Set(Mood mood) { if (Mood != mood) { Mood = mood; Time = 0; } }
}

/// <summary>Every pilot but the players. They produce the same Controls a player does, so they obey the same physics.</summary>
public static class Ai
{
    private static double Gap(Fighter a, Fighter b) => (a.Jet.Pos - b.Jet.Pos).Length;
    private static Fighter? Nearest(IEnumerable<Fighter> list, Fighter to)
    {
        Fighter? best = null; double near = double.PositiveInfinity;
        foreach (var o in list) { double d = Gap(o, to); if (d < near) { near = d; best = o; } }
        return best;
    }

    /// <summary>Who this pilot should be attacking now, or null to stay out of it.</summary>
    private static Fighter? PickFoe(Fighter f, Combat combat)
    {
        var foes = combat.FoesOf(f).Where(o => !o.Ground).ToList(); // ground targets only when told
        if (f.Serves is { } boss)
        {
            if (f.Order == Order.Cover) return Nearest(foes.Where(o => o.Target == boss && o.Mind?.Mood == Mood.Attack), boss);
            if (f.Order == Order.Focus) return boss.Target is { Alive: true } t ? t : Nearest(foes, boss);
            var others = foes.Where(o => o != boss.Target).ToList();
            return Nearest(others.Count > 0 ? others : foes, f);
        }
        // Only a few press the same target at once; the others wait their turn. Players come first.
        var open = foes.Where(o => combat.Attackers(o, f) < combat.Level.Slots).ToList();
        return Nearest(open.Where(o => o.Kind == Kind.Player && Gap(f, o) < 9000), f) ?? Nearest(open, f);
    }

    private static void Engage(Fighter f, Combat combat)
    {
        Mind m = f.Mind!; var foe = PickFoe(f, combat);
        if (foe != null)
        {
            if (foe != f.Target) f.Lock = 0;
            if (m.Mood != Mood.Attack || foe != f.Target)
            {
                // Swing round on whichever side it is already on; pairs split to opposite sides.
                double off = foe.Jet.Path.Cross(Vec.Up).Dot((foe.Jet.Pos - f.Jet.Pos) * -1);
                var mate = combat.Fighters.Find(o => o != f && o.Alive && o.Team == f.Team && o.Target == foe && o.Mind?.Mood == Mood.Attack);
                m.Side = mate != null ? -mate.Mind!.Side : Math.Abs(off) > 300 ? Math.Sign(off) : combat.Random() < 0.5 ? -1 : 1;
                m.High = combat.Random() * 2 - 1;
            }
            f.Target = foe; m.Set(Mood.Attack);
        }
        else if (f.Team == 0) { f.Target = null; m.Set(Mood.Formation); }
        else { f.Target = Nearest(combat.FoesOf(f).Where(o => !o.Ground), f); m.Set(Mood.Hold); }
    }

    /// <summary>Picks a different way out each time, from what this pilot knows.</summary>
    private static void StartDefending(Fighter f, Fighter from, PilotType type, Combat combat)
    {
        Mind m = f.Mind!; Jet jet = f.Jet; Move? last = m.Mood == Mood.Defend ? m.Move : null;
        double height = LowFly.HeightOver(jet.Pos), near = 4500;
        Vec away = (jet.Pos - from.Jet.Pos).Normal, nose = jet.Rot.Nose;
        m.Cloud = null;
        foreach (var c in Clouds.All)
        {
            Vec to = c.Pos - jet.Pos; double d = to.Length;
            if (d < near && d > 400 && to.Dot(away) > -0.2 * d && to.Dot(nose) > 0) { near = d; m.Cloud = c.Pos; }
        }
        var able = type.Moves.Where(o => o != last && (o != Move.Cloud || m.Cloud != null) && (o != Move.Dive || height > 500) && (o != Move.Climb || (jet.Speed > 170 && jet.Pos.Y < 5000))).ToArray();
        m.Moves = last != null ? m.Moves + 1 : 1;
        m.Mood = Mood.Defend; m.Time = 0;
        int pick = (int)Math.Floor(combat.Random() * able.Length);
        m.Move = pick < able.Length ? able[pick] : Move.Break;
        m.Side = combat.Random() < 0.5 ? -1 : 1;
        m.Breaks = combat.Random() < type.BreakChance;
        if (m.Move == Move.Cloud) combat.Events.Add(new Trick(f, true));
    }

    public static (Controls, Trigger) Decide(Fighter f, PilotType type, Combat combat, double dt)
    {
        Mind m = f.Mind!; Jet jet = f.Jet;
        double nerve = f.Team == 1 ? combat.Level.Nerve : 1;
        m.Time += dt; m.Think -= dt; m.MissileWait -= dt; m.Commit -= dt; m.BreakWait -= dt;
        // Will it shake this missile off with a hard break? Depends on the pilot, the level and how well the shot was placed.
        bool BreaksFrom(double shot)
        {
            if (m.BreakWait > 0 || combat.Random() >= Math.Min(0.95, type.BreakChance * (f.Team == 1 ? combat.Level.Breaks : 1) * shot)) return false;
            m.BreakWait = Rules.BreakRest;
            return true;
        }
        return type.Runner ? Run(f, type, combat, BreaksFrom) : Dogfight(f, type, combat, dt, nerve, BreaksFrom);
    }

    /// <summary>Straight away from whoever is nearest, weaving, back towards the middle at the map's edge.</summary>
    private static (Controls, Trigger) Run(Fighter f, PilotType type, Combat combat, Func<double, bool> breaksFrom)
    {
        Mind m = f.Mind!; Jet jet = f.Jet; var c = Controls.Neutral; var t = new Trigger();
        var from = Nearest(combat.FoesOf(f).Where(o => !o.Ground), f); var threat = combat.Threat(f);
        bool edge = Math.Max(Math.Abs(jet.Pos.X), Math.Abs(jet.Pos.Z)) > Land.AreaHalf - 3000, close = threat != null && (threat.Pos - jet.Pos).Length < 1100;
        if (close && m.Judged != threat)
        {
            m.Judged = threat; m.Side = combat.Random() < 0.5 ? -1 : 1;
            t.Flares = combat.Random() < type.FlareChance; m.Breaks = breaksFrom(threat!.Shot ?? 1);
        }
        Vec off = edge ? new(-jet.Pos.X, 0, -jet.Pos.Z) : from != null && Gap(f, from) < 2500 ? jet.Pos - from.Jet.Pos : jet.Path, flee = new Vec(off.X, 0, off.Z).Normal;
        double weave = Math.Sin(m.Time * 0.9) * 0.45;
        bool low = Land.Height(jet.Pos.X + jet.Path.X * 1500, jet.Pos.Z + jet.Path.Z * 1500) + 500 > jet.Pos.Y;
        Vec aim = (new Vec(jet.Path.X, 0, jet.Path.Z).Normal + flee * 0.6 + new Vec(-flee.Z * weave, low ? 0.6 : 0, flee.X * weave)).Normal;
        c.Throttle = 0.65;
        if (close) { aim = (jet.Path + new Vec(-jet.Path.Z * m.Side * 1.5, 0, jet.Path.X * m.Side * 1.5)).Normal; c.HighG = m.Breaks; }
        c.Aim = combat.Hull?.WayRound(jet.Pos, jet.Path, jet.Speed, [1, 2]) ?? aim;
        return (c, t);
    }

    private static (Controls, Trigger) Dogfight(Fighter f, PilotType type, Combat combat, double dt, double nerve, Func<double, bool> breaksFrom)
    {
        Mind m = f.Mind!; Jet jet = f.Jet; var c = Controls.Neutral; var t = new Trigger();
        Vec nose = jet.Rot.Nose, flat = new Vec(nose.X, 0, nose.Z).Normal, right = flat.Cross(Vec.Up);
        var threat = combat.Threat(f);

        if (m.Think <= 0)
        {
            m.Think = type.Reaction * (0.7 + combat.Random() * 0.8); // people don't react instantly
            var ordered = f.Serves is { } s && f.Order == Order.Focus ? s.Target : null;
            var close = Nearest(combat.FoesOf(f).Where(o => !o.Ground || o == f.Target || o == ordered), f);
            double range = f.Target != null ? Gap(f, f.Target) : double.PositiveInfinity;
            bool lost = m.Mood == Mood.Attack && f.Target is { Cover: > 0.7 } && m.Time > 2.5; // can't see into cloud
            if (threat != null && (threat.Pos - jet.Pos).Length < 1500 && m.Judged != threat)
            {
                // One decision per missile: notice it or not, and maybe spend a flare.
                m.Judged = threat;
                m.Side = combat.Random() < 0.5 ? -1 : 1;
                m.Breaks = breaksFrom(threat.Shot ?? 1);
                if (m.Breaks || combat.Random() < type.DodgeChance) m.Set(Mood.Evade);
                if (combat.Random() < type.FlareChance) t.Flares = true;
            }
            // Anyone lined up on this pilot, from any side, unless this pilot already has the upper hand.
            var hunter = combat.FoesOf(f).FirstOrDefault(o =>
            {
                Vec to = jet.Pos - o.Jet.Pos; double d = to.Length;
                // Someone busy with another target only scares it up close, so its friends are free to come for you.
                return !o.Ground && d < (f.Team == 0 ? 1300 : o.Target == f ? 2700 : 600) && to.Dot(o.Jet.Rot.Nose) > 0.94 * d && o.Jet.Path.Dot(to) > -0.2 * d;
            });
            bool free = (m.Mood == Mood.Attack && m.Commit <= 0) || m.Mood is Mood.Hold or Mood.Formation;
            if (hunter != null && free && type.Moves.Length > 0 && m.Time > 0.6) StartDefending(f, hunter, type, combat);
            if (m.Mood == Mood.Defend)
            {
                if (m.Time > (m.Move == Move.Cloud ? 7 : 3.6))
                {
                    if (hunter != null && m.Moves < (nerve > 1 ? 2 : 3)) StartDefending(f, hunter, type, combat);
                    else if (combat.Random() < type.Counter * nerve) { m.Moves = 0; Engage(f, combat); m.Commit = 6; m.MissileWait = Math.Min(m.MissileWait, 1); combat.Events.Add(new Trick(f, false)); }
                    else { m.Moves = 0; if (hunter != null) m.Set(Mood.Recover); else Engage(f, combat); } // out of ideas: a fair opening
                }
            }
            else if (m.Mood == Mood.Evade)
            {
                if (threat == null || m.Time > 3.5)
                {
                    if (f.Team == 1 && m.Breaks && combat.Random() < combat.Level.StrikeBack) { Engage(f, combat); m.Commit = 5; m.MissileWait = Math.Min(m.MissileWait, 1.5); }
                    else m.Set(Mood.Recover); // a fair opening for the other side
                }
            }
            else if (m.Mood == Mood.Recover) { if (m.Time > 2.2) Engage(f, combat); }
            else if (m.Mood == Mood.Extend) { if (m.Time > 5) Engage(f, combat); }
            else if (m.Mood == Mood.Hold) Engage(f, combat);
            else if (m.Mood == Mood.Attack)
            {
                if (lost || range < (f.Target is { Ground: true } ? 900 : 350) || m.Time > 22) { m.Set(Mood.Extend); m.Side = combat.Random() < 0.5 ? -1 : 1; }
                else if (f.Target == null || f.Team == 0) Engage(f, combat); // the wingman follows new orders at once
            }
            else if (close != null && (f.Team == 0 ? f.Order != Order.Free || Gap(f, close) < 7000 : m.Time > 3 && Gap(f, close) < 5500)) Engage(f, combat);

            if (m.Mood == Mood.Recover) m.Aim = flat;
            else if (m.Mood == Mood.Extend) m.Aim = (flat + right * (0.5 * m.Side) + new Vec(0, 0.12, 0)).Normal;
            else if (m.Mood == Mood.Evade && threat != null) m.Aim = (threat.Dir.Cross(Vec.Up).Normal * m.Side + new Vec(0, -0.15, 0)).Normal;
            else if (m.Mood == Mood.Formation && m.Leader == null) m.Aim = (flat + right * 0.12).Normal;
        }

        var foe = f.Target;
        if (m.Mood == Mood.Attack && foe != null)
        {
            Vec to = foe.Jet.Pos - jet.Pos; double range = to.Length; Vec dir = to * (1 / range), lead = Combat.LeadPoint(f, foe, Weapons.GunSpeed);
            double behind = foe.Jet.Path.Dot(dir); // 1: right on its tail, -1: face to face
            bool swing = !foe.Ground && behind < type.ShotAngle && m.Commit <= 0 && range < 5000;
            // Far away: straight at them. Close: lead for the gun. At a bad angle: lag, to stay behind.
            Vec point = range < 900 ? lead : behind < 0.3 ? foe.Jet.Pos - foe.Jet.Path * 200 : foe.Jet.Pos, want = (point - jet.Pos).Normal;
            if (swing)
            {
                if ((m.Circling += dt) > type.Patience / nerve) { m.Circling = 0; m.Commit = 5; m.MissileWait = Math.Min(m.MissileWait, 0.5); }
                // In front of the target there is only a head-on charge. Pass wide, over or under, and come round behind.
                Vec across = foe.Jet.Path.Cross(Vec.Up).Normal; double wide = M.Clamp(range * 0.6, 700, 1500);
                want = (foe.Jet.Pos + across * (m.Side * wide) + (foe.Jet.Path * -500 + new Vec(0, m.High * 450, 0)) - jet.Pos).Normal;
            }
            m.Aim = (m.Aim * (1 - dt * 3) + want * (dt * 3)).Normal;
            c.Throttle = range > 1800 ? 0.9 : range < 700 ? 0.45 : 0.6;
            if ((f.Team == 1 || f.MissilesFree) && !swing && f.Lock >= 1 && range > 500 && m.MissileWait <= 0 && foe.ShotWait <= 0)
            {
                t.Missile = true;
                m.MissileWait = type.MissileWait * (f.Team == 1 ? combat.Level.Wait : 1) * (0.8 + combat.Random() * 0.5);
            }
            // Short bursts only.
            t.Gun = range < 800 && nose.Dot((lead - jet.Pos).Normal) > 0.9985 && m.Time % 1.6 < (f.Team == 1 ? combat.Level.Burst : 0.5);
        }
        else if (m.Mood == Mood.Hold && foe != null)
        {
            // Circle the fight in view, close enough to join when a place opens.
            Vec to = foe.Jet.Pos - jet.Pos; double range = to.Length; Vec dir = to * (1 / range);
            m.Aim = (dir.Cross(Vec.Up) * m.Side + dir * M.Clamp((range - 2300) / 1200, -0.8, 1.5)).Normal;
            c.Throttle = 0.6;
            if (type.Flanks)
            {
                // Lurk behind the target, ready to take over the attack from there.
                m.Aim = (foe.Jet.Pos - foe.Jet.Path * 1300 - jet.Pos).Normal;
                c.Throttle = range > 2500 ? 0.9 : 0.5;
            }
        }
        else if (m.Mood == Mood.Defend)
        {
            Vec turn = right * (m.Side * 1.6);
            c.Throttle = 0.8;
            if (m.Move == Move.Break) { m.Aim = (flat + (turn + new Vec(0, 0.1, 0))).Normal; c.HighG = m.Breaks && m.Time < 1.1; }
            else if (m.Move == Move.Climb) { m.Aim = (flat + (turn * 0.6 + new Vec(0, 1.1, 0))).Normal; c.Throttle = 1; }
            else if (m.Move == Move.Dive) { m.Aim = (flat + (turn * (m.Time < 1.5 ? 0.7 : 0.3) + new Vec(0, m.Time < 1.8 ? -0.9 : -0.1, 0))).Normal; c.Throttle = 1; }
            else if (m.Move == Move.Scissors) { m.Aim = (flat + right * (((int)Math.Floor(m.Time / 1.3) % 2 == 1 ? -1 : 1) * m.Side * 1.5)).Normal; c.Throttle = 0.45; }
            else if (m.Cloud is { } cloud) { m.Aim = (cloud - jet.Pos).Normal; c.Throttle = 1; }
        }
        else if (m.Mood == Mood.Formation && m.Leader is { Alive: true })
        {
            Jet lead = m.Leader.Jet; Vec ahead = new Vec(lead.Path.X, 0, lead.Path.Z).Normal, side = ahead.Cross(Vec.Up);
            Vec to = lead.Pos + side * m.Slot.X + (new Vec(0, m.Slot.Y, 0) + ahead * m.Slot.Z) - jet.Pos;
            double behind = to.Dot(lead.Path);
            m.Aim = (to + lead.Path * (450 + Math.Max(0, -behind))).Normal; // aim past the spot, so it settles instead of weaving
            c.Throttle = M.Clamp(lead.Throttle + behind / 300 + (lead.Speed - jet.Speed) / 60, 0, 1);
            c.Brake = behind < -60 && jet.Speed > lead.Speed ? 1 : 0;
        }
        else
        {
            if (m.Mood == Mood.Formation) m.Leader = null;
            c.Throttle = m.Mood is Mood.Evade or Mood.Extend ? 1 : 0.5;
        }
        if (m.Mood == Mood.Evade && m.Breaks && threat != null && (threat.Pos - jet.Pos).Length < Weapons.DodgeRange) c.HighG = true;
        if (jet.Speed < 130) c.Throttle = 1;

        Vec aim = m.Aim;
        // Keep clear of friends.
        foreach (var o in combat.Fighters) if (o != f && o.Alive && o.Team == f.Team)
        {
            Vec away = jet.Pos - o.Jet.Pos; double d = away.Length;
            if (d > 0 && d < 45) aim = (aim + away * (0.25 * (45 - d) / 45 / d)).Normal;
        }
        aim = combat.Hull?.WayRound(jet.Pos, jet.Path, jet.Speed, [0.6, 1.4, 2.4, 3.4]) ?? aim;
        // Staying out of the ground beats everything else.
        if (f.Team == 1 && type.Floor < LowFly.SafeFloor && combat.Level.Low)
        {
            // These pilots follow you down and look for a way round the hills. Ten looks a second.
            if ((m.Look -= dt) <= 0)
            {
                m.Look = 0.1;
                m.Low = (m.Mood == Mood.Attack && foe is { Ground: false } && LowFly.HeightOver(foe.Jet.Pos) < LowFly.LowTarget) || (m.Mood == Mood.Defend && m.Move == Move.Dive);
                double rate = 0.6 * Jet.MaxTurnRate(jet.Speed, combat.Flight) * type.Turn * combat.Level.Turn;
                Vec way = LowFly.SteerClear(jet, aim, m.Way, m.Low ? type.Floor : LowFly.SafeFloor, rate);
                m.Way = way == aim ? null : way;
            }
            if (m.Way is { } w) aim = w;
        }
        else foreach (double s in (ReadOnlySpan<double>)[0.8, 2, 3.5])
        {
            Vec p = jet.Pos + jet.Path * (jet.Speed * s);
            double room = f.Team == 0 || (m.Mood == Mood.Defend && m.Move == Move.Dive) ? 90 : LowFly.SafeFloor;
            if (p.Y < room || Land.Under(p.X, p.Y - room, p.Z)) { aim = new Vec(nose.X, M.Clamp(1.6 - s * 0.3, 0.5, 1.4), nose.Z).Normal; break; }
        }
        if (jet.Pos.Y > 7000) aim = new Vec(m.Aim.X, -0.3, m.Aim.Z).Normal;
        c.Aim = aim;
        return (c, t);
    }
}
