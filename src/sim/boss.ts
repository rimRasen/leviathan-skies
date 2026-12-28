import type { Box, Leviathan } from '../data/leviathans';
import { crawlRules, stormRules, type GroundKind } from '../data/tuning';
import { thickness, type Lobe } from './clouds';
import type { Fighter } from './combat';
import { add, mulQuat, normalize, quatFromRotation, rotate, scale, smoothstep, sub, vec, type Quat, type Vec3 } from './math';
import { terrainHeight } from './terrain';

const SINK_SECONDS = 60, DOOR_SECONDS = 5, DOOR_MARGIN = 2;
/** The fire that runs through the tunnel once it is beaten: seconds before it starts, its speed past the walls, its length in metres. */
const FIRE_WAIT = 0.8, FIRE_SPEED = 260, FIRE_LENGTH = 330;
/** Metres into the first leg where an oval starts, so that you begin behind it over the right country. */
const OVAL_START = 2500;

/** Part of a leviathan's storm. It moves with the hull until its maker is destroyed, then hangs where it was. */
export interface Bank { lobes: Lobe[]; size: number; pos: Vec3; rot: Quat; loose: boolean }

/** A flying warship: follows its route, carrying its parts. It can be flown into, but only the parts take damage. */
export class Boss {
  pos: Vec3; prev: Vec3; rot: Quat; path = vec(0, 0, -1);
  falling = false;
  gone = false;
  /** Beaten, and on fire until it falls. Its doors stay open. */
  burning = false;
  /** Where the front of the fire in the tunnel is (z in hull space), or null. It runs from the stern to the bow. */
  fire: number | null = null;
  private fireWait = 0;
  /** The doors open whenever it flies straight. */
  unlocked = false;
  /** 0 shut, 1 open. */
  doors = 0;
  /** Set once the engines are gone: it settles into the lower circle. */
  lowered = false;
  /** Seconds since it began to fall. */
  fallTime = 0;
  /** Its storm, oldest first. */
  banks: Bank[] = [];
  /** Seconds until the next pulse, and seconds the present one still lights it up. */
  pulseIn = stormRules.every;
  lit = 0;
  private spot: Vec3; private turnTo = 0; // hunting: where it is and which way it flies
  /** Lifters lost: a crawler sinks towards the sand with each. */
  lost = 0;
  private settled = 0; // metres it has sunk so far
  private ground: number[] = []; // crawling: the height it keeps clear of, all round its circle
  private along = 0; // radians on a circle, metres on an oval
  private lean = 0;
  private sink = 0;
  private down = 0; // 0 high circle, 1 low circle
  private boxes: Box[] = [];
  private reach: number;

  constructor(readonly design: Leviathan, private centre: Vec3, private heading = 0, private low?: { radius: number; height: number }) {
    if (design.route.kind === 'oval') this.along = OVAL_START;
    this.reach = Math.max(...design.hull.flatMap((b) => [b.min, b.max]).map((p) => Math.hypot(p.x, p.y, p.z)));
    if (design.route.kind === 'crawl') { this.along = heading; this.ground = this.survey(design.route.radius); }
    this.spot = centre; this.turnTo = heading;
    this.pos = this.prev = this.at(); this.rot = this.facing();
    this.setDoors(0);
    if (design.storm) this.gather(1);
  }
  /** The highest ground under and just ahead of the hull, for each step round the circle, smoothed so that it rises and sinks slowly. */
  private survey(radius: number): number[] {
    const n = Math.ceil((2 * Math.PI * radius) / 120), seen = new Map<number, number>(), step = 140, wide = Math.max(this.design.spread.x, this.design.spread.z) + 80;
    const height = (x: number, z: number): number => {
      const i = Math.round(x / step), j = Math.round(z / step), key = i * 4096 + j;
      let h = seen.get(key);
      if (h === undefined) seen.set(key, (h = Math.max(0, terrainHeight(i * step, j * step))));
      return h;
    };
    const top = Array.from({ length: n }, (_, k) => {
      const a = (k / n) * 2 * Math.PI, x = this.centre.x + Math.cos(a) * radius, z = this.centre.z + Math.sin(a) * radius;
      let most = 0;
      for (let u = -wide; u <= wide; u += step) for (let v = -wide; v <= wide; v += step) if (Math.hypot(u, v) <= wide) most = Math.max(most, height(x + u, z + v));
      return most;
    });
    const near = (list: number[], k: number, by: number): number[] => Array.from({ length: 2 * by + 1 }, (_, i) => list[(k + i - by + n) % n]);
    const high = top.map((_, k) => Math.max(...near(top, k, 4)));
    return high.map((_, k) => { const l = near(high, k, 4); return l.reduce((s, h) => s + h, 0) / l.length; });
  }
  /** The ground a crawler reckons with where it is now. */
  private get floor(): number {
    const n = this.ground.length, k = (((this.along / (2 * Math.PI)) % 1) + 1) % 1 * n, i = Math.floor(k) % n;
    return this.ground[i] + (this.ground[(i + 1) % n] - this.ground[i]) * (k - Math.floor(k));
  }
  /** Metres between a crawler's belly and the highest ground below it. */
  get gap(): number { const r = this.design.route; return r.kind === 'crawl' ? r.gap - this.settled : Infinity; }
  /** Is this place between a crawler's belly and the ground? */
  under(p: Vec3): boolean {
    if (this.design.route.kind !== 'crawl' || this.gone) return false;
    const d = this.local(p), h = this.design.hull[0];
    return d.y < 0 && d.x > h.min.x && d.x < h.max.x && d.z > h.min.z && d.z < h.max.z;
  }
  /** Wraps itself in a new storm. Banks it has already lost stay where they are. */
  gather(size = 0): void { for (const lobes of this.design.storm ?? []) this.banks.push({ lobes, size, pos: this.pos, rot: this.rot, loose: false }); }
  /** A storm maker is gone: its bank stays behind. */
  shed(n: number): void { const b = this.banks[n]; if (b) b.loose = true; }
  /** How brightly it glows: 0 dark, up to 0.35 while it charges, 1 while the pulse shows it. Rises and falls smoothly. */
  get glow(): number {
    if (!this.design.storm || this.falling) return 0;
    if (this.lit > 0) return Math.min(1, 0.35 + (stormRules.lit - this.lit) * 3, this.lit * 1.5);
    return this.pulseIn < stormRules.charge ? 0.35 * (1 - this.pulseIn / stormRules.charge) : 0;
  }
  /** How deep in its storm a place is: 0 clear, 1 deep. */
  fogAt(p: Vec3): number {
    let thick = 0;
    for (const b of this.banks) {
      const d = sub(p, b.pos);
      if (thick < 1 && Math.abs(d.y) < 500 && Math.hypot(d.x, d.z) < 1400) thick = Math.max(thick, thickness(rotate({ x: -b.rot.x, y: -b.rot.y, z: -b.rot.z, w: b.rot.w }, d), b.lobes, b.size));
    }
    return thick;
  }

  private get radius(): number { const r = this.design.route.radius; return r + ((this.low?.radius ?? r) - r) * smoothstep(0, 1, this.down); }
  /** Where it is on its route. Also sets which way it flies and how far it leans into the turn. */
  private at(): Vec3 {
    const route = this.design.route;
    if (route.kind === 'hunt') { this.path = vec(Math.sin(this.turnTo), 0, -Math.cos(this.turnTo)); return this.spot; }
    if (route.kind === 'crawl') {
      const a = this.along;
      this.path = vec(-Math.sin(a), 0, Math.cos(a)); this.lean = 0;
      return vec(this.centre.x + Math.cos(a) * route.radius, this.floor + this.gap, this.centre.z + Math.sin(a) * route.radius);
    }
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
    if (this.design.breakAt !== undefined) return mulQuat(quatFromRotation(rotate(turn, vec(0, 0, -this.lean - Math.min(0.25, this.fallTime * 0.02)))), turn);
    if (this.design.route.kind === 'crawl') return mulQuat(quatFromRotation(rotate(turn, vec(-0.03 * smoothstep(0, 9, this.fallTime), 0, 0.05 * smoothstep(2, 10, this.fallTime)))), turn);
    // A solid one that falls whole goes down by the nose.
    if (this.design.solid) return mulQuat(quatFromRotation(rotate(turn, vec(-0.5 * smoothstep(0, 9, this.fallTime), 0, -this.lean - 0.35 * smoothstep(0, 12, this.fallTime)))), turn);
    const lean = quatFromRotation(rotate(turn, vec(this.falling ? -Math.min(0.5, this.sink / 200) : 0, 0, -this.lean - (this.falling ? this.sink / 160 : 0))));
    return mulQuat(lean, turn);
  }
  /** Metres of straight flight left on this leg, 0 in a turn. */
  private get straight(): number {
    const r = this.design.route;
    return r.kind === 'oval' ? Math.max(0, r.leg - (this.along % (r.leg + Math.PI * r.radius))) : 0;
  }
  /** Seconds until shut doors start to open again, or 0 on a straight leg. */
  get opensIn(): number {
    const r = this.design.route;
    if (r.kind !== 'oval') return 0;
    const half = r.leg + Math.PI * r.radius, d = this.along % half;
    return this.openFor > 0 ? 0 : (half - d) / this.design.speed;
  }
  /** Beaten: the doors stay open, and a fire starts at the stern and runs out through the bow. */
  ignite(): void {
    if (this.burning) return;
    this.burning = true;
    if (this.design.tunnel) this.fireWait = FIRE_WAIT;
  }
  /** Is this point in the tunnel fire? */
  inFire(p: Vec3): boolean {
    const t = this.design.tunnel;
    if (this.fire === null || !t) return false;
    const d = this.local(p);
    return Math.abs(d.x) < t.x + 5 && Math.abs(d.y) < t.y + 5 && d.z > this.fire && d.z < Math.min(this.fire + FIRE_LENGTH, t.stern + 40);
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
  /** Turns towards `quarry`, or back when it strays too far from its own ground. */
  private hunt(dt: number, turn: number, quarry: Vec3 | null): void {
    const off = sub(this.spot, this.centre), far = Math.hypot(off.x, off.z) > this.radius, to = far || !quarry ? scale(off, -1) : sub(quarry, this.spot);
    let by = Math.atan2(to.x, -to.z) - this.turnTo;
    by = Math.atan2(Math.sin(by), Math.cos(by));
    // Right on top of you there is nothing to turn for.
    const want = this.falling || (!far && Math.hypot(to.x, to.z) < 900) ? 0 : Math.max(-1, Math.min(1, by * 2)), most = (turn * Math.PI) / 180;
    this.lean += (want * 0.16 - this.lean) * Math.min(1, dt * 0.5);
    this.turnTo += most * (this.lean / 0.16) * dt;
    this.spot = add(this.spot, scale(vec(Math.sin(this.turnTo), 0, -Math.cos(this.turnTo)), this.design.speed * dt));
  }
  step(dt: number, parts: Fighter[], quarry: Vec3 | null = null): void {
    const { speed, route, tunnel } = this.design;
    this.prev = this.pos;
    if (this.lowered && this.low && !this.falling) this.down = Math.min(1, this.down + dt / SINK_SECONDS);
    if (route.kind === 'hunt') this.hunt(dt, route.turn, quarry);
    else if (route.kind === 'crawl') {
      this.along += (speed / route.radius) * (1 - smoothstep(0, 9, this.fallTime)) * dt;
      this.settled = Math.min(crawlRules.settle * this.lost, this.settled + crawlRules.sinkRate * dt);
    } else this.along += (route.kind === 'circle' ? speed / this.radius : speed) * dt;
    if (tunnel) {
      const open = Math.min(1, Math.max(0, this.doors + ((this.openFor > 0 ? 1 : -1) * dt) / DOOR_SECONDS));
      if (open !== this.doors) this.setDoors(open);
    }
    if (this.fireWait > 0 && (this.fireWait -= dt) <= 0) this.fire = tunnel!.stern;
    if (this.fire !== null && (this.fire -= FIRE_SPEED * dt) < tunnel!.bow - 200 - FIRE_LENGTH) this.fire = null;
    if (this.falling) this.fallTime += dt;
    if (this.falling) this.sink += (this.sink * 0.35 + 9) * dt;
    // A crawler comes to rest on the sand and stays there.
    if (route.kind === 'crawl' && this.sink > this.gap + 25) { this.sink = this.gap + 25; this.gone = true; }
    this.pos = sub(this.at(), vec(0, this.sink, 0));
    this.rot = this.facing();
    for (const b of this.banks) {
      if (b.size < 1) b.size = Math.min(1, b.size + dt / stormRules.grow);
      if (!b.loose && !this.falling) { b.pos = this.pos; b.rot = this.rot; }
    }
    if (this.design.storm && !this.falling) {
      if (this.lit > 0) this.lit = Math.max(0, this.lit - dt);
      if ((this.pulseIn -= dt) <= 0) { this.pulseIn += stormRules.every; this.lit = stormRules.lit; }
    } else this.lit = 0;
    if (this.falling && route.kind !== 'crawl' && this.pos.y < Math.max(0, terrainHeight(this.pos.x, this.pos.z)) + 10) this.gone = true;
    for (const f of parts) if (f.mount) {
      f.prevPos = f.jet.pos;
      f.jet.pos = this.place(f.mount);
      f.jet.path = this.path; f.jet.speed = speed; f.jet.rot = f.prevRot = this.broken ? mulQuat(this.rot, this.half(f.mount.z).turn) : this.rot;
    }
  }
  /** From hull space to the world. */
  place(p: Vec3): Vec3 { return add(this.pos, rotate(this.rot, this.broken ? this.shift(p) : p)); }
  get broken(): boolean { return this.falling && this.design.breakAt !== undefined; }
  /** How far each half of a broken hull has tipped and drifted, in hull space: the middle drops first, the ends stay up. */
  half(z: number): { middle: Vec3; turn: Quat; drift: Vec3 } {
    const cut = this.design.breakAt!, front = z < cut, end = (front ? -1 : 1) * this.reach * 0.9, t = this.fallTime;
    const tip = 0.42 * smoothstep(0, 11, t) * (front ? 1 : -0.8), gap = Math.min(150, 2 * t * t);
    return { middle: vec(0, 0, (cut + end) / 2), turn: { x: Math.sin(tip / 2), y: 0, z: 0, w: Math.cos(tip / 2) }, drift: vec(0, 0, front ? -gap : gap * 0.4) };
  }
  private shift(p: Vec3): Vec3 { const h = this.half(p.z); return add(add(h.middle, h.drift), rotate(h.turn, sub(p, h.middle))); }
  /** From the world to hull space. */
  local(p: Vec3): Vec3 { return rotate({ x: -this.rot.x, y: -this.rot.y, z: -this.rot.z, w: this.rot.w }, sub(p, this.pos)); }
  /** Is this point inside the hull? */
  hits(p: Vec3): boolean {
    if (Math.hypot(p.x - this.pos.x, p.y - this.pos.y, p.z - this.pos.z) > this.reach + (this.broken ? 200 : 0)) return false; // the halves drift apart
    const d = this.local(p);
    if (!this.broken) return this.boxes.some((b) => within(d, b));
    const cut = this.design.breakAt!;
    return [cut - 1, cut + 1].some((z) => {
      const h = this.half(z), q = add(h.middle, rotate({ x: -h.turn.x, y: 0, z: 0, w: h.turn.w }, sub(sub(d, h.middle), h.drift)));
      return q.z < cut === z < cut && this.boxes.some((b) => within(q, b));
    });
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
