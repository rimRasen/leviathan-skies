using System;
using System.Collections.Generic;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Every control has a name; keys, mouse and gamepad buttons are only what it is set to. Turns them into what a pilot asks for.</summary>
public sealed class Keys(Settings settings)
{
    private static readonly Dictionary<string, object[]> defaults = new()
    {
        ["climb"] = [Key.S], ["dive"] = [Key.W], ["left"] = [Key.A], ["right"] = [Key.D], ["yaw_left"] = [Key.Q, JoyButton.LeftShoulder], ["yaw_right"] = [Key.E, JoyButton.RightShoulder],
        ["fast"] = [Key.Space], ["slow"] = [Key.Ctrl, Key.C], ["high_g"] = [Key.Shift], ["level"] = [Key.Z], ["look_around"] = [Key.F],
        ["gun"] = [Key.J, MouseButton.Left, JoyButton.A], ["missile"] = [Key.L, MouseButton.Right, JoyButton.B], ["flares"] = [Key.X], ["target"] = [Key.T, MouseButton.Middle, JoyButton.Y],
        ["weapon"] = [Key.G, MouseButton.WheelDown, JoyButton.X], ["weapon_back"] = [MouseButton.WheelUp], ["weapon_1"] = [Key.Key1], ["weapon_2"] = [Key.Key2], ["weapon_3"] = [Key.Key3],
        ["order_focus"] = [Key.Up, JoyButton.DpadUp], ["order_free"] = [Key.Left, JoyButton.DpadLeft], ["order_cover"] = [Key.Down, JoyButton.DpadDown], ["order_missiles"] = [Key.Right, JoyButton.DpadRight],
        ["convoy_run"] = [Key.Key4], ["convoy_stop"] = [Key.Key5], ["convoy_hide"] = [Key.Key6],
        ["view"] = [Key.V, JoyButton.RightStick], ["again"] = [Key.R, JoyButton.Back], ["pause"] = [Key.P, Key.Escape, JoyButton.Start],
    };
    public static void Register()
    {
        foreach (var (name, buttons) in defaults)
        {
            InputMap.AddAction(name);
            foreach (object b in buttons) InputMap.ActionAddEvent(name, b switch
            {
                Key k => new InputEventKey { PhysicalKeycode = k }, MouseButton m => new InputEventMouseButton { ButtonIndex = m }, JoyButton j => new InputEventJoypadButton { ButtonIndex = j, Device = -1 }, _ => throw new ArgumentException(name),
            });
        }
    }

    /// <summary>
    /// Mouse movement along one axis, as a stick that springs back to the centre. Up and down pitches. Sideways only points the nose:
    /// banking and hard turns are left and right's job. `curve` above 1 makes small movements gentler than big ones.
    /// </summary>
    private struct Axis(double curve)
    {
        private double push, smooth;
        public void Reset() => push = smooth = 0;
        public double Update(double pixels, double sensitivity, double dt)
        {
            push = M.Clamp(push * (1 - M.Ease(dt, 0.35)) + pixels * 0.003 * sensitivity, -1, 1);
            smooth += (Math.Sign(push) * Math.Pow(Math.Abs(push), curve) - smooth) * M.Ease(dt, 0.05);
            if (pixels == 0 && Math.Abs(smooth) < 0.01) smooth = 0;
            return smooth;
        }
    }
    private Axis pitch = new(1.6), turn = new(1.1); private Vector2 moved, free; private double keyX, keyY, held; private Trigger pressed; private bool pad;
    /// <summary>A gamepad was used last.</summary>
    public bool Pad => pad;
    /// <summary>Which way to look, -1 to 1 each way.</summary>
    public Vector2 Look { get; private set; }
    /// <summary>Target button held: look at the target.</summary>
    public bool Focus { get; private set; }
    /// <summary>Target button tapped: pick another. True once.</summary>
    public bool NextTarget { get; private set; }
    public bool Autopilot { get; private set; }

    public void On(InputEvent e)
    {
        if (e is InputEventMouseMotion m && Input.MouseMode == Input.MouseModeEnum.Captured) moved += m.ScreenRelative;
        if (e.IsActionPressed("missile")) pressed.Missile = true;
        if (e.IsActionPressed("flares") || e is InputEventJoypadButton { Pressed: true, ButtonIndex: JoyButton.LeftStick or JoyButton.RightStick } && Input.IsJoyButtonPressed(e.Device, JoyButton.LeftStick) && Input.IsJoyButtonPressed(e.Device, JoyButton.RightStick)) pressed.Flares = true;
    }
    public void Reset() { pitch.Reset(); turn.Reset(); moved = free = Vector2.Zero; pressed = default; held = 0; }

    private static double Down(string name) => Input.IsActionPressed(name) ? 1 : 0;
    private static double Stick(JoyAxis a) { double v = Input.GetJoyAxis(0, a); return Math.Abs(v) < 0.12 ? 0 : Math.Sign(v) * (Math.Abs(v) - 0.12) / 0.88; }

    /// <summary>Read once per drawn frame. A press of missile or flares counts once.</summary>
    public Orders Read(double dt)
    {
        var c = Controls.Neutral;
        // Keys are on or off, so ramp them to behave more like a stick.
        double x = Down("right") - Down("left"), y = Down("climb") - Down("dive");
        keyX += (x - keyX) * M.Ease(dt, x != 0 ? 0.09 : 0.05); keyY += (y - keyY) * M.Ease(dt, y != 0 ? 0.09 : 0.05);
        if (Math.Abs(keyX) < 0.02) keyX = 0; if (Math.Abs(keyY) < 0.02) keyY = 0;
        double fast = Math.Max(Down("high_g"), Down("fast")), slow = Math.Max(Down("high_g"), Down("slow"));
        c.Yaw = Down("yaw_right") - Down("yaw_left"); c.StickX = keyX; c.StickY = settings.InvertKeys ? -keyY : keyY;
        c.HighG = fast > 0 && slow > 0; c.Autopilot = Down("level") > 0; c.Throttle = fast > 0 ? 1 : slow > 0 ? 0 : 0.5; c.Brake = slow > 0 && fast == 0 ? 1 : 0;
        Look = Vector2.Zero;

        double px = Stick(JoyAxis.LeftX), py = Stick(JoyAxis.LeftY), gas = Input.GetJoyAxis(0, JoyAxis.TriggerRight), brake = Input.GetJoyAxis(0, JoyAxis.TriggerLeft);
        if (M.Hypot(px, py) > 0.1 || gas > 0.1 || brake > 0.1) pad = true; else if (keyX != 0 || keyY != 0 || moved != Vector2.Zero) pad = false;
        if (pad && Input.GetConnectedJoypads().Count > 0)
        {
            c.StickX = px; c.StickY = settings.InvertPad ? -py : py;
            c.Autopilot |= Input.IsJoyButtonPressed(0, JoyButton.LeftShoulder) && Input.IsJoyButtonPressed(0, JoyButton.RightShoulder);
            c.HighG = gas > 0.5 && brake > 0.5; c.Throttle = c.HighG ? 1 : 0.5 + gas * 0.5 - brake * 0.5; c.Brake = c.HighG ? 0 : brake;
            Look = new((float)Stick(JoyAxis.RightX), (float)Stick(JoyAxis.RightY));
        }
        else if (Input.IsActionPressed("look_around")) { free = (free + moved * 0.002f).Clamp(-Vector2.One, Vector2.One); Look = free; }
        else
        {
            free = Vector2.Zero;
            c.StickY = M.Clamp(c.StickY + pitch.Update(settings.InvertMouse ? -moved.Y : moved.Y, settings.MousePitch, dt), -1, 1);
            c.Yaw += turn.Update(moved.X, 1, dt) * 3 * settings.MouseTurn; // a full swipe yaws harder than the keys, still well short of a banked turn
        }
        moved = Vector2.Zero;
        if (settings.EasyHighG && c.Brake > 0.5 && M.Hypot(c.StickX, c.StickY) > 0.6) c.HighG = true;
        c.Expert = settings.Expert; Autopilot = c.Autopilot;

        NextTarget = false;
        if (Input.IsActionPressed("target")) held += dt; else { NextTarget = held is > 0 and < 0.25; held = 0; }
        Focus = held >= 0.25;
        pressed.Gun = Input.IsActionPressed("gun");
        var o = new Orders { Controls = c, Trigger = pressed }; pressed = default;
        return o;
    }
}
