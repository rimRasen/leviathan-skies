import * as THREE from 'three';
import type { Boss } from '../sim/boss';
import { part } from './models';

/** The flagship's hull: a flying wing 266 m across, made in Blender (art/world.py). Its guns and engines are drawn as separate targets. */
export class BossView {
  readonly group = new THREE.Group();
  constructor() { this.group.add(part('flagship', 'body')); }
  update(boss: Boss | null, alpha: number): void {
    this.group.visible = !!boss && !boss.gone;
    if (!boss) return;
    this.group.position.set(boss.prev.x, boss.prev.y, boss.prev.z).lerp(new THREE.Vector3(boss.pos.x, boss.pos.y, boss.pos.z), alpha);
    this.group.quaternion.set(boss.rot.x, boss.rot.y, boss.rot.z, boss.rot.w);
  }
}
