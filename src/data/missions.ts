import type { Region } from '../sim/regions';
import type { LeviathanName } from './leviathans';
import { targetInfo, type AnyKind, type Kind, type PilotType } from './tuning';
import { canyonX, terrainHeight } from '../sim/terrain';
import type { World } from '../sim/world';

/** A ring to fly through (training only). `up` is the height of its middle above the ground. */
export interface Ring {
  x: number; z: number; up: number; size: number;
  /** Only counts when you are lower than this above the ground. */
  below?: number;
}
export interface Stage {
  goal: string; // shown on screen
  radio?: string;
  spawn: AnyKind[];
  /** Kinds that must be destroyed to move on. Left out: everything. */
  need?: AnyKind[];
  /** Several ways to win, instead of `need`: destroying every kind of any one of these is enough. */
  either?: AnyKind[][];
  /** The leviathan's living bays each send out a fighter this often, up to `most` in the air. Only the first `paid` are worth points. */
  launches?: { kind: Kind; every: number; most: number; paid: number };
  /** open: its doors open on straight legs. burning: it is beaten, and falls when this stage ends. */
  hull?: 'open' | 'burning';
  /** The stage ends after this long, whoever is left. */
  seconds?: number;
  /** Rings to fly through in this order. You can skip one at a time. */
  route?: { goal: string; rings: Ring[] };
  /** Where the ground base stands. Left out: somewhere ahead of you. */
  at?: { x: number; z: number };
  /** Where along the canyon (its z) the first cruise missile starts. They fly north to the station. */
  run?: number;
}
/** A named enemy ace who joins the last stage if you flew well. Shooting him down and finishing the mission unlocks a paint (data/hangar.ts). */
export interface Rival {
  name: string; hint: string; radio: string; colour: number;
  earned: (w: World) => boolean;
  /** What sets him apart from an ordinary ACE. */
  style: Partial<PilotType>;
}
/** Time of day and weather. Looks only: it changes nothing in the rules. The colours are in render/mood.ts. */
export type Sky = 'noon' | 'dawn' | 'storm' | 'sunset' | 'night';
export interface Mission {
  id: string; name: string; briefing: string; tip: string; advice: string;
  start: { x: number; y: number; z: number; heading: number };
  sky: Sky;
  /** Where it is fought. New groups appear inside this region where possible. */
  region: Region;
  /** Left out in training. */
  rival?: Rival;
  /** A ring course without enemies, ranked by time alone. */
  training?: boolean;
  par: number; // seconds: finish by then for the whole time bonus
  /** What winning gives you for good. */
  prize?: string;
  /** Friendly radar station to protect. */
  station?: { x: number; z: number };
  /** The leviathan flies its route round this place. `heading`: the way its first straight leg goes. */
  boss?: { is: LeviathanName; x: number; z: number; heading?: number; /** Its lower, tighter circle once the engines are gone. */ low?: { radius: number; height: number } };
  stages: Stage[];
}

export const missions: Mission[] = [
  {
    id: 'first-light', name: '1. First Light', sky: 'dawn', region: 'snow', par: 150,
    briefing: 'Two trainee jets are testing our border in the White Reach. Send them home. Expect them to have friends.',
    tip: 'Turn to follow the arrow. Fire when the diamond turns red.',
    advice: 'SWIFT or KESTREL, with 4x AIR',
    start: { x: 9300, y: 1100, z: 9500, heading: 0 },
    rival: {
      name: 'FROST', hint: 'Shoot down both trainees within 45 seconds.', radio: 'One more, white wings. That is FROST! He only comes for good pilots.', colour: 0xe6eef2,
      earned: (w) => w.stageTimes[0] <= 45, style: { style: 'slash', floor: 180, trick: 'charge', turn: 0.85, thrust: 1.5, moves: ['climb', 'cloud'], counter: 1, patience: 99, shotAngle: -1 },
    },
    stages: [
      { goal: 'Shoot down the KITEs', radio: 'Two contacts ahead. Trainees, by the look of them.', spawn: ['kite', 'kite'] },
      { goal: 'Shoot down the ambush', radio: "New contacts, very fast! They were waiting for us!", spawn: ['bolt', 'bolt', 'jackal'] },
    ],
  },
  {
    id: 'low-road', name: '2. Low Road', sky: 'storm', region: 'desert', par: 260,
    briefing: 'Two fuel bases in the Red Waste feed the enemy front. Missile sites guard them, but their radar cannot see you below 130 metres. The dunes hide the way to the first one.',
    tip: 'Two ways in: fly low between the dunes and hit the fuel depots up close, or use LONG GROUND missiles from outside the red circles on your radar.',
    advice: 'HAMMER, with LONG GROUND',
    start: { x: -18500, y: 700, z: 12000, heading: -0.6 },
    rival: {
      name: 'MIRAGE', hint: 'Destroy the first base without being shot down or crashing.', radio: 'Someone noticed how you took that base. MIRAGE! Careful, he carries a lot of flares.', colour: 0xd9b36a,
      earned: (w) => w.stageDeaths[0] === 0, style: { flares: 8, flareChance: 0.85, breakChance: 0.6, moves: ['cloud', 'dive', 'break'] },
    },
    stages: [
      {
        goal: 'Destroy the first base', radio: 'The base is behind the dunes. Under 130 metres they are blind.', spawn: ['sam', 'flak', 'depot', 'depot'], at: { x: -22000, z: 4700 },
      },
      { goal: 'Destroy the second base', radio: 'Second base has two SAMs. Use the hills.', spawn: ['sam', 'sam', 'flak', 'flak', 'depot', 'depot'] },
      { goal: 'Shoot down the interceptors', radio: 'They have scrambled fighters! Fight your way out!', spawn: ['jackal', 'jackal', 'bolt'] },
    ],
  },
  {
    id: 'hold-the-line', name: '3. Hold the Line', sky: 'sunset', region: 'autumn', par: 240,
    briefing: 'Bombers are heading for our radar station in Emberwood. It can survive two bomb runs, not three.',
    tip: 'LONG AIR missiles reach the bombers early. 4x AIR hits several at once.',
    advice: 'SWIFT, with LONG AIR and 4x AIR',
    start: { x: -7000, y: 1400, z: -5000, heading: 1.2 },
    station: { x: -9000, z: -9000 },
    rival: {
      name: 'HARLEQUIN', hint: 'Let no bomber reach the station in the first attack.', radio: 'You annoyed someone. HARLEQUIN is with them! Do not overshoot him.', colour: 0x8c2f7a,
      earned: (w) => !!w.station && w.station.hp >= w.station.maxHp, style: { turn: 1.02, reaction: 0.2, moves: ['scissors', 'break'], counter: 1 },
    },
    stages: [
      { goal: 'Stop the bombers', radio: 'Bombers inbound for the station. Three of them.', spawn: ['ox', 'ox', 'ox', 'jackal', 'jackal'] },
      { goal: 'Stop the second attack', radio: 'Second group, from another side! A LANCER is with them. It shoots from far away!', spawn: ['ox', 'ox', 'ox', 'ox', 'jackal', 'jackal', 'lancer'] },
    ],
  },
  {
    id: 'leviathan', name: '4. Leviathan', sky: 'night', region: 'ash', par: 330, boss: { is: 'flagship', x: 9000, z: -16500, low: { radius: 4200, height: 1800 } },
    briefing: 'The enemy flagship is over the Cinderlands, where the last one fell: an aircraft the size of a town. Tear off its engines, beat its escort, then break its core.',
    tip: 'Its top guns cannot see below it, and only one gun covers its belly. Without engines it sinks, and then the volcano can hide you.',
    advice: 'HAMMER for the engines, SWIFT for the escort',
    start: { x: 14200, y: 2600, z: -12000, heading: 3.14 },
    rival: {
      name: 'VULTURE', hint: 'Destroy all five guns on the flagship before you attack its core.', radio: 'That is no ordinary ace. VULTURE! He leads their whole air force!', colour: 0x2b2b30,
      earned: (w) => !w.enemies().some((f) => f.kind === 'turret' || f.kind === 'launcher'), style: { counter: 1, patience: 1, missileWait: 4 },
    },
    stages: [
      { goal: 'Destroy the four engines', radio: "There it is. That thing shouldn't be able to fly.", spawn: ['engine', 'engine', 'engine', 'engine', 'turret', 'turret', 'turret', 'launcher', 'launcher'], need: ['engine'] },
      { goal: 'Shoot down the escort', radio: "It's sinking! Keep the volcano between you and its guns. Escorts inbound!", spawn: ['jackal', 'jackal', 'jackal'], need: ['jackal'] },
      { goal: 'Destroy the core', radio: 'The core is open! Watch out, their ace is here!', spawn: ['core', 'ace'], need: ['core'] },
    ],
  },
  {
    id: 'last-salvo', name: '5. Last Salvo', sky: 'noon', region: 'green', par: 230,
    briefing: 'Their flagship is gone, so they are firing everything they have left. Cruise missiles are flying through the Heartland canyon, too low for our radar, towards the station at its north end. It can survive two hits, not three.',
    tip: 'The canyon walls block your lock. Get in behind the missiles, or dive on them from right above. They never dodge.',
    advice: 'SWIFT, with 4x AIR and 4x GROUND',
    start: { x: canyonX(9600), y: 800, z: 9600, heading: 0.1 },
    station: { x: canyonX(-7300) + 800, z: -7300 },
    rival: {
      name: 'NEEDLE', hint: 'Fly under a bridge in the canyon.', radio: 'Did you see that? He followed you under the bridge. NEEDLE is here!', colour: 0x3f9a8c,
      earned: (w) => w.underBridge, style: { floor: 40, thrust: 1.35, turn: 0.98, moves: ['dive', 'break', 'scissors'] },
    },
    stages: [
      { goal: 'Stop the cruise missiles', radio: 'Three cruise missiles ahead, down in the canyon! Get in behind them!', spawn: ['dart', 'dart', 'dart'], run: 7600 },
      { goal: 'Destroy the launch base', radio: 'Found where they come from! West of the canyon. Hit it before they reload.', spawn: ['sam', 'flak', 'depot', 'depot'], at: { x: -3200, z: 1500 } },
      { goal: 'Stop the last salvo', radio: 'Too late, they launched the rest! Five missiles from the south, with fighters!', spawn: ['dart', 'dart', 'dart', 'dart', 'dart', 'jackal', 'jackal'], need: ['dart'], run: 7000 },
    ],
  },
  {
    // Keep new missions at the end: saved paint choices are positions in a list built from this one.
    id: 'drover', name: '6. The Drover', sky: 'dawn', region: 'autumn', par: 300, boss: { is: 'drover', x: -10000, z: -9000, heading: 0.524 },
    briefing: 'The flagship was the smallest of them. DROVER is a carrier over a kilometre long, and it is launching fighters over Emberwood. Shut its bays, then break what keeps it flying: go in through the stern, or work from the outside.',
    tip: 'The stern doors only open while it flies straight. Line up from far behind, slow down to about 250 m/s and stay in the middle. When the reactors go, fire follows you through the tunnel: go to full power. Vents on its back are the safer way.',
    advice: 'SWIFT or KESTREL. Bring 4x GROUND for the vents',
    start: { x: -13000, y: 1950, z: -3000, heading: 0.524 },
    stages: [
      { goal: 'Destroy the launch bays', radio: 'Look at the size of it! Four bays, two on each side. Shut them before it empties its hangars!', spawn: ['bay', 'bay', 'bay', 'bay', 'turret', 'turret', 'turret', 'turret'], need: ['bay'], launches: { kind: 'jackal', every: 40, most: 4, paid: 4 } },
      { goal: 'Destroy both reactors or all six vents', radio: 'Bays are shut! Two ways to finish it: fly in through the stern, or burn the vents on its back.', spawn: ['reactor', 'reactor', 'vent', 'vent', 'vent', 'vent', 'vent', 'vent'], either: [['reactor'], ['vent']], hull: 'open' },
      { goal: "Bonus: catch the officer's jet", radio: "It's burning! Get clear before it falls! Someone important is running from the bow. Your choice!", spawn: ['courier'], hull: 'burning', seconds: 60 },
    ],
  },
  {
    id: 'whiteout', name: '7. Whiteout', sky: 'night', region: 'snow', par: 330, boss: { is: 'whiteout', x: 11500, z: 0, heading: 3.6 },
    briefing: 'Something is crossing the White Reach inside a storm that no forecast shows. WHITEOUT makes its own weather and hunts from inside it. Missiles lose it in the cloud, but every 15 seconds it sends out a pulse of light to find you.',
    tip: 'Be in cloud when the pulse comes and it cannot see you, but you can see it: fire while it glows. Break a storm maker and its cloud stays behind for you to hide in.',
    advice: 'KESTREL or HAMMER. Bring 4x GROUND', prize: 'STORM SIGHT: cloud slows your locks half as much, in every mission, and shows you what hides in it',
    start: { x: 8500, y: 3100, z: -6000, heading: 2.6 },
    stages: [
      { goal: 'Destroy the storm makers', radio: "That's no weather. It's in there, and it's coming for us! Get into its cloud and wait for the light!", spawn: ['seeder', 'seeder', 'seeder', 'seeder', 'launcher', 'launcher', 'launcher', 'launcher', 'turret', 'turret', 'turret'], need: ['seeder'] },
      { goal: 'Destroy the core', radio: 'Its storm is gone! The core is under its belly. Two LANCERS are covering it, so stay near the cloud it left!', spawn: ['core', 'lancer', 'lancer'], need: ['core'] },
    ],
  },
  {
    id: 'plough', name: '8. Plough', sky: 'sunset', region: 'desert', par: 260, boss: { is: 'plough', x: -19000, z: 3000, heading: 0.6 },
    briefing: 'PLOUGH is a fortress as big as a town, crawling over the Red Waste on three ploughshares. Its deck is covered in guns, but they all point up and out. Nothing guards the gap between its belly and the sand.',
    tip: 'Stay below 130 metres above the ground and its radar cannot see you, and its missiles lose you too. Come in from the bow or the stern, fly between the legs and hit the lifters over your head. It sinks with every one you break, so the gap gets lower.',
    advice: 'KESTREL or HAMMER. Bring 4x GROUND', prize: 'LOW PROFILE: ground radar loses you below 195 metres instead of 130, in every mission',
    start: { x: -13700, y: 420, z: 8200, heading: -0.9 },
    stages: [
      { goal: 'Destroy the six lifters', radio: "That's not a hill, it's moving! Stay low, get underneath, and shoot what holds it up!", spawn: ['lifter', 'lifter', 'lifter', 'lifter', 'lifter', 'lifter', 'launcher', 'launcher', 'launcher', 'launcher', 'turret', 'turret', 'turret', 'turret', 'turret', 'turret'], need: ['lifter'] },
      { goal: 'Destroy the core or all four vents', radio: "It's nearly on the sand! Two ways to finish it: the core under its belly, or the vents on its deck, right among the guns!", spawn: ['core', 'vent', 'vent', 'vent', 'vent', 'jackal', 'jackal'], either: [['core'], ['vent']] },
    ],
  },
];

const course = (goal: string, radio: string, rings: Ring[]): Stage[] => [{ goal, radio, spawn: [], need: [], route: { goal, rings } }];
const vx = 9000, vz = -16500; // the volcano
/** Flight school: rings, no enemies. */
export const training: Mission[] = [
  {
    id: 't-dunes', name: 'Dunes', training: true, sky: 'noon', region: 'desert', par: 44,
    briefing: 'Learn to fly low. Under 130 metres missile sites cannot see you, so every ring here only counts below that height.',
    tip: 'Small corrections with W and S. Look past the ring to the next one.', advice: 'KESTREL',
    start: { x: -16800, y: 300, z: 12700, heading: 0.06 },
    stages: course('Follow the dunes, below 130 m', 'Stay low, and stay smooth.', [[-16642, 10236], [-16539, 8940], [-16590, 7641], [-16798, 6358], [-17157, 5108], [-17663, 3911], [-18309, 2783], [-19085, 1740]].map(([x, z]) => ({ x, z, up: 70, size: 150, below: 130 }))),
  },
  {
    id: 't-canyon', name: 'Canyon', training: true, sky: 'dawn', region: 'green', par: 66,
    briefing: 'Learn to turn. Eleven rings down the Heartland canyon, under two bridges, between walls of rock.',
    tip: 'Start each turn early. Ctrl + Space + A or D turns hardest, but you sink.', advice: 'SWIFT or KESTREL',
    start: { x: canyonX(9000), y: 420, z: 9000, heading: 0.3 },
    stages: course('Fly down the canyon', 'In you go. Bridges ahead: go under them.', [7400, 6200, 5200, 4000, 2800, 1600, 400, -900, -2200, -3400, -4600].map((z) => ({ x: canyonX(z), z, up: 125, size: 95 }))),
  },
  {
    id: 't-towers', name: 'Stone towers', training: true, sky: 'sunset', region: 'autumn', par: 40,
    briefing: 'Learn to thread gaps. Six rings lead down off a ridge and between the stone towers of Emberwood.',
    tip: 'Slow down with Ctrl before a tight gap, and speed up again after it.', advice: 'SWIFT',
    start: { x: -16816, y: 1550, z: -13481, heading: 2.86 },
    stages: course('Slip between the towers', 'Drop off the ridge, then thread the towers.', [{ x: -16260, z: -11560, up: 850, size: 300 }, ...[[-15216, -9977], [-14168, -8383], [-13276, -7401], [-11990, -6328], [-11303, -5329]].map(([x, z], i) => ({ x, z, up: [150, 150, 270, 230, 230][i], size: 140 }))]),
  },
  {
    id: 't-volcano', name: 'Volcano', training: true, sky: 'night', region: 'ash', par: 95,
    briefing: 'Learn to climb and dive. Rings wind up the side of the volcano, cross its crater and drop down the far side.',
    tip: 'Hold Space on the climb. Cross the crater shallow: a steep dive leaves no room to pull out.', advice: 'SWIFT or KESTREL',
    start: { x: 13300, y: 900, z: -11900, heading: 0 },
    stages: course('Climb the volcano and cross the crater', 'Follow the slope up. The crater is the last test.', [
      ...[[0.35, 4300, 350], [-0.05, 3700, 350], [-0.5, 3200, 380], [-1.05, 2800, 420], [-1.7, 2500, 450]].map(([a, r, up]) => ({ x: vx + Math.cos(a) * r, z: vz + Math.sin(a) * r, up, size: 200 })),
      ...[[6700, -18900, 1950], [5200, -17700, 2150], [5400, -16100, 2250], [6900, -15500, 2300]].map(([x, z, y]) => ({ x, z, up: y - terrainHeight(x, z), size: 220 })),
      { x: vx, z: vz, up: 290, size: 170 },
      { x: 11300, z: -17300, up: 1950 - terrainHeight(11300, -17300), size: 220 },
    ]),
  },
];

export type Rank = 'S' | 'A' | 'B' | 'C';
export const scoring = { timeBonus: 2000, deathCost: 500, S: 1.25, A: 0.95, B: 0.6 };
/** Points on offer without chains, plus the whole time bonus. */
export const fairScore = (m: Mission): number => m.stages.reduce((sum, s) => {
  const worth = (kinds: AnyKind[]): number => s.spawn.filter((k) => kinds.includes(k)).reduce((n, k) => n + targetInfo(k).points, 0);
  // Where there are several ways to win, only the cheapest is expected of you.
  const ways = s.either?.map(worth) ?? [0];
  return sum + worth(s.spawn) - ways.reduce((a, b) => a + b, 0) + Math.min(...ways) + (s.launches ? s.launches.paid * targetInfo(s.launches.kind).points : 0);
}, scoring.timeBonus);
/** Training: seconds, plus a few for every ring you missed. */
export const missedRing = 5;
export const rankByTime = (m: Mission, seconds: number): Rank => (seconds <= m.par ? 'S' : seconds <= m.par * 1.2 ? 'A' : seconds <= m.par * 1.5 ? 'B' : 'C');
export function rankFor(m: Mission, score: number): Rank {
  const share = score / fairScore(m);
  return share >= scoring.S ? 'S' : share >= scoring.A ? 'A' : share >= scoring.B ? 'B' : 'C';
}
