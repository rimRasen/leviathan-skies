import { expect, it } from 'vitest';
import { fairScore, missions, training, rankFor, type Mission } from '../src/data/missions';
import { defaultAssist as A, defaultFlight as F, defaultWeapons as W } from '../src/data/tuning';
import { scriptedPilot } from '../src/dev/autoplay';
import { add, vec } from '../src/sim/math';
import { neutralControls } from '../src/sim/pilot';
import { regionName } from '../src/sim/regions';
import { World } from '../src/sim/world';

const isIn = (m: Mission, p: { x: number; z: number }): number => (regionName(p.x, p.z) === m.region ? 1 : 0);
function play(m: Mission, limit = 900, idle = false) {
  const w = new World(F, A, W, [], true);
  w.begin(m);
  const log: string[] = [], fly = scriptedPilot(w), drift = { ...neutralControls(), autopilot: true };
  let fails = 0, hits = 0, inside = 0, steps = 0;
  for (let i = 0; i < limit * 120 && !w.result; i++) {
    if (idle) w.step(drift); else fly();
    if (i % 120 === 0) { steps++; inside += isIn(m, w.jet.pos); }
    for (const e of w.events.splice(0)) {
      if (e.type === 'stage') log.push(`${Math.round(w.clock)}s ${e.goal}`);
      if (e.type === 'crashed') { log.push(`${Math.round(w.clock)}s down`); if (w.failed) fails++; }
      if (e.type === 'hit' && e.on === w.player) hits++;
      if (e.type === 'bombed') log.push(`${Math.round(w.clock)}s bombed`);
    }
  }
  return { w, log, fails, hits, inside: Math.round((inside / steps) * 100) };
}

for (const m of missions) it(`${m.name} can be finished`, () => {
  const { w, log, hits, inside } = play(m);
  console.log('MISSION', m.id, JSON.stringify(w.result), 'fair', fairScore(m), `hits ${hits}, ${inside}% in ${m.region} |`, log.join(' | '), w.enemies().map((e) => (e.kind ?? '') + Math.round(e.hp)).join(','));
  expect(w.result).not.toBeNull();
  expect(inside, 'share of the fight in its own region').toBeGreaterThan(50);
}, 120000);

it('bombers left alone destroy the station', () => {
  expect(play(missions[2], 300, true).fails).toBeGreaterThan(0);
}, 60000);

it('the flagship barely sees you from below', () => {
  const hits = (offset: number): number => {
    const w = new World(F, A, W, [], false), p = w.player;
    w.begin(missions[3]);
    let n = 0;
    for (let i = 0; i < 40 * 120; i++) {
      w.step(neutralControls());
      p.hp = 100; p.jet.pos = add(w.boss!.pos, vec(150, offset, 500)); p.jet.path = w.boss!.path; p.jet.speed = 95;
      n += w.events.splice(0).filter((e) => e.type === 'hit' && e.on === p).length;
    }
    return n;
  };
  const above = hits(300), below = hits(-300);
  console.log('BOSS hits in 40 s: above', above, 'below', below);
  expect(below).toBeLessThan(above * 0.7);
});

it('ranks reward more than just finishing', () => {
  for (const m of missions) {
    expect(rankFor(m, fairScore(m) * 1.3)).toBe('S');
    expect(rankFor(m, fairScore(m) * 0.3)).toBe('C');
  }
});

it('missions cover every region and start in their own, with bases inside it', () => {
  expect(new Set(missions.map((m) => m.region)).size).toBe(5);
  for (const m of missions) {
    const w = new World(F, A, W, [], false);
    w.begin(m);
    expect(regionName(w.jet.pos.x, w.jet.pos.z), m.name).toBe(m.region);
    if (m.station) expect(regionName(m.station.x, m.station.z)).toBe(m.region);
    for (let i = 0; i < 600; i++) w.step({ ...neutralControls(), autopilot: true });
    for (const e of w.enemies()) if (e.kind !== 'ox' && !m.station) expect(regionName(e.jet.pos.x, e.jet.pos.z), `${m.name}: ${e.kind}`).toBe(m.region);
  }
});

it('rings are flown in order, one miss is forgiven, and a crash keeps the ones you passed', () => {
  const w = new World(F, A, W, [], false), still = { ...neutralControls(), autopilot: true }, to = (i: number, up = 0): void => { w.jet.pos = add(w.rings[i].pos, vec(0, up, 0)); w.step(still); };
  w.begin(training[0]);
  while (w.stage < 0) w.step(still);
  expect(w.rings.length).toBe(8);
  to(0, 90); expect(w.ringsDone).toBe(0); // inside the ring but above 130 m
  to(2); expect(w.ringsDone).toBe(0); // two rings too far
  to(1); expect(w.ringsDone).toBe(2); // one missed ring is forgiven
  w.respawn();
  expect(w.ringsDone).toBe(2);
  expect(Math.hypot(w.jet.pos.x - w.rings[1].pos.x, w.jet.pos.z - w.rings[1].pos.z)).toBeLessThan(20);
  for (let i = 2; i < 8; i++) to(i);
  expect(w.nextRing()).toBeNull();
  expect(w.result?.bonus).toBe(1); // the missed one costs time
});

it('combat missions have no rings; every training course can be flown', () => {
  expect(missions.some((m) => m.stages.some((s) => s.route))).toBe(false);
  for (const m of training) {
    const { w, log } = play(m, 300);
    console.log('TRAINING', m.id, w.result?.rank, w.result?.time.toFixed(0), 'missed', w.result?.bonus, 'down', w.deaths, '|', w.result ? '' : log.slice(-3).join(' | ') + ' ring ' + w.ringsDone);
    expect(w.result, m.name).not.toBeNull();
    expect(regionName(m.start.x, m.start.z), m.name).toBe(m.region);
  }
}, 120000);

it('flying well brings the rival out, and the mission waits for him', () => {
  for (const m of missions.filter((o) => o.rival)) {
    const w = new World(F, A, W, [], false), still = { ...neutralControls(), autopilot: true };
    w.begin({ ...m, rival: { ...m.rival!, earned: () => true } });
    for (let i = 0; i < 120 * 60 && !w.enemies().some((f) => f.callsign); i++) { w.player.hp = 100; w.jet.pos.y = Math.max(w.jet.pos.y, 3000); for (const f of w.needed()) w.combat.destroy(f, w.player); w.step(still); }
    const rival = w.enemies().find((f) => f.callsign)!;
    expect(rival?.callsign, m.name).toBe(m.rival!.name);
    for (let i = 0; i < 120 * 3; i++) { w.player.hp = 100; for (const f of w.needed()) w.combat.destroy(f, w.player); w.step(still); }
    expect(w.result, `${m.name} waits`).toBeNull();
    w.combat.destroy(rival, w.player);
    for (let i = 0; i < 240; i++) w.step(still);
    expect(w.result?.rival, m.name).toBe(m.rival!.name);
  }
});
