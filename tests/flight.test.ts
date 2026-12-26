import { describe, expect, it } from 'vitest';
import { defaultFlight as F } from '../src/data/tuning';
import { createJet, maxTurnRate, stepJet, type PilotInput } from '../src/sim/flight';
import { DEG, forwardOf, quatFromRotation, rightOf, upOf, vec } from '../src/sim/math';

const DT = 1 / 120;
const input = (p: Partial<PilotInput> = {}): PilotInput => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0, highG: false, centred: false, ...p });
const fly = (seconds: number, p: Partial<PilotInput>, speed = 250, y = 3000) => {
  const s = createJet(vec(0, y, 0), 0, speed);
  for (let i = 0; i < seconds * 120; i++) stepJet(s, input(p), F, DT);
  return s;
};

describe('flight', () => {
  it('a high-G turn comes round faster but sinks and slows down', () => {
    const turn = (highG: boolean) => {
      const s = createJet(vec(0, 3000, 0), 0, 250);
      s.rot = quatFromRotation(vec(0, 0, -Math.PI / 2)); // on its side, so pulling turns level
      for (let i = 0; i < 120 * 2; i++) stepJet(s, input({ pitch: 1, highG, throttle: 1 }), F, DT);
      return { heading: Math.atan2(s.path.x, -s.path.z), lost: 3000 - s.pos.y, speed: s.speed };
    };
    const plain = turn(false), hard = turn(true);
    console.log('TURN', JSON.stringify({ plain, hard }));
    expect(hard.heading).toBeGreaterThan(plain.heading * 1.4);
    expect(hard.lost).toBeGreaterThan(plain.lost + 50);
    expect(hard.speed).toBeLessThan(plain.speed);
  });

  it('starts facing north (-z) and flies straight and level at cruise', () => {
    const s = fly(10, {});
    expect(s.pos.z).toBeCloseTo(-2500, -1);
    expect(s.pos.y).toBeCloseTo(3000, 3);
    expect(s.speed).toBeCloseTo(250, 1);
  });
  it('moves the right way for each control', () => {
    expect(forwardOf(fly(0.5, { pitch: 1 }).rot).y).toBeGreaterThan(0.1);
    expect(forwardOf(fly(0.5, { yaw: 1 }).rot).x).toBeGreaterThan(0.01);
    expect(rightOf(fly(0.3, { roll: 1 }).rot).y).toBeLessThan(-0.3); // right wing down
    expect(forwardOf(createJet(vec(), Math.PI / 2).rot).x).toBeCloseTo(1); // heading 90 = east
  });
  it('turns at the tuned rate', () => {
    expect(maxTurnRate(140, F) / DEG).toBeCloseTo(27);
    expect(maxTurnRate(250, F) / DEG).toBeCloseTo(21);
    expect(maxTurnRate(325, F) / DEG).toBeCloseTo(16);
    const s = fly(1.2, { pitch: 1 });
    expect(s.pitchRate / DEG).toBeGreaterThan(20);
  });
  it('spends speed on turns, and much more on high-G turns', () => {
    const normal = fly(2, { pitch: 1 }), hard = fly(2, { pitch: 1, highG: true });
    expect(normal.speed).toBeLessThan(235);
    expect(hard.speed).toBeLessThan(normal.speed - 30);
  });
  it('gains speed in a dive and loses it in a climb', () => {
    const tilted = (degrees: number) => {
      const s = createJet(vec(0, 6000, 0));
      s.rot = quatFromRotation(vec(degrees * DEG, 0, 0));
      s.path = forwardOf(s.rot);
      for (let i = 0; i < 360; i++) stepJet(s, input(), F, DT);
      return s;
    };
    const dive = tilted(-60), climb = tilted(60);
    expect(dive.speed).toBeGreaterThan(265);
    expect(climb.speed).toBeLessThan(230);
  });
  it('reaches top speed on afterburner', () => {
    expect(fly(90, { throttle: 1 }).speed).toBeCloseTo(600, -1);
  });
  it('stalls when slow, drops its nose and recovers without help', () => {
    const s = createJet(vec(0, 6000, 0), 0, 60);
    let worst = 0;
    for (let i = 0; i < 120 * 12; i++) { stepJet(s, input(), F, DT); worst = Math.max(worst, s.stall); }
    expect(worst).toBeGreaterThan(0.5);
    expect(s.stall).toBe(0);
    expect(s.pos.y).toBeGreaterThan(3500);
  });
  it('stays finite and upright-consistent under wild input', () => {
    const s = createJet(vec(0, 5000, 0));
    for (let i = 0; i < 120 * 60; i++) stepJet(s, input({ pitch: Math.sin(i / 37), roll: Math.sin(i / 23) * 2, yaw: Math.cos(i / 51), throttle: i % 2, brake: i % 3, highG: i % 700 < 300 }), F, DT);
    for (const v of [s.pos.x, s.pos.y, s.pos.z, s.speed, s.gLoad]) expect(Number.isFinite(v)).toBe(true);
    expect(Math.hypot(...Object.values(upOf(s.rot)))).toBeCloseTo(1, 6);
  });
});
