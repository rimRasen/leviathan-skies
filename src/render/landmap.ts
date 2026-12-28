import * as THREE from 'three';
import { CENTRES } from '../sim/regions';
import { AREA_HALF, VOLCANOES } from '../sim/terrain';
import { CLOUD_SHADOW, shared, SUN } from './atmosphere';

// Pictures of the land that the graphics card works out itself:
//  - per ground tile, which way the surface leans (finer than the tile's own triangles)
//  - for the whole map, its height, where mountains block the sun, and how much sky each place sees.

const HALF = AREA_HALF + 11000;
/** Width in metres that the whole-map pictures cover. */
export const LAND_SPAN = HALF * 2;

/** The same land as terrainHeight in src/sim/terrain.ts. Change both together (`check` compares them).
 *  Returns height, gully depth (-1 valley .. 1 ridge). */
const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);
const KIND: Record<string, number> = { green: 0, autumn: 1, snow: 2, desert: 3, ash: 4 };
/** Volcanoes as constants for any shader: V1 is middle x, middle z, reach and height; V2 is the crater's radius. */
export const VOLCANO_LIST = `const vec4 V1[${VOLCANOES.length}] = vec4[](${VOLCANOES.map((v) => `vec4(${v.slice(0, 4).map(f).join(', ')})`).join(', ')});
  const float V2[${VOLCANOES.length}] = float[](${VOLCANOES.map((v) => f(v[4])).join(', ')});`;
const LAND = /* glsl */ `
  ${VOLCANO_LIST}
  const vec3 CENTRES[${CENTRES.length}] = vec3[](${CENTRES.map(([k, x, z]) => `vec3(${f(x)}, ${f(z)}, ${f(KIND[k])})`).join(', ')});
  uniform int uFine;
  uint hash(ivec2 c) { uint h = uint(c.x) * 374761393u ^ uint(c.y) * 668265263u; h = (h ^ (h >> 13)) * 1274126177u; return h ^ (h >> 16); }
  float corner(ivec2 c, vec2 d) { float a = float(hash(c) & 15u) * 0.39269908; return cos(a) * d.x + sin(a) * d.y; }
  float noise(vec2 p) {
    vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); ivec2 c = ivec2(i);
    return mix(mix(corner(c, f), corner(c + ivec2(1, 0), f - vec2(1, 0)), u.x), mix(corner(c + ivec2(0, 1), f - vec2(0, 1)), corner(c + ivec2(1, 1), f - vec2(1, 1)), u.x), u.y) * 1.5;
  }
  float canyonX(float z) { return 900.0 * sin(z / 2600.0) + 330.0 * sin(z / 640.0 + 1.0) * smoothstep(400.0, 3000.0, abs(z)); }
  vec4 raw(vec2 p) {
    float crest = 0.0, hills = 0.0, size = 1.0, amount = 0.5;
    for (int i = 0; i < 5; i++) { hills += noise(p / 5200.0 * size + vec2(17.3, -9.1) * float(i)) * amount; size *= 2.1; amount *= 0.47; }
    float mountains = smoothstep(0.0, 0.45, noise(p / 15000.0 + vec2(5.2, 1.7))), h = 130.0 + hills * 420.0, ridge = 0.0;
    size = 1.0; amount = 0.55;
    if (mountains > 0.0) for (int i = 0; i < 3; i++) { float v = noise(p / 4200.0 * size + vec2(40.0, float(i) * 11.0)), n = 1.0 - sqrt(v * v + 0.0002 * size); if (i < 2) crest = max(crest, n); ridge += n * n * amount; size *= 2.2; amount *= 0.45; }
    vec4 o = vec4(h + mountains * ridge * 1950.0, hills, mountains, crest);
    for (int i = 0; i < ${VOLCANOES.length}; i++) {
      float d = length(p - V1[i].xy), reach = V1[i].z, tall = V1[i].w, rim = V2[i];
      if (d > reach) continue;
      float k = 1.0 - d / reach, edge = 1.0 - rim / reach, up = tall * k * k * (0.55 + 0.45 * k), calm = smoothstep(0.0, 0.25, k);
      if (d < rim) up = tall * edge * edge * (0.55 + 0.45 * edge) - rim * 0.7 * (1.0 - smoothstep(0.42, 1.0, d / rim));
      o.x = mix(o.x, max(60.0, 150.0 + (o.x - 150.0) * 0.35 * (1.0 - k) * (1.0 - k)), calm) + up;
      o.z = max(o.z * (1.0 - calm), calm * 0.75 * smoothstep(rim * 0.9, rim * 1.5, d) * min(1.0, reach / 3000.0));
      o.w *= 1.0 - calm;
      break;
    }
    return o;
  }
  // x: kind of region, y: how deep inside it
  vec2 border(vec2 p) {
    vec2 q = p + vec2(noise(p / 3900.0 + vec2(5, 0)), noise(p / 3900.0 - vec2(0, 8))) * 2300.0 + vec2(noise(p / 1100.0 + vec2(0, 9)), noise(p / 1100.0 - vec2(4, 0))) * 500.0;
    float near = 1e9, other = 1e9, kind = -1.0;
    for (int i = 0; i < ${CENTRES.length}; i++) {
      float d = length(q - CENTRES[i].xy);
      if (d < near) { if (CENTRES[i].z != kind) other = near; near = d; kind = CENTRES[i].z; }
      else if (CENTRES[i].z != kind && d < other) other = d;
    }
    return vec2(kind, other - near);
  }
  float dunes(float u) { float f = fract(u), s = f / 0.75; return f < 0.75 ? s * (0.55 + s * (0.9 - 0.45 * s)) : (1.0 - f) / 0.25; }
  float landform(vec2 p, float h, float hills, float mountains) {
    vec2 at = border(p); float on = smoothstep(150.0, 2300.0, at.y);
    if (on <= 0.0) return h;
    if (at.x == 3.0) {
      float n = noise(p / 3100.0 + vec2(31, 0)) + 0.11 * noise(p / 620.0 + vec2(0, 7)), mesa = (smoothstep(0.16, 0.25, n) * 165.0 + smoothstep(0.34, 0.42, n) * 125.0) * on;
      float erg = on * (1.0 - smoothstep(0.0, 0.14, n)) * smoothstep(12.0, 70.0, h) * (1.0 - mountains);
      if (erg <= 0.0) return h + mesa;
      float bend = noise(p / 1300.0 + vec2(0, 3)), size = 0.55 + 0.45 * smoothstep(-0.5, 0.5, noise(p / 1900.0 - vec2(6, 0)));
      float big = dunes(dot(p, vec2(0.93, 0.37)) / 620.0 + bend * 1.3), small = dunes(dot(p, vec2(0.8, 0.6)) / 128.0 + bend * 2.4 + noise(p / 330.0) * 0.5);
      return mix(h, 75.0 + (h - 75.0) * 0.35, erg) + mesa + erg * (big * 100.0 * size + small * 8.0);
    }
    if (at.x == 2.0) {
      float icy = on * smoothstep(0.1, 0.45, mountains), level = 170.0 + hills * 230.0 + mountains * 430.0, over = h - level;
      float filled = level + 0.5 * (over + sqrt(over * over + 8100.0)) + 7.0 * noise(p / 190.0) * (1.0 - smoothstep(0.0, 160.0, over));
      h = mix(h, filled + 0.2 * max(0.0, h - 900.0), icy);
      return h + 36.0 * on * smoothstep(3.0, 9.0, h) * (1.0 - smoothstep(60.0, 260.0, h));
    }
    if (at.x == 1.0) {
      float zone = on * smoothstep(0.02, 0.2, noise(p / 3600.0 + vec2(-12, 4))) * smoothstep(1500.0, 2300.0, length(p + 9000.0)) * smoothstep(15.0, 60.0, h) * (1.0 - smoothstep(500.0, 800.0, h));
      if (zone <= 0.0) return h;
      vec2 c = floor(p / 560.0); float wobble = 1.0 + 0.45 * noise(p / 95.0), up = 0.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        uint r = hash(ivec2(c) + ivec2(x + 911, y - 377));
        if ((r & 7u) < 3u) continue;
        float wide = 85.0 + float((r >> 3) & 63u) * 1.3, tall = 110.0 + float((r >> 9) & 127u) * 1.6;
        float d = length(p - (c + vec2(x, y) + 0.2 + vec2(float((r >> 16) & 255u), float((r >> 24) & 255u)) / 425.0) * 560.0) / wide * wobble;
        if (d < 1.5) up = max(up, tall * (0.82 * (1.0 - smoothstep(0.62, 1.02, d)) + 0.18 * (1.0 - smoothstep(0.0, 1.5, d))));
      }
      return h + up * zone;
    }
    return h;
  }
  float gullies(vec2 p, vec2 s, float depth) {
    float sum = 0.0, cell = 900.0, amount = depth;
    for (int o = 0; o < uFine; o++) {
      vec2 q = p / cell, i = floor(q), f = q - i; float steep = length(s) + 1e-6;
      vec2 a = vec2(-s.y, s.x) * (5.2 * min(1.0, steep * 2.4)) / steep; float up = 0.0, turn = 0.0, total = 1e-9;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        uint h = hash(ivec2(i) + ivec2(x + o * 57, y));
        vec2 r = f - vec2(x, y) - vec2(float(h & 255u), float((h >> 8) & 255u)) / 255.0 * 0.3;
        float w = max(0.0, 1.0 - dot(r, r)), m = dot(r, a); w *= w;
        up += cos(m) * w; turn -= sin(m) * w; total += w;
      }
      up /= total; turn /= total; sum += up * amount; s += turn * a * amount / cell; cell *= 0.47; amount *= 0.42;
    }
    return sum;
  }
  vec2 land(vec2 p) {
    vec4 r = raw(p); float h = r.x, off = p.x - canyonX(p.y), rill = 0.0;
    if (abs(off) > 900.0) {
      vec2 s = vec2(raw(p + vec2(40, 0)).x - h, raw(p + vec2(0, 40)).x - h) / 40.0; float depth = (14.0 + 112.0 * r.z);
      float reach = depth * smoothstep(0.05, 0.42, length(s)) * smoothstep(5.0, 90.0, h) * (1.0 - 0.6 * smoothstep(0.88, 0.98, r.w));
      if (reach > 0.5) { float g = gullies(p, s, reach); h += g - reach * 0.25; rill = g / depth; }
    }
    h = landform(p, h, r.y, r.z);
    if (abs(off) < 5000.0) {
      float slope = (canyonX(p.y + 5.0) - canyonX(p.y - 5.0)) / 10.0, d = abs(off) / sqrt(1.0 + slope * slope);
      h = mix(480.0 + r.y * 200.0, h, smoothstep(900.0, 3200.0, d));
      if (d < 420.0) { float c = clamp(d / 120.0, 0.0, 1.0), cut = (noise(p / 210.0) * 62.0 + noise(p / 74.0) * 20.0) * smoothstep(125.0, 230.0, d) * (1.0 - smoothstep(330.0, 420.0, d)), wall = clamp((d + cut - 120.0) / 300.0, 0.0, 1.0); h = mix(-10.0 + 26.0 * c * c, h, smoothstep(0.0, 1.0, wall + 0.035 * sin(wall * 18.8495559))); }
    }
    return vec2(h, rill);
  }`;

/** For any lit material: sunlight stops where a mountain or cloud is in the way, and valleys get less sky light. */
export const LAND_LIGHT = /* glsl */ `
  uniform sampler2D uLand;
  // x: sun 0..1, y: open sky 0..1
  vec2 landLight(vec3 w) {
    vec2 at = w.xz / ${(HALF * 2).toFixed(1)}, edge = smoothstep(vec2(0.5), vec2(0.485), abs(at));
    vec2 l = mix(vec2(1.0), texture2D(uLand, at + 0.5).rg, edge.x * edge.y);
    return vec2(l.x * max(0.0, 1.0 - 0.8 * cloudShadow(w)), l.y * (1.0 - 0.7 * hullShadow(w)));
  }`;
export const SHADED_LIGHTS = THREE.ShaderChunk.lights_fragment_begin
  .replaceAll('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= landSky.x;')
  + '\n#if defined( RE_IndirectDiffuse )\n irradiance *= landSky.y;\n#endif\n';

/** Makes a built-in material (trees, houses) stand in the mountains' shadows. */
export function shadeByLand(m: THREE.Material): void {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    Object.assign(shader.uniforms, { uShadow: shared.uShadow, uLand: shared.uLand });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLand;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvLand = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvLand = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLand;')
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${CLOUD_SHADOW}\n${LAND_LIGHT}`)
      .replace('#include <lights_fragment_begin>', `vec2 landSky = landLight(vLand); landSky.y = mix(0.5, 1.0, landSky.y);\n${SHADED_LIGHTS}`);
  };
  m.customProgramCacheKey = () => `land:${before.toString()}`;
}

const TILE = 256, EDGE = 4;

export class LandMap {
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private scene = new THREE.Scene().add(this.quad);
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private height: THREE.WebGLRenderTarget; private light: THREE.WebGLRenderTarget; private work: THREE.WebGLRenderTarget;
  private draw: THREE.ShaderMaterial; private lean: THREE.ShaderMaterial; private shine: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.quad.frustumCulled = false;
    const target = (size: number, type: THREE.TextureDataType, format: THREE.PixelFormat, filter: THREE.MagnificationTextureFilter): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(size, size, { type, format, minFilter: filter, magFilter: filter, depthBuffer: false });
    this.height = target(2048, THREE.HalfFloatType, THREE.RedFormat, THREE.LinearFilter);
    this.light = target(2048, THREE.UnsignedByteType, THREE.RGFormat, THREE.LinearFilter);
    this.work = target(TILE + EDGE * 2, THREE.FloatType, THREE.RGFormat, THREE.NearestFilter);
    const make = (body: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `in vec2 vUv; layout(location = 0) out vec4 result;\n${body}`,
    });
    // Row 0 of each picture is north (small z), so no flipping anywhere.
    this.draw = make(`${LAND} uniform vec3 uArea; void main() { result = vec4(land(uArea.xy + vUv * uArea.z), 0.0, 1.0); }`, { uFine: { value: 4 }, uArea: { value: new THREE.Vector3() } });
    this.lean = make(`uniform sampler2D uWork; uniform float uStep;
      float at(ivec2 p) { return texelFetch(uWork, p, 0).r; }
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy) + ${EDGE};
        vec3 n = normalize(vec3(at(p - ivec2(1, 0)) - at(p + ivec2(1, 0)), 2.0 * uStep, at(p - ivec2(0, 1)) - at(p + ivec2(0, 1))));
        float hollow = (at(p + ivec2(4, 0)) + at(p - ivec2(4, 0)) + at(p + ivec2(0, 4)) + at(p - ivec2(0, 4)) - 4.0 * at(p)) / (16.0 * uStep);
        result = vec4(n.xz * 0.5 + 0.5, texelFetch(uWork, p, 0).g * 0.5 + 0.5, 0.5 + hollow * 0.8);
      }`, { uWork: { value: this.work.texture }, uStep: { value: 1 } });
    this.shine = make(`uniform sampler2D uHeight; uniform vec3 uSun;
      float at(vec2 p) { return texture(uHeight, p).r; }
      void main() {
        const float SIZE = ${(HALF * 2).toFixed(1)};
        float here = at(vUv) + 6.0, sun = 1.0, t = 50.0; vec2 flat2 = normalize(uSun.xz); float rise = uSun.y / length(uSun.xz);
        for (int i = 0; i < 60; i++) { sun = min(sun, 0.5 + (here + t * rise - at(vUv + flat2 * t / SIZE)) / (t * 0.035 + 10.0)); t *= 1.095; }
        float shut = 0.0;
        for (int k = 0; k < 8; k++) {
          float a = float(k) * 0.7854 + 0.3, top = 0.0, r = 70.0; vec2 d = vec2(cos(a), sin(a));
          for (int i = 0; i < 6; i++) { top = max(top, (at(vUv + d * r / SIZE) - here) / r); r *= 1.9; }
          shut += top / sqrt(1.0 + top * top);
        }
        result = vec4(smoothstep(0.0, 1.0, sun), clamp(1.0 - shut / 8.0 * 1.35, 0.0, 1.0), 0.0, 1.0);
      }`, { uHeight: { value: this.height.texture }, uSun: { value: SUN } });
    this.draw.uniforms.uArea.value.set(-HALF, -HALF, HALF * 2);
    this.run(this.draw, this.height);
    shared.uLand.value = this.light.texture; shared.uHeight.value = this.height.texture;
  }

  private run(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget): void {
    const r = this.renderer, was = r.getRenderTarget();
    this.quad.material = material; r.setRenderTarget(to); r.render(this.scene, this.camera); r.setRenderTarget(was);
  }
  /** Call after the sun has moved. */
  relight(): void { this.run(this.shine, this.light); }

  /** Red and green: lean. Blue: valley to ridge. Alpha: bulge to hollow. */
  tile(x: number, z: number, size: number): THREE.WebGLRenderTarget {
    const step = size / TILE, whole = step * (TILE + EDGE * 2);
    this.draw.uniforms.uFine.value = size <= 1024 ? 7 : size <= 4096 ? 6 : 5;
    this.draw.uniforms.uArea.value.set(x - size / 2 - EDGE * step, z - size / 2 - EDGE * step, whole);
    this.run(this.draw, this.work);
    this.lean.uniforms.uStep.value = step;
    const out = new THREE.WebGLRenderTarget(TILE, TILE, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 8 });
    this.run(this.lean, out);
    return out;
  }

  /** Largest difference in metres between this land and the one you crash into, over a small area. */
  check(height: (x: number, z: number) => number, x: number, z: number, size = 4000): number {
    this.draw.uniforms.uFine.value = 4; this.draw.uniforms.uArea.value.set(x, z, size);
    this.run(this.draw, this.work);
    const n = TILE + EDGE * 2, got = new Float32Array(n * n * 2); let worst = 0;
    this.renderer.readRenderTargetPixels(this.work, 0, 0, n, n, got);
    for (let j = 0; j < n; j += 7) for (let i = 0; i < n; i += 7) { const k = (j * n + i) * 2; worst = Math.max(worst, Math.abs(got[k] - height(x + ((i + 0.5) / n) * size, z + ((j + 0.5) / n) * size))); }
    return worst;
  }
}
