using System;

namespace Leviathan.Sim;

/// <summary>What a pilot is asking for, before any assistance.</summary>
public struct Controls
{
    /// <summary>Direction to fly towards, or null when flying by stick.</summary>
    public Vec? Aim;
    public double StickX;   // -1 left .. 1 right
    public double StickY;   // -1 push .. 1 pull
    /// <summary>Direct roll that overrides the aim autopilot.</summary>
    public double Roll;
    public double Yaw, Throttle, Brake;
    public bool HighG;
    /// <summary>Fly straight and level while held.</summary>
    public bool Autopilot;
    /// <summary>Expert: the stick rolls the jet. Standard: the stick turns it.</summary>
    public bool Expert;
    public static Controls Neutral => new() { Throttle = 0.5 };
}

public static class Pilot
{
    /// <summary>Turns the request into stick movements.</summary>
    public static PilotInput Fly(Jet s, in Controls c, AssistTuning a, FlightTuning f)
    {
        bool manual = Math.Abs(c.StickX) > 0.05 || Math.Abs(c.StickY) > 0.05;
        // Forgiving, so a stick or key still springing back counts as let go.
        bool centred = M.Hypot(c.StickX, c.StickY) < 0.2 && Math.Abs(c.Yaw) < 0.3 && Math.Abs(c.Roll) < 0.05;
        var o = new PilotInput { Yaw = c.Yaw, Throttle = c.Throttle, Brake = c.Brake, HighG = c.HighG, Centred = centred };
        Vec nose = s.Rot.Nose;
        Vec? goal = c.Autopilot ? new Vec(nose.X, 0, nose.Z).Normal : c.Aim;

        if (goal is { } aim && !manual)
        {
            double angle = Math.Acos(M.Clamp(nose.Dot(aim), -1, 1));
            Vec across = aim.Perpendicular(nose).Normal;
            if (across.Length == 0 && angle > 1) across = s.Rot.Top; // directly behind: loop round
            Steer(s, across * Math.Min(1, angle * a.AimGain), a, ref o, M.Smooth(0.35, 0.8, angle));
            if (Math.Abs(c.Roll) > 0.05) o.Roll = c.Roll;
            if (Math.Abs(c.Yaw) > 0.05) o.Yaw = c.Yaw;
            return o;
        }
        if (c.Expert || c.Aim != null)
        {
            o.Pitch = c.StickY;
            o.Roll = Math.Abs(c.Roll) > 0.05 ? c.Roll : c.StickX;
            return o;
        }

        // Standard: sideways means "turn that way", and letting go levels the wings.
        Vec flatRight = nose.Cross(Vec.Up).Normal;
        Vec vertical = s.Rot.Top.Lerp(Vec.Up.Perpendicular(nose), Math.Min(1, Math.Abs(c.StickX))).Normal;
        Vec want = flatRight * c.StickX + vertical * c.StickY;
        double size = want.Length;
        if (size > 1) want *= 1 / size;
        // Pulling back always means pull, including over the top of a loop.
        Steer(s, want, a, ref o, c.StickY > 0 ? 1 : 0, c.Yaw * a.YawLean);
        if (Math.Abs(c.Yaw) > 0.02)
        {
            o.Yaw = c.Yaw;
            // Leaning while yawing would let the nose sink, so hold it up.
            if (Math.Abs(c.StickX) < 0.05) o.Pitch = M.Clamp(o.Pitch - s.YawRate * s.Rot.Side.Y / Math.Max(0.05, Jet.MaxTurnRate(s.Speed, f)), -1, 1);
        }
        return o;
    }

    /// <summary>
    /// Move the nose along `want` (at right angles to the nose, length 0..1 = effort): roll until the jet's back faces that way, then pull.
    /// `dive` 0..1: how willing the jet is to roll upside down instead of pushing the nose down.
    /// </summary>
    private static void Steer(Jet s, Vec want, AssistTuning a, ref PilotInput o, double dive, double lean = 0)
    {
        Vec up = s.Rot.Top, right = s.Rot.Side, nose = s.Rot.Nose;
        Vec level = Vec.Up.Perpendicular(nose); // shrinks to nothing when vertical, so loops are not disturbed
        double down = Math.Min(0, want.Dot(Vec.Up) < 0 ? want.Dot(level.Normal) : 0);
        // Ignore most of a downward request when choosing the bank angle: push instead.
        Vec lift = want + level.Normal * (-down * (1 - dive)) + level * a.LevelBias;
        Vec leaned = lift + right * (lean * a.LevelBias * Math.Max(0, level.Dot(up))); // no lean in a loop

        double error = Math.Atan2(leaned.Dot(right), leaned.Dot(up)), certainty = Math.Min(1, lift.Length / 0.12);
        o.Roll = M.Clamp(error * a.RollGain * certainty - s.RollRate * 0.16, -1, 1);

        double pull = want.Dot(up);
        // While still rolling a long way round, don't push the nose the wrong way.
        double rolling = M.Smooth(0.9, 1.8, Math.Abs(error));
        o.Pitch = M.Clamp(pull >= 0 ? pull : M.Lerp(pull * 2, 0, rolling), -1, 1);
        o.Yaw = M.Clamp(want.Dot(right) * 3, -1, 1);
    }
}
