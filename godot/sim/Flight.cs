using System;

namespace Leviathan.Sim;

/// <summary>The only way anything flies a jet. The player and the AI both produce one of these.</summary>
public struct PilotInput
{
    public double Pitch;    // -1 push .. 1 pull
    public double Roll;     // -1 left .. 1 right
    public double Yaw;      // -1 left .. 1 right for Q/E; the mouse can ask for more
    public double Throttle; // 0 idle, 0.5 cruise, 1 afterburner
    public double Brake;    // 0..1
    public bool HighG;
    /// <summary>The pilot is not steering. Post-stall manoeuvres start from here.</summary>
    public bool Centred;
}

/// <summary>One jet and the physics that move it.</summary>
public sealed class Jet
{
    public Vec Pos;
    public Quat Rot;
    /// <summary>Unit direction of travel. Trails slightly behind the nose.</summary>
    public Vec Path;
    public double Speed, Throttle = 0.5;
    public double PitchRate, RollRate, YawRate; // rad/s
    public double HighG;     // 0..1, eased
    public double Stall;     // 0..1
    /// <summary>0..1: how far into a post-stall manoeuvre, where the nose swings free of the flight path.</summary>
    public double PostStall;
    public bool PostStallActive;
    public double PostStallTurned; // radians the nose has swung
    public double Ready;     // arming timer for post-stall: high-G held with a centred stick
    public double GLoad = 1;

    public Jet(Vec pos, double heading = 0, double speed = 250)
    {
        Pos = pos; Rot = Quat.FromRotation(new Vec(0, -heading, 0)); Path = Rot.Nose; Speed = speed;
    }

    /// <summary>Fastest nose-up rate at this speed, in rad/s, before high-G.</summary>
    public static double MaxTurnRate(double speed, FlightTuning t)
    {
        ReadOnlySpan<double> s = [t.StallStart, t.BestTurnSpeed, t.CruiseSpeed, 400, t.MaxSpeed], r = [t.TurnAtStall, t.BestTurnRate, t.TurnAtCruise, t.TurnAt400, t.TurnAtMax];
        if (speed <= s[0]) return r[0] * M.Deg;
        for (int i = 1; i < s.Length; i++) if (speed <= s[i]) return M.Lerp(r[i - 1], r[i], (speed - s[i - 1]) / Math.Max(1, s[i] - s[i - 1])) * M.Deg;
        return t.TurnAtMax * M.Deg;
    }

    private const double ReadySeconds = 0.2; // hold high-G this long, centred, to arm
    private const double ReadyGrace = 0.4;   // then this long to pull back

    /// <summary>
    /// Post-stall manoeuvre, as in Ace Combat: below 500 km/h, let go of the stick, hold accelerate + brake for a beat,
    /// then pull right back. Release early for a Cobra, hold for a full Kulbit.
    /// </summary>
    private void UpdatePostStall(in PilotInput input, FlightTuning t, double dt)
    {
        if (!PostStallActive)
        {
            if (!input.HighG) Ready = 0;
            else if (input.Centred) Ready = Ready + dt >= ReadySeconds ? ReadySeconds + ReadyGrace : Ready + dt;
            else if (Ready < ReadySeconds) Ready = 0;
            else Ready = Math.Max(0, Ready - dt);
            if (Ready > 0 && !input.Centred && input.Pitch > 0.7 && Speed < t.PostStallSpeed && Speed > t.StallFull) { PostStallActive = true; PostStallTurned = 0; Ready = 0; }
        }
        else if (input.Pitch < 0.3 || PostStallTurned > 2 * Math.PI * 0.97) PostStallActive = false;
        PostStall += ((PostStallActive ? 1 : 0) - PostStall) * M.Ease(dt, PostStallActive ? 0.08 : 0.45);
    }

    public void Step(in PilotInput input, FlightTuning t, double dt)
    {
        Throttle += (M.Clamp(input.Throttle, 0, 1) - Throttle) * M.Ease(dt, t.ThrottleSeconds);

        // Stall: control fades and the nose drops, from low speed or thin air.
        Stall = Math.Max(1 - M.Smooth(t.StallFull, t.StallStart, Speed), M.Smooth(t.Ceiling, t.Ceiling + 1500, Pos.Y));
        UpdatePostStall(input, t, dt);
        Stall *= 1 - PostStall;
        double authority = 1 - 0.8 * Stall;
        bool steering = Math.Abs(input.Pitch) > 0.1 || Math.Abs(input.Yaw) > 0.5;
        double wantHighG = input.HighG && steering && !PostStallActive && Speed > t.StallStart ? 1 : 0;
        HighG += (wantHighG - HighG) * M.Ease(dt, 0.12);

        // Turn the nose. Rates ease towards what the pilot asks for, which gives the jet weight.
        double turn = MaxTurnRate(Speed, t), pitch = M.Clamp(input.Pitch, -1, 1), boost = M.Lerp(1, t.HighGTurn, HighG);
        double pitchTarget = turn * authority * boost * (pitch >= 0 ? pitch : pitch * t.PushRatio);
        if (PostStallActive) pitchTarget = t.PostStallRate * M.Deg * pitch;
        PitchRate += (pitchTarget - PitchRate) * M.Ease(dt, M.Lerp(t.PitchSeconds, 0.1, PostStall));
        YawRate += (M.Clamp(input.Yaw * t.YawRatio, -0.9, 0.9) * turn * authority * M.Lerp(boost, 4, PostStall) - YawRate) * M.Ease(dt, t.YawSeconds);
        double rollSpeedFactor = M.Lerp(0.6, 1, M.Smooth(t.StallFull, t.BestTurnSpeed, Speed));
        RollRate += (M.Clamp(input.Roll, -1, 1) * t.RollRate * M.Deg * rollSpeedFactor * authority - RollRate) * M.Ease(dt, t.RollSeconds);

        Quat rot = Rot * Quat.FromRotation(new Vec(PitchRate * dt, -YawRate * dt, -RollRate * dt));
        if (Stall > 0) // Tip the nose towards the ground. The axis shrinks to nothing when already pointing down.
            rot = Quat.FromRotation(rot.Nose.Cross(new Vec(0, -1, 0)) * (t.StallNoseDrop * M.Deg * Stall * dt)) * rot;
        if (PostStallActive) PostStallTurned += Math.Max(0, PitchRate) * dt;
        else if (PostStall > 0.05 && PostStallTurned < 2.1 && Math.Abs(input.Pitch) < 0.3)
            rot = Quat.FromRotation(rot.Nose.Cross(Path) * (5 * PostStall * dt)) * rot; // Let go early and the nose falls back: a Cobra.
        Rot = rot.Normal;
        // Momentum: the jet carries on its old way for a moment, and far longer in a post-stall swing.
        Path = Path.Lerp(Rot.Nose, M.Ease(dt, M.Lerp(t.SlideSeconds, 6, PostStall))).Normal;

        // Speed: thrust and dives add it; drag, turning, braking and climbing spend it.
        double dragK = t.MaxThrust / (t.MaxSpeed * t.MaxSpeed), cruiseThrust = dragK * t.CruiseSpeed * t.CruiseSpeed;
        double thrust = Throttle <= 0.5 ? cruiseThrust * Throttle * 2 : M.Lerp(cruiseThrust, t.MaxThrust, (Throttle - 0.5) * 2);
        double effort = turn > 0 ? Math.Min(1, Math.Max(Math.Abs(PitchRate) / turn, HighG * Math.Abs(YawRate) / (turn * t.YawRatio))) : 0;
        double turnLoss = (1 - PostStall) * effort * (t.TurnDrag * Speed / t.CruiseSpeed + t.HighGDrag * HighG);
        if (Speed > 60) Speed -= t.PostStallDrag * PostStall * dt;
        double accel = thrust * (1 - PostStall) - dragK * Speed * Speed - turnLoss - t.Airbrake * M.Clamp(input.Brake, 0, 1) - t.Gravity * Path.Y;
        Speed = M.Clamp(Speed + accel * dt, 30, t.MaxSpeed * 1.2);

        Pos += Path * (Speed * dt);
        Pos = Pos with { Y = Pos.Y - (25 * Stall + t.HighGSink * HighG) * dt };
        GLoad = (1 - 0.8 * PostStall) * Speed * PitchRate / 9.81 + Rot.Top.Y;
    }
}
