// For checking the scenery from the browser console: const l = await import('/src/dev/look.ts'); await l.look('peaks', 4)
import { rocks, wonders, type WonderKind } from '../sim/landmarks';
import { forestAt } from '../render/landcover';
import { regionName } from '../sim/regions';
import { canyonX, terrainHeight } from '../sim/terrain';

/* eslint-disable @typescript-eslint/no-explicit-any */
const game = (): any => (window as any).game;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const errors: string[] = [];
const report = console.error; console.error = (...a: unknown[]) => { errors.push(a.join(' ').slice(0, 400)); report(...a); };

/** Highest and other telling places, found once. */
function find(score: (x: number, z: number, h: number) => number): [number, number] {
  let best = -Infinity, at: [number, number] = [0, 0];
  for (let z = -24000; z <= 24000; z += 600) for (let x = -24000; x <= 24000; x += 600) { const s = score(x, z, terrainHeight(x, z)); if (s > best) { best = s; at = [x, z]; } }
  return at;
}
const over = (x: number, z: number, up = 70): { x: number; y: number; z: number; turn: number; tilt: number } => ({ x, y: Math.max(0, terrainHeight(x, z), terrainHeight(x, z - 300)) + up, z, turn: 0.2, tilt: -0.05 });
const views: Record<string, () => { x: number; y: number; z: number; turn: number; tilt: number }> = {
  peaks: () => { const [x, z] = find((_x, _z, h) => h); return { x: x - 3500, y: terrainHeight(x, z) - 150, z: z + 3500, turn: 0.78, tilt: -0.1 }; },
  low: () => { const [x, z] = find((_x, _z, h) => h); const px = x - 1500, pz = z + 1500; return { x: px, y: terrainHeight(px, pz) + 130, z: pz, turn: 0.78, tilt: 0.05 }; },
  coast: () => { const [x, z] = find((a, b, h) => { let wet = h < -15 ? 2 : 0; for (let k = 0; k < 8; k++) if (terrainHeight(a + Math.cos(k * 0.785) * 900, b + Math.sin(k * 0.785) * 900) < -5) wet++; return (Math.abs(a - canyonX(b)) < 2500 ? -9 : wet) + (terrainHeight(a + 2600, b - 2600) > 40 ? 3 : 0); }); return { x, y: 260, z, turn: 0.78, tilt: -0.08 }; },
  plain: () => ({ x: 27000, y: 480, z: 4500, turn: -0.9, tilt: -0.12 }),
  canyon: () => ({ x: canyonX(2600), y: 170, z: 2600, turn: Math.atan2(canyonX(2000) - canyonX(2600), 600), tilt: 0 }),
  arch: () => { const r = rocks.filter((k) => k.kind === 'arch')[1], d = 420; return { x: r.x + Math.sin(r.turn) * d, y: r.y + 70, z: r.z + Math.cos(r.turn) * d, turn: -r.turn, tilt: 0 }; },
  ...Object.fromEntries((['castle', 'lighthouse', 'pagoda', 'dish', 'temple', 'wreck'] as WonderKind[]).map((kind) => [kind, () => {
    const w = wonders.find((o) => o.kind === kind)!, d = kind === 'wreck' ? 420 : kind === 'temple' ? 330 : 190, turn = 0.5, x = w.x - Math.sin(turn) * d, z = w.z + Math.cos(turn) * d;
    return { x, y: Math.max(w.y + 45, terrainHeight(x, z) + 25), z, turn, tilt: -0.06 };
  }])),
  autumn: () => over(-11500, -6000, 130), snow: () => over(9500, 6500, 130), desert: () => over(-17500, 5000), ash: () => over(9000, -16000), savanna: () => over(-9500, 3500),
  forest: () => { const [x, z] = find((a, b, h) => h > 40 && h < 300 && Math.hypot(a, b) < 12000 && regionName(a, b) === 'green' && Math.abs(a - canyonX(b)) > 2000 ? forestAt(a, b) + forestAt(a, b - 400) : -1); return over(x, z, 38); },
  volcano: () => ({ x: 9000 - 5200, y: 1500, z: -16500 + 5200, turn: 0.785, tilt: -0.06 }), crater: () => ({ x: 9000, y: 2500, z: -16500 + 1500, turn: 0, tilt: -0.55 }),
  dunes: () => { const [x, z] = find((a, b, h) => (h > 60 && h < 170 && regionName(a, b) === 'desert' && Math.hypot(a + 18500, b - 6500) < 4500 ? -Math.max(...[0, 1, 2, 3, 4, 5].map((k) => Math.abs(terrainHeight(a + k * 300, b - k * 300) - h))) : -999)); return over(x, z, 60); },
  mesa: () => { const [x, z] = find((a, b, h) => (regionName(a, b) === 'desert' && Math.hypot(a + 18500, b - 6500) < 7000 && h < 260 ? terrainHeight(a + 800, b - 2000) + terrainHeight(a - 300, b - 2500) - 2 * h : -999)); return over(x, z, 120); },
  towers: () => { const [x, z] = find((a, b, h) => (regionName(a, b) === 'autumn' && Math.hypot(a + 10500, b + 7500) < 7500 && h < 300 ? [1, 2, 3, 4, 5, 6].reduce((n, k) => n + Math.max(0, terrainHeight(a + k * 60, b - k * 250) - h - 60), 0) : -999)); return over(x, z, 90); },
  glacier: () => { const [x, z] = find((a, b, h) => (regionName(a, b) === 'snow' && a > 9000 && Math.abs(b) < 9000 && h > 250 && h < 800 ? Math.min(terrainHeight(a + 1200, b - 600), terrainHeight(a - 1200, b - 600)) - Math.max(h, terrainHeight(a, b - 700), terrainHeight(a, b - 1400)) : -9999)); return over(x, z, 130); },
  start: () => ({ x: 0, y: 1100, z: 6000, turn: 0, tilt: -0.08 }),
};
/** Puts the jet somewhere, in mission n (0-3) or Survival (4), waits for the ground and pauses. Returns milliseconds to draw one frame. */
export async function look(view: string | { x: number; y: number; z: number; turn: number; tilt: number }, mission = 4, nose = true): Promise<unknown> {
  Storage.prototype.setItem = () => undefined; // leaves the player's saved settings alone
  for (let i = 0; !game(); i++) { if (i > 100) return { failed: 'the game did not load', errors }; await wait(200); }
  const g = game(), w0 = g.world;
  g.start(g.missions[mission] ?? null);
  for (let i = 0; i < 3 && g.tuning.feel.view !== (nose ? 'nose' : 'chase'); i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV', bubbles: true })), document.body.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV', bubbles: true }));
  void w0;
  const v = typeof view === 'string' ? views[view]() : view, w = g.world, c = Math.cos(v.turn / 2), s = -Math.sin(v.turn / 2), a = Math.sin(v.tilt / 2), b = Math.cos(v.tilt / 2);
  const place = (): void => {
    const p = { x: v.x, y: v.y, z: v.z };
    w.jet.pos = p; w.player.prevPos = p; w.jet.speed = 150;
    w.jet.rot = { x: c * a, y: s * b, z: -s * a, w: c * b };
    w.jet.path = { x: Math.sin(v.turn) * Math.cos(v.tilt), y: Math.sin(v.tilt), z: -Math.cos(v.turn) * Math.cos(v.tilt) };
  };
  for (let i = 0; i < 25; i++) { place(); await wait(60); }
  g.setPaused(true); document.getElementById('menu')!.hidden = true;
  for (let i = 0; i < 40 && g.terrain.pending; i++) await wait(100);
  await wait(300);
  return { at: [v.x, v.y, v.z].map(Math.round), ms: cost(), errors };
}
export function cost(): number {
  const r = game().renderer, gl = r.getContext(), px = new Uint8Array(4), ms: number[] = [];
  const sync = (): void => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  for (let i = 0; i < 21; i++) { sync(); const t = performance.now(); r.render(game().scene, game().camera); sync(); ms.push(performance.now() - t); }
  return +ms.sort((x, y) => x - y)[10].toFixed(1);
}
/** What each part of the scene costs: milliseconds saved by hiding it. */
export function costs(): Record<string, number> {
  const all = cost(), out: Record<string, number> = { all };
  game().scene.children.forEach((c: any, i: number) => { if (!c.visible || c.isLight) return; c.visible = false; const saved = +(all - cost()).toFixed(1); c.visible = true; if (saved > 0.3) out[`${i} ${c.type} x${c.children.length} ${c.material?.type ?? c.children[0]?.material?.type ?? ''}`] = saved; });
  return out;
}
