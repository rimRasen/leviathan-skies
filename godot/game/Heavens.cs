using Godot;

namespace Leviathan.Game;

/// <summary>Sky, sun, sea and clouds.</summary>
public sealed partial class Heavens : Node3D
{
    private readonly ShaderMaterial clouds = new() { Shader = GD.Load<Shader>("res://shaders/clouds.gdshader"), RenderPriority = 1 };
    private readonly MeshInstance3D sea;
    private int frame;
    public readonly DirectionalLight3D Sun;
    public readonly Environment Air;

    public Heavens(Look look)
    {
        look.Apply();
        var sky = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/sky.gdshader") };
        sky.SetShaderParameter("zenith", look.Zenith); sky.SetShaderParameter("veil", look.Veil); sky.SetShaderParameter("disc", look.Disc); sky.SetShaderParameter("cover", look.Cover); sky.SetShaderParameter("noise", Pictures.Noise);
        Air = new Environment
        {
            BackgroundMode = Environment.BGMode.Sky, Sky = new Sky { SkyMaterial = sky, RadianceSize = Sky.RadianceSizeEnum.Size256, ProcessMode = Sky.ProcessModeEnum.Quality },
            AmbientLightSource = Environment.AmbientSource.Sky, AmbientLightEnergy = 0.85f, ReflectedLightSource = Environment.ReflectionSource.Sky,
            TonemapMode = Environment.ToneMapper.Agx, TonemapExposure = 1.25f, TonemapWhite = 8,
            SsaoEnabled = true, SsaoRadius = 6, SsaoIntensity = 2, SsaoPower = 1.4f,
            GlowEnabled = true, GlowIntensity = 0.55f, GlowBloom = 0.02f, GlowHdrThreshold = 1.6f, GlowBlendMode = Environment.GlowBlendModeEnum.Additive,
            AdjustmentEnabled = true, AdjustmentContrast = 1.08f, AdjustmentSaturation = 1.14f,
        };
        AddChild(new WorldEnvironment { Environment = Air });
        Sun = new DirectionalLight3D
        {
            LightColor = look.Light, LightEnergy = look.Power, LightAngularDistance = 0.5f, ShadowEnabled = true, DirectionalShadowMode = DirectionalLight3D.ShadowMode.Parallel4Splits,
            DirectionalShadowMaxDistance = 5000, DirectionalShadowSplit1 = 0.012f, DirectionalShadowSplit2 = 0.07f, DirectionalShadowSplit3 = 0.3f, DirectionalShadowFadeStart = 0.85f, DirectionalShadowBlendSplits = true,
            ShadowBias = 0.06f, ShadowNormalBias = 1.2f, SkyMode = DirectionalLight3D.SkyModeEnum.LightOnly,
        };
        AddChild(Sun);
        Sun.LookAtFromPosition(look.Sun * 100, Vector3.Zero, Vector3.Up);

        clouds.SetShaderParameter("field", Pictures.CloudField); clouds.SetShaderParameter("gap", Pictures.CloudGap); clouds.SetShaderParameter("detail", Pictures.CloudDetail);
        clouds.SetShaderParameter("box_from", Pictures.CloudFrom); clouds.SetShaderParameter("box_size", Pictures.CloudSize); clouds.SetShaderParameter("gap_scale", Pictures.GapScale);
        clouds.SetShaderParameter("sun_light", Look.Linear(look.Light, look.Power * 1.9f)); clouds.SetShaderParameter("sky_light", Look.Linear(look.CloudSky, 0.62f)); clouds.SetShaderParameter("ground_light", Look.Linear(look.CloudGround, 0.42f));
        AddChild(new MeshInstance3D { Mesh = new QuadMesh { Size = new(2, 2) }, MaterialOverride = clouds, ExtraCullMargin = 16384, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, CustomAabb = new Aabb(new(-1e6f, -1e6f, -1e6f), new(2e6f, 2e6f, 2e6f)) });

        var water = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/sea.gdshader") };
        water.SetShaderParameter("noise", Pictures.Noise); water.SetShaderParameter("deep", look.Sea);
        sea = new() { Mesh = new PlaneMesh { Size = new(90000, 90000), SubdivideWidth = 40, SubdivideDepth = 40 }, MaterialOverride = water, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
        AddChild(sea);
    }
    /// <summary>How many steps each ray takes through the clouds.</summary>
    public int Steps { set => clouds.SetShaderParameter("steps", value); }

    public void Update(Vector3 eye)
    {
        clouds.SetShaderParameter("frame", (float)(frame = (frame + 1) % 64));
        sea.Position = new(eye.X, 0, eye.Z);
    }
}
