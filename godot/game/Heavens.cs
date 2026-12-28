using System.Collections.Generic;
using Godot;
using Leviathan.Sim;
using Sky = Godot.Sky;

namespace Leviathan.Game;

/// <summary>Sky, sun, sea, clouds and weather. `Look` is what it is showing; `Turn` changes it slowly.</summary>
public sealed partial class Heavens : Node3D
{
    private readonly ShaderMaterial sky, water;
    private readonly MeshInstance3D sea; private readonly LandMap land;
    private Look from = Look.Noon, to = Look.Noon; private double turning, turned; private Vector3 lit;
    public readonly DirectionalLight3D Sun;
    public readonly Environment Air;
    public readonly CloudPass Clouds = new();
    public Look Look { get; private set; } = Look.Noon;

    public Heavens(LandMap land)
    {
        this.land = land;
        sky = new() { Shader = GD.Load<Shader>("res://shaders/sky.gdshader") }; sky.SetShaderParameter("noise", Pictures.Noise);
        Air = new Environment
        {
            BackgroundMode = Environment.BGMode.Sky, Sky = new Sky { SkyMaterial = sky, RadianceSize = Sky.RadianceSizeEnum.Size256, ProcessMode = Sky.ProcessModeEnum.Quality },
            AmbientLightSource = Environment.AmbientSource.Sky, AmbientLightEnergy = 1.05f, ReflectedLightSource = Environment.ReflectionSource.Sky,
            TonemapMode = Environment.ToneMapper.Agx, TonemapWhite = 8,
            SsaoEnabled = true, SsaoRadius = 6, SsaoIntensity = 2, SsaoPower = 1.4f,
            GlowEnabled = true, GlowIntensity = 0.5f, GlowBloom = 0.015f, GlowHdrThreshold = 1.8f, GlowBlendMode = Environment.GlowBlendModeEnum.Additive,
            AdjustmentEnabled = true,
        };
        AddChild(new WorldEnvironment { Environment = Air, Compositor = new Compositor { CompositorEffects = [Clouds] } });
        void Hand() { RenderingServer.GlobalShaderParameterSet("cloud_front", Clouds.Front); RenderingServer.GlobalShaderParameterSet("cloud_where", Clouds.Where); }
        Hand(); Clouds.Changed += Hand;
        Sun = new DirectionalLight3D
        {
            LightAngularDistance = 0.5f, ShadowEnabled = true, DirectionalShadowMode = DirectionalLight3D.ShadowMode.Parallel4Splits,
            DirectionalShadowMaxDistance = 5000, DirectionalShadowSplit1 = 0.012f, DirectionalShadowSplit2 = 0.07f, DirectionalShadowSplit3 = 0.3f, DirectionalShadowFadeStart = 0.85f, DirectionalShadowBlendSplits = true,
            ShadowBias = 0.06f, ShadowNormalBias = 1.2f, SkyMode = DirectionalLight3D.SkyModeEnum.LightOnly,
        };
        AddChild(Sun);

        water = new() { Shader = GD.Load<Shader>("res://shaders/sea.gdshader") };
        water.SetShaderParameter("noise", Pictures.Noise); water.SetShaderParameter("height_map", land.Height);
        sea = new() { Mesh = new PlaneMesh { Size = new(90000, 90000), SubdivideWidth = 40, SubdivideDepth = 40 }, MaterialOverride = water, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
        AddChild(sea);
    }

    /// <summary>Changes the sky at once.</summary>
    public void Show(Look look) { from = to = look; turning = 0; Apply(look); }
    /// <summary>Changes the sky over so many seconds.</summary>
    public void Turn(Look look, double seconds) { if (look == to) return; from = Look; to = look; turning = seconds; turned = 0; }

    private void Apply(Look look)
    {
        Look = look; look.Apply(); Clouds.Look = look;
        sky.SetShaderParameter("zenith", look.Zenith); sky.SetShaderParameter("veil", look.Veil); sky.SetShaderParameter("disc", look.Disc); sky.SetShaderParameter("cover", look.Cover);
        sky.SetShaderParameter("deck", look.Deck); sky.SetShaderParameter("stars", look.Stars); sky.SetShaderParameter("power", look.Sky); sky.SetShaderParameter("size", look.Size);
        water.SetShaderParameter("deep", look.Sea);
        Air.TonemapExposure = look.Exposure; Air.AdjustmentContrast = look.Contrast; Air.AdjustmentSaturation = look.Saturation;
        Sun.LightColor = look.Light; Sun.LightEnergy = look.Power; Sun.LookAtFromPosition(look.Sun * 100, Vector3.Zero, Vector3.Up);
        // The map of mountain shadows is worked out again only when the sun has moved far enough to see.
        if (look.Sun.Dot(lit) < 0.99995f) { lit = look.Sun; land.Relight(lit); }
    }

    public void Update(Vec eye, Vector3 at, double dt, Boss? hull, Vec hullAt)
    {
        if (turning > 0) { turned += dt; float t = (float)M.Smooth(0, 1, turned / turning); Apply(t >= 1 ? to : Look.Mix(from, to, t)); if (t >= 1) turning = 0; }
        bool shades = hull is { Gone: false, Falling: false }; var mid = Space.At(hullAt); var turn = shades ? hull!.Rot.Inverse.Godot() : Quaternion.Identity;
        RenderingServer.GlobalShaderParameterSet("hull_at", new Vector4(mid.X, mid.Y, mid.Z, shades ? 1 : 0)); RenderingServer.GlobalShaderParameterSet("hull_turn", new Vector4(turn.X, turn.Y, turn.Z, turn.W));
        Clouds.Eye = eye; Clouds.Hull = hull; Clouds.HullAt = hullAt;
        sea.Position = new(at.X, 0, at.Z);
    }
}
