using System;
using System.Collections.Generic;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>
/// The air: clouds, haze, sunbeams and curtains of rain, laid over the finished solid scene in three steps on the graphics card.
/// Clouds are worked out at half size, blended with the frames before, and put together with the scene at full size.
/// Smoke and flames are drawn afterwards and ask `Front` and `Where` how much cloud stands before them.
/// </summary>
public sealed partial class CloudPass : CompositorEffect
{
    /// <summary>An explosion or bolt that lights the clouds. Place on the map.</summary>
    public readonly record struct Lamp(Vec At, float Reach, Vector3 Light);

    // Set each frame by Heavens.
    public Vec Eye; public Look Look = Look.Noon; public int Steps = 80; public float Near = 1, FarEnd = 60000; public Boss? Hull; public Vec HullAt; public float Flash;
    public readonly List<Lamp> Lamps = [];
    /// <summary>Cloud light and what shows through it; and distances. For shaders that draw see-through things.</summary>
    public Texture2Drd Front { get; private set; } = new(); public Texture2Drd Where { get; private set; } = new();
    /// <summary>The two pictures above were made anew, because the window changed size.</summary>
    public event Action? Changed;

    private const int Numbers = 32 + 4 * 15 + 4 * 16;
    private readonly RenderingDevice rd = RenderingServer.GetRenderingDevice();
    private readonly Rid marchShader, settleShader, layShader, march, settle, lay, data, sharp, smooth, round, blank;
    private Rid front, where; private Rid frontNow, whereNow, frontWas, whereWas; private Vector2I size; private int frame; private bool known;
    private Vec eyeWas; private Projection viewWas; private Basis turnWas = Basis.Identity; private readonly float[] numbers = new float[Numbers]; private readonly byte[] bytes = new byte[Numbers * 4]; private int at;

    public CloudPass()
    {
        EffectCallbackType = EffectCallbackTypeEnum.PostSky; AccessResolvedDepth = true; AccessResolvedColor = true;
        (marchShader, march) = Load("cloud_march"); (settleShader, settle) = Load("cloud_settle"); (layShader, lay) = Load("cloud_lay");
        data = rd.UniformBufferCreate(Numbers * 4);
        sharp = Sampler(RenderingDevice.SamplerFilter.Nearest, RenderingDevice.SamplerRepeatMode.ClampToEdge); smooth = Sampler(RenderingDevice.SamplerFilter.Linear, RenderingDevice.SamplerRepeatMode.ClampToEdge); round = Sampler(RenderingDevice.SamplerFilter.Linear, RenderingDevice.SamplerRepeatMode.Repeat);
        blank = Picture(new(1, 1)); rd.TextureClear(blank, new(0, 0, 0, 1), 0, 1, 0, 1); Front.TextureRdRid = blank; Where.TextureRdRid = blank;
    }
    private (Rid, Rid) Load(string name) { var shader = rd.ShaderCreateFromSpirV(GD.Load<RDShaderFile>($"res://shaders/{name}.glsl").GetSpirV()); return (shader, rd.ComputePipelineCreate(shader)); }
    private Rid Sampler(RenderingDevice.SamplerFilter f, RenderingDevice.SamplerRepeatMode r) => rd.SamplerCreate(new RDSamplerState { MagFilter = f, MinFilter = f, MipFilter = f, RepeatU = r, RepeatV = r, RepeatW = r, MaxLod = 16 });
    private Rid Picture(Vector2I s) => rd.TextureCreate(new RDTextureFormat
    {
        Width = (uint)s.X, Height = (uint)s.Y, Format = RenderingDevice.DataFormat.R16G16B16A16Sfloat,
        UsageBits = RenderingDevice.TextureUsageBits.StorageBit | RenderingDevice.TextureUsageBits.SamplingBit | RenderingDevice.TextureUsageBits.CanCopyToBit | RenderingDevice.TextureUsageBits.CanCopyFromBit,
    }, new RDTextureView());
    private static RDUniform Read(int binding, Rid sampler, Rid picture) { var u = new RDUniform { UniformType = RenderingDevice.UniformType.SamplerWithTexture, Binding = binding }; u.AddId(sampler); u.AddId(picture); return u; }
    private static RDUniform Write(int binding, Rid picture) { var u = new RDUniform { UniformType = RenderingDevice.UniformType.Image, Binding = binding }; u.AddId(picture); return u; }
    private RDUniform Data() { var u = new RDUniform { UniformType = RenderingDevice.UniformType.UniformBuffer, Binding = 0 }; u.AddId(data); return u; }

    private void Resize(Vector2I to)
    {
        Rid[] old = size == Vector2I.Zero ? [] : [front, where, frontNow, whereNow, frontWas, whereWas];
        size = to; front = Picture(to); where = Picture(to); frontNow = Picture(to); whereNow = Picture(to); frontWas = Picture(to); whereWas = Picture(to); known = false;
        // Not in the middle of drawing: materials that still use the old pictures must hear of the new ones first.
        Callable.From(() => { Front = new() { TextureRdRid = frontNow }; Where = new() { TextureRdRid = whereNow }; Changed?.Invoke(); foreach (var t in old) rd.FreeRid(t); }).CallDeferred();
    }
    private void Run(Rid pipeline, Rid shader, Vector2I over, params RDUniform[] uniforms)
    {
        var set = UniformSetCacheRD.GetCache(shader, 0, [.. uniforms]); var list = rd.ComputeListBegin();
        rd.ComputeListBindComputePipeline(list, pipeline); rd.ComputeListBindUniformSet(list, set, 0); rd.ComputeListDispatch(list, (uint)(over.X + 7) / 8, (uint)(over.Y + 7) / 8, 1); rd.ComputeListEnd();
    }
    private void Put(float a, float b, float c, float d) { numbers[at++] = a; numbers[at++] = b; numbers[at++] = c; numbers[at++] = d; }
    private void Put(Vector3 v, float w = 0) => Put(v.X, v.Y, v.Z, w);

    public override void _RenderCallback(int type, RenderData render)
    {
        if (render.GetRenderSceneBuffers() is not RenderSceneBuffersRD buffers || render.GetRenderSceneData() is not { } scene) return;
        var whole = buffers.GetInternalSize(); if (whole.X < 2 || whole.Y < 2) return;
        var small = new Vector2I((whole.X + 1) / 2, (whole.Y + 1) / 2); if (small != size) Resize(small);
        var turn = scene.GetCamTransform().Basis.Orthonormalized(); var lens = scene.GetCamProjection(); var l = Look; frame++;
        float wide = 1 / lens.X.X, high = 1 / Math.Abs(lens.Y.Y); Vec moved = Eye - eyeWas; if (moved.Length > 400) known = false; // jumped somewhere else

        at = 0;
        Put(turn.X); Put(turn.Y); Put(turn.Z); Put(0, 0, 0, 1);
        var was = viewWas * new Projection(new Transform3D(turnWas.Transposed(), Vector3.Zero));
        foreach (var c in new[] { was.X, was.Y, was.Z, was.W }) Put(c.X, c.Y, c.Z, c.W);
        Put(wide, high, Near, FarEnd); Put(Eye.V3(), frame % 64); Put(moved.V3(), known ? 1 : 0);
        Put(l.Sun, 0.62f); Put(Look.Linear(l.Horizon, l.Sky)); Put(Look.Linear(l.Glow, 1.25f * l.Sky)); Put(l.Haze, l.Rain);
        Put(Look.Linear(l.Light, l.Power * 1.45f)); Put(Look.Linear(l.CloudSky, 0.72f * l.Sky)); Put(Look.Linear(l.CloudGround, 0.5f * l.Sky));
        Put(Pictures.CloudFrom, Pictures.GapScale); Put(Pictures.CloudSize, Steps);
        if (Hull is { Gone: false } h) { var q = h.Rot.Inverse.Godot(); Put((HullAt - Eye).V3(), 1); Put(q.X, q.Y, q.Z, q.W); Put(120, 95, 520, Flash); } else { Put(0, 0, 0, 0); Put(0, 0, 0, 1); Put(1, 1, 1, Flash); }
        for (int i = 0; i < 8; i++) if (i < Lamps.Count) Put((Lamps[i].At - Eye).V3(), Lamps[i].Reach); else Put(0, 0, 0, 0);
        for (int i = 0; i < 8; i++) if (i < Lamps.Count) Put(Lamps[i].Light); else Put(0, 0, 0, 0);
        Buffer.BlockCopy(numbers, 0, bytes, 0, bytes.Length); rd.BufferUpdate(data, 0, (uint)bytes.Length, bytes);

        Rid depth = buffers.GetDepthLayer(0), colour = buffers.GetColorLayer(0);
        rd.CaptureTimestamp("> Clouds");
        Run(march, marchShader, small, Data(), Read(1, sharp, depth), Read(2, smooth, Pictures.CloudField.Rd()), Read(3, smooth, Pictures.CloudGap.Rd()), Read(4, round, Pictures.CloudDetail.Rd()), Read(5, smooth, Pictures.CloudShadow.Rd()), Write(6, front), Write(7, where));
        Run(settle, settleShader, small, Data(), Read(1, sharp, front), Read(2, sharp, where), Read(3, smooth, frontWas), Read(4, smooth, whereWas), Write(5, frontNow), Write(6, whereNow));
        Run(lay, layShader, whole, Data(), Read(1, sharp, depth), Read(2, sharp, frontNow), Read(3, sharp, whereNow), Write(4, colour));
        
        var all = new Vector3(small.X, small.Y, 1); rd.TextureCopy(frontNow, frontWas, Vector3.Zero, Vector3.Zero, all, 0, 0, 0, 0); rd.TextureCopy(whereNow, whereWas, Vector3.Zero, Vector3.Zero, all, 0, 0, 0, 0);
        eyeWas = Eye; viewWas = lens; turnWas = turn; known = true;
    }
}

public static class CardPictures
{
    /// <summary>The picture itself on the graphics card, for our own steps there.</summary>
    public static Rid Rd(this Texture t) => RenderingServer.TextureGetRdTexture(t.GetRid());
}
