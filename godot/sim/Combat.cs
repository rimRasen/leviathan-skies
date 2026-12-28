using System;
using System.Collections.Generic;
using System.Linq;

namespace Leviathan.Sim;

public struct Trigger { public bool Gun, Missile, Flares; }
/// <summary>Wingman orders, as in Ace Combat 8.</summary>
public enum Order { Focus, Free, Cover }

public sealed class Fighter(int id, int team, Kind kind, Jet jet)
{
    public readonly int Id = id;
    public readonly int Team = team; // 0: the player's side, 1: the enemy, 2: takes no part
    public readonly Kind Kind = kind;
    public Jet Jet = jet;
    public Vec PrevPos = jet.Pos;
    public Quat PrevRot = jet.Rot;
    public double Hp = 100, MaxHp = 100;
    public bool Alive = true;
    public double ShotWait;                  // seconds before the other side's pilots may fire another missile at it
    public int Missiles, Flares, Ammo;
    public readonly double[] Rails = [0, 0]; // seconds until each is ready
    public double FlareTime;                 // seconds the current burst still works
    public double GunWait;
    public Fighter? Target;
    public readonly HashSet<int> Toured = []; // targets already offered while tapping through them
    public double Lock;                      // 0..1
    public bool Left;                        // out of the fight, though alive
    public Vec? Mount;                       // place on a leviathan, if part of it
    public double Cover;                     // how deep in cloud, 0..1
    /// <summary>Missile in use: 0 is the standard one, then the special ones in Arm.All.</summary>
    public int Weapon;
    public int[] Loadout = [0, 1, 2, 3, 4];
    public double Armour = 1;                // divides damage taken
    /// <summary>Of each special missile: how many are left, and seconds to reload.</summary>
    public readonly (int Left, double Wait)[] Stock = new (int, double)[Arm.All.Length];
    /// <summary>Of the special missile in use, 0..1 per target, oldest first.</summary>
    public readonly List<(Fighter On, double Lock)> Locks = [];
    public Mind? Mind;
    /// <summary>A wingman: whose, what they were told, and whether they may use missiles.</summary>
    public Fighter? Serves;
    public Order Order = Order.Free;
    public bool MissilesFree = true;
    /// <summary>Points, where they differ from the usual for its kind.</summary>
    public int? Worth;

    /// <summary>Nobody on the player's side has seen yet what it is. It may be an enemy or a civilian.</summary>
    public bool Unknown;
    /// <summary>Goes for the convoy first, and for jets only when bothered.</summary>
    public bool Raids;
    /// <summary>A pilot with a name, who flies in their own way.</summary>
    public string? Name; public PilotType? Own;
    /// <summary>Where on the road, if it drives.</summary>
    public Ride? Ride;

    public PilotType Pilot => Own ?? Kind.Pilot();
    public string Label => Unknown ? "UNKNOWN" : Name ?? Kind.Label();
    public bool Ground => Kind.IsGround();
    public double LockOn(Fighter o) { foreach (var l in Locks) if (l.On == o) return l.Lock; return -1; }
}

public sealed class Missile
{
    public required int Id;
    public Vec Pos, Prev, Dir;
    public double Speed, Age, Blind;
    public required Fighter Owner;
    public Fighter? Target;
    public bool Decoyed, Fooled;
    public Arm? Arm;
    /// <summary>How easy it is to dodge, from how it was fired. 1 is average.</summary>
    public double? Shot;
}
public sealed class Bullet { public Vec Pos, Prev, Vel; public double Age; public required Fighter Owner; }

public sealed class Bomb { public required int Id; public Vec Pos, Prev, Vel; public required Fighter Owner; }

public abstract record GameEvent;
public sealed record Launched(Fighter By, Vec Pos) : GameEvent;
public sealed record FlaresOut(Fighter By, Vec Pos) : GameEvent;
public sealed record GunFired(Fighter By) : GameEvent;
/// <summary>An enemy about to do something worth a warning: running for a cloud, or turning on its hunter.</summary>
public sealed record Trick(Fighter By, bool Cloud) : GameEvent;
/// <summary>The first bomb of a row has been dropped.</summary>
public sealed record BombsAway(Fighter By) : GameEvent;
public sealed record BombBurst(Vec Pos) : GameEvent;
/// <summary>Now it is clear what an unknown aircraft is.</summary>
public sealed record Recognised(Fighter By, Fighter What) : GameEvent;
/// <summary>A truck reached the end of the road.</summary>
public sealed record GotHome(Fighter Truck) : GameEvent;
/// <summary>A head-on charge at a player.</summary>
public sealed record Charge(Fighter By) : GameEvent;
public sealed record Hit(Fighter By, Fighter On, Vec Pos, bool Missile) : GameEvent;
public sealed record Destroyed(Fighter? By, Fighter On, Vec Pos) : GameEvent;
public sealed record Missed(Fighter By, Fighter? On, Vec Pos, bool Decoyed) : GameEvent;
/// <summary>A missile hit the hull, not a part of it.</summary>
public sealed record Struck(Fighter By, Vec Pos) : GameEvent;

public sealed class Combat(FlightTuning flight, AssistTuning assist, uint seed = 12345)
{
    public List<Fighter> Fighters = [];
    public readonly List<Missile> Missiles = [];
    public readonly List<Bullet> Bullets = [];
    public readonly List<Bomb> Bombs = [];
    public readonly List<GameEvent> Events = [];
    public Level Level = Level.Pilot;
    /// <summary>Kinds that matter for the objective: offered first as targets.</summary>
    public Goal? Wanted;
    /// <summary>The leviathan in this mission: its hull stops shots and locks, and jets steer round it.</summary>
    public Boss? Hull;
    /// <summary>The trucks to bring home, in missions that have them.</summary>
    public Convoy? Convoy;
    public readonly FlightTuning Flight = flight;
    private Dice dice = new(seed);
    private int nextId, nextShot, steps;
    private readonly Dictionary<int, bool> lines = []; // clear lines of sight, refreshed 20 times a second

    public double Random() => dice.Next();
    /// <summary>Everyone flown by a person. There may be several: never assume one.</summary>
    public IEnumerable<Fighter> Players => Fighters.Where(f => f.Kind == Kind.Player);
    /// <summary>Whom this one may go for. Players can also aim at an aircraft nobody has recognised yet; their wingmen won't.</summary>
    public IEnumerable<Fighter> FoesOf(Fighter f) => Fighters.Where(o => o.Alive && o.Team != f.Team && (o.Unknown ? f.Kind == Kind.Player : o.Team != 2 && f.Team != 2));
    /// <summary>Everyone a shot from this one can hit: also those who take no part.</summary>
    private IEnumerable<Fighter> InTheWay(Fighter f) => Fighters.Where(o => o.Alive && o.Team != f.Team);
    /// <summary>Someone has left the battle: nobody aims at them any more.</summary>
    public void Forget(Fighter gone)
    {
        foreach (var f in Fighters) { if (f.Target == gone) { f.Target = null; f.Lock = 0; } f.Locks.RemoveAll(l => l.On == gone); if (f.Mind?.Leader == gone) f.Mind.Leader = null; }
        foreach (var m in Missiles) if (m.Target == gone) m.Target = null;
    }

    public Fighter Add(Jet jet, int team, Kind kind)
    {
        var f = new Fighter(nextId++, team, kind, jet);
        Rearm(f, jet);
        Fighters.Add(f);
        return f;
    }
    public void Rearm(Fighter f, Jet jet)
    {
        var type = f.Kind != Kind.Player && !f.Ground ? f.Pilot : null;
        f.Jet = jet; f.PrevPos = jet.Pos; f.PrevRot = jet.Rot; f.Hp = f.MaxHp = f.Kind.MaxHp(); f.Alive = true;
        f.Missiles = Weapons.Missiles; f.Rails[0] = f.Rails[1] = 0; f.Flares = type?.Flares ?? Weapons.Flares; f.FlareTime = 0; f.Ammo = Weapons.Ammo; f.Lock = 0; f.Target = null; f.ShotWait = 0;
        f.Mind = type != null ? new Mind { Look = f.Id % 12 / 120.0 } : null;
        f.Cover = 0; f.Locks.Clear();
        for (int i = 0; i < f.Stock.Length; i++) f.Stock[i] = (Arm.All[i].Ammo, 0);
    }

    /// <summary>Is there no ground in the way?</summary>
    public static bool ClearLine(Vec a, Vec b)
    {
        for (int i = 1; i < 14; i++) { Vec p = a + (b - a) * (i / 14.0); if (Land.Under(p.X, p.Y, p.Z)) return false; }
        return true;
    }
    /// <summary>How many pilots other than `except` are pressing an attack on `on`.</summary>
    public int Attackers(Fighter on, Fighter except) => Fighters.Count(o => o != except && o.Alive && o.Target == on && o.Mind?.Mood == Mood.Attack);
    /// <summary>The nearest missile still chasing this fighter.</summary>
    public Missile? Threat(Fighter f)
    {
        Missile? best = null; double near = double.PositiveInfinity;
        foreach (var m in Missiles) if (m.Target == f && !m.Decoyed) { double d = (m.Pos - f.Jet.Pos).Length; if (d < near) { near = d; best = m; } }
        return best;
    }
    /// <summary>Steps through the targets from the one nearest the nose outwards.</summary>
    public void NextTarget(Fighter f)
    {
        Vec nose = f.Jet.Rot.Nose;
        double Off(Fighter o)
        {
            Vec to = o.Jet.Pos - f.Jet.Pos; double r = to.Length;
            return r * (1.6 - nose.Dot(to * (1 / r))) * (Wanted != null && !(Wanted.Wants(o.Kind) && !o.Left) ? 3 : 1) * (Suits(f, o) ? 1 : 8);
        }
        var foes = FoesOf(f).OrderBy(Off).ToList();
        if (f.Target == null) f.Toured.Clear(); else f.Toured.Add(f.Target.Id);
        var next = foes.Find(o => !f.Toured.Contains(o.Id));
        if (next == null) { f.Toured.Clear(); if (f.Target != null) f.Toured.Add(f.Target.Id); next = foes.Find(o => o != f.Target) ?? foes.FirstOrDefault(); }
        f.Target = next;
        f.Lock = 0;
    }
    /// <summary>Can the missile in use hit this target? A leviathan's parts count as both air and ground.</summary>
    public bool Suits(Fighter f, Fighter o) => f.Weapon == 0 || o.Mount != null || o.Ground == Arm.All[f.Weapon - 1].HitsGround;
    /// <summary>Picks a missile type, and a target it can hit.</summary>
    public void Select(Fighter f, int weapon)
    {
        f.Weapon = weapon; f.Locks.Clear();
        if (f.Target != null && !Suits(f, f.Target) && FoesOf(f).Any(o => Suits(f, o))) { f.Toured.Clear(); NextTarget(f); }
    }
    /// <summary>Whether `f` has an unblocked view of `o`.</summary>
    public bool Sees(Fighter f, Fighter o)
    {
        int k = f.Id * 4096 + o.Id;
        if (!lines.TryGetValue(k, out bool clear)) lines[k] = clear = ClearLine(f.Jet.Pos, o.Jet.Pos) && !(Hull?.Blocks(f.Jet.Pos, o.Jet.Pos) ?? false);
        return clear;
    }

    public void Step(double dt)
    {
        if (steps++ % 6 == 0) { lines.Clear(); foreach (var f in Fighters) if (f.Alive && !f.Ground) f.Cover = Clouds.At(f.Jet.Pos); }
        foreach (var f in Fighters)
        {
            if (!f.Alive) continue;
            f.ShotWait = Math.Max(0, f.ShotWait - dt);
            if (f.Ground) { RunGun(f, dt); continue; }
            if (f.Mind != null) FlyPilot(f, f.Pilot, dt);
            if (f.Alive) UpdateLock(f, dt);
        }
        MoveMissiles(dt);
        MoveBullets(dt);
        MoveBombs(dt);
    }

    /// <summary>Guns on a hull, a car or the ground: they watch and shoot in bursts.</summary>
    private void RunGun(Fighter f, double dt)
    {
        f.GunWait -= dt; f.Rails[0] -= dt;
        var type = f.Kind.Ground();
        if (!type.Guns) return;
        double Gap(Fighter o) => (o.Jet.Pos - f.Jet.Pos).Length;
        var seen = FoesOf(f).Where(o => (!o.Ground || (type.Hunts && Convoy.Finds(f, o))) && Gap(o) < type.Reach && o.Cover < 0.6 && Sees(f, o)).OrderBy(o => Gap(o) - (o.Ground ? 5000 : 0)).ToList();
        var t = f.Target != null && seen.Contains(f.Target) ? f.Target : seen.FirstOrDefault();
        if (t != f.Target) { f.Target = t; f.Lock = 0; }
        if (t == null || f.GunWait > 0) return;
        Vec up = f.Jet.Pos + new Vec(0, f.Mount is { Y: < 0 } ? -7 : 7, 0);
        f.Ammo--;
        f.GunWait = f.Ammo % 12 == 0 ? 1.6 : 1 / Rules.GunSiteRate;
        Vec aim = (LeadPoint(f, t, Weapons.GunSpeed) - up).Normal, spread = new((Random() - 0.5) * Rules.TurretSpread, (Random() - 0.5) * Rules.TurretSpread, (Random() - 0.5) * Rules.TurretSpread);
        Bullets.Add(new() { Pos = up, Prev = up, Vel = (aim + spread).Normal * Weapons.GunSpeed, Owner = f });
    }

    private void FlyPilot(Fighter f, PilotType type, double dt)
    {
        f.PrevPos = f.Jet.Pos; f.PrevRot = f.Jet.Rot;
        var (c, trigger) = Ai.Decide(f, type, this, dt);
        Fly(f, c, trigger, Flight.Scaled(type.Turn * (f.Team == 1 ? Level.Turn : 1), type.Thrust), dt);
        if (trigger.Missile && f.Target != null) f.Target.ShotWait = Level.Gap;
        Vec p = f.Jet.Pos;
        if (p.Y < 2 || Land.Under(p.X, p.Y - 2, p.Z) || (Hull?.Hits(p) ?? false))
            // Flew into a hill or a hull while chasing a player: that player's kill.
            Destroy(f, f.Team == 1 && f.Target?.Kind == Kind.Player && f.Mind?.Mood == Mood.Attack ? f.Target : null);
    }
    public void Fly(Fighter f, in Controls c, Trigger trigger, FlightTuning flight, double dt)
    {
        f.Jet.Step(Pilot.Fly(f.Jet, c, assist, flight), flight, dt);
        UseWeapons(f, trigger, dt);
    }

    private void UseWeapons(Fighter f, Trigger t, double dt)
    {
        Vec nose = f.Jet.Rot.Nose;
        for (int i = 0; i < 2; i++) f.Rails[i] = Math.Max(0, f.Rails[i] - dt);
        f.FlareTime = Math.Max(0, f.FlareTime - dt);
        f.GunWait -= dt;
        for (int i = 0; i < f.Stock.Length; i++) f.Stock[i].Wait = Math.Max(0, f.Stock[i].Wait - dt);
        void Fire(Vec pos, Vec dir, Fighter? at, Arm? arm)
        {
            Missiles.Add(new() { Id = nextShot++, Pos = pos, Prev = pos, Dir = dir, Speed = f.Jet.Speed + 60, Owner = f, Target = at, Arm = arm });
            Events.Add(new Launched(f, pos));
        }
        if (t.Missile && f.Weapon > 0)
        {
            var arm = Arm.All[f.Weapon - 1]; ref var stock = ref f.Stock[f.Weapon - 1];
            var ready = f.Locks.Where(l => l.Lock >= 1 && l.On.Alive).Select(l => l.On).Take(stock.Left).ToList();
            if (ready.Count > 0 && stock.Wait <= 0)
            {
                stock = (stock.Left - ready.Count, arm.Reload);
                for (int i = 0; i < ready.Count; i++)
                {
                    int side = i % 2 == 1 ? 1 : -1;
                    // They fan out first, then close in.
                    Fire(f.Jet.Pos + f.Jet.Rot.Rotate(new Vec(side * (2 + i), -1, 0)), (nose + f.Jet.Rot.Rotate(new Vec(side * (0.08 + 0.05 * i), 0.05, 0))).Normal, ready[i], arm);
                }
            }
        }
        else if (t.Missile && f.Missiles > 0)
        {
            int rail = f.Rails[0] == 0 ? 0 : f.Rails[1] == 0 ? 1 : -1;
            if (rail >= 0)
            {
                f.Rails[rail] = Weapons.ReloadSeconds; f.Missiles--;
                Fire(f.Jet.Pos + f.Jet.Rot.Rotate(new Vec(rail == 1 ? 3 : -3, -1, 0)), nose, f.Lock >= 1 ? f.Target : null, null);
            }
        }
        if (t.Flares && f.Flares > 0 && f.FlareTime <= 0) { f.Flares--; f.FlareTime = 1.5; Events.Add(new FlaresOut(f, f.Jet.Pos)); }
        if (t.Gun && f.GunWait <= 0 && f.Ammo > 0)
        {
            f.GunWait = 1 / Weapons.GunRate; f.Ammo--;
            double a = (Random() - 0.5) * 0.006, b = (Random() - 0.5) * 0.006;
            Vec pos = f.Jet.Pos + nose * 9;
            Bullets.Add(new() { Pos = pos, Prev = pos, Vel = f.Jet.Path * f.Jet.Speed + Quat.FromRotation(new Vec(a, b, 0)).Rotate(nose) * Weapons.GunSpeed, Owner = f });
            Events.Add(new GunFired(f));
        }
    }

    private void UpdateLock(Fighter f, double dt)
    {
        if (f.Target is { Alive: false }) f.Target = null;
        if (f.Target == null && f.Mind == null) NextTarget(f);
        if (f.Target == null) { f.Lock = 0; return; }
        f.Lock = M.Clamp(f.Lock + Seek(f, f.Target, Weapons.LockRange, Weapons.LockAngle, Weapons.LockSeconds, dt), 0, 1);
        if (f.Weapon == 0) { f.Locks.Clear(); return; }
        var arm = Arm.All[f.Weapon - 1];
        // Some lock several at once, starting with the current target.
        List<Fighter> wanted = arm.Targets == 1 ? [f.Target] : [f.Target, .. FoesOf(f).Where(o => o != f.Target)];
        f.Locks.RemoveAll(l => !l.On.Alive || !wanted.Contains(l.On));
        foreach (var o in wanted)
        {
            if (!Suits(f, o)) continue;
            int at = f.Locks.FindIndex(l => l.On == o);
            if (at < 0 && f.Locks.Count >= arm.Targets) continue;
            double locked = (at < 0 ? 0 : f.Locks[at].Lock) + Seek(f, o, arm.Range, arm.Angle, arm.LockSeconds, dt);
            if (locked <= 0) { if (at >= 0) f.Locks.RemoveAt(at); }
            else if (at < 0) f.Locks.Add((o, Math.Min(1, locked)));
            else f.Locks[at] = (o, Math.Min(1, locked));
        }
    }
    /// <summary>How much a lock grows or fades this step. Hills and hulls block it; cloud around either jet slows it and shortens its reach.</summary>
    private double Seek(Fighter f, Fighter o, double reach, double angle, double seconds, double dt)
    {
        Vec to = o.Jet.Pos - f.Jet.Pos; double range = to.Length, cover = Math.Max(f.Cover, o.Cover);
        bool seen = range < reach * (1 - Weapons.CloudRange * cover) && f.Jet.Rot.Nose.Dot(to * (1 / range)) > Math.Cos(angle * M.Deg) && Sees(f, o);
        return seen ? dt / seconds * (1 - Weapons.CloudLock * cover) : -dt * 3;
    }
    /// <summary>Judged once, at launch: far off or from in front gives the target time to act.</summary>
    private static double JudgeShot(Missile m)
    {
        var t = m.Target!; Vec to = t.Jet.Pos - m.Pos; double range = to.Length, far = M.Clamp((range - Rules.ShotNear) / (Rules.ShotFar - Rules.ShotNear), 0, 1);
        bool front = t.Jet.Rot.Nose.Dot(to * (1 / Math.Max(1, range))) < -0.3;
        return (Rules.NearChance + (Rules.FarChance - Rules.NearChance) * far) * (front ? Rules.FrontShot : 1);
    }

    private void MoveMissiles(double dt) => Missiles.RemoveAll(m => !MoveMissile(m, dt));
    /// <summary>False when it is spent.</summary>
    private bool MoveMissile(Missile m, double dt)
    {
        if (m.Target != null) m.Shot ??= JudgeShot(m);
        m.Age += dt; m.Prev = m.Pos;
        double speed = m.Arm?.Speed ?? Weapons.MissileSpeed, agility = m.Arm?.Turn ?? Weapons.MissileTurn, damage = m.Arm?.Damage ?? Weapons.MissileDamage;
        m.Speed += (speed - m.Speed) * Math.Min(1, dt * 2.5);
        var t = m.Target;
        if (t != null && !m.Decoyed)
        {
            Vec to = t.Jet.Pos - m.Pos; double range = to.Length;
            if (t.Cover > 0.6) m.Blind += dt;
            if (t.FlareTime > 0 && range < Weapons.FlareRange) m.Decoyed = m.Fooled = true;
            else if (m.Blind > Weapons.CloudBlind) m.Decoyed = true;
            else if (!t.Alive || to.Dot(m.Dir) < 0.35 * range) m.Decoyed = m.Age > 0.6; // lost sight of it
            else
            {
                // Proportional navigation: turn in step with how fast the line to the target swings.
                Vec drift = t.Jet.Path * t.Jet.Speed - m.Dir * m.Speed, turn = to.Cross(drift) * (3.5 / (range * range));
                turn += m.Dir.Cross(to * (1 / range)) * 0.8; // and lean towards it
                // As in Ace Combat 8, a high-G turn or post-stall flip close in shakes a missile off.
                bool dodging = range < Weapons.DodgeRange && Math.Max(t.Jet.HighG, t.Jet.PostStall) > 0.5;
                // Extra bite just after launch, so close crossing shots can come round.
                double max = agility * M.Deg * (m.Age < 1.2 ? 1.8 : 1) * (dodging ? Weapons.DodgeGrip : 1) * (1 - 0.5 * t.Cover), size = turn.Length;
                if (size > max) turn *= max / size;
                m.Dir = Quat.FromRotation(turn * dt).Rotate(m.Dir).Normal;
            }
            if (m.Decoyed) Events.Add(new Missed(m.Owner, t, m.Pos, m.Fooled));
        }
        // Fooled: it dives after the falling flare.
        if (m.Fooled) m.Dir = (m.Dir + new Vec(0, -Weapons.MissileTurn * M.Deg * dt * 1.5, 0)).Normal;
        m.Pos += m.Dir * (m.Speed * dt);
        foreach (var f in InTheWay(m.Owner).ToList()) if (Passed(m.Prev, m.Pos, f) < 13 + Wide(f))
        {
            if (m.Arm is { Blast: > 0 } arm) foreach (var o in InTheWay(m.Owner).ToList())
                if (o != f && (o.Jet.Pos - m.Pos).Length < arm.Blast && !(Hull?.Blocks(m.Pos, o.Jet.Pos) ?? false)) Damage(o, damage, m.Owner, o.Jet.Pos, true);
            if (f.Alive) Damage(f, damage, m.Owner, m.Pos, true);
            return false;
        }
        if (Hull?.Blocks(m.Prev, m.Pos) ?? false)
        {
            if (t != null && !m.Decoyed) Events.Add(new Missed(m.Owner, t, m.Pos, false));
            Events.Add(new Struck(m.Owner, m.Prev));
            return false;
        }
        if (m.Age > (m.Arm?.Seconds ?? Weapons.MissileSeconds) || Land.Under(m.Pos.X, m.Pos.Y, m.Pos.Z))
        {
            if (t != null && !m.Decoyed) Events.Add(new Missed(m.Owner, t, m.Pos, false));
            return false;
        }
        return true;
    }
    private void MoveBullets(double dt) => Bullets.RemoveAll(b =>
    {
        b.Age += dt; b.Prev = b.Pos;
        b.Pos += b.Vel * dt;
        foreach (var f in Fighters) if (f.Alive && f.Team != b.Owner.Team && Passed(b.Prev, b.Pos, f) < Weapons.GunRadius + Wide(f)) { Damage(f, Weapons.GunDamage, b.Owner, b.Pos, false); return true; }
        return !(b.Age < Weapons.GunRange / Weapons.GunSpeed && !Land.Under(b.Pos.X, b.Pos.Y, b.Pos.Z) && !(Hull?.Blocks(b.Prev, b.Pos) ?? false));
    });

    /// <summary>Drops a bomb, which keeps the jet's own speed.</summary>
    public void Drop(Fighter f, bool first)
    {
        Bombs.Add(new() { Id = nextShot++, Pos = f.Jet.Pos, Prev = f.Jet.Pos, Vel = f.Jet.Path * f.Jet.Speed, Owner = f });
        if (first) Events.Add(new BombsAway(f));
    }
    private void MoveBombs(double dt) => Bombs.RemoveAll(b =>
    {
        b.Prev = b.Pos; b.Vel += new Vec(0, -Rules.Fall * dt, 0); b.Pos += b.Vel * dt;
        if (b.Pos.Y > Land.Surface(b.Pos.X, b.Pos.Z)) return false;
        Events.Add(new BombBurst(b.Pos));
        foreach (var f in InTheWay(b.Owner).ToList()) { double d = (f.Jet.Pos - b.Pos).Length; if (d < Rules.BombBlast) Damage(f, Rules.BombDamage * Math.Min(1, 1.6 * (1 - d / Rules.BombBlast)), b.Owner, f.Jet.Pos, true); }
        return true;
    });

    private void Damage(Fighter f, double amount, Fighter by, Vec pos, bool missile)
    {
        f.Hp -= amount * (f.Kind == Kind.Wingman ? Rules.WingmanDamage : f.Kind != Kind.Player ? 1 : Level.Damage) / f.Armour;
        Events.Add(new Hit(by, f, pos, missile));
        if (f.Hp <= 0) Destroy(f, by);
    }
    public void Destroy(Fighter f, Fighter? by)
    {
        if (!f.Alive) return;
        f.Alive = false; f.Hp = 0;
        Events.Add(new Destroyed(by, f, f.Jet.Pos));
    }

    private static double Wide(Fighter f) => f.Ground ? f.Kind.Ground().Wide : 0;
    /// <summary>Closest the two came during this step, so fast shots can't skip through a target.</summary>
    private static double Passed(Vec prev, Vec pos, Fighter f)
    {
        Vec a = prev - f.PrevPos, d = pos - f.Jet.Pos - a;
        double t = M.Clamp(-a.Dot(d) / Math.Max(1e-9, d.Dot(d)), 0, 1);
        return (a + d * t).Length;
    }
    /// <summary>Where to point the gun so rounds and target arrive together.</summary>
    public static Vec LeadPoint(Fighter from, Fighter to, double gunSpeed)
    {
        Vec rel = to.Jet.Path * to.Jet.Speed - from.Jet.Path * from.Jet.Speed;
        return to.Jet.Pos + rel * ((to.Jet.Pos - from.Jet.Pos).Length / gunSpeed);
    }
}
