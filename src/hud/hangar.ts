import * as THREE from 'three';
import { carried, cleanHangar, jets, paints, type Hangar, type PlayerJet } from '../data/hangar';
import { arms } from '../data/tuning';
import { JetView } from '../render/jet';
import { looks } from '../render/mood';
import { skyReflections } from '../render/models';

const STORE = 'jet-hangar';
const BARS: [string, (j: PlayerJet) => number][] = [['Turning', (j) => (j.turn - 0.6) / 0.65], ['Speed', (j) => (j.speed - 0.6) / 0.55], ['Toughness', (j) => j.armour / 1.8], ['Air missiles', (j) => j.air / 2], ['Ground missiles', (j) => j.ground / 2]];

/** The hangar on the start menu: pick a jet, its paint and two special missiles, and see it turn. */
export class HangarMenu {
  readonly choice: Hangar;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 2, 1, 200);
  private view: JetView | null = null;
  private wide = 0; private high = 0;

  constructor(private root: HTMLElement, private changed: () => void, private rivals: ReadonlySet<string> = new Set()) {
    let saved: Partial<Hangar> | null = null;
    try { saved = JSON.parse(localStorage.getItem(STORE) ?? 'null'); } catch { /* damaged save: use the defaults */ }
    this.choice = cleanHangar(saved);
    const canvas = root.querySelector('canvas')!;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.scene.environment = skyReflections(this.renderer, looks.noon); this.scene.environmentIntensity = 0.7;
    const sun = new THREE.DirectionalLight(0xfff1da, 4), rim = new THREE.DirectionalLight(0x8fd0ff, 2);
    sun.position.set(12, 20, 14); rim.position.set(-10, 4, -14);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 5, far: 50 });
    this.scene.add(sun, rim, new THREE.HemisphereLight(0xcfe4ff, 0x6b6a55, 0.7));
    this.camera.position.set(0, 7, 27); this.camera.lookAt(0, 0, 0);
    root.querySelectorAll('select').forEach((s, i) => s.addEventListener('change', () => {
      const v = Number(s.value), l = this.choice.loadout;
      if (i === 2) this.choice.paint = v;
      else { if (l[1 - i] === v) l[1 - i] = l[i]; l[i] = v; } // picking the other slot's type swaps them
      s.blur();
      this.show();
    }));
    this.show();
  }

  /** Jet picked: comes with its usual missiles, which can then be changed. */
  private pick(n: number): void { this.choice.jet = n; this.choice.loadout = [...jets[n].loadout]; this.show(); }

  private show(): void {
    const { choice, root } = this, j = jets[choice.jet], $ = (s: string): HTMLElement => root.querySelector(s)!;
    localStorage.setItem(STORE, JSON.stringify(choice));
    $('.jets').replaceChildren(...jets.map((o, i) => {
      const b = document.createElement('button');
      const role = document.createElement('small'); role.textContent = o.role; b.append(o.name, role); b.setAttribute('aria-pressed', String(i === choice.jet));
      b.onclick = () => this.pick(i);
      return b;
    }));
    $('.about').textContent = j.about;
    $('.bars').replaceChildren(...BARS.flatMap(([name, value]) => {
      const label = document.createElement('span'), bar = document.createElement('i'), v = Math.round(Math.min(1, value(j)) * 100);
      label.textContent = name; bar.style.setProperty('--v', `${v}%`); bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `${v} out of 100`);
      return [label, bar];
    }));
    const selects = root.querySelectorAll('select');
    for (const slot of [0, 1]) {
      selects[slot].replaceChildren(...arms.map((a, i) => new Option(`${a.label} (${carried(j, i + 1)})`, String(i + 1))));
      selects[slot].value = String(choice.loadout[slot]);
    }
    this.showPaints();
    if (this.view) { this.scene.remove(this.view.group); this.view.dispose(); }
    this.view = new JetView(paints[choice.paint].colour, j.id, true);
    this.scene.add(this.view.group);
    this.changed();
  }

  /** Paints of rivals you have not shot down yet are listed, but locked. */
  showPaints(): void {
    const select = this.root.querySelectorAll('select')[2];
    select.replaceChildren(...paints.map((p, i) => {
      const locked = !!p.rival && !this.rivals.has(p.rival), o = new Option(locked ? `${p.name} (locked)` : p.name, String(i));
      o.disabled = locked;
      return o;
    }));
    select.value = String(this.choice.paint);
  }

  draw(time: number): void {
    const canvas = this.renderer.domElement, w = canvas.clientWidth, h = canvas.clientHeight;
    if (!this.view || !w) return;
    if (this.wide !== w || this.high !== h) { this.wide = w; this.high = h; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    this.view.idle();
    this.view.group.rotation.set(0.12, time * 0.35 + 2.4, 0);
    this.renderer.render(this.scene, this.camera);
  }
}
