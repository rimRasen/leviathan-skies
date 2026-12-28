import * as THREE from 'three';
import { clouds, FLAT, type Cloud } from '../sim/clouds';
import type { Bank, Boss } from '../sim/boss';
import { HAZE, SUN, shared } from './atmosphere';
import { rgb, type Look } from './mood';

/** Many soft, camera-facing blobs in one draw call. Whoever fills it decides the order. */
export class Sprites {
  readonly mesh: THREE.Mesh;
  private at: THREE.InstancedBufferAttribute; // x, y, z, size
  private tint: THREE.InstancedBufferAttribute; // r, g, b, opacity
  private more: THREE.InstancedBufferAttribute; // glow (0 smoke, 1 fire), rotation
  private n = 0;

  constructor(private max: number, body: string, flat = 1, uniforms: Record<string, THREE.IUniform> = {}) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.more = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
    for (const a of [this.at, this.tint, this.more]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('at', this.at); g.setAttribute('tint', this.tint); g.setAttribute('more', this.more);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...shared, ...uniforms }, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 at, tint; attribute vec2 more;
        varying vec2 vUv; varying vec4 vTint; varying vec3 vOff, vSun; varying vec2 vMore;
        uniform vec3 uAir[14];
        void main() {
          float c = cos(more.y), s = sin(more.y);
          vUv = mat2(c, s, -s, c) * position.xy; vTint = tint; vMore = more;
          vSun = (viewMatrix * vec4(uAir[0], 0.0)).xyz; vSun.xy = mat2(c, s, -s, c) * vSun.xy; // the sun, as this blob sees it
          vec4 v = viewMatrix * vec4(at.xyz, 1.0);
          vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          vec2 p = position.xy * at.w;
          p -= up.xy * dot(p, up.xy) * (1.0 - 1.0 / ${flat.toFixed(2)}); // squash along the world's up
          v.xy += p;
          vOff = at.xyz - cameraPosition;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `uniform sampler2D uNoise${'uPuffA' in uniforms ? ', uPuffA, uPuffB' : ''}; uniform float uWhite;
        varying vec2 vUv; varying vec4 vTint; varying vec3 vOff, vSun; varying vec2 vMore;
        ${HAZE}
        void main() {
          float d = length(vUv);
          if (d > 1.0) discard;
          float n = texture2D(uNoise, vUv * 0.21 + vMore.y).r;
          vec3 c = vTint.rgb; float a;
          ${body}
          a *= vTint.a * smoothstep(1.0, 0.75, d); // no hard rim
          if (a < 0.004) discard;
          float haze = hazeAmount(vOff, cameraPosition.y, uWhite);
          c = mix(c, inCloud(hazeColour(normalize(vOff)), uWhite), haze);
          gl_FragColor = vec4(c * a, a * (1.0 - vMore.x * (1.0 - haze)));
        }`,
    }));
    this.mesh.frustumCulled = false;
  }
  clear(): void { this.n = 0; }
  add(x: number, y: number, z: number, size: number, r: number, g: number, b: number, opacity: number, glow: number, turn: number): void {
    if (this.n >= this.max) return;
    const k = this.n++ * 4, a = this.at.array, t = this.tint.array, m = this.more.array;
    a[k] = x; a[k + 1] = y; a[k + 2] = z; a[k + 3] = size;
    t[k] = r; t[k + 1] = g; t[k + 2] = b; t[k + 3] = opacity;
    m[k / 2] = glow; m[k / 2 + 1] = turn;
  }
  send(): void {
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const [a, w] of [[this.at, 4], [this.tint, 4], [this.more, 2]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * w); a.needsUpdate = true; }
  }
  get count(): number { return this.n; }
}

/** Soft round smoke with ragged edges. */
export const SMOKE_BODY = 'a = smoothstep(1.0, 0.25, d + (n - 0.5) * 0.7); c *= mix(SMOKE, vec3(1.0), vMore.x);';
/** One of four puffs modelled in Blender (art/clouds.py), each photographed with the light on every side:
 *  A holds right, left, top and opacity; B holds bottom, front, back. Mixing them by the sun's direction lights it correctly. */
const CLOUD_BODY = `
          float pickOne = floor(fract(vMore.y * 7.31) * 4.0);
          vec2 at = (clamp(vec2(vUv.x, -vUv.y) * 0.49 + 0.5, 0.0, 1.0) + vec2(mod(pickOne, 2.0), floor(pickOne / 2.0))) * 0.5;
          vec4 A = texture2D(uPuffA, at); vec3 B = texture2D(uPuffB, at).rgb;
          vec3 plus = max(vSun, 0.0), minus = max(-vSun, 0.0); plus *= plus; minus *= minus;
          float lightOn = plus.x * A.r + minus.x * A.g + plus.y * A.b + minus.y * B.r + plus.z * B.g + minus.z * B.b * 2.6; // thin edges glow when the sun is behind
          a = A.a * A.a * smoothstep(1.0, 0.45, d + (n - 0.5) * 0.35);
          c *= 0.62 + 0.62 * lightOn + FLASH * 0.6;
          if (vMore.x > 0.5) { a = pow(1.0 - d, 1.7); c = vTint.rgb; } // a light, not a puff`;
const puffs = (name: string): THREE.IUniform => { const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name}.webp`); t.flipY = false; t.anisotropy = 4; return { value: t }; };

type Group = { cloud: Cloud; bits: Bit[]; d: number };
/** A bank of a leviathan's storm: where its bits belong on the hull, and where they are now. */
interface Flock { bank: Bank; home: Bit[]; now: Bit[] }
interface Bit { x: number; y: number; z: number; size: number; high: number; nx: number; ny: number; nz: number; light: number; turn: number; d: number }
const NEAR = 7000, RANGE = 34000;

/** Draws the clouds the rules know about. Far ones use fewer, larger blobs. */
export class CloudView {
  private sprites = new Sprites(9000, CLOUD_BODY, FLAT, { uPuffA: puffs('puff-a'), uPuffB: puffs('puff-b') });
  readonly mesh = this.sprites.mesh;
  low = false;
  private list: Group[];

  constructor() {
    this.list = clouds.map((cloud) => ({ cloud, bits: this.puff(cloud), d: 0 }));
  }
  private seed = 99;
  private random = (): number => { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; };
  private puff(cloud: Cloud): Bit[] {
    const random = this.random;
    const bits: Bit[] = [];
    for (const l of cloud.lobes) for (let i = 0; i < 6; i++) {
      // The first fills the ball, the rest roughen its surface.
      const a = random() * 6.283, up = random() * 1.7 - 0.7, flat = Math.sqrt(Math.max(0, 1 - up * up)), out = i ? 0.62 : 0;
      const nx = Math.cos(a) * flat, nz = Math.sin(a) * flat, x = l.x + nx * l.r * out, y = l.y + (up * l.r * out) / FLAT, z = l.z + nz * l.r * out;
      const high = (y - cloud.y) / (cloud.r * 0.35), on = i ? 1 : 0;
      bits.push({ x, y, z, size: l.r * (i ? 0.5 + random() * 0.25 : 1.05), high, nx: nx * on, ny: up * on, nz: nz * on, light: 0, turn: random() * 6.283, d: 0 });
    }
    bits.sort((a, b) => b.size - a.size); // most important first
    return bits;
  }

  private flocks: Flock[] = [];
  /** Places the storm round its hull, as one cloud. Banks left behind stay where they were lost, each a cloud of its own. */
  private follow(boss: Boss, alpha: number): { hull: Group; loose: Group[] } {
    const here = new THREE.Vector3(boss.prev.x, boss.prev.y, boss.prev.z).lerp(new THREE.Vector3(boss.pos.x, boss.pos.y, boss.pos.z), alpha), v = new THREE.Vector3(), q = new THREE.Quaternion();
    const hull: Group = { cloud: { x: here.x, y: here.y, z: here.z, r: 1100, lobes: [] }, bits: [], d: 0 }, loose: Group[] = [];
    this.flocks = boss.banks.map((bank) => {
      const old = this.flocks.find((f) => f.bank === bank);
      if (old) return old;
      const home = this.puff({ x: 0, y: 0, z: 0, r: 700, lobes: bank.lobes });
      return { bank, home, now: home.map((b) => ({ ...b })) };
    });
    for (const { bank, home, now } of this.flocks) {
      const left = bank.loose || boss.falling, at = left ? bank.pos : here;
      q.set(bank.rot.x, bank.rot.y, bank.rot.z, bank.rot.w);
      home.forEach((h, i) => {
        const b = now[i], n = v.set(h.nx, h.ny, h.nz).applyQuaternion(q);
        b.light = THREE.MathUtils.clamp(0.52 + h.high * 0.24 + (h.nx || h.ny || h.nz ? n.x * SUN.x + n.y * SUN.y + n.z * SUN.z : 0.1) * 0.3, 0, 1);
        const p = v.set(h.x, h.y, h.z).applyQuaternion(q);
        b.x = at.x + p.x; b.y = at.y + p.y; b.z = at.z + p.z; b.size = h.size * bank.size;
      });
      if (!left) { hull.bits.push(...now); continue; }
      const mid = v.set(bank.lobes[0].x, 0, bank.lobes[0].z).applyQuaternion(q);
      loose.push({ cloud: { x: at.x + mid.x, y: at.y + mid.y, z: at.z + mid.z, r: 700, lobes: [] }, bits: [...now].sort((a, b) => b.size - a.size), d: 0 });
    }
    hull.bits.sort((a, b) => b.size - a.size);
    return { hull, loose };
  }

  private dark = [0, 0, 0]; private lit = [1, 1, 1];
  /** Call after the sun has moved. */
  relight(l: Look): void {
    this.dark = rgb(l.cloudDark); this.lit = rgb(l.cloudLit);
    for (const c of this.list) for (const b of c.bits) {
      const facing = b.nx || b.ny || b.nz ? b.nx * SUN.x + b.ny * SUN.y + b.nz * SUN.z : 0.1;
      b.light = THREE.MathUtils.clamp(0.52 + b.high * 0.24 + facing * 0.3, 0, 1);
    }
  }

  /** `glow`: how strongly a pulse shows through the storm. */
  update(eye: THREE.Vector3, looking: THREE.Vector3, boss: Boss | null = null, alpha = 1, glow = 0): void {
    const s = this.sprites;
    s.clear();
    if (!boss?.banks.length) this.flocks = [];
    const storm = boss?.banks.length ? this.follow(boss, alpha) : null;
    const seen = (storm ? [...this.list, storm.hull, ...storm.loose] : this.list).filter((c) => {
      const x = c.cloud.x - eye.x, y = c.cloud.y - eye.y, z = c.cloud.z - eye.z;
      c.d = Math.hypot(x, y, z);
      return c.d < RANGE && x * looking.x + y * looking.y + z * looking.z > c.d * 0.3 - c.cloud.r * 1.5;
    }).sort((a, b) => b.d - a.d);
    for (const group of seen) {
      const { cloud, bits, d } = group, own = group === storm?.hull ? glow : 0, away = THREE.MathUtils.smoothstep(d, 500, 2800); // close up the light is softer, so the hull stands out in it
      const share = THREE.MathUtils.clamp(1.15 - (d - cloud.r) / NEAR, this.low ? 0.17 : 0.3, this.low ? 0.6 : 1), n = Math.ceil(bits.length * share);
      const use = bits.slice(0, n);
      if (d < NEAR) { for (const b of use) b.d = (b.x - eye.x) ** 2 + (b.y - eye.y) ** 2 + (b.z - eye.z) ** 2; use.sort((a, b) => b.d - a.d); }
      const far = 1 - THREE.MathUtils.smoothstep(d, RANGE * 0.7, RANGE), grow = 1 + (1 - share) * 0.18;
      for (const b of use) {
        // Fade what is about to pass through the camera; the haze inside a cloud takes over.
        const close = d < NEAR ? THREE.MathUtils.smoothstep(Math.sqrt(b.d), b.size * 0.25, b.size * 1.1) : 1;
        const l = b.light, k = 1 - l, D = this.dark, L = this.lit;
        // The pulse lights the storm from inside and thins it, most near the hull.
        const lamp = own && Math.max(0, own * (0.3 + 0.7 * away) * (1 - Math.hypot(b.x - cloud.x, (b.y - cloud.y) * 2, b.z - cloud.z) / 1000));
        s.add(b.x, b.y, b.z, b.size * grow, D[0] * k + L[0] * l + lamp * 0.3, D[1] * k + L[1] * l + lamp * 1.3, D[2] * k + L[2] * l + lamp * 1.6, (0.8 - (0.62 - 0.27 * away) * own) * far * close, 0, b.turn);
      }
      // The light itself, shining through everything in front of it.
      if (own) for (const [size, bright] of [[1300, 0.5], [500, 0.7]] as const) s.add(cloud.x, cloud.y + 60, cloud.z, size, 0.25, 0.8, 1, bright * own * (0.07 + 0.93 * away), 1, size);
    }
    s.send();
  }
  get count(): number { return this.sprites.count; }
}
