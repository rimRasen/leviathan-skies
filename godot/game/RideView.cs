using System;
using System.Collections.Generic;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Something on the road: a truck, an armoured car or a flak gun. Built from simple shapes, since it is mostly seen from far above.</summary>
public sealed partial class RideView : Node3D
{
    private static readonly Color[] canvas = [new("7d7a58"), new("8a6f4c"), new("5f7466"), new("a39a80"), new("6b6f78")];
    private readonly List<StandardMaterial3D> paint = []; private readonly Node3D body = new(); private readonly List<Node3D> wheels = []; private readonly Node3D? gun; private bool dead; private float lean;

    public RideView(Kind kind, int id)
    {
        AddChild(body);
        StandardMaterial3D Paint(Color c, float rough = 0.8f, float metal = 0) { var m = new StandardMaterial3D { AlbedoColor = c, Roughness = rough, Metallic = metal }; paint.Add(m); return m; }
        MeshInstance3D Box(Node3D on, StandardMaterial3D m, float w, float h, float l, float x, float y, float z, float tip = 0) { var o = new MeshInstance3D { Mesh = new BoxMesh { Size = new(w, h, l) }, MaterialOverride = m, Position = new(x, y, z), RotationDegrees = new(tip, 0, 0) }; on.AddChild(o); return o; }
        var dark = Paint(new("23262a"), 0.9f); var rubber = Paint(new("17181a"), 0.95f);
        void Wheels(float half, float r, params float[] at) { foreach (float z in at) foreach (int s in new[] { -1, 1 }) { var w = new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = r, BottomRadius = r, Height = 0.5f, RadialSegments = 14 }, MaterialOverride = rubber, Position = new(s * half, r, z), RotationDegrees = new(0, 0, 90) }; body.AddChild(w); wheels.Add(w); } }
        if (kind == Kind.Truck)
        {
            var cab = Paint(new Color[] { new("b8452e"), new("d8d2c0"), new("3f6f94"), new("c79a35") }[id % 4], 0.5f, 0.2f); var cover = Paint(canvas[id % canvas.Length], 0.95f); var glass = Paint(new("10181e"), 0.1f, 0.3f);
            Box(body, dark, 2.2f, 0.4f, 9, 0, 1.0f, 0); Box(body, cab, 2.5f, 1.3f, 2.1f, 0, 1.75f, -3.5f); Box(body, cab, 2.4f, 0.95f, 1.6f, 0, 2.8f, -3.25f); Box(body, glass, 2.2f, 0.75f, 0.1f, 0, 2.85f, -4.08f, 14); Box(body, glass, 2.46f, 0.6f, 0.9f, 0, 2.9f, -3.2f); Box(body, dark, 2.3f, 0.5f, 0.2f, 0, 1.35f, -4.6f);
            Box(body, cab, 2.6f, 0.9f, 6.2f, 0, 1.65f, 1.3f);
            // Canvas over hoops: a half round roof.
            Box(body, cover, 2.6f, 1.1f, 6.2f, 0, 2.6f, 1.3f); var roof = new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 1.3f, BottomRadius = 1.3f, Height = 6.2f, RadialSegments = 18 }, MaterialOverride = cover, Position = new(0, 3.1f, 1.3f), RotationDegrees = new(90, 0, 0), Scale = new(1, 1, 0.75f) }; body.AddChild(roof);
            for (int i = 0; i < 4; i++) Box(body, dark, 2.68f, 0.9f, 0.08f, 0, 2.6f, -1.2f + i * 1.7f);
            Wheels(1.2f, 0.62f, -3.3f, 1.9f, 3.4f);
        }
        else if (kind == Kind.Car)
        {
            var steel = Paint(new("6a4038"), 0.6f, 0.35f);
            Box(body, steel, 2.7f, 1.0f, 6.4f, 0, 1.45f, 0); Box(body, steel, 2.3f, 0.6f, 4.6f, 0, 2.2f, 0.3f); Box(body, steel, 2.4f, 0.12f, 1.7f, 0, 1.95f, -2.7f, -24); Wheels(1.3f, 0.7f, -2.3f, -0.4f, 1.9f);
            gun = new Node3D { Position = new(0, 2.6f, 0.4f) }; body.AddChild(gun); Box(gun, steel, 1.7f, 0.7f, 1.9f, 0, 0.3f, 0); Box(gun, dark, 0.2f, 0.2f, 2.8f, -0.3f, 0.4f, -2); Box(gun, dark, 0.2f, 0.2f, 2.8f, 0.3f, 0.4f, -2);
        }
        else
        {
            var own = new Dictionary<string, StandardMaterial3D>(); var small = Vector3.One * 0.55f;
            foreach (string part in new[] { "flak", "flak-turret" }) { var node = Models.Part("ground", part, own); node.Position = Vector3.Zero; node.Scale = small; body.AddChild(node); if (part != "flak") gun = node; }
            paint.AddRange(own.Values);
        }
    }

    public void Place(Fighter f, Vec at, double time, float dt, Vec eye)
    {
        var way = f.Jet.Rot.Nose; double rise = (Land.Height(at.X + way.X * 4, at.Z + way.Z * 4) - Land.Height(at.X - way.X * 4, at.Z - way.Z * 4)) / 8;
        Position = Space.At(at with { Y = at.Y - 2 }); float turn = Mathf.Atan2(-(float)way.X, -(float)way.Z);
        lean = Mathf.Lerp(lean, (float)Math.Atan(rise), Math.Min(1, dt * 6 + 0.02f)); Rotation = new(lean, turn, dead ? 0.12f : 0);
        // Seen from far off it grows a little, so that it doesn't shrink to nothing.
        Scale = Vector3.One * (float)M.Clamp((at - eye).Length / 700, 1.15, 2.6);
        if (dead) return;
        if (gun != null) { var to = f.Target is { } t ? t.Jet.Pos - at : way * 100; gun.Rotation = new(0, Mathf.Atan2(-(float)to.X, -(float)to.Z) - turn, 0); }
    }
    public void Char() { dead = true; foreach (var m in paint) m.AlbedoColor *= 0.12f; foreach (var w in wheels) w.Visible = false; if (gun != null) gun.RotationDegrees = new(-12, 40, 8); body.Position = new(0, -0.5f, 0); }
}
