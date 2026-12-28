using System;
using System.Collections.Generic;
using System.Linq;

namespace Leviathan.Sim;

public sealed record Crashed(Seat Who, Vec Pos) : GameEvent;
public sealed record Spawned(Seat Who) : GameEvent;
public sealed record StageCleared : GameEvent;
public sealed record StageBegan(Stage Stage) : GameEvent;
public sealed record DoorsMove(bool Open) : GameEvent;
public sealed record Ignited : GameEvent;
public sealed record BossDown : GameEvent;
public sealed record BossGone(Vec Pos) : GameEvent;
public sealed record MissionDone(Result Result) : GameEvent;
/// <summary>Something said on the radio: who speaks, and which line of data/Lines.cs. To: only this player hears it, or null for everyone.</summary>
public sealed record Radio(Speaker Who, string Line, Seat? To) : GameEvent;
public enum Speaker { Rook, Command }

/// <summary>Plain numbers, so whatever comes after a battle doesn't need the battle itself.</summary>
public sealed record Result(Rank Rank, double Score, int Points, int Bonus, int Deaths, double Time, int Kills);

/// <summary>What a player asks for this step.</summary>
public struct Orders { public Controls Controls; public Trigger Trigger; }

/// <summary>One person in the battle: their jet, their wingman and what only they know. A battle has a list of these.</summary>
public sealed class Seat
{
    public required Fighter Fighter;
    public Fighter? Wingman;
    public PlayerJet Own = PlayerJet.All[0];
    public int Kills, Deaths;
    /// <summary>Seconds until respawn, or 0 while flying.</summary>
    public double Down;
    public bool PullUp, HullAhead, Outside;
    /// <summary>In a leviathan's tunnel.</summary>
    public bool Inside;
    internal double FlareWait, Quiet;
    internal Missile? Warned;
    internal bool Hid;
    /// <summary>Lines already said to this player about the flight through a leviathan.</summary>
    internal readonly HashSet<string> Said = [];
    public Jet Jet => Fighter.Jet;
}

/// <summary>
/// A whole battle: everything that decides what happens, and nothing about how it looks. Runs at a fixed step whatever the screen does.
/// Drawing, sound and the display read it and listen to Events; none of them change it.
/// </summary>
public sealed class World
{
    public const double Tick = 1 / 120.0;
    private const double RespawnSeconds = 1.8;
    /// <summary>Lost per second inside a burning tunnel: about a second to live.</summary>
    private const double FireDamage = 90;

    public readonly Combat Combat;
    public readonly List<Seat> Seats = [];
    public readonly Mission Mission;
    /// <summary>The leviathan, in missions that have one.</summary>
    public readonly Boss? Boss;
    public readonly List<GameEvent> Events = [];
    public int Score; // by the whole flight
    /// <summary>Kills in quick succession multiply the points.</summary>
    public int Chain;
    public double ChainTime;
    public int StageNumber = -1;
    /// <summary>Seconds since the mission began, and since the battle was set up.</summary>
    public double Clock, Time;
    public int Steps;
    public Result? Result;
    private double stageStart, waveWait = 3;
    private bool active;       // the current stage's targets are out
    private int launched;      // fighters sent out by the leviathan so far
    private int doorCall;      // what was last said about its doors: 1 open, 2 about to shut

    public World(Mission mission, IEnumerable<PlayerJet> players, FlightTuning? flight = null, AssistTuning? assist = null)
    {
        Mission = mission;
        Combat = new(flight ?? new(), assist ?? new());
        foreach (var own in players)
        {
            var f = Combat.Add(new Jet(Vec.Zero), 0, Kind.Player);
            f.Loadout = [0, .. own.Loadout]; f.Armour = own.Armour;
            var wing = Combat.Add(new Jet(Vec.Zero), 0, Kind.Wingman);
            wing.Serves = f;
            Seats.Add(new() { Fighter = f, Wingman = wing, Own = own });
        }
        if (mission.Boss is { } b) Combat.Hull = Boss = new Boss(b.Is, new Vec(b.X, b.Is.Height, b.Z), b.Heading);
        foreach (var s in Seats) Enter(s);
    }

    public Stage? Stage => StageNumber >= 0 ? Mission.Stages[StageNumber] : null;
    /// <summary>Seconds since this stage began.</summary>
    public double StageTime => Clock - stageStart;
    public int Deaths => Seats.Sum(s => s.Deaths);
    public IEnumerable<Fighter> Enemies => Combat.Fighters.Where(f => f.Team == 1 && f.Alive);

    /// <summary>Behind the leviathan, out of reach of its guns, or where the mission says. Several players start side by side.</summary>
    private Jet StartJet(Seat s)
    {
        Vec path = Boss?.Path ?? new Vec(Math.Sin(Mission.Start.Heading), 0, -Math.Cos(Mission.Start.Heading)), pos = Boss?.Ahead(-4500) ?? Mission.Start.Pos, side = new(-path.Z, 0, path.X);
        pos += side * (Seats.IndexOf(s) * 120);
        pos = pos with { Y = Math.Max(pos.Y, Land.Height(pos.X, pos.Z) + 500) };
        return new Jet(pos, Math.Atan2(path.X, -path.Z), Combat.Flight.CruiseSpeed);
    }
    /// <summary>Puts a player in the air, at the start or after being shot down.</summary>
    private void Enter(Seat s)
    {
        Combat.Rearm(s.Fighter, StartJet(s));
        for (int i = 0; i < Arm.All.Length; i++) s.Fighter.Stock[i].Left = s.Own.Carried(i + 1);
        ResetWingman(s);
        s.Down = 0; s.PullUp = s.HullAhead = s.Inside = false;
        Events.Add(new Spawned(s));
    }
    /// <summary>Everyone is down: the shots in the air are gone, and the same stage goes on against whoever is left.</summary>
    private void Respawn()
    {
        var down = Seats.Where(s => s.Down <= 0).ToList();
        foreach (var s in down) Combat.Rearm(s.Fighter, StartJet(s));
        Combat.Missiles.Clear(); Combat.Bullets.Clear();
        Combat.Fighters.RemoveAll(f => f.Left);
        if (active) PlaceGroup([.. Enemies]);
        foreach (var s in down) Enter(s);
    }

    private static void ResetWingman(Seat s, Combat combat)
    {
        Jet p = s.Fighter.Jet; Vec right = new Vec(-p.Path.Z, 0, p.Path.X).Normal;
        combat.Rearm(s.Wingman!, new Jet(p.Pos + right * 60 + p.Path * -30, Math.Atan2(p.Path.X, -p.Path.Z), Math.Max(200, p.Speed)));
        s.Wingman!.Mind!.Leader = s.Fighter; s.Wingman.Mind.Slot = new(60, 4, -20);
    }
    private void ResetWingman(Seat s) { if (s.Wingman != null) ResetWingman(s, Combat); }

    /// <summary>Puts a group in formation some way ahead of the first player, inside the map. They cross your path or come from the side, not straight at you.</summary>
    private void PlaceGroup(List<Fighter> all)
    {
        var group = all.Where(f => !f.Ground).ToList();
        Jet p = Seats[0].Jet; double limit = Land.AreaHalf - 4000; Vec ahead = new Vec(p.Path.X, 0, p.Path.Z).Normal;
        // The first group appears nearly ahead; later ones from anywhere but directly behind.
        double spread = StageNumber <= 1 ? 0.45 : 1.9, bearing = (Combat.Random() - 0.5) * 2 * spread;
        Vec At(double b) => p.Pos + new Vec(ahead.X * Math.Cos(b) - ahead.Z * Math.Sin(b), 0, ahead.X * Math.Sin(b) + ahead.Z * Math.Cos(b)) * 5500;
        Vec spot = At(bearing);
        // Keeps the fight in the mission's region: takes the nearest direction that leads there, but never from behind.
        if (Regions.At(spot.X, spot.Z) != Mission.Region) for (int k = 1; k < 20; k++)
        {
            double b = bearing + (k % 2 == 1 ? 1 : -1) * ((k + 1) / 2) * 0.35; Vec s = At(b);
            if (Math.Abs(b) <= 1.9 && Regions.At(s.X, s.Z) == Mission.Region) { spot = s; break; }
        }
        if (Math.Max(Math.Abs(spot.X), Math.Abs(spot.Z)) > limit) spot = p.Pos + new Vec(-p.Pos.X, 0, -p.Pos.Z).Normal * 6500;
        Vec back = new Vec(p.Pos.X - spot.X, 0, p.Pos.Z - spot.Z).Normal;
        double heading = Math.Atan2(back.X, -back.Z) + (Combat.Random() < 0.5 ? -1 : 1) * (0.7 + Combat.Random() * 0.8), above = 100 + Combat.Random() * 900;
        Vec right = new(Math.Cos(heading), 0, Math.Sin(heading)), forward = new(Math.Sin(heading), 0, -Math.Cos(heading));
        for (int i = 0; i < group.Count; i++)
        {
            var f = group[i]; int row = (i + 1) / 2;
            Vec slot = new((i % 2 == 1 ? 1 : -1) * row * 70, 0, -row * 60), pos = spot + right * slot.X + forward * slot.Z;
            pos = pos with { Y = M.Clamp(p.Pos.Y + above, Land.Height(pos.X, pos.Z) + 900, 6000) };
            double hp = f.Hp;
            Combat.Rearm(f, new Jet(pos, heading, 240));
            f.Hp = hp; // damage carries over
            f.Mind!.Leader = i > 0 ? group[0] : null; f.Mind.Slot = slot;
            // The officer always leaves from the leviathan's bow.
            if (f.Kind == Kind.Courier && Boss != null) { f.Jet = new Jet(Boss.Ahead(700), Math.Atan2(Boss.Path.X, -Boss.Path.Z), 320); f.PrevPos = f.Jet.Pos; f.PrevRot = f.Jet.Rot; }
        }
    }

    /// <summary>Runs the stages of the mission in order.</summary>
    private void RunMission()
    {
        if (Result != null) return;
        Clock += Tick;
        if (active)
        {
            var now = Stage!;
            if (now.Launches is { } l && Boss != null) Launch(l, Boss);
            if (now.Hull == HullState.Open && Boss != null) CallDoors(Boss);
            if (now.Seconds > 0 && StageTime > now.Seconds) foreach (var f in Needed()) f.Left = true;
            if (!now.Goal.Met(this)) return;
            if (now.Hull == HullState.Open && Boss is { Burning: false })
            {
                Boss.Ignite();
                Events.Add(new Ignited());
                foreach (var s in Seats) Say(s, s.Inside ? "ignited-inside" : "ignited", true);
            }
            active = false; waveWait = 3;
            if (StageNumber + 1 == Mission.Stages.Length) { Finish(); return; }
            Events.Add(new StageCleared());
        }
        if ((waveWait -= Tick) > 0) return;
        var stage = Mission.Stages[++StageNumber];
        Combat.Wanted = stage.Goal;
        stageStart = Clock;
        foreach (var s in Seats) s.Fighter.Target = null;
        var group = stage.Spawn.Select(k => Combat.Add(new Jet(Vec.Zero), 1, k)).ToList();
        if (Boss != null)
        {
            Boss.Mount(group.Where(f => f.Ground));
            Boss.Unlocked = stage.Hull != HullState.Whole;
        }
        if (stage.Hull == HullState.Burning) { Boss?.Ignite(); foreach (var f in Enemies.ToList()) if (f.Mount != null) Combat.Destroy(f, null); }
        if (stage.Launches is { } launches) { var bays = group.Where(f => f.Kind == Kind.Bay).ToList(); for (int i = 0; i < bays.Count; i++) bays[i].Rails[0] = 5 + i * launches.Every / bays.Count; }
        PlaceGroup(group);
        active = true;
        Resupply();
        Events.Add(new StageBegan(stage));
        if (stage.Radio != null) SayAll(stage.Radio);
    }
    /// <summary>What still has to be destroyed in this stage.</summary>
    public List<Fighter> Needed()
    {
        return Stage is { } stage && !stage.Goal.Met(this) ? [.. Enemies.Where(f => !f.Left && stage.Goal.Wants(f.Kind))] : [];
    }
    /// <summary>Living bays send out fighters. After the first few these are worth nothing, so waiting for more never pays.</summary>
    private void Launch(Launches l, Boss boss)
    {
        foreach (var bay in Enemies.ToList()) if (bay.Kind == Kind.Bay && bay.Rails[0] <= 0 && Enemies.Count(f => f.Kind == l.Kind) < l.Most)
        {
            bay.Rails[0] = l.Every;
            Vec m = bay.Mount!.Value; int side = Math.Sign(m.X);
            var f = Combat.Add(new Jet(boss.Place(m + new Vec(side * 45, 0, 0)), Math.Atan2(boss.Path.X, -boss.Path.Z) + side * 0.8, 260), 1, l.Kind);
            if (++launched > l.Paid) f.Worth = 0;
            SayAll("launch", false);
        }
    }
    private void CallDoors(Boss boss)
    {
        double t = boss.OpenFor; int call = t <= 0 ? 0 : t < 12 ? 2 : 1;
        if (call == doorCall || StageTime < 7) return; // after the stage's own opening line
        doorCall = call;
        if (call != 2) Events.Add(new DoorsMove(call == 1));
        if (call == 1) SayAll("doors-open");
        if (call == 2) SayAll("doors-shutting");
    }
    /// <summary>The flight through the hull, as seen from the wing.</summary>
    private void TunnelTalk(Seat s)
    {
        if (Boss == null || Boss.Gone) return;
        var t = Boss.Design.Tunnel; Vec d = Boss.Local(s.Jet.Pos); bool was = s.Inside;
        s.Inside = Math.Abs(d.X) < t.X && Math.Abs(d.Y) < t.Y && d.Z < t.Stern && d.Z > t.Bow;
        if (s.Inside && !was && !Boss.Burning) Once(s, "inside");
        if (was && !s.Inside && d.Z <= t.Bow) Once(s, Boss.Burning ? "escaped" : "through");
    }
    private void Finish()
    {
        double bonus = Math.Floor(Mission.TimeBonus * M.Clamp((2.5 * Mission.Par - Clock) / (1.5 * Mission.Par), 0, 1) / 10 + 0.5) * 10, score = Math.Max(0, Score + bonus - Deaths * Mission.DeathCost);
        Result = new(Mission.RankFor(score), score, Score, (int)bonus, Deaths, Clock, Seats.Sum(s => s.Kills));
        if (Boss != null)
        {
            Boss.Falling = true;
            foreach (var f in Enemies.ToList()) if (f.Mount != null) Combat.Destroy(f, null);
            Events.Add(new BossDown());
            SayAll("breaking");
        }
        Events.Add(new MissionDone(Result));
    }
    /// <summary>A new stage brings the wingman, flares and some repairs back.</summary>
    private void Resupply()
    {
        foreach (var s in Seats)
        {
            if (s.Wingman is { Alive: false }) { ResetWingman(s); Rook(s, "rook-back", true); }
            var p = s.Fighter;
            p.Flares = Math.Max(p.Flares, Weapons.Flares);
            p.Hp = Math.Min(100, p.Hp + 40);
            for (int i = 0; i < p.Stock.Length; i++) { int room = s.Own.Carried(i + 1); p.Stock[i].Left = Math.Max(p.Stock[i].Left, Math.Min(room, p.Stock[i].Left + (int)Math.Ceiling(room / 3.0))); }
        }
    }

    /// <summary>Something a player needs to hear. The wingman says it, or COMMAND while the wingman is out. Minor lines are dropped when someone is already talking.</summary>
    private void Say(Seat s, string line, bool important = false) => Speak(s, s.Wingman is { Alive: true } ? Speaker.Rook : Speaker.Command, line, important);
    private void SayAll(string line, bool important = true) { foreach (var s in Seats) Say(s, line, important); }
    private void Once(Seat s, string line) { if (s.Said.Add(line)) Say(s, line, true); }
    /// <summary>Something only the wingman can say, about itself. Silent while it is out.</summary>
    private void Rook(Seat s, string line, bool important = false) { if (s.Wingman is { Alive: true }) Speak(s, Speaker.Rook, line, important); }
    private void Speak(Seat s, Speaker who, string line, bool important)
    {
        if (s.Quiet > 0 && !important) return;
        s.Quiet = 4;
        Events.Add(new Radio(who, line, s));
    }

    public void GiveOrder(Seat s, Order order) { if (s.Wingman == null) return; s.Wingman.Order = order; Rook(s, order switch { Order.Focus => "order-focus", Order.Cover => "order-cover", _ => "order-free" }, true); }
    public void ToggleWingmanMissiles(Seat s) { if (s.Wingman == null) return; s.Wingman.MissilesFree = !s.Wingman.MissilesFree; Rook(s, s.Wingman.MissilesFree ? "missiles-free" : "guns-only", true); }
    /// <summary>Steps through the missile types.</summary>
    public void SwitchWeapon(Seat s, int step) { var l = s.Fighter.Loadout; Combat.Select(s.Fighter, l[(Array.IndexOf(l, s.Fighter.Weapon) + step + l.Length) % l.Length]); }
    public void PickWeapon(Seat s, int n) { var l = s.Fighter.Loadout; if (n < l.Length) Combat.Select(s.Fighter, l[n]); }

    private Seat? SeatOf(Fighter? f) => Seats.Find(s => s.Fighter == f);
    private Seat? LeaderOf(Fighter? f) => f == null ? null : Seats.Find(s => s.Wingman == f);

    private void Report(GameEvent e)
    {
        if (e is Destroyed { On.Team: 1 } d)
        {
            if (SeatOf(d.By) is { } killer) killer.Kills++;
            if (d.By != null)
            {
                Chain = ChainTime > 0 ? Math.Min(Rules.ChainMax, Chain + 1) : 1;
                ChainTime = Rules.ChainSeconds;
                Score += (d.On.Worth ?? d.On.Kind.Points()) * Chain;
                int left = Enemies.Count(f => f.Kind == d.On.Kind);
                string? line = (d.On.Kind, left) switch { (Kind.Reactor, 1) => "one-reactor", (Kind.Bay, 2) => "two-bays", (Kind.Vent, 3) => "half-vents", _ => null };
                if (line != null) SayAll(line);
                else if (LeaderOf(d.By) is { } leader) Rook(leader, "splash", true);
                else if (SeatOf(d.By) is { } s) Say(s, "good-kill");
            }
        }
        else if (e is Destroyed w && LeaderOf(w.On) is { } lost) Events.Add(new Radio(Speaker.Rook, "rook-out", lost));
        else if (e is Trick t) { foreach (var s in Seats) if (t.Cloud ? s.Fighter.Target == t.By : t.By.Target == s.Fighter) Say(s, t.Cloud ? "cloud-run" : "turning", !t.Cloud); }
        else if (e is Launched l && LeaderOf(l.By) is { } a) Rook(a, "rook-missile");
        else if (e is Hit { Missile: true } h && LeaderOf(h.On) is { } b) Rook(b, "rook-hit");
    }

    /// <summary>One step of the battle, with what each player asks for, in the order of Seats.</summary>
    public void Step(ReadOnlySpan<Orders> orders)
    {
        Time += Tick; Steps++;
        if (Result == null && Seats.TrueForAll(s => s.Down > 0))
        {
            // Nobody left to see it: the battle waits, then goes on.
            foreach (var s in Seats) s.Down -= Tick;
            if (Seats.Exists(s => s.Down <= 0)) Respawn();
            return;
        }
        for (int i = 0; i < Seats.Count; i++)
        {
            var s = Seats[i];
            if (s.Down > 0) { if (Result == null && (s.Down -= Tick) <= 0) Enter(s); continue; } // once it is over, nobody comes back
            s.Fighter.PrevPos = s.Jet.Pos; s.Fighter.PrevRot = s.Jet.Rot;
            Combat.Fly(s.Fighter, orders[i].Controls, orders[i].Trigger, s.Own.Flight(Combat.Flight), Tick);
        }
        if (Boss is { Gone: false }) Boss.Step(Tick, Combat.Fighters);
        if (Boss is { Gone: true } && Combat.Fighters.RemoveAll(f => f.Mount != null) > 0) Events.Add(new BossGone(Boss.Pos));
        Combat.Step(Tick);
        foreach (var e in Combat.Events) { Events.Add(e); Report(e); }
        Combat.Events.Clear();
        foreach (var s in Seats) if (s.Down <= 0) Watch(s);
        ChainTime = Math.Max(0, ChainTime - Tick);
        RunMission();
        foreach (var s in Seats) if (s.Down <= 0) CheckCrash(s);
    }

    /// <summary>Fire, warnings and flares: what one player needs told or given.</summary>
    private void Watch(Seat s)
    {
        var p = s.Fighter;
        if (Boss?.InFire(p.Jet.Pos) == true) { p.Hp -= FireDamage * Tick; if (p.Hp <= 0) p.Alive = false; }
        TunnelTalk(s);
        s.Quiet = Math.Max(0, s.Quiet - Tick);
        if (p.Flares >= Weapons.Flares) s.FlareWait = Weapons.FlareRegrow;
        else if ((s.FlareWait -= Tick) <= 0) { p.Flares++; s.FlareWait = Weapons.FlareRegrow; }
        if (Combat.Threat(p) is { } threat && threat != s.Warned) { s.Warned = threat; Say(s, "missile", true); }
        bool hidden = p.Cover > 0.7;
        if (hidden && !s.Hid && Enemies.Any(f => f.Target == p)) Say(s, "hidden");
        s.Hid = hidden;
    }
    private void CheckCrash(Seat s)
    {
        Jet jet = s.Jet;
        if (jet.Pos.Y < Land.Surface(jet.Pos.X, jet.Pos.Z) + 1.5 || !s.Fighter.Alive || (Boss is { Gone: false } && Boss.Hits(jet.Pos)))
        {
            s.Fighter.Alive = false;
            if (Result == null) s.Deaths++;
            s.Down = RespawnSeconds; s.PullUp = s.HullAhead = false;
            Events.Add(new Crashed(s, jet.Pos));
            return;
        }
        if (Steps % 12 == 0) { s.PullUp = HeadingForGround(jet); s.HullAhead = HeadingForHull(jet); }
        s.Outside = Math.Max(Math.Abs(jet.Pos.X), Math.Abs(jet.Pos.Z)) > Land.AreaHalf - 2000;
    }
    private bool HeadingForHull(Jet jet)
    {
        if (Boss == null || Boss.Gone) return false;
        for (int i = 1; i <= 5; i++) { double t = i * 0.4; if (Boss.Hits(jet.Pos + (jet.Path * (jet.Speed * t) - Boss.Path * (Boss.Design.Speed * t)))) return true; }
        return false;
    }
    private static bool HeadingForGround(Jet jet)
    {
        for (int i = 1; i <= 8; i++) { Vec p = jet.Pos + jet.Path * (jet.Speed * i * 0.3); if (p.Y < Land.Surface(p.X, p.Z)) return true; }
        return false;
    }
}
