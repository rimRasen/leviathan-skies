using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Trees near the player: ten kinds modelled in Blender (art/trees.py). Things of known size rushing past are the strongest sign of speed.</summary>
public sealed partial class Trees : Node3D
{
    private const int Cell = 400, PerCell = 176, Radius = 6;
    private static readonly string[] kinds = ["spruce", "oak", "birch", "pine", "maple", "cypress", "acacia", "palm", "dead", "bush"];
    private readonly record struct Tree(Vec At, float Size, int Kind);
    private sealed class Square { public Node3D? Node; public Task<Tree[]>? Making; public bool Near; public Tree[]? Trees; }
    private readonly Dictionary<(int, int), Square> squares = []; private readonly ArrayMesh[] near, far; private readonly ShaderMaterial material; private int moves;

    public Trees(LandMap land)
    {
        material = new() { Shader = GD.Load<Shader>("res://shaders/tree.gdshader") };
        material.SetShaderParameter("picture", ((StandardMaterial3D)Models.FirstMesh("nature", "oak").Mesh.SurfaceGetMaterial(0)).AlbedoTexture);
        material.SetShaderParameter("land_light_map", land.Light); material.SetShaderParameter("cloud_shadow_map", Pictures.CloudShadow);
        near = [.. kinds.Select(k => Round(k, k))]; far = [.. kinds.Select(k => Round($"{k}-far", k))];
    }
    /// <summary>The same shape with its surface facing outwards from the crown, so that it is lit as if round.</summary>
    private static ArrayMesh Round(string name, string kind)
    {
        var a = Models.FirstMesh("nature", name).Mesh.SurfaceGetArrays(0); var points = a[(int)Mesh.ArrayType.Vertex].AsVector3Array(); var up = new Vector3[points.Length]; float top = points.Max(p => p.Y), low = kind is "palm" or "acacia" ? 0.7f : 0.45f; bool tall = kind is "spruce" or "cypress";
        for (int i = 0; i < points.Length; i++)
        {
            var v = new Vector3(points[i].X, tall ? 0 : points[i].Y - top * low, points[i].Z) / (top * 0.4f); v.Y += tall ? 0.3f + 0.3f * points[i].Y / top : 0.35f;
            up[i] = v.LengthSquared() < 0.01f ? Vector3.Up : v.Normalized();
        }
        a[(int)Mesh.ArrayType.Normal] = up; a[(int)Mesh.ArrayType.Tangent] = default;
        var o = new ArrayMesh(); o.AddSurfaceFromArrays(Mesh.PrimitiveType.Triangles, a); return o;
    }

    /// <summary>Which tree grows here: by region, height and how near water is. `luck` 0 to 1.</summary>
    private static int Choose(ReadOnlySpan<double> r, double h, double luck, double farm)
    {
        double autumn = r[0], snow = r[1], desert = r[2], ash = r[3]; bool high = h > 420 + luck * 150;
        string k = ash > 0.35 + luck * 0.3 ? (luck > 0.9 ? "bush" : "dead")
            : desert > 0.12 + luck * 0.2 ? (h < 34 ? (luck < 0.8 ? "palm" : "bush") : desert > 0.6 ? (luck < 0.93 ? "bush" : luck < 0.97 ? "acacia" : "dead") : luck < 0.55 ? "acacia" : "bush")
            : snow > 0.3 + luck * 0.3 ? (luck < 0.72 ? "spruce" : luck < 0.86 ? "pine" : luck < 0.94 ? "birch" : "dead")
            : high ? (luck < 0.7 ? "spruce" : "pine")
            : autumn > 0.25 + luck * 0.3 ? (luck < 0.66 ? "maple" : luck < 0.82 ? "birch" : "spruce")
            : farm > 0.35 ? (luck < 0.45 ? "cypress" : luck < 0.8 ? "oak" : "birch") : luck < 0.38 ? "oak" : luck < 0.6 ? "birch" : luck < 0.78 ? "pine" : "spruce";
        return Array.IndexOf(kinds, k);
    }
    private static Tree[] Grow(int cx, int cz)
    {
        var dice = new Dice(unchecked((uint)(cx * 73856093) ^ (uint)(cz * 19349663))); var o = new List<Tree>(); bool road = Math.Abs(Road.Market.Nearest((cx + 0.5) * Cell, (cz + 0.5) * Cell).Side) < Cell; Span<double> r = stackalloc double[4];
        double mx = (cx + 0.5) * Cell, mz = (cz + 0.5) * Cell;
        for (int i = 0; i < PerCell; i++)
        {
            double x = (cx + dice.Next()) * Cell, z = (cz + dice.Next()) * Cell, luck = dice.Next(), size = 0.72 + dice.Next() * 0.6, chance = dice.Next();
            Regions.Shares(x, z, r); double forest = Land.Forest(x, z, r);
            if (chance > Math.Max(0.05, Math.Max(forest, Math.Max(r[2] * 0.4, r[3] * 0.25)))) continue;
            if (road && Math.Abs(Road.Market.Nearest(x, z).Side) < 13) continue;
            double h = Land.Height(x, z), ax = (Land.Height(x + 8, z) - h) / 8, az = (Land.Height(x, z + 8) - h) / 8;
            if (h < (r[2] > 0.3 ? 3 : 8) || h > 1000 || Math.Abs(ax) + Math.Abs(az) > 0.75) continue;
            double farm = Land.Farm(x, z, forest, r); o.Add(new(new(x, h, z), (float)size, Choose(r, h, luck, farm)));
            if (forest < 0.5) continue;
            double a = dice.Next() * 6.283, d = 7 + dice.Next() * 5, dx = Math.Cos(a) * d, dz = Math.Sin(a) * d; // in a wood a second tree stands close by, on the same slope
            o.Add(new(new(x + dx, h + ax * dx + az * dz - 0.4, z + dz), (float)(size * (0.7 + dice.Next() * 0.35)), Choose(r, h, (luck + 0.3 * dice.Next()) % 1, farm)));
        }
        return [.. o];
    }

    /// <summary>Squares of trees not yet shown.</summary>
    public int Pending { get; private set; }

    public void Update(Vec eye, int most)
    {
        Visible = eye.Y - Land.Surface(eye.X, eye.Z) < 2600;
        Pending = 0; if (!Visible) return;
        int cx = (int)Math.Floor(eye.X / Cell), cz = (int)Math.Floor(eye.Z / Cell), built = 0;
        foreach (var (key, s) in squares.ToArray()) if (Math.Max(Math.Abs(key.Item1 - cx), Math.Abs(key.Item2 - cz)) > Radius + 1) { s.Node?.QueueFree(); squares.Remove(key); }
        if (moves != Space.Moves) { moves = Space.Moves; foreach (var (key, s) in squares) if (s.Node != null) s.Node.Position = Space.At(new(key.Item1 * Cell, 0, key.Item2 * Cell)); }
        for (int j = -Radius; j <= Radius; j++) for (int i = -Radius; i <= Radius; i++)
        {
            var key = (cx + i, cz + j); bool close = Math.Abs(i) <= 1 && Math.Abs(j) <= 1;
            if (!squares.TryGetValue(key, out var s)) { var (a, b) = key; squares[key] = s = new() { Making = Task.Run(() => Grow(a, b)) }; }
            if (s.Making is { IsCompleted: true }) { s.Trees = s.Making.Result; s.Making = null; s.Near = !close; }
            if (s.Trees != null && s.Near != close && built < most) { built++; s.Node?.QueueFree(); s.Near = close; AddChild(s.Node = Plant(s.Trees, key, close)); }
            if (s.Node == null) Pending++;
        }
    }
    private Node3D Plant(Tree[] trees, (int X, int Z) key, bool close)
    {
        var corner = new Vec(key.X * Cell, 0, key.Z * Cell); var node = new Node3D { Position = Space.At(corner) };
        foreach (var group in trees.GroupBy(t => t.Kind))
        {
            var list = group.ToArray(); var m = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, UseColors = true, Mesh = (close ? near : far)[group.Key], InstanceCount = list.Length };
            for (int i = 0; i < list.Length; i++)
            {
                var t = list[i]; float own = t.Size * 331 % 1, a = t.Size * 500, wide = t.Size * (0.85f + own * 0.35f), shade = 0.82f + t.Size * 773 % 1 * 0.4f, warm = t.Size * 1217 % 1; bool maple = kinds[t.Kind] == "maple";
                m.SetInstanceTransform(i, new Transform3D(new Basis(Vector3.Up, a).Scaled(new(wide, t.Size, wide)), (t.At - corner).V3()));
                // Each tree a little different; maples run from gold through orange to deep red.
                m.SetInstanceColor(i, new(shade * (maple ? 0.75f + warm * 0.35f : 0.88f + warm * 0.28f), shade * (maple ? 0.32f + warm * warm * 1.15f : 1), shade * (maple ? 0.9f : 0.85f + (1 - warm) * 0.25f)));
            }
            node.AddChild(new MultiMeshInstance3D { Multimesh = m, MaterialOverride = material, CastShadow = close ? GeometryInstance3D.ShadowCastingSetting.On : GeometryInstance3D.ShadowCastingSetting.Off });
        }
        return node;
    }
}
