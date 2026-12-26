import { expect, it } from 'vitest';
import { cloudAt, clouds } from '../src/sim/clouds';
import { terrainHeight } from '../src/sim/terrain';

it('clouds are solid cover inside, clear outside, and above the ground', () => {
  expect(clouds.length).toBeGreaterThan(80);
  expect(clouds.length).toBeLessThan(600);
  for (const c of clouds) {
    expect(cloudAt(c.lobes[0])).toBe(1);
    expect(cloudAt({ x: c.x, y: 300, z: c.z })).toBe(0);
    for (const l of c.lobes) expect(l.y).toBeGreaterThan(terrainHeight(l.x, l.z));
  }
});
