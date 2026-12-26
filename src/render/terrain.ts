import * as THREE from 'three';
import { CLOUD_SHADOW, REGION, shared } from './atmosphere';
import { LAND_LIGHT, SHADED_LIGHTS, VOLCANO_LIST, type LandMap } from './landmap';
import { CELLS, type Shape } from './tile';
import TileWorker from './tile.worker?worker';

// Ground drawn as square tiles: small and detailed nearby, large and coarse far away.

const ROOT = 16384;
const SMALLEST = 512;
const SPLIT = 1.5; // a tile splits when closer than this many tile widths
const KEEP_FRAMES = 900;

interface Tile { mesh: THREE.Mesh | null; lean?: THREE.WebGLRenderTarget; x: number; z: number; size: number; used: number }

/** Close-up pictures made by art/ground.py. Red and green: lean. Blue: brightness. */
const picture = (name: string): THREE.Texture => {
  const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name}.webp`);
  t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
};
/** Needs land (region shares), up, h, high, vAt, fine, mid and wide. Gives cliff, rock, light, side, ra, ra2, rb and rb2. */
export const CLIFF = `          vec2 side = pow(abs(up.xz) + 0.001, vec2(6.0)); side /= side.x + side.y;
          vec2 a = vec2(vAt.z, -vAt.y), b = vec2(vAt.x, -vAt.y);
          float w1 = max(fwidth(vAt.x), max(fwidth(vAt.y), fwidth(vAt.z))), l1 = log2(max(1.0, w1 * 1024.0 / 85.0)), l2 = log2(max(1.0, w1 * 1024.0 / 560.0));
          vec3 ra = textureLod(uRock, a / 85.0, l1).rgb, rb = textureLod(uRock, b / 85.0, l1).rgb, ra2 = textureLod(uRock, a / 560.0, l2).rgb, rb2 = textureLod(uRock, b / 560.0, l2).rgb;
          float light = 0.73 + (dot(side, vec2(ra.b, rb.b)) - 0.49) * 1.5 + (dot(side, vec2(ra2.b, rb2.b)) - 0.49) * 1.3;
          float layer = h + (mid.r - 0.5) * 90.0 + (fine.r - 0.5) * 34.0;
          float band = clamp(0.5 + 0.2 * sin(layer * 0.043) + 0.16 * sin(layer * 0.119 + 1.0) + 0.12 * sin(layer * 0.31) + (light - 0.75) * 0.5, 0.0, 1.0);
          vec3 cliff = mix(rgb(120.0, 80.0, 56.0), rgb(172.0, 134.0, 100.0), band), rock = mix(rgb(66.0, 64.0, 66.0), rgb(118.0, 111.0, 104.0), band * 0.5 + wide.r * 0.5);
          // Red rock in the desert, black in the ash.
          cliff = mix(cliff, mix(rgb(142.0, 66.0, 38.0), rgb(206.0, 128.0, 80.0), band), land.b); rock = mix(rock, cliff, land.b);
          cliff = mix(cliff, rgb(52.0, 47.0, 46.0) * (0.6 + band * 0.8), land.a); rock = mix(rock, cliff, land.a);
`;
let loaded: Record<string, THREE.IUniform> | null = null;
export const pictures = (): Record<string, THREE.IUniform> => (loaded ??= { uMeadow: { value: picture('meadow') }, uRock: { value: picture('rock') }, uScree: { value: picture('scree') }, uCanopy: { value: picture('canopy') } });

/** The ground's colours are worked out per pixel from height, slope, gullies and what grows there. */
function groundMaterial(lean: THREE.Texture, size: number): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), own = { uLean: { value: lean }, uSize: { value: size } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uNoise: shared.uNoise, uShadow: shared.uShadow, uLand: shared.uLand, uRegion: shared.uRegion }, pictures(), own);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 cover; uniform float uSize; varying vec2 vCover, vTile; varying vec3 vAt;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCover = cover; vTile = position.xz / uSize + 0.5; vAt = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uNoise, uLean, uMeadow, uRock, uScree, uCanopy; varying vec2 vCover, vTile; varying vec3 vAt;
        vec3 rgb(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
        ${VOLCANO_LIST}
        const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
${REGION}`)
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${CLOUD_SHADOW}\n${LAND_LIGHT}`)
      .replace('#include <color_fragment>', `
        vec4 lean = texture2D(uLean, vTile);
        vec2 tip = lean.rg * 2.0 - 1.0;
        vec3 up = normalize(vec3(tip.x, sqrt(max(0.02, 1.0 - dot(tip, tip))), tip.y));
        float h = vAt.y, slope = length(up.xz) / up.y, ridge = lean.b * 2.0 - 1.0, away = length(vAt - cameraPosition);
        vec3 fine = texture2D(uNoise, TURN * vAt.xz / 290.0).rgb, mid = texture2D(uNoise, vAt.zx / 1130.0).rgb, wide = texture2D(uNoise, vAt.xz / 9700.0).rgb;
        float rough = (fine.r - 0.5) * 0.6 + (mid.r - 0.5) * 0.4;
        vec4 land = regionOf(vAt.xz + (vec2(mid.r, fine.r) - 0.5) * vec2(900.0, 260.0));
        float gold = smoothstep(0.08, 0.4, land.b), sand = smoothstep(0.42, 0.72, land.b + rough * 0.45), autumn = smoothstep(0.2, 0.7, land.r), burnt = smoothstep(0.25, 0.7, land.a + rough * 0.4);

        vec2 gx = dFdx(vAt.xz), gy = dFdy(vAt.xz), tx = TURN * gx, ty = TURN * gy; // lets each surface be skipped where it doesn't show

        // Grass, lush in the hollows, dry on the ridges and higher up. Two sizes of the same picture hide its repeat.
        vec3 g1 = texture2D(uMeadow, vAt.xz / 46.0).rgb, g2 = texture2D(uMeadow, TURN * vAt.xz / 310.0).rgb;
        float dry = clamp(0.38 + (wide.r - 0.5) * 1.5 + rough * 0.8 + ridge * 0.45 + h / 1900.0, 0.0, 1.0);
        vec3 c = mix(rgb(82.0, 108.0, 50.0), mix(rgb(152.0, 140.0, 84.0), rgb(96.0, 98.0, 66.0), smoothstep(500.0, 1000.0, h)), dry);
        c = mix(c, rgb(116.0, 96.0, 66.0), smoothstep(0.62, 0.8, fine.r + dry * 0.18) * 0.5);
        c = mix(c, mix(rgb(158.0, 122.0, 52.0), rgb(150.0, 84.0, 42.0), smoothstep(0.35, 0.7, mid.r + rough * 0.5)), autumn * 0.8);
        c = mix(c, mix(rgb(196.0, 168.0, 92.0), rgb(158.0, 132.0, 72.0), fine.r), gold);
        c = mix(c, mix(rgb(214.0, 164.0, 108.0), rgb(182.0, 104.0, 62.0), smoothstep(0.25, 0.85, wide.r + rough * 0.45) * 0.7), sand);
        c = mix(c, mix(rgb(62.0, 56.0, 54.0), rgb(34.0, 32.0, 34.0), smoothstep(0.35, 0.65, mid.r + rough * 0.6)), burnt);
        c *= 0.35 + 0.65 * (g1.b + g2.b);
        vec2 lean2 = (g1.rg - 0.5) * 0.55 + (g2.rg - 0.5) * 0.7;
        if (sand > 0.0) {
          // The dunes themselves are real ground (src/sim/terrain.ts). Here: wind ripples close up, and paler crests.
          float far1 = fwidth(vAt.x) + fwidth(vAt.z), loose = sand * (1.0 - smoothstep(0.7, 0.9, slope));
          lean2 = mix(lean2, vec2(0.93, 0.37) * sin(dot(vAt.xz, vec2(0.93, 0.37)) / 1.4 + fine.r * 60.0) * 0.2 * (1.0 - smoothstep(0.25, 0.8, far1)) + lean2 * 0.25, loose * 0.8);
          c *= 1.0 + loose * clamp(ridge * 0.2 + (0.5 - lean.a) * 1.2, -0.12, 0.25);
        }
        if (burnt > 0.0) {
          // Lava showing through cracks on flat ground.
          float crack = abs(texture2D(uNoise, TURN * vAt.xz / 2300.0).r + (fine.r - 0.5) * 0.10 - 0.5), wide2 = max(0.006, (fwidth(vAt.x) + fwidth(vAt.z)) * 0.0004);
          float lava = smoothstep(wide2, wide2 * 0.25, crack) * smoothstep(0.48, 0.62, mid.r) * burnt * (1.0 - smoothstep(0.12, 0.35, slope)) * min(1.0, 0.012 / wide2);
          c = mix(c, rgb(24.0, 20.0, 20.0), smoothstep(0.03, 0.008, crack) * burnt * 0.7);
          totalEmissiveRadiance += vec3(1.0, 0.20, 0.025) * lava * (1.2 + g1.b * 2.4);
          // Volcanoes: a lake of lava in each crater, and streams running down the gullies of the two big ones.
          for (int i = 0; i < V1.length(); i++) {
            float d = length(vAt.xz - V1[i].xy), rim = V2[i];
            if (d > V1[i].z) continue;
            float pool = smoothstep(rim * 0.5, rim * 0.36, d + rough * rim * 0.35), crust = smoothstep(0.35, 0.62, fine.r * 0.5 + mid.g * 0.2 + g1.b * 0.35);
            float side2 = atan(vAt.z - V1[i].y, vAt.x - V1[i].x), pick = smoothstep(0.1, 0.5, sin(side2 * 3.0 + float(i) * 2.0 + mid.r * 1.6));
            float stream = i > 1 ? 0.0 : pick * smoothstep(-0.12, -0.42, ridge) * smoothstep(rim * 0.95, rim * 1.15, d) * smoothstep(V1[i].z * 0.72, V1[i].z * 0.2, d);
            c = mix(c, rgb(20.0, 17.0, 17.0), max(pool, stream));
            totalEmissiveRadiance += vec3(1.0, 0.17, 0.02) * (pool * (0.35 + 3.2 * (1.0 - crust)) + stream * (0.5 + 2.6 * (1.0 - crust)));
            break;
          }
        }

        // Farmland: a patchwork of fields with hedges between them and rows of crops.
        float farm = smoothstep(0.35, 0.6, vCover.y + (mid.r - 0.5) * 0.4) * (1.0 - smoothstep(0.14, 0.3, slope)) * smoothstep(12.0, 25.0, h);
        if (farm > 0.0) {
          vec2 q = mat2(0.94, 0.34, -0.34, 0.94) * vAt.xz / vec2(330.0, 210.0);
          q.x += floor(q.y) * 0.37;
          vec2 id = floor(q), e = min(fract(q), 1.0 - fract(q)) * vec2(330.0, 210.0);
          float pick = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5), pick2 = fract(pick * 57.31), width = fwidth(vAt.x) + fwidth(vAt.z);
          vec3 field = pick < 0.22 ? rgb(188.0, 164.0, 88.0) : pick < 0.42 ? rgb(92.0, 122.0, 48.0) : pick < 0.6 ? rgb(134.0, 146.0, 66.0) : pick < 0.74 ? rgb(116.0, 88.0, 60.0) : pick < 0.86 ? rgb(164.0, 150.0, 98.0) : rgb(70.0, 98.0, 44.0);
          field *= 0.86 + 0.28 * pick2;
          // Rows: fine crop lines close up, tractor lanes from higher.
          float along = pick2 < 0.5 ? q.x * 330.0 : q.y * 210.0;
          field *= 1.0 + 0.16 * sin(along * 2.1) * (1.0 - smoothstep(0.5, 1.6, width)) - 0.16 * smoothstep(0.86, 0.94, abs(sin(along * 0.13))) * (1.0 - smoothstep(4.0, 14.0, width));
          field *= 0.5 + g1.b * 0.4 + g2.b * 0.6;
          field *= 1.0 + (fine.r - 0.5) * 0.35;
          float edge = min(e.x, e.y);
          vec3 lane = pick2 > 0.55 ? rgb(52.0, 72.0, 34.0) * (0.6 + g1.b) : rgb(150.0, 134.0, 104.0);
          field = mix(lane, field, smoothstep(2.0, 4.5 + width * 2.0, edge));
          c = mix(c, field, farm * 0.92);
          lean2 *= 1.0 - farm * 0.6;
          // Farmhouse windows after dark. Far ones stay a pixel wide but get fainter.
          if (TOWNS > 0.0 && pick > 0.62) {
            vec2 spot = (fract(q) - 0.2 - 0.6 * fract(pick * vec2(37.0, 91.0))) * vec2(330.0, 210.0);
            float wide1 = max(4.0, width);
            totalEmissiveRadiance += vec3(1.0, 0.55, 0.2) * smoothstep(wide1, wide1 * 0.3, length(spot)) * TOWNS * farm * 2.2 * min(1.0, 14.0 / wide1);
          }
        }

        // Forest: a real wood photographed from above (art/ground.py), thinning out into single trees at its edge.
        float wooded = vCover.x + rough * 0.45, wood = 0.0;
        if (wooded > 0.3 && h < 1250.0) {
        vec3 trees = textureGrad(uCanopy, vAt.xz / 130.0, gx / 130.0, gy / 130.0).rgb, trees2 = textureGrad(uCanopy, TURN * vAt.xz / 470.0, tx / 470.0, ty / 470.0).rgb;
        wood = (1.0 - burnt) * smoothstep(0.42, 0.52, wooded + (trees.b - 0.5) * 0.22) * (1.0 - smoothstep(820.0, 1080.0, h + rough * 300.0)) * smoothstep(8.0, 16.0, h) * (1.0 - smoothstep(0.75, 1.0, slope));
        vec3 leaf = mix(rgb(38.0, 58.0, 30.0), rgb(92.0, 112.0, 50.0), clamp(trees.b * 0.9 + (mid.r - 0.5) * 0.9 - h / 2600.0, 0.0, 1.0));
        // Every crown its own autumn colour.
        vec3 fall = mix(mix(rgb(150.0, 52.0, 28.0), rgb(196.0, 104.0, 34.0), smoothstep(0.3, 0.55, trees2.b + rough * 0.5)), rgb(204.0, 156.0, 54.0), smoothstep(0.5, 0.72, fine.r + (trees.r - 0.5) * 0.8));
        leaf = mix(leaf, fall * 0.72, autumn * (0.85 - smoothstep(500.0, 800.0, h) * 0.7));
        c = mix(c, leaf * (0.35 + trees.b * 0.95 + (trees2.b - 0.47) * 0.8), wood);
        lean2 = mix(lean2, (trees.rg - 0.5) * 1.5 + (trees2.rg - 0.5) * 0.5, wood);
        }

        // Beach.
        float beach = 1.0 - smoothstep(5.0, 13.0, h + rough * 10.0);
        c = mix(c, rgb(198.0, 180.0, 138.0) * (0.75 + g1.b * 0.5) * mix(0.55, 1.0, smoothstep(0.5, 3.0, h)), beach);

        // Loose stones below the cliffs and in the gullies.
        float high = smoothstep(450.0, 950.0, h);
        vec3 grey = mix(rgb(142.0, 112.0, 84.0), rgb(106.0, 102.0, 98.0), high);
        grey = mix(mix(grey, rgb(178.0, 104.0, 68.0), land.b), rgb(50.0, 46.0, 46.0), land.a);
        float scree = smoothstep(0.42, 0.62, slope + rough * 0.4 - ridge * 0.12 + high * 0.12 - sand * 0.36);
        if (scree > 0.0) {
          vec3 stones = textureGrad(uScree, vAt.xz / 24.0, gx / 24.0, gy / 24.0).rgb, stones2 = textureGrad(uScree, TURN * vAt.xz / 150.0, tx / 150.0, ty / 150.0).rgb;
          c = mix(c, grey * (0.25 + stones.b * 0.7 + stones2.b * 0.5), scree);
          lean2 = mix(lean2, (stones.rg - 0.5) * 0.9 + (stones2.rg - 0.5) * 0.7, scree);
        }

        // Cliffs: the rock picture is projected from the side, at two sizes, over broad layers of colour.
        float bare = smoothstep(0.66, 0.92, slope + rough * 0.45 + ridge * 0.1 - sand * 0.2);
        vec3 push = vec3(lean2.x, 0.0, lean2.y);
        if (bare > 0.0) {
${CLIFF}          c = mix(c, mix(cliff, rock, high) * (0.1 + light * 1.2), bare);
          vec2 na = (ra.rg - 0.5) * 1.5 + (ra2.rg - 0.5) * 1.3, nb = (rb.rg - 0.5) * 1.5 + (rb2.rg - 0.5) * 1.3;
          push = mix(push, side.x * vec3(0.0, -na.y, na.x) + side.y * vec3(nb.x, -nb.y, 0.0), bare);
        }

        // Snow lies in hollows and on gentle ground, and slides off steep rock.
        float snow = smoothstep(1000.0, 1330.0, h + smoothstep(0.1, 0.9, land.g) * 1500.0 - land.b * 700.0 - land.a * 2500.0 - ridge * 170.0 + rough * 330.0) * (1.0 - smoothstep(0.85, 1.35, slope + rough * 0.3 - smoothstep(1500.0, 2300.0, h) * 0.35));
        snow *= 1.0 - wood * 0.55; // trees shake most of it off
        c = mix(c, vec3(0.80, 0.85, 0.92) * (0.92 + 0.16 * g2.b), snow);
        push *= 1.0 - snow * 0.82;
        // Hollows are darker, edges lighter.
        c *= clamp(1.0 - (lean.a - 0.5) * 1.9, 0.45, 1.3);
        vec2 landSky = landLight(vAt); landSky.y = mix(0.35, 1.0, landSky.y);
        diffuseColor.rgb = c;`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(up + push), 0.0)).xyz);')
      .replace('#include <lights_fragment_begin>', SHADED_LIGHTS);
  };
  return m;
}

function buildIndex(): THREE.BufferAttribute {
  const n = CELLS + 1, out: number[] = [];
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    const a = j * n + i;
    out.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
  }
  // Skirts: walls hanging from each edge that hide gaps between detail levels.
  const base = n * n;
  for (let i = 0; i < CELLS; i++) {
    const edges = [[i, i + 1], [CELLS * n + i + 1, CELLS * n + i], [(i + 1) * n, i * n], [i * n + CELLS, (i + 1) * n + CELLS]];
    edges.forEach(([a, b], e) => {
      const sa = base + e * n + i, sb = sa + 1;
      const [pa, pb] = e === 1 || e === 2 ? [sb, sa] : [sa, sb];
      out.push(a, b, pa, b, pb, pa);
    });
  }
  return new THREE.BufferAttribute(new Uint16Array(out), 1);
}

export class Terrain {
  readonly group = new THREE.Group();
  private tiles = new Map<string, Tile>();
  private wanted: Tile[] = [];
  private index = buildIndex();
  /** Tiles are shaped in the background, so new ground never makes the game stutter. */
  private workers = Array.from({ length: Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 2)) }, () => ({ w: new TileWorker(), busy: 0 }));
  private asked = new Set<string>();
  private ready: Shape[] = [];

  constructor(private land: LandMap) { for (const k of this.workers) k.w.onmessage = (e: MessageEvent<Shape>) => { k.busy--; this.ready.push(e.data); }; }
  private frame = 0;
  private eye = new THREE.Vector3();

  /** Choose tiles for this viewpoint, ask for missing ones, and put finished ones in place for at most `budgetMs`. */
  update(eye: THREE.Vector3, budgetMs: number): void {
    this.frame++;
    this.eye.copy(eye);
    this.wanted.length = 0;
    for (const t of this.tiles.values()) if (t.mesh) t.mesh.visible = false;
    const cx = Math.round(eye.x / ROOT), cz = Math.round(eye.z / ROOT);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) this.show(this.tile((cx + i) * ROOT, (cz + j) * ROOT, ROOT));

    // Coarse tiles first, so there is never a hole in the ground.
    this.wanted.sort((a, b) => b.size - a.size || this.distance(a) - this.distance(b));
    for (const t of this.wanted) {
      const key = `${t.x},${t.z},${t.size}`, free = this.workers.find((k) => k.busy < 2);
      if (this.asked.has(key)) continue;
      if (!free) break;
      free.busy++; this.asked.add(key);
      free.w.postMessage({ key, x: t.x, z: t.z, size: t.size });
    }
    const start = performance.now();
    while (this.ready.length && performance.now() - start < budgetMs) this.finish(this.ready.shift()!);
    if (this.frame % 120 === 0) this.forgetOld();
  }

  get pending(): number { return this.wanted.length; }

  private tile(x: number, z: number, size: number): Tile {
    const key = `${x},${z},${size}`;
    let t = this.tiles.get(key);
    if (!t) this.tiles.set(key, (t = { mesh: null, x, z, size, used: 0 }));
    t.used = this.frame;
    return t;
  }

  private distance(t: Tile): number {
    const h = t.size / 2;
    const dx = Math.max(0, Math.abs(this.eye.x - t.x) - h), dz = Math.max(0, Math.abs(this.eye.z - t.z) - h);
    return Math.hypot(dx, dz, Math.max(0, this.eye.y - 1500));
  }

  private show(t: Tile): void {
    if (!t.mesh) { this.wanted.push(t); return; }
    if (t.size > SMALLEST && this.distance(t) < t.size * SPLIT) {
      const q = t.size / 4, half = t.size / 2;
      const kids = [this.tile(t.x - q, t.z - q, half), this.tile(t.x + q, t.z - q, half), this.tile(t.x - q, t.z + q, half), this.tile(t.x + q, t.z + q, half)];
      const missing = kids.filter((k) => !k.mesh);
      if (missing.length === 0) { kids.forEach((k) => this.show(k)); return; }
      this.wanted.push(...missing);
    }
    t.mesh.visible = true;
  }

  private finish(d: Shape): void {
    this.asked.delete(d.key);
    const t = this.tiles.get(d.key);
    if (!t || t.mesh) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('cover', new THREE.BufferAttribute(d.cover, 2));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    t.lean = this.land.tile(t.x, t.z, t.size);
    t.mesh = new THREE.Mesh(g, groundMaterial(t.lean.texture, t.size));
    t.mesh.position.set(t.x, 0, t.z);
    t.mesh.matrixAutoUpdate = false;
    t.mesh.updateMatrix();
    t.mesh.visible = false; // chosen next frame, once its three neighbours are ready too
    this.group.add(t.mesh);
  }

  private forgetOld(): void {
    for (const [key, t] of this.tiles) {
      if (this.frame - t.used < KEEP_FRAMES) continue;
      if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); (t.mesh.material as THREE.Material).dispose(); t.lean?.dispose(); }
      this.tiles.delete(key);
    }
  }
}
