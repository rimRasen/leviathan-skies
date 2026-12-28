using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>The flight display, for one player. It is drawn 900 units high whatever the screen, times the size the player chose.</summary>
public sealed partial class Hud(Settings settings, Font font) : Control
{
    private World world = null!; private Seat me = null!; private Camera3D camera = null!; private Dictionary<int, Vec> shown = null!; private bool autopilot; private Vec jetAt;
    private string note = "", radio = "", banner = ""; private double noteUntil, radioUntil, bannerUntil, hitUntil, hurtUntil, placeSince; private Speaker speaker; private Region? place; private Vec hitAt; private bool killed;
    private float w, h, scale = 1;
    private Palette C => Palette.All[settings.HudColours];
    /// <summary>First flight lessons, or null.</summary>
    public Hints? Hints; public bool Pad;

    public void Reset() { noteUntil = radioUntil = bannerUntil = hitUntil = hurtUntil = 0; place = null; }
    public void Show(World world, Seat me, Camera3D camera, Dictionary<int, Vec> shown, Vec jetAt, bool autopilot) { this.world = world; this.me = me; this.camera = camera; this.shown = shown; this.jetAt = jetAt; this.autopilot = autopilot; QueueRedraw(); }

    public void On(GameEvent e, World world, Seat me)
    {
        double now = world.Time;
        void Say(string s) { note = s; noteUntil = now + 1.6; }
        switch (e)
        {
            case Hit h when h.By == me.Fighter: hitAt = h.Pos; killed = false; hitUntil = now + 0.25; if (now > noteUntil - 1.2) Say("HIT"); break;
            case Hit h when h.On == me.Fighter: hurtUntil = now + 0.4; break;
            case Destroyed d when d.On.Team == 1:
                if (d.By == me.Fighter) { hitAt = d.Pos; killed = true; hitUntil = now + 0.7; }
                if (d.By?.Kind != Kind.Wingman) Say(d.By != null ? $"{d.On.Label} DESTROYED  +{d.On.Worth ?? d.On.Kind.Points()}{(world.Chain > 1 ? $" x{world.Chain}" : "")}" : $"{d.On.Label} CRASHED");
                break;
            case Destroyed { On.Team: 2 } c when c.By?.Team == 0: Say($"CIVILIAN SHOT DOWN  -{Rules.CivilianCost}"); break;
            case Recognised r: Say($"{r.What.Label}: IDENTIFIED  +{Rules.KnowWorth}"); break;
            case GotHome: Say($"TRUCK HOME  +{Rules.TruckWorth}"); break;
            case Missed m when m.By == me.Fighter: Say(m.Decoyed ? "MISS: FLARES" : "MISS"); break;
            case Radio r when r.To == null || r.To == me: radio = Lines.Text(r.Line); speaker = r.Who; radioUntil = now + 3.4; break;
            case StageCleared: banner = "STAGE CLEARED"; bannerUntil = now + 3; break;
            case StageBegan s: banner = s.Stage.Title.ToUpperInvariant(); bannerUntil = now + 5; break;
            case MissionDone d: banner = d.Result.Lost ? "ALL TRUCKS LOST" : "MISSION COMPLETE"; bannerUntil = now + 14; break;
        }
    }

    public override void _Draw()
    {
        if (world == null) return;
        scale = Size.Y / 900 * settings.HudSize; w = Size.X / scale; h = Size.Y / scale;
        DrawSetTransform(Vector2.Zero, 0, Vector2.One * scale);
        if (me.Down > 0)
        {
            Text("SHOT DOWN", w / 2, h * 0.4f, 38, C.Danger); if (world.Result == null) Text("Back to the start of this stage", w / 2, h * 0.4f + 38, 18, C.Calm);
            return;
        }
        var jet = me.Jet; var colour = me.PullUp || jet.Stall > 0.1 ? C.Danger : C.Calm; float cx = w / 2, mid = h / 2;
        Place();
        Targets();
        // Nose: where the guns would point. Dot: where the jet is really going.
        if (Ahead(jet.Rot.Nose) is { } n) Ink([new(n.X - 20, n.Y), new(n.X - 7, n.Y), new(n.X, n.Y + 7), new(n.X + 7, n.Y), new(n.X + 20, n.Y)], colour);
        if (Ahead(jet.Path) is { } p) Ring(p, 3, colour);
        Ladder(jet, colour);

        float x = Math.Min(w * 0.27f, 330);
        Tape(cx - x, mid, -1, jet.Speed * 3.6, 20, 0.5f, "KM/H", colour); Tape(cx + x, mid, 1, jet.Pos.Y, 50, 0.2f, "ALTITUDE M", colour);
        double above = jet.Pos.Y - Land.Surface(jet.Pos.X, jet.Pos.Z);
        if (above < 600) Text($"GROUND {above:0}", cx + x + 4, mid + 112, 16, above < 130 ? C.Warn : colour, -1);
        Text($"{jet.GLoad:0.0} G", cx - x - 4, mid + 112, 16, jet.HighG > 0.4 ? C.Warn : colour, 1);
        float tx = cx - x + 14, th = 120, full = (float)jet.Throttle * th; // throttle: amber is afterburner
        DrawRect(new(tx, mid - th / 2, 6, th), Palette.Plate); DrawRect(new(tx, mid + th / 2 - full, 6, full), jet.Throttle > 0.55 ? C.Warn : colour);
        Compass(jet, colour);

        if (me.PullUp) Text("PULL UP", cx, h * 0.3f, 34, C.Danger);
        else if (me.HullAhead) Text("HULL AHEAD", cx, h * 0.3f, 30, C.Danger);
        else if (jet.Stall > 0.1) Text("STALL", cx, h * 0.3f, 34, C.Danger);
        else if (me.Outside) Text("TURN BACK: LEAVING THE MAP", cx, h * 0.3f, 25, C.Danger);
        string? mode = jet.PostStall > 0.3 ? "POST-STALL" : jet.HighG > 0.4 ? "HIGH-G" : autopilot ? "AUTOPILOT" : null;
        if (mode != null) Text(mode, cx, h * 0.36f, 18, colour);

        Radar(106, h - 118, 78); Weapons(w - 256, h - 182); Goals(); Warnings();
        if (world.Time < bannerUntil) Text(banner, cx, h * 0.14f, 31, C.Calm);
        if (world.Time < radioUntil) Text($"{speaker switch { Speaker.Rook => "ROOK", Speaker.Convoy => "TRUCK ONE", _ => "COMMAND" }}: {radio}", cx, h * 0.88f, 21, speaker == Speaker.Command ? C.Goal : C.Friend);
        if (Hints?.Text(world, me, Pad) is { } hint) { DrawRect(new(cx - 330, h * 0.70f - 20, 660, 40), Palette.Plate with { A = 0.6f }); Text(hint, cx, h * 0.70f, 20, C.Goal); }
        if (world.Time < noteUntil) Text(note, cx, h * 0.40f, 23, C.Calm);
    }

    /// <summary>Names the region for a few seconds when you cross into it.</summary>
    private void Place()
    {
        var now = Regions.At(me.Jet.Pos.X, me.Jet.Pos.Z);
        if (now != place) { place = now; placeSince = world.Time; }
        double age = world.Time - placeSince;
        if (age is >= 0 and < 5) Text(Regions.Name(now).ToUpperInvariant(), w / 2, h * 0.80f, 22, C.Calm with { A = (float)Math.Clamp(Math.Min(age * 1.5, (5 - age) * 1.2), 0, 1) });
    }
    /// <summary>Horizon and climb lines, every 15 degrees, fixed to the world.</summary>
    private void Ladder(Jet jet, Color colour)
    {
        Vec f = jet.Rot.Nose; double level = f.Flat, heading = Math.Atan2(f.X, -f.Z); colour.A = 0.6f;
        if (level < 0.2) return;
        for (int deg = -60; deg <= 60; deg += 15)
        {
            double up = deg * M.Deg, c = Math.Cos(up), wide = (deg != 0 ? 0.085 : 0.16) / c;
            if (Math.Abs(up - Math.Asin(M.Clamp(f.Y, -1, 1))) > 0.42) continue;
            Vector2? At(double turn) => Ahead(new(Math.Sin(heading + turn) * c, Math.Sin(up), -Math.Cos(heading + turn) * c));
            if (At(-wide) is not { } a || At(-wide * 0.55) is not { } b || At(wide * 0.55) is not { } d || At(wide) is not { } e) continue;
            Ink([a, b], colour, 1.5f); Ink([d, e], colour, 1.5f);
            if (deg != 0) Text((deg < 0 ? "-" : "") + Math.Abs(deg), e.X + 14, e.Y, 13, colour);
        }
    }
    private void Tape(float x, float y, int side, double value, int step, float per, string name, Color colour)
    {
        const float H = 92;
        for (int v = (int)Math.Ceiling((value - H / per) / step) * step; v <= value + H / per; v += step)
        {
            if (v < 0) continue;
            float at = y - (float)(v - value) * per; bool major = v % (step * 5) == 0; if (Math.Abs(at - y) < 21) continue;
            DrawLine(new(x, at), new(x + side * (major ? 12 : 6), at), colour with { A = 0.75f }, 1.5f);
            if (major) Text(v.ToString(), x + side * 18, at, 14, colour, side < 0 ? 1 : -1);
        }
        Vector2[] box = [new(x - side * 8, y), new(x, y - 8), new(x, y - 18), new(x + side * 86, y - 18), new(x + side * 86, y + 18), new(x, y + 18), new(x, y + 8), new(x - side * 8, y)];
        DrawColoredPolygon(box[..^1], Palette.Plate with { A = 0.62f }); DrawPolyline(box, colour, 1.5f, true);
        Text($"{value:0}", side < 0 ? x - 8 : x + 78, y + 1, 28, colour, 1); Text(name, x + side * 43, y - H - 13, 14, colour);
    }
    private void Compass(Jet jet, Color colour)
    {
        Vec f = jet.Rot.Nose; double heading = (Math.Atan2(f.X, -f.Z) / M.Deg + 360) % 360; float span = Math.Min(170, w * 0.16f), per = span / 45;
        for (int d = (int)Math.Ceiling((heading - 44) / 5) * 5; d <= heading + 44; d += 5)
        {
            float x = w / 2 + (float)(d - heading) * per; int whole = ((d % 360) + 360) % 360; var c = colour with { A = 1 - Math.Abs((float)(d - heading)) / 50 };
            DrawLine(new(x, 20), new(x, d % 15 == 0 ? 29 : 24), c, 1.5f);
            if (d % 30 == 0) Text(whole switch { 0 => "N", 90 => "E", 180 => "S", 270 => "W", _ => $"{whole:000}" }, x, 43, 16, c);
        }
        Arrow(w / 2, 13, Mathf.Pi / 2, colour, 0.6f);
    }

    private void Targets()
    {
        var f0 = me.Fighter; var needed = world.Needed(); Vec from = f0.Jet.Pos;
        foreach (var f in world.Combat.FoesOf(f0))
        {
            if (!shown.TryGetValue(f.Id, out var at)) continue;
            var (s, ahead) = Screen(at); bool mine = f == f0.Target, locked = f0.Weapon != 0 ? f0.LockOn(f) >= 1 : f0.Lock >= 1; double range = (at - from).Length; var colour = mine && locked ? C.Danger : f.Unknown ? C.Warn : C.Calm;
            if (ahead && s.X > 30 && s.X < w - 30 && s.Y > 30 && s.Y < h - 30)
            {
                float half = mine ? 16 : 9;
                Brackets(s, half, colour);
                double reach = f.Ground && f.Kind.Ground().Guns ? f.Kind.Ground().Reach : 0;
                if (f.Ground) Ink([new(s.X - half, s.Y + half + 4), new(s.X + half, s.Y + half + 4)], reach > 0 && range < reach ? C.Danger : colour); // underlined: fixed. Red: it can shoot you from here
                if (f.Cover > 0.5 && range < 5000 && f.Mount == null) Text("IN CLOUD", s.X, s.Y + half + 12, 12, colour);
                double special = f0.LockOn(f); if (special >= 0) Diamond(s, 20 + (1 - (float)special) * 40, special >= 1 ? C.Danger : C.Goal);
                if (needed.Contains(f)) Text("TGT", s.X, s.Y - half - 10, 13, C.Goal); // counts towards the objective
                // Details for the target and anyone close; the rest stay uncluttered.
                if (mine)
                {
                    Text(range < 1000 ? $"{Math.Round(range / 10) * 10:0} m" : $"{range / 1000:0.0} km", s.X + 22, s.Y - 9, 15, colour, -1); Text(f.Unknown ? "UNKNOWN: GET CLOSER TO LOOK" : $"{f.Label} {Math.Max(0, f.Hp / f.MaxHp * 100):0}%", s.X + 22, s.Y + 8, 13, colour, -1);
                    if (f0.Weapon == 0 && f0.Lock > 0.02) Diamond(s, 24 + (1 - (float)f0.Lock) * 70, colour); // the seeker closes in as the lock builds
                }
                else if (range < 4000 || f.Unknown) Text(f.Label, s.X + 14, s.Y, 13, colour, -1);
            }
            else if (mine)
            {
                // Off screen: an arrow on a ring round the centre, pointing the way to turn. Behind you the picture is mirrored, so flip it.
                float k = ahead ? 1 : -1, a = Mathf.Atan2((s.Y - h / 2) * k, (s.X - w / 2) * k), r = Math.Min(w, h) * 0.3f; Vector2 way = new(Mathf.Cos(a), Mathf.Sin(a)), c = new(w / 2, h / 2);
                Arrow(c.X + way.X * r, c.Y + way.Y * r, a, colour); Text($"{range / 1000:0.0} km", c.X + way.X * (r - 32), c.Y + way.Y * (r - 32), 14, colour);
            }
            if (mine && range < Sim.Weapons.GunRange) { var (q, front) = Screen(Combat.LeadPoint(f0, f, Sim.Weapons.GunSpeed)); if (front) { Ring(q, 11, C.Goal); Ring(q, 2, C.Goal); } }
        }
        if (world.Time < hitUntil && Screen(hitAt) is (var z, true)) foreach (var d in new Vector2[] { new(1, 1), new(1, -1), new(-1, 1), new(-1, -1) }) DrawLine(z + d * (killed ? 14 : 8), z + d * (killed ? 30 : 17), killed ? C.Danger : Colors.White, killed ? 4 : 2.5f, true);
        foreach (var s in world.Seats) foreach (var (f, name) in new[] { (s.Wingman, "ROOK"), (s == me ? null : s.Fighter, "FRIEND") })
            if (f is { Alive: true } && shown.TryGetValue(f.Id, out var at) && Screen(at) is (var q, true)) { Ink([new(q.X - 7, q.Y - 20), new(q.X, q.Y - 13), new(q.X + 7, q.Y - 20)], C.Friend); Text(name, q.X, q.Y - 29, 13, C.Friend); }
        foreach (var f in world.Combat.Fighters) if (f.Alive && f.Team == 2 && !f.Unknown && shown.TryGetValue(f.Id, out var at) && Screen(at) is (var q, true)) { Ring(q, 12, C.Friend); Text("CIVILIAN", q.X, q.Y - 22, 13, C.Friend); }
        if (world.Convoy is { Trucks.Count: > 0 } convoy)
        {
            // A mark over each truck, and a name over the first.
            for (int i = 0; i < convoy.Trucks.Count; i++)
            {
                var t = convoy.Trucks[i]; if (!shown.TryGetValue(t.Id, out var at) || Screen(at) is not (var q, true)) continue;
                var c = t.Hp < t.MaxHp * 0.5 ? C.Warn : C.Friend; double far = (at - me.Jet.Pos).Length; float r = far < 2500 ? 5 : 3;
                Ink([new(q.X - r, q.Y - r - 8), new(q.X, q.Y - 8), new(q.X + r, q.Y - r - 8)], c);
                if (i == 0) Text($"TRUCKS  {far / 1000:0.0} km", q.X, q.Y - 26, 13, C.Friend);
            }
        }
        if (world.Time < hurtUntil) { var c = C.Danger with { A = (float)(hurtUntil - world.Time) * (settings.Flashes ? 0.9f : 0.3f) }; foreach (var r in new Rect2[] { new(0, 0, w, 26), new(0, h - 26, w, 26), new(0, 26, 26, h - 52), new(w - 26, 26, 26, h - 52) }) DrawRect(r, c); }
    }

    /// <summary>Up is the way you are flying, the edge is 6 km.</summary>
    private void Radar(float cx, float cy, float R)
    {
        var c = new Vector2(cx, cy); Vec f = me.Jet.Rot.Nose; double fl = f.Flat is > 0 and var l ? l : 1, fx = f.X / fl, fz = f.Z / fl, k = R / 6000; var faint = C.Calm with { A = 0.28f };
        DrawCircle(c, R, Palette.Plate with { A = 0.6f }); foreach (float r in new[] { R / 3, R * 2 / 3 }) DrawArc(c, r, 0, Mathf.Tau, 48, faint, 1, true);
        DrawLine(c, c + new Vector2(-0.5f, -0.866f) * R, faint, 1, true); DrawLine(c, c + new Vector2(0.5f, -0.866f) * R, faint, 1, true); DrawArc(c, R, 0, Mathf.Tau, 64, C.Calm, 2, true);
        Arrow(cx, cy, -Mathf.Pi / 2, C.Calm, 0.7f); Text("6 km", cx + R * 0.72f, cy + R + 4, 13, C.Calm, -1);
        void Blip(Vec p, Color colour, float size)
        {
            double dx = (p.X - me.Jet.Pos.X) * k, dz = (p.Z - me.Jet.Pos.Z) * k; var at = new Vector2((float)(-dx * fz + dz * fx), (float)-(dx * fx + dz * fz)).LimitLength(R - 4);
            DrawRect(new(c + at - Vector2.One * size, Vector2.One * size * 2), colour);
        }
        if (world.Boss is { Gone: false } b) { Vec way = b.Path * 550; for (int i = -4; i <= 4; i++) Blip(b.Pos + way * (i / 4.0), faint with { A = 0.5f }, 2.5f); }
        if (world.Convoy is { } road) { for (double s = 0; s < road.Road.Length; s += 250) Blip(road.Road.Place(s).Pos, faint with { A = 0.4f }, 1); foreach (var t in road.Trucks) Blip(t.Jet.Pos, C.Friend, 2); }
        foreach (var o in world.Combat.FoesOf(me.Fighter)) Blip(o.Jet.Pos, o == me.Fighter.Target ? C.Danger : o.Unknown ? C.Warn : o.Ground ? C.Goal : C.Enemy, o.Ground ? 2 : 3);
        foreach (var m in world.Combat.Missiles) Blip(m.Pos, m.Owner.Team == 0 ? Colors.White : C.Danger, 1.5f);
        foreach (var s in world.Seats) { if (s != me && s.Down <= 0) Blip(s.Jet.Pos, C.Friend, 3); if (s.Wingman is { Alive: true } o) Blip(o.Jet.Pos, C.Friend, 3); }
        if (me.Wingman is not { } wing) return;
        float tx = cx + R + 14; Text(wing.Alive ? $"ROOK {wing.Hp:0}%" : "ROOK DOWN", tx, cy + 16, 15, wing.Alive ? C.Friend : C.Danger, -1);
        if (!wing.Alive) return;
        Text(wing.Order switch { Order.Focus => "ATTACK MY TARGET", Order.Cover => "COVER ME", _ => "SPREAD OUT" }, tx, cy + 35, 14, C.Friend, -1); Text(wing.MissilesFree ? "MISSILES ON" : "GUNS ONLY", tx, cy + 53, 14, C.Friend, -1);
    }
    /// <summary>The missile in use is lit. Numbers are the keys.</summary>
    private void Weapons(float left, float top)
    {
        const float wide = 232; var f = me.Fighter; var faint = C.Calm with { A = 0.18f };
        DrawRect(new(left, top, wide, 3 * 26 + 74), Palette.Plate);
        for (int n = 0; n < f.Loadout.Length; n++)
        {
            int weapon = f.Loadout[n]; var arm = weapon > 0 ? Arm.All[weapon - 1] : null; float y = top + 18 + n * 26; int count = arm != null ? f.Stock[weapon - 1].Left : f.Missiles; double wait = arm != null ? f.Stock[weapon - 1].Wait / arm.Reload : 0;
            var c = count == 0 ? C.Danger : wait > 0 ? C.Warn : C.Calm;
            if (f.Weapon == weapon) { DrawRect(new(left, y - 12, wide, 24), faint); DrawRect(new(left, y - 12, 3, 24), C.Calm); }
            Text($"{n + 1}", left + 16, y, 14, C.Calm); Text(arm?.Label ?? "STANDARD", left + 32, y, 17, c, -1); Text($"{count}", left + wide - 12, y, 19, c, 1);
            if (wait > 0) DrawRect(new(left + 32, y + 10, (wide - 44) * (float)(1 - wait), 2), C.Warn);
            if (arm == null) for (int i = 0; i < 2; i++) { float bx = left + 128 + i * 26; DrawRect(new(bx, y - 3, 22, 6), faint); DrawRect(new(bx, y - 3, 22 * (float)(1 - f.Rails[i] / Sim.Weapons.ReloadSeconds), 6), f.Rails[i] > 0 ? C.Warn : C.Calm); }
        }
        float low = top + 18 + 3 * 26 + 4; double hp = Math.Max(0, f.Hp / 100); var health = hp < 0.45 ? C.Danger : hp < 0.75 ? C.Warn : C.Calm;
        Text($"GUN {f.Ammo}", left + 12, low, 16, f.Ammo > 0 ? C.Calm : C.Danger, -1); Text($"FLARES {f.Flares}", left + wide - 12, low, 16, f.Flares > 0 ? C.Calm : C.Danger, 1);
        Text("AIRFRAME", left + 12, low + 26, 14, health, -1); Text($"{hp * 100:0}%", left + wide - 12, low + 26, 16, health, 1);
        for (int i = 0; i < 10; i++) DrawRect(new(left + 84 + i * 10, low + 21, 8, 10), i < Math.Ceiling(hp * 10) ? health : faint);
    }

    private void Goals()
    {
        if (world.Chain > 1 && world.ChainTime > 0) { float left = 90 * (float)(world.ChainTime / Rules.ChainSeconds); Text($"CHAIN x{world.Chain}", w - 28, 50, 18, C.Goal, 1); DrawRect(new(w - 28 - left, 63, left, 3), C.Goal); }
        if (world.Result != null) return;
        Text($"{(int)world.Clock / 60}:{(int)world.Clock % 60:00}   SCORE {world.Score}   KILLS {me.Kills}", w - 28, 26, 18, C.Calm, 1);
        if (world.Stage is not { } stage) return;
        if (world.Convoy is { } convoy) { Trucks(convoy, stage); return; }
        if (world.Needed() is not { Count: > 0 } needed) return;
        bool plain = stage.Goal is Sim.Destroy && stage.Seconds == 0; float y = 50;
        Text(plain ? $"{stage.Title}: {needed.Count} left" : stage.Title, 28, 26, 21, C.Goal, -1);
        if (stage.Goal is AnyOf any) { Text(string.Join("   or   ", any.Ways.Select(way => string.Join(", ", needed.Where(f => way.Wants(f.Kind)).GroupBy(f => f.Kind).Select(g => $"{g.Key.Label()}S LEFT {g.Count()}")))), 28, y, 16, C.Calm, -1); y += 21; }
        if (stage.Seconds > 0) { Text($"HULL FALLS IN {Math.Max(0, Math.Ceiling(stage.Seconds - world.StageTime)):0} s: GET CLEAR", 28, y, 16, C.Danger, -1); y += 21; }
        if (world.Boss is not { } b) return;
        if (b.Burning) { if (me.Inside && b.Fire != null) Text("FIRE BEHIND YOU: FULL POWER", 28, y, 16, C.Danger, -1); }
        else if (stage.Hull == HullState.Open) { double t = Math.Ceiling(b.OpenFor); Text(t > 0 ? $"STERN DOORS OPEN: {t:0} s" : $"STERN DOORS SHUT: OPEN IN {Math.Ceiling(b.OpensIn):0} s", 28, y, 16, t > 12 ? C.Calm : t > 0 ? C.Danger : C.Warn, -1); }
    }
    /// <summary>The convoy: how many are left, what they are doing, and the three things you can tell them.</summary>
    private void Trucks(Convoy c, Stage stage)
    {
        var left = world.Needed(); float y = 26;
        Text(stage.Title, 28, y, 21, C.Goal, -1); y += 25;
        if (left.Count > 0) { Text(string.Join("   ", left.GroupBy(f => f.Kind).Select(g => $"{g.Key.Label()}S LEFT {g.Count()}")), 28, y, 16, C.Calm, -1); y += 22; }
        int alive = c.Trucks.Count; var state = alive + c.Home <= c.Size / 2 ? C.Danger : c.Lost > 0 ? C.Warn : C.Friend;
        for (int i = 0; i < c.Size; i++) DrawRect(new(28 + i * 16, y - 6, 12, 12), i < c.Home ? C.Goal : i < c.Home + alive ? state : C.Calm with { A = 0.16f });
        Text($"TRUCKS {alive + c.Home} OF {c.Size}{(c.Home > 0 ? $", {c.Home} HOME" : "")}", 34 + c.Size * 16, y, 16, state, -1); y += 24;
        Text($"{Math.Max(0, c.Road.Length - c.Front) / 1000:0.0} km TO GO    TREES {(c.ToWoods < 60 ? "HERE" : $"{Math.Round(c.ToWoods / 50) * 50:0} m AWAY")}", 28, y, 16, C.Calm, -1); y += 26;
        string[] keys = Pad ? ["Y+RIGHT", "Y+DOWN", "Y+LEFT"] : ["4", "5", "6"]; float x = 28;
        for (int i = 0; i < 3; i++)
        {
            string name = $"{keys[i]}  {(ConvoyOrder)i switch { ConvoyOrder.Run => "RUN", ConvoyOrder.Stop => "STOP", _ => "HIDE" }}"; float wide = Pad ? 128 : 84; bool on = (int)c.Order == i;
            DrawRect(new(x, y - 13, wide, 26), on ? C.Friend with { A = 0.32f } : Palette.Plate); if (on) DrawRect(new(x, y - 13, 3, 26), C.Friend); Text(name, x + wide / 2, y, 16, on ? Colors.White : C.Calm); x += wide + 8;
        }
        y += 30; int hidden = c.Trucks.Count(t => t.Ride!.Hidden);
        if (c.Order == ConvoyOrder.Hide) Text($"{hidden} OF {alive} HIDDEN", 28, y, 16, hidden == alive ? C.Friend : C.Warn, -1);
        // Until the first bomb lands: the moment to stop.
        if (world.Combat.Bombs.Count > 0) { var b = world.Combat.Bombs.MinBy(b => b.Pos.Y)!; double over = b.Pos.Y - Land.Surface(b.Pos.X, b.Pos.Z), fall = -b.Vel.Y; Text($"BOMBS FALLING: {(Math.Sqrt(fall * fall + 2 * Rules.Fall * Math.Max(0, over)) - fall) / Rules.Fall:0} s", w / 2, h * 0.20f, 24, C.Danger); if (c.Order == ConvoyOrder.Run) Text($"{keys[1]}: STOP THE TRUCKS", w / 2, h * 0.20f + 26, 17, C.Danger); }
    }
    private void Warnings()
    {
        var f = me.Fighter; float cx = w / 2;
        if (f.Weapon > 0)
        {
            var arm = Arm.All[f.Weapon - 1]; int ready = f.Locks.Count(l => l.Lock >= 1); var stock = f.Stock[f.Weapon - 1]; var t = f.Target; double far = t != null ? (t.Jet.Pos - f.Jet.Pos).Length : 0;
            string why = stock.Left == 0 ? "EMPTY" : stock.Wait > 0 ? "RELOADING" : ready > 0 ? (arm.Targets > 1 ? $"{ready} LOCKED" : "LOCKED") : t == null || !world.Combat.Suits(f, t) ? $"NO {(arm.HitsGround ? "GROUND" : "AIR")} TARGET" : far > arm.Range ? $"IN RANGE AT {arm.Range / 1000:0.#} km" : "NO LOCK";
            Text(why, cx, h * 0.46f, 16, ready > 0 && stock.Wait <= 0 ? C.Danger : C.Calm);
        }
        if (f.Cover > 0.5) Text("IN CLOUD: HARD TO LOCK", cx, h * 0.265f, 16, C.Friend);
        if (world.Combat.Threat(f) is { } m)
        {
            Vec d = m.Pos - f.Jet.Pos, nose = f.Jet.Rot.Nose, right = f.Jet.Rot.Side; double fl = nose.Flat is > 0 and var l ? l : 1, side = d.X * right.X + d.Z * right.Z, front = (d.X * nose.X + d.Z * nose.Z) / fl, dist = d.Length;
            float a = (float)Math.Atan2(-front, side), r = Math.Min(w, h) * 0.2f;
            if (!settings.Flashes || world.Time * 4 % 1 < 0.7) Text("MISSILE", cx, h * 0.22f, 36, C.Danger);
            Text(dist < Sim.Weapons.DodgeRange ? "BREAK NOW: HIGH-G" : $"{dist / 1000:0.0} km", cx, h * 0.22f + 27, 16, C.Danger); Arrow(cx + Mathf.Cos(a) * r, h / 2 + Mathf.Sin(a) * r, a, C.Danger);
        }
        else if (world.Combat.FoesOf(f).Any(o => o.Target == f && o.Lock > 0.25)) Text("WARNING", cx, h * 0.22f, 21, C.Enemy); // someone is building a lock
    }

    private (Vector2 At, bool Ahead) Screen(Vec p)
    {
        var at = Space.At(p); bool behind = camera.IsPositionBehind(at);
        return (camera.UnprojectPosition(at) * (Size / GetViewport().GetVisibleRect().Size) / scale, !behind);
    }
    private Vector2? Ahead(Vec way) => camera.GlobalBasis.Z.Dot(way.V3()) < -0.1f ? Screen(jetAt + way * 2000).At : null;
    /// <summary>A line with a dark edge, so it reads against cloud and snow as well as forest.</summary>
    private void Ink(Vector2[] line, Color c, float wide = 2) { DrawPolyline(line, Palette.Shade with { A = 0.6f * c.A }, wide + 2.5f, true); DrawPolyline(line, c, wide, true); }
    private void Ring(Vector2 at, float r, Color c) { DrawArc(at, r, 0, Mathf.Tau, 32, Palette.Shade with { A = 0.6f }, 4.5f, true); DrawArc(at, r, 0, Mathf.Tau, 32, c, 2, true); }
    private void Diamond(Vector2 s, float r, Color c) => Ink([new(s.X, s.Y - r), new(s.X + r, s.Y), new(s.X, s.Y + r), new(s.X - r, s.Y), new(s.X, s.Y - r)], c);
    private void Brackets(Vector2 s, float r, Color c) { foreach (int x in new[] { -1, 1 }) foreach (int y in new[] { -1, 1 }) Ink([new(s.X + x * r, s.Y + y * r * 0.45f), new(s.X + x * r, s.Y + y * r), new(s.X + x * r * 0.45f, s.Y + y * r)], c); }
    private void Arrow(float x, float y, float angle, Color c, float size = 1)
    {
        var way = Vector2.FromAngle(angle) * size; Vector2 at = new(x, y), side = way.Orthogonal(); Vector2[] tip = [at + way * 12, at - way * 7 + side * 8, at - way * 7 - side * 8];
        DrawPolyline([.. tip, tip[0]], Palette.Shade, 3, true); DrawColoredPolygon(tip, c);
    }
    /// <summary>`side`: 0 centred on x, -1 starts at x, 1 ends at x. y is the middle.</summary>
    private void Text(string s, float x, float y, int size, Color c, int side = 0)
    {
        float wide = font.GetStringSize(s, HorizontalAlignment.Left, -1, size).X; var at = new Vector2(side == 0 ? x - wide / 2 : side < 0 ? x : x - wide, y + size * 0.35f);
        DrawStringOutline(font, at, s, HorizontalAlignment.Left, -1, size, 4, Palette.Shade with { A = Palette.Shade.A * c.A }); DrawString(font, at, s, HorizontalAlignment.Left, -1, size, c);
    }
}
