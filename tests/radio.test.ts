import { expect, it } from 'vitest';
import { missions } from '../src/data/missions';
import { defaultAssist as A, defaultFlight as F, defaultWeapons as W } from '../src/data/tuning';
import { neutralControls } from '../src/sim/pilot';
import { World } from '../src/sim/world';

type Radio = { who: string; text: string };
const heard = (w: World): Radio[] => w.events.splice(0).flatMap((e) => (e.type === 'radio' ? [{ who: e.who, text: e.text }] : []));

/** A fight that has started, with the wingman flying or shot down. */
function fight(rook: 'up' | 'down'): World {
  const w = new World(F, A, W, [['jackal']], true);
  while (!w.enemies().length) w.step(neutralControls());
  if (rook === 'down') w.combat.destroy(w.wingman!, null);
  w.step(neutralControls());
  return w;
}
function shootAt(w: World): void {
  const e = w.enemies()[0], pos = { ...w.jet.pos, y: w.jet.pos.y + 1500 };
  w.combat.missiles.push({ pos, prev: pos, dir: { x: 0, y: -1, z: 0 }, speed: 200, age: 0, owner: e, target: w.player, decoyed: false, fooled: false, blind: 0, arm: null });
}

it('warns of a missile whether or not the wingman is flying', () => {
  for (const [rook, who] of [['up', 'ROOK'], ['down', 'COMMAND']] as const) {
    const w = fight(rook);
    heard(w);
    shootAt(w);
    w.step(neutralControls());
    expect(heard(w)).toContainEqual({ who, text: 'Missile on you, break!' });
  }
});
it('says the wingman is out in its own voice, then keeps its own lines silent', () => {
  const w = fight('down');
  expect(heard(w)).toContainEqual({ who: 'ROOK', text: "I'm out! I'll be back." });
  w.giveOrder('cover');
  w.toggleWingmanMissiles();
  expect(heard(w)).toEqual([]);
});
it('reports a bomb on the station while the wingman is down', () => {
  const w = new World(F, A, W, [], true);
  w.begin(missions.find((m) => m.stages[0].spawn.includes('ox'))!);
  while (!w.enemies().length) w.step(neutralControls());
  w.combat.destroy(w.wingman!, null);
  w.step(neutralControls());
  heard(w);
  const ox = w.enemies().find((f) => f.kind === 'ox')!, at = w.station!.jet.pos;
  ox.jet = { ...ox.jet, pos: { ...at, y: at.y + 900 } };
  w.step(neutralControls());
  expect(heard(w)).toContainEqual({ who: 'COMMAND', text: 'The station is hit! Stop the others!' });
});
