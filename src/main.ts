import * as THREE from 'three';
import { SUN, shared } from './render/atmosphere';
import { REGION_NAMES } from './sim/regions';
import { looks, setAir, skyNames, Storm } from './render/mood';
import { CloudView } from './render/sprites';
import { cloudAt, clouds } from './sim/clouds';
import { Readout, createPanel, loadTuning, saveTuning } from './dev/panel';
import { Sound } from './audio/sound';
import { Hud } from './hud/hud';
import { HangarMenu } from './hud/hangar';
import { jets, paints } from './data/hangar';
import { Input, type Action } from './input/input';
import { ChaseCamera } from './render/camera';
import { CombatView } from './render/effects';
import { JetView, Streaks } from './render/jet';
import { Backdrop, Trees } from './render/scenery';
import { RingView } from './render/rings';
import { Plumes } from './render/plume';
import { hasModel, loadModel, loadModels, skyReflections } from './render/models';
import { leviathans } from './data/leviathans';
import { Cockpit } from './render/cockpit';
import { Rocks } from './render/rocks';
import { Towns } from './render/towns';
import { Glow } from './render/post';
import { LandMap } from './render/landmap';
import { Terrain } from './render/terrain';
import { FixedLoop } from './sim/loop';
import { lerpVec, slerpQuat } from './sim/math';
import { stormRules, defaultWeapons, levels, waves, type LevelName } from './data/tuning';
import { missions, training, missedRing, scoring, type Rank, type Sky } from './data/missions';
import { rightOf } from './sim/math';
import { STEP, World } from './sim/world';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view'), menu = $('menu'), perf = $('perf');

const tuning = loadTuning();
const world = new World(tuning.flight, tuning.assist, defaultWeapons, waves, true);
const loop = new FixedLoop(STEP);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', reversedDepthBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 1, 60000);
const haze = scene.fog = new THREE.Fog(0xffffff, 0, 1), sunDirection = SUN; // see atmosphere.ts
const sun = new THREE.DirectionalLight(0xfff0d6, 3.5);
const soft = new THREE.HemisphereLight(0xcfe4ff, 0x6b6a55, 1.25);
scene.add(sun, soft);

await loadModels((share) => { $('loading').style.setProperty('--done', `${share * 100}%`); });
const glow = new Glow();
// The sun's shadow map covers only your own jet, so it can shade itself.
renderer.shadowMap.enabled = true;
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 10, far: 70 });
scene.add(sun.target);

const landMap = new LandMap(renderer), terrain = new Terrain(landMap), trees = new Trees(), towns = new Towns(), rockView = new Rocks(), backdrop = new Backdrop(), cloudView = new CloudView(), plumes = new Plumes(), ringView = new RingView(), looking = new THREE.Vector3();
let jetView = new JetView(undefined, 'kestrel', true);
const streaks = new Streaks(), chase = new ChaseCamera(camera, tuning.feel), cockpit = new Cockpit();
if (tuning.feel.view === 'cockpit' || tuning.feel.view === 'nose') chase.mode = tuning.feel.view;
cloudView.mesh.renderOrder = plumes.mesh.renderOrder = 1;
scene.add(cloudView.mesh, plumes.mesh, ringView.group, terrain.group, trees.group, towns.group, rockView.group, backdrop.group, jetView.group, jetView.extras, streaks.lines);
const fight = new CombatView(), sound = new Sound(), storm = new Storm();
scene.add(fight.group, storm.group);

/** Time of day and weather. Nothing is rebuilt except the small picture that shiny things reflect. */
let sky: Sky | null = null;
function setSky(next: Sky): void {
  if (next === sky) return;
  sky = next;
  const l = looks[next];
  setAir(l);
  sun.color.set(l.light); sun.intensity = l.power;
  soft.color.set(l.skyLight); soft.groundColor.set(l.groundLight); soft.intensity = l.fill;
  scene.environment?.dispose(); scene.environment = skyReflections(renderer, l); scene.environmentIntensity = l.reflect;
  cloudView.relight(l); landMap.relight();
  storm.on = l.rain;
}

const boom = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffa24a, transparent: true, depthWrite: false }));
boom.visible = false;
scene.add(boom);

const hud = new Hud($<HTMLCanvasElement>('hud')), readout = new Readout(perf), panel = createPanel(tuning);
let paused = true, panelOpen = false, freshTrails = true;
/** What the menu is for: picking a mission, a pause, or showing a result. */
let screen: 'home' | 'paused' | 'result' = 'home';
let resultWait = 0, resultShownAt = 0;

const input = new Input(canvas, tuning.feel, onAction);
input.resetMouse();

// Best rank per mission, kept in this browser.
const BEST = 'jet-best', ORDER = 'CBAS';
let best: Record<string, { rank: Rank; score: number }> = {};
/** Missions whose named ace has been shot down. */
const RIVALS = 'jet-rivals', rivals = new Set<string>();
try { for (const id of JSON.parse(localStorage.getItem(RIVALS) ?? '[]')) rivals.add(String(id)); } catch { /* damaged save: start over */ }
try { best = JSON.parse(localStorage.getItem(BEST) ?? '{}'); } catch { /* damaged save: start over */ }
/** Index into `missions`, or `missions.length` for endless waves. */
let picked = Math.max(0, missions.findIndex((m) => !best[m.id]));

/** Swaps the model you fly for the one in the hangar. */
let hangar: HangarMenu | null = null;
hangar = new HangarMenu($('hangar'), () => { if (!world.steps) refit(); }, rivals);
function refit(): void {
  const c = hangar?.choice;
  if (!c) return; // still being built
  world.equip(c);
  scene.remove(jetView.group, jetView.extras); jetView.dispose();
  jetView = new JetView(paints[c.paint].colour, jets[c.jet].id, true);
  scene.add(jetView.group, jetView.extras);
  freshTrails = true;
}
refit();

/** Menu order: missions, survival (null), then training. */
const list: World['mission'][] = [...missions, null, ...training], choice = (i: number): World['mission'] => list[i] ?? null;
function showMenu(): void {
  const names = list.map((m) => m?.name ?? 'Survival');
  $('missions').replaceChildren(...names.map((name, i) => {
    const b = document.createElement('button'), rank = document.createElement('b');
    b.textContent = name; b.setAttribute('aria-pressed', String(i === picked));
    const m = list[i]; rank.textContent = m ? best[m.id]?.rank ?? '' : best.survival ? `${best.survival.score}` : '';
    b.append(rank);
    b.onclick = () => { picked = i; if (screen === 'result') screen = 'home'; showMenu(); };
    return b;
  }));
  const heading = document.createElement('h3'); heading.textContent = 'Training';
  $('missions').insertBefore(heading, $('missions').children[missions.length + 1]);
  const m = choice(picked);
  void fetchHull(m); // while you read the briefing
  if (screen === 'home') setSky(m?.sky ?? 'noon'); // a preview behind the menu
  $('brief-name').textContent = names[picked]; $('brief-sky').textContent = `${REGION_NAMES[m?.region ?? 'green']} · ${skyNames[m?.sky ?? 'noon']}`;
  $('brief-text').textContent = m?.briefing ?? 'Endless waves: fighters, ground bases and aces. Kills in quick succession multiply your points.';
  $('brief-tip').textContent = m?.tip ?? 'You always come back, so this is also the place to practise.';
  $('brief-advice').textContent = m ? `Suits: ${m.advice}.` : '';
  $('brief-rival').textContent = m?.prize ? `${best[m.id] ? 'Won' : 'Win to get'}: ${m.prize}.` : !m?.rival ? '' : rivals.has(m.id) ? `Rival: ${m.rival.name}, shot down. The paint is in your hangar.` : `Rival: ${m.rival.name}. To draw this ace out: ${m.rival.hint} Win to unlock the paint.`;
  $('menu-title').textContent = { home: 'Leviathan Skies', paused: 'Paused', result: 'Mission complete' }[screen];
  $('resume').hidden = screen !== 'paused';
  $('retry').hidden = screen === 'home';
  $('go').textContent = screen === 'paused' ? 'Fly this one instead' : 'Take off';
  $('result').hidden = screen !== 'result';
  $('hint').textContent = screen === 'paused' ? 'Any key or gamepad button also continues.' : 'Any key or gamepad button also starts, without the mouse.';
}
function setPaused(on: boolean): void {
  if (!on && !world.steps) { start(choice(picked)); return; }
  paused = on;
  if (!on) sound.start();
  menu.hidden = !on;
  if (on) saveSurvival();
  if (on) { if (screen !== 'result') screen = world.steps ? 'paused' : 'home'; showMenu(); }
}
/** Gets a mission's leviathan if its model wasn't loaded at the start. Without it the hull is drawn as plain boxes. */
function fetchHull(m: World['mission']): Promise<void> | null {
  const model = m?.boss && leviathans[m.boss.is].model;
  return model && !hasModel(model) ? loadModel(model).catch(() => undefined) : null;
}
let hullReady = true;
/** Missions start far apart. The flight waits behind a cover until the ground there is ready (frames so far, -1 = flying). */
let arriving = -1, arrivedBy = 0;
function start(m: World['mission']): void {
  saveSurvival();
  refit();
  const wait = fetchHull(m), giveUp = new Promise<void>((r) => setTimeout(r, 20000));
  hullReady = !wait;
  if (wait) void Promise.race([wait, giveUp]).then(() => { hullReady = true; });
  world.combat.stormSight = !!best.whiteout; world.combat.lowProfile = !!best.plough;
  world.begin(m);
  setSky(m?.sky ?? 'noon'); hud.reset();
  screen = 'paused'; paused = false; resultWait = 0; menu.hidden = true;
  picked = m ? list.indexOf(m) : missions.length;
  arriving = 0; arrivedBy = performance.now() + 5000;
  const cover = $('loading'); cover.querySelector('span')!.textContent = REGION_NAMES[m?.region ?? 'green'].toUpperCase(); cover.style.setProperty('--done', '0%'); cover.hidden = false;
  sound.start();
}
function saveSurvival(): void {
  if (world.steps && !world.mission && world.score > (best.survival?.score ?? 0)) { best.survival = { rank: 'C', score: world.score }; localStorage.setItem(BEST, JSON.stringify(best)); }
}
function showResult(): void {
  const r = world.result!, m = world.mission!, old = best[m.id], time = `${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`;
  const first = m.training ? !old || r.time < old.score :  !old || ORDER.indexOf(r.rank) > ORDER.indexOf(old.rank) || r.score > old.score;
  if (first) { best[m.id] = { rank: old && !m.training && ORDER.indexOf(old.rank) > ORDER.indexOf(r.rank) ? old.rank : r.rank, score: m.training ? Math.round(r.time * 10) / 10 : Math.max(r.score, old?.score ?? 0) }; localStorage.setItem(BEST, JSON.stringify(best)); }
  const rows: [string, string | number][] = [['Your kills', r.kills], ['Points', r.points], [`Time bonus (${time})`, `+${r.bonus}`], [`Times shot down: ${r.deaths}`, `-${r.deaths * scoring.deathCost}`], [first ? 'Total: a new best' : 'Total', r.score]];
  if (m.prize && !old) rows.push([`New: ${m.prize}`, '']);
  if (m.training) rows.splice(0, rows.length, ['Time', `${r.time.toFixed(1)} s`], [`Rings missed: ${r.bonus}`, r.bonus ? `+${r.bonus * missedRing} s` : ''], ['Crashes', r.deaths], ['S rank', `${m.par} s`], [first ? 'A new best' : `Your best: ${old?.score} s`, '']);
  if (r.rival) {
    rows.push([rivals.has(m.id) ? `${r.rival} shot down again` : `${r.rival} shot down: new paint in the hangar`, '']);
    rivals.add(m.id); localStorage.setItem(RIVALS, JSON.stringify([...rivals])); hangar?.showPaints();
  }
  $('result').innerHTML = `<div class="rank">${r.rank}</div><table>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
  screen = 'result'; resultShownAt = performance.now();
  picked = m.training ? list.indexOf(m) : Math.min(missions.length, missions.indexOf(m) + 1);
  document.exitPointerLock();
  setPaused(true);
}
function onAction(a: Action): void {
  if (a === 'any') {
    if (!paused) return;
    // Keys still held from the fight must not skip the results.
    if (screen === 'result') { if (performance.now() - resultShownAt > 1500) start(choice(picked)); }
    else setPaused(false);
    if (!paused) takeControls(false);
  }
  else if (screen === 'result' && paused && (a === 'pause' || a === 'restart')) { if (a === 'restart') start(world.mission); }
  else if (a === 'pause') { setPaused(!paused); if (paused) document.exitPointerLock(); }
  else if (a === 'restart') { if (world.mission) start(world.mission); else { world.respawn(); setPaused(false); } }
  else if (a === 'expert') { tuning.feel.expert = !tuning.feel.expert; showSettings(); }
  else if (a === 'focus' || a === 'free' || a === 'cover') world.giveOrder(a);
  else if (a === 'wingmanMissiles') world.toggleWingmanMissiles();
  else if (a === 'weapon' || a === 'weaponBack') world.switchWeapon(a === 'weapon' ? 1 : -1);
  else if (/^weapon\d$/.test(a)) world.switchWeapon(0, Number(a[6]) - 1);
  else if (a === 'target') world.combat.nextTarget(world.player);
  else if (a === 'view') { chase.mode = ({ chase: 'cockpit', cockpit: 'nose', nose: 'chase' } as const)[chase.mode]; tuning.feel.view = chase.mode; saveTuning(tuning); }
  else if (a === 'fullscreen') void toggleFullscreen();
  else if (a === 'panel') {
    panelOpen = !panelOpen;
    panel.show(panelOpen);
    perf.hidden = !panelOpen;
    if (panelOpen) document.exitPointerLock();
  }
}

const settings = ['expert', 'highGTypeB', 'invertMouse', 'invertKeys', 'invertPad', 'lowGraphics', 'fullscreen', 'flashes'] as const;
const sliders = ['mousePitchSensitivity', 'mouseTurnStrength', 'volume', 'music', 'shake', 'speedFov'] as const;
const levelPick = $<HTMLSelectElement>('level');
levelPick.append(...Object.entries(levels).map(([id, l]) => new Option(l.label, id)));
levelPick.addEventListener('change', () => { tuning.feel.level = levelPick.value as LevelName; showSettings(); levelPick.blur(); });
function showSettings(): void {
  if (!(tuning.feel.level in levels)) tuning.feel.level = 'pilot';
  levelPick.value = tuning.feel.level;
  world.combat.level = levels[tuning.feel.level];
  for (const key of settings) $<HTMLSelectElement>(key).value = String(tuning.feel[key]);
  for (const key of sliders) {
    $<HTMLInputElement>(key).value = String(tuning.feel[key]);
    $(key).nextElementSibling!.textContent = `${Math.round(tuning.feel[key] * 100)}%`;
  }
  saveTuning(tuning);
}
for (const key of sliders) {
  $(key).addEventListener('input', (e) => { tuning.feel[key] = Number((e.target as HTMLInputElement).value); showSettings(); });
  $(key).addEventListener('change', (e) => (e.target as HTMLElement).blur());
}
for (const key of settings) $(key).addEventListener('change', (e) => {
  const select = e.target as HTMLSelectElement;
  tuning.feel[key] = select.value === 'true';
  input.resetMouse();
  resize();
  saveTuning(tuning);
  select.blur();
});
showSettings();

// Ctrl+W closes a browser tab. Chrome, Edge and Brave leave it to the page only in full screen or in an app window (no tabs), which
// "Play Leviathan Skies.cmd" opens. There input.ts blocks it. Source: IsReservedCommandOrKey in Chromium's browser_command_controller.cc.
const appWindow = new URLSearchParams(location.search).has('app');
const keysSafe = (): boolean => appWindow || !!document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches;
const CLAIMED = ['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'Space', 'Tab', ...'QWERTASDFGZXCVBNP'].map((k) => (k.length === 1 ? `Key${k}` : k));
let keysClaimed = false;
async function enterFullscreen(): Promise<void> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    const keyboard = (navigator as { keyboard?: { lock(keys: string[]): Promise<void> } }).keyboard;
    if (keyboard && !keysClaimed) { await keyboard.lock(CLAIMED); keysClaimed = !!document.fullscreenElement; }
  } catch { /* stay windowed; the warning below covers it */ }
}
async function toggleFullscreen(): Promise<void> {
  if (document.fullscreenElement) await document.exitFullscreen(); else await enterFullscreen();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) keysClaimed = false; });
/** From a click or key press only: the browser refuses otherwise. The mouse goes first, because full screen uses up the click. */
function takeControls(mouse: boolean): void {
  if (mouse) void input.grabMouse();
  if (tuning.feel.fullscreen) void enterFullscreen();
}
// Where Ctrl+W still closes the tab, say so as soon as Ctrl is used in flight.
let warned = 0;
addEventListener('keydown', (e) => {
  if (e.key !== 'Control' || e.repeat || paused || keysSafe()) return;
  $('tab-warning').hidden = false; clearTimeout(warned);
  warned = window.setTimeout(() => { $('tab-warning').hidden = true; }, 4000);
});
// Last resort: ask before an accidental Ctrl+W ends the flight.
addEventListener('beforeunload', (e) => { if (!paused) { e.preventDefault(); e.returnValue = true; } });

$('go').onclick = () => { start(choice(picked)); takeControls(true); };
$('resume').onclick = () => { setPaused(false); takeControls(true); };
$('retry').onclick = () => { start(world.mission); takeControls(true); };
showMenu();
canvas.addEventListener('click', () => { setPaused(false); takeControls(true); });
document.addEventListener('pointerlockchange', () => { if (!input.locked && !panelOpen && !paused) setPaused(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

function resize(): void {
  renderer.setPixelRatio(Math.min(devicePixelRatio, tuning.feel.lowGraphics ? 1 : 1.5));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  hud.resize();
}
addEventListener('resize', resize);
resize();

const eye = new THREE.Vector3(), velocity = new THREE.Vector3();
let before = { pos: world.jet.pos, rot: world.jet.rot }, last = performance.now();

let hitStop = 0; // seconds of near-freeze left, which gives big hits their weight
/** What you feel when shots land: a pause, a jolt and a sound. */
function impact(e: World['events'][number]): void {
  const me = world.player;
  if (e.type === 'destroyed' && e.by === me) { hitStop = 0.09; chase.kick(0.6); sound.kill(); }
  else if (e.type === 'hit' && e.by === me) { if (e.weapon === 'missile') { hitStop = 0.06; chase.kick(0.4); } sound.hit(e.weapon === 'missile'); }
  else if (e.type === 'hit' && e.on === me) { chase.kick(e.weapon === 'missile' ? 1.2 : 0.35); sound.hurt(); }
}

/** Which ear a place is on: -1 left, 1 right. */
function panTo(p: { x: number; y: number; z: number }): number {
  const r = rightOf(world.jet.rot), at = world.jet.pos, x = p.x - at.x, y = p.y - at.y, z = p.z - at.z;
  return Math.max(-0.8, Math.min(0.8, (x * r.x + y * r.y + z * r.z) / (Math.hypot(x, y, z) + 60)));
}
const passing = new Map<number, number>(); // last distance to each enemy, to hear them rush by
function listen(): void {
  let near = Infinity;
  for (const f of world.enemies()) {
    const at = world.jet.pos, d = Math.hypot(f.jet.pos.x - at.x, f.jet.pos.y - at.y, f.jet.pos.z - at.z), was = passing.get(f.id) ?? d;
    near = Math.min(near, d);
    if (d < 160 && was >= 160 && f.jet.speed > 60) sound.flyby(panTo(f.jet.pos));
    passing.set(f.id, d);
  }
  const threat = world.combat.threats(world.player).length > 0;
  const b = world.boss;
  sound.setHull(!paused && b?.design.solid && !b.gone ? Math.max(0, awayFrom(b.pos) - 400) : null, world.inside);
  sound.setLevels(!paused, world.result ? 0 : threat ? 1 : near < 2500 ? 0.8 : near < 7000 ? 0.45 : 0.1, tuning.feel.volume, tuning.feel.music);
}

const awayFrom = (p: { x: number; y: number; z: number }): number => Math.hypot(p.x - world.jet.pos.x, p.y - world.jet.pos.y, p.z - world.jet.pos.z);
function tick(): void {
  before = { pos: world.jet.pos, rot: world.jet.rot };
  world.step(input.controls, input.trigger);
  input.trigger.missile = input.trigger.flares = false; // one press, one shot
  for (const e of world.events.splice(0)) {
    if (e.type === 'done') { resultWait = world.boss ? 30 : 5; // the flagship's fall ends it sooner
      sound.fanfare(); hud.onEvent(e, world); }
    else if (e.type === 'bombed' || e.type === 'bossGone') { if (e.type === 'bossGone') resultWait = Math.min(resultWait, 4); fight.onEvent(e); sound.boom(Math.hypot(e.pos.x - world.jet.pos.x, e.pos.z - world.jet.pos.z) / 3); chase.kick(0.5); }
    else if (e.type === 'doors') { if (world.boss) sound.horn(e.open, awayFrom(world.boss.pos)); }
    else if (e.type === 'ignited') { if (world.boss) sound.boom(awayFrom(world.boss.pos) / 3); chase.kick(0.8); }
    else if (e.type === 'bossDown') { hud.onEvent(e, world); fight.onEvent(e); if (world.boss?.broken) { sound.groan(awayFrom(world.boss.pos)); chase.kick(1.2); } }
    else if (e.type === 'crashed') { boom.position.set(e.pos.x, e.pos.y, e.pos.z); boom.visible = true; }
    else if (e.type === 'rival' || e.type === 'wave' || e.type === 'cleared' || e.type === 'stage' || e.type === 'radio') { if (e.type === 'radio') sound.radio(); hud.onEvent(e, world); }
    else if (e.type === 'ring') { sound.ring(); hud.onEvent(e, world); }
    else if (e.type === 'settle') { if (world.boss) sound.groan(awayFrom(world.boss.pos)); chase.kick(world.inside ? 0.7 : 0.2); }
    else if (e.type === 'charge' || e.type === 'pulse' || e.type === 'gather') {
      const far = world.boss ? awayFrom(world.boss.pos) : 9999;
      if (e.type === 'charge') sound.charge(stormRules.charge, far); else sound.thunder(Math.min(far, 5000));
      if (e.type === 'pulse' && far < 2500) chase.kick(0.3);
    }
    else if (e.type === 'trick') { /* the wingman calls it out */ }
    else if (e.type !== 'spawned') {
      const away = Math.hypot(e.type === 'gun' ? 0 : e.pos.x - world.jet.pos.x, e.type === 'gun' ? 0 : e.pos.z - world.jet.pos.z);
      if (e.type === 'gun') { if (e.by === world.player) sound.gun(); }
      else if (e.type === 'launch') { if (e.by === world.player) sound.launch(); }
      else if (e.type === 'hit' ? e.weapon === 'missile' : e.type === 'destroyed') sound.boom(away, panTo(e.pos));
      impact(e);
      fight.onEvent(e);
      hud.onEvent(e, world);
    } else {
      before = { pos: world.jet.pos, rot: world.jet.rot };
      boom.visible = false; freshTrails = true;
      input.resetMouse(); chase.reset();
    }
  }
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const ms = now - last, dt = Math.min(0.1, ms / 1000);
  last = now;
  input.active = !paused;
  input.update(paused ? 0 : dt);
  if (paused) input.trigger.missile = input.trigger.flares = false; // presses on the menu must not fire
  if (world.events.some((e) => e.type === 'spawned')) { before = { pos: world.jet.pos, rot: world.jet.rot }; freshTrails = true; input.resetMouse(); chase.reset(); boom.visible = false; world.events = world.events.filter((e) => e.type !== 'spawned'); }

  const start = performance.now();
  const alpha = paused ? 1 : loop.advance(arriving >= 0 ? 0 : hitStop > 0 ? dt * 0.12 : dt, tick);
  if (!paused) hitStop = Math.max(0, hitStop - dt);
  listen();
  if (!paused && resultWait > 0 && (resultWait -= dt) <= 0) showResult();
  sound.setEngine(!paused && !world.crashed, world.jet.throttle, world.jet.speed);
  const simMs = performance.now() - start;

  // Draw between the last two steps so motion is smooth at any refresh rate.
  const jet = world.jet, flying = world.crashed <= 0;
  const p = lerpVec(before.pos, jet.pos, alpha), r = slerpQuat(before.rot, jet.rot, alpha);
  jetView.group.position.set(p.x, p.y, p.z);
  jetView.group.quaternion.set(r.x, r.y, r.z, r.w);
  jetView.group.visible = flying && chase.mode !== 'nose' && !(paused && screen === 'home');
  jetView.extras.visible = flying;
  const inCockpit = flying && chase.mode === 'cockpit';
  jetView.seenFromInside = inCockpit; chase.eye.copy(jetView.eye); hud.cockpit = inCockpit;
  jetView.group.updateMatrixWorld();
  jetView.update(jet, world.time, sunDirection);
  if (!paused) { jetView.updateTrails(jet.gLoad, freshTrails); freshTrails = false; }

  fight.update(world, alpha, paused ? 0 : dt, sunDirection, camera.position);
  chase.update(jetView.group.position, jetView.group.quaternion, jet, input.lookX, input.lookY, world.time, dt, !flying, input.focus && world.player.target ? fight.shown.get(world.player.target.id) ?? null : null);
  eye.copy(camera.position);
  velocity.set(jet.path.x, jet.path.y, jet.path.z).multiplyScalar(flying ? jet.speed : 0);
  streaks.update(eye, velocity, tuning.feel.streaks);
  terrain.update(eye, arriving >= 0 ? 40 : 3);
  if (arriving >= 0) {
    if (++arriving > 3 && hullReady && (terrain.pending === 0 || now > arrivedBy)) { arriving = -1; $('loading').hidden = true; }
    else $('loading').style.setProperty('--done', `${Math.min(95, 100 - terrain.pending * 0.8)}%`);
  }
  trees.update(eye);
  towns.update(eye, world.time);
  rockView.update(eye);
  backdrop.update(eye);
  cloudView.low = trees.low = rockView.low = tuning.feel.lowGraphics;
  sun.castShadow = !tuning.feel.lowGraphics;
  sun.target.position.copy(jetView.group.position); sun.position.copy(jetView.group.position).addScaledVector(sunDirection, 40);
  cloudView.update(eye, camera.getWorldDirection(looking), world.boss, alpha, (world.boss?.glow ?? 0) * (tuning.feel.flashes ? 1 : 0.4));
  plumes.update(eye, world.time);
  ringView.update(world);
  storm.calm = fight.calm = !tuning.feel.flashes;
  storm.update(eye, looking, velocity, world.time, paused ? 0 : dt, tuning.feel.lowGraphics, (far, side) => sound.thunder(far, side));
  soft.intensity = looks[sky ?? 'noon'].fill * (1 + storm.flash * 0.9);
  shared.uTime.value = world.time;
  shared.uWhite.value = haze.near = shared.uWhite.value + (Math.max(cloudAt(eye), (world.boss?.fogAt(eye) ?? 0) * stormRules.haze * (1 - 0.75 * (world.boss?.glow ?? 0))) - shared.uWhite.value) * Math.min(1, dt * 6);
  if (boom.visible) {
    const t = Math.max(0, 1.8 - world.crashed);
    boom.scale.setScalar(6 + 26 * Math.sqrt(t));
    (boom.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t / 1.3);
  }

  renderer.render(scene, camera);
  if (inCockpit && !(paused && screen === 'home')) { cockpit.update(world, hud, chase, jetView.group.quaternion, sun, soft, scene.environment, paused ? 0 : dt, tuning.feel.lowGraphics); cockpit.draw(renderer); }
  if (!tuning.feel.lowGraphics) glow.draw(renderer);
  if (paused) hangar?.draw(now / 1000);
  $('hud').hidden = !menu.hidden; // nothing showing through the menu
  if (menu.hidden) hud.draw(world, input, camera, jetView.group.position, fight.shown);
  const threat = flying && !paused ? world.combat.threats(world.player)[0] : undefined, at = world.jet.pos;
  if (!paused) sound.update(threat ? Math.hypot(threat.pos.x - at.x, threat.pos.y - at.y, threat.pos.z - at.z) : null, flying ? world.player.lock : 0);
  readout.update(ms, simMs, renderer, world);
}

setSky(missions[picked]?.sky ?? 'noon');
// Build the whole first view before showing anything.
do { terrain.update(eye.set(world.jet.pos.x, world.jet.pos.y, world.jet.pos.z), 1000); await new Promise((r) => setTimeout(r, 4)); } while (terrain.pending > 0);
fight.prepare(renderer, scene, camera);
$('loading').hidden = true;
requestAnimationFrame(frame);

if (import.meta.env.DEV) void import('./dev/autoplay').then(({ scriptedPilot }) => Object.assign(window, { game: { hangar, scene, hud, sound, fight, JetView, scriptedPilot, world, input, tuning, renderer, terrain, camera, readout, cloudView, clouds, setPaused, start, missions } }));
