using System;
using System.Collections.Generic;
using Godot;
using Leviathan.Sim;
using Sky = Leviathan.Sim.Sky;

namespace Leviathan.Game;

/// <summary>Start, pause and result screens. The battle goes on behind them.</summary>
public sealed partial class Menu : Control
{
    public Action Fly = () => { }, Continue = () => { }, Quit = () => { }, Changed = () => { };
    /// <summary>Back to where the last stage began.</summary>
    public Action Retry = () => { }; public bool CanRetry;
    /// <summary>Another mission was chosen.</summary>
    public Action Picked = () => { };
    private readonly Settings settings; private readonly VBoxContainer page = new(); private readonly Label loading = new(); private readonly ColorRect cover = new() { Color = new("070d12") }, bar = new() { Color = Palette.All[0].Calm };
    private readonly Control panel; private Control? first;
    public Result? Last; public bool Best;
    /// <summary>Starts the speed test, and what it found.</summary>
    public Action Test = () => { }; public string Report = "";
    public enum Page { Home, Paused, Result, Settings, Controls, Speed }
    private Page came = Page.Home;
    public Page Now { get; private set; }

    public Menu(Settings settings, Font font)
    {
        this.settings = settings; SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect); MouseFilter = MouseFilterEnum.Ignore;
        Color ink = new("dff5ea"), glow = Palette.All[0].Calm, dark = new(0.02f, 0.06f, 0.08f, 0.82f);
        StyleBoxFlat Box(Color fill, Color edge, int line = 1, int pad = 10) => new() { BgColor = fill, BorderColor = edge, BorderWidthLeft = line, BorderWidthRight = line, BorderWidthTop = line, BorderWidthBottom = line, ContentMarginLeft = pad * 1.6f, ContentMarginRight = pad * 1.6f, ContentMarginTop = pad * 0.7f, ContentMarginBottom = pad * 0.7f };
        var t = new Theme { DefaultFont = font, DefaultFontSize = 20 };
        foreach (string kind in new[] { "Button", "OptionButton", "CheckButton" })
        {
            t.SetStylebox("normal", kind, Box(new(1, 1, 1, 0.05f), new(1, 1, 1, 0.14f))); t.SetStylebox("hover", kind, Box(glow with { A = 0.16f }, glow)); t.SetStylebox("pressed", kind, Box(glow with { A = 0.3f }, glow)); t.SetStylebox("hover_pressed", kind, Box(glow with { A = 0.34f }, glow)); t.SetStylebox("focus", kind, Box(Colors.Transparent, glow, 2));
            t.SetColor("font_color", kind, ink); t.SetColor("font_hover_color", kind, Colors.White); t.SetColor("font_pressed_color", kind, Colors.White); t.SetColor("font_focus_color", kind, Colors.White);
        }
        t.SetColor("font_color", "Label", ink); t.SetStylebox("panel", "PanelContainer", Box(dark, Colors.Transparent, 0, 26)); t.SetConstant("separation", "VBoxContainer", 12); t.SetConstant("separation", "HBoxContainer", 12);
        Theme = t;
        panel = new PanelContainer { CustomMinimumSize = new(620, 0) }; panel.SetAnchorsAndOffsetsPreset(LayoutPreset.LeftWide); page.Alignment = BoxContainer.AlignmentMode.Center; panel.AddChild(page); AddChild(panel);
        AddChild(cover); cover.SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect); cover.AddChild(loading); cover.AddChild(bar); loading.AddThemeFontSizeOverride("font_size", 26);
        panel.Visible = false;
    }
    /// <summary>`share` 0 to 1 while loading; 1 takes the cover away.</summary>
    public void Loading(string what, float share)
    {
        cover.Visible = share < 1; loading.Text = what; loading.Position = new(Size.X * 0.08f, Size.Y * 0.8f); bar.Position = new(Size.X * 0.08f, Size.Y * 0.8f + 48); bar.Size = new(Size.X * 0.84f * share, 3);
    }
    public override void _Process(double delta) { float s = Math.Max(0.7f, GetViewport().GetVisibleRect().Size.Y / 1080); if (Math.Abs(Scale.X - s) > 0.001f) { Scale = new(s, s); } Size = GetViewport().GetVisibleRect().Size / s; }

    public void Close() { panel.Visible = false; Visible = cover.Visible; }
    public bool Open => panel.Visible;

    private Label Say(string text, int size = 20, Color? colour = null) { var l = new Label { Text = text, AutowrapMode = TextServer.AutowrapMode.WordSmart }; l.AddThemeFontSizeOverride("font_size", size); if (colour is { } c) l.AddThemeColorOverride("font_color", c); return l; }
    private Button Press(string text, Action what, bool big = false) { var b = new Button { Text = text }; if (big) { b.AddThemeFontSizeOverride("font_size", 28); first = b; } b.Pressed += what; return b; }
    private Control Row(string name, Control what, string? about = null)
    {
        var row = new HBoxContainer(); var l = Say(name, 18); l.CustomMinimumSize = new(300, 0); l.SizeFlagsVertical = SizeFlags.ShrinkCenter; l.TooltipText = about ?? ""; l.MouseFilter = MouseFilterEnum.Stop; what.SizeFlagsHorizontal = SizeFlags.ExpandFill; row.AddChild(l); row.AddChild(what); return row;
    }
    private Control Switch(string name, bool value, Action<bool> set, string? about = null) { var b = new CheckButton { ButtonPressed = value }; b.Toggled += v => { set(v); Save(); }; return Row(name, b, about); }
    private Control Pick(string name, string[] choices, int value, Action<int> set) { var b = new OptionButton(); foreach (string c in choices) b.AddItem(c); b.Selected = value; b.ItemSelected += i => { set((int)i); Save(); }; return Row(name, b); }
    private Control Slide(string name, float value, float from, float to, Action<float> set)
    {
        var s = new HSlider { MinValue = from, MaxValue = to, Step = 0.05, Value = value, SizeFlagsVertical = SizeFlags.ShrinkCenter }; var row = Row(name, s); var l = Say($"{value * 100:0}%", 18); l.CustomMinimumSize = new(60, 0); row.AddChild(l);
        s.ValueChanged += v => { set((float)v); l.Text = $"{v * 100:0}%"; Save(); }; return row;
    }
    private void Save() { settings.Save(); Changed(); }
    /// <summary>One button for each mission, with the best rank under its name.</summary>
    private Control Missions()
    {
        var row = new HBoxContainer(); var one = new ButtonGroup();
        for (int i = 0; i < Mission.All.Length; i++)
        {
            int n = i; var m = Mission.All[i]; string rank = settings.Bests.TryGetValue(m.Id, out var r) ? $"rank {r.Rank}" : "not flown yet";
            var b = new Button { Text = $"{m.Name}\n{rank}", ToggleMode = true, ButtonGroup = one, ButtonPressed = i == settings.Mission, SizeFlagsHorizontal = SizeFlags.ExpandFill };
            b.Pressed += () => { if (settings.Mission == n) return; settings.Mission = n; settings.Save(); Picked(); Callable.From(() => Show(Page.Home)).CallDeferred(); };
            row.AddChild(b);
        }
        return row;
    }

    public void Show(Page which)
    {
        if (which is Page.Home or Page.Paused or Page.Result) came = which;
        Now = which; Visible = panel.Visible = true; first = null;
        foreach (var c in page.GetChildren()) { page.RemoveChild(c); c.QueueFree(); }
        var p = Palette.All[0]; var m = Mission.All[settings.Mission]; void Add(params Control[] all) { foreach (var c in all) page.AddChild(c); }
        switch (which)
        {
            case Page.Home:
                Add(Say("LEVIATHAN SKIES", 54, p.Calm), Missions(), Say($"{m.Name}   ·   {Regions.Name(m.Region)}, {Look.Names[(int)(settings.Sky ?? m.Sky)].ToLowerInvariant()}", 24, p.Goal), Say(m.Briefing), Say(m.Tip, 17, new("9fb8ae")));
                var jets = new HBoxContainer(); var about = Say(PlayerJet.All[settings.Jet].About, 17, new("9fb8ae")); var one = new ButtonGroup();
                for (int i = 0; i < PlayerJet.All.Length; i++) { int n = i; var b = new Button { Text = PlayerJet.All[i].Name, ToggleMode = true, ButtonGroup = one, ButtonPressed = i == settings.Jet, SizeFlagsHorizontal = SizeFlags.ExpandFill }; b.Pressed += () => { settings.Jet = n; about.Text = PlayerJet.All[n].About; Save(); }; jets.AddChild(b); }
                Add(jets, about, Pick("Sky", ["As the mission has it", .. Look.Names], settings.Sky is { } sky ? (int)sky + 1 : 0, i => { settings.Sky = i == 0 ? null : (Sky)(i - 1); Callable.From(() => { Show(Page.Home); Picked(); }).CallDeferred(); }), Pick("Enemy skill", Array.ConvertAll(Level.All, l => l.Label), settings.Level, i => settings.Level = i), Press("Take off", () => Fly(), true));
                if (settings.Bests.TryGetValue(m.Id, out var record)) Add(Say($"Best: {record.Score}, rank {record.Rank}", 17, p.Goal));
                Add(Press("Controls", () => Show(Page.Controls)), Press("Settings", () => Show(Page.Settings)), Press("Quit", () => Quit()));
                break;
            case Page.Paused:
                Add(Say("PAUSED", 54, p.Calm), Say(m.Tip, 17, new("9fb8ae")), Press("Continue", () => Continue(), true), Press("Start again", () => Fly()), Press("Controls", () => Show(Page.Controls)), Press("Settings", () => Show(Page.Settings)), Press("Start screen", () => Picked()), Press("Quit", () => Quit()));
                break;
            case Page.Result when Last is { } r:
                Add(Say(r.Lost ? "ALL TRUCKS LOST" : "MISSION COMPLETE", 40, r.Lost ? p.Danger : p.Calm), Say(r.Lost ? "The road is quiet. Tell the drivers sooner: stop under bombs, hide when they are hunted, run when the road is clear." : $"{r.Rank}", r.Lost ? 20 : 120, p.Goal));
                if (r.Trucks > 0) { var l = Say($"{r.Saved} of {r.Trucks}", 22); l.HorizontalAlignment = HorizontalAlignment.Right; Add(Row("Trucks brought home", l)); }
                if (r.Rival) Add(Say("You shot down FROST. Nobody will believe this.", 18, p.Goal));
                foreach (var (a, b) in new (string, string)[] { ("Your kills", $"{r.Kills}"), ("Points", $"{r.Points}"), ($"Time bonus ({(int)r.Time / 60}:{(int)r.Time % 60:00})", $"+{r.Bonus}"), ($"Times shot down: {r.Deaths}", $"-{r.Deaths * Mission.DeathCost}"), (Best ? "Total: a new best" : "Total", $"{r.Score:0}") }) { var l = Say(b, 22); l.HorizontalAlignment = HorizontalAlignment.Right; Add(Row(a, l)); }
                int next = settings.Mission + 1; bool on = !r.Lost && next < Mission.All.Length; if (on) Add(Press($"Next: {Mission.All[next].Name}", () => { settings.Mission = next; settings.Save(); Last = null; Show(Page.Home); Picked(); }, true));
                if (CanRetry) Add(Press("Back to the start of this stage", () => Retry(), true));
                Add(Press("Fly it again", () => Fly(), !on && !CanRetry), Press("Start screen", () => { Last = null; Show(Page.Home); }), Press("Quit", () => Quit()));
                break;
            case Page.Settings:
                var s = settings; var names = Array.ConvertAll(Palette.All, c => c.Name);
                Add(Say("SETTINGS", 40, p.Calm),
                    Pick("Graphics", ["Low", "Medium", "High"], (int)s.Quality, i => { s.Quality = (Quality)i; s.QualityPicked = true; }), Switch("Full screen", s.Fullscreen, v => s.Fullscreen = v),
                    Slide("Effects volume", s.Volume, 0, 1, v => s.Volume = v), Slide("Music volume", s.Music, 0, 1, v => s.Music = v),
                    Slide("Mouse up and down", s.MousePitch, 0.3f, 2.5f, v => s.MousePitch = v), Slide("Mouse sideways", s.MouseTurn, 0, 2, v => s.MouseTurn = v),
                    Switch("Invert mouse", s.InvertMouse, v => s.InvertMouse = v), Switch("Invert gamepad stick", s.InvertPad, v => s.InvertPad = v),
                    Switch("Expert controls", s.Expert, v => s.Expert = v, "You roll and pull yourself. Off: point where you want to go."), Switch("Easy high-G turns", s.EasyHighG, v => s.EasyHighG = v, "Brake and hard steering together are enough."),
                    Slide("Camera shake", s.Shake, 0, 1, v => s.Shake = v), Slide("Wider view at speed", s.SpeedView, 0, 1, v => s.SpeedView = v), Switch("Bright flashes", s.Flashes, v => s.Flashes = v),
                    Slide("Display size", s.HudSize, 0.7f, 1.6f, v => s.HudSize = v), Pick("Display colours", names, s.HudColours, i => s.HudColours = i));
                Add(Press(came == Page.Paused ? "Speed test (about a minute, ends this flight)" : "Speed test (about a minute)", () => Test()));
                Add(Press("Back", () => Show(came), true));
                break;
            case Page.Speed:
                Add(Say("SPEED TEST", 40, p.Calm), Say(Report, 15), Say("To pass these numbers on: copy them, then paste them into the chat.", 17, new("9fb8ae")), Press("Copy the numbers", () => DisplayServer.ClipboardSet(Report), true), Press("Test again", () => Test()), Press("Back", () => Show(Page.Home)));
                break;
            case Page.Controls:
                Add(Say("CONTROLS", 40, p.Calm));
                var grid = new GridContainer { Columns = 3 }; grid.AddThemeConstantOverride("h_separation", 26); grid.AddThemeConstantOverride("v_separation", 5);
                foreach (var (what, keys, pad) in new (string, string, string)[]
                {
                    ("", "Keyboard and mouse", "Gamepad"), ("Bank left, right", "A, D", "Left stick"), ("Climb, dive", "S, W or mouse", "Left stick"), ("Yaw", "Q, E or mouse", "LB, RB"), ("Full power", "Space", "RT"), ("Brake", "Ctrl or C", "LT"), ("High-G turn", "Shift with a turn", "RT + LT"), ("Fly level", "Z", "LB + RB"),
                    ("Gun", "Left mouse or J", "A"), ("Missile", "Right mouse or L", "B"), ("Change missile", "Wheel, G or 1 to 3", "X"), ("Flares", "X", "Both sticks"), ("Next target", "T or middle mouse", "Y"), ("Look at target", "Hold T", "Hold Y"), ("Look around", "Hold F and mouse", "Right stick"),
                    ("Wingman: attack, free, cover", "Arrows up, left, down", "D-pad"), ("Wingman missiles", "Arrow right", "D-pad right"), ("Trucks: run, stop, hide", "4, 5, 6", "Hold Y, D-pad right, down, left"), ("Nose view", "V", "Right stick press"), ("Start again", "R", "Back"), ("Pause", "Esc or P", "Start"),
                }) { bool head = what == ""; grid.AddChild(Say2(what, new("9fb8ae"))); grid.AddChild(Say2(keys, head ? p.Goal : ink())); grid.AddChild(Say2(pad, head ? p.Goal : ink())); }
                Add(grid, Press("Back", () => Show(came), true));
                break;
        }
        first?.CallDeferred(Control.MethodName.GrabFocus);
        static Color ink() => new("dff5ea");
        static Label Say2(string text, Color c) { var l = new Label { Text = text }; l.AddThemeFontSizeOverride("font_size", 17); l.AddThemeColorOverride("font_color", c); return l; }
    }
}
