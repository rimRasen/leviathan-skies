import * as THREE from 'three';
import type { GroundKind } from '../data/tuning';
import { hasModel, part, partNames } from './models';

/** A ground target or a part of the flagship. Models come from Blender (art/world.py), larger than life so they can be picked out from a fast jet. */
export class GroundView {
  readonly group = new THREE.Group();
  private turret: THREE.Object3D | null = null;
  private paint: THREE.MeshStandardMaterial[];
  private fire: THREE.Mesh | null = null; // engine flame or glowing core

  /** `below`: hangs under the flagship's hull. `left`: on a leviathan's left side. */
  constructor(readonly kind: GroundKind, below = false, left = false) {
    const own = new Map<THREE.Material, THREE.Material>(), all = partNames('ground'), body = new THREE.Group();
    for (const name of [kind, `${kind}-turret`]) if (all.includes(name)) {
      const node = part('ground', name, own);
      node.position.x = 0; // they stand in a row in the file
      if (name !== kind) this.turret = node;
      body.add(node);
    }
    if (!body.children.length) { const file = kind === 'seeder' ? 'whiteout' : kind === 'lifter' ? 'plough' : 'drover'; body.add(hasModel(file) ? part(file, kind, own) : this.plain(kind, own)); }
    if (left && kind === 'bay') body.rotation.y = Math.PI;
    if (below) body.scale.y = -1;
    this.group.add(body);
    this.paint = [...own.values()] as THREE.MeshStandardMaterial[];
    if (kind === 'engine') this.fire = new THREE.Mesh(new THREE.ConeGeometry(6, 46, 16, 1, true).rotateX(Math.PI / 2).translate(0, 0, 37),
      new THREE.MeshBasicMaterial({ color: 0x8fc4ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    if (kind === 'core') { this.fire = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 16), new THREE.MeshBasicMaterial({ color: 0xff7a3a, fog: false })); this.fire.position.y = 4; }
    if (kind === 'reactor') this.fire = new THREE.Mesh(new THREE.SphereGeometry(11, 24, 16), new THREE.MeshBasicMaterial({ color: 0x66e0ff, fog: false }));
    if (kind === 'vent') { this.fire = new THREE.Mesh(new THREE.BoxGeometry(20, 2, 20), new THREE.MeshBasicMaterial({ color: 0xff7a3a, fog: false })); this.fire.position.y = 3; }
    if (kind === 'lifter') { this.fire = new THREE.Mesh(new THREE.CylinderGeometry(24, 10, 34, 24, 1, true).translate(0, 22, 0), new THREE.MeshBasicMaterial({ color: 0x3f9cff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false })); if (below) this.fire.rotation.x = Math.PI; }
    if (kind === 'seeder') { this.fire = new THREE.Mesh(new THREE.SphereGeometry(5, 20, 12), new THREE.MeshBasicMaterial({ color: 0x9fefff, fog: false })); this.fire.position.y = 15; }
    if (this.fire) this.group.add(this.fire);
  }
  /** A leviathan's own parts while its model isn't there: plain blocks. */
  private plain(kind: GroundKind, own: Map<THREE.Material, THREE.Material>): THREE.Object3D {
    const body = new THREE.Group(), block = (w: number, h: number, l: number, colour: number, x = 0, y = 0, z = 0): void => {
      const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.7 }), mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
      mesh.position.set(x, y, z); own.set(m, m); body.add(mesh);
    };
    if (kind === 'bay') { block(14, 46, 76, 0xc98a2b); block(18, 34, 60, 0x23272c); } // a dark mouth in a yellow frame
    else if (kind === 'vent') for (const s of [1, -1]) { block(28, 7, 4, 0x4d5358, 0, 0, s * 12); block(4, 7, 28, 0x4d5358, s * 12, 0, 0); }
    else for (const s of [1, -1]) block(18, 5, 18, 0x4d5358, 0, s * 13, 0);
    return body;
  }
  /** Radar dishes sweep; guns and launchers face their target. */
  aim(time: number, dx: number | null, dz: number): void {
    this.fire?.scale.setScalar(1 + 0.08 * Math.sin(time * (this.kind === 'engine' ? 60 : 6)));
    if (this.turret) this.turret.rotation.y = dx === null ? time * 0.8 : Math.atan2(-dx, -dz);
  }
  glow(amount: number): void { for (const p of this.paint) p.emissive?.setScalar(amount); }
  /** Burnt out. */
  char(): void {
    this.glow(0);
    for (const p of this.paint) p.color.multiplyScalar(0.14);
    if (this.fire) this.fire.visible = false;
    this.group.scale.y = 0.55;
  }
  dispose(): void { this.fire?.geometry.dispose(); for (const p of this.paint) p.dispose(); }
}
