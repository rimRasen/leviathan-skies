using System;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>
/// Pictures of the land that the graphics card works out itself: for each ground tile, which way the surface leans (finer than the
/// tile's own triangles), and for the whole map, where mountains block the sun and how much sky each place sees.
/// </summary>
public sealed class LandMap
{
    private const int Edge = 4, Whole = 2048;
    // Test pictures are made without a graphics card, where this is slow: FAST=1 halves it.
    private static readonly int Tile = OS.GetEnvironment("FAST") == "1" ? 128 : 256;
    private const double Span = 82000;
    private readonly RenderingDevice rd = RenderingServer.GetRenderingDevice();
    private readonly Rid drawShader, leanShader, shineShader, draw, lean, shine, work, height, light, sampler;
    /// <summary>Whole map: sun and open sky.</summary>
    public readonly Texture2Drd Light;

    public LandMap()
    {
        (drawShader, draw) = Load("land_height"); (leanShader, lean) = Load("land_lean"); (shineShader, shine) = Load("land_shine");
        work = Picture(Tile + Edge * 2, RenderingDevice.DataFormat.R32G32Sfloat); height = Picture(Whole, RenderingDevice.DataFormat.R32G32Sfloat); light = Picture(Whole, RenderingDevice.DataFormat.R8G8B8A8Unorm);
        Draw(height, Whole, -Span / 2, -Span / 2, Span, 4);
        sampler = rd.SamplerCreate(new RDSamplerState { MagFilter = RenderingDevice.SamplerFilter.Linear, MinFilter = RenderingDevice.SamplerFilter.Linear });
        Light = new Texture2Drd { TextureRdRid = light };
    }
    /// <summary>Works out again where mountains stand in the sun's way.</summary>
    public void Relight(Vector3 sun)
    {
        var heights = new RDUniform { UniformType = RenderingDevice.UniformType.SamplerWithTexture, Binding = 1 }; heights.AddId(sampler); heights.AddId(height);
        Run(shine, shineShader, [Out(light), heights], Bytes(sun.X, sun.Y, sun.Z, (float)Span), Whole);
    }
    private (Rid, Rid) Load(string name) { var shader = rd.ShaderCreateFromSpirV(GD.Load<RDShaderFile>($"res://shaders/{name}.glsl").GetSpirV()); return (shader, rd.ComputePipelineCreate(shader)); }
    private Rid Picture(int size, RenderingDevice.DataFormat format) => rd.TextureCreate(new RDTextureFormat
    {
        Width = (uint)size, Height = (uint)size, Format = format,
        UsageBits = RenderingDevice.TextureUsageBits.StorageBit | RenderingDevice.TextureUsageBits.SamplingBit | RenderingDevice.TextureUsageBits.CanCopyFromBit,
    }, new RDTextureView());
    private static RDUniform Out(Rid picture, int binding = 0) { var u = new RDUniform { UniformType = RenderingDevice.UniformType.Image, Binding = binding }; u.AddId(picture); return u; }
    private static byte[] Bytes(params float[] v) { var b = new byte[v.Length * 4]; Buffer.BlockCopy(v, 0, b, 0, b.Length); return b; }

    private void Run(Rid pipeline, Rid shader, Godot.Collections.Array<RDUniform> uniforms, byte[] ask, int size)
    {
        var set = rd.UniformSetCreate(uniforms, shader, 0); var list = rd.ComputeListBegin(); uint groups = (uint)(size + 7) / 8;
        rd.ComputeListBindComputePipeline(list, pipeline); rd.ComputeListBindUniformSet(list, set, 0);
        rd.ComputeListSetPushConstant(list, ask, (uint)ask.Length); rd.ComputeListDispatch(list, groups, groups, 1); rd.ComputeListEnd();
        rd.FreeRid(set);
    }
    private void Draw(Rid to, int size, double x, double z, double span, int fine)
    {
        var ask = Bytes((float)x, (float)z, (float)span, 0); BitConverter.TryWriteBytes(ask.AsSpan(12), fine);
        Run(draw, drawShader, [Out(to)], ask, size);
    }

    /// <summary>Red and green: lean. Blue: valley to ridge. Alpha: bulge to hollow.</summary>
    public Texture2Drd Lean(double x, double z, double size)
    {
        double step = size / Tile;
        Draw(work, Tile + Edge * 2, x - size / 2 - Edge * step, z - size / 2 - Edge * step, step * (Tile + Edge * 2), size <= 1024 ? 7 : size <= 4096 ? 6 : 5);
        var o = Picture(Tile, RenderingDevice.DataFormat.R8G8B8A8Unorm); var ask = Bytes((float)step, 0, 0, 0); BitConverter.TryWriteBytes(ask.AsSpan(4), Edge);
        Run(lean, leanShader, [Out(o), Out(work, 1)], ask, Tile);
        return new Texture2Drd { TextureRdRid = o };
    }
    public void Forget(Texture2Drd t) { var rid = t.TextureRdRid; t.TextureRdRid = default; rd.FreeRid(rid); }

    /// <summary>Largest difference in metres between this land and the one you crash into, over a small area.</summary>
    public double Check(double x, double z, double size = 4000)
    {
        int n = Tile + Edge * 2; Draw(work, n, x, z, size, 4);
        var b = rd.TextureGetData(work, 0); double worst = 0;
        for (int j = 0; j < n; j += 7) for (int i = 0; i < n; i += 7) worst = Math.Max(worst, Math.Abs(BitConverter.ToSingle(b, (j * n + i) * 8) - Land.Height(x + (i + 0.5) / n * size, z + (j + 0.5) / n * size)));
        return worst;
    }
}
