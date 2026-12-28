using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Draws everything in the battle: jets, missiles, the leviathan, smoke and fire. It reads the world and listens to its events, and never changes it.</summary>
public sealed partial class Fight : Node3D
{
    private sealed class Shown { public required JetView View; public Vec At; public Quaternion Rot = Quaternion.Identity; public double Flash; public bool Fresh = true; }
    /// <summary>A shot-down jet, tumbling to the ground. Only for show: the rules have already forgotten it.</summary>
    private sealed class Wreck { public required JetView View; public Vec At, Vel; public Quaternion Rot; public Vector3 Axis; public double Left; }

    /// <summary>Where each fighter is drawn this frame, on the map, by id.</summary>
    public readonly Dictionary<int, Vec> At = [];
    /// <summary>Reduced flashes: explosions and hits light up much less.</summary>
    public bool Calm;
    public readonly Puffs Puffs;
    private readonly Ribbons vapour = new(1, 3), tracers = new(9, 3);
    private readonly Dictionary<int, Shown> jets = []; private readonly Dictionary<int, PartView> parts = []; private readonly Dictionary<int, RideView> rides = []; private readonly List<Wreck> wrecks = [];
    private readonly Marks marks = new(); private readonly List<(Vec At, Vec Vel, double Left)> shards = [];
    private readonly MultiMeshInstance3D missiles; private readonly List<(OmniLight3D Light, double Left, double Life, float Power)> bursts = [];
    private HullView? hull; private World? world;
    /// <summary>The leviathan and where it is drawn, for the shadow it throws through the air.</summary>
    public Vec HullAt => hull?.At ?? Vec.Zero;
    private double smokeWait, blastWait;
    private readonly Random dice = new(5);
    private double R => dice.NextDouble() - 0.5;
    private Vec Any(double size) => new(R * size, R * size, R * size);

    public Fight()
    {
        AddChild(Puffs = new()); AddChild(vapour); AddChild(tracers); AddChild(marks);
        var from = Models.FirstMesh("ground", "missile"); var turned = new SurfaceTool(); turned.AppendFrom(from.Mesh, 0, new Transform3D(new Basis(Vector3.Up, Mathf.Pi), Vector3.Zero));
        var shape = turned.Commit(); shape.SurfaceSetMaterial(0, from.Mesh.SurfaceGetMaterial(0));
        missiles = new() { Multimesh = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, Mesh = shape, InstanceCount = 48, VisibleInstanceCount = 0 }, CustomAabb = new Aabb(new(-1e6f, -1e6f, -1e6f), new(2e6f, 2e6f, 2e6f)) };
        AddChild(missiles);
        for (int i = 0; i < 6; i++) { var l = new OmniLight3D { LightColor = new("ffb070"), LightEnergy = 0, OmniRange = 160, Visible = false }; AddChild(l); bursts.Add((l, 0, 1, 0)); }
    }

    /// <summary>Starts again with another battle.</summary>
    public void Show(World next)
    {
        world = next; Puffs.Clear(); marks.Clear(); shards.Clear();
        foreach (var j in jets.Values) j.View.QueueFree();
        foreach (var p in parts.Values) p.QueueFree();
        foreach (var r in rides.Values) r.QueueFree();
        rides.Clear();
        foreach (var w in wrecks) w.View.QueueFree();
        jets.Clear(); parts.Clear(); wrecks.Clear(); At.Clear();
        hull?.QueueFree(); hull = null;
        if (next.Boss != null) AddChild(hull = new(next.Boss));
    }
    /// <summary>The light on smoke, vapour and jets for this sky.</summary>
    public void Show(Look look) { Puffs.Show(look); vapour.Tint = Look.Linear(look.Light, look.Power * 0.22f) + Look.Linear(look.CloudSky, 0.5f * look.Sky); lamps = look.Lamps; }
    private float lamps;
    /// <summary>Explosions bright enough to light the clouds.</summary>
    public void Glow(List<CloudPass.Lamp> to) { foreach (var (l, left, life, power) in bursts) if (left > 0 && power > 20 && to.Count < 7) to.Add(new(Space.Map(l.Position), l.OmniRange * 5, new Vector3(1, 0.5f, 0.2f) * (power * 0.035f * (float)(left / life)))); }
    public JetView? Jet(Fighter f) => jets.GetValueOrDefault(f.Id)?.View;

    private void Light(Vec at, float power, float range, double life)
    {
        int i = 0; for (int k = 1; k < bursts.Count; k++) if (bursts[k].Left < bursts[i].Left) i = k;
        var l = bursts[i].Light; l.Position = Space.At(at); l.OmniRange = range; l.Visible = true;
        bursts[i] = (l, life, life, Calm ? power * 0.25f : power);
    }
    public void Explode(Vec at, double size, Vec v = default)
    {
        float bright = Calm ? 0.35f : 1;
        if (size >= 1)
        {
            Puffs.Add(at, v, 0.14, 10 * size, 17 * size, Puffs.Hot, Puffs.Hot, bright); // flash
            Light(at, (float)(30 * size), (float)(90 * size), 0.35);
            for (int i = 0; i < 14 * size; i++) Puffs.Add(at, v + Any(300), 0.4 + dice.NextDouble() * 0.8, 0.5, 0.15, Puffs.Hot, Puffs.Fire); // sparks
            // Burning pieces that fly out and draw smoke after them.
            for (int i = 0; i < Math.Min(9, 3 + size * 2) && shards.Count < 60; i++) shards.Add((at, v * 0.7 + Any(170 + 25 * size) + new Vec(0, 35, 0), 0.9 + dice.NextDouble() * 1.3));
            marks.Scorch(at, 4.6 * size);
            for (int i = 0; i < 7 * size; i++) Puffs.Add(at + Any(4 * size), v * 0.5 + Any(42) + new Vec(0, 6, 0), 2.2 + dice.NextDouble() * 2.4, 3 * size, 11 * size, Puffs.Dark, Puffs.Smoke, 0.9f); // smoke that hangs
        }
        // A bright core that is gone in a moment, then a little grey smoke. `v`: it carries on the way the target was going.
        for (int i = 0; i < 22 * size; i++)
        {
            bool smoke = i % 4 == 0;
            Puffs.Add(at, v + Any((smoke ? 45 : 85) * size), smoke ? 0.8 + dice.NextDouble() * 0.7 : 0.25 + dice.NextDouble() * 0.5, 2 * size, (smoke ? 4 : 3 + dice.NextDouble() * 6) * size, i % 3 > 0 ? Puffs.Fire : Puffs.Hot, smoke ? Puffs.Smoke : Puffs.Fire, smoke ? 0.8f : bright);
        }
    }
    /// <summary>One of each effect, drawn behind the loading cover, so that the first real one doesn't make the picture stutter.</summary>
    public void Rehearse(Vec at) { Explode(at with { Y = Land.Surface(at.X, at.Z) + 2 }, 2); marks.Burn(at, 1, 1); }
    public void Clean() { Puffs.Clear(); marks.Clear(); shards.Clear(); for (int i = 0; i < bursts.Count; i++) { bursts[i].Light.Visible = false; bursts[i] = (bursts[i].Light, 0, 1, 0); } }
    private static Vec Going(Fighter f) => f.Jet.Path * f.Jet.Speed;

    public void On(GameEvent e)
    {
        switch (e)
        {
            case Struck s: Explode(s.Pos, 1); break;
            case BossDown when hull != null && world?.Boss is { } b:
                // Its back breaks: fire bursts from the whole width of the gap.
                for (int i = 0; i < 26; i++) Explode(hull.Place(new(R * 240, R * 170, b.Design.BreakAt + R * 40)), 3 + dice.NextDouble() * 4, new(R * 80, 30 + dice.NextDouble() * 40, R * 80));
                Light(hull.Place(new(0, 0, b.Design.BreakAt)), 120, 900, 1.6);
                break;
            case BossGone g when hull != null:
                for (int i = 0; i < 14; i++) Explode(hull.Place(new(R * 260, 0, R * 900)) with { Y = g.Pos.Y + dice.NextDouble() * 80 }, 7, new(0, 30, 0));
                break;
            case BombBurst b:
                Explode(b.Pos + new Vec(0, 4, 0), 4, new(0, 25, 0)); marks.Burn(b.Pos, 14, 0.9);
                for (int i = 0; i < 14; i++) Puffs.Add(b.Pos, new Vec(R * 90, 30 + dice.NextDouble() * 80, R * 90), 2.5 + dice.NextDouble() * 2, 5, 24, Puffs.Dust, Puffs.Dust, 0.9f); // earth thrown up
                break;
            case Hit h when h.On.Ground: if (parts.TryGetValue(h.On.Id, out var hitPart)) hitPart.FlashFor = Calm ? 0 : 0.12; Explode(h.Pos, h.Missile ? 1 : 0.25, Going(h.On)); break;
            case Hit h:
                if (jets.TryGetValue(h.On.Id, out var hitJet)) hitJet.Flash = h.Missile ? 0.15 : 0.05;
                if (h.Missile) Explode(h.Pos, 1, Going(h.On)); else for (int i = 0; i < 7; i++) Puffs.Add(h.Pos, Going(h.On) + Any(130), 0.35, 0.9, 0.3, Puffs.Hot, Puffs.Fire);
                break;
            case Destroyed d when d.On.Ground:
                Vec at = d.On.Jet.Pos, carried = Going(d.On); Explode(at, 2.8, carried + new Vec(0, 25, 0));
                // A rising fireball and debris thrown outwards.
                for (int i = 0; i < 26; i++)
                {
                    double a = dice.NextDouble() * 6.283, o = 30 + dice.NextDouble() * 60; Vec way = new(Math.Cos(a) * o, 0, Math.Sin(a) * o);
                    Puffs.Add(at + new Vec(0, 6, 0), carried + way * 0.4 + new Vec(0, 40 + dice.NextDouble() * 70, 0), 1.6 + dice.NextDouble() * 1.8, 5, 18, Puffs.Fire, Puffs.Dark);
                    Puffs.Add(at, carried + way * 2 + new Vec(0, 20 + dice.NextDouble() * 60, 0), 0.9, 1.6, 0.6, Puffs.Hot, Puffs.Fire);
                }
                if (parts.TryGetValue(d.On.Id, out var gone)) gone.Char();
                if (rides.TryGetValue(d.On.Id, out var burnt)) burnt.Char();
                break;
            case Destroyed d:
                Explode(d.Pos, 1.6, Going(d.On));
                if (jets.Remove(d.On.Id, out var jet))
                {
                    jet.View.Flash(0);
                    if (d.On.Kind == Kind.Player) jet.View.QueueFree();
                    else wrecks.Add(new() { View = jet.View, At = jet.At, Rot = jet.Rot, Vel = Going(d.On) * 0.8, Axis = new Vector3((float)R, (float)R, 2).Normalized(), Left = 1.6 + dice.NextDouble() * 1.8 });
                }
                break;
            case Crashed c:
                Explode(c.Pos, 3, new(0, 20, 0)); marks.Burn(c.Pos, 60, 1.6);
                if (jets.Remove(c.Who.Fighter.Id, out var own)) own.View.QueueFree();
                break;
            case FlaresOut f:
                for (int i = 0; i < 16; i++) Puffs.Add(f.Pos, f.By.Jet.Path * (f.By.Jet.Speed * 1.08) + Any(90) - new Vec(0, 45, 0), 1.8 + dice.NextDouble(), 1.8, 1.0, Puffs.Hot, Puffs.Fire); // thrown a little forward so the pilot sees them go
                break;
            case Launched l: for (int i = 0; i < 5; i++) Puffs.Add(l.Pos, Going(l.By) * 0.9 + Any(12), 0.9, 1, 4, Puffs.White, Puffs.White, 0.7f); break;
            case Spawned s: if (jets.TryGetValue(s.Who.Fighter.Id, out var back)) back.Fresh = true; break;
        }
    }

    private void HullFire(Boss b)
    {
        var t = b.Design.Tunnel; Vec v = b.Path * b.Design.Speed;
        // Few and large: many layers over the whole screen would be slow to draw.
        if (b.Fire is { } fire) for (int i = 0; i < 3; i++)
        {
            double z = fire + dice.NextDouble() * (i > 0 ? 200 : 30); bool past = z < t.Bow || z > t.Stern; double grow = past ? 1.5 : 1;
            if (z > t.Stern + 60) continue;
            Puffs.Add(b.Place(new(R * 2 * t.X * 0.85 * grow, R * 2 * t.Y * 0.8 * grow, z)), v + b.Path * 200 + new Vec(0, past ? 25 : 0, 0), 0.4 + dice.NextDouble() * 0.4, 22, 44, i > 0 ? Puffs.Fire : Puffs.Hot, i > 0 ? Puffs.Dark : Puffs.Fire);
        }
        if (b.Broken) foreach (int s in new[] { -1, 1 }) if (dice.NextDouble() < (b.Gone ? 0.12 : 0.6))
        {
            // Off the torn edges, then all along the wreck's back.
            Vec at = b.Gone ? b.Place(new(R * 200, 98, b.Design.BreakAt + s * dice.NextDouble() * 380)) : b.Place(new(R * 240, R * 160, b.Design.BreakAt + s * 6));
            Puffs.Add(at, b.Gone ? new(8, 30, 5) : v * 0.3 + new Vec(0, 20, 0), b.Gone ? 13 : 7, 16, b.Gone ? 100 : 66, Puffs.Fire, Puffs.Dark, 1, b.Gone ? 0.3f : 1.5f);
        }
        if ((b.Burning || b.Falling) && !b.Gone && (blastWait -= 0.016) < 0)
        {
            blastWait = 0.18; // coming apart
            Vec at = b.Place(new(R * 2 * b.Design.Spread.X, 100, R * 2 * b.Design.Spread.Z));
            Explode(at, 2 + dice.NextDouble() * 2.5, v * 0.8 - new Vec(0, 20, 0)); Puffs.Add(at, v * 0.4 + new Vec(0, 10, 0), 8, 14, 64, Puffs.Fire, Puffs.Dark);
        }
    }

    /// <summary>`alpha`: how far we are from the last step of the rules to the next. `hide`: the jet whose pilot's eyes we look through.</summary>
    public void Update(double alpha, double dt, Vec eye, Vec moving, float streaks, Fighter? hide)
    {
        if (world == null) return;
        bool smoke = false; smokeWait -= dt;
        if (smokeWait <= 0 && dt > 0) { smoke = true; smokeWait = Math.Max(0, smokeWait + 0.016); }
        At.Clear(); var at0 = Space.At(eye); vapour.Begin(at0); tracers.Begin(at0);
        hull?.Update(alpha, world.Time);
        if (smoke && world.Boss != null) HullFire(world.Boss);
        foreach (int id in jets.Keys.Concat(parts.Keys).Concat(rides.Keys).Where(id => !world.Combat.Fighters.Exists(f => f.Id == id)).ToList())
        {
            if (jets.Remove(id, out var j)) j.View.QueueFree(); if (parts.Remove(id, out var p)) p.QueueFree(); if (rides.Remove(id, out var r)) r.QueueFree();
        }
        foreach (var f in world.Combat.Fighters)
        {
            Vec at = f.PrevPos.Lerp(f.Jet.Pos, alpha);
            if (f.Ground)
            {
                if (f.Ride != null)
                {
                    if (!rides.TryGetValue(f.Id, out var ride)) { rides[f.Id] = ride = new(f.Kind, f.Id); AddChild(ride); }
                    ride.Place(f, at, world.Time, (float)dt, eye);
                    if (f.Alive) { At[f.Id] = at; if (smoke && Math.Abs(f.Ride.Speed) > 8 && dice.NextDouble() < 0.12) Puffs.Add(at - f.Jet.Path * 5, Going(f) * 0.3 + new Vec(0, 2, 0), 2.5, 1.5, 6, Puffs.Dust, Puffs.Dust, 0.35f); }
                    else if (smoke && dice.NextDouble() < 0.25) Puffs.Add(at + new Vec(0, 2, 0), new(9 + dice.NextDouble() * 5, 13 + dice.NextDouble() * 6, 5), 8, 3, 26, dice.NextDouble() < 0.3 ? Puffs.Fire : Puffs.Dark, Puffs.Smoke, 0.7f, 0.12f);
                    continue;
                }
                if (f.Mount == null) continue;
                if (!parts.TryGetValue(f.Id, out var part)) { parts[f.Id] = part = new(f.Kind, f.Mount.Value.X < 0); AddChild(part); }
                part.Position = Space.At(at); part.Quaternion = f.Jet.Rot.Godot();
                part.Update(world.Time, dt, f.Target is { } t ? (f.Jet.Rot.Inverse.Rotate(t.Jet.Pos - at)).V3() : null);
                if (f.Alive) At[f.Id] = at; else if (smoke && dice.NextDouble() < 0.3) Puffs.Add(at + new Vec(0, 4, 0), Going(f) * 0.5 + new Vec(6, 28, 4), 7, 6, 36, Puffs.Dark, Puffs.Smoke, 0.75f, 0.4f);
                continue;
            }
            if (!f.Alive) { if (jets.Remove(f.Id, out var lost)) lost.View.QueueFree(); continue; }
            if (!jets.TryGetValue(f.Id, out var jet))
            {
                jet = new() { View = new(f.Kind == Kind.Player ? Shape.Players[Array.IndexOf(PlayerJet.All, world.Seats.Find(s => s.Fighter == f)!.Own)] : Shape.Of(f)) };
                jets[f.Id] = jet; AddChild(jet.View);
            }
            var rot = f.PrevRot.Godot().Slerp(f.Jet.Rot.Godot(), (float)alpha);
            bool fresh = jet.Fresh || (at - jet.At).Length > 150; jet.At = at; jet.Rot = rot; jet.Fresh = false;
            jet.View.Place(at, rot); jet.View.Animate(f.Jet, world.Time, (float)dt); jet.View.Lights(lamps, world.Time + f.Id * 0.37); jet.View.Visible = f != hide;
            if (dt > 0) jet.View.Vapour(vapour, at, rot, f.Jet.GLoad, fresh, (float)dt);
            if (jet.Flash > 0 && (jet.Flash -= dt) <= 0) jet.View.Flash(0); else if (jet.Flash > 0) jet.View.Flash(Calm ? 0.2f : 0.8f);
            At[f.Id] = at;
            if (!smoke) continue;
            if (f.Hp <= f.MaxHp * 0.5) Puffs.Add(at, Vec.Zero, 2, 1, 4.5, Puffs.Dark, Puffs.Dark, 0.8f);
            // Low over the sea a jet drags up spray behind it.
            if (at.Y < 45 && f.Jet.Speed > 110 && Land.Height(at.X, at.Z) < -1) for (int side = -1; side <= 1; side += 2) Puffs.Add((at + Going(f).Normal * 6 + Going(f).Normal.Cross(Vec.Up) * (side * 5 + R * 4)) with { Y = 1 }, Going(f) * 0.7 + new Vec(R * 5, 9 + dice.NextDouble() * 7, R * 5), 1.1, 0.8, 7, Puffs.White, Puffs.White, 0.22f * (float)M.Smooth(45, 12, at.Y), 1.4f);
            // Air condenses over the wings in the hardest turns.
            if (f != hide && f.Jet.GLoad > 7.5 && f.Jet.Speed > 150) Puffs.Add(at + (rot * new Vector3((float)R * 7, 0.6f, (float)R * 4)).ToVec(), Going(f) * 0.96, 0.22, 1.4, 2.6, Puffs.Vapour, Puffs.Vapour, 0.4f, 0);
        }

        int n = 0;
        foreach (var m in world.Combat.Missiles)
        {
            if (n >= 48) break;
            Vec at = m.Prev.Lerp(m.Pos, alpha); var way = m.Dir.V3(); var up = Math.Abs(way.Y) > 0.98f ? Vector3.Right : Vector3.Up;
            missiles.Multimesh.SetInstanceTransform(n++, new Transform3D(Basis.LookingAt(way, up, true), Space.At(at)));
            tracers.Add(Space.At(at - m.Dir * 2), Space.At(at - m.Dir * 9), 0.7f, 0.1f, new(1, 0.75f, 0.4f, 1), new(1, 0.4f, 0.1f, 0));
            if (smoke) foreach (int back in new[] { 4, 7, 10 }) Puffs.Add(at - m.Dir * back, Any(1.5), 3.2, 0.7, 3.4, back == 4 ? Puffs.Fire : Puffs.White, Puffs.White, 0.75f);
        }
        foreach (var b in world.Combat.Bombs)
        {
            if (n >= 48) break;
            Vec at = b.Prev.Lerp(b.Pos, alpha); var way = b.Vel.Normal.V3(); // drawn large, so that a falling row can be seen from afar
            missiles.Multimesh.SetInstanceTransform(n++, new Transform3D(Basis.LookingAt(way, Math.Abs(way.Y) > 0.98f ? Vector3.Right : Vector3.Up, true).Scaled(Vector3.One * 2.2f), Space.At(at)));
        }
        missiles.Multimesh.VisibleInstanceCount = n;
        foreach (var b in world.Combat.Bullets.TakeLast(240))
        {
            Vec at = b.Prev.Lerp(b.Pos, alpha), way = b.Vel.Normal; float wide = Math.Max(0.16f, (float)(at - eye).Length * 0.0022f); // thicker with distance, so rounds stay visible all the way
            tracers.Add(Space.At(at + way * 9), Space.At(at - way * 9), wide, wide * 0.4f, new(1, 0.82f, 0.4f, 1), new(1, 0.6f, 0.2f, 0.2f));
        }
        Streaks(eye, moving, streaks);
        vapour.End(); tracers.End();

        foreach (var w in wrecks.ToList())
        {
            w.Left -= dt; w.Vel += new Vec(0, -45 * dt, 0); w.At += w.Vel * dt; w.Rot = (w.Rot * new Quaternion(w.Axis, (float)dt * 5)).Normalized(); w.View.Place(w.At, w.Rot);
            if (smoke) Puffs.Add(w.At, new(0, 8, 0), 3, 2.2, 7, Puffs.Fire, Puffs.Dark);
            if (w.Left > 0 && w.At.Y > Land.Surface(w.At.X, w.At.Z)) continue;
            Explode(w.At, 1.9); if (w.Left > 0) marks.Burn(w.At, 70, 1.5); w.View.QueueFree(); wrecks.Remove(w);
        }
        for (int i = 0; i < bursts.Count; i++) if (bursts[i].Left > 0)
        {
            var (l, left, life, power) = bursts[i]; left -= dt; l.LightEnergy = power * (float)Math.Max(0, left / life); l.Visible = left > 0; bursts[i] = (l, left, life, power);
        }
        for (int i = shards.Count - 1; i >= 0; i--)
        {
            var (at, vel, left) = shards[i]; Vec to = at + vel * dt; vel = vel * Math.Exp(-dt * 0.5) + new Vec(0, -26 * dt, 0); left -= dt;
            if (smoke) Puffs.Add(at, vel * 0.15, 1.1 + left * 0.6, 0.5, 2.1, Puffs.Fire, Puffs.Dark, 0.7f);
            if (left <= 0 || to.Y < Land.Surface(to.X, to.Z)) shards.RemoveAt(i); else shards[i] = (to, vel, left);
        }
        marks.Update(dt, Puffs, eye);
        Puffs.Update(dt, eye);
    }

    private readonly Vec[] specks = [.. Enumerable.Range(0, 150).Select(_ => new Vec(GD.Randf() * 160, GD.Randf() * 160, GD.Randf() * 160))];
    /// <summary>Thin streaks of air rushing past, visible only at speed.</summary>
    private void Streaks(Vec eye, Vec v, float amount)
    {
        float strength = (float)M.Smooth(180, 520, v.Length) * amount * 0.3f;
        if (strength < 0.01f) return;
        static double Wrap(double x) => ((x % 160) + 160) % 160 - 80;
        foreach (var s in specks)
        {
            Vec at = eye + new Vec(Wrap(s.X - eye.X), Wrap(s.Y - eye.Y), Wrap(s.Z - eye.Z));
            vapour.Add(Space.At(at), Space.At(at - v * 0.018), 0.025f, 0.025f, new(1, 1, 1, strength), new(1, 1, 1, 0));
        }
    }
}
