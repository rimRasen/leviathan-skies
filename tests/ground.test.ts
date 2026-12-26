import { expect, it } from 'vitest';
import { defaultAssist as A, defaultFlight as F, defaultWeapons as W, arms, groundRules } from '../src/data/tuning';
import { World } from '../src/sim/world';
import { noTrigger } from '../src/sim/combat';
import { createJet } from '../src/sim/flight';
import { terrainHeight } from '../src/sim/terrain';
import { neutralControls } from '../src/sim/pilot';
import { length, normalize, sub, vec, type Vec3 } from '../src/sim/math';

/** Attacks a real base from `range` metres away at `height` above it. Returns kills out of missiles fired. */
function strike(range: number, height: number, weapon: number) {
  const w = new World(F, A, W, [['sam', 'flak', 'depot', 'sam', 'flak']]);
  for (let i = 0; i < 120 * 4; i++) w.step(neutralControls());
  const c = w.combat, me = w.player, foes = w.enemies(), at = foes[2].jet.pos, out = { fired: 0, hit: 0 };
  me.jet = createJet(vec(at.x, at.y + height, at.z + range), 0, 250);
  c.select(me, weapon); me.target = foes[0]; me.lock = 1;
  for (const f of foes.slice(0, arms[weapon - 1]?.targets ?? 0)) me.locks.set(f, 1);
  c.events = [];
  const aim = (p: Vec3) => ({ ...neutralControls(), aim: normalize(sub(p, me.jet.pos)) });
  c.fly(me, aim(at), { ...noTrigger(), missile: true }, F, 1 / 120);
  out.fired = c.missiles.filter((m) => m.owner === me).length;
  for (let i = 0; i < 120 * 7; i++) c.step(1 / 120);
  out.hit = c.events.filter((e) => e.type === 'destroyed' && e.by === me).length;
  return out;
}
it('missiles reach ground targets from normal attack heights', () => {
  for (const special of [0, 3, 4]) for (const [range, height] of [[2000, 600], [2200, 300], [1500, 200], [2300, 130]]) {
    const r = strike(range, height, special);
    expect(r.hit, `${range} m, ${height} m up, weapon ${special}`).toBeGreaterThanOrEqual(r.fired * 0.75);
  }
});

/** Flies at a guarded base from 8 km out with one missile type, fires at each lock, then turns for home. */
function raid(weapon: number, turnAt: number) {
  const w = new World(F, A, W, [['sam', 'flak', 'sam', 'flak', 'depot']]);
  for (let i = 0; i < 120 * 4; i++) w.step(neutralControls());
  const me = w.player, at = w.enemies()[4].jet.pos, out = { weapon, kills: 0, shotAt: 0, hurt: 0, died: 0, seconds: 0 };
  me.jet = createJet(vec(at.x, at.y + 1800, at.z + 8000), 0, 250);
  w.combat.select(me, weapon);
  let home = false;
  for (let i = 0; i < 120 * 150 && !out.died; i++) {
    const t = noTrigger(), foe = me.target, c = neutralControls();
    const near = Math.min(...w.enemies().map((f) => length(sub(f.jet.pos, me.jet.pos))));
    if (near < turnAt) home = true;
    if (near > 7500) home = false;
    const level = at.y + 1800 - me.jet.pos.y; // holds its height unless it has to dive in close
    if (foe && !home) c.aim = normalize(vec(foe.jet.pos.x - me.jet.pos.x, near < 3000 ? foe.jet.pos.y - me.jet.pos.y : level, foe.jet.pos.z - me.jet.pos.z));
    else c.aim = normalize(vec(me.jet.pos.x - at.x, level * 3, me.jet.pos.z - at.z));
    if (me.jet.pos.y < terrainHeight(me.jet.pos.x, me.jet.pos.z) + 500 && near > 1500) c.aim = normalize(vec(me.jet.path.x, 0.8, me.jet.path.z));
    c.throttle = home ? 1 : 0.5;
    t.missile = i % 60 === 0 && (weapon ? [...me.locks.values()].some((l) => l >= 1) : me.lock >= 1);
    w.step(c, t);
    for (const e of w.events.splice(0)) {
      if (e.type === 'destroyed' && e.by === me) out.kills++;
      if (e.type === 'launch' && e.by !== me) out.shotAt++;
      if (e.type === 'hit' && e.on === me) out.hurt++;
      if (e.type === 'crashed') out.died++;
    }
    if (!w.enemies().length) { out.seconds = i / 120; break; }
  }
  return out;
}
it('long-range missiles clear a base from outside its reach', () => {
  const far = raid(3, groundRules.samRange + 500), near = raid(0, 900), four = raid(4, 1500);
  console.log('RAID', JSON.stringify([far, near, four]));
  expect(far.kills).toBeGreaterThanOrEqual(4);
  expect(far.shotAt).toBe(0);
  expect(near.shotAt).toBeGreaterThan(0);
});
