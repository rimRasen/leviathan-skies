using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>
/// The rules use double precision and real map positions. The graphics card has only single precision, so the scene is drawn relative
/// to a movable origin near the camera. Everything that is placed goes through here.
/// </summary>
public static class Space
{
    private const double Snap = 2048, Far = 6000;
    public static Vec Origin { get; private set; } = Vec.Zero;
    /// <summary>Goes up each time the origin moves, so that things that stand still know to place themselves again.</summary>
    public static int Moves { get; private set; }

    /// <summary>Call once a frame, before anything is placed.</summary>
    public static void Follow(Vec eye)
    {
        Vec off = eye - Origin;
        if (System.Math.Max(System.Math.Abs(off.X), System.Math.Abs(off.Z)) < Far && Moves > 0) return;
        Origin = new(System.Math.Round(eye.X / Snap) * Snap, 0, System.Math.Round(eye.Z / Snap) * Snap);
        Moves++;
        RenderingServer.GlobalShaderParameterSet("origin", Origin.V3());
    }
    /// <summary>A place on the map, in the scene.</summary>
    public static Vector3 At(Vec p) => (p - Origin).V3();
    /// <summary>A place in the scene, on the map.</summary>
    public static Vec Map(Vector3 p) => new Vec(p.X, p.Y, p.Z) + Origin;

    /// <summary>A direction or offset: not moved.</summary>
    public static Vector3 V3(this Vec v) => new((float)v.X, (float)v.Y, (float)v.Z);
    public static Vec ToVec(this Vector3 v) => new(v.X, v.Y, v.Z);
    public static Quaternion Godot(this Quat q) => new Quaternion((float)q.X, (float)q.Y, (float)q.Z, (float)q.W).Normalized();
}
