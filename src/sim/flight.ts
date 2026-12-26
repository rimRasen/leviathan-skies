import type { FlightTuning } from '../data/tuning';
import {
  DEG, add, clamp, cross, dot, ease, forwardOf, lerp, lerpVec, mulQuat, normalize, normalizeQuat,
  quatFromRotation, scale, smoothstep, vec, type Quat, type Vec3,
} from './math';

/** The only way anything flies a jet. The player and the AI both produce one of these. */
export interface PilotInput {
  pitch: number; // -1 push .. 1 pull
  roll: number; // -1 left .. 1 right
  yaw: number; // -1 left .. 1 right for Q/E; the mouse can ask for more
  throttle: number; // 0 idle, 0.5 cruise, 1 afterburner
  brake: number; // 0..1
  highG: boolean;
  /** The pilot is not steering. Post-stall manoeuvres start from here. */
  centred: boolean;
}

export interface JetState {
  pos: Vec3;
  rot: Quat;
  /** Unit direction of travel. Trails slightly behind the nose. */
  path: Vec3;
  speed: number;
  throttle: number;
  pitchRate: number; // rad/s
  rollRate: number;
  yawRate: number;
  highG: number; // 0..1, eased
  stall: number; // 0..1
  /** 0..1: how far into a post-stall manoeuvre, where the nose swings free of the flight path. */
  postStall: number;
  postStallActive: boolean;
  postStallTurned: number; // radians the nose has swung
  ready: number; // arming timer for post-stall: high-G held with a centred stick
  gLoad: number;
}

export function createJet(pos: Vec3, heading = 0, speed = 250): JetState {
  const rot = quatFromRotation(vec(0, -heading, 0));
  return {
    pos: { ...pos }, rot, path: forwardOf(rot), speed, throttle: 0.5,
    pitchRate: 0, rollRate: 0, yawRate: 0, highG: 0, stall: 0, postStall: 0, postStallActive: false, postStallTurned: 0, ready: 0, gLoad: 1,
  };
}

/** Fastest nose-up rate at this speed, in rad/s, before high-G. */
export function maxTurnRate(speed: number, t: FlightTuning): number {
  const points = [
    [t.stallStart, t.turnAtStall], [t.bestTurnSpeed, t.bestTurnRate], [t.cruiseSpeed, t.turnAtCruise],
    [400, t.turnAt400], [t.maxSpeed, t.turnAtMax],
  ];
  if (speed <= points[0][0]) return points[0][1] * DEG;
  for (let i = 1; i < points.length; i++) {
    const [s0, r0] = points[i - 1], [s1, r1] = points[i];
    if (speed <= s1) return lerp(r0, r1, (speed - s0) / Math.max(1, s1 - s0)) * DEG;
  }
  return t.turnAtMax * DEG;
}

const READY_SECONDS = 0.2; // hold high-G this long, centred, to arm
const READY_GRACE = 0.4; // then this long to pull back

/**
 * Post-stall manoeuvre, as in Ace Combat: below 500 km/h, let go of the stick, hold
 * accelerate + brake for a beat, then pull right back. Release early for a Cobra,
 * hold for a full Kulbit. Pulling and pressing together gives an ordinary high-G turn.
 */
function updatePostStall(s: JetState, input: PilotInput, t: FlightTuning, dt: number): void {
  if (!s.postStallActive) {
    if (!input.highG) s.ready = 0;
    else if (input.centred) s.ready = s.ready + dt >= READY_SECONDS ? READY_SECONDS + READY_GRACE : s.ready + dt;
    else if (s.ready < READY_SECONDS) s.ready = 0;
    else s.ready = Math.max(0, s.ready - dt);
    if (s.ready > 0 && !input.centred && input.pitch > 0.7 && s.speed < t.postStallSpeed && s.speed > t.stallFull) {
      s.postStallActive = true;
      s.postStallTurned = 0;
      s.ready = 0;
    }
  } else if (input.pitch < 0.3 || s.postStallTurned > 2 * Math.PI * 0.97) s.postStallActive = false;
  s.postStall += ((s.postStallActive ? 1 : 0) - s.postStall) * ease(dt, s.postStallActive ? 0.08 : 0.45);
}

export function stepJet(s: JetState, input: PilotInput, t: FlightTuning, dt: number): void {
  s.throttle += (clamp(input.throttle, 0, 1) - s.throttle) * ease(dt, t.throttleSeconds);

  // Stall: control fades and the nose drops, from low speed or thin air.
  s.stall = Math.max(
    1 - smoothstep(t.stallFull, t.stallStart, s.speed),
    smoothstep(t.ceiling, t.ceiling + 1500, s.pos.y),
  );
  updatePostStall(s, input, t, dt);
  s.stall *= 1 - s.postStall;
  const authority = 1 - 0.8 * s.stall;
  const steering = Math.abs(input.pitch) > 0.1 || Math.abs(input.yaw) > 0.5;
  const wantHighG = input.highG && steering && !s.postStallActive && s.speed > t.stallStart ? 1 : 0;
  s.highG += (wantHighG - s.highG) * ease(dt, 0.12);

  // Turn the nose. Rates ease towards what the pilot asks for, which gives the jet weight.
  const turn = maxTurnRate(s.speed, t);
  const pitch = clamp(input.pitch, -1, 1);
  const boost = lerp(1, t.highGTurn, s.highG);
  let pitchTarget = turn * authority * boost * (pitch >= 0 ? pitch : pitch * t.pushRatio);
  if (s.postStallActive) pitchTarget = t.postStallRate * DEG * pitch;
  s.pitchRate += (pitchTarget - s.pitchRate) * ease(dt, lerp(t.pitchSeconds, 0.1, s.postStall));
  s.yawRate += (clamp(input.yaw * t.yawRatio, -0.9, 0.9) * turn * authority * lerp(boost, 4, s.postStall) - s.yawRate) * ease(dt, t.yawSeconds);
  const rollSpeedFactor = lerp(0.6, 1, smoothstep(t.stallFull, t.bestTurnSpeed, s.speed));
  s.rollRate += (clamp(input.roll, -1, 1) * t.rollRate * DEG * rollSpeedFactor * authority - s.rollRate) * ease(dt, t.rollSeconds);

  let rot = mulQuat(s.rot, quatFromRotation(vec(s.pitchRate * dt, -s.yawRate * dt, -s.rollRate * dt)));
  if (s.stall > 0) {
    // Tip the nose towards the ground. The axis shrinks to nothing when already pointing down.
    const axis = cross(forwardOf(rot), vec(0, -1, 0));
    rot = mulQuat(quatFromRotation(scale(axis, t.stallNoseDrop * DEG * s.stall * dt)), rot);
  }
  if (s.postStallActive) s.postStallTurned += Math.max(0, s.pitchRate) * dt;
  else if (s.postStall > 0.05 && s.postStallTurned < 2.1 && Math.abs(input.pitch) < 0.3) {
    // Let go early and the nose falls back towards the flight path: a Cobra.
    rot = mulQuat(quatFromRotation(scale(cross(forwardOf(rot), s.path), 5 * s.postStall * dt)), rot);
  }
  s.rot = normalizeQuat(rot);
  // Momentum: the jet carries on its old way for a moment, and far longer in a post-stall swing.
  s.path = normalize(lerpVec(s.path, forwardOf(s.rot), ease(dt, lerp(t.slideSeconds, 6, s.postStall))));

  // Speed: thrust and dives add it; drag, turning, braking and climbing spend it.
  const dragK = t.maxThrust / (t.maxSpeed * t.maxSpeed);
  const cruiseThrust = dragK * t.cruiseSpeed * t.cruiseSpeed;
  const thrust = s.throttle <= 0.5
    ? cruiseThrust * s.throttle * 2
    : lerp(cruiseThrust, t.maxThrust, (s.throttle - 0.5) * 2);
  const effort = turn > 0 ? Math.min(1, Math.max(Math.abs(s.pitchRate) / turn, (s.highG * Math.abs(s.yawRate)) / (turn * t.yawRatio))) : 0;
  const turnLoss = (1 - s.postStall) * effort * ((t.turnDrag * s.speed) / t.cruiseSpeed + t.highGDrag * s.highG);
  if (s.speed > 60) s.speed -= t.postStallDrag * s.postStall * dt;
  const accel = thrust * (1 - s.postStall) - dragK * s.speed * s.speed - turnLoss - t.airbrake * clamp(input.brake, 0, 1) - t.gravity * s.path.y;
  s.speed = clamp(s.speed + accel * dt, 30, t.maxSpeed * 1.2);

  s.pos = add(s.pos, scale(s.path, s.speed * dt));
  s.pos.y -= (25 * s.stall + t.highGSink * s.highG) * dt;
  s.gLoad = ((1 - 0.8 * s.postStall) * s.speed * s.pitchRate) / 9.81 + dot(rotUp(s.rot), vec(0, 1, 0));
}

const rotUp = (q: Quat): Vec3 =>
  vec(2 * (q.x * q.y - q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z + q.w * q.x));
