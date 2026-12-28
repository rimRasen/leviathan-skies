import type { Box, Leviathan } from '../data/leviathans';
import type { GroundKind } from '../data/tuning';
import type { Fighter } from './combat';
import { add, mulQuat, normalize, quatFromRotation, rotate, scale, smoothstep, sub, vec, type Quat, type Vec3 } from './math';
import { terrainHeight } from './terrain';

const SINK_SECONDS = 60, DOOR_SECONDS = 5, DOOR_MARGIN = 2;
/** Metres into the first leg where an oval starts, so that you begin behind it over the right country. */
const OVAL_START = 2500;

/** A flying warship: follows its route, carrying its parts. It can be flown into, but only the parts take damage. */
export class Boss {
  pos: Vec3; prev: Vec3; rot: Quat; path = vec(0, 0, -1);
  falling = false;
  gone = false;
  /** Beaten, and on fire until it falls. Its doors stay open. */
  burning = false;
  /** The doors open whenever it flies straight. */
  unlocked = false;
  /** 0 shut, 1 open. */
  doors = 0;
  /** Set once the engines are gone: it settles into the lower circle. */
  lowered = false;
  private along = 0; // radians on a circle, metres on an oval
  private lean = 0;
  private sink = 0;
  private down = 0; // 0 high circle, 1 low circle
  private boxes: Box[] = [];
  private reach: number;

  constructor(readonly design: Leviathan, private centre: Vec3, private heading = 0, private low?: { radius: number; height: number }) {
    if (design.route.kind === 'oval') this.along = OVAL_START;
    this.reach = Math.max(...design.hull.flatMap((b) => [b.min, b.max]).map((p) => Math.hypot(p.x, p.y, p.z)));
    this.pos = this.prev = this.at(); this.rot = this.facing();
    this.setDoors(0);
  }

  private get radius(): number { const r = this.design.route.radius; return r + ((this.low?.radius ?? r) - r) * smoothstep(0, 1, this.down); }
  /** Where it is on its route. Also sets which way it flies and how far it leans into the turn. */
  private at(): Vec3 {
    const route = this.design.route;
    if (route.kind === 'circle') {
      const a = this.along, height = (this.low?.height ?? this.centre.y) - this.centre.y;
      this.path = vec(-Math.sin(a), 0, Math.cos(a)); this.lean = 0.08;
      return add(this.centre, vec(Math.cos(a) * this.radius, height * smoothstep(0, 1, this.down), Math.sin(a) * this.radius));
    }
    // `u` along the legs, `v` to their right; the turns go right.
    const { leg, radius: R } = route, turn = Math.PI * R, half = leg + turn, s = this.along % (2 * half), back = s >= half, d = back ? s - half : s;
    const t = Math.max(0, d - leg) / R, side = back ? -1 : 1;
    const u = side * (d < leg ? d - leg / 2 : leg / 2 + R * Math.sin(t)), v = -side * R * Math.cos(t), h = this.heading + (back ? Math.PI : 0) + t;
    this.path = vec(Math.sin(h), 0, -Math.cos(h));
    this.lean = 0.08 * smoothstep(0, 400, d - leg) * smoothstep(0, 400, half - d);
    const sin = Math.sin(this.heading), cos = Math.cos(this.heading);
    return add(this.centre, vec(sin * u + cos * v, 0, -cos * u + sin * v));
  }
  private facing(): Quat {
    const yaw = Math.atan2(-this.path.x, -this.path.z), half = yaw / 2, turn: Quat = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
    const lean = quatFromRotation(rotate(turn, vec(this.falling ? -Math.min(0.5, this.sink / 200) : 0, 0, -this.lean - (this.falling ? this.sink / 160 : 0))));
    return mulQuat(lean, turn);
  }
  /** Metres of straight flight left on this leg, 0 in a turn. */
  private get straight(): number {
    const r = this.design.route;
    return r.kind === 'oval' ? Math.max(0, r.leg - (this.along % (r.leg + Math.PI * r.radius))) : 0;
  }
  /** Seconds until the doors begin to shut, or 0 when they are shut or shutting. */
  get openFor(): number { return this.burning ? Infinity : this.unlocked ? Math.max(0, this.straight / this.design.speed - DOOR_SECONDS - DOOR_MARGIN) : 0; }
  private setDoors(open: number): void {
    this.doors = open;
    const t = this.design.tunnel;
    this.boxes = [...this.design.hull];
    // Each door is two halves that slide apart, up and down. Shut, they overlap a little.
    if (t && open < 1) for (const z of [t.stern - t.thick, t.bow]) for (const up of [1, -1]) {
      const a = up * (t.y * open - 0.5), b = up * t.y;
      this.boxes.push({ min: vec(-t.x, Math.min(a, b), z), max: vec(t.x, Math.max(a, b), z + t.thick) });
    }
  }
  /** Gives each part its place on the hull. */
  mount(parts: Fighter[]): void {
    const used = new Map<string, number>();
    for (const f of parts) {
      const n = used.get(f.kind!) ?? 0;
      used.set(f.kind!, n + 1);
      f.mount = this.design.mounts[f.kind as GroundKind]?.[n] ?? null;
      if (f.mount) f.jet.pos = f.prevPos = this.place(f.mount);
    }
  }
  step(dt: number, parts: Fighter[]): void {
    const { speed, route, tunnel } = this.design;
    this.prev = this.pos;
    if (this.lowered && this.low && !this.falling) this.down = Math.min(1, this.down + dt / SINK_SECONDS);
    this.along += (route.kind === 'circle' ? speed / this.radius : speed) * dt;
    if (tunnel) {
      const open = Math.min(1, Math.max(0, this.doors + ((this.openFor > 0 ? 1 : -1) * dt) / DOOR_SECONDS));
      if (open !== this.doors) this.setDoors(open);
    }
    if (this.falling) this.sink += (this.sink * 0.35 + 9) * dt;
    this.pos = sub(this.at(), vec(0, this.sink, 0));
    this.rot = this.facing();
    if (this.falling && this.pos.y < Math.max(0, terrainHeight(this.pos.x, this.pos.z)) + 10) this.gone = true;
    for (const f of parts) if (f.mount) {
      f.prevPos = f.jet.pos;
      f.jet.pos = this.place(f.mount);
      f.jet.path = this.path; f.jet.speed = speed; f.jet.rot = f.prevRot = this.rot;
    }
  }
  /** From hull space to the world. */
  place(p: Vec3): Vec3 { return add(this.pos, rotate(this.rot, p)); }
  /** From the world to hull space. */
  local(p: Vec3): Vec3 { return rotate({ x: -this.rot.x, y: -this.rot.y, z: -this.rot.z, w: this.rot.w }, sub(p, this.pos)); }
  /** Is this point inside the hull? */
  hits(p: Vec3): boolean {
    if (Math.hypot(p.x - this.pos.x, p.y - this.pos.y, p.z - this.pos.z) > this.reach) return false;
    const d = this.local(p);
    return this.boxes.some((b) => within(d, b));
  }
  /** Does the hull stand between these points? */
  blocks(a: Vec3, b: Vec3): boolean {
    if (!this.design.solid || this.gone) return false;
    const p = this.local(a), d = sub(this.local(b), p), size = d.x * d.x + d.y * d.y + d.z * d.z;
    // Nearest the line comes to the middle of the hull: rules out most shots at once.
    const t = size > 0 ? Math.min(1, Math.max(0, -(p.x * d.x + p.y * d.y + p.z * d.z) / size)) : 0;
    if (Math.hypot(p.x + d.x * t, p.y + d.y * t, p.z + d.z * t) > this.reach) return false;
    return this.boxes.some((o) => crosses(p, d, o));
  }
  /** The way out for a pilot who would be in or beside the hull `seconds` from now, or null if clear. */
  wayRound(pos: Vec3, path: Vec3, speed: number, seconds: number[]): Vec3 | null {
    if (this.gone || !this.design.keepOut.length) return null;
    for (const s of seconds) {
      const d = this.local(add(pos, sub(scale(path, speed * s), scale(this.path, this.design.speed * s))));
      const b = this.design.keepOut.find((o) => within(d, o));
      if (!b) continue;
      // Out through the nearest side, but not through the ends: those are too far. Rarely downwards: the hills are there.
      const ways: [number, Vec3][] = [[b.max.x - d.x, vec(1, 0, 0)], [d.x - b.min.x, vec(-1, 0, 0)], [b.max.y - d.y, vec(0, 1, 0)], [(d.y - b.min.y) * 3, vec(0, -1, 0)]];
      const out = ways.reduce((x, y) => (y[0] < x[0] ? y : x))[1];
      return normalize(add(path, scale(rotate(this.rot, out), 1.6)));
    }
    return null;
  }
  ahead(metres: number): Vec3 { return add(this.pos, scale(this.path, metres)); }
}

const within = (d: Vec3, b: Box): boolean => d.x > b.min.x && d.x < b.max.x && d.y > b.min.y && d.y < b.max.y && d.z < b.max.z && d.z > b.min.z + Math.abs(d.x) * (b.sweep ?? 0);
/** Does the line from `p` to `p + d` pass through the box? */
function crosses(p: Vec3, d: Vec3, b: Box): boolean {
  let from = 0, to = 1;
  for (const k of ['x', 'y', 'z'] as const) {
    if (Math.abs(d[k]) < 1e-9) { if (p[k] <= b.min[k] || p[k] >= b.max[k]) return false; continue; }
    const t0 = (b.min[k] - p[k]) / d[k], t1 = (b.max[k] - p[k]) / d[k];
    from = Math.max(from, Math.min(t0, t1)); to = Math.min(to, Math.max(t0, t1));
    if (from >= to) return false;
  }
  return true;
}
