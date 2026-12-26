import { clamp, smoothstep } from './math';
import { noise } from './noise';

// The world's regions. They change how places look and what stands there, never the rules of a fight.

export type Region = 'green' | 'autumn' | 'snow' | 'desert' | 'ash';
export const REGIONS: Region[] = ['autumn', 'snow', 'desert', 'ash']; // the order of the four shares; the rest is green
export const REGION_NAMES: Record<Region, string> = { green: 'Heartland', autumn: 'Emberwood', snow: 'White Reach', desert: 'Red Waste', ash: 'Cinderlands' };

export const CENTRES: [Region, number, number][] = [
  ['green', 0, 1500], ['green', -5000, -26000], ['green', 19000, 14000], ['green', -27000, -12000],
  ['autumn', -10500, -7500], ['autumn', 25000, -22000], ['autumn', -14000, 21000],
  ['snow', 17000, -5000], ['snow', 11500, 4500], ['snow', -25000, -28000], ['snow', 23000, 27000],
  ['desert', -18500, 6500], ['desert', 5000, 20000],
  ['ash', 9000, -16500], ['ash', -29000, 24000],
];
/** Bent borders, so no edge is a straight line. */
const bentX = (x: number, z: number): number => x + noise(x / 3900 + 5, z / 3900) * 2300 + noise(x / 1100, z / 1100 + 9) * 500;
const bentZ = (x: number, z: number): number => z + noise(x / 3900, z / 3900 - 8) * 2300 + noise(x / 1100 - 4, z / 1100) * 500;
/** Which region a place is in, and how deep inside it: about twice the metres to the border. */
export function border(x: number, z: number, out: { kind: string; inside: number }): void {
  const X = bentX(x, z), Z = bentZ(x, z);
  let near = Infinity, other = Infinity, kind = '';
  for (let i = 0; i < CENTRES.length; i++) {
    const c = CENTRES[i], d = Math.sqrt((X - c[1]) ** 2 + (Z - c[2]) ** 2);
    if (d < near) { if (c[0] !== kind) other = near; near = d; kind = c[0]; }
    else if (c[0] !== kind && d < other) other = d;
  }
  out.kind = kind; out.inside = other - near;
}
/** Shares of autumn, snow, desert and ash at a place, 0..1. What is missing to 1 is green. */
export function regionAt(x: number, z: number, out: number[] = [0, 0, 0, 0]): number[] {
  const X = bentX(x, z), Z = bentZ(x, z);
  let near = Infinity, total = 0;
  for (const c of CENTRES) near = Math.min(near, Math.hypot(X - c[1], Z - c[2]));
  out[0] = out[1] = out[2] = out[3] = 0;
  for (const [kind, a, b] of CENTRES) {
    const w = Math.exp((near - Math.hypot(X - a, Z - b)) / 420), i = REGIONS.indexOf(kind);
    total += w; if (i >= 0) out[i] += w;
  }
  for (let i = 0; i < 4; i++) out[i] /= total;
  return out;
}
export function regionName(x: number, z: number): Region {
  const r = regionAt(x, z), most = Math.max(...r);
  return most > 0.5 ? REGIONS[r.indexOf(most)] : 'green';
}
/** How much of the usual growth the soil allows. */
export const fertile = (r: number[]): number => clamp(1 - smoothstep(0.15, 0.6, r[2]) - r[3] * 0.55, 0, 1);
