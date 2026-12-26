import { lerp } from './math';

/** A whole random number for each square of a grid. */
export function hash(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
const GRAD_X = Array.from({ length: 16 }, (_, i) => Math.cos((i / 16) * Math.PI * 2));
const GRAD_Z = Array.from({ length: 16 }, (_, i) => Math.sin((i / 16) * Math.PI * 2));

/** Smooth random hills, about -1..1. */
export function noise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const g = (cx: number, cz: number): number => {
    const h = hash(ix + cx, iz + cz) & 15;
    return GRAD_X[h] * (fx - cx) + GRAD_Z[h] * (fz - cz);
  };
  return lerp(lerp(g(0, 0), g(1, 0), u), lerp(g(0, 1), g(1, 1), u), v) * 1.5;
}
