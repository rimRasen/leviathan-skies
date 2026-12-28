using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>How one kind of sky looks: where the light comes from, what colour everything takes on, and the weather. Any two can be mixed, so a sky can change during a mission.</summary>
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
    /// <summary>Haze: thickness, how narrow its glow round the sun is, and how strong.</summary>
    public required Vector3 Haze { get; init; }
    /// <summary>High thin cloud, 0 to 1.</summary>
    public required float Cover { get; init; }
    /// <summary>A closed grey ceiling far above, 0 to 1.</summary>
    public float Deck { get; init; }
    public float Stars { get; init; }
    /// <summary>Lights in windows and on jets, 0 by day to 1 at night.</summary>
    public float Lamps { get; init; }
    public float Rain { get; init; }
    /// <summary>How bright all sky light is, on the sky itself too.</summary>
    public float Sky { get; init; } = 1;
    public float Exposure { get; init; } = 1.2f;
    /// <summary>Size of the sun or moon in the sky. 0: hidden.</summary>
    public float Size { get; init; } = 1;
    public float Contrast { get; init; } = 1.12f;
    public float Saturation { get; init; } = 1.05f;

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
        From = 52, Height = 12, Light = new("ffbd85"), Power = 3.1f, Horizon = new("b9b4bd"), Zenith = new("2f5c9c"), Glow = new("ffc27c"), Veil = new("ffd9c0"), Disc = new("ffedc8"),
        Sea = new("0e2a36"), CloudSky = new("8ea6d2"), CloudGround = new("776f80"), Haze = new(0.8f, 5, 0.85f), Cover = 0.5f, Lamps = 0.35f,
    };
    public static readonly Look Noon = new()
    {
        From = 205, Height = 47, Light = new("fff1dc"), Power = 4.0f, Horizon = new("a3bcd8"), Zenith = new("1f4f96"), Glow = new("fff0d8"), Veil = new("f6f9ff"), Disc = new("fffbea"),
        Sea = new("0b3040"), CloudSky = new("a5bddd"), CloudGround = new("77796f"), Haze = new(0.62f, 8, 0.4f), Cover = 0.4f, Exposure = 0.95f, Contrast = 1.18f,
    };
    public static readonly Look Sunset = new()
    {
        From = 262, Height = 7, Light = new("ff8f47"), Power = 3.4f, Horizon = new("a98a92"), Zenith = new("27407a"), Glow = new("ff9a45"), Veil = new("ff9468"), Disc = new("ffe3a8"),
        Sea = new("101f33"), CloudSky = new("7a82b4"), CloudGround = new("5f5266"), Haze = new(0.85f, 4, 1.0f), Cover = 0.72f, Lamps = 0.6f, Stars = 0.05f, Size = 1.4f, Exposure = 1.25f, Saturation = 0.9f,
    };
    public static readonly Look Night = new()
    {
        From = 216, Height = 34, Light = new("a9c2f5"), Power = 0.42f, Horizon = new("33435f"), Zenith = new("0a1530"), Glow = new("6d86b4"), Veil = new("4a5b80"), Disc = new("eef2ff"),
        Sea = new("050c18"), CloudSky = new("3a4c74"), CloudGround = new("1a2233"), Haze = new(0.7f, 14, 0.35f), Cover = 0.3f, Lamps = 1, Stars = 1, Sky = 0.42f, Exposure = 2.3f, Size = 1.5f, Contrast = 1.06f, Saturation = 0.9f,
    };
    public static readonly Look Storm = new()
    {
        From = 200, Height = 52, Light = new("b7c6d4"), Power = 0.75f, Horizon = new("6f7d86"), Zenith = new("3c4852"), Glow = new("7f8d95"), Veil = new("6b7780"), Disc = new("8a969e"),
        Sea = new("101c22"), CloudSky = new("6d7d8b"), CloudGround = new("3c4244"), Haze = new(1.5f, 4, 0.15f), Cover = 0, Deck = 1, Lamps = 0.75f, Rain = 1, Sky = 0.8f, Exposure = 1.25f, Size = 0, Contrast = 1.14f, Saturation = 0.92f,
    };
    public static readonly Look Overcast = new()
    {
        From = 160, Height = 40, Light = new("dfe6ec"), Power = 1.3f, Horizon = new("a7b2ba"), Zenith = new("7c8b99"), Glow = new("c2cad0"), Veil = new("aab4bc"), Disc = new("c8d0d6"),
        Sea = new("16282f"), CloudSky = new("9aa8b6"), CloudGround = new("666b6a"), Haze = new(1.1f, 4, 0.2f), Cover = 0, Deck = 0.8f, Lamps = 0.3f, Exposure = 1.15f, Size = 0, Contrast = 1.12f, Saturation = 1.0f,
    };
    public static Look Of(Sim.Sky sky) => sky switch { Sim.Sky.Dawn => Dawn, Sim.Sky.Sunset => Sunset, Sim.Sky.Night => Night, Sim.Sky.Storm => Storm, Sim.Sky.Overcast => Overcast, _ => Noon };
    public static readonly string[] Names = ["Dawn", "Midday", "Sunset", "Moonlit night", "Thunderstorm", "Overcast"];

    public static Look Mix(Look a, Look b, float t)
    {
        float F(float x, float y) => Mathf.Lerp(x, y, t); Color C(Color x, Color y) => x.Lerp(y, t);
        return new()
        {
            From = Mathf.RadToDeg(Mathf.LerpAngle(Mathf.DegToRad(a.From), Mathf.DegToRad(b.From), t)), Height = F(a.Height, b.Height), Light = C(a.Light, b.Light), Power = F(a.Power, b.Power), Horizon = C(a.Horizon, b.Horizon), Zenith = C(a.Zenith, b.Zenith),
            Glow = C(a.Glow, b.Glow), Veil = C(a.Veil, b.Veil), Disc = C(a.Disc, b.Disc), Sea = C(a.Sea, b.Sea), CloudSky = C(a.CloudSky, b.CloudSky), CloudGround = C(a.CloudGround, b.CloudGround), Haze = a.Haze.Lerp(b.Haze, t), Cover = F(a.Cover, b.Cover), Deck = F(a.Deck, b.Deck),
            Stars = F(a.Stars, b.Stars), Lamps = F(a.Lamps, b.Lamps), Rain = F(a.Rain, b.Rain), Sky = F(a.Sky, b.Sky), Exposure = F(a.Exposure, b.Exposure), Size = F(a.Size, b.Size), Contrast = F(a.Contrast, b.Contrast), Saturation = F(a.Saturation, b.Saturation),
        };
    }

    public static Vector3 Linear(Color c, float scale = 1) { c = c.SrgbToLinear(); return new Vector3(c.R, c.G, c.B) * scale; }

    /// <summary>Hands this look to every shader.</summary>
    public void Apply()
    {
        RenderingServer.GlobalShaderParameterSet("sun_dir", Sun);
        RenderingServer.GlobalShaderParameterSet("haze_horizon", Linear(Horizon, Sky));
        RenderingServer.GlobalShaderParameterSet("haze_glow", Linear(Glow, 1.25f * Sky));
        RenderingServer.GlobalShaderParameterSet("haze_how", Haze);
        RenderingServer.GlobalShaderParameterSet("weather", new Vector4(Lamps, Rain, 0, 0));
    }
}
