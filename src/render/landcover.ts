import { clamp, smoothstep } from '../sim/math';
import { fertile, regionAt } from '../sim/regions';
import { noise } from '../sim/terrain';

// What grows where. The ground's colours and the trees both ask here, so forests sit on forest floor.

const share = [0, 0, 0, 0];
/** 0 open land, 1 dense forest. */
export const forestAt = (x: number, z: number): number =>
{
  const r = regionAt(x, z, share); // autumn and snow country is woodland first
  return smoothstep(0.02, 0.3, noise(x / 2700 + 9.1, z / 2700 - 4.4) + 0.45 * noise(x / 620, z / 620 + 7) + r[0] * 0.24 + r[1] * 0.1) * fertile(r);
};
/** 0 wild, 1 farmland. Farms avoid forest. */
export const farmAt = (x: number, z: number): number =>
  clamp(smoothstep(0.05, 0.2, noise(x / 6100 - 2.7, z / 6100 + 12.2)) - forestAt(x, z) * 1.5 - (1 - fertile(regionAt(x, z, share))) * 2 - share[1] * 0.9 - share[0] * 0.3, 0, 1);
