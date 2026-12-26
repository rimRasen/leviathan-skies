import { expect, it } from 'vitest';
import { defaultAssist as A, defaultFlight as F, defaultWeapons as W, type AnyKind } from '../src/data/tuning';
import { leadPoint, noTrigger } from '../src/sim/combat';
import { dot, forwardOf, length, normalize, scale, sub, vec } from '../src/sim/math';
import { neutralControls } from '../src/sim/pilot';
import { terrainHeight } from '../src/sim/terrain';
import { World } from '../src/sim/world';

/** Plays one kind of wave with a simple chasing player and measures the shape of the fight. */
function shape(kinds: AnyKind[], seconds = 240) {
  const w = new World(F, A, W, [kinds]), p = w.player;
  const n = { near: 0, headOn: 0, bothLocked: 0, chasing: 0, behindMe: 0, kills: 0, deaths: 0 }, moods = new Set<string>();
  for (let i = 0; i < seconds * 120; i++) {
    const c = neutralControls(), t = noTrigger(), foe = p.target;
    c.autopilot = !foe;
    if (foe) {
      const range = length(sub(foe.jet.pos, p.jet.pos));
      c.aim = normalize(sub(leadPoint(p, foe, W.gunSpeed), p.jet.pos)); c.throttle = range > 1500 ? 1 : 0.6;
      t.missile = p.lock >= 1 && i % 300 === 0; t.gun = range < 700;
      if (terrainHeight(p.jet.pos.x + p.jet.path.x * 600, p.jet.pos.z + p.jet.path.z * 600) + 250 > p.jet.pos.y + p.jet.path.y * 600) c.aim = normalize(vec(p.jet.path.x, 0.6, p.jet.path.z));
    }
    const m = w.combat.threats(p)[0];
    if (m && length(sub(m.pos, p.jet.pos)) < 700) { c.autopilot = false; c.aim = null; c.stickX = 1; c.highG = true; c.throttle = 1; }
    w.step(c, t);
    for (const e of w.events.splice(0)) { if (e.type === 'crashed') n.deaths++; if (e.type === 'destroyed' && e.by === p) n.kills++; }
    for (const f of w.enemies()) if (f.mind) {
      const to = sub(f.jet.pos, p.jet.pos), range = length(to), dir = scale(to, 1 / range);
      if (range > 3500) continue;
      moods.add(f.mind.mood); n.near++;
      const his = -dot(forwardOf(f.jet.rot), dir), mine = dot(forwardOf(p.jet.rot), dir);
      if (his > 0.9 && mine > 0.8) n.headOn++;
      if (f.lock >= 1 && f.target === p && p.target === f && p.lock >= 1) n.bothLocked++;
      if (his < 0 && mine > 0.8) n.chasing++;
      if (his > 0.8 && mine < 0) n.behindMe++;
    }
  }
  const share = (v: number) => Math.round((v / Math.max(1, n.near)) * 1000) / 10;
  return { headOn: share(n.headOn), bothLocked: share(n.bothLocked), chasing: share(n.chasing), behindMe: share(n.behindMe), kills: n.kills, deaths: n.deaths, moods: moods.size };
}
const groups: AnyKind[][] = [['kite', 'kite'], ['jackal', 'jackal'], ['ace', 'jackal'], ['bolt', 'bolt']];
it('fights are chases, not head-on charges', () => {
  for (const g of groups) {
    const s = shape(g);
    if (process.env.LOOK) { console.log('SHAPE', g.join('+'), JSON.stringify(s)); continue; }
    if (g[0] === 'bolt') continue; // charging head-on is what a BOLT does
    expect(s.headOn, `${g} head-on`).toBeLessThan(12);
    expect(s.chasing, `${g} chasing`).toBeGreaterThan(s.headOn);
  }
});
