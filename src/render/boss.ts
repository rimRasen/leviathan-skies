import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Box, Leviathan } from '../data/leviathans';
import type { Boss } from '../sim/boss';
import { air } from './atmosphere';
import { hasModel, part } from './models';

/** A leviathan's hull, made in Blender (art/world.py, art/drover.py, art/whiteout.py, art/plough.py). While its model isn't there it is drawn as the boxes you can fly into. Guns, engines and other parts are drawn as separate targets. */
export class BossView {
  readonly group = new THREE.Group();
  private design: Leviathan | null = null;
  private drawn = false; // from its model
  private doors: { mesh: THREE.Mesh; up: number }[] = [];
  /** The two pieces of a hull that breaks. */
  private halves: { group: THREE.Group; z: number }[] = [];
  private flames: THREE.Mesh[] = [];
  private throat: THREE.MeshBasicMaterial | null = null;
  /** Lines that light up with its pulse. */
  private veins: THREE.MeshBasicMaterial | null = null;
  private lamps = new THREE.MeshBasicMaterial({ color: 0xffb454 });

  update(boss: Boss | null, alpha: number): void {
    // One that broke in two leaves its wreck on the land.
    this.group.visible = !!boss && (!boss.gone || boss.broken || boss.design.route.kind === 'crawl');
    air[41] = 0;
    if (!boss) return;
    if (boss.design !== this.design || this.drawn !== (!!boss.design.model && hasModel(boss.design.model))) this.build(boss.design);
    this.group.position.set(boss.prev.x, boss.prev.y, boss.prev.z).lerp(new THREE.Vector3(boss.pos.x, boss.pos.y, boss.pos.z), alpha);
    this.group.quaternion.set(boss.rot.x, boss.rot.y, boss.rot.z, boss.rot.w);
    if (boss.design.route.kind === 'crawl') { const p = this.group.position; air.set([p.x, p.y, p.z, boss.path.x, -boss.path.z, 2], 36); }
    if (boss.design.breakAt !== undefined) {
      const p = this.group.position;
      air.set([p.x, p.y, p.z, boss.path.x, -boss.path.z, boss.gone ? 0 : 1], 36); // its shadow, see atmosphere.ts
      for (const { group, z } of this.halves) {
        group.position.set(0, 0, 0); group.quaternion.identity();
        if (!boss.broken) continue;
        const h = boss.half(z), m = new THREE.Vector3(h.middle.x, h.middle.y, h.middle.z);
        group.quaternion.set(h.turn.x, h.turn.y, h.turn.z, h.turn.w);
        group.position.copy(m).add(h.drift).sub(m.applyQuaternion(group.quaternion));
      }
    }
    this.veins?.color.setScalar(boss.falling ? 0.05 : 0.16 + 2.6 * boss.glow);
    this.throat?.color.setScalar(boss.falling ? 0.03 : boss.burning ? 0.35 : 1);
    for (const f of this.flames) { f.visible = !boss.burning; f.scale.z = 1 + 0.06 * Math.sin(performance.now() / 23); }
    const t = boss.design.tunnel;
    if (!t) return;
    // Each half slides apart behind the roof and floor.
    for (const { mesh, up } of this.doors) { mesh.visible = boss.doors < 1; mesh.scale.y = Math.max(0.001, 1 - boss.doors); mesh.position.y = up * t.y * (1 + boss.doors) * 0.5; }
    if (boss.burning) { this.lamps.color.set(boss.falling ? 0x2a0d06 : 0xff6a24); return; }
    this.lamps.color.set(boss.openFor > 12 ? 0x7dffb0 : boss.openFor > 0 ? 0xffb454 : 0xff4a38);
  }
  /** A place on the hull from tail to nose (-0.5 to 0.5), relative to its middle, in the world's directions. */
  along(share: number): THREE.Vector3 { return new THREE.Vector3(0, 0, -(this.design?.solid ? 2 * this.design.spread.z : 0) * share).applyQuaternion(this.group.quaternion); }

  private build(d: Leviathan): void {
    this.group.traverse((o) => { if (this.design && !this.drawn && (o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
    this.group.clear(); this.doors = []; this.halves = []; this.flames = []; this.throat = this.veins = null; this.design = d; this.drawn = !!d.model && hasModel(d.model);
    if (this.drawn && d.breakAt === undefined) {
      const own = new Map<THREE.Material, THREE.Material>(), named = (n: string): THREE.MeshBasicMaterial | null => ([...own.values()].find((m) => m.name === n) as THREE.MeshBasicMaterial | undefined) ?? null;
      this.group.add(part(d.model!, 'body', own));
      this.throat = named('lamp-engine'); this.veins = named('lamp-pulse');
      return;
    }
    const plates = platesTexture(), hull = new THREE.MeshStandardMaterial({ color: 0x8b9299, map: plates, roughness: 0.75, metalness: 0.15 });
    const cut = d.breakAt ?? -Infinity, own = new Map<THREE.Material, THREE.Material>();
    this.halves = [cut - 1, cut + 1].map((z) => ({ group: new THREE.Group(), z }));
    const [front, rear] = this.halves.map((h) => h.group);
    this.group.add(front, rear);
    if (this.drawn) { front.add(part(d.model!, 'front', own)); rear.add(part(d.model!, 'rear', own)); this.throat = ([...own.values()].find((m) => m.name === 'lamp-engine') as THREE.MeshBasicMaterial | undefined) ?? null; }
    else for (const [g, from, to] of [[front, -Infinity, cut], [rear, cut, Infinity]] as const) {
      const cuts = d.hull.filter((b) => b.min.z < to && b.max.z > from).map((b) => solid({ min: { ...b.min, z: Math.max(b.min.z, from) }, max: { ...b.max, z: Math.min(b.max.z, to) } }));
      if (cuts.length) g.add(new THREE.Mesh(mergeGeometries(cuts), hull));
    }
    const t = d.tunnel;
    if (!t) return;
    const door = new THREE.MeshStandardMaterial({ color: 0x59616a, map: plates, roughness: 0.6, metalness: 0.3 });
    for (const z of [t.stern - t.thick, t.bow]) for (const up of [1, -1]) {
      const mesh = new THREE.Mesh(solid({ min: { x: -t.x, y: -t.y / 2, z }, max: { x: t.x, y: t.y / 2, z: z + t.thick } }), door);
      this.doors.push({ mesh, up }); (z < cut ? front : rear).add(mesh);
    }
    // Lamps: a frame round each end, and lines along the tunnel that show which way it runs. Green is open, red is shut.
    const bar = (x: number, y: number, z: number, w: number, h: number, l: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, l).translate(x, y, z), ends: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
    for (const z of [t.stern + 1, t.bow - 1]) for (const s of [1, -1]) ends[z < cut ? 0 : 1].push(bar(0, s * (t.y + 4), z, 2 * t.x + 16, 4, 2), bar(s * (t.x + 6), 0, z, 4, 2 * t.y + 8, 2));
    for (let z = t.bow + 25; z < t.stern - 20; z += 50) for (const s of [1, -1]) ends[z < cut ? 0 : 1].push(bar(s * (t.x - 1), t.y - 1.5, z, 2, 2, 26), bar(s * (t.x - 1), -t.y + 1.5, z, 2, 2, 26));
    // Drawn before the land: what the hull hides then costs nothing. In the tunnel that is nearly everything.
    this.group.traverse((o) => { o.renderOrder = -1; });
    ends.forEach((lines, i) => { if (lines.length) (i ? rear : front).add(new THREE.Mesh(mergeGeometries(lines), this.lamps)); });
    if (this.drawn) for (const s of [1, -1]) {
      // Brightest at the engine, fading to nothing.
      const shape = new THREE.CylinderGeometry(6, 21, 170, 24, 8, true).rotateX(Math.PI / 2).scale(1, 2, 1).translate(0, 0, 85), at = shape.attributes.position, tint = new Float32Array(at.count * 3);
      for (let i = 0; i < at.count; i++) tint.fill((1 - at.getZ(i) / 170) ** 2, i * 3, i * 3 + 3);
      shape.setAttribute('color', new THREE.BufferAttribute(tint, 3));
      const flame = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: 0x4f8fe0, vertexColors: true, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      flame.position.set(s * 125, 2.5, 546); this.flames.push(flame); rear.add(flame);
    }
  }
}

const TILE = 40; // metres
/** A box whose surface picture keeps its size in metres, so you can judge speed and distance by it. */
function solid(b: Box): THREE.BufferGeometry {
  const w = b.max.x - b.min.x, h = b.max.y - b.min.y, l = b.max.z - b.min.z, g = new THREE.BoxGeometry(w, h, l), uv = g.attributes.uv;
  // Four corners a side, in the order right, left, top, bottom, back, front.
  const sides = [[l, h], [l, h], [w, l], [w, l], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const [a, c] = sides[Math.floor(i / 4)]; uv.setXY(i, (uv.getX(i) * a) / TILE, (uv.getY(i) * c) / TILE); }
  return g.translate((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
}
let plates: THREE.Texture | null = null;
/** Plain grey plates with dark seams, each picture 40 m across. */
function platesTexture(): THREE.Texture {
  if (plates) return plates;
  const c = document.createElement('canvas'), n = 256; c.width = c.height = n;
  const g = c.getContext('2d')!, shades = ['#e4e6e8', '#d6d9dc', '#dfe1e4', '#cfd3d6'];
  shades.forEach((s, i) => { g.fillStyle = s; g.fillRect((i % 2) * 128, Math.floor(i / 2) * 128, 128, 128); });
  g.strokeStyle = '#8d9297'; g.lineWidth = 3;
  for (const at of [1, 129]) { g.beginPath(); g.moveTo(at, 0); g.lineTo(at, n); g.moveTo(0, at); g.lineTo(n, at); g.stroke(); }
  plates = new THREE.CanvasTexture(c);
  plates.wrapS = plates.wrapT = THREE.RepeatWrapping; plates.colorSpace = THREE.SRGBColorSpace; plates.anisotropy = 8;
  return plates;
}
