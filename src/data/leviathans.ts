import { vec, type Vec3 } from '../sim/math';
import type { GroundKind } from './tuning';

// The flying warships, as plain numbers. Hull space: x right, y up, z back, in metres from the middle. The nose is at -z.

/** A solid part of the hull. The same boxes are drawn and flown into. */
export interface Box {
  min: Vec3; max: Vec3;
  /** Front edge swept back by this many metres per metre from the middle. */
  sweep?: number;
}
export type Route =
  | { kind: 'circle'; radius: number }
  /** Two straight legs joined by half circles. */
  | { kind: 'oval'; leg: number; radius: number }
  /** Comes after the player, turning this many degrees a second, but stays within `radius` of its middle. */
  | { kind: 'hunt'; turn: number; radius: number }
  /** A circle low over the land, with the belly `gap` metres above the highest ground beneath it. */
  | { kind: 'crawl'; radius: number; gap: number };
export interface Leviathan {
  name: string;
  speed: number;
  height: number;
  route: Route;
  /** Where each kind of part sits, in the order they are added. */
  mounts: Partial<Record<GroundKind, Vec3[]>>;
  hull: Box[];
  /** Does the hull stop missiles, bullets and locks? */
  solid: boolean;
  /** Rooms of space other pilots keep out of. */
  keepOut: Box[];
  /** Both ends of the tunnel: its half width, half height, and where the doors are. They open on straight legs once unlocked. */
  tunnel?: { x: number; y: number; stern: number; bow: number; thick: number };
  /** Half of its width and length, for spreading explosions. */
  spread: { x: number; z: number };
  /** It hides in a storm: one bank of cloud for each `seeder`, in the same order. Balls in hull space, flattened like any cloud. */
  storm?: { x: number; y: number; z: number; r: number }[][];
  /** Drawn from a file in public/models. Left out, or not loaded: drawn as its boxes. */
  model?: string;
  /** Where its back breaks when it falls (z). Left out: it falls whole. */
  breakAt?: number;
}
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, sweep?: number): Box => ({ min: vec(x0, y0, z0), max: vec(x1, y1, z1), sweep });
/** The same box on both sides. */
const pair = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box[] => [box(x0, x1, y0, y1, z0, z1), box(-x1, -x0, y0, y1, z0, z1)];

/** 266 m across. Stops jets but not shots. */
const flagship: Leviathan = {
  name: 'FLAGSHIP', speed: 95, height: 3000, route: { kind: 'circle', radius: 5200 }, solid: false, model: 'flagship', spread: { x: 110, z: 40 },
  mounts: {
    engine: [vec(-105, 4, 38), vec(-55, 6, 42), vec(55, 6, 42), vec(105, 4, 38)],
    turret: [vec(0, -23, 5), vec(-80, 14, -5), vec(80, 14, -5)],
    launcher: [vec(-32, 20, 5), vec(32, 20, 5)],
    core: [vec(0, 26, 30)],
  },
  hull: [box(-130, 130, -9, 9, -35, 45, 0.3), box(-24, 24, -19, 19, -75, 75)],
  keepOut: [],
};

/**
 * A carrier 1,100 m long. A tunnel 160 x 90 m and 700 m long runs through it, open at both ends when the doors are.
 * The size comes from flying a simulated pilot through it: at 250 m/s a narrower one, or one that turns, is mostly walls.
 * The reactors sit in recesses in the tunnel walls, so they can only be seen from inside or right behind the stern.
 */
const drover: Leviathan = {
  name: 'DROVER', speed: 95, height: 1950, route: { kind: 'oval', leg: 9500, radius: 2200 }, solid: true, spread: { x: 130, z: 480 }, model: 'drover', breakAt: -110,
  tunnel: { x: 80, y: 45, stern: 350, bow: -350, thick: 12 },
  mounts: {
    bay: [vec(137, 0, -190), vec(-137, 0, -190), vec(137, 0, 190), vec(-137, 0, 190)],
    turret: [vec(-95, 101, -290), vec(95, 101, -290), vec(-95, 101, 290), vec(95, 101, 290)],
    vent: [vec(-45, 99, -230), vec(45, 99, -230), vec(-45, 99, 0), vec(45, 99, -60), vec(-45, 99, 230), vec(45, 99, 230)],
    reactor: [vec(88, 0, 100), vec(-88, 0, -230)],
  },
  hull: [
    box(-130, 130, 45, 95, -350, 350), box(-130, 130, -80, -45, -350, 350), // roof and floor
    // Walls, with a recess 85 m long for each reactor.
    box(80, 130, -45, 45, -350, 85), box(108, 130, -45, 45, 85, 170), box(80, 130, -45, 45, 170, 350),
    box(-130, -80, -45, 45, -350, -245), box(-130, -108, -45, 45, -245, -160), box(-130, -80, -45, 45, -160, 350),
    ...pair(90, 135, -55, 40, -550, -350), // two prongs at the bow
    ...pair(95, 155, -60, 65, 350, 550), // engine housings at the stern
    ...pair(130, 420, 5, 27, -60, 140), // wings
    box(45, 88, 95, 190, 90, 190), // bridge
  ],
  keepOut: [box(-200, 200, -150, 260, -620, 620), box(-480, 480, -50, 85, -130, 210)],
};

/** One quarter of the storm: heaps of cloud round a place on the hull. The quarters overlap in the middle. */
const bank = (sx: number, sz: number): { x: number; y: number; z: number; r: number }[] =>
  ([[0, 0, 390], [-190, 60, 330], [230, 40, 320], [120, 190, 300], [130, -170, 300], [380, 150, 230], [330, -160, 220], [20, 330, 250], [-60, -250, 260]] as const)
    .map(([x, z, r], i) => ({ x: sx * (260 + x), y: 20 + (i % 3) * 45 - (i % 2) * 60, z: sz * (190 + z), r }));
/**
 * A manta ray of a ship, 900 m across, that hunts inside a storm it makes itself. Missiles lose it in there, except while its pulse lights it up.
 * The same cloud hides you from the pulse. A broken storm maker leaves its bank of cloud behind, to hide in later.
 */
const whiteout: Leviathan = {
  name: 'WHITEOUT', speed: 110, height: 3000, route: { kind: 'hunt', turn: 3.2, radius: 3800 }, solid: true, spread: { x: 260, z: 260 }, model: 'whiteout',
  storm: [bank(1, -1), bank(-1, -1), bank(1, 1), bank(-1, 1)],
  mounts: {
    seeder: [vec(165, 20, -30), vec(-165, 20, -30), vec(330, 15, 115), vec(-330, 15, 115)],
    launcher: [vec(0, 46, -170), vec(0, 46, 150), vec(110, -17, 90), vec(-110, -17, 90)],
    turret: [vec(235, 17, 70), vec(-235, 17, 70), vec(0, -39, -150)],
    core: [vec(0, -40, 70)],
  },
  hull: [
    box(-66, 66, -35, 42, -330, 290), box(-30, 30, -16, 20, 290, 350), // body and tail
    ...pair(66, 190, -13, 16, -146, 208), ...pair(190, 320, -10, 12, -60, 203), ...pair(320, 450, -6, 9, 26, 197), // wings, in steps along their swept edge
    ...pair(98, 116, 10, 105, 130, 235), // fins
  ],
  keepOut: [box(-150, 150, -130, 190, -420, 420), box(-520, 520, -100, 120, -180, 280)],
};

/**
 * A fortress 860 m long and 560 m wide that crawls over the dunes on three ploughshares. Here y is 0 at its belly.
 * Its guns stand on top and can't fire through the deck, and its radar can't see you near the sand, so the way in is low and the safe place is underneath.
 * The skirts along its sides hide the lifters from anyone who isn't close and low; from bow and stern you can see right through.
 */
const plough: Leviathan = {
  name: 'PLOUGH', speed: 45, height: 400, route: { kind: 'crawl', radius: 2200, gap: 200 }, solid: true, spread: { x: 230, z: 380 }, model: 'plough',
  mounts: {
    lifter: [vec(95, -14, -210), vec(-95, -14, -210), vec(95, -14, 0), vec(-95, -14, 0), vec(95, -14, 210), vec(-95, -14, 210)],
    core: [vec(0, -18, 105)],
    vent: [vec(110, 134, -80), vec(-110, 134, -80), vec(110, 134, 80), vec(-110, 134, 80)],
    launcher: [vec(150, 136, -240), vec(-150, 136, -240), vec(150, 136, 270), vec(-150, 136, 270)],
    turret: [vec(235, 91, -340), vec(-235, 91, -340), vec(235, 91, 0), vec(-235, 91, 0), vec(235, 91, 370), vec(-235, 91, 370)],
  },
  hull: [
    box(-280, 280, 0, 85, -430, 430), box(-190, 190, 85, 130, -300, 330), box(-70, 70, 130, 235, 130, 300), // hull, upper deck, citadel
    ...pair(262, 280, -35, 0, -380, 380), // skirts
    box(-22, 22, -420, 0, -420, -330), ...pair(168, 212, -420, 0, -420, -330), // ploughshares, down into the sand
    ...pair(178, 202, -420, 0, 290, 340), // tail legs
  ],
  keepOut: [box(-340, 340, -450, 290, -560, 540)],
};
export const leviathans = { flagship, drover, whiteout, plough };
export type LeviathanName = keyof typeof leviathans;
