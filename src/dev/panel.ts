import GUI from 'lil-gui';
import type * as THREE from 'three';
import { calmFeel, defaultAssist, defaultFeel, defaultFlight } from '../data/tuning';
import type { World } from '../sim/world';
import { DEG, forwardOf } from '../sim/math';

const STORE = 'jet-tuning-2';

const wantsCalm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const freshTuning = () => ({ flight: { ...defaultFlight }, assist: { ...defaultAssist }, feel: { ...defaultFeel, ...(wantsCalm() ? calmFeel : {}) } });

export function loadTuning() {
  const all = freshTuning();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    for (const part of ['flight', 'assist', 'feel'] as const) {
      const target = all[part] as Record<string, unknown>;
      for (const [k, v] of Object.entries(saved[part] ?? {})) if (typeof v === typeof target[k]) target[k] = v;
    }
    // Older saves stored full shake for everyone, before there was a setting to choose it.
    if (wantsCalm() && saved.feel?.shake === 1 && saved.feel.speedFov === undefined) all.feel.shake = calmFeel.shake;
    // Older saves had one switch for everything.
    if (saved.feel?.invertPitch === true) all.feel.invertMouse = all.feel.invertKeys = all.feel.invertPad = true;
  } catch { /* damaged save: use the defaults */ }
  return all;
}
type Tuning = ReturnType<typeof loadTuning>;
export const saveTuning = (tuning: Tuning): void => localStorage.setItem(STORE, JSON.stringify(tuning));

/** Sliders for every handling number. Changes apply immediately and are remembered. */
export function createPanel(tuning: Tuning): GUI {
  const gui = new GUI({ title: 'Tuning (O to hide)', width: 330 });
  const defaults = { flight: defaultFlight, assist: defaultAssist, feel: defaultFeel };
  for (const part of ['flight', 'assist', 'feel'] as const) {
    const folder = gui.addFolder({ flight: 'Flight', assist: 'Steering help', feel: 'Controls and camera' }[part]);
    const values = tuning[part] as Record<string, number | boolean | string>;
    for (const [key, base] of Object.entries(defaults[part])) {
      if (typeof base === 'boolean') folder.add(values, key).listen();
      else if (typeof base === 'number') folder.add(values, key, base > 0 ? base / 4 : 0, base * 3);
    }
    if (part === 'assist') folder.close();
  }
  gui.onChange(() => saveTuning(tuning));
  gui.add({ copy: () => navigator.clipboard.writeText(JSON.stringify(tuning, null, 2)) }, 'copy').name('Copy settings');
  gui.add({ reset: () => { gui.reset(); const fresh = freshTuning(); for (const part of ['flight', 'assist', 'feel'] as const) Object.assign(tuning[part], fresh[part]); gui.controllersRecursive().forEach((c) => c.updateDisplay()); localStorage.removeItem(STORE); } }, 'reset').name('Reset to defaults');
  gui.hide();
  return gui;
}

/** Frame times, plus a stopwatch for full turns, for comparing against other games. */
export class Readout {
  private frames: number[] = [];
  private simMs = 0;
  private wait = 0;
  private last = 0;
  private turned = 0;
  private started = 0;
  lastTurn = 0;

  constructor(private el: HTMLElement) {}

  update(frameMs: number, simMs: number, renderer: THREE.WebGLRenderer, world: World): void {
    this.frames.push(frameMs);
    if (this.frames.length > 240) this.frames.shift();
    this.simMs += (simMs - this.simMs) * 0.05;
    this.timeTurn(world);
    if (this.el.hidden || (this.wait += frameMs) < 250) return;
    this.wait = 0;
    const sorted = [...this.frames].sort((a, b) => a - b), jet = world.jet;
    const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    this.el.textContent = [
      `${(1000 / mean).toFixed(0)} fps   ${mean.toFixed(1)} ms, slowest 5% over ${sorted[Math.floor(sorted.length * 0.95)].toFixed(1)} ms`,
      `rules ${this.simMs.toFixed(2)} ms   ${renderer.info.render.calls} draws   ${(renderer.info.render.triangles / 1000).toFixed(0)}k triangles`,
      `nose ${(jet.pitchRate / DEG).toFixed(0)}°/s   speed ${jet.speed.toFixed(0)} m/s   last full turn ${this.lastTurn ? this.lastTurn.toFixed(1) + ' s' : '-'}`,
    ].join('\n');
  }

  private timeTurn(world: World): void {
    const f = forwardOf(world.jet.rot), heading = Math.atan2(f.x, -f.z);
    let d = heading - this.last;
    this.last = heading;
    if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
    // Start again when the turn stops or reverses.
    if (Math.abs(d) < 1e-5 || Math.sign(d) !== Math.sign(this.turned || d) || Math.abs(d) > 1) { this.turned = 0; this.started = world.time; return; }
    this.turned += d;
    if (Math.abs(this.turned) >= 2 * Math.PI) { this.lastTurn = world.time - this.started; this.turned = 0; this.started = world.time; }
  }
}
