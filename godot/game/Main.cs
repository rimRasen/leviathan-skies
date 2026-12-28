using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Runs the game: steps the rules, hands their events to whatever shows or plays them, and draws in between steps.</summary>
public partial class Main : Node3D
{
    private readonly Settings settings = Settings.Load();
    private Heavens heavens = null!; private Ground ground = null!; private Trees trees = null!; private Fight fight = null!; private Hud hud = null!; private Menu menu = null!; private Sound sound = null!; private Camera3D camera = null!; private ChaseCamera chase = null!; private Keys keys = null!;
    private World world = null!; private World? checkpoint; /* as it was when this stage began */ private Seat Me => world.Seats[0];
    private Orders[] orders = [new()]; private Autoplay? autopilot; private Task? making; private Photos? photos;
    private double left, resultWait, shownAt; private double slowFor; private float ease = 1; private int warm, slowFrames, slowTimes; private bool demo, paused, trying; private Vec seen; private Quaternion facing = Quaternion.Identity;
    private Speed speed = null!; private int testing = -1; private double testFor; private (int Mission, Sim.Sky? Sky) before; // the speed test: which scene, and what was chosen before it
    private bool Flying => !demo && !paused && testing < 0; private Mission Chosen => Mission.All[settings.Mission]; private Towns towns = null!; private Weather weather = null!;

    public override void _Ready()
    {
        string[] args = OS.GetCmdlineUserArgs(); if (args.FirstOrDefault(a => a.StartsWith("photos=")) is { } list) { photos = new(list[7..]); settings.Fullscreen = false; }
        var font = GD.Load<Font>("res://assets/barlow-600.woff2"); Keys.Register(); keys = new(settings); GetTree().AutoAcceptQuit = false;
        var front = new CanvasLayer(); AddChild(front); front.AddChild(hud = new(settings, font) { Visible = false, MouseFilter = Control.MouseFilterEnum.Ignore }); hud.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect); front.AddChild(menu = new(settings, font));
        menu.Fly = Fly; menu.Continue = () => Pause(false); menu.Retry = () => Fly(checkpoint); menu.Quit = Leave; menu.Test = () => { before = (settings.Mission, settings.Sky); NextTest(); }; front.AddChild(speed = new(font)); menu.Picked = () => { Home(); warm = 1; }; menu.Changed = Apply;
        if (args.FirstOrDefault(a => a.StartsWith("mission=")) is { } pick) settings.Mission = Array.FindIndex(Mission.All, m => m.Id == pick[8..]);
        if (args.Contains("tryout")) { trying = true; settings.Fullscreen = false; AddChild(new Tryout(() => making != null || warm > 0 ? "loading" : menu.Open ? $"menu {menu.Now}" : $"flying, {Me.Jet.Speed:0} m/s, {Me.Jet.Pos.Y:0} m, {Me.Fighter.Ammo} rounds, {Me.Fighter.Missiles} missiles, {world.Mission.Name} stage {world.StageNumber}{(world.Convoy is { } c ? $", trucks {c.Order}" : "")}, {Engine.GetFramesPerSecond():0} frames a second")); }
        Window(); menu.Loading("Making clouds and sounds", 0.05f);
        making = Task.WhenAll(Task.Run(Pictures.Make), Task.Run(Sound.Make));
    }
    /// <summary>Once the pictures and sounds are made.</summary>
    private void Build()
    {
        var land = new LandMap();
        AddChild(heavens = new(land)); AddChild(ground = new(land)); AddChild(trees = new(land)); AddChild(towns = new()); AddChild(fight = new()); AddChild(weather = new(hud.GetParent<CanvasLayer>())); AddChild(sound = new());
        AddChild(camera = new() { Near = 1, Far = 60000, Fov = 60 }); chase = new(camera, settings); Apply(); Home();
        warm = 1; if (OS.GetCmdlineUserArgs().Contains("speed")) menu.Test();
    }
    private void Home() { demo = true; paused = false; Begin(new(Chosen, [PlayerJet.All[settings.Jet]])); autopilot = new(world); menu.Show(Menu.Page.Home); hud.Visible = false; }
    private void Begin(World next)
    {
        world = next; orders = new Orders[world.Seats.Count]; left = resultWait = 0; world.Combat.Level = Level.All[settings.Level]; autopilot = null;
        var look = Look.Of(settings.Sky is { } own ? own : next.Mission.Sky); if (heavens.Look != look) { heavens.Show(look); fight.Show(look); towns.Show(look); }
        weather.Clear(); fight.Show(world); chase.Reset(); hud.Reset(); hud.Hints = !demo && !settings.Learned && next.Mission == Mission.FirstLight ? new() : null; keys.Reset(); seen = Me.Jet.Pos; facing = Me.Jet.Rot.Godot();
    }
    private void Fly() => Fly(null);
    /// <summary>From the start, or from where a stage began.</summary>
    private void Fly(World? from)
    {
        demo = paused = false; Begin(from != null ? Snapshot.Copy(from) : new(Chosen, [PlayerJet.All[settings.Jet]], seed: trying ? 1 : GD.Randi())); if (from == null) checkpoint = null; menu.Close(); /* no two flights the same */ hud.Visible = true; warm = 1; Input.MouseMode = Input.MouseModeEnum.Captured;
    }
    private void Pause(bool on)
    {
        if (demo || testing >= 0 || menu.Open == on && paused == on) return;
        paused = on; keys.Reset(); Input.MouseMode = on ? Input.MouseModeEnum.Visible : Input.MouseModeEnum.Captured;
        if (on) menu.Show(Menu.Page.Paused); else menu.Close();
    }
    private void ShowResult()
    {
        var r = world.Result!; string id = world.Mission.Id; bool best = !r.Lost && r.Score > (settings.Bests.GetValueOrDefault(id)?.Score ?? 0);
        if (best) settings.Bests[id] = new((int)r.Score, r.Rank.ToString());
        if (world.Mission == Mission.FirstLight) settings.Learned = true;
        settings.Save();
        menu.CanRetry = r.Lost && checkpoint != null; menu.Last = r; menu.Best = best; shownAt = Time.GetTicksMsec(); demo = true; autopilot = new(world); hud.Visible = false; Input.MouseMode = Input.MouseModeEnum.Visible; menu.Show(Menu.Page.Result);
    }
    /// <summary>The speed test flies itself through a few heavy scenes, with nothing held back by the screen's own rate.</summary>
    private void NextTest()
    {
        if (testing >= 0) speed.Finish(Speed.Scenes[testing].Name); else { speed.Begin(settings.Quality); DisplayServer.WindowSetVsyncMode(DisplayServer.VSyncMode.Disabled); }
        if (++testing == Speed.Scenes.Length) { testing = -1; (settings.Mission, settings.Sky) = before; DisplayServer.WindowSetVsyncMode(DisplayServer.VSyncMode.Enabled); menu.Report = speed.Save(); if (OS.GetCmdlineUserArgs().Contains("speed")) { GetTree().Quit(); return; } Home(); menu.Show(Menu.Page.Speed); return; }
        var s = Speed.Scenes[testing]; settings.Mission = s.Mission; settings.Sky = s.Sky; demo = paused = false; Begin(new(Chosen, [PlayerJet.All[settings.Jet]], seed: 1)); autopilot = new(world);
        while (world.Time < s.From) { Me.Fighter.Hp = 100; StepOnce(); }
        menu.Close(); hud.Visible = true; warm = 1; testFor = OS.GetEnvironment("SPEED") is { Length: > 0 } t ? t.ToFloat() : 10;
    }
    private void Leave() { settings.Save(); Close(); GetTree().Quit(); }
    /// <summary>
    /// Makes sure the game really ends. Taking down the engine once hung for minutes on Windows, after everything was done and saved, for a reason
    /// not found yet; a game like that would stay in the background and keep the launcher from replacing its files.
    /// </summary>
    private static void Close()
    {
        if (closing) return; closing = true;
        new System.Threading.Thread(() => { System.Threading.Thread.Sleep(5000); Console.Error.WriteLine("Closing took too long: ended by force."); System.Diagnostics.Process.GetCurrentProcess().Kill(); }) { IsBackground = true }.Start();
    }
    private static bool closing;
    public override void _ExitTree() => Close();

    private void Window() { var want = settings.Fullscreen ? DisplayServer.WindowMode.Fullscreen : DisplayServer.WindowMode.Windowed; bool full = DisplayServer.WindowGetMode() is DisplayServer.WindowMode.Fullscreen or DisplayServer.WindowMode.ExclusiveFullscreen; if (full != settings.Fullscreen) DisplayServer.WindowSetMode(want); }
    private void Apply()
    {
        Window(); if (heavens == null) return;
        var view = GetViewport(); var q = settings.Quality; int high = DisplayServer.WindowGetSize().Y;
        // Drawn smaller and enlarged with FSR 2 above about 1440 lines, or lower on the lower settings.
        // `ease` lowers it further on a card that can't keep up (see _Process).
        float share = Math.Min(1, ease * (q switch { Quality.High => 1300f, Quality.Medium => 1000f, _ => 720f }) / Math.Max(1, high));
        bool enlarge = share < 0.97f; view.Scaling3DMode = enlarge ? Viewport.Scaling3DModeEnum.Fsr2 : Viewport.Scaling3DModeEnum.Bilinear; view.Scaling3DScale = enlarge ? share : 1; view.UseTaa = !enlarge;
        heavens.Clouds.Steps = q switch { Quality.High => 90, Quality.Medium => 64, _ => 44 }; ground.Detail = photos != null && OS.GetEnvironment("FAST") == "1" ? 1.1 : q switch { Quality.High => 2.2, Quality.Medium => 1.7, _ => 1.3 }; heavens.Air.SsaoEnabled = q != Quality.Low;
        heavens.Sun.DirectionalShadowMaxDistance = q == Quality.Low ? 2500 : 5000; RenderingServer.DirectionalShadowAtlasSetSize(q == Quality.High ? 4096 : 2048, true);
        fight.Calm = weather.Calm = !settings.Flashes; if (demo) world.Combat.Level = Level.All[settings.Level];
        if (demo && menu.Now == Menu.Page.Home && Me.Own != PlayerJet.All[settings.Jet] && world.Steps < 1200) { Begin(new(Chosen, [PlayerJet.All[settings.Jet]])); autopilot = new(world); }
    }

    public override void _Notification(int what)
    {
        if (what == NotificationWMCloseRequest) Leave();
        else if (what == NotificationApplicationFocusOut && world != null && Flying && photos == null && !trying) Pause(true);
    }
    public override void _UnhandledInput(InputEvent e)
    {
        if (world == null || warm > 0) return;
        if (e.IsActionPressed("pause")) { if (testing >= 0) { testing = Speed.Scenes.Length - 1; NextTest(); } else if (paused) { if (menu.Now == Menu.Page.Paused) Pause(false); else menu.Show(Menu.Page.Paused); } else if (demo) { if (menu.Now is Menu.Page.Settings or Menu.Page.Controls or Menu.Page.Speed) menu.Show(world.Result != null ? Menu.Page.Result : Menu.Page.Home); } else Pause(true); GetViewport().SetInputAsHandled(); return; }
        if (!Flying) return;
        keys.On(e);
        // On a gamepad, holding the target button turns the wingman's orders into the convoy's.
        bool trucks = world.Convoy != null && e is InputEventJoypadButton && Input.IsActionPressed("target");
        if (e.IsActionPressed("convoy_run") || trucks && e.IsActionPressed("order_missiles")) world.TellConvoy(Me, ConvoyOrder.Run); else if (e.IsActionPressed("convoy_stop") || trucks && e.IsActionPressed("order_cover")) world.TellConvoy(Me, ConvoyOrder.Stop); else if (e.IsActionPressed("convoy_hide") || trucks && e.IsActionPressed("order_free")) world.TellConvoy(Me, ConvoyOrder.Hide);
        else if (e.IsActionPressed("again")) Fly();
        else if (e.IsActionPressed("view")) { settings.NoseView = !settings.NoseView; settings.Save(); chase.Reset(); }
        else if (e.IsActionPressed("weapon")) world.SwitchWeapon(Me, 1); else if (e.IsActionPressed("weapon_back")) world.SwitchWeapon(Me, -1);
        else if (e.IsActionPressed("order_focus")) world.GiveOrder(Me, Order.Focus); else if (e.IsActionPressed("order_free")) world.GiveOrder(Me, Order.Free); else if (e.IsActionPressed("order_cover")) world.GiveOrder(Me, Order.Cover);
        else if (e.IsActionPressed("order_missiles")) world.ToggleWingmanMissiles(Me);
        else for (int i = 0; i < 3; i++) if (e.IsActionPressed($"weapon_{i + 1}")) world.PickWeapon(Me, i);
    }

    /// <summary>One step of the rules, and everything that listens to it.</summary>
    private void StepOnce()
    {
        seen = Me.Jet.Pos; facing = Me.Jet.Rot.Godot();
        if (autopilot != null) orders[0] = autopilot.Next();
        world.Step(orders); orders[0].Trigger.Missile = orders[0].Trigger.Flares = false; // one press, one shot
        var me = Me.Fighter;
        foreach (var e in world.Events)
        {
            fight.On(e); if (!demo) hud.On(e, world, Me); if (!demo || photos != null) sound.On(e, world, Me);
            switch (e)
            {
                case Spawned s when s.Who == Me: seen = Me.Jet.Pos; facing = Me.Jet.Rot.Godot(); chase.Reset(); keys.Reset(); break;
                case Destroyed d when d.By == me: chase.Kick(0.6f); break;
                case Hit h when h.By == me && h.Missile: chase.Kick(0.4f); break;
                case Hit h when h.On == me: chase.Kick(h.Missile ? 1.2f : 0.35f); break;
                case Ignited: chase.Kick(0.8f); break; case BossDown: chase.Kick(1.2f); break; case BossGone: chase.Kick(0.5f); resultWait = Math.Min(resultWait, 4); break;
                case StageBegan when !demo: checkpoint = Snapshot.Copy(world); break;
                case MissionDone: resultWait = world.Boss != null ? 30 : 5; break;
            }
        }
        world.Events.Clear();
    }

    public override void _Process(double delta)
    {
        if (making != null)
        {
            menu.Loading("Making clouds and sounds", 0.05f + 0.55f * (1 - Mathf.Exp(Time.GetTicksMsec() / -6000f)));
            if (!making.IsCompleted) return;
            if (making.IsFaulted) { GD.PushError(making.Exception!.ToString()); GetTree().Quit(1); return; }
            making = null; if (photos != null) GD.Print($"made {Time.GetTicksMsec() / 1000.0:0.0} s"); Build(); return;
        }
        if (photos != null) { photos.Step(this); return; }
        double dt = Math.Min(0.1, delta);
        if (speed.Visible && testing < 0 && warm == 0) speed.Count(delta);
        if (warm > 0)
        {
            // The ground near you comes first, behind the cover.
            if (warm == 2 && photos == null) { fight.Rehearse(chase.Eye + Me.Jet.Path * 500); weather.Strike(chase.Eye, -camera.Basis.Z, 0.2); }
            Draw(1, 0); warm++; menu.Loading(Regions.Name(world.Mission.Region), Math.Clamp(1 - ground.Pending / 60f, 0.6f, 0.99f));
            if (warm > 6 && (ground.Pending + trees.Pending == 0 || warm > 900)) { warm = 0; fight.Clean(); weather.Clear(); menu.Loading("", 1); if (!menu.Open) menu.Close(); }
            return;
        }
        if (Flying) { var o = keys.Read(dt); o.Trigger.Missile |= orders[0].Trigger.Missile; o.Trigger.Flares |= orders[0].Trigger.Flares; orders[0] = o; if (keys.NextTarget) world.Combat.NextTarget(Me.Fighter); }
        if (!paused) for (left += dt; left >= World.Tick; left -= World.Tick) StepOnce();
        Draw(paused ? 1 : left / World.Tick, paused ? 0 : dt);
        if (testing >= 0) { speed.Count(delta); if ((testFor -= delta) <= 0) NextTest(); return; }
        if (Flying && resultWait > 0 && (resultWait -= dt) <= 0) ShowResult();
        else if (demo && world.Result != null && menu.Now == Menu.Page.Home) { if ((resultWait -= dt) <= 0) Home(); }
        sound.Update(world, Me, Flying, settings, dt);
        // Can't keep up: first draw at a lower sharpness, then, until the player has picked a level of graphics, step that down.
        if (paused || trying) return;
        slowFor += delta; slowFrames++;
        if (slowFor < 4) return;
        double rate = slowFrames / slowFor, card = RenderingServer.ViewportGetMeasuredRenderTimeGpu(GetViewport().GetViewportRid());
        if (rate < 57 && card > 15.5 && ease > 0.7f) { ease -= 0.1f; Apply(); }
        else if (rate < 48 && ++slowTimes >= 2 && settings.Quality > Quality.Low && !settings.QualityPicked) { settings.Quality--; slowTimes = 0; settings.Save(); Apply(); } else if (rate >= 48) slowTimes = 0;
        slowFor = slowFrames = 0;
    }

    /// <summary>Draws the moment between the last two steps. `watch`: a fixed place to look from, and what at.</summary>
    private void Draw(double alpha, double dt, (Vec From, Vec To, float Fov)? watch = null)
    {
        var jet = Me.Jet; bool down = Me.Down > 0; Vec at = seen.Lerp(jet.Pos, alpha); var rot = facing.Slerp(jet.Rot.Godot(), (float)alpha); Vec? focus = null;
        if (Flying && keys.Focus && Me.Fighter.Target is { } t && fight.At.TryGetValue(t.Id, out var there)) focus = there;
        if (watch is { } w) chase.Watch(w.From, w.To, w.Fov);
        else if (demo && world.Boss == null && world.Convoy is { Trucks.Count: > 0 } c) chase.Orbit(c.Trucks[c.Trucks.Count / 2].Jet.Pos, world.Time, 150, 42);
        else if (demo) chase.Orbit(world.Boss?.Pos ?? at, world.Time, world.Boss != null ? 1250 : 34, world.Boss != null ? 330 : 7);
        else chase.Update(at, rot, jet, keys.Look, world.Time, (float)dt, down, focus);
        Space.Follow(chase.Eye); chase.Place();
        ground.Update(chase.Eye, warm > 0 || photos != null ? 40 : 3); towns.Update(); trees.Update(chase.Eye, warm > 0 || photos != null ? 40 : 2);
        fight.Update(alpha, dt, chase.Eye, down || demo ? Vec.Zero : jet.Path * jet.Speed, 1, settings.NoseView && !demo && watch == null ? Me.Fighter : null);
        heavens.Update(chase.Eye, camera.Position, dt, world.Boss, fight.HullAt);
        bool nose = settings.NoseView && !demo && watch == null; Vec moving = down || demo || watch != null ? Vec.Zero : jet.Path * jet.Speed;
        weather.Update(chase.Eye, -camera.Basis.Z, moving, heavens.Look.Rain, watch != null ? 0 : Clouds.At(chase.Eye), nose, dt);
        heavens.Clouds.Flash = weather.Flash; heavens.Clouds.Lamps.Clear(); if (weather.Lamp is { } bolt) heavens.Clouds.Lamps.Add(bolt); fight.Glow(heavens.Clouds.Lamps);
        hud.Pad = keys.Pad; if (hud.Visible) hud.Show(world, Me, camera, fight.At, at, keys.Autopilot);
    }

    /// <summary>Takes pictures of the game for checking how it looks, without anyone at the controls: `-- photos=chase@40,side+night,tunnel` (after a plus: which sky). They are saved in the folder OUT.</summary>
    private sealed class Photos(string list)
    {
        private readonly string[] names = list.Split(','); private int n, frame; private (Vec From, Vec To, float Fov)? watch; private Vec drift;
        private static readonly Orders still = new() { Controls = Controls.Neutral };
        private static void Run(Main m, double seconds, Action? before = null) { for (int i = 0; i < seconds * 60; i++) { before?.Invoke(); m.StepOnce(); m.StepOnce(); m.fight.Update(1, 1 / 60.0, m.chase.Eye, m.Me.Jet.Path * m.Me.Jet.Speed, 1, null); if (!m.demo) m.chase.Update(m.Me.Jet.Pos, m.Me.Jet.Rot.Godot(), m.Me.Jet, Vector2.Zero, m.world.Time, 1 / 60f, m.Me.Down > 0, null); } }

        /// <summary>A place where land meets deep water, and which way the water lies.</summary>
        private static (Vec At, Vec Way) Shore()
        {
            for (int i = 1; i < 4000; i++)
            {
                double far = 900 * Math.Sqrt(i), turn = i * 2.4; Vec at = new(Math.Cos(turn) * far, 0, Math.Sin(turn) * far); if (far > 36000 || Land.Height(at.X, at.Z) is < 0 or > 12) continue;
                for (int k = 0; k < 8; k++) { Vec way = new(Math.Cos(k * 0.785), 0, Math.Sin(k * 0.785)); if (Enumerable.Range(1, 12).All(s => Land.Height(at.X + way.X * s * 200, at.Z + way.Z * s * 200) < -3)) return (at, way); }
            }
            return default;
        }
        private void Set(Main m, string name)
        {
            string[] parts = name.Split('+'); string[] a = parts[0].Split('@'); m.settings.Sky = parts.Length > 1 ? Enum.Parse<Sim.Sky>(parts[1], true) : null; double at = a.Length > 1 ? double.Parse(a[1]) : 0; watch = null; drift = Vec.Zero;
            m.settings.Mission = a[0] is "first" or "trainee" or "frost" or "menu1" ? 0 : a[0] is "market" or "road" or "bombs" or "town" or "block" or "lost" or "retry" or "menu2" or "beams" ? 1 : 2; if (a[0].StartsWith("menu")) a[0] = "menu";
            if (a[0] is "menu" or "settings" or "controls") { m.Home(); Run(m, Math.Max(1, at)); if (a[0] != "menu") m.menu.Show(a[0] == "settings" ? Menu.Page.Settings : Menu.Page.Controls); m.menu.Loading("", 1); return; }
            m.demo = false; m.menu.Close(); m.menu.Loading("", 1); m.menu.Close(); m.settings.NoseView = a[0] == "nose"; m.Begin(new(m.Chosen, [PlayerJet.All[m.settings.Jet]])); m.hud.Visible = a[0] is "chase" or "nose" or "first" or "market" or "tunnel" or "approach" or "fire" or "low" or "sea"; m.orders[0] = still;
            var w = m.world; var b = w.Boss!; var cv = w.Convoy!; var me = m.Me.Fighter;
            void Away() { me.Hp = 100; me.Jet.Pos = b.Pos + new Vec(0, 2500, 0); }
            void Reach(int stage) { while (w.StageNumber < stage) { foreach (var f in w.Needed().ToList()) w.Combat.Destroy(f, me); Away(); m.StepOnce(); } }
            void PlaceMe(double z, double speed) { me.Jet = new Jet(b.Place(new(0, 0, z)), Math.Atan2(b.Path.X, -b.Path.Z), speed); m.seen = me.Jet.Pos; m.facing = me.Jet.Rot.Godot(); m.chase.Reset(); m.orders[0].Controls.Throttle = 0.5; }
            switch (a[0])
            {
                case "lost" or "retry": // nobody helps the trucks
                    while (w.Result == null) { me.Hp = 100; me.Jet.Pos = new(20000, 5000, 20000); m.StepOnce(); }
                    m.ShowResult(); if (a[0] == "retry") { m.menu.Retry(); m.warm = 0; m.hud.Visible = true; Run(m, 1); } m.menu.Loading("", 1); Input.MouseMode = Input.MouseModeEnum.Visible; break;
                case "trainee" or "frost": // one of them, from close by
                    if (a[0] == "frost") while (!w.Combat.Fighters.Exists(f => f.Name != null)) { foreach (var f in w.Needed().ToList()) w.Combat.Destroy(f, me); m.StepOnce(); }
                    else while (w.Needed().Count == 0) m.StepOnce();
                    Run(m, 2, () => me.Hp = 100); var who = w.Enemies.First(f => a[0] == "frost" ? f.Name != null : true).Jet; watch = (who.Pos + who.Path * 26 + who.Path.Cross(Vec.Up) * 14 + new Vec(0, 5, 0), who.Pos, 45); break;
                case "road" or "bombs" or "town" or "block": // the convoy from beside the road
                    m.autopilot = a[0] == "bombs" ? new(w) { Orders = false } : null; if (a[0] == "bombs") { while (w.Combat.Bombs.Count == 0 && w.Time < 400) { me.Hp = 100; m.StepOnce(); } m.autopilot = null; }
                    if (a[0] == "block") { while (w.StageNumber < 2) { foreach (var f in w.Needed().ToList()) w.Combat.Destroy(f, me); me.Hp = 100; m.StepOnce(); } }
                    Run(m, a[0] == "bombs" ? Math.Max(13.2, at) : Math.Max(2, at), () => me.Hp = 100); var (mid, way) = cv.Road.Place(a[0] == "block" ? 8340 : a[0] == "town" ? 0 : cv.Front - 60); Vec beside = way.Cross(Vec.Up);
                    watch = a[0] switch { "road" => (mid + way * 45 + beside * 26 + new Vec(0, 13, 0), mid + new Vec(0, 2, 0), 50), "town" => (mid + way * 420 + beside * 160 + new Vec(0, 130, 0), mid, 60), "block" => (mid - way * 130 + beside * 60 + new Vec(0, 45, 0), mid, 55), _ => (mid - way * 330 + beside * 190 + new Vec(0, 120, 0), mid - way * 60, 60) }; break;
                case "chase" or "nose" or "first" or "market": m.autopilot = new(w); while (w.Time < at - 5) m.StepOnce(); Run(m, 5); break;
                case "low": // along a valley, trees and all
                    var at0 = new Vec(-9000, 0, -3000); me.Jet = new Jet(at0 with { Y = Land.Surface(at0.X, at0.Z) + 90 }, 0.6, 220); m.seen = me.Jet.Pos; m.facing = me.Jet.Rot.Godot(); m.chase.Reset(); m.chase.Update(m.seen, m.facing, me.Jet, Vector2.Zero, 0, 0.1f, false, null); m.hud.Visible = true; break;
                case "sea" or "coast": // skimming the waves past a shore, and that shore from higher up
                    var shore = Shore(); double sail = Math.Atan2(shore.Way.X, -shore.Way.Z); Vec along = shore.Way.Cross(Vec.Up);
                    if (a[0] == "coast") { m.hud.Visible = false; watch = (shore.At + shore.Way * 700 + new Vec(0, 420, 0), shore.At + along * 700, 60); break; }
                    me.Jet = new Jet(shore.At + shore.Way * 350 + new Vec(0, 22, 0), sail, 240); m.seen = me.Jet.Pos; m.facing = me.Jet.Rot.Godot(); m.chase.Reset(); Run(m, 1.6, () => { me.Hp = 100; me.Jet.Pos = me.Jet.Pos with { Y = 22 }; }); break;
                case "autumn" or "snow" or "desert" or "ash" or "plain": // the middle of each region
                    int which = Array.IndexOf(["autumn", "snow", "desert", "ash"], a[0]); double best = -1; Vec heart = default; var r = new double[4];
                    for (int gx = -36; gx <= 36; gx += 2) for (int gz = -36; gz <= 36; gz += 2) { double x = gx * 1000, z = gz * 1000, h = Land.Height(x, z); if (h < 60 || h > 900) continue; Regions.Shares(x, z, r); double much = (which < 0 ? 1 - r.Max() : r[which]) - M.Hypot(x, z) / 400000; if (much > best) (best, heart) = (much, new(x, h, z)); }
                    m.hud.Visible = false; watch = (heart + new Vec(0, 330, 0), heart + Look.Of(m.settings.Sky ?? w.Mission.Sky).Sun.ToVec().Cross(Vec.Up).Normal * 1500 + new Vec(0, 60, 0), 62); break;
                case "cloud" or "incloud" or "beams": // a large cloud from close by, from inside, and the light under the clouds. The camera moves, as it does in flight
                    m.hud.Visible = false; var big = Clouds.All.Where(c => c.R > 1000 && c.Pos.Y > 1900).OrderBy(c => (c.Pos - me.Jet.Pos).Length).First(); Vec sun = Look.Of(m.settings.Sky ?? w.Mission.Sky).Sun.ToVec(), cross = sun.Cross(Vec.Up).Normal; drift = cross * 3.5;
                    var spot = a[0] == "cloud" ? big.Pos + cross * 1900 + sun * 500 - new Vec(0, 350, 0) : a[0] == "incloud" ? big.Lobes.MaxBy(l => l.R) is var l0 ? new Vec(l0.X, l0.Y, l0.Z) + cross * (l0.R * 0.86) : default : big.Pos - sun * 4500; if (a[0] == "beams") spot = spot with { Y = Land.Surface(spot.X, spot.Z) + 260 };
                    watch = (spot, a[0] == "beams" ? spot + sun with { Y = 0.12 } * 1000 : big.Pos, 65); break;
                case "bolt" or "side": Run(m, 20, Away); watch = (b.Place(new(-950, 160, -500)), b.Place(new(0, 0, -40)), 60); break;
                case "stern": Reach(1); while (b.Doors < 1) { Away(); m.StepOnce(); } Run(m, 3, Away); watch = (b.Place(new(210, 90, 950)), b.Place(new(0, 0, 200)), 55); break;
                case "approach" or "tunnel" or "fire":
                    Reach(1); while (b.Doors < 1) { Away(); m.StepOnce(); }
                    if (a[0] == "fire") { foreach (var f in w.Enemies.Where(f => f.Kind == Kind.Reactor).ToList()) w.Combat.Destroy(f, me); PlaceMe(60, 260); Run(m, 0.9, () => me.Hp = 100); }
                    else { PlaceMe(a[0] == "tunnel" ? 330 : 1500, 230); Run(m, a[0] == "tunnel" ? 1.1 : 1.5, () => me.Hp = 100); }
                    break;
                case "break": Reach(2); while (!b.Falling) { Away(); m.StepOnce(); } Run(m, at > 0 ? at : 4, Away); watch = (b.Place(new(-1150, 120, -350)), b.Place(new(0, 0, -60)), 60); break;
            }
        }
        public void Step(Main m)
        {
            // Nothing is drawn until the picture is ready to be taken: drawing is by far the slowest part without a graphics card.
            if (frame == 0) { RenderingServer.RenderLoopEnabled = false; Set(m, names[n]); }
            frame++; if (frame > 1000 && watch is { } w) watch = w with { From = w.From + drift };
            m.Draw(1, frame > 1000 ? 1 / 60.0 : 0, watch);
            if (frame < 1000) { if (frame > 4 && m.ground.Pending + m.trees.Pending == 0 || frame == 999) { GD.Print($"ready {names[n]} {frame} {Time.GetTicksMsec() / 1000.0:0.0} s"); frame = 1000; RenderingServer.RenderLoopEnabled = true; m.weather.Skip = 9; if (names[n].StartsWith("bolt")) m.weather.Strike(m.chase.Eye, -m.camera.Basis.Z, 0.5); } else System.Threading.Thread.Sleep(20); return; }
            if (frame < (drift.Length > 0 ? 1012 : 1007)) return;
            string file = $"{OS.GetEnvironment("OUT")}/{names[n].Replace('@', '-').Replace('+', '-')}.png"; m.GetViewport().GetTexture().GetImage().SavePng(file); GD.Print($"{file} {Time.GetTicksMsec() / 1000.0:0.0} s"); frame = 0;
            if (++n == names.Length) m.GetTree().Quit();
        }
    }
}
