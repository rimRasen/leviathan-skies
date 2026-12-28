using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>How one time of day looks. Only dawn is here so far: the DROVER flies at dawn.</summary>
public sealed record Look
{
    /// <summary>Where the light comes from, in degrees: 0 is north, 90 is east.</summary>
    public required float From { get; init; }
    public required float Height { get; init; }
    public required Color Light { get; init; }
    public required float Power { get; init; }
    public required Color Horizon { get; init; }
    public required Color Zenith { get; init; }
    public required Color Glow { get; init; }
    public required Color Veil { get; init; }
    public required Color Disc { get; init; }
    public required Color Sea { get; init; }
    public required Color CloudSky { get; init; }
    public required Color CloudGround { get; init; }
    /// <summary>Haze thickness, and how narrow and strong its glow round the sun is.</summary>
    public required Vector3 Haze { get; init; }
    public required float Cover { get; init; }

    public Vector3 Sun
    {
        get
        {
            float a = Mathf.DegToRad(From), h = Mathf.DegToRad(Height);
            return new(Mathf.Sin(a) * Mathf.Cos(h), Mathf.Sin(h), -Mathf.Cos(a) * Mathf.Cos(h));
        }
    }

    public static readonly Look Dawn = new()
    {
        From = 52, Height = 13, Light = new("ffc48e"), Power = 2.6f, Horizon = new("d3bcc2"), Zenith = new("3f6fb2"), Glow = new("ffcb8a"), Veil = new("ffdccb"), Disc = new("fff0d0"),
        Sea = new("12303c"), CloudSky = new("9fb2dc"), CloudGround = new("8a7f92"), Haze = new(0.75f, 3, 0.75f), Cover = 0.6f,
    };

    public static Vector3 Linear(Color c, float scale = 1) { c = c.SrgbToLinear(); return new Vector3(c.R, c.G, c.B) * scale; }

    /// <summary>Hands this look to every shader.</summary>
    public void Apply()
    {
        RenderingServer.GlobalShaderParameterSet("sun_dir", Sun);
        RenderingServer.GlobalShaderParameterSet("haze_horizon", Linear(Horizon));
        RenderingServer.GlobalShaderParameterSet("haze_glow", Linear(Glow, 1.25f));
        RenderingServer.GlobalShaderParameterSet("haze_how", Haze);
    }
}
