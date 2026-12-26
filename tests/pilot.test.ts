import { describe, expect, it } from 'vitest';
import { defaultAssist as A, defaultFlight as F } from '../src/data/tuning';
import { createJet, stepJet, type JetState } from '../src/sim/flight';
import { DEG, clamp, dot, forwardOf, normalize, rightOf, sub, upOf, vec, type Vec3 } from '../src/sim/math';
import { flyControls, neutralControls, type Controls } from '../src/sim/pilot';
import { canyonX, terrainHeight } from '../src/sim/terrain';
import { World } from '../src/sim/world';

const DT = 1 / 120;
const run = (s: JetState, c: Partial<Controls>, seconds: number, each?: (t: number) => void) => {
  for (let i = 0; i < seconds * 120; i++) {
    stepJet(s, flyControls(s, { ...neutralControls(), ...c }, A, F), F, DT);
    each?.(i * DT);
  }
};
const angleTo = (s: JetState, d: Vec3) => Math.acos(clamp(dot(forwardOf(s.rot), d), -1, 1)) / DEG;
const bank = (s: JetState) => Math.asin(clamp(-rightOf(s.rot).y, -1, 1)) / DEG;
const heading = (s: JetState) => Math.atan2(forwardOf(s.rot).x, -forwardOf(s.rot).z) / DEG;

describe('mouse aim', () => {
  const targets: [string, Vec3][] = [
    ['small right', vec(0.1, 0, -1)], ['right', vec(1, 0, 0)], ['left and up', vec(-1, 0.6, -0.5)],
    ['slightly down', vec(0.02, -0.2, -1)], ['steep down', vec(0.2, -1, -0.4)], ['steep up', vec(0.1, 1, -0.3)],
    ['behind', vec(0, 0, 1)], ['behind left', vec(-0.3, 0.1, 1)],
  ];
  for (const [name, raw] of targets) {
    it(`settles on the aim point: ${name}`, () => {
      const aim = normalize(raw), s = createJet(vec(0, 5000, 0));
      let worstLate = 0;
      run(s, { aim, throttle: 0.7 }, 22, (t) => { if (t > 20) worstLate = Math.max(worstLate, angleTo(s, aim)); });
      expect(worstLate).toBeLessThan(1.5);
    });
  }
  it('levels the wings once on target, without wobbling', () => {
    const aim = normalize(vec(1, 0, -1)), s = createJet(vec(0, 5000, 0));
    let wobble = 0;
    run(s, { aim }, 10, (t) => { if (t > 8) wobble = Math.max(wobble, Math.abs(bank(s))); });
    expect(wobble).toBeLessThan(2);
  });
  it('pushes for a small dip instead of rolling upside down', () => {
    const aim = normalize(vec(0, -0.2, -1)), s = createJet(vec(0, 5000, 0));
    let lowest = 1;
    run(s, { aim }, 4, () => { lowest = Math.min(lowest, upOf(s.rot).y); });
    expect(lowest).toBeGreaterThan(0.9);
  });
});

describe('standard stick', () => {
  it('turns right on a right stick and holds height', () => {
    const s = createJet(vec(0, 3000, 0));
    run(s, { stickX: 1 }, 3);
    expect(heading(s)).toBeGreaterThan(35);
    expect(bank(s)).toBeGreaterThan(55);
    expect(Math.abs(s.pos.y - 3000)).toBeLessThan(80);
  });
  it('turns gently on a small stick and holds height', () => {
    const s = createJet(vec(0, 3000, 0));
    run(s, { stickX: 0.3 }, 5);
    expect(heading(s)).toBeGreaterThan(15);
    expect(Math.abs(s.pos.y - 3000)).toBeLessThan(80);
  });
  it('levels the wings when released, even from upside down', () => {
    const s = createJet(vec(0, 5000, 0));
    run(s, { stickX: 1, expert: true }, 1.0);
    expect(upOf(s.rot).y).toBeLessThan(0);
    run(s, {}, 4);
    expect(Math.abs(bank(s))).toBeLessThan(2);
    expect(upOf(s.rot).y).toBeGreaterThan(0.95);
  });
  it('can fly a full loop', () => {
    const s = createJet(vec(0, 3000, 0), 0, 400);
    let inverted = false, done = false;
    run(s, { stickY: 1, throttle: 1 }, 30, () => {
      if (upOf(s.rot).y < -0.9) inverted = true;
      if (inverted && upOf(s.rot).y > 0.97) done = true;
    });
    expect(inverted && done).toBe(true);
  });
  it('pushes down without rolling over', () => {
    const s = createJet(vec(0, 5000, 0));
    run(s, { stickY: -1 }, 2);
    expect(forwardOf(s.rot).y).toBeLessThan(-0.2);
    expect(upOf(s.rot).y).toBeGreaterThan(0.6);
  });
});

describe('canyon run', () => {
  // A stand-in pilot that looks ahead along the canyon, 100 m off the ground.
  const flyCanyon = (how: 'mouse' | 'stick') => {
    const w = new World(F, A), look = 480;
    w.jet.pos.y = 100;
    let widest = 0, crashes = 0;
    for (let i = 0; i < 120 * 80; i++) {
      const p = w.jet.pos, z = p.z - look;
      const aim = normalize(sub(vec(canyonX(z), 100, z), p));
      const c = neutralControls();
      if (how === 'mouse') c.aim = aim;
      else {
        const turn = Math.atan2(aim.x, -aim.z) - heading(w.jet) * DEG;
        c.stickX = clamp(turn * 3, -1, 1);
        c.stickY = clamp((Math.asin(aim.y) - Math.asin(forwardOf(w.jet.rot).y)) * 3, -1, 1);
      }
      w.step(c);
      crashes += w.events.filter((e) => e.type === 'crashed').length;
      w.events.length = 0;
      widest = Math.max(widest, Math.abs(w.jet.pos.x - canyonX(w.jet.pos.z)));
    }
    return { crashes, widest, distance: -w.jet.pos.z };
  };
  for (const how of ['mouse', 'stick'] as const) {
    it(`can be flown at cruise speed by ${how}`, () => {
      const r = flyCanyon(how);
      expect(r.crashes).toBe(0);
      expect(r.distance).toBeGreaterThan(14000);
      expect(r.widest).toBeLessThan(170);
    });
  }
  it('has walls worth avoiding', () => {
    for (let z = -20000; z <= 20000; z += 500) {
      expect(terrainHeight(canyonX(z), z)).toBeLessThan(10);
      expect(terrainHeight(canyonX(z) + 700, z)).toBeGreaterThan(200);
    }
  });
});
