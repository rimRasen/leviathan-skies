// Small vector and quaternion helpers so the game rules never depend on Three.js.
// Axes match Three.js: +x right, +y up, and a jet's nose points along -z.

export interface Vec3 { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

export const DEG = Math.PI / 180;
export const UP: Readonly<Vec3> = { x: 0, y: 1, z: 0 };

export const vec = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const add = (a: Vec3, b: Vec3): Vec3 => vec(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => vec(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: Vec3, s: number): Vec3 => vec(a.x * s, a.y * s, a.z * s);
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 =>
  vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const length = (a: Vec3): number => Math.sqrt(dot(a, a));
export function normalize(a: Vec3): Vec3 {
  const l = length(a);
  return l > 1e-9 ? scale(a, 1 / l) : vec();
}
export const lerpVec = (a: Vec3, b: Vec3, t: number): Vec3 =>
  vec(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export function smoothstep(lo: number, hi: number, v: number): number {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}
/** Fraction of the remaining gap to close this step. Independent of step size. */
export const ease = (dt: number, seconds: number): number => (seconds <= 0 ? 1 : 1 - Math.exp(-dt / seconds));

export function mulQuat(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
export function normalizeQuat(q: Quat): Quat {
  const l = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w) || 1;
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}
/** Rotation of |v| radians about the direction of v. */
export function quatFromRotation(v: Vec3): Quat {
  const angle = length(v);
  if (angle < 1e-9) return { x: v.x / 2, y: v.y / 2, z: v.z / 2, w: 1 };
  const s = Math.sin(angle / 2) / angle;
  return { x: v.x * s, y: v.y * s, z: v.z * s, w: Math.cos(angle / 2) };
}
export function rotate(q: Quat, v: Vec3): Vec3 {
  const t = scale(cross(q, v), 2);
  return add(add(v, scale(t, q.w)), cross(q, t));
}
export function slerpQuat(a: Quat, b: Quat, t: number): Quat {
  let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  const sign = d < 0 ? -1 : 1;
  d *= sign;
  let ka = 1 - t, kb = t;
  if (d < 0.9995) {
    const angle = Math.acos(d), s = Math.sin(angle);
    ka = Math.sin((1 - t) * angle) / s;
    kb = Math.sin(t * angle) / s;
  }
  kb *= sign;
  return normalizeQuat({ x: a.x * ka + b.x * kb, y: a.y * ka + b.y * kb, z: a.z * ka + b.z * kb, w: a.w * ka + b.w * kb });
}

export const forwardOf = (q: Quat): Vec3 => rotate(q, vec(0, 0, -1));
export const upOf = (q: Quat): Vec3 => rotate(q, vec(0, 1, 0));
export const rightOf = (q: Quat): Vec3 => rotate(q, vec(1, 0, 0));

/** Part of `v` at right angles to the unit vector `n`. */
export const perpendicular = (v: Vec3, n: Vec3): Vec3 => sub(v, scale(n, dot(v, n)));
