import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultAssist, defaultFeel, defaultFlight } from '../src/data/tuning';
import { loadTuning } from '../src/dev/panel';
import { ChaseCamera } from '../src/render/camera';
import { World } from '../src/sim/world';

afterEach(() => vi.unstubAllGlobals());

function load(reducedMotion: boolean, saved?: object) {
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
  vi.stubGlobal('localStorage', { getItem: () => (saved ? JSON.stringify(saved) : null) });
  const { shake, speedFov, flashes } = loadTuning().feel;
  return { shake, speedFov, flashes };
}

it('starts calmer when the system asks for reduced motion, but a saved choice wins', () => {
  expect(load(false)).toEqual({ shake: 1, speedFov: 1, flashes: true });
  expect(load(true)).toEqual({ shake: 0, speedFov: 0.3, flashes: false });
  expect(load(true, { feel: { shake: 1, speedFov: 1, flashes: true } })).toEqual({ shake: 1, speedFov: 1, flashes: true });
  expect(load(false, { feel: { shake: 0, speedFov: 0, flashes: false } })).toEqual({ shake: 0, speedFov: 0, flashes: false });
});

it('treats full shake in a save from before the setting existed as not chosen', () => {
  expect(load(true, { feel: { shake: 1 } }).shake).toBe(0);
  expect(load(true, { feel: { shake: 0.5 } }).shake).toBe(0.5);
  expect(load(false, { feel: { shake: 1 } }).shake).toBe(1);
});

/** How wide the view is and how far it is knocked off straight ahead, just after a hit. */
function shot(mode: 'chase' | 'cockpit' | 'nose', speed: number, feel: Partial<typeof defaultFeel>) {
  const cam = new PerspectiveCamera(), chase = new ChaseCamera(cam, { ...defaultFeel, ...feel }), jet = new World(defaultFlight, defaultAssist).jet;
  jet.speed = speed; chase.mode = mode;
  chase.kick(1.2);
  chase.update(new Vector3(0, 3000, 0), new Quaternion(), jet, 0, 0, 1.23, 1 / 60, false, null);
  return { fov: cam.fov, off: cam.quaternion.angleTo(new Quaternion()) };
}

it('camera shake and the widening view can be turned off in every view', () => {
  for (const mode of ['chase', 'cockpit', 'nose'] as const) {
    expect(shot(mode, 600, {}).off, mode).toBeGreaterThan(0.002);
    expect(shot(mode, 600, { shake: 0 }).off, mode).toBeLessThan(1e-6);
    expect(shot(mode, 600, {}).fov, mode).toBeGreaterThan(shot(mode, 100, {}).fov + 5);
    expect(shot(mode, 600, { speedFov: 0 }).fov, mode).toBeCloseTo(shot(mode, 100, { speedFov: 0 }).fov);
  }
});
