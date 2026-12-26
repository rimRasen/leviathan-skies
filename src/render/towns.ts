import * as THREE from 'three';
import { bridges, rocks, turbines, wonders } from '../sim/landmarks';
import { regionAt } from '../sim/regions';
import { AREA_HALF, canyonX, terrainHeight } from '../sim/terrain';
import { farmAt } from './landcover';
import { shadeByLand } from './landmap';
import { part } from './models';

const up = new THREE.Vector3(0, 1, 0);

/** Windows: about two in three light up when the daylight goes. */
function lightUp(material: THREE.Material): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoom;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoom = position + floor(instanceMatrix[3].xyz) * 3.0;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoom;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 room = floor(vRoom / 3.0);
        totalEmissiveRadiance += vec3(1.0, 0.30, 0.04) * TOWNS * 2.6 * step(0.35, fract(sin(dot(room, vec3(12.99, 78.23, 37.72))) * 4375.85));`);
  };
}

/** Towns, bridges, wind turbines and rocks (models: art/scenery.py). Each kind is one draw call. */
export class Towns {
  readonly group = new THREE.Group();
  private rotors: THREE.InstancedMesh;
  private spin = 0;

  constructor() {
    const lists: Record<string, THREE.Matrix4[]> = {};
    const put = (kind: string, x: number, y: number, z: number, turn: number, size = 1, tilt = 0): void => {
      const q = new THREE.Quaternion().setFromAxisAngle(up, turn);
      if (tilt) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, tilt * 0.7)));
      (lists[kind] ??= []).push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(size, size, size)));
    };
    let seed = 777;
    const random = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const towns: [number, number][] = [];
    const big = rocks.filter((r) => r.kind === 'mesa' || r.kind === 'arch');
    for (let tries = 0; towns.length < 30 && tries < 6000; tries++) {
      const x = (random() - 0.5) * 2 * (AREA_HALF - 1500), z = (random() - 0.5) * 2 * (AREA_HALF - 1500), h = terrainHeight(x, z);
      if (h < 20 || h > 650 || farmAt(x, z) < 0.25 || Math.abs(x - canyonX(z)) < 900 || towns.some(([a, b]) => Math.hypot(a - x, b - z) < 3800)) continue;
      if ([[180, 0], [-180, 0], [0, 180], [0, -180]].some(([a, b]) => Math.abs(terrainHeight(x + a, z + b) - h) > 24)) continue;
      towns.push([x, z]);
      const turn = random() * 3.14, c = Math.cos(turn), s = Math.sin(turn), reach = 4 + Math.floor(random() * 6);
      for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
        const d = Math.hypot(i, j) / reach;
        if (d > 1 || random() < 0.08 + d * 0.4) continue;
        const u = i * 34 + (random() - 0.5) * 8, v = j * 38 + (random() - 0.5) * 8, px = x + u * c + v * s, pz = z - u * s + v * c, ground = terrainHeight(px, pz);
        if (big.some((r) => Math.hypot(r.x - px, r.z - pz) < 190 * r.size)) continue;
        if (wonders.some((w) => Math.hypot(w.x - px, w.z - pz) < 170)) continue;
        if (ground < 12 || Math.abs(terrainHeight(px + 8, pz) - ground) + Math.abs(terrainHeight(px, pz + 8) - ground) > 5) continue;
        const kind = !i && !j ? 'church' : d < 0.45 && random() < 0.6 ? 'block' : d > 0.8 && random() < 0.35 ? (random() < 0.3 ? 'hall' : 'barn') : random() < 0.55 ? 'house' : 'house2';
        put(kind, px, ground, pz, turn + (random() < 0.5 ? 0 : 1.571) + (random() - 0.5) * 0.15, 0.95 + random() * 0.25);
      }
    }
    // Fallen rock along the canyon floor and on steep ground.
    for (let i = 0; i < 5200; i++) {
      const z = (random() - 0.5) * 2 * AREA_HALF, inCanyon = i % 3 > 0, x = inCanyon ? canyonX(z) + (random() < 0.5 ? -1 : 1) * (80 + random() * 75) : (random() - 0.5) * 2 * AREA_HALF;
      const h = terrainHeight(x, z), steep = Math.abs(terrainHeight(x + 10, z) - h) + Math.abs(terrainHeight(x, z + 10) - h);
      if (h < 1 || steep > 13 || (!inCanyon && steep < 7)) continue;
      put(random() < 0.5 ? 'rock' : 'rock2', x, h - 1, z, random() * 6.3, 0.2 + random() ** 3 * 0.9, (random() - 0.5) * 0.8);
    }
    for (const b of bridges) put('bridge', b.x, b.y, b.z, b.turn);
    for (const t of turbines) { put('turbine', t.x, t.y, t.z, t.turn); put('turbine-rotor', t.x, t.y, t.z, t.turn); }

    for (const w of wonders) put(w.kind, w.x, w.y, w.z, w.turn);
    let rotors: THREE.InstancedMesh | null = null;
    for (const [kind, list] of Object.entries(lists)) {
      part(wonders.some((w) => w.kind === kind) ? 'wonders' : 'scenery', kind).traverse((o) => {
        const piece = o as THREE.Mesh;
        if (!piece.isMesh) return;
        if ((piece.material as THREE.Material).name === 'window') lightUp(piece.material as THREE.Material);
        shadeByLand(piece.material as THREE.Material);
        const mesh = new THREE.InstancedMesh(piece.geometry, piece.material, list.length);
        list.forEach((m, i) => mesh.setMatrixAt(i, m));
        // Boulders take the colour of the canyon's rock.
        if (kind.startsWith('rock')) list.forEach((_, i) => mesh.setColorAt(i, new THREE.Color(0xa8795a).lerp(new THREE.Color(0x3a3535), regionAt(list[i].elements[12], list[i].elements[14])[3]).multiplyScalar(0.75 + (i % 5) * 0.09)));
        mesh.frustumCulled = false;
        if (kind === 'turbine-rotor') rotors = mesh;
        this.group.add(mesh);
      });
    }
    this.rotors = rotors!;
  }

  update(eye: THREE.Vector3, time: number): void {
    if (Math.abs(time - this.spin) < 0.001) return;
    this.spin = time;
    const m = new THREE.Matrix4(), hub = new THREE.Vector3(), q = new THREE.Quaternion(), roll = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    turbines.forEach((t, i) => {
      if (Math.hypot(t.x - eye.x, t.z - eye.z) > 9000) return;
      // The rotor's own origin is its hub.
      q.setFromAxisAngle(up, t.turn);
      hub.set(0, 83.4, -5).applyQuaternion(q);
      m.compose(hub.set(t.x + hub.x, t.y + hub.y, t.z + hub.z), q.multiply(roll.setFromAxisAngle(new THREE.Vector3(0, 0, 1), time * 1.3 + i)), one);
      this.rotors.setMatrixAt(i, m);
    });
    this.rotors.instanceMatrix.needsUpdate = true;
  }
}
