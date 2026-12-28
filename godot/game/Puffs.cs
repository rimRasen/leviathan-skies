using System;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Smoke, fire and sparks: one pool of soft balls, drawn in one go, furthest first. Positions are map positions, so they stay put when the scene's origin moves.</summary>
public sealed partial class Puffs : MultiMeshInstance3D
{
    public static readonly Color White = new("e9ebee"), Dark = new("2b2928"), Smoke = new("8b8784"), Fire = new("ff7a1f"), Hot = new("ffdf9a"), Gold = new("ffc83d"), Vapour = new("ffffff"), Dust = new("a8977a");
    private const int Most = 5000, Stride = 20; // numbers per puff: place, colour, custom
    private struct Puff { public Vec At, Vel; public double Age, Life, From, To; public Color A, B; public float Turn, Strength, FireA, FireB, Slow; public bool On; }

    private readonly Puff[] list = new Puff[Most];
    private readonly float[] buffer = new float[Most * Stride]; private readonly double[] away = new double[Most]; private readonly int[] order = new int[Most];
    private int next;
    private static float Glow(Color c) => c == Fire || c == Hot || c == Gold ? 1 : 0;

    private readonly ShaderMaterial m;
    public void Show(Look look) { m.SetShaderParameter("sun_light", Look.Linear(look.Light, look.Power)); m.SetShaderParameter("sky_light", Look.Linear(look.CloudSky, 0.8f * look.Sky)); }

    public Puffs()
    {
        m = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/smoke.gdshader"), RenderPriority = 2 }; // after the clouds
        m.SetShaderParameter("noise", Pictures.Noise);
        Multimesh = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, UseColors = true, UseCustomData = true, Mesh = new QuadMesh { Size = new(2, 2) }, InstanceCount = Most, VisibleInstanceCount = 0 };
        MaterialOverride = m; CastShadow = ShadowCastingSetting.Off; Layers = 2; /* scorch marks only paint layer 1 */ CustomAabb = new Aabb(new(-1e6f, -1e6f, -1e6f), new(2e6f, 2e6f, 2e6f));
    }
    /// <summary>`strength`: how solid or bright. `slow`: how quickly the air stops it.</summary>
    public void Add(Vec at, Vec vel, double life, double from, double to, Color a, Color b, float strength = 1, float slow = 1.5f)
    {
        list[next] = new() { At = at, Vel = vel, Life = life, From = from, To = to, A = a.SrgbToLinear(), B = b.SrgbToLinear(), FireA = Glow(a), FireB = Glow(b), Turn = GD.Randf() * Mathf.Tau, Strength = strength, Slow = slow, On = true };
        next = (next + 1) % Most;
    }
    public void Clear() => Array.Clear(list);

    public void Update(double dt, Vec eye)
    {
        int n = 0;
        for (int i = 0; i < Most; i++)
        {
            ref var p = ref list[i];
            if (!p.On) continue;
            if ((p.Age += dt) >= p.Life) { p.On = false; continue; }
            p.Vel *= Math.Exp(-dt * p.Slow); p.At += p.Vel * dt;
            order[n] = i; away[n++] = -(p.At - eye).Length;
        }
        Array.Sort(away, order, 0, n);
        for (int k = 0; k < n; k++)
        {
            ref var p = ref list[order[k]];
            float t = (float)(p.Age / p.Life), mix = Math.Min(1, t * 2.5f), glow = Mathf.Lerp(p.FireA, p.FireB, mix); double far = -away[k];
            float size = (float)Math.Max((p.From + (p.To - p.From) * Math.Sqrt(t)) * 1.7, far * 0.0012);
            // Thins out with age, and never blinds the player by passing close to the camera.
            float solid = p.Strength * Mathf.Lerp(0.8f, 1, glow) * (1 - t) * (float)Math.Min(1, far / (size * 5));
            var at = Space.At(p.At); var c = p.A.Lerp(p.B, mix); int o = k * Stride;
            buffer[o] = size; buffer[o + 1] = buffer[o + 2] = 0; buffer[o + 3] = at.X; buffer[o + 4] = 0; buffer[o + 5] = size; buffer[o + 6] = 0; buffer[o + 7] = at.Y; buffer[o + 8] = buffer[o + 9] = 0; buffer[o + 10] = size; buffer[o + 11] = at.Z;
            buffer[o + 12] = c.R; buffer[o + 13] = c.G; buffer[o + 14] = c.B; buffer[o + 15] = Math.Min(1, solid);
            buffer[o + 16] = glow; buffer[o + 17] = p.Turn; buffer[o + 18] = 7 * Math.Min(1, p.Strength) * (1 - 0.6f * t); buffer[o + 19] = 0;
        }
        Multimesh.VisibleInstanceCount = n;
        if (n > 0) Multimesh.Buffer = buffer;
    }
}
