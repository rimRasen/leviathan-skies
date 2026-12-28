using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using Godot;

namespace Leviathan.Game;

/// <summary>How fast the game runs on this computer: a readout on screen (F3), and a test flight through the heaviest scenes that saves its numbers.</summary>
public sealed partial class Speed : Label
{
    public sealed record Scene(string Name, int Mission, Sim.Sky Sky, double From);
    /// <summary>`From`: seconds into the mission where measuring starts.</summary>
    public static readonly Scene[] Scenes =
    [
        new("Mountains at dawn", 0, Sim.Sky.Dawn, 6), new("Convoy at midday", 1, Sim.Sky.Noon, 20), new("The DROVER at sunset", 2, Sim.Sky.Sunset, 25),
        new("The DROVER in a thunderstorm", 2, Sim.Sky.Storm, 25), new("Village at night", 1, Sim.Sky.Night, 6),
    ];
    private readonly List<double> frames = [], card = [], own = []; private readonly Dictionary<string, double> parts = []; private double wait; private int counted;
    private readonly RenderingDevice rd = RenderingServer.GetRenderingDevice(); private readonly StringBuilder report = new();
    private Rid view;

    public Speed(Font font)
    {
        AddThemeFontOverride("font", font); AddThemeFontSizeOverride("font_size", 18); AddThemeColorOverride("font_outline_color", Colors.Black); AddThemeConstantOverride("outline_size", 6);
        Position = new(16, 90); Visible = false; MouseFilter = MouseFilterEnum.Ignore;
    }
    public override void _Ready() { view = GetViewport().GetViewportRid(); RenderingServer.ViewportSetMeasureRenderTime(view, true); }
    public override void _UnhandledKeyInput(InputEvent e) { if (e is InputEventKey { Pressed: true, Echo: false, Keycode: Key.F3 }) { Visible = !Visible; Clear(); } }
    public void Clear() { frames.Clear(); card.Clear(); own.Clear(); parts.Clear(); counted = 0; wait = 0; }

    /// <summary>Counts one frame. Call every frame while measuring or shown.</summary>
    public void Count(double delta)
    {
        RenderingServer.ViewportSetMeasureRenderTime(view, true);
        frames.Add(delta * 1000); double gpu = RenderingServer.ViewportGetMeasuredRenderTimeGpu(view); if (gpu > 0) card.Add(gpu); own.Add(RenderingServer.ViewportGetMeasuredRenderTimeCpu(view) + RenderingServer.GetFrameSetupTimeCpu());
        uint n = rd.GetCapturedTimestampsCount(); counted++;
        for (uint i = 0; i + 1 < n; i++) { string what = rd.GetCapturedTimestampName(i); parts[what] = parts.GetValueOrDefault(what) + (rd.GetCapturedTimestampGpuTime(i + 1) - rd.GetCapturedTimestampGpuTime(i)) / 1e6; }
        if (Visible && (wait -= delta) <= 0) { Text = Now(); Clear(); wait = 0.5; }
    }
    private static double Mean(List<double> l) => l.Count == 0 ? 0 : l.Average();
    private string Now() { var s = GetViewport().GetVisibleRect().Size; return $"{1000 / Math.Max(0.01, Mean(frames)):0} frames a second   slowest {frames.Max():0.0} ms\ngraphics card {Mean(card):0.0} ms   processor {Mean(own):0.0} ms\n{s.X:0} x {s.Y:0}, drawn at {GetViewport().Scaling3DScale * 100:0}%   {RenderingServer.GetVideoAdapterName()}\nmemory on the card {RenderingServer.GetRenderingInfo(RenderingServer.RenderingInfo.VideoMemUsed) / 1048576} MB"; }

    public void Begin(Quality q)
    {
        var s = GetViewport().GetVisibleRect().Size; report.Clear(); Clear();
        report.AppendLine($"Leviathan Skies speed test, {Time.GetDatetimeStringFromSystem(false, true)}").AppendLine($"{RenderingServer.GetVideoAdapterName()}, {OS.GetProcessorName()}, {OS.GetName()}").AppendLine($"{s.X:0} x {s.Y:0}, drawn at {GetViewport().Scaling3DScale * 100:0}%, graphics {q}").AppendLine();
    }
    public void Finish(string scene)
    {
        if (frames.Count == 0) return;
        var slow = frames.OrderDescending().Take(Math.Max(1, frames.Count / 100)).ToList();
        report.AppendLine($"{scene}: {1000 / Mean(frames):0} frames a second, slowest hundredth {1000 / Mean(slow):0}. Graphics card {Mean(card):0.0} ms, processor {Mean(own):0.0} ms");
        var top = parts.Where(p => p.Value / counted > 0.15).OrderByDescending(p => p.Value).Take(7).Select(p => $"{(p.Key.StartsWith("vp_begin") ? "Scene" : p.Key).Trim('>', '<', ' ')} {p.Value / counted:0.0}"); if (top.Any()) report.AppendLine("   " + string.Join(", ", top));
        Clear();
    }
    /// <summary>Saves the numbers where the player can find them.</summary>
    public string Save() { string text = report.ToString(); using var f = FileAccess.Open("user://speed-test.txt", FileAccess.ModeFlags.Write); f?.StoreString(text); GD.Print(text); return text; }
}
