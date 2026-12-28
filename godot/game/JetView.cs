using System;
using System.Collections.Generic;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Which model, how large and in what colour, and where its flames and vapour go.</summary>
public sealed record Shape(string File, Color Paint, float Size, float[] Engines, float EngineSize, float EngineEnd, Vector3 Tip)
{
    public static readonly Shape Kestrel = new("jet-kestrel", new Color("9aa1a8") * 1.15f, 1, [-1.15f, 1.15f], 1, 6.75f, new(5.9f, 0.05f, 3.7f));
    public static readonly Shape Swift = new("jet-swift", new Color("9aa1a8") * 1.15f, 1, [0], 1.25f, 6.19f, new(5.2f, 0.05f, 3.6f));
    public static readonly Shape Hammer = new("jet-hammer", new Color("9aa1a8") * 1.15f, 1, [-1.6f, 1.6f], 1.15f, 6.05f, new(7.6f, 0.05f, 1.3f));
    public static readonly Shape[] Players = [Kestrel, Swift, Hammer];
    private static readonly Shape wingman = Kestrel with { Paint = new("6f8fae") };
    private static readonly Shape jackal = new("jet-jackal", new("8a4a44"), 1.05f, [-0.75f, 0.75f], 0.85f, 6.4f, new(5.7f, 0.05f, 4.8f));
    private static readonly Shape courier = new("jet-bolt", new("e9e4d4"), 1.6f, [-0.95f, 0.95f], 1.1f, 9.2f, new(4.2f, 0.05f, 5.4f));
    private static readonly Shape kite = new("jet-kite", new("8d8455"), 1, [0], 1.05f, 5.35f, new(4.6f, 0.05f, 1.5f));
    private static readonly Shape bolt = new("jet-bolt", new("3f4550"), 1.1f, [-0.95f, 0.95f], 1.1f, 9.2f, new(4.2f, 0.05f, 5.4f));
    private static readonly Shape ace = new("jet-ace", new("c2a23a"), 1.2f, [-1.15f, 1.15f], 1.1f, 7.1f, new(6.8f, 0.05f, 4.4f));
    private static readonly Shape ox = new("jet-ox", new("5d6b55"), 2.4f, [-5, -2.7f, 2.7f, 5], 0.62f, 2.3f, new(8.5f, 0.05f, 2.1f)) { EngineDown = -0.5f };
    private static readonly Shape airliner = ox with { Paint = new("eef1f4"), Size = 2.7f };
    private static readonly Shape frost = ace with { Paint = new("e6eef2") };
    /// <summary>How far below the middle its engines sit.</summary>
    public float EngineDown { get; init; } = -0.07f;
    public static Shape Of(Fighter f) => f.Name == "FROST" ? frost : f.Kind switch { Kind.Jackal => jackal, Kind.Courier => courier, Kind.Kite => kite, Kind.Bolt => bolt, Kind.Ace => ace, Kind.Ox => ox, Kind.Airliner => airliner, _ => wingman };
}

public sealed partial class JetView : Node3D
{
    private const int Trail = 70;
    private static readonly ArrayMesh heatShape = Models.Tube(1, 2.1f, 20, 8);
    private static readonly ArrayMesh flameShape = Models.Tube(0.8f, 0.22f);
    public readonly Shape Shape;
    private readonly List<(MeshInstance3D Mesh, ShaderMaterial Look)> flames = []; private readonly List<StandardMaterial3D> heats = [], paint = [];
    private readonly List<(Node3D Node, float Pitch, float Roll)> moving = [];
    private readonly Vec[][] trails = [new Vec[Trail], new Vec[Trail]]; private readonly float[] vapour = new float[Trail];
    private readonly OmniLight3D burner = new() { OmniRange = 26, LightColor = new("ff8a40"), LightEnergy = 0, ShadowEnabled = false };
    private readonly List<(MeshInstance3D Mesh, bool Blinks)> marks = []; private ShaderMaterial heat = null!; private MeshInstance3D shimmer = null!;
    private Quaternion last = Quaternion.Identity; private float pitch, roll; private double trailWait;

    public JetView(Shape shape)
    {
        Shape = shape; var own = new Dictionary<string, StandardMaterial3D>();
        var body = new Node3D { Scale = Vector3.One * shape.Size }; AddChild(body);
        foreach (string name in Models.PartNames(shape.File))
        {
            var node = Models.Part(shape.File, name, own); body.AddChild(node);
            if (name.StartsWith("tail") || name.StartsWith("canard") || name.StartsWith("aileron")) moving.Add((node, name.StartsWith("tail") ? -1 : name.StartsWith("canard") ? 1 : -0.3f, name.StartsWith("canard") ? 0 : name.EndsWith("R") ? -1 : 1));
        }
        foreach (var (id, m) in own)
        {
            if (id == "skin") { m.AlbedoColor = shape.Paint; m.Metallic = Math.Min(m.Metallic, 0.5f); }
            if (id == "glass") { m.AlbedoColor = new("0b1218"); m.Roughness = 0.08f; m.MetallicSpecular = 0.9f; }
            paint.Add(m);
        }
        foreach (float x in shape.Engines)
        {
            float k = shape.EngineSize * 0.57f; var heat = Models.Glowing(new("ff5a1c"), 0.4f);
            body.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = k * 0.8f, BottomRadius = k * 0.8f, Height = 0.02f }, MaterialOverride = heat, Position = new(x, shape.EngineDown, shape.EngineEnd - 0.25f), RotationDegrees = new(90, 0, 0), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
            var look = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/flame.gdshader"), RenderPriority = 3 };
            var flame = new MeshInstance3D { Mesh = flameShape, MaterialOverride = look, Position = new(x, shape.EngineDown, shape.EngineEnd + 0.1f), Scale = new(k, k, 1), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
            body.AddChild(flame); flames.Add((flame, look)); heats.Add(heat);
        }
        burner.Position = new(0, 0, shape.EngineEnd + 3); body.AddChild(burner);
        float half = shape.EngineSize * 0.9f + (shape.Engines.Length > 1 && shape.Engines.Length < 3 ? Math.Abs(shape.Engines[0]) : 0);
        heat = new() { Shader = GD.Load<Shader>("res://shaders/heat.gdshader"), RenderPriority = -1 }; heat.SetShaderParameter("noise", Pictures.Noise);
        shimmer = new() { Mesh = heatShape, MaterialOverride = heat, Position = new(0, shape.EngineDown, shape.EngineEnd + 0.4f), Scale = new(half, half, 17), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; body.AddChild(shimmer);
        // Red on the left, green on the right, white behind, as on every aircraft.
        void Lamp(Color c, Vector3 at, float size, bool blinks) { var m = new MeshInstance3D { Mesh = new SphereMesh { Radius = size, Height = size * 2, RadialSegments = 8, Rings = 4 }, MaterialOverride = Models.Glowing(c, 14), Position = at, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, Visible = false }; body.AddChild(m); marks.Add((m, blinks)); }
        Lamp(new("ff2a1a"), shape.Tip * new Vector3(-1, 1, 1), 0.11f, false); Lamp(new("28ff6a"), shape.Tip, 0.11f, false); Lamp(new("fff4e0"), new(0, 0.9f, shape.EngineEnd - 0.6f), 0.1f, true);
    }

    public void Place(Vec pos, Quaternion rot) { Position = Space.At(pos); Quaternion = rot; }
    /// <summary>Flames, and the tail, canards and ailerons, which answer to how the jet is really turning.</summary>
    public void Animate(Jet jet, double time, float dt)
    {
        float throttle = (float)jet.Throttle, burn = Math.Max(0, throttle - 0.5f) * 2;
        for (int i = 0; i < flames.Count; i++)
        {
            var (f, look) = flames[i];
            f.Visible = burn > 0.05f; f.Scale = f.Scale with { Z = (1.2f + burn * 7) * (1 + 0.06f * Mathf.Sin((float)time * 90 + i * 2)) };
            look.SetShaderParameter("power", 0.6f + burn * 3.2f); heats[i].EmissionEnergyMultiplier = 0.25f + throttle + burn * 7;
        }
        burner.LightEnergy = burn * 5; heat.SetShaderParameter("power", 0.25f + throttle * 0.9f + burn * 0.8f);
        if (dt <= 0) return;
        var turn = last.Inverse() * Quaternion; last = Quaternion; float k = 2 * (turn.W < 0 ? -1 : 1) / dt, ease = Math.Min(1, dt * 9);
        pitch += (Mathf.Clamp(turn.X * k * 0.45f, -0.4f, 0.4f) - pitch) * ease; roll += (Mathf.Clamp(-turn.Z * k * 0.16f, -0.35f, 0.35f) - roll) * ease;
        foreach (var (node, p, r) in moving) node.Rotation = node.Rotation with { X = p * pitch + r * roll };
    }
    /// <summary>The coloured lights on wings and tail. `on`: 0 by day to 1 at night.</summary>
    public void Lights(float on, double time) { foreach (var (m, blinks) in marks) m.Visible = on > 0.3f && (!blinks || time % 1.2 < 0.12); }
    /// <summary>Wingtip vapour, stronger the harder the turn.</summary>
    public void Vapour(Ribbons ribbons, Vec pos, Quaternion rot, double g, bool fresh, float dt)
    {
        for (int side = 0; side < 2; side++)
        {
            Vec tip = pos + (rot * (new Vector3(side == 0 ? -Shape.Tip.X : Shape.Tip.X, Shape.Tip.Y, Shape.Tip.Z) * Shape.Size)).ToVec(); var t = trails[side];
            if (fresh) Array.Fill(t, tip);
            t[0] = tip;
        }
        if (fresh) Array.Clear(vapour);
        vapour[0] = (float)M.Smooth(4.5, 10, g) * 0.6f;
        // A new point every 60th of a second, whatever the screen does.
        if ((trailWait += dt) >= 1 / 60.0)
        {
            trailWait = Math.Min(trailWait - 1 / 60.0, 1 / 60.0);
            foreach (var t in trails) Array.Copy(t, 0, t, 1, Trail - 1);
            Array.Copy(vapour, 0, vapour, 1, Trail - 1);
            for (int i = 1; i < Trail; i++) vapour[i] *= 0.955f;
        }
        foreach (var t in trails) for (int i = 1; i < Trail; i++) if (vapour[i] > 0.01f)
            ribbons.Add(Space.At(t[i - 1]), Space.At(t[i]), 0.1f + i * 0.012f, 0.1f + (i + 1) * 0.012f, new(1, 0.97f, 0.94f, vapour[i - 1]), new(1, 0.97f, 0.94f, vapour[i]));
    }
    /// <summary>Glows for a moment when hit.</summary>
    public void Flash(float amount) { foreach (var m in paint) { if (m.ResourceName.StartsWith("lamp")) continue; m.EmissionEnabled = amount > 0; m.Emission = Colors.White; m.EmissionEnergyMultiplier = amount; } }
}
