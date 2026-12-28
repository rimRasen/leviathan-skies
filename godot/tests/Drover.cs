using System;
using System.Collections.Generic;
using System.Linq;
using Leviathan.Sim;

/// <summary>What the DROVER mission promises.</summary>
static class Drover
{
    private static readonly Orders still = new() { Controls = Controls.Neutral with { Autopilot = true } };
    private static readonly Tunnel tunnel = Design.Drover.Tunnel;

    private static World Fresh(params int[] jets) => new(Mission.Drover, (jets.Length > 0 ? jets : [0]).Select(j => PlayerJet.All[j]));
    private static void StepAll(World w, Orders first) { var orders = new Orders[w.Seats.Count]; Array.Fill(orders, still); orders[0] = first; w.Step(orders); w.Events.Clear(); }
    /// <summary>Flies on, unharmed and well away.</summary>
    private static void Wait(World w)
    {
        for (int i = 0; i < w.Seats.Count; i++) { var f = w.Seats[i].Fighter; f.Hp = 100; f.Jet.Pos = w.Boss!.Pos + new Vec(i * 100, 2500, 0); }
        StepAll(w, still);
    }
    private static void Reach(World w, int stage)
    {
        for (int i = 0; i < 120 * 60 && w.StageNumber < stage; i++) { foreach (var f in w.Needed()) w.Combat.Destroy(f, w.Seats[0].Fighter); Wait(w); }
        Check.That(w.StageNumber == stage, $"reaches stage {stage}");
        Wait(w);
    }

    public static void Tunnel()
    {
        for (int n = 0; n < PlayerJet.All.Length; n++)
        {
            var w = Fresh(n); Reach(w, 1);
            Boss b = w.Boss!; var s = w.Seats[0]; var p = s.Fighter; string name = s.Own.Name;
            while (b.Doors < 1) Wait(w);
            p.Jet = new Jet(b.Place(new(150, 60, 2600)), Math.Atan2(b.Path.X, -b.Path.Z), 250); // off to one side, as you would be
            int inside = 0; double wait = 0;
            for (int i = 0; i < 120 * 40 && w.StageNumber == 1 && s.Deaths == 0; i++)
            {
                Vec l = b.Local(p.Jet.Pos); var c = Controls.Neutral; var g = new Trigger();
                if (Math.Abs(l.Z) < 350) inside++;
                p.Hp = 100; // this is about the tunnel, not the fighters
                c.Aim = (b.Place(new(0, 0, l.Z > tunnel.Stern + 350 ? tunnel.Stern : l.Z - 350)) - p.Jet.Pos).Normal;
                c.Throttle = b.Burning ? 1 : p.Jet.Speed < 230 ? 0.6 : 0.4; // the fire is behind you
                p.Target = w.Enemies.FirstOrDefault(f => f.Kind == Kind.Reactor && b.Local(f.Jet.Pos).Z < l.Z) ?? p.Target;
                g.Missile = p.Lock >= 1 && p.Target?.Kind == Kind.Reactor && (wait -= World.Tick) <= 0;
                if (g.Missile) wait = 1;
                StepAll(w, new() { Controls = c, Trigger = g });
            }
            Check.That(s.Deaths == 0, $"{name} gets through");
            Check.That(inside > 120, $"{name} really was inside");
            Check.That(!w.Enemies.Any(f => f.Kind == Kind.Reactor), $"{name} gets both reactors on the way");
            for (int i = 0; i < 120 * 4; i++) Wait(w);
            Check.That(w.StageNumber == 2 && b.Burning, $"{name} has beaten it");
        }
    }
    public static void EitherWay()
    {
        Check.Near(Mission.Drover.FairScore, 8100, 0, "points on offer");
        foreach (var kind in new[] { Kind.Reactor, Kind.Vent })
        {
            var w = Fresh(); Reach(w, 1);
            foreach (var f in w.Enemies.ToList()) if (f.Kind == kind) w.Combat.Destroy(f, w.Seats[0].Fighter);
            Check.That(w.Needed().Count == 0, $"{kind} is enough");
            for (int i = 0; i < 120 * 90 && w.Result == null; i++) Wait(w);
            Check.That(w.Result != null && w.Boss!.Falling, $"it falls after {kind}, even when nobody catches the officer");
            for (int i = 0; i < 120 * 40 && !w.Boss!.Gone; i++) Wait(w);
            Check.That(w.Boss!.Gone, "it reaches the ground");
        }
    }
    public static void Bays()
    {
        var w = Fresh(); int most = 0; var known = new HashSet<int>();
        for (int i = 0; i < 120 * 60; i++) { Wait(w); foreach (var f in w.Enemies) if (f.Kind == Kind.Jackal) known.Add(f.Id); most = Math.Max(most, w.Enemies.Count(f => f.Kind == Kind.Jackal)); }
        Check.That(most is > 1 and <= 4, $"at most four fighters at once, saw {most}");
        foreach (var f in w.Enemies.ToList()) w.Combat.Destroy(f, w.Seats[0].Fighter);
        int before = known.Count;
        for (int i = 0; i < 120 * 50; i++) { Wait(w); foreach (var f in w.Enemies) if (f.Kind == Kind.Jackal) known.Add(f.Id); }
        Check.That(known.Count == before, "no bays, no more fighters");
    }

    /// <summary>Two players: each has a wingman and a life of their own, and enemies go for both.</summary>
    public static void TwoPlayers()
    {
        var w = Fresh(0, 1); Autoplay a = new(w, 0), b = new(w, 1); var hunted = new HashSet<int>(); bool oneDown = false;
        for (int i = 0; i < 120 * 600 && w.Result == null; i++)
        {
            w.Step([a.Next(), b.Next()]); w.Events.Clear();
            foreach (var f in w.Enemies) if (f.Target is { Kind: Kind.Player } t) hunted.Add(t.Id);
            if (w.Seats[0].Down > 0 != w.Seats[1].Down > 0) oneDown = true;
        }
        Check.That(w.Result != null, "two players finish the mission");
        Check.That(hunted.Count == 2, "enemies hunt both players");
        Check.That(w.Seats.All(s => s.Kills > 0), "both get kills");
        Console.WriteLine($"      two players: {w.Result!.Time:0} s, score {w.Result.Score}, deaths {w.Seats[0].Deaths} and {w.Seats[1].Deaths}, one down while the other flew on: {oneDown}");
    }

    /// <summary>A copy taken in the middle of a fight goes on exactly like the original.</summary>
    public static void Copies()
    {
        static string State(World w) => string.Join('|', w.Combat.Fighters.Select(f => $"{f.Id} {f.Jet.Pos} {f.Hp} {f.Target?.Id} {f.Mind?.Mood}")) + $" {w.Score} {w.Combat.Missiles.Count} {w.Boss!.Pos}";
        var w = Fresh(0, 2); Autoplay[] pilots = [new(w, 0), new(w, 1)];
        for (int i = 0; i < 120 * 70; i++) { w.Step([pilots[0].Next(), pilots[1].Next()]); w.Events.Clear(); }
        var copy = Snapshot.Copy(w); Check.That(copy.Combat.Fighters[0] != w.Combat.Fighters[0] && copy.Seats[0].Fighter == copy.Combat.Fighters[0], "the copy stands on its own");
        // The same orders to both.
        for (int i = 0; i < 120 * 40; i++) { Orders[] orders = [pilots[0].Next(), pilots[1].Next()]; for (int k = 0; k < 2; k++) copy.Seats[k].Fighter.Target = copy.Combat.Fighters.Find(f => f.Id == w.Seats[k].Fighter.Target?.Id); w.Step(orders); copy.Step(orders); }
        Check.That(State(w) == State(copy), "both went the same way");
    }
    /// <summary>A mission without a leviathan is still a mission.</summary>
    public static void NoLeviathan()
    {
        var m = Mission.Drover with { Id = "patrol", Boss = null, Start = (new(-10000, 2500, -9000), 0.5), Stages = [new() { Title = "Clear the sky", Spawn = [Kind.Jackal, Kind.Jackal] }] };
        var w = new World(m, [PlayerJet.All[0]]); var pilot = new Autoplay(w);
        for (int i = 0; i < 120 * 600 && w.Result == null; i++) { w.Step([pilot.Next()]); w.Events.Clear(); }
        Check.That(w.Result is { Points: > 0 }, "it can be won");
    }
}
