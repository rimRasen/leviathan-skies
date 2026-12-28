using Godot;

namespace Leviathan.Game;

/// <summary>The flight display's colours, in one place. `Calm`: all is well. `Warn`: soon. `Danger`: now.</summary>
public sealed record Palette(string Name, Color Calm, Color Warn, Color Danger, Color Friend, Color Goal, Color Enemy)
{
    public static readonly Color Shade = new(0, 0.055f, 0.063f, 0.75f), Plate = new(0.016f, 0.063f, 0.078f, 0.45f);
    public static readonly Palette[] All =
    [
        new("Standard", new("a8ffc6"), new("ffb454"), new("ff6355"), new("8fd0ff"), new("ffe08a"), new("ffb35c")),
        // For players who can't tell red from green.
        new("Blue and orange", new("9fdcff"), new("ffe27a"), new("ff8a1f"), new("ffffff"), new("ffe27a"), new("ffb35c")),
    ];
}
