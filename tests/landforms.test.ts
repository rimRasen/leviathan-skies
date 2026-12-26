import { expect, it } from 'vitest';
import { regionName } from '../src/sim/regions';
import { terrainHeight, underground, VOLCANOES } from '../src/sim/terrain';

it('the quick underground check always agrees with the real land', () => {
  let wrong = 0, s = 12345;
  const random = (): number => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 60000; i++) {
    const x = (random() - 0.5) * 58000, z = (random() - 0.5) * 58000, h = terrainHeight(x, z);
    if (!underground(x, h - 0.5, z) || underground(x, h + 0.5, z)) wrong++;
  }
  expect(wrong).toBe(0);
});

it('volcanoes stand in the Cinderlands, with a crater, below the flagship', () => {
  for (const [x, z, reach, , rim] of VOLCANOES) {
    expect(regionName(x, z)).toBe('ash');
    expect(terrainHeight(x + rim, z)).toBeGreaterThan(terrainHeight(x, z) + rim * 0.3);
    expect(terrainHeight(x + rim, z)).toBeGreaterThan(terrainHeight(x + reach, z) + 80);
  }
  const [x, z] = VOLCANOES[0];
  for (let a = 0; a < 6.28; a += 0.1) for (const r of [430, 2500, 5200]) expect(terrainHeight(x + Math.cos(a) * r, z + Math.sin(a) * r)).toBeLessThan(2450);
});

it('the land has no sudden jumps', () => {
  // Over one metre even the steepest cliff rises by a few metres; a tear would show as far more.
  let worst = 0, at = '';
  for (let x = -29000; x < 29000; x += 97) for (const z of [-20011, -16500, -9500, -7000, -3000, 4600, 6500, 12000, 20000]) {
    const d = Math.abs(terrainHeight(x + 1, z) - terrainHeight(x, z));
    if (d > worst) { worst = d; at = `${x},${z} ${regionName(x, z)}`; }
  }
  console.log('STEEPEST', worst.toFixed(1), at);
  expect(worst).toBeLessThan(14);
});
