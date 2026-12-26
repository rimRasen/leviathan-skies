import { type GroundKind } from '../data/tuning';
import type { Fighter } from './combat';
import { add, quatFromRotation, rotate, scale, smoothstep, sub, vec, type Quat, type Vec3 } from './math';
import { terrainHeight } from './terrain';

/** Where each part sits on the hull: right, up, back, in metres from its middle. */
const MOUNTS: Partial<Record<GroundKind, Vec3[]>> = {
  engine: [vec(-105, 4, 38), vec(-55, 6, 42), vec(55, 6, 42), vec(105, 4, 38)],
  turret: [vec(0, -23, 5), vec(-80, 14, -5), vec(80, 14, -5)],
  launcher: [vec(-32, 20, 5), vec(32, 20, 5)],
  core: [vec(0, 26, 30)],
};
const RADIUS = 5200, SPEED = 95, SINK_SECONDS = 60;

/** The flagship: flies a wide circle, carrying its parts. It can be flown into, but only the parts take damage. */
export class Boss {
  pos: Vec3; prev: Vec3; rot: Quat; path = vec(0, 0, -1);
  falling = false;
  gone = false;
  private angle = 0;
  private sink = 0;
  /** Set once the engines are gone: it settles into the lower circle. */
  lowered = false;
  private down = 0; // 0 high circle, 1 low circle
  constructor(private centre: Vec3, private low = { radius: RADIUS, height: centre.y }) { this.pos = this.prev = this.at(); this.rot = this.facing(); }

  private get radius(): number { return RADIUS + (this.low.radius - RADIUS) * smoothstep(0, 1, this.down); }
  private at(): Vec3 { return add(this.centre, vec(Math.cos(this.angle) * this.radius, (this.low.height - this.centre.y) * smoothstep(0, 1, this.down), Math.sin(this.angle) * this.radius)); }
  private facing(): Quat {
    // Nose along the circle, banked slightly inwards.
    this.path = vec(-Math.sin(this.angle), 0, Math.cos(this.angle));
    const yaw = Math.atan2(-this.path.x, -this.path.z), half = yaw / 2, turn: Quat = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
    const lean = quatFromRotation(rotate(turn, vec(this.falling ? -Math.min(0.5, this.sink / 200) : 0, 0, -0.08 - (this.falling ? this.sink / 160 : 0))));
    return mul(lean, turn);
  }
  /** Gives each part its place on the hull. */
  mount(parts: Fighter[]): void {
    const used = new Map<string, number>();
    for (const f of parts) {
      const n = used.get(f.kind!) ?? 0;
      used.set(f.kind!, n + 1);
      f.mount = MOUNTS[f.kind as GroundKind]?.[n] ?? null;
    }
  }
  step(dt: number, parts: Fighter[]): void {
    this.prev = this.pos;
    if (this.lowered && !this.falling) this.down = Math.min(1, this.down + dt / SINK_SECONDS);
    this.angle += (SPEED / this.radius) * dt;
    if (this.falling) this.sink += (this.sink * 0.35 + 9) * dt;
    this.pos = sub(this.at(), vec(0, this.sink, 0));
    this.rot = this.facing();
    if (this.falling && this.pos.y < Math.max(0, terrainHeight(this.pos.x, this.pos.z)) + 10) this.gone = true;
    for (const f of parts) if (f.mount) {
      f.prevPos = f.jet.pos;
      f.jet.pos = add(this.pos, rotate(this.rot, f.mount));
      f.jet.path = this.path; f.jet.speed = SPEED; f.jet.rot = f.prevRot = this.rot;
    }
  }
  /** Is this point inside the hull? */
  hits(p: Vec3): boolean {
    const d = rotate({ x: -this.rot.x, y: -this.rot.y, z: -this.rot.z, w: this.rot.w }, sub(p, this.pos));
    const wing = Math.abs(d.x) < 130 && Math.abs(d.y) < 9 && d.z > -35 + Math.abs(d.x) * 0.3 && d.z < 45;
    return wing || (Math.abs(d.x) < 24 && Math.abs(d.y) < 19 && Math.abs(d.z) < 75);
  }
  ahead(metres: number): Vec3 { return add(this.pos, scale(this.path, metres)); }
}
const mul = (a: Quat, b: Quat): Quat => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});
