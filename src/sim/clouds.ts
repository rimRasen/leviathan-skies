import { clamp, type Vec3 } from './math';
import { AREA_HALF, canyonX, noise, terrainHeight } from './terrain';

// Clouds as clusters of balls. The same balls are drawn and decide what hides you, so cover never lies.

export interface Lobe { x: number; y: number; z: number; r: number }
export interface Cloud { x: number; y: number; z: number; r: number; lobes: Lobe[] }

const CELL = 2600;
/** Balls are flattened: this many times wider than tall. */
export const FLAT = 1.6;

function makeClouds(): Cloud[] {
  let seed = 20261226;
  const random = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const out: Cloud[] = [], n = Math.ceil((AREA_HALF + 6000) / CELL);
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    const x = (i + random() * 0.8) * CELL, z = (j + random() * 0.8) * CELL, big = random(), lift = random();
    // Cloudy and clear regions, and open sky where the flight begins.
    if (noise(x / 14000 + 3.1, z / 14000 - 8.4) + (random() - 0.5) * 0.9 < -0.08) continue;
    if (Math.hypot(x - canyonX(0), z) < 2300) continue;
    let ground = 0;
    for (let a = 0; a < 8; a++) ground = Math.max(ground, terrainHeight(x + Math.cos(a * 0.785) * 700, z + Math.sin(a * 0.785) * 700));
    const r = 420 + big * 620, y = Math.max(1350 + lift * 1100, ground + 450 + r * 0.3), lobes: Lobe[] = [];
    const count = 6 + Math.floor(big * 6);
    for (let k = 0; k < count; k++) {
      const a = random() * 6.283, d = Math.sqrt(random()) * r * 0.8, size = r * (0.34 + 0.3 * random()) * (1 - (0.35 * d) / r);
      // Flat underneath, heaped up in the middle.
      lobes.push({ x: x + Math.cos(a) * d, y: y + size / FLAT + random() * r * 0.45 * (1 - d / r), z: z + Math.sin(a) * d * 0.8, r: size });
    }
    out.push({ x, y: y + r * 0.35, z, r: r * 1.25, lobes });
  }
  return out;
}
export const clouds = makeClouds();

// Which clouds could touch each square of the map.
const GRID = 2000, grid = new Map<number, Cloud[]>();
const key = (i: number, j: number): number => (i + 512) * 1024 + j + 512;
for (const c of clouds) {
  for (let i = Math.floor((c.x - c.r) / GRID); i <= Math.floor((c.x + c.r) / GRID); i++) for (let j = Math.floor((c.z - c.r) / GRID); j <= Math.floor((c.z + c.r) / GRID); j++) {
    const k = key(i, j);
    grid.set(k, [...(grid.get(k) ?? []), c]);
  }
}

/** How thick the cloud is here: 0 clear air, 1 deep inside. */
export function cloudAt(p: Vec3): number {
  const near = grid.get(key(Math.floor(p.x / GRID), Math.floor(p.z / GRID)));
  if (!near) return 0;
  let thick = 0;
  for (const c of near) thick = Math.max(thick, thickness(p, c.lobes));
  return thick;
}
/** The same for one group of balls. `size` shrinks them. */
export function thickness(p: Vec3, lobes: Lobe[], size = 1): number {
  let thick = 0;
  for (const l of lobes) {
    const d = Math.hypot(p.x - l.x, (p.y - l.y) * FLAT, p.z - l.z) / (l.r * size);
    if (d < 1) thick = Math.max(thick, clamp((1 - d) * 3, 0, 1));
  }
  return thick;
}
