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
        for (int n = 0; n < 3; n++) { var r = Play(Mission.MarketDay, n).Result; Check.That(r is { Lost: false, Saved: > 0 }, "some trucks get home"); }
        Play(Mission.MarketDay, 0, orders: false);
        var alone = Play(Mission.MarketDay, 0, idle: true).Result; Check.That(alone is { Saved: < 4 }, "the trucks need you");
    }
}
