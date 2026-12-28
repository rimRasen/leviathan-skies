import { expect, it } from 'vitest';
import { missions } from '../src/data/missions';
import { crawlRules, defaultAssist, defaultFlight, defaultWeapons, groundRules } from '../src/data/tuning';
import { scriptedPilot } from '../src/dev/autoplay';
import type { Vec3 } from '../src/sim/math';
import { neutralControls } from '../src/sim/pilot';
import { regionName } from '../src/sim/regions';
import { terrainHeight } from '../src/sim/terrain';
import { World } from '../src/sim/world';

const mission = missions.find((m) => m.id === 'plough')!;
/** The fight, just begun. `hold` keeps the player at one place for a number of seconds. */
function fight(): { w: World; hold: (seconds: number, at: (w: World) => Vec3, each?: () => void) => void } {
  const w = new World(defaultFlight, defaultAssist, defaultWeapons, [], false);
  w.begin(mission);
  const hold = (seconds: number, at: (w: World) => Vec3, each?: () => void): void => {
    for (let i = 0; i < seconds * 120; i++) {
      w.jet.pos = at(w); w.player.hp = 100;
      w.step(neutralControls());
      each?.();
    }
  };
  hold(4, away);
  return { w, hold };
}
const away = (w: World): Vec3 => w.boss!.place({ x: 0, y: 3000, z: 9000 });
const ground = (p: Vec3): number => terrainHeight(p.x, p.z);
const of = (w: World, kind: string) => w.combat.fighters.filter((f) => f.kind === kind && f.alive);
/** Metres between its belly and the ground at the tightest spot under the hull. */
const gap = (w: World): number => {
  let least = Infinity;
  for (let x = -250; x <= 250; x += 100) for (let z = -400; z <= 400; z += 100) { const p = w.boss!.place({ x, y: 0, z }); least = Math.min(least, p.y - ground(p)); }
  return least;
};

it('crawls all round its circle with room to fly under it, and stays in the desert', () => {
  const { w } = fight(), b = w.boss!;
  let least = Infinity, most = 0, desert = true, climb = 0;
  for (let i = 0; i < 330; i++) {
    const y = b.pos.y;
    for (let k = 0; k < 120; k++) b.step(1 / 120, []);
    const g = gap(w);
    least = Math.min(least, g); most = Math.max(most, g); climb = Math.max(climb, Math.abs(b.pos.y - y));
    desert &&= regionName(b.pos.x, b.pos.z) === 'desert';
  }
  expect(least).toBeGreaterThan(170);
  expect(most).toBeLessThan(330);
  expect(climb).toBeLessThan(10);
  expect(desert).toBe(true);
});

it('sinks with every lifter lost, and still leaves a way through', () => {
  const { w, hold } = fight(), b = w.boss!, before = b.gap;
  const first = of(w, 'lifter')[0];
  w.combat.destroy(first, w.player); hold(5, away);
  expect(b.gap).toBeCloseTo(before - crawlRules.settle);
  for (const f of of(w, 'lifter')) w.combat.destroy(f, w.player);
  hold(20, away);
  expect(b.gap).toBeCloseTo(before - crawlRules.settle * 6);
  expect(gap(w)).toBeGreaterThan(100);
  expect(of(w, 'core')).toHaveLength(1);
});

it('hides its lifters from above and from the side, but not from below or astern', () => {
  const { w } = fight(), b = w.boss!, lifter = of(w, 'lifter')[2], p = lifter.mount!;
  const open = (x: number, y: number, z: number): boolean => !b.blocks(b.place({ x, y, z }), b.place({ x: p.x, y: p.y - 4, z: p.z }));
  expect(open(p.x, 700, p.z)).toBe(false);
  expect(open(1500, 10, p.z)).toBe(false);
  expect(open(p.x, -120, p.z + 200)).toBe(true);
  expect(open(p.x, -90, 1200)).toBe(true);
});

it('knows when you are underneath', () => {
  const { w } = fight(), b = w.boss!;
  expect(b.under(b.place({ x: 0, y: -80, z: 0 }))).toBe(true);
  expect(b.under(b.place({ x: 0, y: 300, z: 0 }))).toBe(false);
  expect(b.under(b.place({ x: 400, y: -80, z: 0 }))).toBe(false);
});

it('fires missiles at someone high, not at someone low', () => {
  const shots = (up: number, profile = false): number => {
    const { w, hold } = fight(); let n = 0;
    w.combat.lowProfile = profile; w.events.length = 0;
    hold(25, (x) => { const p = x.boss!.place({ x: 900, y: 0, z: 1900 }); return { ...p, y: Math.max(0, ground(p)) + up }; }, () => { for (const e of w.events.splice(0)) if (e.type === 'launch' && e.by.kind === 'launcher' && e.by.target === w.player) n++; });
    return n;
  };
  expect(shots(groundRules.samFloor - 20)).toBe(0);
  expect(shots(700)).toBeGreaterThan(0);
  // The prize: LOW PROFILE.
  expect(shots(groundRules.samFloor * crawlRules.lowProfile - 10, true)).toBe(0);
});

it('comes to rest on the sand and stays there when it is beaten, by the core or by the vents', () => {
  for (const way of ['core', 'vent']) {
    const { w, hold } = fight(), b = w.boss!;
    for (const f of of(w, 'lifter')) w.combat.destroy(f, w.player);
    hold(5, away);
    for (const f of of(w, way)) w.combat.destroy(f, w.player);
    let gone = false;
    hold(30, away, () => { gone ||= b.gone; });
    expect(gone, way).toBe(true);
    expect(w.result, way).not.toBeNull();
    const at = b.pos.y - ground(b.pos);
    expect(at).toBeGreaterThan(-60);
    expect(at).toBeLessThan(130);
  }
});

it('can be won by the scripted pilot', () => {
  const w = new World(defaultFlight, defaultAssist, defaultWeapons, [], true);
  w.begin(mission);
  const fly = scriptedPilot(w, true);
  for (let i = 0; i < 500 * 120 && !w.result; i++) { fly(); w.events.length = 0; }
  expect(w.result).not.toBeNull();
}, 90000);
