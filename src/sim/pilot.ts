import type { AssistTuning, FlightTuning } from '../data/tuning';
import { maxTurnRate, type JetState, type PilotInput } from './flight';
import {
  UP, add, clamp, cross, dot, forwardOf, lerp, lerpVec, length, normalize, perpendicular, rightOf, scale, smoothstep, upOf,
  type Vec3,
} from './math';

/** What the player is asking for, before any assistance. */
export interface Controls {
  /** Direction to fly towards (mouse aim), or null when flying by stick. */
  aim: Vec3 | null;
  stickX: number; // -1 left .. 1 right
  stickY: number; // -1 push .. 1 pull
  /** Direct roll that overrides the mouse-aim autopilot. */
  roll: number;
  yaw: number;
  throttle: number;
  brake: number;
  highG: boolean;
  /** Fly straight and level while held. */
  autopilot: boolean;
  /** Expert: the stick rolls the jet. Standard: the stick turns it. */
  expert: boolean;
}

export const neutralControls = (): Controls => ({
  aim: null, stickX: 0, stickY: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0, highG: false, autopilot: false, expert: false,
});

/** Turns the player's request into stick movements. */
export function flyControls(s: JetState, c: Controls, a: AssistTuning, f: FlightTuning): PilotInput {
  const manual = Math.abs(c.stickX) > 0.05 || Math.abs(c.stickY) > 0.05;
  // Forgiving, so a stick or key still springing back counts as let go.
  const centred = Math.hypot(c.stickX, c.stickY) < 0.2 && Math.abs(c.yaw) < 0.3 && Math.abs(c.roll) < 0.05;
  const out: PilotInput = { pitch: 0, roll: 0, yaw: c.yaw, throttle: c.throttle, brake: c.brake, highG: c.highG, centred };
  const flat = forwardOf(s.rot);
  const aim = c.autopilot ? normalize({ x: flat.x, y: 0, z: flat.z }) : c.aim;

  if (aim && !manual) {
    const nose = forwardOf(s.rot);
    const angle = Math.acos(clamp(dot(nose, aim), -1, 1));
    let across = normalize(perpendicular(aim, nose));
    if (length(across) === 0 && angle > 1) across = upOf(s.rot); // directly behind: loop round
    const effort = Math.min(1, angle * a.aimGain);
    steer(s, scale(across, effort), a, out, smoothstep(0.35, 0.8, angle));
    if (Math.abs(c.roll) > 0.05) out.roll = c.roll;
    if (Math.abs(c.yaw) > 0.05) out.yaw = c.yaw;
    return out;
  }

  if (c.expert || c.aim) {
    out.pitch = c.stickY;
    out.roll = Math.abs(c.roll) > 0.05 ? c.roll : c.stickX;
    return out;
  }

  // Standard: sideways means "turn that way", and letting go levels the wings.
  const nose = forwardOf(s.rot);
  const flatRight = normalize(cross(nose, UP));
  const vertical = normalize(lerpVec(upOf(s.rot), perpendicular(UP, nose), Math.min(1, Math.abs(c.stickX))));
  let want = add(scale(flatRight, c.stickX), scale(vertical, c.stickY));
  const size = length(want);
  if (size > 1) want = scale(want, 1 / size);
  // Pulling back always means pull, including over the top of a loop.
  steer(s, want, a, out, c.stickY > 0 ? 1 : 0, c.yaw * a.yawLean);
  if (Math.abs(c.yaw) > 0.02) {
    out.yaw = c.yaw;
    // Leaning while yawing would let the nose sink, so hold it up.
    if (Math.abs(c.stickX) < 0.05) out.pitch = clamp(out.pitch - (s.yawRate * rightOf(s.rot).y) / Math.max(0.05, maxTurnRate(s.speed, f)), -1, 1);
  }
  return out;
}

/**
 * Move the nose along `want` (at right angles to the nose, length 0..1 = effort):
 * roll until the jet's back faces that way, then pull.
 * `dive` 0..1: how willing the jet is to roll upside down instead of pushing the nose down.
 */
function steer(s: JetState, want: Vec3, a: AssistTuning, out: PilotInput, dive: number, lean = 0): void {
  const up = upOf(s.rot), right = rightOf(s.rot), nose = forwardOf(s.rot);
  const level = perpendicular(UP, nose); // shrinks to nothing when vertical, so loops are not disturbed
  const down = Math.min(0, dot(want, UP) < 0 ? dot(want, normalize(level)) : 0);
  // Ignore most of a downward request when choosing the bank angle: push instead.
  const lift = add(add(want, scale(normalize(level), -down * (1 - dive))), scale(level, a.levelBias));
  const leaned = add(lift, scale(right, lean * a.levelBias * Math.max(0, dot(level, up)))); // no lean in a loop

  const error = Math.atan2(dot(leaned, right), dot(leaned, up));
  const certainty = Math.min(1, length(lift) / 0.12);
  out.roll = clamp(error * a.rollGain * certainty - s.rollRate * 0.16, -1, 1);

  const pull = dot(want, up);
  // While still rolling a long way round, don't push the nose the wrong way.
  const rolling = smoothstep(0.9, 1.8, Math.abs(error));
  out.pitch = clamp(pull >= 0 ? pull : lerp(pull * 2, 0, rolling), -1, 1);
  out.yaw = clamp(dot(want, right) * 3, -1, 1);
}
