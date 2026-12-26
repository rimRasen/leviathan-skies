import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { defaultAssist as A, defaultFlight as F } from '../src/data/tuning';
import { FixedLoop } from '../src/sim/loop';
import { neutralControls } from '../src/sim/pilot';
import { STEP, World } from '../src/sim/world';

function flyAt(fps: number, seconds: number) {
  const w = new World(F, A), loop = new FixedLoop(STEP);
  const tick = () => {
    const t = w.steps * STEP; // the same recorded flight each time
    w.step({ ...neutralControls(), stickX: Math.sin(t), stickY: Math.cos(t * 0.7) * 0.4, throttle: t % 4 < 2 ? 1 : 0.5 });
  };
  for (let i = 0; i < Math.round(fps * seconds); i++) loop.advance(1 / fps, tick);
  return w;
}

it('flies identically at 30, 60, 144 and 240 Hz', () => {
  const want = flyAt(60, 10);
  for (const fps of [30, 144, 240]) {
    const got = flyAt(fps, 10);
    expect(got.steps).toBe(want.steps);
    expect(got.jet).toEqual(want.jet);
  }
});
it('does not try to catch up after a long pause', () => {
  let n = 0;
  new FixedLoop(STEP).advance(30, () => n++);
  expect(n).toBeLessThanOrEqual(12);
});
it('crashes into the ground, then respawns', () => {
  const w = new World(F, A);
  const seen: string[] = [];
  for (let i = 0; i < 120 * 12; i++) { w.step({ ...neutralControls(), stickY: -1 }); seen.push(...w.events.splice(0).map((e) => e.type)); }
  expect(seen.slice(0, 2)).toEqual(['crashed', 'spawned']);
});
it('keeps Three.js and the browser out of the game rules', () => {
  for (const file of readdirSync('src/sim')) {
    const code = readFileSync(`src/sim/${file}`, 'utf8');
    expect(code, file).not.toMatch(/from 'three|document\.|window\./);
  }
});
