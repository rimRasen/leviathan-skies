using System;
using System.Collections.Generic;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>A leviathan's hull, made in Blender (art/drover.py). It is two pieces, because its back breaks. Guns, bays and reactors are drawn as separate targets.</summary>
public sealed partial class HullView : Node3D
{
    private readonly Boss boss;
    private readonly List<(MeshInstance3D Mesh, int Up)> doors = []; private readonly (Node3D Node, double Z)[] halves;
    private readonly List<MeshInstance3D> flames = []; private readonly StandardMaterial3D lamps = Models.Glowing(new("ffb454"), 5); private readonly StandardMaterial3D? throat;
    private readonly List<OmniLight3D> tunnel = [], engines = [];
    private readonly OmniLight3D fire = new() { LightColor = new("ff7a30"), OmniRange = 260, LightEnergy = 0, OmniAttenuation = 0.8f };

    public HullView(Boss boss)
    {
        this.boss = boss; var d = boss.Design; var own = new Dictionary<string, StandardMaterial3D>(); double cut = d.BreakAt;
        halves = [(new Node3D(), cut - 1), (new Node3D(), cut + 1)]; Node3D front = halves[0].Node, rear = halves[1].Node;
        AddChild(front); AddChild(rear);
        front.AddChild(Models.Part("drover", "front", own)); rear.AddChild(Models.Part("drover", "rear", own));
        own.TryGetValue("lamp-engine", out throat);
        if (own.TryGetValue("lamp", out var windows)) windows.AlbedoColor *= 3; // bright enough to glow
        if (own.TryGetValue("hull", out var hull))
        {
            var skin = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/hull.gdshader") };
            skin.SetShaderParameter("plates", hull.AlbedoTexture); skin.SetShaderParameter("bumps", hull.NormalTexture); skin.SetShaderParameter("orm", hull.RoughnessTexture); skin.SetShaderParameter("noise", Pictures.Noise);
            skin.SetShaderParameter("paint", new Color("5b666b")); skin.SetShaderParameter("paint_top", new Color("737a78")); skin.SetShaderParameter("paint_belly", new Color("3f474c")); skin.SetShaderParameter("rust", new Color("6b452e"));
            foreach (var node in new[] { front, rear }) foreach (var mesh in Models.Meshes(node)) for (int i = 0; i < mesh.Mesh.GetSurfaceCount(); i++) if (mesh.GetSurfaceOverrideMaterial(i) == hull) mesh.SetSurfaceOverrideMaterial(i, skin);
        }

        var t = d.Tunnel; var steel = new StandardMaterial3D { AlbedoColor = new("59616a"), Roughness = 0.55f, Metallic = 0.4f };
        foreach (double z in new[] { t.Stern - t.Thick, t.Bow }) foreach (int up in new[] { 1, -1 })
        {
            var door = new MeshInstance3D { Mesh = new BoxMesh { Size = new((float)t.X * 2, (float)t.Y, (float)t.Thick) }, MaterialOverride = steel, Position = new(0, 0, (float)(z + t.Thick / 2)) };
            // Ribs, so that it reads as a door and not a wall.
            for (int i = -3; i <= 3; i++) door.AddChild(new MeshInstance3D { Mesh = new BoxMesh { Size = new(3, (float)t.Y - 3, (float)t.Thick + 2) }, MaterialOverride = steel, Position = new(i * 22, 0, 0) });
            doors.Add((door, up)); (z < cut ? front : rear).AddChild(door);
        }
        // Lamps: a frame round each end, and lines along the tunnel that show which way it runs. Green is open, red is shut.
        void Bar(double x, double y, double z, double w, double h, double l) => (z < cut ? front : rear).AddChild(new MeshInstance3D { Mesh = new BoxMesh { Size = new((float)w, (float)h, (float)l) }, MaterialOverride = lamps, Position = new((float)x, (float)y, (float)z), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
        foreach (double z in new[] { t.Stern + 1, t.Bow - 1 }) foreach (int s in new[] { 1, -1 }) { Bar(0, s * (t.Y + 4), z, 2 * t.X + 16, 4, 2); Bar(s * (t.X + 6), 0, z, 4, 2 * t.Y + 8, 2); }
        for (double z = t.Bow + 25; z < t.Stern - 20; z += 50) foreach (int s in new[] { 1, -1 }) { Bar(s * (t.X - 1), t.Y - 1.5, z, 2, 2, 26); Bar(s * (t.X - 1), -t.Y + 1.5, z, 2, 2, 26); }
        for (double z = t.Bow + 50; z < t.Stern; z += 100) { var l = new OmniLight3D { OmniRange = 170, OmniAttenuation = 1.1f, Position = new(0, (float)t.Y * 0.55f, (float)z), LightSpecular = 0.4f }; tunnel.Add(l); (z < cut ? front : rear).AddChild(l); }
        foreach (int s in new[] { 1, -1 })
        {
            var look = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/flame.gdshader"), RenderPriority = 3 };
            look.SetShaderParameter("hot", new Color("9cc4ff")); look.SetShaderParameter("cool", new Color("2f62d8")); look.SetShaderParameter("knots", 0.35f); look.SetShaderParameter("power", 1.7f);
            var flame = new MeshInstance3D { Mesh = Models.Tube(21, 5, 32, 24), Scale = new(1, 2, 190), MaterialOverride = look, Position = new(s * 125, 2.5f, 546), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
            flames.Add(flame); rear.AddChild(flame);
            var light = new OmniLight3D { OmniRange = 260, LightColor = new("6fa4ff"), LightEnergy = 9, Position = new(s * 125, 2, 590) }; engines.Add(light); rear.AddChild(light);
        }
        AddChild(fire);
    }

    /// <summary>Where the hull is drawn this frame, on the map.</summary>
    public Vec At { get; private set; }
    /// <summary>From hull space to the map, as drawn, before it breaks.</summary>
    public Vec Place(Vec p) => At + boss.Rot.Rotate(p);

    public void Update(double alpha, double time)
    {
        At = boss.Prev.Lerp(boss.Pos, alpha); Position = Space.At(At); Quaternion = boss.Rot.Godot();
        foreach (var (node, z) in halves)
        {
            if (!boss.Broken) { node.Transform = Transform3D.Identity; continue; }
            var h = boss.Half(z); var q = h.Turn.Godot(); node.Quaternion = q; node.Position = h.Middle.V3() + h.Drift.V3() - q * h.Middle.V3();
        }
        foreach (var f in flames) { f.Visible = !boss.Burning; f.Scale = f.Scale with { Z = 190 * (1 + 0.05f * Mathf.Sin((float)time * 43)) }; }
        foreach (var l in engines) l.LightEnergy = boss.Falling ? 0 : boss.Burning ? 2 : 9;
        if (throat != null) throat.AlbedoColor = Colors.White * (boss.Falling ? 0.03f : boss.Burning ? 0.4f : 1.6f);
        // Each half slides apart behind the roof and floor.
        float ty = (float)boss.Design.Tunnel.Y, open = (float)boss.Doors;
        foreach (var (door, up) in doors) { door.Visible = open < 1; door.Scale = new(1, Math.Max(0.001f, 1 - open), 1); door.Position = door.Position with { Y = up * ty * (1 + open) * 0.5f }; }
        var colour = boss.Falling ? new Color("ff3a10") : boss.Burning ? new("ff6a24") : boss.OpenFor > 12 ? new("7dffb0") : boss.OpenFor > 0 ? new("ffb454") : new Color("ff4a38");
        float flicker = boss.Burning ? 0.7f + 0.3f * Mathf.Sin((float)time * 23) * Mathf.Sin((float)time * 9.1f) : 1;
        lamps.Emission = colour; lamps.EmissionEnergyMultiplier = (boss.Falling ? 0.6f : 5) * flicker;
        foreach (var l in tunnel) { l.LightColor = colour.Lerp(new("ffdcb0"), boss.Burning ? 0 : 0.6f); l.LightEnergy = boss.Falling ? 1 : 5 * flicker; }
        fire.LightEnergy = boss.Fire != null ? 26 : 0; if (boss.Fire is { } z2) fire.Position = new(0, 0, (float)z2 + 60);
    }
}

/// <summary>A part of a leviathan that can be shot off: a turret, launch bay, vent or reactor.</summary>
public sealed partial class PartView : Node3D
{
    private readonly Kind kind; private readonly Node3D? turret; private readonly MeshInstance3D? core; private readonly OmniLight3D? light;
    private readonly Dictionary<string, StandardMaterial3D> own = []; private readonly Node3D body = new();
    public bool Dead { get; private set; } public double FlashFor;

    public PartView(Kind kind, bool left)
    {
        this.kind = kind; AddChild(body);
        if (kind == Kind.Turret)
        {
            var stand = Models.Part("ground", "turret", own); stand.Position = stand.Position with { X = 0 }; body.AddChild(stand);
            turret = Models.Part("ground", "turret-turret", own); turret.Position = turret.Position with { X = 0 }; body.AddChild(turret);
        }
        else body.AddChild(Models.Part("drover", kind.ToString().ToLowerInvariant(), own));
        if (left && kind == Kind.Bay) body.RotationDegrees = new(0, 180, 0);
        if (kind == Kind.Reactor) { core = new() { Mesh = new SphereMesh { Radius = 11, Height = 22 }, MaterialOverride = Models.Glowing(new("66e0ff"), 9) }; light = new() { LightColor = new("66e0ff"), OmniRange = 150, LightEnergy = 9, Position = new(left ? 14 : -14, 0, 0) }; }
        if (kind == Kind.Vent) { core = new() { Mesh = new BoxMesh { Size = new(20, 2, 20) }, MaterialOverride = Models.Glowing(new("ff6a2a"), 7), Position = new(0, 3, 0) }; light = new() { LightColor = new("ff7a3a"), OmniRange = 70, LightEnergy = 5, Position = new(0, 14, 0) }; }
        if (core != null) { core.CastShadow = GeometryInstance3D.ShadowCastingSetting.Off; AddChild(core); }
        if (light != null) AddChild(light);
    }
    public void Update(double time, double dt, Vector3? target)
    {
        FlashFor = Math.Max(0, FlashFor - dt);
        if (Dead) return;
        foreach (var m in own.Values) { m.EmissionEnabled = FlashFor > 0; m.Emission = Colors.White; m.EmissionEnergyMultiplier = 0.8f; }
        if (core != null) core.Scale = Vector3.One * (1 + 0.08f * Mathf.Sin((float)time * 6));
        if (light != null) light.LightEnergy = (kind == Kind.Reactor ? 9 : 5) * (1 + 0.25f * Mathf.Sin((float)time * 6));
        if (turret != null) turret.Rotation = new(0, target is { } t ? Mathf.Atan2(-t.X, -t.Z) : (float)time * 0.8f, 0);
    }
    /// <summary>Burnt out.</summary>
    public void Char()
    {
        Dead = true; Scale = new(1, 0.6f, 1);
        foreach (var m in own.Values) { m.EmissionEnabled = false; m.AlbedoColor *= 0.14f; }
        if (core != null) core.Visible = false; if (light != null) light.Visible = false;
    }
}
