import { expect, it } from 'vitest';
import { missions } from '../src/data/missions';
import { defaultAssist, defaultFlight, defaultWeapons, stormRules } from '../src/data/tuning';
import { length, sub, type Vec3 } from '../src/sim/math';
import { neutralControls } from '../src/sim/pilot';
import { terrainHeight } from '../src/sim/terrain';
import { World } from '../src/sim/world';

const mission = missions.find((m) => m.id === 'whiteout')!;
/** The fight, just begun. `hold` keeps the player at a place on the hull (or wherever it says) for a number of seconds. */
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
  hold(4, (x) => x.boss!.place({ x: 0, y: 1500, z: 4000 }));
  return { w, hold };
}
const seeders = (w: World) => w.combat.fighters.filter((f) => f.kind === 'seeder' && f.alive);

it('hides its parts in its storm, except while the pulse shows them', () => {
  const { w, hold } = fight(), dark: number[] = [], lit: number[] = [];
  hold(stormRules.every * 2, (x) => x.boss!.place({ x: 0, y: 1500, z: 4000 }), () => (w.boss!.lit > 0.2 && w.boss!.lit < stormRules.lit - 0.2 ? lit : w.boss!.lit === 0 ? dark : []).push(Math.max(...seeders(w).map((f) => f.cover))));
  expect(Math.max(...lit)).toBe(0);
  expect(Math.min(...dark.slice(20))).toBeGreaterThan(0.6);
});

it('fires missiles only while it is lit, and not at someone hidden in its cloud', () => {
  const shots = (at: Vec3): { all: number; dark: number } => {
    const { w, hold } = fight(), n = { all: 0, dark: 0 };
    w.events.length = 0;
    hold(stormRules.every * 3, (x) => x.boss!.place(at), () => { for (const e of w.events.splice(0)) if (e.type === 'launch' && e.by.kind === 'launcher') { n.all++; if (!w.boss!.lit) n.dark++; } });
    return n;
  };
  const open = shots({ x: 0, y: 900, z: 2500 }), hidden = shots({ x: 250, y: 120, z: 330 });
  expect(open.all).toBeGreaterThan(0);
  expect(open.dark).toBe(0);
  expect(hidden.all).toBe(0);
});

it('leaves a bank of cloud behind when a storm maker breaks', () => {
  const { w, hold } = fight(), b = w.boss!, f = seeders(w)[1], n = b.design.mounts.seeder!.findIndex((m) => m.x === f.mount!.x && m.z === f.mount!.z);
  const lobe = b.design.storm![n][0], spot = b.place(lobe);
  w.combat.destroy(f, w.player);
  hold(30, (x) => x.boss!.place({ x: 0, y: 1500, z: 4000 }));
  expect(b.banks.filter((k) => k.loose)).toHaveLength(1);
  expect(length(sub(b.pos, spot))).toBeGreaterThan(1500);
  expect(b.fogAt(spot)).toBeGreaterThan(0.9);
});

it('makes one new storm when its core is half gone', () => {
  const { w, hold } = fight(), away = (x: World): Vec3 => x.boss!.place({ x: 0, y: 1500, z: 4000 });
  for (const f of seeders(w)) w.combat.destroy(f, w.player);
  hold(5, away);
  const core = w.enemies().find((f) => f.kind === 'core')!;
  expect(w.boss!.fogAt(core.jet.pos)).toBeLessThan(1);
  core.hp = core.maxHp * 0.4;
  hold(stormRules.grow + 2, away);
  expect(w.boss!.banks).toHaveLength(8);
  expect(w.boss!.fogAt(core.jet.pos)).toBeGreaterThan(0.6);
  hold(5, away);
  expect(w.boss!.banks).toHaveLength(8);
});

it('comes after the player, but stays over its own mountains and clear of them', () => {
  const { w, hold } = fight(), b = w.boss!, middle = { x: mission.boss!.x, z: mission.boss!.z };
  let low = Infinity, far = 0;
  const look = (): void => { low = Math.min(low, b.pos.y - terrainHeight(b.pos.x, b.pos.z)); far = Math.max(far, Math.hypot(b.pos.x - middle.x, b.pos.z - middle.z)); };
  for (const [x, z] of [[1, 0], [0, -1], [-1, 0]]) {
    const spot = { x: middle.x + x * 3000, y: 3500, z: middle.z + z * 3000 };
    let near = Infinity;
    hold(120, () => spot, () => { look(); near = Math.min(near, Math.hypot(b.pos.x - spot.x, b.pos.z - spot.z)); });
    expect(near).toBeLessThan(1200);
  }
  hold(120, () => ({ x: middle.x + 15000, y: 3500, z: middle.z }), look);
  expect(low).toBeGreaterThan(500);
  expect(far).toBeLessThan(6500);
});

it('gives storm sight: locks through cloud come quicker', () => {
  const wait = (sight: boolean): number => {
    const { w, hold } = fight(); w.combat.stormSight = sight;
    const f = seeders(w)[0]; let steps = 0;
    hold(4, (x) => {
      const p = x.boss!.place({ x: 165, y: 60, z: 1300 }), h = Math.atan2(x.boss!.path.x, -x.boss!.path.z);
      x.jet.rot = { x: 0, y: Math.sin(-h / 2), z: 0, w: Math.cos(h / 2) }; x.jet.path = x.boss!.path; x.jet.speed = 110; x.boss!.pulseIn = 9; x.boss!.lit = 0; x.player.target = f;
      return p;
    }, () => { if (w.player.lock < 1) steps++; });
    return steps;
  };
  expect(wait(true)).toBeLessThan(wait(false) * 0.75);
});
