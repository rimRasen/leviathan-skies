import * as THREE from 'three';
import type { Sky } from '../data/missions';
import { terrainHeight } from '../sim/terrain';
import { SUN, air } from './atmosphere';

/** How one time of day looks. Hex colours marked "screen" are final colours, drawn exactly as written. */
export interface Look {
  /** Where the light comes from, in degrees: 0 is ahead at take-off (north), 90 is right. */
  from: number; height: number;
  light: number; power: number; // sunlight or moonlight on solid things
  skyLight: number; groundLight: number; fill: number; // soft light from all round, so nothing goes black
  reflect: number;
  // Screen colours
  horizon: number; zenith: number; glow: number; disc: number; veil: number; sea: number; smoke: number; inside: number;
  cloudDark: number; cloudLit: number;
  /** Haze thickness (1 = the clear day), and how far (low = wide) and strongly it glows round the sun. */
  thick: number; spread: number; strength: number;
  cover: number; // high thin cloud, 0-1
  stars: number; towns: number; // lights in the sky and in the villages
  shadows: number; // cloud shadows on the ground
  size: number; // of the sun or moon, 1 = normal; 0 = hidden
  rain: boolean;
}

export const looks: Record<Sky, Look> = {
  noon: {
    from: 205, height: 31, light: 0xfff0d6, power: 3.5, skyLight: 0xcfe4ff, groundLight: 0x6b6a55, fill: 1.25, reflect: 0.75,
    horizon: 0xc3d4df, zenith: 0x295ca3, glow: 0xffedcc, disc: 0xfffced, veil: 0xf7faff, sea: 0x12455c, smoke: 0xffffff, inside: 0xdbe3eb,
    cloudDark: 0x94a6bf, cloudLit: 0xfffaf5, thick: 1, spread: 5, strength: 0.6, cover: 0.5, stars: 0, towns: 0, shadows: 1, size: 1, rain: false,
  },
  dawn: {
    from: 52, height: 13, light: 0xffc896, power: 3.9, skyLight: 0xb9cdf0, groundLight: 0x6a6462, fill: 1.35, reflect: 0.7,
    horizon: 0xd9c3c4, zenith: 0x4a78b4, glow: 0xffd9a0, disc: 0xfff6dc, veil: 0xffdccb, sea: 0x24485e, smoke: 0xf6e4dc, inside: 0xe3d5d6,
    cloudDark: 0x8d92b4, cloudLit: 0xffe6cf, thick: 1.35, spread: 3, strength: 0.8, cover: 0.65, stars: 0, towns: 0.35, shadows: 0.7, size: 1.4, rain: false,
  },
  storm: {
    from: 200, height: 55, light: 0xb4c6d8, power: 1.1, skyLight: 0x9fb4ca, groundLight: 0x485052, fill: 1.35, reflect: 0.45,
    horizon: 0x7d8a93, zenith: 0x39444f, glow: 0x8a969e, disc: 0x8a969e, veil: 0x78848d, sea: 0x1c3038, smoke: 0xa3adb5, inside: 0x6a747c,
    cloudDark: 0x363e47, cloudLit: 0x78838c, thick: 2.1, spread: 4, strength: 0.3, cover: 0.95, stars: 0, towns: 0.5, shadows: 0.25, size: 0, rain: true,
  },
  sunset: {
    from: 118, height: 9, light: 0xff9a55, power: 4.2, skyLight: 0xa8a8dc, groundLight: 0x6a5548, fill: 1.3, reflect: 0.7,
    horizon: 0xd99a80, zenith: 0x3c4a86, glow: 0xffb45e, disc: 0xffefc0, veil: 0xff9f7a, sea: 0x2a3658, smoke: 0xf2cdb8, inside: 0xcf9f90,
    cloudDark: 0x6a5f8a, cloudLit: 0xffbd8c, thick: 1.2, spread: 2.2, strength: 0.9, cover: 0.8, stars: 0.15, towns: 0.6, shadows: 0.6, size: 2.2, rain: false,
  },
  night: {
    from: 216, height: 24, light: 0xa9c4ff, power: 1.7, skyLight: 0x6f8fd0, groundLight: 0x36405a, fill: 1.6, reflect: 0.4,
    horizon: 0x35486a, zenith: 0x080f24, glow: 0x7f98c4, disc: 0xf3f5ff, veil: 0x4a5c84, sea: 0x0a1830, smoke: 0x7c8aa8, inside: 0x36445f,
    cloudDark: 0x222e4a, cloudLit: 0x8398c4, thick: 0.9, spread: 9, strength: 0.55, cover: 0.3, stars: 1, towns: 1, shadows: 0.6, size: 2.6, rain: false,
  },
};
export const skyNames: Record<Sky, string> = { noon: 'Midday, fair', dawn: 'Dawn, light haze', storm: 'Thunderstorm, heavy rain', sunset: 'Sunset', night: 'Night, bright moon' };

/** Screen colour as three numbers from 0 to 1. */
export const rgb = (hex: number): [number, number, number] => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

/** Hands a look to every shader. The slots are named in atmosphere.ts. */
export function setAir(l: Look): void {
  const a = (l.from * Math.PI) / 180, h = (l.height * Math.PI) / 180;
  SUN.set(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h));
  [SUN.toArray(), rgb(l.horizon), rgb(l.zenith), rgb(l.glow), [l.thick, l.spread, l.strength], rgb(l.inside), rgb(l.disc),
    [l.cover, l.stars, 0], rgb(l.sea), rgb(l.smoke), rgb(l.veil), [l.shadows, l.size * l.size, l.towns]].forEach((v, i) => air.set(v, i * 3));
}

/** Rain round the camera, and lightning far off. */
export class Storm {
  readonly group = new THREE.Group();
  private rain: THREE.LineSegments;
  private bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xe6ecff, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  private wait = 4; private age = 9;
  /** The bolt still shows, but doesn't light up the scene. */
  calm = false;
  on = false;
  /** 0-1: how brightly lightning lights everything right now. */
  flash = 0;

  constructor(drops = 2600, private box = 70) {
    const seed = new Float32Array(drops * 6), end = new Float32Array(drops * 2);
    for (let i = 0; i < drops; i++) { const s = [Math.random(), Math.random(), Math.random()]; seed.set([...s, ...s], i * 6); end[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(seed, 3)); g.setAttribute('end', new THREE.BufferAttribute(end, 1));
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      uniforms: { uAt: { value: new THREE.Vector3() }, uTail: { value: new THREE.Vector3() }, uFade: { value: 1 } }, transparent: true, depthWrite: false,
      vertexShader: `attribute float end; uniform vec3 uAt, uTail; varying float a;
        void main() {
          vec3 p = mod(position * ${box.toFixed(1)} - uAt, ${box.toFixed(1)}) - ${(box / 2).toFixed(1)};
          a = (1.0 - end * 0.9) * smoothstep(${(box / 2).toFixed(1)}, ${(box / 5).toFixed(1)}, length(p));
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + p - uTail * end, 1.0);
        }`,
      fragmentShader: 'varying float a; uniform float uFade; void main() { gl_FragColor = vec4(0.80, 0.86, 0.92, a * uFade); }',
    }));
    this.rain.frustumCulled = this.bolt.frustumCulled = false;
    this.rain.renderOrder = 5;
    this.group.add(this.rain, this.bolt);
  }

  /** `strike` hears how far away each bolt is, and which side it is on (-1 to 1). */
  update(eye: THREE.Vector3, looking: THREE.Vector3, velocity: THREE.Vector3, time: number, dt: number, low: boolean, strike: (distance: number, side: number) => void): void {
    this.group.visible = this.on;
    if (!this.on) { this.flash = air[23] = 0; return; }
    const u = (this.rain.material as THREE.ShaderMaterial).uniforms, b = this.box, fall = { x: 5, y: -16, z: 3 };
    // Only the remainder matters, and small numbers stay exact on the graphics card.
    u.uAt.value.set((eye.x - fall.x * time) % b, (eye.y - fall.y * time) % b, (eye.z - fall.z * time) % b);
    u.uTail.value.set(fall.x - velocity.x, fall.y - velocity.y, fall.z - velocity.z).multiplyScalar(0.014);
    u.uFade.value = 0.42 * (1 - THREE.MathUtils.smoothstep(eye.y, 2200, 3200)); // dry above the clouds
    this.rain.geometry.setDrawRange(0, low ? 2400 : Infinity);

    this.age += dt;
    if ((this.wait -= dt) <= 0) {
      this.wait = 5 + Math.random() * 10; this.age = 0;
      const turn = Math.atan2(looking.x, -looking.z) + (Math.random() - 0.5) * 1.6, far = 3500 + Math.random() * 5500;
      this.shape(eye.x + Math.sin(turn) * far, eye.z - Math.cos(turn) * far, turn);
      strike(far, Math.sin(turn - Math.atan2(looking.x, -looking.z)));
    }
    // One bright moment that fades. Never a strobe: at most one every five seconds.
    const lit = Math.exp(-this.age * 5.5);
    (this.bolt.material as THREE.MeshBasicMaterial).opacity = Math.min(1, lit * 1.6);
    this.bolt.visible = lit > 0.02;
    this.flash = this.calm ? 0 : lit;
    air[23] = this.flash;
  }

  private shape(x: number, z: number, turn: number): void {
    const points: number[] = [], rx = Math.cos(turn), rz = Math.sin(turn), ground = terrainHeight(x, z);
    const branch = (side: number, y: number, lean: number, width: number, depth: number): void => {
      while (y > ground - 20 && width > 1.5) {
        const y2 = y - 60 - Math.random() * 90, side2 = side + (Math.random() - 0.5) * 130 + lean, w2 = depth ? width * 0.8 : width * 0.985;
        const at = (s: number, h: number): [number, number, number] => [x + rx * s, h, z + rz * s];
        points.push(...at(side - width, y), ...at(side + width, y), ...at(side2 + w2, y2), ...at(side - width, y), ...at(side2 + w2, y2), ...at(side2 - w2, y2));
        if (depth < 2 && Math.random() < 0.22) branch(side2, y2, (Math.random() < 0.5 ? -1 : 1) * (50 + Math.random() * 60), w2 * 0.55, depth + 1);
        side = side2; y = y2; width = w2;
      }
    };
    branch(0, 2300, (Math.random() - 0.5) * 30, 9, 0);
    this.bolt.geometry.dispose();
    this.bolt.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  }
}
