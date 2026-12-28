using System;
using System.Collections.Generic;
using System.Linq;
using Leviathan.Sim;

/// <summary>First Light, Market Day and the pieces they are made of.</summary>
static class FirstHour
{
    private static readonly Orders still = new() { Controls = Controls.Neutral with { Autopilot = true } };
    /// <summary>Flown by the scripted pilot from start to finish.</summary>
    private static World Play(Mission m, int jet, bool orders = true, bool idle = false, uint seed = 12345)
    {
        var w = new World(m, [PlayerJet.All[jet]], seed: seed); var pilot = new Autoplay(w) { Orders = orders }; var log = new List<string>();
        for (int i = 0; i < 120 * 1500 && w.Result == null; i++)
        {
            if (idle) { w.Seats[0].Fighter.Hp = 100; w.Seats[0].Fighter.Jet.Pos = new(20000, 5000, 20000); w.Combat.Fighters.RemoveAll(f => f.Kind == Kind.Wingman); }
            w.Step([idle ? still : pilot.Next()]);
            foreach (var e in w.Events) { if (e is StageBegan b) log.Add($"{w.Clock:0} s '{b.Stage.Title}'{(w.Convoy is { } c ? $" front {c.Front:0} m, {c.Trucks.Count} trucks" : "")}"); if (e is Recognised r) log.Add($"{w.Clock:0} s saw {r.What.Label}"); if (e is Crashed x) log.Add($"{w.Clock:0} s down, hp {w.Seats[0].Fighter.Hp:0}, {LowFly.HeightOver(x.Pos):0} m up"); if (e is RivalCame) log.Add("rival"); if (e is Destroyed { On.Kind: Kind.Truck } d) log.Add($"{w.Clock:0} s truck lost to {d.By?.Label}"); }
            w.Events.Clear();
        }
        if (w.Result == null) Console.WriteLine($"        stuck: deaths {w.Deaths} {w.Convoy?.Order} " + string.Join("; ", w.Combat.Fighters.Select(f => $"{f.Label} {f.Hp:0} {f.Ride?.At:0} {f.Ride?.Side:0} {f.Ride?.Cover:0.0} {f.Mind?.Mood} {f.Jet.Pos.Y:0}")));
        Console.WriteLine($"      {m.Name}, {PlayerJet.All[jet].Name}{(orders ? "" : ", no orders")}{(idle ? ", nobody helping" : "")}: {w.Result}\n        {string.Join("; ", log)}");
        return w;
    }
    public static void FirstLight() { for (int n = 0; n < 3; n++) { var r = Play(Mission.FirstLight, n).Result; Check.That(r is { Lost: false, Points: > 0 }, "First Light can be won"); } }
    public static void MarketDay()
    {
        // The mission can be lost, also by the scripted pilot, who is slow to hunt down cars. Most flights must save somebody, and each must come to an end.
        var flights = new Result?[9];
        System.Threading.Tasks.Parallel.For(0, flights.Length, n => flights[n] = Play(Mission.MarketDay, n % 3, seed: (uint)(12345 + n / 3 * 7919)).Result);
        Check.That(flights.All(r => r != null), "every flight ends");
        int won = flights.Count(r => r is { Lost: false, Saved: > 0 }); Check.That(won >= 7, $"some trucks get home in at least 7 flights of 9, not {won}");
        Play(Mission.MarketDay, 0, orders: false);
        var alone = Play(Mission.MarketDay, 0, idle: true).Result; Check.That(alone is { Saved: < 4 }, "the trucks need you");
    }

    /// <summary>What each order is for.</summary>
    public static void ConvoyOrders()
    {
        // The same bombs, dropped at moving trucks: a stop makes them miss.
        int Lost(bool stop)
        {
            int lost = 0;
            for (int n = 0; n < 6; n++)
            {
                var w = new World(Mission.MarketDay, [PlayerJet.All[0]]); var c = w.Convoy!; var by = w.Combat.Add(new Jet(new(0, 9000, 0)), 1, Kind.Ox);
                for (int i = 0; i < 120 * (2 + n); i++) c.Step(World.Tick, w.Combat);
                var (spot, way) = c.Road.Place(c.Front + Convoy.TopSpeed * 12); by.Jet.Pos = spot + new Vec(0, Rules.Fall * 72, 0) - way * 60;
                for (int i = 0; i < 4; i++) { by.Jet.Pos += way * 40; w.Combat.Drop(by, Vec.Zero, i == 0); }
                by.Alive = false; if (stop) c.Tell(ConvoyOrder.Stop);
                for (int i = 0; i < 120 * 14; i++) { c.Step(World.Tick, w.Combat); w.Combat.Step(World.Tick); }
                lost += c.Lost;
            }
            return lost;
        }
        int moving = Lost(false), stopped = Lost(true);
        Check.That(moving >= 6 && stopped == 0, $"bombs hit those who drive on ({moving} trucks) and miss those who stop ({stopped})");

        var w = new World(Mission.MarketDay, [PlayerJet.All[0]]); var convoy = w.Convoy!; convoy.Tell(ConvoyOrder.Hide); double woods = convoy.ToWoods;
        for (int i = 0; i < 120 * 100; i++) convoy.Step(World.Tick, w.Combat);
        Check.That(convoy.Trucks.All(t => t.Ride!.Hidden), $"all trucks get under trees, {woods:0} m away");
        Check.That(convoy.Trucks.Select(t => (t.Ride!.At, t.Ride.Side)).Distinct().Count() == 10, "each in a place of its own");
        convoy.Tell(ConvoyOrder.Run); for (int i = 0; i < 120 * 420; i++) convoy.Step(World.Tick, w.Combat);
        Check.That(convoy.Home == 10, "and all drive on to the end");
    }
    /// <summary>Unknown aircraft: players can aim at one, their wingmen don't, and a civilian is left alone once seen.</summary>
    public static void Unknowns()
    {
        var m = Mission.MarketDay with { Convoy = null, Start = (new(-3000, 3000, 3000), 0), Stages = [new() { Title = "Look", Spawn = [], Contacts = [new(Kind.Airliner, 1)] }] };
        World Fresh(out Fighter f)
        {
            var w = new World(m with { Stages = [m.Stages[0] with { Seconds = 0, Spawn = [Kind.Turret] }] }, [PlayerJet.All[0]]);
            for (int i = 0; i < 120 * 6; i++) { w.Step([still]); w.Events.Clear(); }
            f = w.Combat.Fighters.Find(o => o.Kind == Kind.Airliner)!; return w;
        }
        var w = Fresh(out var plane); var me = w.Seats[0];
        Check.That(plane.Unknown && w.Combat.FoesOf(me.Fighter).Contains(plane) && !w.Combat.FoesOf(me.Wingman!).Contains(plane), "only the player may aim at an unknown");
        me.Jet.Pos = plane.Jet.Pos + new Vec(0, 100, 1500); me.Fighter.Target = plane; int before = w.Score;
        for (int i = 0; i < 30; i++) w.Step([still]);
        Check.That(!plane.Unknown && w.Score == before + Rules.KnowWorth && me.Fighter.Target != plane && !w.Combat.FoesOf(me.Fighter).Contains(plane), "seen from near, it is a civilian and no target");
        w = Fresh(out plane); before = w.Score; w.Combat.Destroy(plane, w.Seats[0].Fighter); w.Step([still]);
        Check.That(w.Score == before - Rules.CivilianCost, "shooting it down costs points");
    }
    /// <summary>A copy of a convoy in the middle of a raid goes on like the original.</summary>
    public static void ConvoyCopies()
    {
        static string State(World w) => string.Join('|', w.Combat.Fighters.Select(f => $"{f.Id} {f.Jet.Pos} {f.Hp} {f.Unknown}")) + $" {w.Score} {w.Combat.Bombs.Count} {w.Convoy!.Order} {w.Convoy.Home}";
        var w = new World(Mission.MarketDay, [PlayerJet.All[0]]); var pilot = new Autoplay(w);
        for (int i = 0; i < 120 * 150; i++) { w.Step([pilot.Next()]); w.Events.Clear(); }
        var copy = Snapshot.Copy(w); Check.That(copy.Convoy != w.Convoy && copy.Convoy!.Road == w.Convoy!.Road, "its own trucks on the same road");
        for (int i = 0; i < 120 * 60; i++) { w.Step([still]); copy.Step([still]); w.Events.Clear(); copy.Events.Clear(); }
        Check.That(State(w) == State(copy), "both went the same way");
    }
}
