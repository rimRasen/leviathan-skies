import type { Vec3 } from './math';
import { regionAt } from './regions';
import { AREA_HALF, canyonX, noise, terrainHeight } from './terrain';

// Things tall enough to fly into. The same list is drawn (render/towns.ts) and crashed into.

/** `turn`: about the vertical axis, as Three.js counts it. */
export interface Landmark { x: number; y: number; z: number; turn: number }
const DECK = 215, TOWERS = 165;

export const bridges: Landmark[] = [-3400, -9300, 5200, 12600].map((z) => ({ x: canyonX(z), y: DECK, z, turn: Math.atan((canyonX(z + 5) - canyonX(z - 5)) / 10) }));

/** Rows of wind turbines along open hills. All face the same wind. */
export const turbines: Landmark[] = [];
{
  let seed = 4242;
  const random = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let farms = 0, tries = 0; farms < 9 && tries < 900; tries++) {
    const x = (random() - 0.5) * 2 * (AREA_HALF - 5000), z = (random() - 0.5) * 2 * (AREA_HALF - 5000), a = random() * 6.283;
    const row = Array.from({ length: 6 }, (_, i) => { const px = x + Math.cos(a) * (i - 2.5) * 270, pz = z + Math.sin(a) * (i - 2.5) * 270; return { x: px, y: terrainHeight(px, pz), z: pz, turn: 0.6 }; });
    if (row.some((t) => t.y < 180 || t.y > 780 || Math.abs(t.x - canyonX(t.z)) < 1200) || noise(x / 900, z / 900) < 0) continue;
    if (Math.max(...row.map((t) => Math.abs(terrainHeight(t.x + 30, t.z) - t.y))) > 14) continue;
    turbines.push(...row); farms++;
  }
}

export type RockKind = 'crag' | 'crag2' | 'spire' | 'mesa' | 'arch';
export interface Rock extends Landmark { kind: RockKind; size: number; lean: number }
/** Sculpted rock formations (art/rocks.py), where such rock would stand: crags on steep high ground,
 *  spires along the canyon and in shallow water, mesas and arches in dry open country. */
export const rocks: Rock[] = [];
const CELL = 600, grid = new Map<string, Rock[]>();
{
  let seed = 90125;
  const random = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const anywhere = (): number => (random() - 0.5) * 2 * (AREA_HALF + 4000);
  const put = (kind: RockKind, x: number, z: number, size: number, sink = 0, lean = 0): void => {
    if (bridges.some((b) => Math.hypot(b.x - x, b.z - z) < 480)) return;
    rocks.push({ kind, x, y: terrainHeight(x, z) - sink * size, z, turn: random() * 6.283, size, lean });
  };
  const steep = (x: number, z: number, h: number): number => Math.hypot(terrainHeight(x + 25, z) - h, terrainHeight(x, z + 25) - h) / 25;
  for (let i = 0, n = 0; i < 60000 && n < 6500; i++) {
    const x = anywhere(), z = anywhere(), h = terrainHeight(x, z);
    if (h < 650 || Math.abs(x - canyonX(z)) < 700) continue;
    const s = steep(x, z, h);
    if (s < 0.5 || s > 2.4 || noise(x / 700, z / 700) < -0.2) continue;
    put(random() < 0.5 ? 'crag' : 'crag2', x, z, 0.7 + random() ** 2 * 1.7, 2, (random() - 0.5) * 0.35); n++;
  }
  for (let i = 0; i < 900; i++) {
    const z = anywhere(), side = random() < 0.5 ? -1 : 1, x = canyonX(z) + side * (300 + random() * 260);
    if (noise(z / 900, side * 3.3) > 0.12) put('spire', x, z, 0.45 + random() * 0.65, 6);
  }
  for (let i = 0, n = 0; i < 9000 && n < 90; i++) {
    const x = anywhere(), z = anywhere(), h = terrainHeight(x, z);
    if (h < -2 && h > -30 && Math.abs(x - canyonX(z)) > 1500) { put('spire', x, z, 0.5 + random() * 0.8, 4); n++; }
  }
  const far = (x: number, z: number, d: number): boolean => rocks.every((r) => (r.kind !== 'mesa' && r.kind !== 'arch') || Math.hypot(r.x - x, r.z - z) > d);
  for (let i = 0, n = 0; i < 16000 && n < 40; i++) {
    const x = anywhere(), z = anywhere(), h = terrainHeight(x, z);
    if (h < 60 || h > 620 || steep(x, z, h) > 0.2 || Math.abs(x - canyonX(z)) < 1100 || Math.hypot(x, z) < 2500 || regionAt(x, z)[2] < 0.4 || !far(x, z, 900)) continue;
    put(n % 3 === 2 ? 'arch' : 'mesa', x, z, n % 3 === 2 ? 1 + random() * 0.5 : 0.7 + random() * 0.9, 6); n++;
  }
  for (const r of rocks) { const k = `${Math.round(r.x / CELL)},${Math.round(r.z / CELL)}`; let list = grid.get(k); if (!list) grid.set(k, (list = [])); list.push(r); }
}

export type WonderKind = 'castle' | 'lighthouse' | 'pagoda' | 'dish' | 'temple' | 'wreck';
export interface Wonder extends Landmark { kind: WonderKind }
/** One kind of big landmark for each region (models: art/wonders.py), so you can tell where you are. */
export const wonders: Wonder[] = [];
{
  let seed = 60606;
  const random = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const place = (kind: WonderKind, count: number, flat: number, reach: number, fits: (r: number[], h: number, around: number[]) => boolean): void => {
    for (let i = 0, n = 0; i < 9000 && n < count; i++) {
      // The first two of each stand within reach of the start, the rest anywhere.
      const half = n < 2 ? 15000 : AREA_HALF - 1500, x = (random() - 0.5) * 2 * half, z = (random() - 0.5) * 2 * half, h = terrainHeight(x, z);
      if (h < 3 || h > 700 || Math.abs(x - canyonX(z)) < 900 || Math.hypot(x, z) < 1500) continue;
      const near = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => terrainHeight(x + Math.cos(k * 0.785) * reach, z + Math.sin(k * 0.785) * reach));
      if (Math.max(...near.map((v) => Math.abs(v - h))) > flat) continue;
      if (!fits(regionAt(x, z), h, [0, 1, 2, 3, 4, 5, 6, 7].map((k) => terrainHeight(x + Math.cos(k * 0.785) * 260, z + Math.sin(k * 0.785) * 260)))) continue;
      if (wonders.some((w) => Math.hypot(w.x - x, w.z - z) < 2600) || rocks.some((r) => Math.hypot(r.x - x, r.z - z) < reach + 160 * r.size) || turbines.some((t) => Math.hypot(t.x - x, t.z - z) < 400)) continue;
      wonders.push({ kind, x, y: Math.min(h, ...near) + 1, z, turn: random() * 6.283 }); n++;
    }
  };
  const green = (r: number[]): number => 1 - r[0] - r[1] - r[2] - r[3];
  place('castle', 5, 14, 55, (r, h, a) => green(r) > 0.6 && h > 60 && a.filter((v) => v < h - 4).length > 5); // on a hilltop
  place('lighthouse', 6, 9, 20, (r, h, a) => r[2] < 0.5 && r[3] < 0.5 && h < 24 && a.filter((v) => v < -1).length > 1);
  place('pagoda', 6, 9, 22, (r, h) => r[0] > 0.6 && h > 25);
  place('dish', 5, 8, 30, (r, h) => r[1] > 0.6 && h > 20);
  place('temple', 5, 13, 90, (r, h) => r[2] > 0.75 && h > 15);
  place('wreck', 4, 16, 130, (r, h) => r[3] > 0.7 && h > 10);
}
/** Solid parts as upright drums: x, z, radius, height. The wreck's ribs are left open on purpose. */
const DRUMS: Record<WonderKind, number[][]> = {
  castle: [[-6, -4, 13, 50], [-46, -34, 8, 26], [40, -42, 8, 26], [4, 50, 8, 18], [-48, 34, 8, 24]], lighthouse: [[0, 0, 4.5, 44]], pagoda: [[0, 0, 9, 46]], dish: [[0, 0, 11, 30]],
  temple: [[0, 0, 66, 18], [0, 0, 48, 38], [0, 0, 24, 58], [0, 0, 10, 72]], wreck: [],
};

/** Rough solid shapes, a little smaller than they look, so near misses stay misses. */
function insideRock(r: Rock, p: Vec3): boolean {
  const c = Math.cos(r.turn), s = Math.sin(r.turn), dx = (p.x - r.x) / r.size, dz = (p.z - r.z) / r.size, x = dx * c - dz * s, y = (p.y - r.y) / r.size, z = dx * s + dz * c, flat = Math.hypot(x, z);
  if (r.kind === 'mesa') return y < 172 && (x / (130 - y * 0.2)) ** 2 + (z / (102 - y * 0.18)) ** 2 < 0.8;
  if (r.kind === 'spire') return y < 96 && flat < (y < 32 ? 12 : 8);
  if (r.kind === 'arch') return Math.abs(z) < 14 && ((Math.abs(Math.abs(x) - 76) < 17 && y < 75) || (y > 40 && Math.abs(Math.hypot(x, y - 58) - 62) < 11));
  return y < 28 && (x / 34) ** 2 + (z / 17) ** 2 < 0.8 - y * 0.02;
}

export function hitsLandmark(p: Vec3): boolean {
  const gx = Math.round(p.x / CELL), gz = Math.round(p.z / CELL);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const r of grid.get(`${gx + i},${gz + j}`) ?? []) if (insideRock(r, p)) return true;
  for (const b of bridges) {
    if (Math.abs(p.z - b.z) > 400 || Math.abs(p.x - b.x) > 400) continue;
    const c = Math.cos(b.turn), s = Math.sin(b.turn), dx = p.x - b.x, dz = p.z - b.z, along = dx * c - dz * s, across = Math.abs(dx * s + dz * c), up = p.y - b.y;
    if (Math.abs(along) < 320 && across < 14 && up > -8 && up < 4) return true;
    if (Math.abs(Math.abs(along) - TOWERS) < 7 && across < 18 && up < 75 && (across > 7 || Math.abs(up - 34) < 6 || Math.abs(up - 66) < 6 || up < -150)) return true;
  }
  for (const w of wonders) {
    if (Math.abs(p.x - w.x) > 260 || Math.abs(p.z - w.z) > 260 || p.y > w.y + 90) continue;
    const c = Math.cos(w.turn), s = Math.sin(w.turn), dx = p.x - w.x, dz = p.z - w.z, x = dx * c - dz * s, z = dx * s + dz * c, y = p.y - w.y;
    if (DRUMS[w.kind].some(([a, b, r, h]) => y < h && (x - a) ** 2 + (z - b) ** 2 < r * r)) return true;
    if (w.kind === 'dish' && y > 30 && y < 66 && Math.hypot(x, y - 45, z) < 24) return true;
    if (w.kind === 'wreck' && Math.abs(z) < 190) { const wide = 46 * Math.sin((Math.PI * ((z + 190) / 27 + 1.6)) / 17) ** 0.55, rim = Math.hypot(x / wide, (y + 4) / (wide * 1.45)); if (rim > 0.92 && rim < 1.01 && Math.abs((((z + 190) % 27) + 13.5) % 27 - 13.5) < 2.5) return true; }
  }
  for (const t of turbines) {
    const dx = p.x - t.x, dz = p.z - t.z, d = dx * dx + dz * dz;
    if (d > 2500 || p.y > t.y + 125) continue;
    const c = Math.cos(t.turn), s = Math.sin(t.turn), front = dx * s + dz * c;
    if ((d < 25 && p.y < t.y + 86) || (Math.abs(front + 5) < 3 && d - front * front + (p.y - t.y - 83) ** 2 < 1500)) return true;
  }
  return false;
}
