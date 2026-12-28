using System;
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
    private World world = null!; private Seat Me => world.Seats[0];
    private Orders[] orders = [new()]; private Autoplay? autopilot; private Task? making; private Photos? photos;
    private double left, resultWait, shownAt; private double slowFor; private int warm, slowFrames, slowTimes; private bool demo, paused, trying; private Vec seen; private Quaternion facing = Quaternion.Identity;
    private bool Flying => !demo && !paused;

    public override void _Ready()
    {
        string[] args = OS.GetCmdlineUserArgs(); if (args.FirstOrDefault(a => a.StartsWith("photos=")) is { } list) { photos = new(list[7..]); settings.Fullscreen = false; }
        var font = GD.Load<Font>("res://assets/barlow-600.woff2"); Keys.Register(); keys = new(settings); GetTree().AutoAcceptQuit = false;
        var front = new CanvasLayer(); AddChild(front); front.AddChild(hud = new(settings, font) { Visible = false, MouseFilter = Control.MouseFilterEnum.Ignore }); hud.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect); front.AddChild(menu = new(settings, font));
        menu.Fly = Fly; menu.Continue = () => Pause(false); menu.Quit = Leave; menu.Changed = Apply;
        if (args.Contains("tryout")) { trying = true; settings.Fullscreen = false; AddChild(new Tryout(() => making != null || warm > 0 ? "loading" : menu.Open ? $"menu {menu.Now}" : $"flying, {Me.Jet.Speed:0} m/s, {Me.Jet.Pos.Y:0} m, {Me.Fighter.Ammo} rounds, {Me.Fighter.Missiles} missiles, stage {world.StageNumber}, {Engine.GetFramesPerSecond():0} frames a second")); }
        Window(); menu.Loading("Making clouds and sounds", 0.05f);
        making = Task.WhenAll(Task.Run(Pictures.Make), Task.Run(Sound.Make));
    }
    /// <summary>Once the pictures and sounds are made.</summary>
    private void Build()
    {
        var look = Look.Dawn; var land = new LandMap(look);
        AddChild(heavens = new(look)); AddChild(ground = new(land)); AddChild(trees = new(land)); AddChild(fight = new(look)); AddChild(sound = new());
        AddChild(camera = new() { Near = 1, Far = 60000, Fov = 60 }); chase = new(camera, settings); Apply(); Home();
        warm = 1;
    }
    private void Home() { demo = true; paused = false; Begin(new(Mission.Drover, [PlayerJet.All[settings.Jet]])); autopilot = new(world); menu.Show(Menu.Page.Home); hud.Visible = false; }
    private void Begin(World next)
    {
        world = next; orders = new Orders[world.Seats.Count]; left = resultWait = 0; world.Combat.Level = Level.All[settings.Level]; autopilot = null;
        fight.Show(world); chase.Reset(); hud.Reset(); keys.Reset(); seen = Me.Jet.Pos; facing = Me.Jet.Rot.Godot();
    }
    private void Fly()
    {
        demo = paused = false; Begin(new(Mission.Drover, [PlayerJet.All[settings.Jet]])); menu.Close(); hud.Visible = true; warm = 1; Input.MouseMode = Input.MouseModeEnum.Captured;
    }
    private void Pause(bool on)
    {
        if (demo || menu.Open == on && paused == on) return;
        paused = on; keys.Reset(); Input.MouseMode = on ? Input.MouseModeEnum.Visible : Input.MouseModeEnum.Captured;
        if (on) menu.Show(Menu.Page.Paused); else menu.Close();
    }
    private void ShowResult()
    {
        var r = world.Result!; bool best = r.Score > settings.Best;
        if (best) { settings.Best = (int)r.Score; settings.BestRank = r.Rank.ToString(); settings.Save(); }
        menu.Last = r; menu.Best = best; shownAt = Time.GetTicksMsec(); demo = true; autopilot = new(world); hud.Visible = false; Input.MouseMode = Input.MouseModeEnum.Visible; menu.Show(Menu.Page.Result);
    }
    private void Leave() { settings.Save(); GetTree().Quit(); }

    private void Window() { var want = settings.Fullscreen ? DisplayServer.WindowMode.Fullscreen : DisplayServer.WindowMode.Windowed; bool full = DisplayServer.WindowGetMode() is DisplayServer.WindowMode.Fullscreen or DisplayServer.WindowMode.ExclusiveFullscreen; if (full != settings.Fullscreen) DisplayServer.WindowSetMode(want); }
    private void Apply()
    {
        Window(); if (heavens == null) return;
        var view = GetViewport(); var q = settings.Quality; int high = DisplayServer.WindowGetSize().Y;
        // Drawn smaller and enlarged with FSR 2 above about 1440 lines, or lower on the lower settings.
        float share = Math.Min(1, (q switch { Quality.High => 1300f, Quality.Medium => 1000f, _ => 720f }) / Math.Max(1, high));
        bool enlarge = share < 0.97f; view.Scaling3DMode = enlarge ? Viewport.Scaling3DModeEnum.Fsr2 : Viewport.Scaling3DModeEnum.Bilinear; view.Scaling3DScale = enlarge ? share : 1; view.UseTaa = !enlarge;
        heavens.Steps = q switch { Quality.High => 72, Quality.Medium => 48, _ => 30 }; ground.Detail = photos != null && OS.GetEnvironment("FAST") == "1" ? 1.1 : q switch { Quality.High => 2.2, Quality.Medium => 1.7, _ => 1.3 }; heavens.Air.SsaoEnabled = q != Quality.Low;
        heavens.Sun.DirectionalShadowMaxDistance = q == Quality.Low ? 2500 : 5000; RenderingServer.DirectionalShadowAtlasSetSize(q == Quality.High ? 4096 : 2048, true);
        fight.Calm = !settings.Flashes; if (demo) world.Combat.Level = Level.All[settings.Level];
        if (demo && menu.Now == Menu.Page.Home && Me.Own != PlayerJet.All[settings.Jet] && world.Steps < 1200) { Begin(new(Mission.Drover, [PlayerJet.All[settings.Jet]])); autopilot = new(world); }
    }

    public override void _Notification(int what)
    {
        if (what == NotificationWMCloseRequest) Leave();
        else if (what == NotificationApplicationFocusOut && world != null && Flying && photos == null && !trying) Pause(true);
    }
    public override void _UnhandledInput(InputEvent e)
    {
        if (world == null || warm > 0) return;
        if (e.IsActionPressed("pause")) { if (paused) { if (menu.Now == Menu.Page.Paused) Pause(false); else menu.Show(Menu.Page.Paused); } else if (demo) { if (menu.Now is Menu.Page.Settings or Menu.Page.Controls) menu.Show(world.Result != null ? Menu.Page.Result : Menu.Page.Home); } else Pause(true); GetViewport().SetInputAsHandled(); return; }
        if (!Flying) return;
        keys.On(e);
        if (e.IsActionPressed("again")) Fly();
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
        if (warm > 0)
        {
            // The ground near you comes first, behind the cover.
            Draw(1, 0); warm++; menu.Loading(Regions.Name(world.Mission.Region), Math.Clamp(1 - ground.Pending / 60f, 0.6f, 0.99f));
            if (warm > 6 && (ground.Pending + trees.Pending == 0 || warm > 900)) { warm = 0; menu.Loading("", 1); if (!menu.Open) menu.Close(); }
            return;
        }
        if (Flying) { var o = keys.Read(dt); o.Trigger.Missile |= orders[0].Trigger.Missile; o.Trigger.Flares |= orders[0].Trigger.Flares; orders[0] = o; if (keys.NextTarget) world.Combat.NextTarget(Me.Fighter); }
        if (!paused) for (left += dt; left >= World.Tick; left -= World.Tick) StepOnce();
        Draw(paused ? 1 : left / World.Tick, paused ? 0 : dt);
        if (Flying && resultWait > 0 && (resultWait -= dt) <= 0) ShowResult();
        else if (demo && world.Result != null && menu.Now == Menu.Page.Home) { if ((resultWait -= dt) <= 0) Home(); }
        sound.Update(world, Me, Flying, settings, dt);
        // Until the player picks a level of graphics: step down when this computer can't keep up.
        if (paused || settings.QualityPicked || trying) return;
        slowFor += delta; slowFrames++;
        if (slowFor < 4) return;
        if (slowFrames / slowFor < 48 && ++slowTimes >= 2 && settings.Quality > Quality.Low) { settings.Quality--; slowTimes = 0; settings.Save(); Apply(); } else if (slowFrames / slowFor >= 48) slowTimes = 0;
        slowFor = slowFrames = 0;
    }

    /// <summary>Draws the moment between the last two steps. `watch`: a fixed place to look from, and what at.</summary>
    private void Draw(double alpha, double dt, (Vec From, Vec To, float Fov)? watch = null)
    {
        var jet = Me.Jet; bool down = Me.Down > 0; Vec at = seen.Lerp(jet.Pos, alpha); var rot = facing.Slerp(jet.Rot.Godot(), (float)alpha); Vec? focus = null;
        if (Flying && keys.Focus && Me.Fighter.Target is { } t && fight.At.TryGetValue(t.Id, out var there)) focus = there;
        if (watch is { } w) chase.Watch(w.From, w.To, w.Fov);
        else if (demo) chase.Orbit(world.Boss?.Pos ?? at, world.Time, 1250, 330);
        else chase.Update(at, rot, jet, keys.Look, world.Time, (float)dt, down, focus);
        Space.Follow(chase.Eye); chase.Place();
        ground.Update(chase.Eye, warm > 0 || photos != null ? 40 : 3); trees.Update(chase.Eye, warm > 0 || photos != null ? 40 : 2); heavens.Update(camera.Position);
        fight.Update(alpha, dt, chase.Eye, down || demo ? Vec.Zero : jet.Path * jet.Speed, 1, settings.NoseView && !demo && watch == null ? Me.Fighter : null);
        if (hud.Visible) hud.Show(world, Me, camera, fight.At, at, keys.Autopilot);
    }

    /// <summary>Takes pictures of the game for checking how it looks, without anyone at the controls: `-- photos=chase@40,side,tunnel`. They are saved in the folder OUT.</summary>
    private sealed class Photos(string list)
    {
        private readonly string[] names = list.Split(','); private int n, frame; private (Vec, Vec, float)? watch;
        private static readonly Orders still = new() { Controls = Controls.Neutral };
        private static void Run(Main m, double seconds, Action? before = null) { for (int i = 0; i < seconds * 60; i++) { before?.Invoke(); m.StepOnce(); m.StepOnce(); m.fight.Update(1, 1 / 60.0, m.chase.Eye, m.Me.Jet.Path * m.Me.Jet.Speed, 1, null); if (!m.demo) m.chase.Update(m.Me.Jet.Pos, m.Me.Jet.Rot.Godot(), m.Me.Jet, Vector2.Zero, m.world.Time, 1 / 60f, m.Me.Down > 0, null); } }

        private void Set(Main m, string name)
        {
            string[] a = name.Split('@'); double at = a.Length > 1 ? double.Parse(a[1]) : 0; watch = null;
            if (a[0] is "menu" or "settings" or "controls") { m.Home(); Run(m, Math.Max(1, at)); if (a[0] != "menu") m.menu.Show(a[0] == "settings" ? Menu.Page.Settings : Menu.Page.Controls); m.menu.Loading("", 1); return; }
            m.demo = false; m.menu.Close(); m.menu.Loading("", 1); m.menu.Close(); m.settings.NoseView = a[0] == "nose"; m.Begin(new(Mission.Drover, [PlayerJet.All[m.settings.Jet]])); m.hud.Visible = a[0] is "chase" or "nose" or "tunnel" or "approach" or "fire"; m.orders[0] = still;
            var w = m.world; var b = w.Boss!; var me = m.Me.Fighter;
            void Away() { me.Hp = 100; me.Jet.Pos = b.Pos + new Vec(0, 2500, 0); }
            void Reach(int stage) { while (w.StageNumber < stage) { foreach (var f in w.Needed().ToList()) w.Combat.Destroy(f, me); Away(); m.StepOnce(); } }
            void PlaceMe(double z, double speed) { me.Jet = new Jet(b.Place(new(0, 0, z)), Math.Atan2(b.Path.X, -b.Path.Z), speed); m.seen = me.Jet.Pos; m.facing = me.Jet.Rot.Godot(); m.chase.Reset(); m.orders[0].Controls.Throttle = 0.5; }
            switch (a[0])
            {
                case "chase" or "nose": m.autopilot = new(w); while (w.Time < at - 5) m.StepOnce(); Run(m, 5); break;
                case "low": // along a valley, trees and all
                    var at0 = new Vec(-9000, 0, -3000); me.Jet = new Jet(at0 with { Y = Land.Surface(at0.X, at0.Z) + 90 }, 0.6, 220); m.seen = me.Jet.Pos; m.facing = me.Jet.Rot.Godot(); m.chase.Reset(); m.chase.Update(m.seen, m.facing, me.Jet, Vector2.Zero, 0, 0.1f, false, null); m.hud.Visible = true; break;
                case "side": Run(m, 20, Away); watch = (b.Place(new(-950, 160, -500)), b.Place(new(0, 0, -40)), 60); break;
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
            frame++; m.Draw(1, frame > 1000 ? 1 / 60.0 : 0, watch);
            if (frame < 1000) { if (frame > 4 && m.ground.Pending + m.trees.Pending == 0 || frame == 999) { GD.Print($"ready {names[n]} {frame} {Time.GetTicksMsec() / 1000.0:0.0} s"); frame = 1000; RenderingServer.RenderLoopEnabled = true; } else System.Threading.Thread.Sleep(20); return; }
            if (frame < 1007) return;
            string file = $"{OS.GetEnvironment("OUT")}/{names[n].Replace('@', '-')}.png"; m.GetViewport().GetTexture().GetImage().SavePng(file); GD.Print($"{file} {Time.GetTicksMsec() / 1000.0:0.0} s"); frame = 0;
            if (++n == names.Length) m.GetTree().Quit();
        }
    }
}
