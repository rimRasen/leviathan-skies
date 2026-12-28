using System.Collections.Generic;
using Godot;

namespace Leviathan.Game;

/// <summary>Every colour of the ground, in one place. The photographs only add grain: how the land looks is decided here.</summary>
public static class LandColours
{
    public static readonly Dictionary<string, string> All = new()
    {
        // Grass: in hollows, on ridges, high up.
        ["grass_lush"] = "4e6032",
        ["grass_dry"] = "888054",
        ["grass_high"] = "5e5f44",
        ["bare_earth"] = "746042",
        // The autumn hills.
        ["autumn_light"] = "8e7644",
        ["autumn_deep"] = "7c5436",
        // Dry plains round the desert.
        ["gold_light"] = "c4a85c",
        ["gold_deep"] = "9e8448",
        // Desert.
        ["sand_light"] = "d6a46c",
        ["sand_red"] = "b6683e",
        // Volcano country.
        ["ash_grey"] = "3e3836",
        ["ash_black"] = "222022",
        ["lava_crust"] = "181414",
        ["lava_bank"] = "141111",
        // Farmland.
        ["field_wheat"] = "bca458",
        ["field_green"] = "5c7a30",
        ["field_olive"] = "869242",
        ["field_plough"] = "74583c",
        ["field_straw"] = "a49662",
        ["field_dark"] = "46622c",
        ["hedge"] = "344822",
        ["farm_track"] = "968668",
        // Woods, and the autumn ones.
        ["leaf_dark"] = "263a1e",
        ["leaf_light"] = "5c7032",
        ["fall_red"] = "96341c",
        ["fall_orange"] = "c46822",
        ["fall_gold"] = "cc9c36",
        // Shores, and loose stones by region.
        ["beach_sand"] = "bcac8a",
        ["stones_low"] = "8e7054",
        ["stones_high"] = "6a6662",
        ["stones_red"] = "b26844",
        ["stones_ash"] = "322e2e",
        // Cliffs low down and high up, in the desert and in the ash.
        ["cliff_dark"] = "785038",
        ["cliff_light"] = "ac8664",
        ["rock_dark"] = "424042",
        ["rock_light"] = "766f68",
        ["red_rock_dark"] = "8e4226",
        ["red_rock_light"] = "ce8050",
        ["ash_rock"] = "342f2e",
        // The road.
        ["road_side"] = "968a74",
        ["road_tar"] = "48484a",
        ["road_line"] = "d6d0be",
        // Snow.
        ["snow_white"] = "d6dde8",
    };
    public static void Paint(ShaderMaterial ground)
    {
        foreach (var (name, hex) in All) { var c = new Color(hex); ground.SetShaderParameter(name, new Vector3(Mathf.Pow(c.R, 2.2f), Mathf.Pow(c.G, 2.2f), Mathf.Pow(c.B, 2.2f))); }
    }
}
