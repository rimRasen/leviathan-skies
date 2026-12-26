import { expect, it } from 'vitest';
import { bridges, hitsLandmark, turbines } from '../src/sim/landmarks';
import { vec } from '../src/sim/math';
import { terrainHeight, underground } from '../src/sim/terrain';

it('you can fly under and over a bridge, but not through it', () => {
  for (const b of bridges) {
    expect(hitsLandmark(vec(b.x, b.y - 2, b.z))).toBe(true);
    expect(hitsLandmark(vec(b.x, b.y - 100, b.z))).toBe(false);
    expect(hitsLandmark(vec(b.x, b.y + 30, b.z))).toBe(false);
    const c = Math.cos(b.turn), s = Math.sin(b.turn);
    for (const side of [-1, 1]) {
      const x = b.x + side * 275 * c, z = b.z - side * 275 * s;
      expect(terrainHeight(x, z), `end of the bridge at ${b.z} rests on land`).toBeGreaterThan(b.y - 60);
      expect(hitsLandmark(vec(b.x + side * 165 * c + 12.6 * s, b.y + 20, b.z - side * 165 * s + 12.6 * c))).toBe(true); // tower leg
    }
  }
});
it('turbines are solid', () => {
  expect(turbines.length).toBeGreaterThan(20);
  for (const t of turbines) { expect(hitsLandmark(vec(t.x, t.y + 40, t.z))).toBe(true); expect(hitsLandmark(vec(t.x + 60, t.y + 40, t.z))).toBe(false); }
});
it('the quick ground check agrees with the real ground', () => {
  for (let i = 0; i < 6000; i++) {
    const x = ((i * 7919) % 60000) - 30000, z = ((i * 104729) % 60000) - 30000, h = terrainHeight(x, z);
    expect(underground(x, h - 0.5, z), `${x}, ${z}`).toBe(true);
    expect(underground(x, h + 0.5, z)).toBe(false);
  }
});
