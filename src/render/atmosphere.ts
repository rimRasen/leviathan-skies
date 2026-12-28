import * as THREE from 'three';
import { regionAt } from '../sim/regions';
import { clouds } from '../sim/clouds';

// Haze, light and noise shared by everything that is drawn. Import this before creating any material.

/** Towards the sun or moon. Changes with the mission; keep the object, don't copy it. */
export const SUN = new THREE.Vector3(-0.35, 0.5, 0.75).normalize();
/** Everything about the current sky, fourteen groups of three numbers, filled by mood.ts (the last two, a leviathan's place, by boss.ts) and read by every shader.
 *  A plain number array on purpose: Three.js copies colours and vectors per material, but shares this. */
export const air = new Float32Array(42);
const uAir = { value: air };
/** Half the width of the cloud shadow picture, in metres. */
const SHADOW_HALF = 38000;

const f = (n: number): string => n.toFixed(5);
/** Colours here are final screen colours, because Three.js mixes fog in after tone mapping. */
export const HAZE = /* glsl */ `
  uniform vec3 uAir[14];
  #define SUN uAir[0]
  #define HORIZON uAir[1]
  #define ZENITH uAir[2]
  #define GLOW uAir[3]
  #define THICK uAir[4].x
  #define INSIDE uAir[5]
  #define DISC uAir[6]
  #define COVER uAir[7].x
  #define STARS uAir[7].y
  #define FLASH uAir[7].z
  #define SEA uAir[8]
  #define SMOKE uAir[9]
  #define VEIL uAir[10]
  #define SHADOWS uAir[11].x
  #define DISC_SIZE uAir[11].y
  #define TOWNS uAir[11].z
  #define HULL_AT uAir[12]
  #define HULL_WAY uAir[13].xy
  #define HULL_SHADE uAir[13].z
  vec3 hazeColour(vec3 dir) {
    float s = max(dot(dir, SUN), 0.0);
    return mix(HORIZON, GLOW, pow(s, uAir[4].y) * uAir[4].z) + vec3(0.20, 0.22, 0.27) * FLASH;
  }
  // Thick near sea level, thin up high. 'white': how deep inside a cloud the camera is.
  float hazeAmount(vec3 off, float camY, float white) {
    float len = length(off), k = off.y / 1700.0;
    float slope = abs(k) < 0.001 ? 1.0 : (1.0 - exp(-k)) / k;
    float depth = len * THICK * (exp(-max(camY, 0.0) / 1700.0) * clamp(slope, 0.0, 60.0) / 17000.0 + 1.0 / 60000.0 + white / 90.0);
    return max(1.0 - exp(-depth), smoothstep(27000.0, 38000.0, len));
  }
  vec3 inCloud(vec3 colour, float white) { return mix(colour, INSIDE, white); }
`;

// Every built-in material with fog uses this instead. scene.fog.near carries 'white'.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n  varying vec3 vFogOff;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n  vFogOff = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n  uniform vec3 fogColor; uniform float fogNear; varying vec3 vFogOff;\n${HAZE}\n#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, inCloud(hazeColour(normalize(vFogOff)), fogNear), hazeAmount(vFogOff, cameraPosition.y, fogNear));
#endif`;

for (const l of Object.values(THREE.ShaderLib)) if (l.uniforms.fogColor) l.uniforms.uAir = uAir;

/** Repeating noise. Red: value. Green and blue: its slope, for bumps. */
function makeNoise(size = 256): THREE.DataTexture {
  const v = new Float32Array(size * size);
  let seed = 7, amount = 1, total = 0;
  const random = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let cells = 8; cells <= 128; cells *= 2) {
    const g = Float32Array.from({ length: cells * cells }, random), s = cells / size;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const x = i * s, y = j * s, a = Math.floor(x), b = Math.floor(y), u = x - a, w = y - b, U = u * u * (3 - 2 * u), W = w * w * (3 - 2 * w);
      const at = (p: number, q: number): number => g[(q % cells) * cells + (p % cells)];
      v[j * size + i] += amount * ((at(a, b) * (1 - U) + at(a + 1, b) * U) * (1 - W) + (at(a, b + 1) * (1 - U) + at(a + 1, b + 1) * U) * W);
    }
    total += amount; amount *= 0.55;
  }
  const out = new Uint8Array(size * size * 4), at = (i: number, j: number): number => v[((j + size) % size) * size + ((i + size) % size)] / total;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const k = (j * size + i) * 4, c = (n: number): number => Math.max(0, Math.min(255, n * 255));
    out[k] = c((at(i, j) - 0.5) * 1.9 + 0.5);
    out[k + 1] = c(0.5 + (at(i + 1, j) - at(i - 1, j)) * 3);
    out[k + 2] = c(0.5 + (at(i, j + 1) - at(i, j - 1)) * 3);
    out[k + 3] = 255;
  }
  const t = new THREE.DataTexture(out, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Where clouds darken the ground, seen from above. */
function makeShadows(size = 1024): THREE.DataTexture {
  const out = new Uint8Array(size * size), scale = size / (SHADOW_HALF * 2);
  for (const c of clouds) for (const l of c.lobes) {
    const x = (l.x + SHADOW_HALF) * scale, z = (l.z + SHADOW_HALF) * scale, r = l.r * scale * 1.05;
    for (let j = Math.max(0, Math.floor(z - r)); j <= Math.min(size - 1, z + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(size - 1, x + r); i++) {
      const d = Math.hypot(i - x, j - z) / r;
      if (d < 1) out[j * size + i] = Math.max(out[j * size + i], 255 * Math.min(1, (1 - d) * 2));
    }
  }
  const t = new THREE.DataTexture(out, size, size, THREE.RedFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Shared by every custom shader, updated once per frame. */
/** Which region is where, for the graphics card: autumn, snow, desert, ash. */
const REGION_HALF = 41000;
function regionPicture(): THREE.DataTexture {
  const n = 256, d = new Uint8Array(n * n * 4), r = [0, 0, 0, 0];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { regionAt(((i + 0.5) / n * 2 - 1) * REGION_HALF, ((j + 0.5) / n * 2 - 1) * REGION_HALF, r); for (let k = 0; k < 4; k++) d[(j * n + i) * 4 + k] = Math.round(r[k] * 255); }
  const t = new THREE.DataTexture(d, n, n); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
export const REGION = /* glsl */ `
  uniform sampler2D uRegion;
  vec4 regionOf(vec2 p) { return texture2D(uRegion, p / ${(REGION_HALF * 2).toFixed(1)} + 0.5); }`;
export const shared = { uNoise: { value: makeNoise() }, uShadow: { value: makeShadows() }, uTime: { value: 0 }, uWhite: { value: 0 }, uAir,
  /** Set by LandMap: sunlight and open sky per place, and the land's height. */
  uLand: { value: null as THREE.Texture | null }, uHeight: { value: null as THREE.Texture | null },
  uRegion: { value: regionPicture() } };

/** Needs HAZE before it. */
export const CLOUD_SHADOW = /* glsl */ `
  uniform sampler2D uShadow;
  // The shadow of a leviathan 1,100 m long with wings 840 m across. A low sun would throw it too far off to be noticed, so it falls more steeply than the light does.
  float hullShadow(vec3 w) {
    if (HULL_SHADE < 0.01 || w.y > HULL_AT.y) return 0.0;
    bool low = HULL_SHADE > 1.5; // PLOUGH, 560 x 860 m: so near the ground that its shadow lies right under it
    float high = low ? 2.5 : max(SUN.y, 0.5), t = (HULL_AT.y - w.y) / high;
    vec2 p = w.xz + SUN.xz * t - HULL_AT.xz;
    if (dot(p, p) > 1.7e6) return 0.0;
    vec2 q = abs(vec2(dot(p, vec2(HULL_WAY.y, HULL_WAY.x)), dot(p, vec2(-HULL_WAY.x, HULL_WAY.y))));
    vec2 tall = min(abs(vec2(dot(SUN.xz, vec2(HULL_WAY.y, HULL_WAY.x)), dot(SUN.xz, vec2(-HULL_WAY.x, HULL_WAY.y)))) * 30.0 / high, vec2(300.0));
    if (low) tall = vec2(0.0);
    vec2 a = q - (low ? vec2(275.0, 425.0) : vec2(130.0, 550.0)) - tall, b = q - (low ? vec2(0.0) : vec2(420.0, 100.0));
    float soft = 10.0 + t * 0.008, near = min(length(max(a, 0.0)) + min(max(a.x, a.y), 0.0), length(max(b, 0.0)) + min(max(b.x, b.y), 0.0));
    return (1.0 - smoothstep(-soft, soft, near)) * min(HULL_SHADE, 1.0) * (low ? 1.3 : 1.0);
  }
  float cloudShadow(vec3 w) {
    vec2 at = w.xz + SUN.xz / max(SUN.y, 0.3) * max(0.0, 2000.0 - w.y); // up the sunbeam to the clouds
    return max(texture2D(uShadow, at / ${f(SHADOW_HALF * 2)} + 0.5).r * SHADOWS, hullShadow(w));
  }
`;
