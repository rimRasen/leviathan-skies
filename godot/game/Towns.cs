using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Villages of houses modelled in Blender (art/scenery.py), thirty across the map and one at each end of the market road.</summary>
public sealed partial class Towns : Node3D
{
    private readonly List<(Node3D Node, Vec At)> all = []; private int moves = -1; private readonly HashSet<StandardMaterial3D> windows = []; private readonly List<OmniLight3D> streets = [];

    public Towns()
    {
        var dice = new Dice(777); var places = new List<(double X, double Z)>(); var ends = new[] { Road.Market.Place(0).Pos, Road.Market.Place(Road.Market.Length).Pos }; Span<double> r = stackalloc double[4];
        foreach (var e in ends) { Build(e.X, e.Z, ref dice, 7); places.Add((e.X, e.Z)); }
        for (int tries = 0; places.Count < 32 && tries < 6000; tries++)
        {
            double x = (dice.Next() - 0.5) * 2 * (Land.AreaHalf - 1500), z = (dice.Next() - 0.5) * 2 * (Land.AreaHalf - 1500), h = Land.Height(x, z);
            if (h < 20 || h > 650 || Math.Abs(x - Land.CanyonX(z)) < 900 || places.Exists(p => M.Hypot(p.X - x, p.Z - z) < 3800)) continue;
            Regions.Shares(x, z, r); if (Land.Farm(x, z, Land.Forest(x, z, r), r) < 0.25) continue;
            if (new[] { (180, 0), (-180, 0), (0, 180), (0, -180) }.Any(o => Math.Abs(Land.Height(x + o.Item1, z + o.Item2) - h) > 24)) continue;
            places.Add((x, z)); Build(x, z, ref dice, 4 + (int)(dice.Next() * 6));
        }
    }
    /// <summary>A church in the middle, taller houses round it, barns at the edge.</summary>
    private void Build(double x, double z, ref Dice dice, int reach)
    {
        var lists = new Dictionary<string, List<Transform3D>>(); double turn = dice.Next() * 3.14, c = Math.Cos(turn), s = Math.Sin(turn); var middle = new Vec(x, Land.Height(x, z), z);
        for (int j = -reach; j <= reach; j++) for (int i = -reach; i <= reach; i++)
        {
            double d = M.Hypot(i, j) / reach;
            if (d > 1 || dice.Next() < 0.08 + d * 0.4) continue;
            double u = i * 34 + (dice.Next() - 0.5) * 8, v = j * 38 + (dice.Next() - 0.5) * 8, px = x + u * c + v * s, pz = z - u * s + v * c, h = Land.Height(px, pz);
            if (h < 12 || Math.Abs(Land.Height(px + 8, pz) - h) + Math.Abs(Land.Height(px, pz + 8) - h) > 5 || Math.Abs(Road.Market.Nearest(px, pz).Side) < 20) continue;
            string kind = i == 0 && j == 0 ? "church" : d < 0.45 && dice.Next() < 0.6 ? "block" : d > 0.8 && dice.Next() < 0.35 ? (dice.Next() < 0.3 ? "hall" : "barn") : dice.Next() < 0.55 ? "house" : "house2";
            float a = (float)(turn + (dice.Next() < 0.5 ? 0 : 1.571) + (dice.Next() - 0.5) * 0.15), size = (float)(0.95 + dice.Next() * 0.25);
            if (!lists.TryGetValue(kind, out var list)) lists[kind] = list = [];
            list.Add(new(new Basis(Vector3.Up, a).Scaled(Vector3.One * size), (new Vec(px, h, pz) - middle).V3()));
        }
        var node = new Node3D(); AddChild(node); all.Add((node, middle));
        // Pools of warm street light. The villages are the only thing that shines down there at night.
        for (int i = 0; i < 5; i++) { double a = i * 1.2566 + turn, d = i == 0 ? 0 : reach * 19; double px = Math.Cos(a) * d, pz = Math.Sin(a) * d; var l = new OmniLight3D { LightColor = new("ff9d4a"), OmniRange = 120, OmniAttenuation = 1.4f, LightSpecular = 0, Visible = false, DistanceFadeEnabled = true, DistanceFadeBegin = 9000, DistanceFadeLength = 3000, Position = new((float)px, (float)(Land.Height(x + px, z + pz) - middle.Y) + 24, (float)pz) }; node.AddChild(l); streets.Add(l); }
        foreach (var (kind, list) in lists) foreach (var piece in Models.Meshes(Models.Part("scenery", kind, [])))
        {
            for (int k = 0; k < piece.Mesh.GetSurfaceCount(); k++) if (piece.Mesh.SurfaceGetMaterial(k) is StandardMaterial3D { ResourceName: "window" } w) windows.Add(w);
            var m = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, Mesh = piece.Mesh, InstanceCount = list.Count };
            for (int i = 0; i < list.Count; i++) m.SetInstanceTransform(i, list[i]);
            node.AddChild(new MultiMeshInstance3D { Multimesh = m, VisibilityRangeEnd = 14000 });
        }
    }
    /// <summary>Lights in the windows and streets, when it is dark enough for them.</summary>
    public void Show(Look look)
    {
        foreach (var w in windows) { w.EmissionEnabled = look.Lamps > 0.05f; w.Emission = new("ffb765"); w.EmissionEnergyMultiplier = 4.5f * look.Lamps * look.Lamps; }
        foreach (var l in streets) { l.LightEnergy = 26 * look.Lamps * look.Lamps; l.Visible = look.Lamps > 0.3f; }
    }
    public void Update() { if (moves == Space.Moves) return; moves = Space.Moves; foreach (var (node, at) in all) node.Position = Space.At(at); }
}
