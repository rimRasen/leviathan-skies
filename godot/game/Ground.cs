using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Ground drawn as square tiles: small and detailed nearby, large and coarse far away. Shaped in the background, so new ground never makes the game stutter.</summary>
public sealed partial class Ground : Node3D
{
    private const int Cells = 64, Root = 16384, Smallest = 256, KeepFrames = 900;
    /// <summary>A tile splits when closer than this many tile widths.</summary>
    public double Detail = 2.2;
    private static readonly int Busy = Math.Clamp(System.Environment.ProcessorCount - 2, 2, 6);

    private sealed class Tile { public MeshInstance3D? Mesh; public Texture2Drd? Lean; public required double X, Z; public required int Size; public int Used; public bool Asked, Shown; }
    private sealed record Shape(Tile Tile, Vector3[] Points, Vector2[] Cover, Vector2[] Road, int[] Index);

    private readonly Dictionary<(double, double, int), Tile> tiles = [];
    private readonly List<Tile> wanted = [];
    private readonly ConcurrentQueue<Shape> ready = [];
    private readonly LandMap land;
    private readonly ShaderMaterial material = new() { Shader = GD.Load<Shader>("res://shaders/ground.gdshader") };
    private int frame, asked, moves = -1;
    private Vec eye;

    public Ground(LandMap land)
    {
        this.land = land;
        material.SetShaderParameter("land_light_map", land.Light); material.SetShaderParameter("cloud_shadow_map", Pictures.CloudShadow); material.SetShaderParameter("noise", Pictures.Noise); material.SetShaderParameter("region_map", Pictures.Region);
        LandColours.Paint(material);
        material.SetShaderParameter("road_end", (float)Road.Market.Length);
        foreach (var (name, file) in new[] { ("meadow", "meadow"), ("meadow_hue", "meadow_hue"), ("sand_map", "sand"), ("rock_map", "rock"), ("scree_map", "scree"), ("canopy", "canopy") }) material.SetShaderParameter(name, GD.Load<Texture2D>($"res://assets/{file}.webp"));
    }

    /// <summary>Tiles still missing for the last viewpoint.</summary>
    public int Pending => wanted.Count;

    /// <summary>Chooses tiles for this viewpoint, asks for missing ones, and puts up to `most` finished ones in place.</summary>
    public void Update(Vec from, int most)
    {
        frame++; eye = from; wanted.Clear();
        bool moved = moves != Space.Moves; moves = Space.Moves;
        foreach (var t in tiles.Values) if (t.Mesh != null) { t.Shown = false; if (moved) t.Mesh.Position = Space.At(new(t.X, 0, t.Z)); }
        double cx = Math.Round(eye.X / Root), cz = Math.Round(eye.Z / Root);
        for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) Show(Get((cx + i) * Root, (cz + j) * Root, Root));
        foreach (var t in tiles.Values) if (t.Mesh != null && t.Mesh.Visible != t.Shown) t.Mesh.Visible = t.Shown; // only what changed: switching is slow
        // Coarse tiles first, so there is never a hole in the ground.
        foreach (var t in wanted.OrderByDescending(t => t.Size).ThenBy(Distance))
        {
            if (t.Asked) continue;
            if (asked >= (most >= 40 ? 64 : Busy * 2)) break; // while loading there is nothing to keep smooth
            t.Asked = true; asked++;
            Task.Run(() => ready.Enqueue(Make(t)));
        }
        while (most-- > 0 && ready.TryDequeue(out var s)) Finish(s);
        if (frame % 120 == 0) ForgetOld();
    }
    private Tile Get(double x, double z, int size)
    {
        if (!tiles.TryGetValue((x, z, size), out var t)) tiles[(x, z, size)] = t = new() { X = x, Z = z, Size = size };
        t.Used = frame;
        return t;
    }
    private double Distance(Tile t)
    {
        double h = t.Size / 2.0, dx = Math.Max(0, Math.Abs(eye.X - t.X) - h), dz = Math.Max(0, Math.Abs(eye.Z - t.Z) - h);
        return M.Hypot(dx, dz, Math.Max(0, eye.Y - 1500));
    }
    private void Show(Tile t)
    {
        if (t.Mesh == null) { wanted.Add(t); return; }
        if (t.Size > Smallest && Distance(t) < t.Size * Detail)
        {
            double q = t.Size / 4.0; int half = t.Size / 2;
            Tile[] kids = [Get(t.X - q, t.Z - q, half), Get(t.X + q, t.Z - q, half), Get(t.X - q, t.Z + q, half), Get(t.X + q, t.Z + q, half)];
            if (Array.TrueForAll(kids, k => k.Mesh != null)) { foreach (var k in kids) Show(k); return; }
            foreach (var k in kids) if (k.Mesh == null) wanted.Add(k);
        }
        t.Shown = true;
    }

    /// <summary>Corner points of one square of ground, and what grows there. Runs in the background.</summary>
    private static Shape Make(Tile t)
    {
        const int n = Cells + 1; double step = (double)t.Size / Cells, half = t.Size / 2.0; Span<double> r = stackalloc double[4];
        var points = new Vector3[n * n + 4 * n]; var cover = new Vector2[points.Length];
        for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
        {
            double x = i * step - half, z = j * step - half, wx = t.X + x, wz = t.Z + z;
            points[j * n + i] = new((float)x, (float)Land.Height(wx, wz), (float)z);
            Regions.Shares(wx, wz, r); double forest = Land.Forest(wx, wz, r);
            cover[j * n + i] = new((float)forest, (float)Land.Farm(wx, wz, forest, r));
        }
        // How far each point is from a road, for the shader to draw it. Far from any road all points say so.
        var road = new Vector2[points.Length]; Array.Fill(road, new(9999, -9999));
        if (Math.Abs(Road.Market.Nearest(t.X, t.Z).Side) < t.Size * 0.71 + 40) for (int k = 0; k < n * n; k++) { var (side, along) = Road.Market.Nearest(t.X + points[k].X, t.Z + points[k].Z); road[k] = new((float)side, (float)along); }
        // Skirts hang down from the edges and hide gaps between detail levels.
        float drop = (float)step * 1.5f + 10;
        for (int e = 0; e < 4; e++) for (int i = 0; i < n; i++)
        {
            int from = e switch { 0 => i, 1 => Cells * n + i, 2 => i * n, _ => i * n + Cells }, to = n * n + e * n + i;
            points[to] = points[from] + new Vector3(0, -drop, 0); cover[to] = cover[from]; road[to] = road[from];
        }
        return new(t, points, cover, road, Index(points));
    }
    /// <summary>Each cell is cut in two along its flatter diagonal, so that ridges run straight instead of like saw teeth.</summary>
    private static int[] Index(Vector3[] p)
    {
        const int n = Cells + 1; var o = new List<int>(Cells * (Cells + 4) * 6);
        for (int j = 0; j < Cells; j++) for (int i = 0; i < Cells; i++) { int a = j * n + i; if (Math.Abs(p[a + 1].Y - p[a + n].Y) <= Math.Abs(p[a].Y - p[a + n + 1].Y)) o.AddRange([a, a + 1, a + n, a + 1, a + n + 1, a + n]); else o.AddRange([a, a + 1, a + n + 1, a, a + n + 1, a + n]); }
        for (int e = 0; e < 4; e++) for (int i = 0; i < Cells; i++)
        {
            int At(int k) => e switch { 0 => k, 1 => Cells * n + k, 2 => k * n, _ => k * n + Cells };
            int a = At(i), b = At(i + 1), c = n * n + e * n + i;
            o.AddRange([a, b, c, b, c + 1, c]);
        }
        return [.. o];
    }
    private void Finish(Shape s)
    {
        asked--;
        var t = s.Tile; t.Asked = false;
        if (t.Mesh != null) return;
        var a = new Godot.Collections.Array(); a.Resize((int)Mesh.ArrayType.Max);
        a[(int)Mesh.ArrayType.Vertex] = s.Points; a[(int)Mesh.ArrayType.TexUV] = s.Cover; a[(int)Mesh.ArrayType.TexUV2] = s.Road; a[(int)Mesh.ArrayType.Index] = s.Index;
        var mesh = new ArrayMesh(); mesh.AddSurfaceFromArrays(Mesh.PrimitiveType.Triangles, a);
        t.Lean = land.Lean(t.X, t.Z, t.Size);
        var own = (ShaderMaterial)material.Duplicate(); own.SetShaderParameter("lean_map", t.Lean); own.SetShaderParameter("tile_size", (float)t.Size);
        t.Mesh = new() { Mesh = mesh, MaterialOverride = own, Position = Space.At(new(t.X, 0, t.Z)), Visible = false, CastShadow = t.Size <= 4096 ? GeometryInstance3D.ShadowCastingSetting.On : GeometryInstance3D.ShadowCastingSetting.Off };
        AddChild(t.Mesh); GC.KeepAlive(mesh); GC.KeepAlive(own); // see Card.cs
    }
    private void ForgetOld()
    {
        foreach (var (key, t) in tiles.ToArray())
        {
            if (frame - t.Used < KeepFrames || t.Asked) continue;
            t.Mesh?.QueueFree(); if (t.Lean != null) land.Forget(t.Lean);
            tiles.Remove(key);
        }
    }
}
