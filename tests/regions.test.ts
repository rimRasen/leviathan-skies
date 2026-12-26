import { expect, it } from 'vitest';
import { hitsLandmark, wonders } from '../src/sim/landmarks';
import { regionAt, regionName } from '../src/sim/regions';
import { terrainHeight } from '../src/sim/terrain';

it('region shares are sensible and every region lies within 15 km of the start', () => {
  const seen = new Set<string>();
  for (let x = -15000; x <= 15000; x += 500) for (let z = -15000; z <= 15000; z += 500) {
    const r = regionAt(x, z), sum = r.reduce((a, b) => a + b);
    expect(sum).toBeGreaterThanOrEqual(0); expect(sum).toBeLessThanOrEqual(1.000001);
    seen.add(regionName(x, z));
  }
  expect([...seen].sort()).toEqual(['ash', 'autumn', 'desert', 'green', 'snow']);
  expect(regionName(0, 0)).toBe('green');
});
it('each kind of landmark exists, stands on the ground, and is solid', () => {
  const count: Record<string, number> = {};
  for (const w of wonders) {
    count[w.kind] = (count[w.kind] ?? 0) + 1;
    expect(Math.abs(terrainHeight(w.x, w.z) - w.y), w.kind).toBeLessThan(18);
    if (w.kind !== 'wreck' && w.kind !== 'castle') expect(hitsLandmark({ x: w.x, y: w.y + 20, z: w.z }), w.kind).toBe(true);
    if (w.kind === 'wreck') expect(hitsLandmark({ x: w.x, y: w.y + 25, z: w.z }), 'flying through the wreck').toBe(false);
  }
  console.log(JSON.stringify(count));
  for (const k of ['castle', 'lighthouse', 'pagoda', 'dish', 'temple', 'wreck']) expect(count[k], k).toBeGreaterThan(1);
});
