import * as THREE from 'three';
import type { Kind } from '../data/tuning';
import type { JetState } from '../sim/flight';
import { smoothstep } from '../sim/math';
import { groundAt } from '../sim/world';
import { part, partNames } from './models';

// The models come from Blender (art/jets.py). The numbers here say where flames, trails and shadows go.

const TRAIL = 90;

/** What sets one type of jet apart. Wings are half outlines of [x, z] corners, front root first. */
interface Design {
  wing: number[][]; tail: number[][] | null; canard?: number[][];
  engines: number[]; // how far each is from the middle
  engineSize: number;
  fins: number[]; finLean: number; finHeight: number;
  length: number; width: number; // of the body
  stores: number[]; // missiles under each wing, metres out
}
const TWIN: Design = {
  wing: [[0.9, -3.6], [1.7, -1.9], [5.9, 2.9], [5.9, 4.1], [1.5, 4.9]], tail: [[1.4, 5], [3.7, 7], [3.7, 7.9], [1.5, 7.6]],
  engines: [-1.15, 1.15], engineSize: 1, fins: [-1.5, 1.5], finLean: 0.38, finHeight: 2.5, length: 1, width: 1, stores: [3, 4.4],
};
const BOLT: Design = { wing: [[0.9, 0.2], [4.2, 4.8], [4.2, 5.8], [1.1, 5.4]], tail: [[1.3, 6.4], [3.1, 8.4], [3.1, 9.2], [1.3, 8.8]], engines: [-0.95, 0.95], engineSize: 1.1, fins: [-1.3, 1.3], finLean: 0.12, finHeight: 2.3, length: 1.35, width: 0.85, stores: [2.6] };
export type Model = Kind | 'kestrel' | 'swift' | 'hammer';
const DESIGNS: Record<Model, Design> = {
  kestrel: TWIN,
  // Slim, one big engine, swept wing blending into small canards.
  swift: { wing: [[0.8, -4.6], [2, -1.6], [5.2, 3], [5.2, 4], [2.6, 3.6], [1, 5.2]], tail: null, canard: [[0.7, -5.6], [2.3, -4.4], [2.3, -3.8], [0.8, -4.1]], engines: [0], engineSize: 1.25, fins: [-1, 1], finLean: 0.6, finHeight: 2.3, length: 0.92, width: 0.85, stores: [2.6, 3.8] },
  // Broad and blunt, long straight wings loaded with stores, upright twin fins.
  hammer: { wing: [[1, -2.4], [7.6, -0.4], [7.6, 1.7], [1.2, 2.6]], tail: [[1, 5.4], [4, 6], [4, 7.4], [1, 7.6]], engines: [-1.6, 1.6], engineSize: 1.15, fins: [-3, 3], finLean: 0, finHeight: 2.4, length: 0.9, width: 1.25, stores: [2.9, 4.2, 5.5] },
  wingman: TWIN,
  // Trainee: short, one engine, straight stubby wings.
  kite: { wing: [[0.7, -1.8], [4.6, 0.2], [4.6, 1.9], [0.8, 2.3]], tail: [[0.6, 4.6], [2.3, 5.6], [2.3, 6.5], [0.6, 6.6]], engines: [0], engineSize: 1.05, fins: [0], finLean: 0, finHeight: 2.4, length: 0.8, width: 0.95, stores: [3.2] },
  // Dogfighter: canards in front, triangular wing, one tall fin.
  jackal: { wing: [[1, -2.2], [5.7, 4.3], [5.7, 5.2], [1.2, 5.6]], tail: null, canard: [[0.7, -5.2], [2.7, -3.6], [2.7, -2.9], [0.8, -3.3]], engines: [-0.75, 0.75], engineSize: 0.85, fins: [0], finLean: 0, finHeight: 3.1, length: 0.95, width: 0.95, stores: [2.8, 4.2] },
  // Interceptor: long needle with small swept wings.
  bolt: BOLT,
  courier: BOLT,
  // Ace: wings swept forward, canards, wide-set fins.
  ace: { wing: [[1.1, 0.6], [6.6, -2.6], [6.8, -1.2], [3, 4], [1.4, 4.8]], tail: [[1.5, 5.2], [3.6, 7.6], [3.4, 8.4], [1.5, 7.8]], canard: [[0.8, -5], [3, -3.7], [3, -2.9], [0.9, -3]], engines: [-1.3, 1.3], engineSize: 1.05, fins: [-1.9, 1.9], finLean: 0.55, finHeight: 2.7, length: 1.05, width: 1.1, stores: [2.8, 4.2] },
  // Sniper: broad triangular wing, twin leaning fins, long nose.
  lancer: { wing: [[0.9, -4.8], [6.2, 4], [6.2, 5], [1.3, 5.8]], tail: null, engines: [-0.8, 0.8], engineSize: 0.95, fins: [-3.4, 3.4], finLean: 0.25, finHeight: 2.2, length: 1.2, width: 0.95, stores: [2.4] },
  // Cruise missile.
  dart: { wing: [[0.3, -0.9], [3.1, 0.3], [3.1, 1], [0.3, 0.4]], tail: null, engines: [0], engineSize: 0.62, fins: [0], finLean: 0, finHeight: 1, length: 0.62, width: 0.5, stores: [] },
  // Bomber: long straight wings with four engines under them. Drawn at more than twice the size.
  ox: { wing: [[0.9, -2.6], [8.5, 1.4], [8.5, 2.5], [1, 1.2]], tail: [[0.5, 6], [3.2, 7.4], [3.2, 8.2], [0.5, 7.8]], engines: [-5, -2.7, 2.7, 5], engineSize: 0.62, fins: [0], finLean: 0, finHeight: 3, length: 1.05, width: 1.15, stores: [] },
};

/** Afterburner: hot and pale at the nozzle, fading to orange, with the bright knots real ones show. */
const FLAME = new THREE.CylinderGeometry(0.25, 0.8, 1, 18, 12, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
const flameMaterial = (): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  uniforms: { time: { value: 0 }, power: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: 'varying float along; varying float facing; void main() { along = position.z; vec4 v = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * vec3(normal.xy, 0.0)); facing = abs(dot(n, normalize(v.xyz))); gl_Position = projectionMatrix * v; }',
  fragmentShader: `varying float along; varying float facing; uniform float time, power; void main() {
    float knots = pow(0.5 + 0.5 * cos(along * 34.0 - 0.6), 4.0) * smoothstep(0.75, 0.1, along);
    float a = pow(1.0 - along, 1.5) * (0.35 + 0.65 * facing) + knots * 0.55 * facing;
    vec3 c = mix(vec3(1.0, 0.80, 0.62), vec3(1.0, 0.34, 0.08), smoothstep(0.0, 0.55, along)) + vec3(0.25, 0.3, 0.6) * knots;
    gl_FragColor = vec4(c * a * power * (0.92 + 0.08 * sin(time * 70.0 + along * 20.0)), 1.0);
  }`,
});

export class JetView {
  readonly group = new THREE.Group();
  readonly extras = new THREE.Group(); // shadow and trails, in world space
  private flames: THREE.Mesh[] = [];
  private heats: THREE.Mesh[] = [];
  private shadow: THREE.Mesh;
  private trails: { line: THREE.Line; data: Float32Array; alpha: Float32Array }[] = [];

  private tip: THREE.Vector3;
  private canopy: THREE.Material | null = null;
  /** Where the pilot's eyes are. */
  readonly eye = new THREE.Vector3(0, 1, -5);
  /** Seen from its own cockpit, the dark canopy would be in the way. */
  set seenFromInside(on: boolean) { if (this.canopy) this.canopy.visible = !on; }
  private moving: { node: THREE.Object3D; pitch: number; roll: number }[] = [];
  private last = new THREE.Quaternion(); private lastTime = 0; private pitch = 0; private roll = 0;

  constructor(colour = 0x9aa1a8, kind: Model = 'kestrel', shaded = false) {
    const d = DESIGNS[kind], bomber = kind === 'ox', file = `jet-${kind === 'wingman' ? 'kestrel' : kind === 'courier' ? 'bolt' : kind}`, L = d.length;
    const edge = Math.max(...d.wing.map(([x]) => x)), tipZ = Math.max(...d.wing.filter(([x]) => x > edge - 0.3).map(([, z]) => z));
    this.tip = new THREE.Vector3(edge, 0.05, tipZ - 0.4);
    const own = new Map<THREE.Material, THREE.Material>();
    for (const name of partNames(file)) {
      const node = part(file, name, own);
      this.group.add(node);
      const right = name.endsWith('R') ? 1 : -1;
      if (/^(tail|canard|aileron)/.test(name)) this.moving.push({ node, pitch: name.startsWith('tail') ? -1 : name.startsWith('canard') ? 1 : -0.3, roll: name.startsWith('canard') ? 0 : right * -1 });
      if (shaded) node.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    }
    for (const m of own.values()) {
      const s = m as THREE.MeshStandardMaterial;
      if (m.name === 'skin') s.color.set(colour).multiplyScalar(1.25);
      if (m.name === 'glass') this.canopy = m;
      if (m.name === 'glass') { s.color.set(0x0b1218); s.envMapIntensity = 1.6; }
    }
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.material !== this.canopy) return;
      mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox!;
      this.eye.set(0, b.max.y - 0.16, b.min.z + (b.max.z - b.min.z) * 0.45);
    });
    for (const x of d.engines) {
      const k = d.engineSize * 0.57, y = bomber ? -0.5 : -0.07, end = bomber ? 2.3 : 6.75 + (L - 1) * 7;
      const heat = new THREE.Mesh(new THREE.CircleGeometry(k * 0.8, 18), new THREE.MeshBasicMaterial({ color: 0x5a1c08, fog: false }));
      heat.position.set(x, y, end - 0.25);
      const flame = new THREE.Mesh(FLAME, flameMaterial());
      flame.position.set(x, y, end + 0.1); flame.scale.set(k, k, 1);
      this.group.add(heat, flame);
      this.flames.push(flame); this.heats.push(heat);
    }
    for (let side = 0; side < 2; side++) {
      const data = new Float32Array(TRAIL * 3), alpha = new Float32Array(TRAIL * 4);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(data, 3));
      g.setAttribute('color', new THREE.BufferAttribute(alpha, 4));
      const line = new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
      line.frustumCulled = false;
      this.extras.add(line);
      this.trails.push({ line, data, alpha });
    }

    const half = [[0, -9 * L], [1, -3.5 * L], ...d.wing.slice(1), ...(d.tail ?? [[1, 7 * L]]).slice(1), [0, 7.8 * L]];
    const outline = new THREE.Shape([...half, ...half.slice(1, -1).reverse().map(([x, z]) => [-x, z])].map(([x, z]) => new THREE.Vector2(x, -z)));
    this.shadow = new THREE.Mesh(new THREE.ShapeGeometry(outline).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x0b1410, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.extras.add(this.shadow);
  }

  /** Engines off, for the hangar. */
  idle(): void { for (const f of this.flames) f.visible = false; }
  dispose(): void {
    for (const root of [this.group, this.extras]) root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (this.extras === root) m.geometry?.dispose(); // model shapes are shared
      (m.material as THREE.Material | undefined)?.dispose();
    });
  }

  update(jet: JetState, time: number, sun: THREE.Vector3): void {
    const burn = Math.max(0, jet.throttle - 0.5) * 2;
    this.flames.forEach((f, i) => {
      f.visible = burn > 0.05;
      f.scale.z = (1.2 + burn * 7) * (1 + 0.06 * Math.sin(time * 90 + i * 2));
      const u = (f.material as THREE.ShaderMaterial).uniforms;
      u.time.value = time; u.power.value = 0.35 + burn * 0.65;
      (this.heats[i].material as THREE.MeshBasicMaterial).color.setRGB(0.12 + jet.throttle * 0.5 + burn, 0.03 + jet.throttle * 0.13 + burn * 0.5, 0.02 + burn * 0.22);
    });
    // Tail, canards and ailerons answer to how the jet is really turning.
    const dt = time - this.lastTime;
    if (dt > 0) {
      const turn = this.last.invert().multiply(this.group.quaternion), k = (2 * Math.sign(turn.w || 1)) / dt, ease = Math.min(1, dt * 9);
      if (dt < 0.2) { this.pitch += (THREE.MathUtils.clamp(turn.x * k * 0.45, -0.4, 0.4) - this.pitch) * ease; this.roll += (THREE.MathUtils.clamp(-turn.z * k * 0.16, -0.35, 0.35) - this.roll) * ease; }
      this.last.copy(this.group.quaternion); this.lastTime = time;
      for (const m of this.moving) m.node.rotation.x = m.pitch * this.pitch + m.roll * this.roll;
    } else if (dt < 0) this.lastTime = time;
    this.drawShadow(sun);
  }

  /** A dark outline on the ground under the jet: the best height cue when flying low. */
  private drawShadow(sun: THREE.Vector3): void {
    const p = this.group.position, s = this.shadow;
    let g = groundAt(p.x, p.z);
    const x = p.x - (sun.x / Math.max(sun.y, 0.35)) * (p.y - g), z = p.z - (sun.z / Math.max(sun.y, 0.35)) * (p.y - g);
    g = groundAt(x, z);
    const height = p.y - g, e = 8;
    s.visible = height < 500 && height > 0;
    if (!s.visible) return;
    const normal = new THREE.Vector3(groundAt(x - e, z) - groundAt(x + e, z), 2 * e, groundAt(x, z - e) - groundAt(x, z + e)).normalize();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.group.quaternion);
    forward.addScaledVector(normal, -forward.dot(normal)).normalize();
    const right = new THREE.Vector3().crossVectors(forward, normal);
    s.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, normal, forward.negate()));
    s.position.set(x, g, z).addScaledVector(normal, 0.6);
    (s.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - height / 500);
  }

  /** Wingtip vapour, stronger the harder the turn. Call once per rendered frame. */
  updateTrails(gLoad: number, reset: boolean): void {
    const strength = smoothstep(5, 11, gLoad) * 0.75;
    this.trails.forEach(({ line, data, alpha }, i) => {
      const tip = new THREE.Vector3((i ? 1 : -1) * this.tip.x, this.tip.y, this.tip.z).applyMatrix4(this.group.matrixWorld);
      if (reset) for (let k = 0; k < TRAIL; k++) tip.toArray(data, k * 3);
      data.copyWithin(3, 0, (TRAIL - 1) * 3);
      alpha.copyWithin(4, 0, (TRAIL - 1) * 4);
      tip.toArray(data, 0);
      alpha.set([1, 1, 1, reset ? 0 : strength], 0);
      for (let k = 1; k < TRAIL; k++) alpha[k * 4 + 3] *= 0.965;
      line.geometry.getAttribute('position').needsUpdate = true;
      line.geometry.getAttribute('color').needsUpdate = true;
    });
  }
}

/** Thin streaks of air rushing past, visible only at speed. */
export class Streaks {
  readonly lines: THREE.LineSegments;
  private seeds: Float32Array;
  private data: Float32Array;
  constructor(private count = 160, private box = 160) {
    this.seeds = Float32Array.from({ length: count * 3 }, () => Math.random() * box);
    this.data = new Float32Array(count * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.data, 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false }));
    this.lines.frustumCulled = false;
  }
  update(eye: THREE.Vector3, velocity: THREE.Vector3, amount: number): void {
    const speed = velocity.length(), b = this.box;
    const strength = smoothstep(180, 520, speed) * amount;
    this.lines.visible = strength > 0.01;
    if (!this.lines.visible) return;
    (this.lines.material as THREE.LineBasicMaterial).opacity = Math.min(1, strength * 0.4);
    const stretch = 0.018, wrap = (v: number): number => (((v % b) + b) % b) - b / 2;
    // Positions are relative to the eye so they stay exact far from the map centre.
    this.lines.position.copy(eye);
    for (let i = 0; i < this.count; i++) {
      const x = wrap(this.seeds[i * 3] - eye.x), y = wrap(this.seeds[i * 3 + 1] - eye.y), z = wrap(this.seeds[i * 3 + 2] - eye.z);
      this.data.set([x, y, z, x - velocity.x * stretch, y - velocity.y * stretch, z - velocity.z * stretch], i * 6);
    }
    this.lines.geometry.getAttribute('position').needsUpdate = true;
  }
}
