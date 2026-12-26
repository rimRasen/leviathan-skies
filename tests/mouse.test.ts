import { describe, expect, it } from 'vitest';
import { MouseAxis } from '../src/input/input';
import { defaultAssist as A, defaultFlight as F } from '../src/data/tuning';
import { createJet, stepJet } from '../src/sim/flight';
import { forwardOf, rightOf, vec } from '../src/sim/math';
import { flyControls, neutralControls, type Controls } from '../src/sim/pilot';

/** Moves the mouse `pixels` over `seconds`, then rests. Returns the strongest pull and what is left after `rest`. */
function swipe(pixels: number, seconds: number, hz = 120, sensitivity = 1, rest = 1.5) {
  const m = new MouseAxis(1.6), n = Math.round(seconds * hz);
  let peak = 0, end = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, m.update(pixels / n, sensitivity, 1 / hz));
  for (let i = 0; i < rest * hz; i++) { end = m.update(0, sensitivity, 1 / hz); peak = Math.max(peak, end); }
  return { peak, end };
}
describe('mouse pitch', () => {
  it('barely reacts to a small movement', () => { expect(swipe(40, 0.1).peak).toBeLessThan(0.06); });
  it('gives a moderate pull for a medium swipe', () => {
    const { peak } = swipe(200, 0.2);
    expect(peak).toBeGreaterThan(0.15); expect(peak).toBeLessThan(0.45);
  });
  it('can still pull hard', () => { expect(swipe(600, 0.25).peak).toBeGreaterThan(0.85); });
  it('returns to the centre', () => { expect(swipe(600, 0.25).end).toBe(0); });
  it('feels the same at any frame rate', () => { expect(swipe(200, 0.2, 240).peak).toBeCloseTo(swipe(200, 0.2, 60).peak, 1); });
  it('follows the sensitivity setting', () => { expect(swipe(200, 0.2, 120, 0.5).peak).toBeLessThan(swipe(200, 0.2).peak * 0.5); });
});

function hold(c: Partial<Controls>, seconds: number, expert = false) {
  const s = createJet(vec(0, 4000, 0));
  let bank = 0;
  for (let i = 0; i < seconds * 120; i++) {
    stepJet(s, flyControls(s, { ...neutralControls(), expert, ...c }, A, F), F, 1 / 120);
    bank = Math.max(bank, Math.abs(Math.asin(rightOf(s.rot).y)) * 57.3);
  }
  const n = forwardOf(s.rot);
  return { heading: Math.atan2(n.x, -n.z) * 57.3, bank, climb: Math.asin(n.y) * 57.3, s };
}
describe('sideways mouse', () => {
  for (const expert of [false, true]) it(`points the nose without tipping the jet over (${expert ? 'Expert' : 'Standard'})`, () => {
    const mouse = hold({ yaw: 3 }, 2, expert), left = hold({ yaw: -3 }, 2, expert);
    expect(mouse.heading).toBeGreaterThan(12);
    expect(left.heading).toBeCloseTo(-mouse.heading, 0);
    expect(mouse.bank).toBeLessThan(20);
    expect(Math.abs(mouse.climb)).toBeLessThan(3);
  });
  it('is gentler than turning with A/D', () => { expect(hold({ yaw: 3 }, 3).heading).toBeLessThan(hold({ stickX: 1 }, 3).heading * 0.8); });
  it('reports', () => { const m = hold({ yaw: 3 }, 2), d = hold({ stickX: 1 }, 3); console.log('yaw', m.heading, m.bank, m.climb, 'mouse3s', hold({ yaw: 3 }, 3).heading, 'AD3s', d.heading, d.bank); });
});
