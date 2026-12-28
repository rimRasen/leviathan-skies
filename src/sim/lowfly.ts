import type { JetState } from './flight';
import { add, clamp, dot, lerpVec, normalize, scale, vec, type Vec3 } from './math';
import { terrainHeight, underground } from './terrain';

// How enemies follow you down low: feel for a clear way near the one they want, turning along a valley before climbing out of it.

/** Metres above the ground (or sea) that pilots keep when nobody draws them lower. */
export const SAFE_FLOOR = 180;
/** A target below this is worth following down. */
export const LOW_TARGET = 250;
const LOOK = 4, TICK = 0.25, BANK = 0.5; // seconds looked ahead, between samples, and to roll into a turn
/** Directions to try, as turn and climb in radians, cheapest first: climbing costs more than turning. */
const tries = [0, 12, -12, 25, -25, 45, -45, 70, -70].flatMap((turn) => [0, 8, 20, 40].map((climb) => ({ turn: turn * 0.01745, climb: climb * 0.01745 })))
  .map((o) => ({ ...o, cost: Math.abs(o.turn) + 1.6 * o.climb })).sort((a, b) => a.cost - b.cost);

export const heightOver = (p: Vec3): number => p.y - Math.max(0, terrainHeight(p.x, p.z));

/** Where the path points after turning towards `aim` for one TICK. */
function swing(path: Vec3, aim: Vec3, rate: number): Vec3 {
  const angle = Math.acos(clamp(dot(path, aim), -1, 1));
  return angle <= rate * TICK ? aim : normalize(lerpVec(path, aim, (rate * TICK) / angle));
}

/** Seconds until flying towards `aim` comes closer to the ground than `floor`; LOOK if it stays clear. `rate`: turn rate in rad/s. */
function clearFor(jet: JetState, aim: Vec3, floor: number, rate: number): number {
  let path = jet.path, p = jet.pos;
  for (let t = TICK; t <= LOOK; t += TICK) {
    if (t > BANK) path = swing(path, aim, rate);
    p = add(p, scale(path, jet.speed * TICK));
    if (p.y < floor || underground(p.x, p.y - floor, p.z)) return t;
  }
  return LOOK;
}

const PULL = 7, MARGIN = 40, LATER = 1.5; // seconds a pull-out is followed, metres it must clear, seconds of flying on that must stay possible
/** Seconds until the ground when turning to `aim` now and to `up` after `wait`; PULL if it gets away. */
function pullsOut(jet: JetState, aim: Vec3, wait: number, up: Vec3, rate: number): number {
  let path = jet.path, p = jet.pos;
  for (let t = TICK; t <= PULL; t += TICK) {
    if (t <= wait) path = swing(path, aim, rate);
    else if (t > wait + BANK) path = swing(path, up, rate);
    p = add(p, scale(path, jet.speed * TICK));
    if (p.y < MARGIN || underground(p.x, p.y - MARGIN, p.z)) return t;
  }
  return PULL;
}
/** For pilots who dive fast and turn badly. Null while there is still time to fly on towards `aim` and pull out later; else the way to pull out now. */
export function pullOut(jet: JetState, aim: Vec3, rate: number): Vec3 | null {
  const flat = Math.hypot(jet.path.x, jet.path.z) || 1, x = jet.path.x / flat, z = jet.path.z / flat;
  const ways = [0, 1, -1].map((side) => normalize(vec(x - z * side, 1.3, z + x * side))); // straight up, or over either shoulder
  if (ways.some((up) => pullsOut(jet, aim, LATER, up, rate) >= PULL)) return null;
  let best = ways[0], longest = 0;
  for (const up of ways) { const t = pullsOut(jet, aim, 0, up, rate); if (t > longest) { longest = t; best = up; } }
  return best;
}

/** The direction nearest to `want` that keeps `floor` metres off the ground. Prefers to keep to `last`, so it doesn't dither between two ways. */
export function steerClear(jet: JetState, want: Vec3, last: Vec3 | null, floor: number, rate: number): Vec3 {
  if (clearFor(jet, want, floor, rate) >= LOOK) return want;
  const flat = Math.hypot(want.x, want.z), heading = flat > 0.05 ? Math.atan2(want.x, -want.z) : Math.atan2(jet.path.x, -jet.path.z), rise = Math.atan2(want.y, flat);
  const options = tries.slice(1).map((o) => {
    const up = Math.min(1.2, rise + o.climb), a = heading + o.turn, dir = vec(Math.sin(a) * Math.cos(up), Math.sin(up), -Math.cos(a) * Math.cos(up));
    return { dir, cost: o.cost + (last ? 0.4 * Math.acos(clamp(dot(dir, last), -1, 1)) : 0) };
  }).sort((a, b) => a.cost - b.cost);
  let best = want, longest = 0;
  for (const { dir } of options) {
    const t = clearFor(jet, dir, floor, rate);
    if (t >= LOOK) return dir;
    if (t > longest) { longest = t; best = dir; }
  }
  return normalize(vec(best.x, 1.4, best.z)); // no way through: climb on the side with most room
}
