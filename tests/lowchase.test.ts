import { expect, it } from 'vitest';
import { defaultAssist as A, defaultFlight as F, defaultWeapons as W, levels, type Kind, type LevelName } from '../src/data/tuning';
import { Combat } from '../src/sim/combat';
import { createJet } from '../src/sim/flight';
import { LOW_TARGET, SAFE_FLOOR, heightOver, steerClear } from '../src/sim/lowfly';
import { dot, length, normalize, sub, vec, type Vec3 } from '../src/sim/math';
import { canyonX, terrainHeight } from '../src/sim/terrain';

const SPEED = 250;
/** The player on rails down the canyon, 90 m above the river, with one enemy 1200 m behind. Shares of the time, and lowest height. */
function chase(kind: Kind, level: LevelName, from: number, seconds = 40) {
  const c = new Combat(F, A, W);
  c.level = levels[level];
  const at = (z: number): Vec3 => vec(canyonX(z), Math.max(0, terrainHeight(canyonX(z), z)) + 90, z);
  const way = (z: number): Vec3 => normalize(vec(canyonX(z - 5) - canyonX(z), 0, -5)), turn = (d: Vec3): number => Math.atan2(d.x, -d.z);
  let z = from;
  const me = c.addFighter(createJet(at(z), turn(way(z)), SPEED), 0, null), start = at(z + 1100);
  const foe = c.addFighter(createJet(vec(start.x, start.y + 130, start.z), turn(way(z + 1100)), SPEED), 1, kind);
  foe.mind!.mood = 'attack'; foe.target = me;
  const log = { low: 0, near: 0, lowest: Infinity, crashed: false }, steps = seconds * 120;
  for (let i = 0; i < steps && foe.alive; i++) {
    z += way(z).z * SPEED / 120;
    me.prevPos = me.jet.pos; me.jet = createJet(at(z), turn(way(z)), SPEED); me.hp = 100; me.alive = true;
    c.step(1 / 120);
    const up = heightOver(foe.jet.pos);
    log.lowest = Math.min(log.lowest, up);
    if (up < LOW_TARGET) log.low += 1 / steps;
    if (length(sub(me.jet.pos, foe.jet.pos)) < 1500) log.near += 1 / steps;
  }
  log.crashed = !foe.alive;
  return log;
}
const starts = [9000, 2500, -1500, 16000];
const average = (runs: ReturnType<typeof chase>[], k: 'low' | 'near'): number => runs.reduce((sum, r) => sum + r[k], 0) / runs.length;

for (const kind of ['jackal', 'ace'] as const) it(`flying low through the canyon does not shake off a ${kind}`, () => {
  const runs = starts.map((z) => chase(kind, 'pilot', z));
  console.log('low chase', kind, JSON.stringify(runs));
  expect(average(runs, 'low')).toBeGreaterThan(0.5);
  expect(average(runs, 'near')).toBeGreaterThan(0.75);
  expect(runs.some((r) => r.crashed)).toBe(false);
});
it('a BOLT that dives at someone in the canyon pulls out again', () => {
  const runs = starts.flatMap((z) => (['cadet', 'pilot', 'ace'] as const).map((level) => chase('bolt', level, z)));
  console.log('low chase bolt', JSON.stringify(runs));
  expect(runs.filter((r) => r.crashed).length).toBeLessThanOrEqual(1);
});
it('trainees, and everyone on Cadet, stay up: flying low is still a way out', () => {
  for (const [kind, level] of [['kite', 'pilot'], ['jackal', 'cadet']] as const) {
    const runs = starts.map((z) => chase(kind, level, z));
    console.log('low chase', kind, level, JSON.stringify(runs));
    expect(average(runs, 'low')).toBeLessThan(0.35);
  }
});
it('steering turns along the canyon instead of climbing out of it', () => {
  // Where the canyon bends, flying straight on ends in the wall.
  let bends = 0, turned = 0;
  for (let z = 14000; z > -14000; z -= 500) {
    const jet = createJet(vec(canyonX(z), 100, z), Math.atan2(canyonX(z - 5) - canyonX(z), 5), SPEED);
    const way = steerClear(jet, jet.path, null, 60, 0.25);
    if (way === jet.path) continue;
    bends++;
    if (way.y < 0.2 && dot(way, jet.path) < 0.995) turned++;
  }
  expect(bends).toBeGreaterThan(10);
  expect(turned / bends).toBeGreaterThan(0.6);
  // Over open sky it changes nothing.
  const high = createJet(vec(0, 4000, 0));
  expect(steerClear(high, high.path, null, SAFE_FLOOR, 0.25)).toBe(high.path);
});
it('an enemy that hits the ground while chasing you is your kill', () => {
  for (const mood of ['attack', 'extend'] as const) {
    const c = new Combat(F, A, W), me = c.addFighter(createJet(vec(0, 3000, -2000)), 0, null), h = terrainHeight(9000, 9000);
    const foe = c.addFighter(createJet(vec(9000, h + 2.1, 9000)), 1, 'jackal');
    foe.jet.path = vec(0, -1, 0); foe.mind!.mood = mood; foe.target = me;
    c.step(1 / 120);
    const down = c.events.find((e) => e.type === 'destroyed');
    expect(down?.by ?? null).toBe(mood === 'attack' ? me : null);
    expect(foe.alive).toBe(false);
  }
});
