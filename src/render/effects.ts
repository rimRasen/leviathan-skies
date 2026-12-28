import * as THREE from 'three';
import { isGround, type Kind } from '../data/tuning';
import { groundAt, type World } from '../sim/world';
import { lerpVec } from '../sim/math';
import type { Vec3 } from '../sim/math';
import { BossView } from './boss';
import { GroundView } from './ground';
import { JetView } from './jet';
import { shapeOf } from './models';
import { SMOKE_BODY, Sprites } from './sprites';

const PUFFS = 3000;
const screen = (hex: number): THREE.Color => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace); // sprites skip tone mapping
const WHITE = screen(0xf2f4f5), DARK = screen(0x3c3a39), SMOKE = screen(0x8b8784), FIRE = screen(0xff8a2d), HOT = screen(0xffe9b0), GOLD = screen(0xffc83d), SAND = screen(0xd9a077);
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; from: number; to: number; a: THREE.Color; b: THREE.Color; turn: number; strength: number }
const fiery = (c: THREE.Color): boolean => c === FIRE || c === HOT || c === GOLD;

/** Smoke, fire and flares: one pool of soft puffs, drawn in a single call. */
class Puffs {
  private sprites = new Sprites(PUFFS, SMOKE_BODY);
  readonly mesh = this.sprites.mesh;
  private list: (Puff | null)[] = new Array(PUFFS).fill(null);
  private next = 0;
  add(p: Vec3, v: Vec3, life: number, from: number, to: number, a: THREE.Color, b: THREE.Color, strength = 1): void {
    this.list[this.next] = { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, age: 0, life, from, to, a, b, turn: Math.random() * 6.283, strength };
    this.next = (this.next + 1) % PUFFS;
  }
  update(dt: number, eye: THREE.Vector3): void {
    const slow = Math.exp(-dt * 1.5);
    this.sprites.clear();
    this.list.forEach((p, i) => {
      if (!p) return;
      p.age += dt;
      if (p.age >= p.life) { this.list[i] = null; return; }
      const t = p.age / p.life, mix = Math.min(1, t * 2.5);
      p.vx *= slow; p.vy *= slow; p.vz *= slow;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const far = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z), glow = (fiery(p.a) ? 1 - mix : 0) + (fiery(p.b) ? mix : 0);
      const size = (p.from + (p.to - p.from) * Math.sqrt(t)) * 1.7;
      // Thin out with age, and never blind the player by passing close to the camera.
      const alpha = p.strength * (glow > 0.5 ? 1 : 0.6) * (1 - t) * Math.min(1, far / (size * 6));
      this.sprites.add(p.x, p.y, p.z, Math.max(size, far * 0.0012), p.a.r + (p.b.r - p.a.r) * mix, p.a.g + (p.b.g - p.a.g) * mix, p.a.b + (p.b.b - p.a.b) * mix, alpha, glow * 0.85, p.turn);
    });
    this.sprites.send();
  }
}

const PAINT: Record<Kind, number> = { kite: 0x8d8455, jackal: 0x8a4a44, bolt: 0x3f4550, ace: 0xc2a23a, wingman: 0x6f8fae, ox: 0x5d6b55, lancer: 0x4d6f7a, dart: 0xb8452e, courier: 0xe9e4d4 };
// Each type has its own model (jet.ts); some are drawn a little larger so they can be told apart.
const SIZE: Record<Kind, number> = { kite: 1, jackal: 1.05, bolt: 1.1, ace: 1.2, wingman: 1, ox: 2.4, lancer: 1.15, dart: 1.7, courier: 1.6 };
interface Shown { view: JetView; kind: Kind; last: THREE.Vector3; flash: number }
/** A shot-down jet, tumbling to the ground. Only for show: the rules have already forgotten it. */
interface Wreck { jet: Shown; vel: THREE.Vector3; spin: THREE.Quaternion; left: number }
const TRACERS = 200;
/** Draws everything the fight adds. It only reads the world, never changes it. */
export class CombatView {
  readonly group = new THREE.Group();
  /** Where each enemy is drawn this frame, by fighter id. */
  readonly shown = new Map<number, THREE.Vector3>();
  private puffs = new Puffs();
  private boss = new BossView();
  private blastWait = 0;
  private back = 0; // where the hull breaks, for one that does
  private jets = new Map<number, Shown>();
  private wrecks: Wreck[] = [];
  private bases = new Map<number, { view: GroundView; dead: boolean; flash: number }>();
  private spare: Shown[] = []; // models kept for the next wave
  private missiles: THREE.InstancedMesh;
  private tracers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 16), new THREE.MeshBasicMaterial({ color: 0xffd873, fog: false }), TRACERS);
  private smokeWait = 0;
  /** Reduced flashes: the bright burst of an explosion and the glow of a hit are much fainter. */
  calm = false;
  private get burst(): number { return this.calm ? 0.35 : 1; }

  constructor() {
    const model = shapeOf('ground', 'missile');
    this.missiles = new THREE.InstancedMesh(model.geometry.clone().rotateY(Math.PI), model.material as THREE.Material, 24);
    this.missiles.frustumCulled = false;
    this.tracers.frustumCulled = false;
    this.puffs.mesh.renderOrder = 2; // after the clouds
    this.boss.group.visible = false;
    this.group.add(this.boss.group, this.puffs.mesh, this.missiles, this.tracers);
  }

  explode(p: Vec3, size: number, v: Vec3 = { x: 0, y: 0, z: 0 }): void {
    const r = (): number => Math.random() - 0.5;
    if (size >= 1) {
      this.puffs.add(p, v, 0.12, 9 * size, 15 * size, HOT, HOT, this.burst); // flash
      for (let i = 0; i < 12 * size; i++) this.puffs.add(p, { x: v.x + r() * 260, y: v.y + r() * 260, z: v.z + r() * 260 }, 0.4 + Math.random() * 0.7, 0.55, 0.2, HOT, FIRE); // sparks
      for (let i = 0; i < 5 * size; i++) this.puffs.add(p, { x: v.x * 0.5 + r() * 40, y: v.y * 0.5 + 6 + r() * 30, z: v.z * 0.5 + r() * 40 }, 1.6 + Math.random() * 1.6, 3 * size, 9 * size, DARK, SMOKE); // smoke that hangs
    }
// A bright core that is gone in a moment, then a little grey smoke. `v`: it carries on the way the target was going.
    for (let i = 0; i < 22 * size; i++) {
      const smoke = i % 4 === 0, speed = (smoke ? 45 : 85) * size;
      this.puffs.add(p, { x: v.x + r() * speed, y: v.y + r() * speed, z: v.z + r() * speed }, smoke ? 0.7 + Math.random() * 0.6 : 0.25 + Math.random() * 0.45, 2 * size, (smoke ? 4 : 3 + Math.random() * 6) * size, i % 3 ? FIRE : HOT, smoke ? SMOKE : FIRE);
    }
  }

  onEvent(e: World['events'][number]): void {
    if (e.type === 'struck') { this.explode(e.pos, 1); return; }
    if (e.type === 'bossDown') {
      // Its back breaks: fire bursts from the whole width of the gap.
      if (this.back) for (let i = 0; i < 26; i++) {
        const at = this.boss.group.localToWorld(new THREE.Vector3((Math.random() - 0.5) * 240, (Math.random() - 0.5) * 170, this.back + (Math.random() - 0.5) * 40));
        this.explode(at, 3 + Math.random() * 4, { x: (Math.random() - 0.5) * 80, y: 30 + Math.random() * 40, z: (Math.random() - 0.5) * 80 });
      }
      return;
    }
    if (e.type === 'doors' || e.type === 'ignited' || e.type === 'settle') return;
    if (e.type === 'bombed' || e.type === 'bossGone') {
      const big = e.type === 'bossGone';
      for (let i = 0; i < (big ? 14 : 4); i++) {
        const r = (): number => (Math.random() - 0.5) * (big ? 260 : 70), at = big ? this.boss.along(Math.random() - 0.5) : new THREE.Vector3();
        this.explode({ x: e.pos.x + at.x + r(), y: e.pos.y + Math.random() * (big ? 80 : 15), z: e.pos.z + at.z + r() }, big ? 7 : 3, { x: 0, y: 30, z: 0 });
      }
      return;
    }
    if ((e.type === 'hit' || e.type === 'destroyed') && isGround(e.on.kind)) {
      const base = this.bases.get(e.on.id), still = { x: 0, y: 0, z: 0 };
      if (base) base.flash = 0.12;
      if (e.type === 'hit') { this.explode(e.pos, e.weapon === 'gun' ? 0.25 : 1); return; }
      const big = e.on.kind === 'depot' ? 4.5 : 2.6, at = e.on.jet.pos;
      this.explode(at, big, { x: 0, y: 25, z: 0 });
      // A rising fireball and debris thrown outwards.
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * 6.283, out = 30 + Math.random() * 60;
        this.puffs.add({ x: at.x, y: at.y + 6, z: at.z }, { x: Math.cos(a) * out * 0.4, y: 40 + Math.random() * 70, z: Math.sin(a) * out * 0.4 }, 1.2 + Math.random() * 1.4, 5, big * 6, FIRE, DARK);
        this.puffs.add(at, { x: Math.cos(a) * out * 2, y: 20 + Math.random() * 60, z: Math.sin(a) * out * 2 }, 0.8, 1.6, 0.6, HOT, FIRE);
      }
      this.puffs.add(at, still, 0.2, 30 * big / 2, 45 * big / 2, HOT, HOT, this.burst);
      if (base) { base.dead = true; base.view.char(); }
    } else if (e.type === 'hit') {
      const jet = this.jets.get(e.on.id), v = e.on.jet;
      if (jet) jet.flash = e.weapon === 'gun' ? 0.05 : 0.15;
      if (e.weapon === 'missile') this.explode(e.pos, 1, { x: v.path.x * v.speed, y: v.path.y * v.speed, z: v.path.z * v.speed });
      else for (let i = 0; i < 7; i++) this.puffs.add(e.pos, { x: v.path.x * v.speed + (Math.random() - 0.5) * 130, y: v.path.y * v.speed + (Math.random() - 0.5) * 130, z: v.path.z * v.speed + (Math.random() - 0.5) * 130 }, 0.35, 0.9, 0.3, HOT, FIRE);
    } else if (e.type === 'destroyed') {
      const jet = this.jets.get(e.on.id), v = e.on.jet;
      this.explode(e.pos, 1.5, { x: v.path.x * v.speed, y: v.path.y * v.speed, z: v.path.z * v.speed });
      if (jet) {
        this.jets.delete(e.on.id);
        const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, 2).normalize();
        this.wrecks.push({ jet, vel: new THREE.Vector3(v.path.x, v.path.y, v.path.z).multiplyScalar(v.speed * 0.8), spin: new THREE.Quaternion().setFromAxisAngle(axis, 1), left: 1.6 + Math.random() * 1.8 });
        this.glow(jet, 0);
        jet.view.extras.visible = false;
      }
    }
    else if (e.type === 'flares') for (let i = 0; i < 14; i++) {
      const v = e.by.jet, k = v.speed * 1.08; // thrown a little forward so the pilot sees them go
      this.puffs.add(e.pos, { x: v.path.x * k + (Math.random() - 0.5) * 90, y: v.path.y * k - 25 - Math.random() * 40, z: v.path.z * k + (Math.random() - 0.5) * 90 }, 1.6 + Math.random(), 1.6, 1.1, HOT, FIRE);
    }
  }

  /** Builds models and shaders before play, so the first wave doesn't make the picture stutter. */
  prepare(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const bases = (['sam', 'flak', 'depot', 'station', 'engine', 'turret', 'launcher', 'core', 'bay', 'vent', 'reactor', 'seeder', 'lifter'] as const).map((k) => new GroundView(k));
    this.group.add(...bases.map((b) => b.group));
    for (const kind of ['kite', 'kite', 'jackal', 'jackal', 'bolt', 'bolt', 'ace', 'wingman', 'ox', 'ox', 'ox', 'lancer', 'dart', 'dart', 'dart'] as const) {
      const jet: Shown = { view: new JetView(PAINT[kind], kind), kind, last: new THREE.Vector3(), flash: 0 };
      this.group.add(jet.view.group, jet.view.extras);
      this.spare.push(jet);
    }
    renderer.compile(scene, camera);
    for (const b of bases) { this.group.remove(b.group); b.dispose(); }
    for (const s of this.spare) s.view.group.visible = s.view.extras.visible = false;
  }

  /** The fire that runs through the tunnel, the burning gap of a broken hull, and its wreck. */
  private hullFire(b: NonNullable<World['boss']>): void {
    const t = b.design.tunnel, r = (n: number): number => (Math.random() - 0.5) * 2 * n;
    if (!t) return;
    const out = (z: number, y: number, x: number): Vec3 => b.place({ x, y, z }), v = { x: b.path.x * b.design.speed, y: 0, z: b.path.z * b.design.speed };
    // Few and large: many layers over the whole screen would be slow to draw.
    if (b.fire !== null) for (let i = 0; i < 2; i++) {
      const z = b.fire + Math.random() * (i ? 200 : 30), past = z < t.bow || z > t.stern, grow = past ? 1.5 : 1;
      if (z > t.stern + 60) continue;
      this.puffs.add(out(z, r(t.y * 0.8) * grow, r(t.x * 0.85) * grow), { x: v.x + b.path.x * 200, y: past ? 25 : 0, z: v.z + b.path.z * 200 }, 0.35 + Math.random() * 0.35, 24, 44, i ? FIRE : HOT, i ? DARK : FIRE);
    }
    if (b.broken) for (const s of [-1, 1]) if (Math.random() < (b.gone ? 0.12 : 0.6)) {
      const at = b.gone ? out(b.design.breakAt! + s * Math.random() * 380, 98, r(100)) : out(b.design.breakAt! + s * 6, r(80), r(120)); // off the torn edges, then all along the wreck's back
      this.puffs.add(at, { x: b.gone ? 8 : v.x * 0.3, y: b.gone ? 30 : 20, z: b.gone ? 5 : v.z * 0.3 }, b.gone ? 11 : 5, 16, b.gone ? 90 : 60, FIRE, DARK);
    }
  }

  /** PLOUGH's wake: sand thrown up by its blades, dust under its lifters, smoke from its funnels. */
  private sand(b: NonNullable<World['boss']>, fighters: World['combat']['fighters'], eye: THREE.Vector3): void {
    if (b.design.route.kind !== 'crawl') return;
    const r = (n: number): number => (Math.random() - 0.5) * 2 * n, moving = b.gone ? 0 : 1 - Math.min(1, b.fallTime / 8);
    const spray = (x: number, z: number, up: number, life: number, size: number, big: number): void => {
      const p = b.place({ x, y: 0, z });
      p.y = groundAt(p.x, p.z) + 4;
      if (Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) > size * 2) this.puffs.add(p, { x: r(9), y: up, z: r(9) }, life, size, big, SAND, SAND, 0.85); // never a wall right in front of you
    };
    if (Math.random() < moving) { const blade = [-190, 0, 190][Math.floor(Math.random() * 3)], s = Math.random() < 0.5 ? -1 : 1; spray(blade + s * (24 + Math.random() * 22), -350 + r(45), 14 + Math.random() * 12, 4 + Math.random() * 3, 16, 58); }
    if (Math.random() < moving * 0.35) spray((Math.random() < 0.5 ? -1 : 1) * 190 + r(14), 345, 9, 6, 14, 60);
    if (Math.random() < 0.25) { const all = fighters.filter((f) => f.kind === 'lifter' && f.alive), f = all[Math.floor(Math.random() * all.length)]; if (f?.mount) spray(f.mount.x + r(40), f.mount.z + r(40), 5, 2.5, 8, 26); }
    if (Math.random() < 0.3) { const p = b.place({ x: Math.random() < 0.5 ? 32 : -32, y: 246, z: Math.random() < 0.5 ? 238 : 262 }); this.puffs.add(p, { x: 9, y: 16, z: 6 }, 7, 8, 38, DARK, SMOKE); }
    if (b.falling && Math.random() < 0.5) { const a = Math.random() < 0.5; spray(a ? r(290) : (Math.random() < 0.5 ? -290 : 290), a ? (Math.random() < 0.5 ? -440 : 440) : r(430), 16, 6, 20, 75); }
  }

  private glow(jet: Shown, amount: number): void {
    jet.view.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.emissive) m.emissive.setScalar(amount);
    });
  }

  private dropWrecks(dt: number): void {
    this.wrecks = this.wrecks.filter((w) => {
      const g = w.jet.view.group;
      w.left -= dt;
      w.vel.y -= 45 * dt;
      g.position.addScaledVector(w.vel, dt);
      g.quaternion.multiply(new THREE.Quaternion().slerp(w.spin, Math.min(1, dt * 5)));
      if (dt > 0) this.puffs.add(g.position, { x: 0, y: 8, z: 0 }, 2.4, 2, 5.5, FIRE, DARK);
      if (w.left > 0 && g.position.y > groundAt(g.position.x, g.position.z)) return true;
      this.explode(g.position, 1.8);
      g.visible = false;
      this.spare.push(w.jet);
      return false;
    });
  }

  update(world: World, alpha: number, dt: number, sun: THREE.Vector3, eye: THREE.Vector3): void {
    const still = { x: 0, y: 0, z: 0 };
    this.smokeWait -= dt;
    const smoke = this.smokeWait <= 0 && dt > 0;
    if (smoke) this.smokeWait = 0.016;
    this.shown.clear();

    for (const [id, jet] of this.jets) if (!world.combat.fighters.some((f) => f.id === id)) {
      jet.view.group.visible = jet.view.extras.visible = false;
      this.jets.delete(id);
      this.spare.push(jet);
    }
    for (const [id, base] of this.bases) if (!world.combat.fighters.some((f) => f.id === id)) {
      this.group.remove(base.view.group); base.view.dispose(); this.bases.delete(id);
    }
    this.boss.update(world.boss, alpha);
    this.back = world.boss?.design.breakAt ?? 0;
    if (world.boss && smoke) { this.hullFire(world.boss); this.sand(world.boss, world.combat.fighters, eye); }
    if (world.boss && (world.boss.falling || world.boss.burning) && !world.boss.gone && (this.blastWait -= dt) < 0) {
      // Coming apart on the way down.
      this.blastWait = 0.18;
      const { spread } = world.boss.design, solid = world.boss.design.solid;
      const at = new THREE.Vector3((Math.random() - 0.5) * 2 * spread.x, world.boss.design.tunnel ? 100 : world.boss.design.route.kind === 'crawl' ? 90 : solid ? 25 : 4, (Math.random() - (solid ? 0.5 : 0.3)) * 2 * spread.z).applyQuaternion(this.boss.group.quaternion).add(this.boss.group.position), v = world.boss.path;
      this.explode(at, 2 + Math.random() * 2.5, { x: v.x * 80, y: -20, z: v.z * 80 });
      this.puffs.add(at, { x: v.x * 40, y: 10, z: v.z * 40 }, 6, 14, 60, FIRE, DARK);
    }
    for (const f of world.combat.fighters) {
      if (!f.kind) continue;
      if (isGround(f.kind)) {
        let base = this.bases.get(f.id);
        if (!base) { base = { view: new GroundView(f.kind, !!f.mount && f.mount.y < 0, !!f.mount && f.mount.x < 0), dead: false, flash: 0 }; this.bases.set(f.id, base); this.group.add(base.view.group); }
        const at = f.mount ? lerpVec(f.prevPos, f.jet.pos, alpha) : f.jet.pos, t = f.target?.jet.pos;
        base.view.group.position.set(at.x, at.y, at.z);
        if (f.mount) base.view.group.quaternion.set(f.jet.rot.x, f.jet.rot.y, f.jet.rot.z, f.jet.rot.w);
        const way = new THREE.Vector3(t ? t.x - at.x : 0, 0, t ? t.z - at.z : 0).applyQuaternion(base.view.group.quaternion.clone().invert());
        if (f.alive) {
          base.view.aim(world.time, t ? way.x : null, way.z);
          base.flash = Math.max(0, base.flash - dt); base.view.glow(base.flash > 0 ? this.burst : 0);
          this.shown.set(f.id, base.view.group.position.clone());
        } else if (smoke && Math.random() < 0.25) this.puffs.add({ x: at.x, y: at.y + 4, z: at.z }, { x: 6 + Math.random() * 6, y: 26 + Math.random() * 10, z: 4 }, 7, 6, 34, DARK, DARK);
        continue;
      }
      let jet = this.jets.get(f.id);
      if (!jet && !f.alive) continue;
      if (!jet) {
        const i = this.spare.findIndex((s) => s.kind === f.kind);
        jet = i >= 0 ? this.spare.splice(i, 1)[0] : { view: new JetView(PAINT[f.kind], f.kind), kind: f.kind, last: new THREE.Vector3(), flash: 0 };
        jet.view.group.scale.setScalar(SIZE[f.kind]);
        if (i < 0) this.group.add(jet.view.group, jet.view.extras);
        this.jets.set(f.id, jet);
      }
      const view = jet.view;
      view.group.visible = view.extras.visible = f.alive;
      if (!f.alive) continue;
      const p = view.group.position.set(f.prevPos.x, f.prevPos.y, f.prevPos.z).lerp(new THREE.Vector3(f.jet.pos.x, f.jet.pos.y, f.jet.pos.z), alpha);
      view.group.quaternion.set(f.prevRot.x, f.prevRot.y, f.prevRot.z, f.prevRot.w).slerp(new THREE.Quaternion(f.jet.rot.x, f.jet.rot.y, f.jet.rot.z, f.jet.rot.w), alpha);
      view.group.updateMatrixWorld();
      view.update(f.jet, world.time, sun);
      if (dt > 0) view.updateTrails(f.jet.gLoad, p.distanceTo(jet.last) > 100); // no streak after being moved
      jet.last.copy(p);
      jet.flash = Math.max(0, jet.flash - dt);
      this.glow(jet, jet.flash > 0 ? this.burst : 0);
      // Signature trails, to tell them apart from far away.
      if (smoke && (f.kind === 'ace' || (f.kind === 'bolt' && f.jet.throttle > 0.8))) this.puffs.add(p, still, f.kind === 'ace' ? 1.8 : 0.9, 0.9, 0.5, f.kind === 'ace' ? GOLD : HOT, f.kind === 'ace' ? GOLD : FIRE);
      this.shown.set(f.id, p.clone());
      if (smoke && f.hp <= f.maxHp * 0.5) this.puffs.add(p, still, 1.6, 1, 4, DARK, DARK);
    }

    const at = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), m = new THREE.Matrix4(), ahead = new THREE.Vector3(0, 0, 1);
    const live = world.combat.missiles.slice(0, 24);
    live.forEach((x, i) => {
      at.set(x.prev.x, x.prev.y, x.prev.z).lerp(new THREE.Vector3(x.pos.x, x.pos.y, x.pos.z), alpha);
      this.missiles.setMatrixAt(i, m.compose(at, q.setFromUnitVectors(ahead, new THREE.Vector3(x.dir.x, x.dir.y, x.dir.z)), one));
      if (smoke) for (const back of [4, 10]) this.puffs.add({ x: at.x - x.dir.x * back, y: at.y - x.dir.y * back, z: at.z - x.dir.z * back }, still, 1.9, 0.7, 2.6, back === 4 ? FIRE : WHITE, WHITE);
    });
    this.missiles.count = live.length;
    this.missiles.instanceMatrix.needsUpdate = true;

    const shots = world.combat.bullets.slice(-TRACERS);
    shots.forEach((b, i) => {
      at.set(b.prev.x, b.prev.y, b.prev.z).lerp(new THREE.Vector3(b.pos.x, b.pos.y, b.pos.z), alpha);
      q.setFromUnitVectors(ahead, new THREE.Vector3(b.vel.x, b.vel.y, b.vel.z).normalize());
      // Thicker with distance, so rounds stay visible all the way to the target.
      const wide = Math.max(0.3, at.distanceTo(eye) * 0.006);
      this.tracers.setMatrixAt(i, m.compose(at, q, new THREE.Vector3(wide, wide, 1)));
    });
    this.tracers.count = shots.length;
    this.tracers.instanceMatrix.needsUpdate = true;
    this.dropWrecks(dt);
    this.puffs.update(dt, eye);
  }
}
