using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using Leviathan.Sim;

namespace Leviathan.Game;

public sealed record Record(int Score, string Rank);
public enum Quality { Low, Medium, High }

/// <summary>What the player has chosen, saved between flights.</summary>
public sealed class Settings
{
    public int Level { get; set; } = 1;
    public int Jet { get; set; }
    public bool Expert { get; set; }
    /// <summary>Brake and hard steering together are enough for a high-G turn.</summary>
    public bool EasyHighG { get; set; }
    public bool InvertMouse { get; set; }
    public bool InvertKeys { get; set; }
    public bool InvertPad { get; set; }
    public float MousePitch { get; set; } = 1;
    public float MouseTurn { get; set; } = 1;
    public bool NoseView { get; set; }
    public float Volume { get; set; } = 0.7f;
    public float Music { get; set; } = 0.4f;
    public float Shake { get; set; } = 1;
    /// <summary>How much the view opens up with speed.</summary>
    public float SpeedView { get; set; } = 1;
    public bool Flashes { get; set; } = true;
    /// <summary>Size of the flight display's text and symbols.</summary>
    public float HudSize { get; set; } = 1;
    public int HudColours { get; set; }
    /// <summary>A sky the player chose for every mission. None: each mission has its own.</summary>
    public Sky? Sky { get; set; }
    public Quality Quality { get; set; } = Quality.High;
    /// <summary>The player chose the graphics level, so the game leaves it alone.</summary>
    public bool QualityPicked { get; set; }
    public bool Fullscreen { get; set; } = true;
    /// <summary>Which mission is chosen on the start screen, by its place in Mission.All.</summary>
    public int Mission { get; set; }
    /// <summary>Best score and rank for each mission, by its id.</summary>
    public Dictionary<string, Record> Bests { get; set; } = [];
    /// <summary>First flight lessons are over.</summary>
    public bool Learned { get; set; }
    // From before there were several missions.
    public int Best { get; set; }
    public string BestRank { get; set; } = "";

    private static string At => Godot.ProjectSettings.GlobalizePath("user://settings.json");
    public static Settings Load() { try { var s = JsonSerializer.Deserialize<Settings>(File.ReadAllText(At)) ?? new(); s.Tidy(); return s; } catch (Exception) { return new(); } } // missing or damaged: start over
    private void Tidy() { Mission = Math.Clamp(Mission, 0, Sim.Mission.All.Length - 1); Bests ??= []; if (Best > 0 && !Bests.ContainsKey("drover")) Bests["drover"] = new(Best, BestRank); Best = 0; Level = Math.Clamp(Level, 0, Sim.Level.All.Length - 1); Jet = Math.Clamp(Jet, 0, PlayerJet.All.Length - 1); HudColours = Math.Clamp(HudColours, 0, Palette.All.Length - 1); HudSize = Math.Clamp(HudSize, 0.7f, 1.6f); }
    public void Save() { try { File.WriteAllText(At, JsonSerializer.Serialize(this)); } catch (IOException) { /* the game still works without it */ } }
}
