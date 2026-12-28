using System.Collections.Generic;
using Godot;

namespace Leviathan.Game;

/// <summary>Thin strips that always face the camera, made anew each frame and drawn in one go: wingtip vapour, tracers, streaks of air.</summary>
public sealed partial class Ribbons : MeshInstance3D
{
    private readonly ArrayMesh shape = new();
    private readonly List<Vector3> points = []; private readonly List<Color> colours = []; private readonly List<Vector2> across = [];
    private Vector3 eye;
    /// <summary>The light that falls on it, for vapour. Glowing things leave this alone.</summary>
    public Vector3 Tint { set => ((ShaderMaterial)MaterialOverride).SetShaderParameter("tint", value); }

    public Ribbons(float bright, int priority)
    {
        var m = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/line.gdshader"), RenderPriority = priority };
        m.SetShaderParameter("bright", bright);
        Mesh = shape; MaterialOverride = m; CastShadow = ShadowCastingSetting.Off; CustomAabb = new Aabb(new(-1e6f, -1e6f, -1e6f), new(2e6f, 2e6f, 2e6f));
    }
    public void Begin(Vector3 from) { eye = from; points.Clear(); colours.Clear(); across.Clear(); }
    public void Add(Vector3 a, Vector3 b, float wideA, float wideB, Color ca, Color cb)
    {
        Vector3 way = b - a, sa = way.Cross(a - eye).Normalized() * wideA, sb = way.Cross(b - eye).Normalized() * wideB;
        points.Add(a - sa); points.Add(a + sa); points.Add(b + sb); points.Add(a - sa); points.Add(b + sb); points.Add(b - sb);
        colours.Add(ca); colours.Add(ca); colours.Add(cb); colours.Add(ca); colours.Add(cb); colours.Add(cb);
        across.Add(new(0, 0)); across.Add(new(1, 0)); across.Add(new(1, 1)); across.Add(new(0, 0)); across.Add(new(1, 1)); across.Add(new(0, 1));
    }
    public void End()
    {
        shape.ClearSurfaces();
        if (points.Count == 0) return;
        var a = new Godot.Collections.Array(); a.Resize((int)Godot.Mesh.ArrayType.Max);
        a[(int)Godot.Mesh.ArrayType.Vertex] = points.ToArray(); a[(int)Godot.Mesh.ArrayType.Color] = colours.ToArray(); a[(int)Godot.Mesh.ArrayType.TexUV] = across.ToArray();
        shape.AddSurfaceFromArrays(Godot.Mesh.PrimitiveType.Triangles, a);
    }
}
