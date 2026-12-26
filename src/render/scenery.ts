import * as THREE from 'three';
import { regionAt } from '../sim/regions';
import { terrainHeight } from '../sim/terrain';
import { CLOUD_SHADOW, HAZE, REGION, shared } from './atmosphere';
import { farmAt, forestAt } from './landcover';
import { LAND_LIGHT, LAND_SPAN, shadeByLand } from './landmap';
import { shapeOf } from './models';

const CELL = 200, RADIUS = 9, PER_CELL = 44;
const CELLS_SEEN = (RADIUS * 2 + 1) ** 2;
/** In the order of art/trees.py. */
const KINDS = ['spruce', 'oak', 'birch', 'pine', 'maple', 'cypress', 'acacia', 'palm', 'dead', 'bush'] as const;
type Kind = (typeof KINDS)[number];

/** Which tree grows here: by region, height and how near water is. `luck` 0..1. */
function choose(r: number[], h: number, luck: number, farm: number): Kind {
  const [autumn, snow, desert, ash] = r, high = h > 420 + luck * 150;
  if (ash > 0.35 + luck * 0.3) return luck > 0.9 ? 'bush' : 'dead';
  if (desert > 0.12 + luck * 0.2) return h < 34 ? (luck < 0.8 ? 'palm' : 'bush') : desert > 0.6 ? (luck < 0.93 ? 'bush' : luck < 0.97 ? 'acacia' : 'dead') : luck < 0.55 ? 'acacia' : 'bush';
  if (snow > 0.3 + luck * 0.3) return luck < 0.72 ? 'spruce' : luck < 0.86 ? 'pine' : luck < 0.94 ? 'birch' : 'dead';
  if (high) return luck < 0.7 ? 'spruce' : 'pine';
  if (autumn > 0.25 + luck * 0.3) return luck < 0.66 ? 'maple' : luck < 0.82 ? 'birch' : 'spruce';
  if (farm > 0.35) return luck < 0.45 ? 'cypress' : luck < 0.8 ? 'oak' : 'birch';
  return luck < 0.38 ? 'oak' : luck < 0.6 ? 'birch' : luck < 0.78 ? 'pine' : 'spruce';
}

/** Leaves are cut out of a picture. Crowns are lit as if round, and carry snow in snowy places. */
function leaves(map: THREE.Texture): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRegion = shared.uRegion;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vSnow;\n${REGION}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 stands = instanceMatrix[3].xyz;
        vSnow = vec2(max(smoothstep(0.35, 0.75, regionOf(stands.xz).g), smoothstep(780.0, 980.0, stands.y)), normal.y);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSnow;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        // Small versions of the picture lose their thin parts. This keeps far trees as full as near ones.
        vec2 texels = fwidth(vMapUv) * vec2(1536.0, 3840.0);
        diffuseColor.a *= 1.0 + 0.28 * log2(max(1.0, max(texels.x, texels.y)));`)
      .replace('#include <color_fragment>', `float bright = diffuseColor.g;
        #include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.80, 0.88), vSnow.x * smoothstep(0.05, 0.5, vSnow.y) * smoothstep(0.01, 0.09, bright) * 0.52);`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;');
  };
  shadeByLand(m);
  return m;
}

/** Trees near the player: ten kinds modelled in Blender (art/trees.py). Close ones are built from branches,
 *  the rest are three photos of the same tree. Known-size objects rushing past are the strongest speed cue. */
export class Trees {
  readonly group = new THREE.Group();
  low = false;
  private near: THREE.InstancedMesh[] = [];
  private far: THREE.InstancedMesh[] = [];
  private cells = new Map<string, Float32Array>();
  private at = '';
  private ahead = 0;

  constructor() {
    const map = (shapeOf('nature', 'oak').material as THREE.MeshStandardMaterial).map!, material = leaves(map);
    map.anisotropy = 4;
    for (const kind of KINDS) for (const name of [kind, `${kind}-far`]) {
      const g = shapeOf('nature', name).geometry.clone(), p = g.getAttribute('position'), n = new Float32Array(p.count * 3), v = new THREE.Vector3();
      g.computeBoundingBox();
      const top = g.boundingBox!.max.y, tall = kind === 'spruce' || kind === 'cypress', low = kind === 'palm' || kind === 'acacia' ? 0.7 : 0.45;
      for (let i = 0; i < p.count; i++) {
        v.set(p.getX(i), tall ? 0 : p.getY(i) - top * low, p.getZ(i)).multiplyScalar(1 / (top * 0.4)); v.y += tall ? 0.3 + 0.3 * p.getY(i) / top : 0.35;
        if (v.lengthSq() < 0.01) v.set(0, 1, 0);
        v.normalize(); n.set([v.x, v.y, v.z], i * 3);
      }
      g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      const isFar = name !== kind, mesh = new THREE.InstancedMesh(g, material, isFar ? CELLS_SEEN * PER_CELL * 2 : 25 * PER_CELL * 2);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
      mesh.frustumCulled = false; mesh.count = 0;
      (isFar ? this.far : this.near).push(mesh);
      this.group.add(mesh);
    }
  }

  update(eye: THREE.Vector3): void {
    const cx = Math.floor(eye.x / CELL), cz = Math.floor(eye.z / CELL), key = `${cx},${cz},${this.low}`;
    if (key === this.at) {
      // Between crossings, prepare the next cells a little at a time, so crossing one costs little.
      const until = performance.now() + 0.7, W = (this.low ? 7 : RADIUS) + 2;
      for (; this.ahead < (W * 2 + 1) ** 2 && performance.now() < until; this.ahead++) this.cell(cx - W + (this.ahead % (W * 2 + 1)), cz - W + Math.floor(this.ahead / (W * 2 + 1)));
      return;
    }
    this.at = key; this.ahead = 0;
    const all = [...this.near, ...this.far], n = all.map(() => 0), R = this.low ? 7 : RADIUS;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const trees = this.cell(cx + i, cz + j), close = !this.low && i * i + j * j < 6;
      for (let k = 0; k < trees.length; k += 5) {
        const s = trees[k + 3], kind = trees[k + 4], which = close ? kind : kind + KINDS.length, mesh = all[which], a = s * 500, wide = s * (0.85 + ((s * 331) % 1) * 0.35), c = Math.cos(a) * wide, d = Math.sin(a) * wide;
        const at = n[which]++ * 16, m = mesh.instanceMatrix.array, t = mesh.instanceColor!.array, u = (at / 16) * 3;
        m[at] = c; m[at + 1] = 0; m[at + 2] = -d; m[at + 3] = 0; m[at + 4] = 0; m[at + 5] = s; m[at + 6] = 0; m[at + 7] = 0; m[at + 8] = d; m[at + 9] = 0; m[at + 10] = c; m[at + 11] = 0;
        m[at + 12] = trees[k]; m[at + 13] = trees[k + 1]; m[at + 14] = trees[k + 2]; m[at + 15] = 1;
        // Each tree a little different; maples run from gold through orange to deep red.
        const shade = 0.82 + ((s * 773) % 1) * 0.4, warm = (s * 1217) % 1, maple = KINDS[kind] === 'maple';
        t[u] = shade * (maple ? 0.75 + warm * 0.35 : 0.88 + warm * 0.28); t[u + 1] = shade * (maple ? 0.32 + warm * warm * 1.15 : 1); t[u + 2] = shade * (maple ? 0.9 : 0.85 + (1 - warm) * 0.25);
      }
    }
    all.forEach((mesh, i) => { mesh.count = n[i]; if (n[i]) { mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n[i] * 16); mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.clearUpdateRanges(); mesh.instanceColor!.addUpdateRange(0, n[i] * 3); mesh.instanceColor!.needsUpdate = true; } });
    if (this.cells.size > 4000) this.cells.clear();
  }

  private cell(cx: number, cz: number): Float32Array {
    const key = `${cx},${cz}`;
    const known = this.cells.get(key);
    if (known) return known;
    let seed = (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0;
    const random = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const out: number[] = [], mx = (cx + 0.5) * CELL, mz = (cz + 0.5) * CELL, region = regionAt(mx, mz), forest = forestAt(mx, mz), farm = farmAt(mx, mz);
    const count = Math.round(2 + (PER_CELL - 2) * Math.max(forest, region[2] * 0.4, region[3] * 0.25));
    for (let i = 0; i < count; i++) {
      const x = (cx + random()) * CELL, z = (cz + random()) * CELL, luck = random(), size = 0.72 + random() * 0.6;
      const h = terrainHeight(x, z), ax = (terrainHeight(x + 8, z) - h) / 8, az = (terrainHeight(x, z + 8) - h) / 8;
      if (h < (region[2] > 0.3 ? 3 : 8) || h > 1000 || Math.abs(ax) + Math.abs(az) > 0.75) continue;
      out.push(x, h, z, size, KINDS.indexOf(choose(region, h, luck, farm)));
      // In a wood a second tree stands close by, on the same slope.
      if (forest < 0.5) continue;
      const a = random() * 6.283, d = 7 + random() * 5, dx = Math.cos(a) * d, dz = Math.sin(a) * d;
      out.push(x + dx, h + ax * dx + az * dz - 0.4, z + dz, size * (0.7 + random() * 0.35), KINDS.indexOf(choose(region, h, (luck + 0.3 * random()) % 1, farm)));
    }
    const made = new Float32Array(out);
    this.cells.set(key, made);
    return made;
  }
}

/** Sky, sun, high thin cloud and sea, all centred on the viewer. */
export class Backdrop {
  readonly group = new THREE.Group();
  private sky: THREE.Mesh;
  private sea: THREE.Mesh;

  constructor() {
    const vertex = 'varying vec3 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
    const head = `varying vec3 vAt; uniform sampler2D uNoise; uniform float uTime, uWhite;
      ${HAZE}
      vec3 sky(vec3 d) {
        vec3 c = mix(hazeColour(d), ZENITH + vec3(0.12, 0.13, 0.17) * FLASH, pow(clamp(d.y, 0.0, 1.0), 0.5) * 0.95);
        return c + GLOW * pow(max(dot(d, SUN), 0.0), 60.0) * 0.25 * min(DISC_SIZE, 1.0);
      }`;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(50000, 32, 24), new THREE.ShaderMaterial({
      uniforms: shared, side: THREE.BackSide, depthWrite: false, vertexShader: vertex,
      fragmentShader: `${head}
        void main() {
          vec3 d = normalize(vAt - cameraPosition), c = sky(d);
          if (STARS > 0.0 && d.y > 0.0) {
            vec3 q = d * 150.0, id = floor(q), at = fract(q) - 0.5;
            float luck = fract(sin(dot(id, vec3(12.99, 78.23, 37.72))) * 43758.5);
            c += vec3(0.85, 0.9, 1.0) * smoothstep(0.985, 1.0, luck) * smoothstep(0.32, 0.05, length(at)) * STARS * smoothstep(0.02, 0.3, d.y);
          }
          // Sun, or moon with its dark patches.
          float off = 1.0 - dot(d, SUN), size = 0.00035 * DISC_SIZE;
          if (off < size) c = mix(c, DISC * (1.0 - STARS * 0.35 * smoothstep(0.25, 0.85, texture2D(uNoise, d.xy * 5.0).r)), smoothstep(size, size * 0.75, off));
          if (d.y > 0.02) {
            vec2 p = d.xz / (d.y + 0.12);
            float n = texture2D(uNoise, p * vec2(0.11, 0.035) + uTime * 0.0004).r * 0.65 + texture2D(uNoise, p.yx * vec2(0.21, 0.4)).r * 0.35;
            c = mix(c, VEIL * (1.0 + FLASH * 0.7), smoothstep(0.75 - COVER * 0.5, 0.85, n) * COVER * smoothstep(0.02, 0.3, d.y));
          }
          gl_FragColor = vec4(inCloud(c, min(1.0, uWhite * 1.5)), 1.0);
        }`,
    }));
    this.sky.renderOrder = -10;
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(90000, 90000).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: shared, vertexShader: vertex,
      fragmentShader: `${head}
        ${CLOUD_SHADOW}
        ${LAND_LIGHT}
        uniform sampler2D uHeight;
        ${REGION}
        void main() {
          vec3 off = vAt - cameraPosition, d = normalize(off);
          float dist = length(off);
          // Four sizes of wave. The small ones calm down with distance, where they would only flicker.
          float near = 1.0 - smoothstep(400.0, 3500.0, dist);
          vec2 w = ((texture2D(uNoise, vAt.xz / 23.0 + uTime * 0.05).gb - 0.5) * 0.7 + (texture2D(uNoise, vAt.zx / 67.0 - uTime * vec2(0.031, 0.02)).gb - 0.5)) * near
            + (texture2D(uNoise, vAt.zx / 310.0 - uTime * 0.012).gb - 0.5) + (texture2D(uNoise, vAt.xz / 2300.0 + uTime * 0.002).gb - 0.5) * 0.8;
          vec3 n = normalize(vec3(w.x * 0.42, 1.0, w.y * 0.42));
          vec3 r = reflect(d, n); r.y = abs(r.y);
          vec2 at = vAt.xz / ${LAND_SPAN.toFixed(1)}, light = landLight(vAt);
          float deep = max(abs(at.x), abs(at.y)) < 0.49 ? -texture2D(uHeight, at + 0.5).r : 60.0;
          float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(-d, n), 0.0), 5.0), day = 0.35 + 0.65 * light.x;
          // You see the bottom near the shore, then turquoise, then the deep colour.
          vec3 c = SEA * mix(vec3(1.0), mix(vec3(3.4, 2.9, 2.0), vec3(1.5, 1.9, 1.7), smoothstep(0.0, 5.0, deep)), exp(-max(deep, 0.0) / 7.0)) * day;
          c = mix(c, sky(r) * mix(0.6, 1.0, light.y), min(fresnel, 0.8));
          // Surf rolls in along the beach, and a few whitecaps break further out.
          float lace = texture2D(uNoise, vAt.xz / 31.0 + uTime * 0.012).r, roll = sin(deep * 1.7 + uTime * 0.7 + lace * 5.0) * 0.5 + 0.5;
          float foam = smoothstep(3.2, 0.2, deep + lace * 1.6) * (0.35 + 0.65 * roll) + smoothstep(0.88, 1.0, lace * 0.55 + texture2D(uNoise, vAt.zx / 420.0 - uTime * 0.004).r * 0.6) * near * 0.22 * step(4.0, deep);
          c = mix(c, (HORIZON * 0.5 + GLOW * 0.45) * day, clamp(foam, 0.0, 0.85) * smoothstep(0.25, 0.6, lace + 0.2));
          // Frozen lakes: pale ice with cracks and drifted snow. Under lava country the water is dark.
          vec4 land = regionOf(vAt.xz);
          float drift = texture2D(uNoise, vAt.xz / 540.0).r, ice = smoothstep(0.4, 0.6, land.g + (drift - 0.5) * 0.3) * step(-1.0, 40.0 - deep), wet = 1.0 - ice * 0.85;
          float split = min(abs(texture2D(uNoise, vAt.zx / 260.0).g - 0.5), abs(texture2D(uNoise, vAt.xz / 610.0).b - 0.5));
          vec3 lit = (HORIZON * 0.45 + GLOW * 0.35 * light.x) * mix(0.75, 1.0, light.y);
          c = mix(c * (1.0 - land.a * 0.6), lit * mix(vec3(0.42, 0.62, 0.72), vec3(1.0), smoothstep(0.4, 0.62, drift + lace * 0.15)) * mix(0.62, 1.0, smoothstep(0.002, 0.012 + dist * 0.000004, split)), ice);
          float shine = max(dot(r, SUN), 0.0);
          c += GLOW * (pow(shine, 420.0) * 2.6 + pow(shine, 40.0) * 0.10) * min(DISC_SIZE, 1.0) * light.x * wet;
          c = mix(c, inCloud(hazeColour(d), uWhite), hazeAmount(off, cameraPosition.y, uWhite));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.group.add(this.sky, this.sea);
  }

  update(eye: THREE.Vector3): void {
    this.sky.position.copy(eye);
    this.sea.position.set(eye.x, 0, eye.z);
  }
}
