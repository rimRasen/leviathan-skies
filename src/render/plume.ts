import * as THREE from 'three';
import { terrainHeight, VOLCANOES } from '../sim/terrain';
import { SMOKE_BODY, Sprites } from './sprites';

const PUFFS = 34, LIFE = 95; // seconds from the crater to nothing
/** Ash clouds rising from the two big volcanoes and leaning with the wind. Only for the eye: they hide nobody from missiles. */
export class Plumes {
  private sprites = new Sprites(PUFFS * 2, SMOKE_BODY);
  readonly mesh = this.sprites.mesh;
  private vents = VOLCANOES.slice(0, 2).map(([x, z, , , rim]) => ({ x, z, rim, y: terrainHeight(x, z) }));
  private list: { x: number; y: number; z: number; size: number; shade: number; hot: number; see: number; turn: number; far: number }[] = [];

  update(eye: THREE.Vector3, time: number): void {
    this.sprites.clear(); this.list.length = 0;
    for (const v of this.vents) {
      if (Math.hypot(v.x - eye.x, v.z - eye.z) > 26000) continue;
      const big = v.rim / 430;
      for (let i = 0; i < PUFFS; i++) {
        const age = (time / LIFE + i / PUFFS) % 1, own = (i * 0.618) % 1, sway = Math.sin(i * 2.4);
        const x = v.x + (age * age * 2100 + sway * (60 + age * 330)) * big, z = v.z + (age * 520 + Math.cos(i * 1.7) * (60 + age * 300)) * big, y = v.y + 30 + Math.pow(age, 0.72) * 1750 * big;
        this.list.push({ x, y, z, size: (170 + age * 620 + own * 120) * big, shade: 0.34 + age * 0.4 + own * 0.08, hot: Math.max(0, 1 - age * 14), see: Math.min(1, age * 16) * Math.pow(1 - age, 0.8) * 0.85, turn: i * 1.9 + time * 0.012 * (i % 2 ? 1 : -1), far: Math.hypot(x - eye.x, y - eye.y, z - eye.z) });
      }
    }
    this.list.sort((a, b) => b.far - a.far);
    for (const p of this.list) {
      const near = Math.min(1, Math.max(0, (p.far - p.size * 0.25) / p.size)); // thins out as you fly through it
      this.sprites.add(p.x, p.y, p.z, p.size, p.shade + p.hot * 0.9, p.shade * 0.94 + p.hot * 0.12, p.shade * 0.9, p.see * near, p.hot * 0.5, p.turn);
    }
    this.sprites.send();
  }
}
