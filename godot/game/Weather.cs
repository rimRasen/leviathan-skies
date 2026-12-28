using System;
using System.Collections.Generic;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Rain round the camera, water on the glass, and lightning. Only for show: the rules know nothing of it.</summary>
public sealed partial class Weather : Node3D
{
    private readonly ShaderMaterial rain = new() { Shader = GD.Load<Shader>("res://shaders/rain.gdshader"), RenderPriority = 4 }, wet = new() { Shader = GD.Load<Shader>("res://shaders/wet.gdshader") };
    private readonly MeshInstance3D drops; private readonly Ribbons bolt = new(1, 2); private readonly ColorRect glass;
    private readonly DirectionalLight3D strike = new() { LightColor = new("b8c8ff"), LightEnergy = 0, Visible = false, SkyMode = DirectionalLight3D.SkyModeEnum.LightOnly };
    private readonly Random dice = new(); private readonly List<(Vec A, Vec B, float Wide)> path = []; private Vec place; private double wait = 3, age = 9, clock; private float water;
    /// <summary>Less light from lightning, for players who asked for reduced flashes.</summary>
    public bool Calm;
    /// <summary>For test pictures: how long the glass has been getting wet already.</summary>
    public double Skip;
    /// <summary>0 to 1: how brightly lightning lights everything now.</summary>
    public float Flash { get; private set; }
    /// <summary>How bright the bolt is, for the clouds round it.</summary>
    public CloudPass.Lamp? Lamp => Flash > 0.02f ? new(place with { Y = 1900 }, 5200, new Vector3(0.62f, 0.72f, 1) * Flash * 5) : null;

    /// <summary>`front`: where the glass goes, under the flight display.</summary>
    public Weather(CanvasLayer front)
    {
        const int count = 2600; var from = new Vector3[count * 6]; var ends = new Vector2[count * 6]; var d = new Random(3); Vector2[] corners = [new(0, 0), new(1, 0), new(1, 1), new(0, 0), new(1, 1), new(0, 1)];
        for (int i = 0; i < count; i++) { var p = new Vector3((float)d.NextDouble(), (float)d.NextDouble(), (float)d.NextDouble()); for (int k = 0; k < 6; k++) { from[i * 6 + k] = p; ends[i * 6 + k] = corners[k]; } }
        var a = new Godot.Collections.Array(); a.Resize((int)Mesh.ArrayType.Max); a[(int)Mesh.ArrayType.Vertex] = from; a[(int)Mesh.ArrayType.TexUV] = ends;
        var shape = new ArrayMesh(); shape.AddSurfaceFromArrays(Mesh.PrimitiveType.Triangles, a);
        AddChild(drops = new() { Mesh = shape, MaterialOverride = rain, Visible = false, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, CustomAabb = new Aabb(new(-1e6f, -1e6f, -1e6f), new(2e6f, 2e6f, 2e6f)) });
        AddChild(bolt); AddChild(strike);
        front.AddChild(glass = new() { Material = wet, Visible = false, MouseFilter = Control.MouseFilterEnum.Ignore }); front.MoveChild(glass, 0); glass.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
    }

    /// <summary>`moving`: metres a second. `inside`: 1 deep in a cloud. `nose`: looking out through the canopy.</summary>
    public void Update(Vec eye, Vector3 looking, Vec moving, float falling, double inside, bool nose, double dt)
    {
        clock += dt; float below = 1 - (float)M.Smooth(1900, 3000, eye.Y); falling *= below;
        drops.Visible = falling > 0.02f;
        if (drops.Visible)
        {
            Vec fall = new(5, -15, 3); static float Rest(double v) => (float)(((v % 64) + 64) % 64);
            rain.SetShaderParameter("at", new Vector3(Rest(eye.X - fall.X * clock), Rest(eye.Y - fall.Y * clock), Rest(eye.Z - fall.Z * clock)));
            rain.SetShaderParameter("tail", ((fall - moving) * 0.012).V3()); rain.SetShaderParameter("fade", falling * 0.34f);
        }
        // Rain and cloud wet the glass; the wind dries it.
        float want = Math.Max(falling * 0.75f, (float)inside * 0.6f) * (nose ? 1 : 0.55f);
        water += (want - water) * (float)M.Ease(dt + Skip, want > water ? 0.8 : 1.8); glass.Visible = water > 0.03f;
        if (glass.Visible) { wet.SetShaderParameter("wet", water); wet.SetShaderParameter("speed", (float)M.Smooth(60, 420, moving.Length)); wet.SetShaderParameter("clock", (float)(clock % 1000)); }

        // One bright moment that fades, with one flicker. Never a strobe: at most one every five seconds.
        age += dt; if (falling > 0.3f && (wait -= dt) <= 0) Strike(eye, looking);
        float lit = (float)(Math.Exp(-age * 7) + (age is > 0.16 and < 0.6 ? 0.6 * Math.Exp(-(age - 0.16) * 11) : 0));
        bolt.Visible = lit > 0.03f; Flash = lit < 0.01f ? 0 : lit * (Calm ? 0.12f : 1);
        if (bolt.Visible) { var at = Space.At(eye); bolt.Begin(at); foreach (var (a, b, thin) in path) { float up = (float)(1 - 0.85 * M.Smooth(2200, 4600, a.Y)), wide = thin * Math.Max(1.6f, (float)(place - eye).Length * 0.0009f); Color core = new(9, 10, 13, Math.Min(1, lit * 3) * up), halo = new(1.2f, 1.5f, 2.4f, Math.Min(1, lit * 2) * 0.16f * up); bolt.Add(Space.At(a), Space.At(b), wide * 9, wide * 9, halo, halo); bolt.Add(Space.At(a), Space.At(b), wide, wide, core, core); } bolt.End(); }
        var way = (place with { Y = 1500 } - eye).Normal.V3(); RenderingServer.GlobalShaderParameterSet("flash", new Vector4(way.X, way.Y, way.Z, Flash));
        strike.Visible = Flash > 0.02f; if (strike.Visible) { strike.LightEnergy = Flash * 1.1f; strike.LookAtFromPosition(way * 100 + Vector3.Up * 40, Vector3.Zero, Vector3.Up); }
    }
    public void Clear() { age = 9; wait = 3; water = 0; }
    /// <summary>A bolt somewhere ahead, a few kilometres off.</summary>
    public void Strike(Vec eye, Vector3 looking, double aside = 1.5)
    {
        wait = 5 + dice.NextDouble() * 9; age = 0; path.Clear();
        double turn = Math.Atan2(looking.X, -looking.Z) + (dice.NextDouble() - 0.5) * aside, far = 3000 + dice.NextDouble() * 4500, x = eye.X + Math.Sin(turn) * far, z = eye.Z - Math.Cos(turn) * far; place = new(x, Land.Surface(x, z), z);
        Branch(new(x + (dice.NextDouble() - 0.5) * 900, 4600, z + (dice.NextDouble() - 0.5) * 900), place, 5, 0);
    }
    private void Branch(Vec a, Vec b, float wide, int depth)
    {
        int n = Math.Max(4, (int)((b - a).Length / 95)); Vec at = a; double step = (b - a).Length / n;
        for (int i = 1; i <= n; i++)
        {
            Vec to = i == n ? b : a.Lerp(b, (double)i / n) + new Vec(dice.NextDouble() - 0.5, (dice.NextDouble() - 0.5) * 0.4, dice.NextDouble() - 0.5) * (step * 1.1); path.Add((at, to, wide)); at = to;
            if (depth < 2 && dice.NextDouble() < 0.16) Branch(at, at + (b - a).Normal * (step * (3 + dice.NextDouble() * 5)) + new Vec(dice.NextDouble() - 0.5, 0, dice.NextDouble() - 0.5) * (step * 7), wide * 0.4f, depth + 1);
        }
    }
}
