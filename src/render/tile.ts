import { terrainHeight } from '../sim/terrain';
import { farmAt, forestAt } from './landcover';

export const CELLS = 48;
export interface Ask { key: string; x: number; z: number; size: number }
export interface Shape { key: string; pos: Float32Array<ArrayBuffer>; cover: Float32Array<ArrayBuffer> }

/** Corner points of one square of ground, and what grows there. Runs in a background thread. */
export function shapeTile({ key, x: X, z: Z, size }: Ask): Shape {
  const n = CELLS + 1, step = size / CELLS, half = size / 2, count = n * n + 4 * n;
  const pos = new Float32Array(count * 3), cover = new Float32Array(count * 2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = j * n + i, x = i * step - half, z = j * step - half;
    pos.set([x, terrainHeight(X + x, Z + z), z], v * 3);
    cover.set([forestAt(X + x, Z + z), farmAt(X + x, Z + z)], v * 2);
  }
  // Skirts hang down from the edges and hide gaps between detail levels.
  const drop = step * 1.5 + 10;
  for (let e = 0; e < 4; e++) for (let i = 0; i < n; i++) {
    const from = [i, CELLS * n + i, i * n, i * n + CELLS][e], to = n * n + e * n + i;
    for (let a = 0; a < 3; a++) pos[to * 3 + a] = pos[from * 3 + a];
    for (let a = 0; a < 2; a++) cover[to * 2 + a] = cover[from * 2 + a];
    pos[to * 3 + 1] -= drop;
  }
  return { key, pos, cover };
}
