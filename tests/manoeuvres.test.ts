import { describe, expect, it } from 'vitest';
import { defaultAssist as A, defaultFlight as F } from '../src/data/tuning';
import { createJet, stepJet, type JetState } from '../src/sim/flight';
import { DEG, clamp, dot, forwardOf, vec } from '../src/sim/math';
import { flyControls, neutralControls, type Controls } from '../src/sim/pilot';

const KMH = 1 / 3.6;
/** Plays a list of [seconds, controls] and reports what the nose and flight path did. */
function play(s: JetState, script: [number, Partial<Controls>][], expert = true) {
  let steepest = 0, turned = 0, active = false, worstStall = 0, slowest = Infinity;
  const start = forwardOf(s.rot);
  for (const [seconds, c] of script) for (let i = 0; i < seconds * 120; i++) {
    stepJet(s, flyControls(s, { ...neutralControls(), expert, ...c }, A, F), F, 1 / 120);
    active ||= s.postStallActive;
    steepest = Math.max(steepest, Math.acos(clamp(dot(forwardOf(s.rot), start), -1, 1)) / DEG);
    turned = Math.max(turned, s.postStallTurned / DEG);
    worstStall = Math.max(worstStall, s.stall); slowest = Math.min(slowest, s.speed);
  }
  return { steepest, turned, active, worstStall, slowest, path: dot(s.path, start) };
}
const both = { highG: true, throttle: 1 };
const slow = () => createJet(vec(0, 4000, 0), 0, 450 * KMH);

describe('post-stall manoeuvres', () => {
  for (const expert of [true, false]) {
    it(`Cobra: nose past vertical, then back, still flying the same way (${expert ? 'expert' : 'standard'})`, () => {
      const s = slow();
      const r = play(s, [[0.3, both], [0.65, { ...both, stickY: 1 }], [2.5, { throttle: 1 }]], expert);
      expect(r.active).toBe(true);
      expect(r.steepest).toBeGreaterThan(80);
      expect(r.steepest).toBeLessThan(130);
      expect(forwardOf(s.rot).z).toBeLessThan(-0.85);
      expect(r.path).toBeGreaterThan(0.85);
    });
    it(`Kulbit: a full flip in about its own length (${expert ? 'expert' : 'standard'})`, () => {
      const s = slow();
      const r = play(s, [[0.3, both], [2.4, { ...both, stickY: 1 }]], expert);
      expect(r.turned).toBeGreaterThan(340);
      expect(Math.abs(s.pos.y - 4000)).toBeLessThan(120);
    });
  }
  it('recovers on the throttle', () => {
    const s = slow();
    play(s, [[0.3, both], [2.2, { ...both, stickY: 1 }], [5, { throttle: 1 }]], false);
    expect(s.speed).toBeGreaterThan(350 * KMH);
    expect(s.stall).toBeLessThan(0.05);
  });
  it('still triggers while the stick is springing back from a turn', () => {
    expect(play(slow(), [[0.5, { stickX: 1 }], [0.1, { ...both, stickX: 0.4 }], [0.25, { ...both, stickX: 0.1 }], [0.6, { ...both, stickY: 1 }]], false).active).toBe(true);
  });
  it('triggers from a short hold and a key that takes a moment to reach full pull', () => {
    const ramp = [0.1, 0.3, 0.45, 0.55, 0.65, 0.75, 1].map((y): [number, Partial<Controls>] => [0.04, { ...both, stickY: y }]);
    expect(play(slow(), [[0.22, both], ...ramp], false).active).toBe(true);
  });
  it('needs under 500 km/h, a centred stick first, and both triggers', () => {
    const pull: [number, Partial<Controls>][] = [[0.3, both], [1, { ...both, stickY: 1 }]];
    expect(play(createJet(vec(0, 4000, 0), 0, 640 * KMH), pull).active).toBe(false);
    expect(play(slow(), [[1.3, { ...both, stickY: 1 }]]).active).toBe(false); // ordinary high-G turn
    expect(play(slow(), [[0.3, {}], [1, { stickY: 1 }]]).active).toBe(false);
  });
});

describe('high-G turns', () => {
  const turn = (c: Partial<Controls>) => { const s = createJet(vec(0, 4000, 0)); return { ...play(s, [[2, c]]), speed: s.speed * 3.6 }; };
  it('turn much tighter and burn speed fast', () => {
    const normal = turn({ stickY: 1, throttle: 1 }), hard = turn({ ...both, stickY: 1 });
    expect(hard.steepest).toBeGreaterThan(normal.steepest * 1.5);
    expect(hard.speed).toBeLessThan(650);
    expect(normal.speed).toBeGreaterThan(850);
  });
  it('also work pushing and yawing', () => {
    expect(turn({ ...both, stickY: -1 }).steepest).toBeGreaterThan(turn({ stickY: -1 }).steepest * 1.4);
    expect(turn({ ...both, yaw: 1 }).steepest).toBeGreaterThan(turn({ yaw: 1 }).steepest * 1.4);
  });
  it('stall you if held too long, but recoverably', () => {
    const s = createJet(vec(0, 5000, 0));
    const r = play(s, [[9, { ...both, stickX: 1 }], [6, { throttle: 1 }]], false);
    expect(r.slowest * 3.6).toBeLessThan(330);
    expect(s.stall).toBeLessThan(0.05);
    expect(s.pos.y).toBeGreaterThan(3500);
  });
});

it('has momentum: the jet keeps sliding the old way after the nose turns', () => {
  const s = createJet(vec(0, 4000, 0));
  play(s, [[2, { stickY: 1 }]]);
  const slide = Math.acos(clamp(dot(forwardOf(s.rot), s.path), -1, 1)) / DEG;
  expect(slide).toBeGreaterThan(5);
  expect(slide).toBeLessThan(15);
});
it('autopilot levels out from a steep bank', () => {
  const s = createJet(vec(0, 5000, 0));
  play(s, [[0.8, { stickX: 1 }], [0.6, { stickY: 1 }], [6, { autopilot: true }]]);
  expect(Math.abs(forwardOf(s.rot).y)).toBeLessThan(0.03);
});
