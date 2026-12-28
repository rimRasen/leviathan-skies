using System.Collections.Generic;
using Godot;

namespace Leviathan.Game;

/// <summary>Models made in Blender by the scripts in art/.</summary>
public static class Models
{
    private static readonly Dictionary<string, Node3D> files = [];
    private static Node3D File(string name) { if (!files.TryGetValue(name, out var f)) files[name] = f = GD.Load<PackedScene>($"res://assets/{name}.glb").Instantiate<Node3D>(); return f; }
    public static IEnumerable<string> PartNames(string file) { foreach (var c in File(file).GetChildren()) yield return c.Name; }
    public static bool Has(string file, string name) => File(file).HasNode(name);

    /// <summary>A copy of one named part. Shapes and pictures are shared, its materials are its own, so it can flash or burn alone. Materials called `lamp` or `inner` carry their own light.</summary>
    public static Node3D Part(string file, string name, Dictionary<string, StandardMaterial3D> own)
    {
        var copy = (Node3D)File(file).GetNode(name).Duplicate();
        foreach (var mesh in Meshes(copy)) for (int i = 0; i < mesh.Mesh.GetSurfaceCount(); i++)
        {
            var from = (StandardMaterial3D)mesh.Mesh.SurfaceGetMaterial(i); string id = from.ResourceName;
            if (!own.TryGetValue(id, out var m))
            {
                own[id] = m = (StandardMaterial3D)from.Duplicate(); m.ResourceName = id;
                if (id.StartsWith("lamp") && !id.StartsWith("lampL") && !id.StartsWith("lampR") || id.StartsWith("inner")) m.ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded;
            }
            mesh.SetSurfaceOverrideMaterial(i, m);
        }
        return copy;
    }
    public static IEnumerable<MeshInstance3D> Meshes(Node root)
    {
        if (root is MeshInstance3D m) yield return m;
        foreach (var c in root.GetChildren()) foreach (var deep in Meshes(c)) yield return deep;
    }
    public static MeshInstance3D FirstMesh(string file, string name) { foreach (var m in Meshes(File(file).GetNode(name))) return m; throw new KeyNotFoundException($"{file}/{name}"); }

    /// <summary>An open tube along +z, 1 long, for flames.</summary>
    public static ArrayMesh Tube(float from, float to, int around = 20, int along = 12)
    {
        var s = new SurfaceTool(); s.Begin(Mesh.PrimitiveType.Triangles);
        for (int j = 0; j <= along; j++) for (int i = 0; i <= around; i++)
        {
            float a = Mathf.Tau * i / around, z = (float)j / along, r = Mathf.Lerp(from, to, z);
            s.SetNormal(new(Mathf.Cos(a), Mathf.Sin(a), 0)); s.AddVertex(new(Mathf.Cos(a) * r, Mathf.Sin(a) * r, z));
        }
        for (int j = 0; j < along; j++) for (int i = 0; i < around; i++) { int a = j * (around + 1) + i, b = a + around + 1; foreach (int k in new[] { a, a + 1, b, a + 1, b + 1, b }) s.AddIndex(k); }
        return s.Commit();
    }
    public static StandardMaterial3D Glowing(Color c, float energy) => new() { AlbedoColor = Colors.Black, EmissionEnabled = true, Emission = c, EmissionEnergyMultiplier = energy, SpecularMode = BaseMaterial3D.SpecularModeEnum.Disabled };
}
