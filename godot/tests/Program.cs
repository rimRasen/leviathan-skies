using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json;
using Leviathan.Sim;

// The rules' own tests. No test framework: every check is a method here, and one name on the command line runs just that one.
var tests = new (string Name, Action Run)[]
{
    ("land-and-clouds", Parity.Spots), ("flight", Parity.Flight), ("battles", Parity.Battles),
    ("tunnel", Drover.Tunnel), ("either-way", Drover.EitherWay), ("bays", Drover.Bays), ("two-players", Drover.TwoPlayers), ("copies", Drover.Copies), ("no-leviathan", Drover.NoLeviathan),
    ("first-light", FirstHour.FirstLight), ("market-day", FirstHour.MarketDay), ("convoy-orders", FirstHour.ConvoyOrders), ("unknowns", FirstHour.Unknowns), ("convoy-copies", FirstHour.ConvoyCopies),
};
int failed = 0;
foreach (var (name, run) in tests.Where(t => args.Length == 0 || args.Contains(t.Name)))
{
    var clock = Stopwatch.StartNew();
    try { run(); Console.WriteLine($"ok    {name} ({clock.Elapsed.TotalSeconds:0.0} s)"); }
    catch (Failed e) { failed++; Console.WriteLine($"FAIL  {name}: {e.Message}"); }
}
return failed;

sealed class Failed(string message) : Exception(message);
static class Check
{
    public static void That(bool ok, string what) { if (!ok) throw new Failed(what); }
    public static void Near(double a, double b, double within, string what) { if (!(Math.Abs(a - b) <= within)) throw new Failed($"{what}: {a} where {b} was expected"); }
}

/// <summary>The same numbers as the browser version, from golden.json. That version is gone; it is in the history at commit 0352048.</summary>
static class Parity
{
    private static readonly JsonElement golden = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "golden.json"))).RootElement;
    private static double[][] Table(JsonElement e) => [.. e.EnumerateArray().Select(r => r.EnumerateArray().Select(n => n.GetDouble()).ToArray())];

    public static void Spots()
    {
        foreach (var r in Table(golden.GetProperty("spots")))
        {
            Check.Near(Land.Height(r[0], r[2]), r[3], 1e-6, $"height at {r[0]}, {r[2]}");
            Check.Near(Clouds.At(new(r[0], r[1], r[2])), r[4], 1e-9, $"cloud at {r[0]}, {r[1]}, {r[2]}");
        }
    }
    public static void Flight()
    {
        var want = Table(golden.GetProperty("flight")); var jet = new Jet(new(0, 3000, 0), 0.3, 250);
        for (int i = 0; i < 120 * 90; i++)
        {
            double s = i / 120.0; var c = Controls.Neutral;
            switch ((int)Math.Floor(s / 6) % 7)
            {
                case 0: c.Aim = new Vec(Math.Sin(s), Math.Sin(s * 0.7) * 0.6, Math.Cos(s)).Normal; break;
                case 1: c.StickX = Math.Sin(s * 2); c.StickY = 0.4; c.Throttle = 1; break;
                case 2: c.StickX = -1; c.HighG = true; c.Throttle = 1; break;
                case 3: c.Autopilot = true; break;
                case 4: c.Yaw = 1; c.Brake = 1; c.Throttle = 0; break;
                case 5: c.HighG = true; c.Throttle = 0.5; if (s % 6 > 0.5) c.StickY = 1; break;
                case 6: c.Expert = true; c.StickX = 0.5; c.StickY = 0.7; c.Throttle = 0.8; break;
            }
            jet.Step(Pilot.Fly(jet, c, new(), new()), new(), 1 / 120.0);
            if (i % 60 != 0) continue;
            double[] got = [jet.Pos.X, jet.Pos.Y, jet.Pos.Z, jet.Speed, jet.Rot.X, jet.Rot.Y, jet.Rot.Z, jet.Rot.W, jet.GLoad];
            for (int k = 0; k < got.Length; k++) Check.Near(got[k], want[i / 60][k], 1e-5, $"second {s}, number {k}");
        }
    }
    public static void Battles()
    {
        foreach (var b in golden.GetProperty("battles").EnumerateArray())
        {
            var w = new World(Mission.Drover, [PlayerJet.All[b.GetProperty("jet").GetInt32()]]); var pilot = new Autoplay(w); var trace = Table(b.GetProperty("trace"));
            double worst = 0; int sames = 0;
            for (int i = 0; i < 120 * 900 && w.Result == null; i++)
            {
                if (i % 120 == 0 && i / 120 < trace.Length)
                {
                    var s = w.Seats[0]; var r = trace[i / 120];
                    double[] got = [w.StageNumber, w.Score, s.Deaths, w.Enemies.Count(), s.Jet.Pos.X, s.Jet.Pos.Y, s.Jet.Pos.Z, s.Fighter.Hp, s.Wingman!.Jet.Pos.X, w.Combat.Missiles.Count];
                    for (int k = 0; k < got.Length; k++) { worst = Math.Max(worst, Math.Abs(got[k] - r[k])); Check.Near(got[k], r[k], 0.01, $"{s.Own.Name}, second {i / 120}, number {k} (stage, score, deaths, enemies, x, y, z, hp, wingman x, missiles)"); }
                    sames++;
                }
                w.Step([pilot.Next()]); w.Events.Clear();
            }
            Console.WriteLine($"      {w.Seats[0].Own.Name}: {sames} seconds the same, at most {worst:0.0e0} apart; score {w.Result?.Score}, browser {b.GetProperty("score").GetDouble()}, deaths {w.Deaths}");
            Check.Near(w.Result?.Score ?? -1, b.GetProperty("score").GetDouble(), 0, "score");
        }
    }
}
