namespace Leviathan.Sim;

// Every handling and combat number in one place. Metres, seconds and degrees.
// Taken over from the old browser version; tests/ checks that the jets still fly the way they did there.

public sealed record FlightTuning
{
    // Speed
    public double MaxSpeed { get; init; } = 600;
    public double CruiseSpeed { get; init; } = 250;
    public double MaxThrust { get; init; } = 36;      // m/s² at full afterburner
    public double Airbrake { get; init; } = 25;       // m/s²
    public double ThrottleSeconds { get; init; } = 0.5;
    public double Gravity { get; init; } = 12;        // m/s² gained in a vertical dive
    // Turning: nose rate in degrees per second at each speed
    public double TurnAtStall { get; init; } = 14;
    public double BestTurnSpeed { get; init; } = 140;
    public double BestTurnRate { get; init; } = 27;
    public double TurnAtCruise { get; init; } = 21;
    public double TurnAt400 { get; init; } = 11;
    public double TurnAtMax { get; init; } = 7;
    public double PushRatio { get; init; } = 0.5;     // nose-down rate compared with nose-up
    public double YawRatio { get; init; } = 0.2;
    public double RollRate { get; init; } = 180;
    public double PitchSeconds { get; init; } = 0.18; // how quickly the nose responds: higher feels heavier
    public double RollSeconds { get; init; } = 0.12;
    public double YawSeconds { get; init; } = 0.35;
    public double SlideSeconds { get; init; } = 0.32; // momentum: how long the jet keeps going the old way after the nose turns
    // Cost of turning
    public double TurnDrag { get; init; } = 15;       // m/s² lost in a full turn at cruise speed
    public double HighGTurn { get; init; } = 2.1;
    public double HighGSink { get; init; } = 40;      // m/s of height lost while it lasts
    public double HighGDrag { get; init; } = 65;      // m/s² lost on top: hold it too long and you stall
    // Post-stall manoeuvres (Cobra, Kulbit)
    public double PostStallSpeed { get; init; } = 138.9; // 500 km/h
    public double PostStallRate { get; init; } = 170;
    public double PostStallDrag { get; init; } = 34;
    // Stall
    public double StallStart { get; init; } = 80;
    public double StallFull { get; init; } = 55;
    public double StallNoseDrop { get; init; } = 28;
    public double Ceiling { get; init; } = 12000;

    public FlightTuning Scaled(double turn, double thrust = 1, double speed = 1, double roll = 1) => this with
    {
        TurnAtStall = TurnAtStall * turn, BestTurnRate = BestTurnRate * turn, TurnAtCruise = TurnAtCruise * turn, TurnAt400 = TurnAt400 * turn, TurnAtMax = TurnAtMax * turn,
        MaxThrust = MaxThrust * thrust, MaxSpeed = MaxSpeed * speed, RollRate = RollRate * roll,
    };
}

public sealed record AssistTuning
{
    public double AimGain { get; init; } = 2.4;    // how hard the autopilot chases its aim point
    public double RollGain { get; init; } = 3.2;
    public double YawLean { get; init; } = 0.09;   // how far the wings lean into a yaw, for looks
    public double LevelBias { get; init; } = 0.22; // pull towards wings-level when steering gently
}

public static class Weapons
{
    public const double LockRange = 2500, LockAngle = 24, LockSeconds = 0.8;
    public const double MissileSpeed = 700, MissileTurn = 21, MissileSeconds = 6, MissileDamage = 50;
    /// <summary>Closer than this, a high-G turn or post-stall flip cuts a missile's tracking to the share DodgeGrip.</summary>
    public const double DodgeRange = 1000, DodgeGrip = 0.12;
    public const double ReloadSeconds = 4; // each of two rails
    public const int Missiles = 80, Ammo = 1600, Flares = 4;
    public const double GunRate = 20, GunSpeed = 1100, GunDamage = 7, GunRadius = 9, GunRange = 1100;
    public const double FlareRegrow = 25, FlareRange = 1300;
    /// <summary>Full cover slows locking and shortens its reach by these shares; this many seconds of deep cover and a missile loses you.</summary>
    public const double CloudLock = 0.75, CloudRange = 0.4, CloudBlind = 0.9;
}

public enum Kind
{
    Player,
    // Flown by the AI
    Jackal, Courier, Wingman, Kite, Bolt, Ace, Ox, Airliner,
    // Parts of a leviathan
    Turret, Bay, Vent, Reactor,
    // On a road
    Truck, Car, Flak,
}
public enum Move { Break, Climb, Dive, Scissors, Cloud }

/// <summary>How each kind of pilot fights. They all obey the player's physics, scaled by Turn and Thrust.</summary>
public sealed record PilotType
{
    public required string Label { get; init; }
    public required double Hp { get; init; }
    public int Points { get; init; }
    public double Turn { get; init; } = 1;
    public double Thrust { get; init; } = 1;
    /// <summary>Metres above the ground it dares to follow you down to.</summary>
    public double Floor { get; init; } = 180;
    /// <summary>Only gets away, never shoots.</summary>
    public bool Runner { get; init; }
    /// <summary>One fast pass from far out, then away to turn round.</summary>
    public bool Slashes { get; init; }
    /// <summary>Carries bombs for whatever is on the road.</summary>
    public bool Bombs { get; init; }
    /// <summary>Flies straight on and takes no part.</summary>
    public bool Cruises { get; init; }
    /// <summary>Waits behind you, not beside you.</summary>
    public bool Flanks { get; init; }
    /// <summary>What it does when you line up on it.</summary>
    public Move[] Moves { get; init; } = [];
    /// <summary>Chance, after shaking you off, of turning on you at once, even face to face.</summary>
    public double Counter { get; init; }
    /// <summary>Seconds of circling without a shot before it presses one attack anyway.</summary>
    public double Patience { get; init; } = 99;
    /// <summary>Shoots from this far round: 0 is side-on, -1 is face to face.</summary>
    public double ShotAngle { get; init; } = 1;
    public double Reaction { get; init; } = 0.5;     // seconds between decisions
    public double MissileWait { get; init; } = 99;   // seconds between its missiles
    public int Flares { get; init; }
    public double FlareChance { get; init; }         // per missile that gets close
    public double DodgeChance { get; init; }
    public double BreakChance { get; init; }         // dodges with a high-G turn, which really shakes missiles
}
public sealed record GroundType(string Label, double Hp, int Points, bool Guns = false, double Wide = 0 /* metres added to how near a shot must pass */, double Reach = Rules.GunSiteRange, bool Hunts = false /* shoots at trucks first */);

public static class Types
{
    private static readonly PilotType jackal = new()
    {
        Label = "JACKAL", Hp = 100, Points = 250, Turn = 0.8, Thrust = 1, Floor = 70, Reaction = 0.45, MissileWait = 8, Flares = 2, FlareChance = 0.35, DodgeChance = 0.6, BreakChance = 0.6,
        Flanks = true, Counter = 0.5, Patience = 5, ShotAngle = -0.25, Moves = [Move.Break, Move.Dive, Move.Scissors, Move.Cloud],
    };
    /// <summary>An officer leaving a beaten leviathan: runs, weaves and burns flares, but never shoots.</summary>
    private static readonly PilotType courier = new() { Label = "OFFICER'S JET", Hp = 90, Points = 1500, Turn = 0.7, Thrust = 1.3, Runner = true, Flares = 3, FlareChance = 0.6, DodgeChance = 0.5, BreakChance = 0.4 };
    private static readonly PilotType wingman = new()
    {
        Label = "ROOK", Hp = 100, Turn = 0.85, Thrust = 1.25, Floor = 90, Reaction = 0.4, MissileWait = 10, Flares = 4, FlareChance = 0.6, DodgeChance = 0.8, BreakChance = 0.3,
        Counter = 0.5, Patience = 6, ShotAngle = -0.3, Moves = [Move.Break, Move.Climb, Move.Scissors],
    };
    /// <summary>A trainee: turns early, gives up early.</summary>
    private static readonly PilotType kite = new() { Label = "KITE", Hp = 50, Points = 100, Turn = 0.65, Thrust = 0.9, Reaction = 0.8, MissileWait = 14, DodgeChance = 0.35, BreakChance = 0.1, ShotAngle = 0.1, Moves = [Move.Break, Move.Dive] };
    private static readonly PilotType bolt = new() { Label = "BOLT", Hp = 80, Points = 250, Turn = 0.65, Thrust = 1.7, Slashes = true, Reaction = 0.5, MissileWait = 6, Flares = 2, FlareChance = 0.5, DodgeChance = 0.3, BreakChance = 0.4, Counter = 1, ShotAngle = -1, Moves = [Move.Climb, Move.Cloud] };
    private static readonly PilotType ace = new()
    {
        Label = "ACE", Hp = 180, Points = 1000, Turn = 0.95, Thrust = 1.15, Floor = 50, Reaction = 0.25, MissileWait = 5, Flares = 4, FlareChance = 0.5, DodgeChance = 0.9, BreakChance = 0.95,
        Counter = 0.8, Patience = 2, ShotAngle = -0.45, Moves = [Move.Break, Move.Climb, Move.Scissors, Move.Dive, Move.Cloud],
    };
    private static readonly PilotType ox = new() { Label = "OX", Hp = 100, Points = 400, Turn = 0.4, Thrust = 0.6, Bombs = true, Reaction = 1, Flares = 1, FlareChance = 0.3 };
    private static readonly PilotType airliner = new() { Label = "AIRLINER", Hp = 100, Turn = 0.4, Thrust = 0.6, Cruises = true };
    /// <summary>FROST flies like a BOLT with an ACE's nerve, and only comes for good pilots.</summary>
    public static readonly PilotType Frost = ace with { Label = "FROST", Slashes = true, Floor = 180, Turn = 0.85, Thrust = 1.5, Moves = [Move.Climb, Move.Cloud], Counter = 1, Patience = 99, ShotAngle = -1 };
    private static readonly GroundType truck = new("TRUCK", 160, 0), car = new("ARMOURED CAR", 60, 150, Guns: true, Reach: Convoy.CarReach, Hunts: true), flak = new("FLAK", 60, 200, Guns: true);
    private static readonly GroundType turret = new("TURRET", 50, 200, Guns: true), bay = new("LAUNCH BAY", 100, 400, Wide: 12), vent = new("VENT", 100, 200), reactor = new("REACTOR", 50, 1600, Wide: 14);

    public static bool IsGround(this Kind k) => k >= Kind.Turret;
    public static PilotType Pilot(this Kind k) => k switch { Kind.Jackal => jackal, Kind.Courier => courier, Kind.Kite => kite, Kind.Bolt => bolt, Kind.Ace => ace, Kind.Ox => ox, Kind.Airliner => airliner, _ => wingman };
    public static GroundType Ground(this Kind k) => k switch { Kind.Turret => turret, Kind.Bay => bay, Kind.Vent => vent, Kind.Truck => truck, Kind.Car => car, Kind.Flak => flak, _ => reactor };
    public static string Label(this Kind k) => k.IsGround() ? k.Ground().Label : k.Pilot().Label;
    public static int Points(this Kind k) => k.IsGround() ? k.Ground().Points : k.Pilot().Points;
    public static double MaxHp(this Kind k) => k == Kind.Player ? 100 : k.IsGround() ? k.Ground().Hp : k.Pilot().Hp;
}

public static class Rules
{
    public const double GunSiteRange = 1100, GunSiteRate = 7, TurretSpread = 0.075;
    /// <summary>An unknown aircraft is recognised from this near.</summary>
    public const double KnowRange = 2200;
    /// <summary>Points for a truck brought home, for finding out what an unknown is, and lost for shooting down a civilian.</summary>
    public const int TruckWorth = 400, KnowWorth = 300, CivilianCost = 3000;
    /// <summary>Bombs: how many in a row and seconds between them, how often a bomber can do that, metres within which they hurt, and how much.</summary>
    public const int BombRow = 5, BombLoads = 2;
    public const double BombGap = 0.3, BombBlast = 75, BombDamage = 260, Fall = 9.8;
    public const double WingmanDamage = 0.5;
    /// <summary>Another kill within this time raises the score multiplier.</summary>
    public const double ChainSeconds = 12;
    public const int ChainMax = 4;
    /// <summary>How hard your shot is to dodge. A good one is fired close, from behind, at someone who has just used up their dodge.</summary>
    public const double ShotNear = 700, ShotFar = 2200, NearChance = 0.45, FarChance = 1.35, FrontShot = 1.25, BreakRest = 6;
}

/// <summary>Difficulty. Changes what enemies do, not how much they can take.</summary>
public sealed record Level(string Label)
{
    public double Breaks { get; init; } = 1;        // multiplies BreakChance
    public int Slots { get; init; } = 2;            // enemies pressing you at once
    public double Gap { get; init; } = 3.4;         // seconds between enemy missiles at you
    public double Wait { get; init; } = 0.75;       // multiplies the time between each enemy's missiles
    public double Turn { get; init; } = 1.08;       // multiplies their turn rate
    public double StrikeBack { get; init; } = 0.65; // chance of attacking straight after shaking off a missile
    public double Nerve { get; init; } = 1.6;       // multiplies the chance of a counter-attack and shortens the circling before an attack
    public double Burst { get; init; } = 0.8;       // seconds of gunfire at a time
    public bool Low { get; init; } = true;          // whether they follow you down low
    public double Damage { get; init; } = 0.75;     // share of damage you take
    public static readonly Level Cadet = new("CADET: RELAXED") { Breaks = 0.3, Slots = 2, Gap = 4.5, Wait = 1, Turn = 1, StrikeBack = 0, Nerve = 1, Burst = 0.5, Low = false, Damage = 0.6 };
    public static readonly Level Pilot = new("PILOT: NORMAL");
    public static readonly Level Ace = new("ACE: HARD") { Breaks = 1.35, Slots = 3, Gap = 2.6, Wait = 0.55, Turn = 1.15, StrikeBack = 0.9, Nerve = 2.4, Burst = 1, Damage = 0.95 };
    public static readonly Level[] All = [Cadet, Pilot, Ace];
}

/// <summary>Special missiles the player carries besides the standard one.</summary>
public sealed record Arm(string Label, bool HitsGround, double Range, double Angle, double LockSeconds, int Targets, double Reload, int Ammo, double Speed, double Turn, double Seconds, double Damage, double Blast)
{
    public static readonly Arm[] All =
    [
        new("LONG AIR", false, 7000, 18, 1.4, 1, 7, 8, 950, 15, 11, 100, 0),
        new("4x AIR", false, 4500, 30, 1.1, 4, 12, 12, 700, 21, 8, 50, 0),
        new("LONG GROUND", true, 6500, 18, 1.2, 1, 7, 8, 750, 18, 13, 60, 90),
        new("4x GROUND", true, 3500, 30, 0.8, 4, 12, 12, 650, 24, 8, 50, 0),
    ];
}

/// <summary>The player's jets. Numbers multiply the shared flight settings.</summary>
public sealed record PlayerJet(string Id, string Name, string About, double Turn, double Speed, double Thrust, double Roll, double Armour /* 2 would halve damage */, double Air, double Ground /* share of the usual special missiles */, int[] Loadout)
{
    public FlightTuning Flight(FlightTuning t) => t.Scaled(Turn, Thrust, Speed, Roll);
    /// <summary>How many of special missile `weapon` (position in Arm.All plus one) it carries.</summary>
    public int Carried(int weapon) { var a = Arm.All[weapon - 1]; return (int)System.Math.Floor(a.Ammo * (a.HitsGround ? Ground : Air) + 0.5); }
    public static readonly PlayerJet[] All =
    [
        new("kestrel", "KESTREL", "Good at everything, best at nothing.", 1, 1, 1, 1, 1, 1, 1, [2, 3]),
        new("swift", "SWIFT", "The sharpest turner, but three missile hits finish it.", 1.18, 1.08, 1.12, 1.2, 0.75, 1.5, 0.5, [1, 2]),
        new("hammer", "HAMMER", "Shrugs off hits and carries twice the ground missiles, but turns slowly.", 0.86, 0.88, 0.9, 0.8, 1.6, 0.5, 2, [3, 4]),
    ];
}
