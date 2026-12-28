using System;
using Godot;

namespace Leviathan.Game;

/// <summary>
/// Asks the graphics card for things. C# may throw away an object as soon as its last use has begun, even while Godot is still reading it,
/// and that brings the whole game down now and then. So every description handed over here is held on to until the call has returned.
/// </summary>
public static class Card
{
    public static Rid Picture(this RenderingDevice rd, Vector2I size, RenderingDevice.DataFormat format, RenderingDevice.TextureUsageBits more = 0)
    {
        var what = new RDTextureFormat
        {
            Width = (uint)size.X, Height = (uint)size.Y, Format = format,
            UsageBits = RenderingDevice.TextureUsageBits.StorageBit | RenderingDevice.TextureUsageBits.SamplingBit | RenderingDevice.TextureUsageBits.CanCopyFromBit | more,
        };
        var view = new RDTextureView(); var o = rd.TextureCreate(what, view); GC.KeepAlive(what); GC.KeepAlive(view); return o;
    }
    public static Rid Sampler(this RenderingDevice rd, RenderingDevice.SamplerFilter filter, RenderingDevice.SamplerRepeatMode repeat, float maxLod = 0)
    {
        var what = new RDSamplerState { MagFilter = filter, MinFilter = filter, MipFilter = filter, RepeatU = repeat, RepeatV = repeat, RepeatW = repeat, MaxLod = maxLod };
        var o = rd.SamplerCreate(what); GC.KeepAlive(what); return o;
    }
    public static (Rid Shader, Rid Pipeline) Load(this RenderingDevice rd, string name)
    {
        var file = GD.Load<RDShaderFile>($"res://shaders/{name}.glsl"); var code = file.GetSpirV(); var shader = rd.ShaderCreateFromSpirV(code); GC.KeepAlive(code); GC.KeepAlive(file);
        return (shader, rd.ComputePipelineCreate(shader));
    }
    public static RDUniform Uniform(RenderingDevice.UniformType type, int binding, params Rid[] ids) { var u = new RDUniform { UniformType = type, Binding = binding }; foreach (var id in ids) u.AddId(id); return u; }
    /// <summary>`cached`: Godot keeps the set and lets go of it when its pictures go.</summary>
    public static Rid Set(this RenderingDevice rd, Rid shader, bool cached, RDUniform[] uniforms)
    {
        var list = new Godot.Collections.Array<RDUniform>(); foreach (var u in uniforms) list.Add(u);
        var o = cached ? UniformSetCacheRD.GetCache(shader, 0, list) : rd.UniformSetCreate(list, shader, 0); GC.KeepAlive(uniforms); GC.KeepAlive(list); return o;
    }
}
