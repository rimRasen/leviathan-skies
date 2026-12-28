// Every handling number in one place. Metres, seconds and degrees.
// Aimed at Ace Combat 8: heavy, with momentum. Its real numbers are unpublished, so only
// the 500 km/h post-stall limit is sourced (see RESEARCH.md). Tune the rest live (O).

export const defaultFlight = {
  // Speed
  maxSpeed: 600,
  cruiseSpeed: 250,
  maxThrust: 36, // m/s² at full afterburner
  airbrake: 25, // m/s²
  throttleSeconds: 0.5, // time constant: about 95% of the change after 3x this
  gravity: 12, // m/s² gained in a vertical dive

  // Turning: nose rate in degrees per second at each speed
  turnAtStall: 14,
  bestTurnSpeed: 140,
  bestTurnRate: 27,
  turnAtCruise: 21,
  turnAt400: 11,
  turnAtMax: 7,
  pushRatio: 0.5, // nose-down rate compared with nose-up
  yawRatio: 0.2,
  rollRate: 180,
  pitchSeconds: 0.18, // how quickly the nose responds: higher feels heavier
  rollSeconds: 0.12,
  yawSeconds: 0.35,
  slideSeconds: 0.32, // momentum: how long the jet keeps going the old way after the nose turns

  // Cost of turning
  turnDrag: 15, // m/s² lost in a full turn at cruise speed
  highGTurn: 2.1,
  highGSink: 40, // m/s of height lost while it lasts: the wings can't hold the jet up as well
  highGDrag: 65, // m/s² lost on top: hold it too long and you stall

  // Post-stall manoeuvres (Cobra, Kulbit)
  postStallSpeed: 138.9, // 500 km/h
  postStallRate: 170, // degrees per second
  postStallDrag: 34, // m/s²

  // Stall
  stallStart: 80,
  stallFull: 55,
  stallNoseDrop: 28,
  ceiling: 12000,
};
export type FlightTuning = typeof defaultFlight;

export const defaultAssist = {
  aimGain: 2.4, // how hard the autopilot chases its aim point
  rollGain: 3.2,
  yawLean: 0.09, // how far the wings lean into a yaw, for looks
  levelBias: 0.22, // pull towards wings-level when steering gently
};
export type AssistTuning = typeof defaultAssist;

export const defaultFeel = {
  expert: false, // off: Standard steering
  highGTypeB: false, // on: brake + hard steering is enough for a high-G turn
  mousePitchSensitivity: 1,
  mouseTurnStrength: 1, // sideways mouse points the nose; banking and hard turns are A/D
  // Off: pulling back (S, stick or mouse down) climbs. On: that dives.
  invertMouse: false,
  invertKeys: false,
  invertPad: false,
  level: 'pilot' as 'cadet' | 'pilot' | 'ace', // difficulty: see `levels`
  view: 'chase' as 'chase' | 'cockpit' | 'nose', // camera, remembered between flights
  lowGraphics: false, // fewer cloud blobs and less sharpness, for slower computers
  fullscreen: true, // go full screen when flying: the only way to keep Ctrl+W from closing the tab
  volume: 0.7,
  music: 0.4,
  cameraDistance: 21,
  cameraHeight: 4.5,
  cameraLag: 0.22,
  fovSlow: 58,
  fovFast: 86,
  speedFov: 1, // how much of that widening you get: 0 keeps the view still
  shake: 1,
  flashes: true, // off: lightning, explosions and hits light up much less
  streaks: 1,
};
export type FeelTuning = typeof defaultFeel;
/** Starting values when the system asks for reduced motion. The player can still change them. */
export const calmFeel = { shake: 0, speedFov: 0.3, flashes: false } satisfies Partial<FeelTuning>;

export const defaultWeapons = {
  // Missiles
  lockRange: 2500, // m
  lockAngle: 24, // degrees off the nose
  lockSeconds: 0.8,
  missileSpeed: 700,
  missileTurn: 21, // degrees per second
  dodgeRange: 1000, // m: closer than this, a high-G turn or post-stall flip cuts its tracking
  dodgeGrip: 0.12, // to this share
  missileSeconds: 6,
  missileDamage: 50,
  reloadSeconds: 4, // each of two rails
  missiles: 80,
  // Gun
  gunRate: 20, // rounds per second
  gunSpeed: 1100,
  gunDamage: 7,
  gunRadius: 9, // generous on purpose
  gunRange: 1100,
  ammo: 1600,
  flareRegrow: 25, // seconds until the player gets one flare back
  // Clouds. 'Cover' runs from 0 in clear air to 1 deep inside.
  cloudLock: 0.75, // full cover slows locking by this share
  cloudRange: 0.4, // and shortens lock range by this share
  cloudBlind: 0.9, // seconds of deep cover until a missile loses you
  // Flares
  flares: 4,
  flareRange: 1300, // too early does nothing
};
export type WeaponTuning = typeof defaultWeapons;

/** How each kind of pilot fights. They all obey the player's physics, scaled by `turn` and `thrust`. */
export interface PilotType {
  label: string;
  hp: number;
  points: number;
  turn: number; // share of the player's turn rate
  thrust: number; // share of the player's engine power
  floor: number; // metres above the ground it dares to follow you down to. 180: stays up there, and hops over hills instead of steering round them
  style: 'dogfight' | 'slash' | 'bomber' | 'sniper' | 'cruise' | 'runner'; // runner: only gets away. slash: fast pass, fire, run, come back
  /** What sets it apart. panic: weaves wildly when locked. flank: waits behind you, not beside you. overshoot: brakes hard so a chaser flies past. */
  trick: 'panic' | 'flank' | 'charge' | 'overshoot' | 'none';
  /** What it does when you line up on it. None: only its trick. */
  moves: ('break' | 'climb' | 'dive' | 'scissors' | 'cloud')[];
  /** Chance, after shaking you off, of turning on you at once, even face to face. */
  counter: number;
  /** Seconds of circling without a shot before it presses one attack anyway. */
  patience: number;
  /** Shoots from this far round: 0 is side-on, -1 is face to face. */
  shotAngle: number;
  reaction: number; // seconds between decisions
  missileWait: number; // seconds between its missiles
  flares: number;
  flareChance: number; // per missile that gets close
  dodgeChance: number;
  breakChance: number; // dodges with a high-G turn, which really shakes missiles. For an average shot; see `shotRules`
}
export const pilotTypes = {
  /** Trainee: one missile kills it. */
  kite: { label: 'KITE', hp: 50, points: 100, turn: 0.65, thrust: 0.9, floor: 180, style: 'dogfight', reaction: 0.8, missileWait: 14, flares: 0, flareChance: 0, dodgeChance: 0.35, breakChance: 0.1, trick: 'panic', counter: 0, patience: 99, shotAngle: 0.1, moves: ['break', 'dive'] },
  /** Standard dogfighter. */
  jackal: { label: 'JACKAL', hp: 100, points: 250, turn: 0.8, thrust: 1, floor: 70, style: 'dogfight', reaction: 0.45, missileWait: 8, flares: 2, flareChance: 0.35, dodgeChance: 0.6, breakChance: 0.6, trick: 'flank', counter: 0.5, patience: 5, shotAngle: -0.25, moves: ['break', 'dive', 'scissors', 'cloud'] },
  /** Fast but turns badly: catch it as it comes in or runs. */
  bolt: { label: 'BOLT', hp: 80, points: 250, turn: 0.65, thrust: 1.7, floor: 180, style: 'slash', reaction: 0.5, missileWait: 6, flares: 2, flareChance: 0.5, dodgeChance: 0.3, breakChance: 0.4, trick: 'charge', counter: 1, patience: 99, shotAngle: -1, moves: ['climb', 'cloud'] },
  /** Shakes off careless missiles: get close or use the gun. */
  ace: { label: 'ACE', hp: 180, points: 1000, turn: 0.95, thrust: 1.15, floor: 50, style: 'dogfight', reaction: 0.25, missileWait: 5, flares: 4, flareChance: 0.5, dodgeChance: 0.9, breakChance: 0.95, trick: 'overshoot', counter: 0.8, patience: 2, shotAngle: -0.45, moves: ['break', 'climb', 'scissors', 'dive', 'cloud'] },
  /** Bomber: flies straight for the station and ignores you. */
  ox: { label: 'OX', hp: 100, points: 400, turn: 0.4, thrust: 0.6, floor: 180, style: 'bomber', reaction: 1, missileWait: 99, flares: 1, flareChance: 0.3, dodgeChance: 0, breakChance: 0, trick: 'none', counter: 0, patience: 99, shotAngle: 1, moves: [] },
  /** Sniper: keeps its distance and fires long-range missiles. Close in, hide, or outrange it. */
  lancer: { label: 'LANCER', hp: 90, points: 400, turn: 0.75, thrust: 0.95, floor: 180, style: 'sniper', reaction: 0.5, missileWait: 16, flares: 2, flareChance: 0.6, dodgeChance: 0.6, breakChance: 0.6, trick: 'none', counter: 0, patience: 99, shotAngle: 1, moves: [] },
  /** Cruise missile: follows the canyon at a steady speed and never dodges. The canyon walls are what protects it. */
  dart: { label: 'CRUISE MISSILE', hp: 40, points: 300, turn: 1, thrust: 1, floor: 180, style: 'cruise', reaction: 1, missileWait: 99, flares: 0, flareChance: 0, dodgeChance: 0, breakChance: 0, trick: 'none', counter: 0, patience: 99, shotAngle: 1, moves: [] },
  /** An officer leaving a beaten leviathan: runs, weaves and burns flares, but never shoots. */
  courier: { label: "OFFICER'S JET", hp: 90, points: 1500, turn: 0.7, thrust: 1.3, floor: 180, style: 'runner', reaction: 0.5, missileWait: 99, flares: 3, flareChance: 0.6, dodgeChance: 0.5, breakChance: 0.4, trick: 'none', counter: 0, patience: 99, shotAngle: 1, moves: [] },
  wingman: { label: 'ROOK', hp: 100, points: 0, turn: 0.85, thrust: 1.25, floor: 90, style: 'dogfight', reaction: 0.4, missileWait: 10, flares: 4, flareChance: 0.6, dodgeChance: 0.8, breakChance: 0.3, trick: 'none', counter: 0.5, patience: 6, shotAngle: -0.3, moves: ['break', 'climb', 'scissors'] },
} satisfies Record<string, PilotType>;
export type Kind = keyof typeof pilotTypes;
/** Cruise missiles: speed, height above the canyon floor, distance between them. */
export const cruise = { speed: 185, height: 105, gap: 650 };

/** Targets on the ground. */
export const groundTypes: Record<'sam' | 'flak' | 'depot' | 'station' | 'engine' | 'turret' | 'launcher' | 'core' | 'bay' | 'vent' | 'reactor' | 'seeder' | 'lifter', { label: string; hp: number; points: number; fires?: 'missiles' | 'guns'; wide?: number /* metres added to how near a shot must pass */ }> = {
  /** Fires missiles at whatever it can see. Fly low or behind a hill and it can't. */
  sam: { label: 'SAM', hp: 50, points: 300, fires: 'missiles' },
  /** Dangerous close up, harmless from far away. */
  flak: { label: 'AA GUN', hp: 40, points: 150, fires: 'guns' },
  /** Blows up everything near it. */
  depot: { label: 'FUEL DEPOT', hp: 50, points: 200 },
  /** Ours: a radar station to protect. */
  station: { label: 'STATION', hp: 100, points: 0 },
  // Parts of the flagship.
  engine: { label: 'ENGINE', hp: 150, points: 500 },
  turret: { label: 'TURRET', hp: 50, points: 200, fires: 'guns' },
  launcher: { label: 'LAUNCHER', hp: 50, points: 300, fires: 'missiles' },
  core: { label: 'CORE', hp: 400, points: 3000 },
  // Parts of the DROVER. Both reactors pay 2,000 more than all six vents: that is the reward for flying inside.
  bay: { label: 'LAUNCH BAY', hp: 100, points: 400, wide: 12 },
  vent: { label: 'VENT', hp: 100, points: 200 },
  reactor: { label: 'REACTOR', hp: 50, points: 1600, wide: 14 },
  /** Makes a quarter of WHITEOUT's storm. */
  seeder: { label: 'STORM MAKER', hp: 100, points: 500, wide: 8 },
  /** Holds PLOUGH up. Hangs under its belly. */
  lifter: { label: 'LIFTER', hp: 150, points: 500, wide: 10 },
};
export type GroundKind = keyof typeof groundTypes;
export type AnyKind = Kind | GroundKind;
export const isGround = (k: AnyKind | null): k is GroundKind => k !== null && k in groundTypes;
export const targetInfo = (k: AnyKind): { label: string; hp: number; points: number } => (isGround(k) ? groundTypes[k] : pilotTypes[k]);

export const groundRules = {
  samRange: 4200,
  samFloor: 130, // metres above the ground: lower than this, its radar can't pick you out
  samLockSeconds: 2.2,
  samWait: 13, // seconds between its missiles
  launcherWait: 22, // the same, on the flagship
  flakRange: 1100,
  flakRate: 7, // rounds per second, in bursts
  flakSpread: 0.05,
  turretSpread: 0.075, // guns on the flagship
  depotBlast: 110, // metres
};

/** WHITEOUT: a leviathan that hides in a storm of its own making, and lights itself up to find you. */
export const stormRules = {
  every: 15, // seconds from one pulse to the next
  lit: 5, // how long each pulse shows its parts through the cloud, and lets it fire
  charge: 3, // warning before a pulse
  hide: 0.6, // cloud this deep hides you from the pulse
  haze: 0.3, // how white the storm looks from inside, compared with other cloud: you must see the hull in time
  grow: 8, // seconds a new storm takes to spread
  sight: 0.45, // the storm sight you win: cloud hinders your locks this much as before
};

/** PLOUGH: a fortress that crawls over the dunes. Its radar misses anything lower than `groundRules.samFloor`. */
export const crawlRules = {
  settle: 12, // metres it sinks for each lifter lost
  sinkRate: 4, // metres a second, while it settles
  lowProfile: 1.5, // the prize: every ground radar loses you this many times higher up
};

export const groupRules = {
  wingmanDamage: 0.5,
  waveGap: 6, // seconds of calm between waves
  chainSeconds: 12, // another kill within this time raises the score multiplier
  chainMax: 4,
};

/** How hard your shot is to dodge. A good one is fired close, from behind, at someone who has just used up their dodge. */
export const shotRules = {
  near: 700, far: 2200, // fired from nearer or further than this makes no more difference
  nearChance: 0.45, farChance: 1.35, // the enemy's breakChance is multiplied by this
  front: 1.25, // and by this when it sees the missile coming from ahead
  rest: 6, // seconds after a hard break before it can do another: the time to fire again
};

/** Difficulty. Changes what enemies do, not how much they can take. */
export interface Level {
  label: string;
  breaks: number; // multiplies breakChance
  slots: number; // enemies pressing you at once
  gap: number; // seconds between enemy missiles at you
  wait: number; // multiplies the time between each enemy's missiles
  turn: number; // multiplies their turn rate
  strikeBack: number; // chance of attacking straight after shaking off a missile, instead of flying level for a moment
  nerve: number; // multiplies the chance of a counter-attack and shortens the circling before an attack
  burst: number; // seconds of gunfire at a time
  low: boolean; // whether they follow you down low
  damage: number; // share of damage you take
}
export const levels = {
  cadet: { label: 'Cadet: relaxed', breaks: 0.3, slots: 2, gap: 4.5, wait: 1, turn: 1, strikeBack: 0, nerve: 1, burst: 0.5, low: false, damage: 0.6 },
  pilot: { label: 'Pilot: normal', breaks: 1, slots: 2, gap: 3.4, wait: 0.75, turn: 1.08, strikeBack: 0.65, nerve: 1.6, burst: 0.8, low: true, damage: 0.75 },
  ace: { label: 'Ace: hard', breaks: 1.35, slots: 3, gap: 2.6, wait: 0.55, turn: 1.15, strikeBack: 0.9, nerve: 2.4, burst: 1, low: true, damage: 0.95 },
} satisfies Record<string, Level>;
export type LevelName = keyof typeof levels;

/** Each wave teaches or mixes something. After the last one they repeat. */
export const waves: AnyKind[][] = [
  ['kite', 'kite'],
  ['jackal', 'kite', 'kite'],
  ['sam', 'flak', 'depot', 'depot', 'kite'],
  ['bolt', 'bolt'],
  ['lancer', 'kite', 'kite'],
  ['jackal', 'jackal', 'bolt'],
  ['sam', 'sam', 'flak', 'flak', 'depot', 'depot', 'jackal'],
  ['ace', 'jackal', 'jackal'],
];

/** Special missiles the player carries besides the standard one, in the order the weapon key steps through them. */
export interface Arm {
  label: string; hits: 'air' | 'ground';
  range: number; angle: number; lockSeconds: number;
  targets: number; // how many it locks and fires at together
  reload: number; ammo: number;
  speed: number; turn: number; seconds: number; damage: number;
  blast: number; // metres around the impact that take the same damage
}
/** What a LANCER fires: slower to turn than anything else, so there is time to act. */
export const sniper = { min: 2600, range: 6000, angle: 20, aimSeconds: 2.5, damage: 60 };
export const arms: Arm[] = [
  // Reaches far and nearly kills outright, but turns poorly: for bombers and jets that haven't seen you.
  { label: 'LONG AIR', hits: 'air', range: 7000, angle: 18, lockSeconds: 1.4, targets: 1, reload: 7, ammo: 8, speed: 950, turn: 15, seconds: 11, damage: 100, blast: 0 },
  { label: '4x AIR', hits: 'air', range: 4500, angle: 30, lockSeconds: 1.1, targets: 4, reload: 12, ammo: 12, speed: 700, turn: 21, seconds: 8, damage: 50, blast: 0 },
  // Fired from outside a missile site's reach (samRange). The blast takes neighbours with it.
  { label: 'LONG GROUND', hits: 'ground', range: 6500, angle: 18, lockSeconds: 1.2, targets: 1, reload: 7, ammo: 8, speed: 750, turn: 18, seconds: 13, damage: 60, blast: 90 },
  { label: '4x GROUND', hits: 'ground', range: 3500, angle: 30, lockSeconds: 0.8, targets: 4, reload: 12, ammo: 12, speed: 650, turn: 24, seconds: 8, damage: 50, blast: 0 },
];
