import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Box, Leviathan } from '../data/leviathans';
import type { Boss } from '../sim/boss';
import { part } from './models';

/** A leviathan's hull. The flagship was made in Blender (art/world.py); the others are drawn as the boxes you can fly into. Guns, engines and other parts are drawn as separate targets. */
export class BossView {
  readonly group = new THREE.Group();
  private design: Leviathan | null = null;
  private doors: { mesh: THREE.Mesh; up: number }[] = [];
  private lamps = new THREE.MeshBasicMaterial({ color: 0xffb454 });

  update(boss: Boss | null, alpha: number): void {
    this.group.visible = !!boss && !boss.gone;
    if (!boss) return;
    if (boss.design !== this.design) this.build(boss.design);
    this.group.position.set(boss.prev.x, boss.prev.y, boss.prev.z).lerp(new THREE.Vector3(boss.pos.x, boss.pos.y, boss.pos.z), alpha);
    this.group.quaternion.set(boss.rot.x, boss.rot.y, boss.rot.z, boss.rot.w);
    const t = boss.design.tunnel;
    if (!t) return;
    // Each half slides apart behind the roof and floor.
    for (const { mesh, up } of this.doors) { mesh.visible = boss.doors < 1; mesh.scale.y = Math.max(0.001, 1 - boss.doors); mesh.position.y = up * t.y * (1 + boss.doors) * 0.5; }
    this.lamps.color.set(boss.openFor > 12 ? 0x7dffb0 : boss.openFor > 0 ? 0xffb454 : 0xff4a38);
  }
  /** A place on the hull from tail to nose (-0.5 to 0.5), relative to its middle, in the world's directions. */
  along(share: number): THREE.Vector3 { return new THREE.Vector3(0, 0, -(this.design?.solid ? 2 * this.design.spread.z : 0) * share).applyQuaternion(this.group.quaternion); }

  private build(d: Leviathan): void {
    this.group.traverse((o) => { if (this.design && !this.design.model && (o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
    this.group.clear(); this.doors = []; this.design = d;
    if (d.model) { this.group.add(part(d.model, 'body')); return; }
    const plates = platesTexture(), hull = new THREE.MeshStandardMaterial({ color: 0x8b9299, map: plates, roughness: 0.75, metalness: 0.15 });
    this.group.add(new THREE.Mesh(mergeGeometries(d.hull.map(solid)), hull));
    const t = d.tunnel;
    if (!t) return;
    const door = new THREE.MeshStandardMaterial({ color: 0x59616a, map: plates, roughness: 0.6, metalness: 0.3 });
    for (const z of [t.stern - t.thick, t.bow]) for (const up of [1, -1]) {
      const mesh = new THREE.Mesh(solid({ min: { x: -t.x, y: -t.y / 2, z }, max: { x: t.x, y: t.y / 2, z: z + t.thick } }), door);
      this.doors.push({ mesh, up }); this.group.add(mesh);
    }
    // Lamps: a frame round each end, and lines along the tunnel that show which way it runs. Green is open, red is shut.
    const bar = (x: number, y: number, z: number, w: number, h: number, l: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, l).translate(x, y, z), lines: THREE.BufferGeometry[] = [];
    for (const z of [t.stern + 1, t.bow - 1]) for (const s of [1, -1]) lines.push(bar(0, s * (t.y + 4), z, 2 * t.x + 16, 4, 2), bar(s * (t.x + 6), 0, z, 4, 2 * t.y + 8, 2));
    for (let z = t.bow + 25; z < t.stern - 20; z += 50) for (const s of [1, -1]) lines.push(bar(s * (t.x - 1), t.y - 1.5, z, 2, 2, 26), bar(s * (t.x - 1), -t.y + 1.5, z, 2, 2, 26));
    this.group.add(new THREE.Mesh(mergeGeometries(lines), this.lamps));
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
