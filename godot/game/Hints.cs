using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>First flight: one thing to try at a time, until the player has done each once.</summary>
public sealed class Hints
{
    private int step; private double since; private bool did;
    private static readonly (string Keys, string Pad)[] texts =
    [
        ("A and D bank the jet, the mouse or W and S point it up and down", "The left stick banks and climbs"),
        ("Hold SPACE for full power", "Hold RT for full power"),
        ("Turn until the arrow is gone and the enemy is in front of you", "Turn until the arrow is gone and the enemy is in front of you"),
        ("When the diamond is red, fire a missile: right mouse button", "When the diamond is red, fire a missile: B"),
        ("Close in and put the nose on the yellow ring: left mouse button fires the gun", "Close in and put the nose on the yellow ring: A fires the gun"),
    ];
    public bool Done => step >= texts.Length;
    public string? Text(World w, Seat me, bool pad)
    {
        var f = me.Fighter; Jet j = f.Jet;
        // A missile on its way comes before any lesson.
        if (w.Combat.Threat(f) is { } m && (m.Pos - j.Pos).Length < 2500) return pad ? "Missile! Hold RT and LT and pull hard to one side" : "Missile! Hold SHIFT and turn hard, or press X for flares";
        if (Done) return null;
        did |= step switch
        {
            0 => System.Math.Abs(j.RollRate) > 0.35 && w.Time > 1, 1 => j.Throttle > 0.9, 2 => f.Target is { } t && j.Rot.Nose.Dot((t.Jet.Pos - j.Pos).Normal) > 0.93,
            3 => f.Missiles < Weapons.Missiles, _ => f.Ammo < Weapons.Ammo - 5,
        };
        if (did && w.Time - since > 2.5) { step++; since = w.Time; did = false; }
        return Done ? null : pad ? texts[step].Pad : texts[step].Keys;
    }
}
