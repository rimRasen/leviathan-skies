import * as THREE from 'three';
import type { GroundKind } from '../data/tuning';
import { part, partNames } from './models';

/** A ground target or a part of the flagship. Models come from Blender (art/world.py), larger than life so they can be picked out from a fast jet. */
export class GroundView {
  readonly group = new THREE.Group();
  private turret: THREE.Object3D | null = null;
  private paint: THREE.MeshStandardMaterial[];
  private fire: THREE.Mesh | null = null; // engine flame or glowing core

  /** `below`: hangs under the flagship's hull. */
  constructor(readonly kind: GroundKind, below = false) {
    const own = new Map<THREE.Material, THREE.Material>(), all = partNames('ground'), body = new THREE.Group();
    for (const name of [kind, `${kind}-turret`]) if (all.includes(name)) {
      const node = part('ground', name, own);
      node.position.x = 0; // they stand in a row in the file
      if (name !== kind) this.turret = node;
      body.add(node);
    }
    if (below) body.scale.y = -1;
    this.group.add(body);
    this.paint = [...own.values()] as THREE.MeshStandardMaterial[];
    if (kind === 'engine') this.fire = new THREE.Mesh(new THREE.ConeGeometry(6, 46, 16, 1, true).rotateX(Math.PI / 2).translate(0, 0, 37),
      new THREE.MeshBasicMaterial({ color: 0x8fc4ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    if (kind === 'core') { this.fire = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 16), new THREE.MeshBasicMaterial({ color: 0xff7a3a, fog: false })); this.fire.position.y = 4; }
    if (this.fire) this.group.add(this.fire);
  }
  /** Radar dishes sweep; guns and launchers face their target. */
  aim(time: number, dx: number | null, dz: number): void {
    this.fire?.scale.setScalar(1 + 0.08 * Math.sin(time * (this.kind === 'core' ? 6 : 60)));
    if (this.turret) this.turret.rotation.y = dx === null ? time * 0.8 : Math.atan2(-dx, -dz);
  }
  glow(amount: number): void { for (const p of this.paint) p.emissive.setScalar(amount); }
  /** Burnt out. */
  char(): void {
    this.glow(0);
    for (const p of this.paint) p.color.multiplyScalar(0.14);
    if (this.fire) this.fire.visible = false;
    this.group.scale.y = 0.55;
  }
  dispose(): void { this.fire?.geometry.dispose(); for (const p of this.paint) p.dispose(); }
}
