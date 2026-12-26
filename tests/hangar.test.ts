import { describe, expect, it } from 'vitest';
import { carried, cleanHangar, flightOf, jets } from '../src/data/hangar';
import { missions } from '../src/data/missions';
import { defaultAssist as A, defaultFlight as F, defaultWeapons as W, sniper } from '../src/data/tuning';
import { scriptedPilot } from '../src/dev/autoplay';
import { noTrigger } from '../src/sim/combat';
import { maxTurnRate } from '../src/sim/flight';
import { length, sub, vec } from '../src/sim/math';
import { neutralControls } from '../src/sim/pilot';
import { World } from '../src/sim/world';

const equipped = (jet: number, loadout = jets[jet].loadout): World => {
  const w = new World(F, A, W, [], true);
  w.equip({ jet, loadout: [...loadout], paint: 0 });
  return w;
};

describe('hangar', () => {
  it('jets really differ: turn rate, armour, missiles', () => {
    const rate = (i: number) => maxTurnRate(250, flightOf(jets[i], F));
    expect(rate(1)).toBeGreaterThan(rate(0) * 1.1);
    expect(rate(2)).toBeLessThan(rate(0) * 0.92);
    expect(carried(jets[2], 3)).toBe(2 * carried(jets[0], 3));
    const hurt = (i: number) => { const w = equipped(i); w.combat['damage'](w.player, 50, w.player, vec(0, 0, 0), 'missile'); return 100 - w.player.hp; };
    expect(hurt(1)).toBeGreaterThan(hurt(0));
    expect(hurt(2)).toBeLessThan(hurt(0));
  });
  it('only the two chosen missiles can be selected, and keys follow their order', () => {
    const w = equipped(0, [4, 1]), seen = [];
    for (let i = 0; i < 4; i++) { w.switchWeapon(1); seen.push(w.player.weapon); }
    expect(seen).toEqual([4, 1, 0, 4]);
    w.switchWeapon(0, 2); expect(w.player.weapon).toBe(1);
    w.switchWeapon(0, 4); expect(w.player.weapon).toBe(1);
  });
  it('starting a mission fills the jet with its own number of missiles', () => {
    const w = equipped(2);
    w.player.stock[2].left = 0;
    w.begin(missions[1]);
    expect(w.player.stock[2].left).toBe(carried(jets[2], 3));
  });
  it('a damaged save falls back to something flyable', () => {
    for (const bad of [null, {}, { jet: 9, loadout: [1, 1], paint: -1 }, { jet: 'x', loadout: [7, 2] }] as never[]) expect(cleanHangar(bad)).toEqual({ jet: 0, loadout: jets[0].loadout, paint: 0 });
  });
});

for (const [n, m] of missions.entries()) it(`${m.name}: every jet can finish it`, () => {
  for (let j = 0; j < jets.length; j++) {
    const w = equipped(j); w.begin(m);
    const fly = scriptedPilot(w, true);
    let deaths = 0;
    for (let i = 0; i < 900 * 120 && !w.result; i++) { fly(); deaths += w.events.splice(0).filter((e) => e.type === 'crashed').length; }
    console.log('JET', n + 1, jets[j].name, w.result ? `${w.result.rank} ${Math.round(w.result.time)}s` : 'UNFINISHED', 'deaths', deaths);
    expect(w.result).not.toBeNull();
  }
}, 180000);

describe('LANCER', () => {
  const run = (dodge: boolean) => {
    const w = new World(F, A, W, [['lancer']]), p = w.player, out = { shots: 0, hits: 0, near: 0, far: 0, first: 0, downs: 0 };
    for (let i = 0; i < 120 * 150; i++) {
      const foe = w.enemies()[0], c = { ...neutralControls(), autopilot: true };
      const threat = w.combat.threats(p)[0];
      if (dodge && threat && length(sub(threat.pos, p.jet.pos)) < 700) { c.autopilot = false; c.stickX = 1; c.highG = true; c.throttle = 1; }
      w.step(c, noTrigger());
      if (foe) { if (length(sub(foe.jet.pos, p.jet.pos)) < sniper.min * 0.7) out.near++; else out.far++; }
      for (const e of w.events.splice(0)) {
        if (e.type === 'launch' && e.by.kind === 'lancer') { out.shots++; out.first ||= i / 120; }
        if (e.type === 'hit' && e.on === p) out.hits++;
        if (e.type === 'crashed') out.downs++;
      }
    }
    return out;
  };
  it('shoots from far away, keeps its distance, and can be dodged', () => {
    const idle = run(false), dodging = run(true);
    console.log('LANCER', JSON.stringify({ idle, dodging }));
    expect(idle.shots).toBeGreaterThan(2);
    expect(idle.hits).toBeGreaterThan(0);
    expect(idle.near).toBeLessThan(idle.far * 0.25);
    expect(dodging.hits / dodging.shots).toBeLessThan(idle.hits / idle.shots);
  });
  it('can be caught or outranged', () => {
    const w = new World(F, A, W, [['lancer']]);
    w.equip({ jet: 1, loadout: [1, 2], paint: 0 });
    const fly = scriptedPilot(w, true);
    let i = 0;
    for (; i < 120 * 180 && !w.kills; i++) fly();
    console.log('LANCER down after', Math.round(i / 120), 's');
    expect(w.kills).toBeGreaterThan(0);
  });
});
