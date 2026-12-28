using System;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Follows behind the jet, trailing its nose, or looks out from it.</summary>
public sealed class ChaseCamera(Camera3D camera, Settings settings)
{
    private const float Distance = 21, Height = 4.5f, Lag = 0.22f, FovSlow = 58, FovFast = 86;
    private Quaternion view = Quaternion.Identity; private float distance, speed, jolt, neckX, neckY; private bool fresh = true;
    /// <summary>Where the camera is, on the map.</summary>
    public Vec Eye { get; private set; }

    public void Reset() { fresh = true; jolt = 0; }
    /// <summary>Shake from an impact. 1 is a direct hit on you.</summary>
    public void Kick(float amount) => jolt = Math.Min(1.5f, Math.Max(jolt, amount));
    private static float Ease(float dt, float seconds) => (float)M.Ease(dt, seconds);
    private float Wide(double v) => Mathf.Lerp(FovSlow, FovFast, settings.SpeedView * (float)M.Smooth(120, 600, v));

    public void Update(Vec at, Quaternion rot, Jet jet, Vector2 look, double time, float dt, bool crashed, Vec? focus)
    {
        float t = (float)time; jolt *= 1 - Ease(dt, 0.16f);
        if (settings.NoseView && !crashed)
        {
            Eye = at + (rot * new Vector3(0, 0.6f, -9.5f)).ToVec(); float wantX = 0, wantY = 0;
            if (focus is { } f)
            {
                var d = rot.Inverse() * (f - Eye).V3(); // turns the head towards the target, as far as a neck goes
                wantX = Mathf.Clamp(Mathf.Atan2(d.Y, new Vector2(d.X, d.Z).Length()), -0.6f, 1.3f); wantY = Mathf.Clamp(Mathf.Atan2(-d.X, -d.Z), -2.5f, 2.5f);
            }
            wantX = Mathf.Clamp(wantX - look.Y * 1.1f, -0.9f, 1.4f); wantY -= look.X * 2.6f;
            float e = Ease(dt, focus != null ? 0.12f : 0.07f); neckX += (wantX - neckX) * e; neckY += (wantY - neckY) * e;
            view = rot; distance = Distance; speed = (float)jet.Speed;
            camera.Basis = new Basis(rot) * Basis.FromEuler(new(neckX, neckY, 0));
        }
        else
        {
            if (fresh) { view = rot; speed = (float)jet.Speed; distance = Distance; fresh = false; }
            // In a post-stall flip the camera holds still, so you see the jet turn over in front of you.
            if (focus == null) view = view.Slerp(rot, Ease(dt, Mathf.Lerp(Lag, 4, (float)M.Smooth(0, 0.5, jet.PostStall)))).Normalized();
            else if (!crashed && (focus.Value - at).Length > 1)
            {
                // Looks past the jet at the target, keeping the horizon the way the jet has it.
                Vector3 way = (focus.Value - at).V3().Normalized(), up = view * Vector3.Up;
                if (Math.Abs(way.Dot(up)) < 0.98f) view = view.Slerp(Basis.LookingAt(way, up).GetRotationQuaternion(), Ease(dt, 0.09f)).Normalized();
            }
            // Falls behind when speeding up, closes in when braking.
            speed += ((float)jet.Speed - speed) * Ease(dt, 0.6f);
            float push = crashed ? 110 : Mathf.Clamp(((float)jet.Speed - speed) * 0.16f, -5, 8);
            distance += (Distance + push - distance) * Ease(dt, crashed ? 0.35f : 0.15f);
            var q = view * Quaternion.FromEuler(new(-look.Y * 1.2f, -look.X * 2.6f, 0));
            camera.Quaternion = q.Normalized();
            Eye = at + (q * new Vector3(0, Height + (crashed ? distance * 0.25f : 0), distance)).ToVec();
            Eye = Eye with { Y = Math.Max(Eye.Y, Land.Surface(Eye.X, Eye.Z) + 3) };
        }
        double low = 1 - M.Smooth(20, 220, at.Y - Land.Surface(at.X, at.Z));
        float shake = crashed ? 0 : settings.Shake * (float)(0.013 * jolt + 0.0012 * M.Smooth(300, 600, jet.Speed) + 0.0016 * low * M.Smooth(150, 350, jet.Speed) + 0.004 * jet.HighG + 0.005 * jet.Stall);
        camera.RotateObjectLocal(Vector3.Right, shake * (Mathf.Sin(t * 47) + Mathf.Sin(t * 71.3f)));
        camera.RotateObjectLocal(Vector3.Up, shake * (Mathf.Sin(t * 53.7f) + Mathf.Sin(t * 83.1f)));
        camera.Fov = Wide(jet.Speed) - jolt * 3 * settings.Shake;
    }
    /// <summary>A slow look around something, for the start screen.</summary>
    public void Orbit(Vec middle, double time, double far, double high)
    {
        double a = time * 0.035 + 2.2; Eye = middle + new Vec(Math.Cos(a) * far, high, Math.Sin(a) * far); fresh = true;
        camera.Basis = Basis.LookingAt((middle - Eye).V3() - new Vector3((float)Math.Sin(a), 0, -(float)Math.Cos(a)) * (float)far * 0.28f, Vector3.Up); camera.Fov = 50;
    }
    /// <summary>Looks from one place at another, for pictures.</summary>
    public void Watch(Vec from, Vec to, float fov) { Eye = from; fresh = true; camera.Basis = Basis.LookingAt((to - from).V3(), Vector3.Up); camera.Fov = fov; }
    public void Place() => camera.Position = Space.At(Eye);
}
