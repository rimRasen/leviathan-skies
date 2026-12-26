import { clamp, lerp, smoothstep } from './math';
import { hash, noise } from './noise';
import { border } from './regions';

export { noise };

// Generated ground. The same function shapes the picture and decides crashes.

export const SEA_LEVEL = 0;
/** Half the width of the play area, in metres. */
export const AREA_HALF = 30000;

/** Centre line of the canyon, which runs north-south through the whole map. */
export const canyonX = (z: number): number =>
  900 * Math.sin(z / 2600) + 330 * Math.sin(z / 640 + 1) * smoothstep(400, 3000, Math.abs(z));
const canyonSlope = (z: number): number => (canyonX(z + 5) - canyonX(z - 5)) / 10;

/** Volcanoes: middle x and z, how far the slopes reach, height above the plain, crater radius. The first is the great one, inside the flagship's circle. */
export const VOLCANOES: [number, number, number, number, number][] = [
  [9000, -16500, 5000, 2300, 430], [-27000, 22500, 3400, 1350, 300],
  [14300, -14600, 900, 270, 170], [13300, -20100, 1150, 360, 210], [4100, -19800, 800, 230, 150], [6300, -11700, 950, 300, 180], [15600, -17600, 650, 170, 120],
];
/** How far the volcanoes lift the land here. */
function volcano(x: number, z: number, out: Float64Array): void {
  for (const [vx, vz, reach, tall, rim] of VOLCANOES) {
    const dx = x - vx, dz = z - vz;
    if (dx * dx + dz * dz > reach * reach) continue;
    const d = Math.hypot(dx, dz), t = d / reach, k = 1 - t, edge = 1 - rim / reach;
    // Steeper towards the top, like a real one. Inside the rim the ground drops to a flat floor.
    let up = tall * k * k * (0.55 + 0.45 * k);
    if (d < rim) up = tall * edge * edge * (0.55 + 0.45 * edge) - rim * 0.7 * (1 - smoothstep(0.42, 1, d / rim));
    const calm = smoothstep(0, 0.25, k); // the plain under it is evened out
    out[0] = lerp(out[0], Math.max(60, 150 + (out[0] - 150) * 0.35 * t * t), calm) + up;
    out[2] = Math.max(out[2] * (1 - calm), calm * 0.75 * smoothstep(rim * 0.9, rim * 1.5, d) * Math.min(1, reach / 3000)); // rain cuts deep gullies in the slopes
    out[3] *= 1 - calm;
    return;
  }
}

/** Land before water has worked on it: rolling hills everywhere, mountains in some regions. */
function raw(x: number, z: number, out: Float64Array): void {
  let hills = 0, size = 1, amount = 0.5;
  for (let i = 0; i < 5; i++) {
    hills += noise((x / 5200) * size + i * 17.3, (z / 5200) * size - i * 9.1) * amount;
    size *= 2.1; amount *= 0.47;
  }
  const mountains = smoothstep(0, 0.45, noise(x / 15000 + 5.2, z / 15000 + 1.7));
  let h = 130 + hills * 420, crest = 0;
  if (mountains > 0) {
    let ridge = 0; size = 1; amount = 0.55;
    for (let i = 0; i < 3; i++) {
      // The small number rounds the crest a little.
      const v = noise((x / 4200) * size + 40, (z / 4200) * size + i * 11), n = 1 - Math.sqrt(v * v + 0.0002 * size);
      if (i < 2) crest = Math.max(crest, n);
      ridge += n * n * amount;
      size *= 2.2; amount *= 0.45;
    }
    h += mountains * ridge * 1950;
  }
  out[0] = h; out[1] = hills; out[2] = mountains; out[3] = crest;
  volcano(x, z, out);
}

const RILL = 900; // metres between the largest gullies
const here = new Float64Array(4), east = new Float64Array(4), south = new Float64Array(4);
/** Gullies and ridges, as if rain had run down the slopes for ages. Stripes follow the steepest way down;
 *  each finer set also follows the slopes the last one made, which is what makes them branch.
 *  Idea: Clay John and Rune Skovbo Johansen (see RESEARCH.md, section 21). Returns metres to add. */
function gullies(x: number, z: number, slopeX: number, slopeZ: number, depth: number): number {
  let dx = slopeX, dz = slopeZ, sum = 0, cell = RILL, amount = depth;
  for (let o = 0; o < 4; o++) {
    const px = x / cell, pz = z / cell, ix = Math.floor(px), iz = Math.floor(pz), fx = px - ix, fz = pz - iz;
    // Across the slope. Steeper ground has slightly tighter stripes.
    const steep = Math.hypot(dx, dz) + 1e-6, wave = (5.2 * Math.min(1, steep * 2.4)) / steep, ax = -dz * wave, az = dx * wave;
    let up = 0, turn = 0, total = 1e-9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const h = hash(ix + i + o * 57, iz + j), qx = fx - i - ((h & 255) / 255) * 0.3, qz = fz - j - (((h >>> 8) & 255) / 255) * 0.3;
      const near = 1 - qx * qx - qz * qz;
      if (near <= 0) continue;
      const w = near * near, m = qx * ax + qz * az;
      up += Math.cos(m) * w; turn -= Math.sin(m) * w; total += w;
    }
    up /= total; turn /= total;
    sum += up * amount;
    dx += (turn * ax * amount) / cell; dz += (turn * az * amount) / cell;
    cell *= 0.47; amount *= 0.42;
  }
  return sum;
}

/** The most that landform() can add. */
const FORM_TOP = 560;
const place = { kind: 'green', inside: 0 };

/** One dune field: long bent crests across the wind, a gentle side facing it and a steep one behind. 0..1. */
function dunes(u: number): number {
  const f = u - Math.floor(u);
  if (f < 0.75) { const s = f / 0.75; return s * (0.55 + s * (0.9 - 0.45 * s)); }
  return (1 - f) / 0.25;
}

/** What makes each region's land its own. Fades out before the region's border. `h` is the land so far. */
function landform(x: number, z: number, h: number, hills: number, mountains: number): number {
  border(x, z, place);
  const on = smoothstep(150, 2300, place.inside);
  if (on <= 0) return h;
  if (place.kind === 'desert') {
    const n = noise(x / 3100 + 31, z / 3100) + 0.11 * noise(x / 620, z / 620 + 7);
    // Stepped mesas: two flat tops with cliffs between them.
    const mesa = (smoothstep(0.16, 0.25, n) * 165 + smoothstep(0.34, 0.42, n) * 125) * on;
    const erg = on * (1 - smoothstep(0, 0.14, n)) * smoothstep(12, 70, h) * (1 - mountains);
    if (erg <= 0) return h + mesa;
    const bend = noise(x / 1300, z / 1300 + 3), size = 0.55 + 0.45 * smoothstep(-0.5, 0.5, noise(x / 1900 - 6, z / 1900));
    const big = dunes((x * 0.93 + z * 0.37) / 620 + bend * 1.3), small = dunes((x * 0.8 + z * 0.6) / 128 + bend * 2.4 + noise(x / 330, z / 330) * 0.5);
    return lerp(h, 75 + (h - 75) * 0.35, erg) + mesa + erg * (big * 100 * size + small * 8);
  }
  if (place.kind === 'snow') {
    // Ice fills the valleys to a broad flat floor, which leaves steep walls and sharper peaks above it.
    const icy = on * smoothstep(0.1, 0.45, mountains), level = 170 + hills * 230 + mountains * 430, soft = 90;
    const over = h - level, filled = level + 0.5 * (over + Math.sqrt(over * over + soft * soft)) + 7 * noise(x / 190, z / 190) * (1 - smoothstep(0, 160, over));
    h = lerp(h, filled + 0.2 * Math.max(0, h - 900), icy);
    // Ice cliffs where the snowfields meet the water.
    return h + 36 * on * smoothstep(3, 9, h) * (1 - smoothstep(60, 260, h));
  }
  if (place.kind === 'autumn') {
    // Limestone towers in groups, none near the radar station.
    const zone = on * smoothstep(0.02, 0.2, noise(x / 3600 - 12, z / 3600 + 4)) * smoothstep(1500, 2300, Math.hypot(x + 9000, z + 9000)) * smoothstep(15, 60, h) * (1 - smoothstep(500, 800, h));
    if (zone <= 0) return h;
    const ix = Math.floor(x / 560), iz = Math.floor(z / 560), wobble = 1 + 0.45 * noise(x / 95, z / 95);
    let up = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const r = hash(ix + i + 911, iz + j - 377);
      if ((r & 7) < 3) continue;
      const wide = 85 + ((r >>> 3) & 63) * 1.3, tall = 110 + ((r >>> 9) & 127) * 1.6;
      const d = Math.hypot(x - (ix + i + 0.2 + ((r >>> 16) & 255) / 425) * 560, z - (iz + j + 0.2 + ((r >>> 24) & 255) / 425) * 560) / wide * wobble;
      if (d < 1.5) up = Math.max(up, tall * (0.82 * (1 - smoothstep(0.62, 1.02, d)) + 0.18 * (1 - smoothstep(0, 1.5, d))));
    }
    return h + up * zone;
  }
  return h;
}

export function terrainHeight(x: number, z: number): number {
  raw(x, z, here);
  let h = here[0];
  const hills = here[1], mountains = here[2], off = x - canyonX(z);
  const depth = 14 + 112 * mountains;
  if (Math.abs(off) > 900) {
    raw(x + 40, z, east); raw(x, z + 40, south);
    const sx = (east[0] - h) / 40, sz = (south[0] - h) / 40, steep = Math.hypot(sx, sz);
    // Flat ground stays flat, and so does anything near the waterline.
    const reach = depth * smoothstep(0.05, 0.42, steep) * smoothstep(5, 90, h) * (1 - 0.6 * smoothstep(0.88, 0.98, here[3])); // gullies start below the crest
    if (reach > 0.5) h += gullies(x, z, sx, sz, reach) - reach * 0.25;
  }

  h = landform(x, z, h, hills, mountains);

  // Raise a plateau around the canyon, then cut the canyon into it.
  if (Math.abs(off) < 5000) {
    const slope = canyonSlope(z);
    const d = Math.abs(off) / Math.sqrt(1 + slope * slope);
    const plateau = 480 + hills * 200;
    h = lerp(plateau, h, smoothstep(900, 3200, d));
    if (d < 420) {
      const floor = -10 + 26 * clamp(d / 120, 0, 1) ** 2;
      // Buttresses and side gullies in the walls. The flying space above the river stays as wide as before.
      const cut = (noise(x / 210, z / 210) * 62 + noise(x / 74, z / 74) * 20) * smoothstep(125, 230, d) * (1 - smoothstep(330, 420, d));
      const wall = clamp((d + cut - 120) / 300, 0, 1);
      const steps = wall + 0.035 * Math.sin(wall * Math.PI * 6); // rock ledges
      h = lerp(floor, h, smoothstep(0, 1, steps));
    }
  }
  return h;
}

/** Same answer as y < terrainHeight(x, z), but quick for anything clearly above the ground. */
export function underground(x: number, y: number, z: number): boolean {
  raw(x, z, here);
  // Gullies add at most their depth, the regions' own shapes at most FORM_TOP; the canyon's plateau can lift the land near it.
  if (y >= Math.max(here[0], 480 + Math.abs(here[1]) * 200) + 170 + FORM_TOP) return false;
  border(x, z, place);
  const form = place.inside > 150 && place.kind !== 'green' && place.kind !== 'ash' ? FORM_TOP : 0;
  const top = Math.max(here[0] + form + 14 + 112 * here[2], Math.abs(x - canyonX(z)) < 5000 ? 480 + Math.abs(here[1]) * 200 : -Infinity) + 40;
  return y < top && y < terrainHeight(x, z);
}
