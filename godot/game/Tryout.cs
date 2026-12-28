using System;
using System.Collections.Generic;
using Godot;

namespace Leviathan.Game;

/// <summary>Presses real keys through the real screens, to check that the game starts, flies, pauses and starts again: `-- tryout`. Leaves with an error if something is not as it should be.</summary>
public sealed partial class Tryout(Func<string> state) : Node
{
    private double wait; private IEnumerator<double>? script;
    public override void _Ready() { ProcessMode = ProcessModeEnum.Always; script = Script(); }
    public override void _Process(double delta) { if ((wait -= delta) <= 0) { if (script!.MoveNext()) wait = script.Current; else GetTree().Quit(); } }
    private static void Press(Key k, bool down) => Input.ParseInputEvent(new InputEventKey { PhysicalKeycode = k, Keycode = k, Pressed = down });
    private void Want(string what)
    {
        string now = state(); GD.Print($"tryout: {now}"); if (now.StartsWith(what)) return;
        GD.PrintErr($"tryout: wanted {what}"); script = null; GetTree().Quit(1);
    }
    private IEnumerator<double> Script()
    {
        while (state() == "loading") yield return 0.2;
        Want("menu Home"); Press(Key.Enter, true); yield return 0.1; Press(Key.Enter, false); yield return 0.3;
        while (state() == "loading") yield return 0.2;
        yield return 1; Want("flying");
        Press(Key.Space, true); Press(Key.S, true); Press(Key.J, true); yield return 2; Press(Key.L, true); yield return 1; foreach (var k in new[] { Key.Space, Key.S, Key.J, Key.L }) Press(k, false);
        Want("flying"); Press(Key.Escape, true); yield return 0.2; Press(Key.Escape, false); yield return 0.3; Want("menu Paused");
        Press(Key.Escape, true); yield return 0.2; Press(Key.Escape, false); yield return 0.3; Want("flying");
        if (state().Contains("trucks"))
        {
            // Does the convoy hear its orders?
            foreach (var (key, order) in new[] { (Key.Key5, "Stop"), (Key.Key6, "Hide"), (Key.Key4, "Run") }) { Press(key, true); yield return 0.2; Press(key, false); yield return 0.3; if (!state().Contains($"trucks {order}")) Want($"trucks {order}"); }
        }
        Press(Key.V, true); yield return 0.2; Press(Key.V, false); yield return 1; Press(Key.V, true); yield return 0.2; Press(Key.V, false);
        Press(Key.R, true); yield return 0.2; Press(Key.R, false); yield return 0.3; while (state() == "loading") yield return 0.2; yield return 0.5; Want("flying");
        // Out of a flight to the start screen, and into the speed test from the middle of a flight.
        double Hit(Key k) { Press(k, true); Callable.From(() => Press(k, false)).CallDeferred(); return 0.3; }
        yield return Hit(Key.Escape); for (int i = 0; i < 4; i++) yield return Hit(Key.Down);
        yield return Hit(Key.Enter); while (state() == "loading") yield return 0.2; yield return 0.5; Want("menu Home");
        yield return Hit(Key.Enter); while (state() == "loading") yield return 0.2; yield return 0.5; Want("flying");
        yield return Hit(Key.Escape); for (int i = 0; i < 3; i++) yield return Hit(Key.Down);
        yield return Hit(Key.Enter); Want("menu Settings"); yield return Hit(Key.Up); yield return Hit(Key.Enter); while (state() == "loading") yield return 0.2; yield return 0.5; Want("flying");
        yield return Hit(Key.Escape); while (state() == "loading") yield return 0.2; yield return 0.5; Want("menu Speed"); GD.Print("tryout: all good");
    }
}
