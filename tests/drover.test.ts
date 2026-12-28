import { expect, it } from 'vitest';
import { jets } from '../src/data/hangar';
import { leviathans } from '../src/data/leviathans';
import { fairScore, missions } from '../src/data/missions';
import { defaultAssist as A, defaultFlight as F, defaultWeapons as W } from '../src/data/tuning';
import { Boss } from '../src/sim/boss';
import { noTrigger } from '../src/sim/combat';
import { createJet } from '../src/sim/flight';
import { add, length, normalize, scale, sub, vec } from '../src/sim/math';
import { neutralControls } from '../src/sim/pilot';
import { terrainHeight } from '../src/sim/terrain';
import { STEP, World } from '../src/sim/world';

const mission = missions.find((m) => m.id === 'drover')!, d = leviathans.drover, t = d.tunnel!;
const fresh = (wingman = false): World => { const w = new World(F, A, W, [], wingman); w.begin(mission); return w; };
const still = { ...neutralControls(), autopilot: true };
/** Flies on, unharmed and well away, until the stage. */
function reach(w: World, stage: number): void {
  for (let i = 0; i < 120 * 60 && w.stage < stage; i++) {
    w.player.hp = 100; w.jet.pos = add(w.boss!.pos, vec(0, 2500, 0));
    for (const f of w.needed()) w.combat.destroy(f, w.player);
    w.step(still);
  }
  expect(w.stage).toBe(stage);
  w.step(still); // the parts take their places
}
const drift = (b: Boss, seconds: number): void => { for (let i = 0; i < seconds * 120; i++) b.step(STEP, []); };

it('the tunnel is open from end to end, with walls all round, and the doors shut it', () => {
  const b = new Boss(d, vec(0, 3000, 0)), at = (x: number, y: number, z: number) => b.hits(b.place(vec(x, y, z)));
  expect(b.blocks(b.place(vec(0, 0, 600)), b.place(vec(0, 0, -600)))).toBe(true);
  expect(at(0, 20, t.stern - 5)).toBe(true);
  b.unlocked = true; drift(b, 8);
  expect(b.doors).toBe(1);
  for (const x of [-t.x + 4, 0, t.x - 4]) for (const y of [-t.y + 4, 0, t.y - 4]) {
    expect(b.blocks(b.place(vec(x, y, 600)), b.place(vec(x, y, -600))), `${x},${y}`).toBe(false);
    for (let z = -600; z < 600; z += 10) expect(at(x, y, z)).toBe(false);
  }
  for (let z = t.bow + 7; z < t.stern; z += 10) { expect(at(0, t.y + 10, z)).toBe(true); expect(at(0, -t.y - 10, z)).toBe(true); expect(at(120, 0, z)).toBe(true); expect(at(-120, 0, z)).toBe(true); }
});

it('it flies a closed route high over the land, never jumping, and shuts its doors before it turns', () => {
  const m = mission.boss!, b = new Boss(d, vec(m.x, d.height, m.z), m.heading);
  b.unlocked = true;
  let least = Infinity, opened = 0;
  const route = d.route as Extract<typeof d.route, { kind: 'oval' }>, lap = (2 * (route.leg + Math.PI * route.radius)) / d.speed;
  const start = b.pos;
  for (let i = 0; i < lap * 120; i++) {
    const was = b.pos, way = b.path;
    b.step(STEP, []);
    expect(length(sub(b.pos, was))).toBeLessThan(1);
    if (b.doors > 0) { opened++; expect(length(sub(b.path, way)), 'straight while open').toBeLessThan(1e-3); }
    if (i % 120 === 0) for (const x of [-420, 0, 420]) { const p = b.place(vec(x, -80, 0)); least = Math.min(least, p.y - terrainHeight(p.x, p.z)); }
  }
  expect(length(sub(b.pos, start))).toBeLessThan(5);
  expect(opened / 120).toBeGreaterThan(180); // two legs
  expect(least).toBeGreaterThan(200);
});

it('the hull stops missiles, bullets and locks', () => {
  const w = fresh(), c = w.combat, p = w.player;
  reach(w, 1);
  const b = w.boss!, reactor = w.enemies().find((f) => f.kind === 'reactor')!, vent = w.enemies().find((f) => f.kind === 'vent')!;
  // Beside the reactor, outside the wall.
  const aim = (from: ReturnType<typeof vec>, target: typeof reactor): void => {
    const pos = b.place(from), to = normalize(sub(target.jet.pos, pos));
    p.jet = createJet(pos, Math.atan2(to.x, -to.z), 95); p.prevPos = pos; p.target = target; p.lock = 0; p.alive = true; p.hp = 100;
  };
  let struck = 0;
  const shoot = (from: ReturnType<typeof vec>, target: typeof reactor): void => {
    for (let i = 0; i < 120 * 3; i++) {
      aim(from, target); p.lock = 1;
      const pos = p.jet.pos, dir = normalize(sub(target.jet.pos, pos));
      if (i % 60 === 0) c.missiles.push({ pos, prev: pos, dir, speed: 400, age: 0, owner: p, target, decoyed: false, fooled: false, blind: 0, arm: null });
      if (i % 6 === 0) c.bullets.push({ pos, prev: pos, vel: scale(dir, W.gunSpeed), age: 0, owner: p });
      c.step(STEP); struck += c.events.splice(0).filter((e) => e.type === 'struck').length;
    }
  };
  shoot(vec(500, 0, 100), reactor);
  expect(reactor.hp).toBe(reactor.maxHp);
  expect(struck).toBeGreaterThan(2);
  aim(vec(500, 0, 100), reactor); expect(c['sees'](p, reactor)).toBe(false);
  shoot(vec(-45, 500, 230), vent);
  expect(w.enemies().filter((f) => f.kind === 'vent').length).toBeLessThan(6);
});

it('every part can be seen from somewhere outside its own wall', () => {
  const b = new Boss(d, vec(0, 3000, 0)); b.unlocked = true; drift(b, 8);
  for (const kind of ['bay', 'turret', 'vent'] as const) for (const p of d.mounts[kind]!) {
    const out = kind === 'bay' ? vec(Math.sign(p.x) * 900, 0, p.z) : vec(p.x, 900, p.z);
    expect(b.blocks(b.place(out), b.place(p)), kind).toBe(false);
  }
  for (const p of d.mounts.reactor!) {
    expect(b.blocks(b.place(vec(0, 0, p.z + 180)), b.place(p)), 'from the tunnel').toBe(false);
    expect(b.blocks(b.place(vec(0, 0, 1500)), b.place(p)), 'from far behind').toBe(true);
  }
});

it('flying through and shooting both reactors wins, in every jet', () => {
  for (const [n] of jets.entries()) {
    const w = fresh(); w.equip({ jet: n, loadout: [...jets[n].loadout], paint: 0 });
    reach(w, 1);
    const b = w.boss!, p = w.player;
    while (b.doors < 1) { w.jet.pos = add(b.pos, vec(0, 2500, 0)); w.step(still); }
    const start = b.place(vec(150, 60, 2600)); // off to one side, as you would be
    p.jet = createJet(start, Math.atan2(b.path.x, -b.path.z), 250); p.hp = 100;
    let inside = 0, wait = 0;
    for (let i = 0; i < 120 * 40 && w.stage === 1 && w.deaths === 0; i++) {
      const l = b.local(p.jet.pos), c = neutralControls(), g = noTrigger();
      if (Math.abs(l.z) < 350) inside++;
      p.hp = 100; // this is about the tunnel, not the fighters
      c.aim = normalize(sub(b.place(vec(0, 0, l.z > t.stern + 350 ? t.stern : l.z - 350)), p.jet.pos));
      c.throttle = b.burning ? 1 : p.jet.speed < 230 ? 0.6 : 0.4; // the fire is behind you
      const foe = w.enemies().find((f) => f.kind === 'reactor' && b.local(f.jet.pos).z < l.z);
      p.target = foe ?? p.target;
      g.missile = p.lock >= 1 && p.target?.kind === 'reactor' && (wait -= STEP) <= 0;
      if (g.missile) wait = 1;
      w.step(c, g);
    }
    console.log('TUNNEL', jets[n].name, 'inside', (inside / 120).toFixed(1), 's, deaths', w.deaths, 'reactors left', w.enemies().filter((f) => f.kind === 'reactor').length);
    expect(w.deaths).toBe(0);
    expect(inside).toBeGreaterThan(120);
    expect(w.enemies().filter((f) => f.kind === 'reactor').length).toBe(0);
    for (let i = 0; i < 120 * 4; i++) w.step(still);
    expect(w.stage).toBe(2);
    expect(b.burning).toBe(true);
  }
});

it('either way wins, the inside pays 2,000 more, and the officer is a bonus', () => {
  for (const kind of ['reactor', 'vent'] as const) {
    const w = fresh(); reach(w, 1);
    for (const f of w.enemies()) if (f.kind === kind) w.combat.destroy(f, w.player);
    expect(w.needed()).toEqual([]);
    for (let i = 0; i < 120 * 90 && !w.result; i++) { w.player.hp = 100; w.jet.pos = add(w.boss!.pos, vec(0, 3000, 4000)); w.step(still); }
    expect(w.result).not.toBeNull(); // nobody shot the officer down
    expect(w.boss!.falling).toBe(true);
  }
  const worth = (k: 'reactor' | 'vent', n: number) => n * { reactor: 1600, vent: 200 }[k];
  expect(worth('reactor', 2) - worth('vent', 6)).toBe(2000);
  // bays 1600, turrets 800, first four fighters 1000, vents 1200, officer 1500, time 2000
  expect(fairScore(mission)).toBe(8100);
});

it('bays launch fighters, at most four in the air, and only the first four pay', () => {
  const w = fresh(); let most = 0, paid = 0, seen = 0;
  while (w.stage < 0) w.step(still);
  const known = new Set<number>();
  for (let i = 0; i < 120 * 100; i++) {
    w.player.hp = 100; w.jet.pos = add(w.boss!.pos, vec(0, 5000, 0)); w.step(still);
    const flying = w.enemies().filter((f) => f.kind === 'jackal');
    most = Math.max(most, flying.length);
    for (const f of flying) if (!known.has(f.id)) { known.add(f.id); seen++; if (f.worth !== 0) paid++; }
    if (i > 120 * 50 && i % 1200 === 0 && flying[0]) w.combat.destroy(flying[0], w.player);
  }
  expect(most).toBe(4); expect(seen).toBeGreaterThan(5); expect(paid).toBe(4);
  for (const f of w.enemies()) if (f.kind === 'bay' || f.kind === 'jackal') w.combat.destroy(f, w.player);
  const before = known.size;
  for (let i = 0; i < 120 * 50; i++) { w.jet.pos = add(w.boss!.pos, vec(0, 5000, 0)); w.step(still); for (const f of w.enemies()) if (f.kind === 'jackal') known.add(f.id); }
  expect(known.size).toBe(before);
});

it('other pilots go round the hull, not into it', () => {
  const w = fresh(true); let hull = 0, flights = 0, near = 0;
  while (w.stage < 0) w.step(still);
  const b = w.boss!, ids = new Set<number>();
  for (let i = 0; i < 120 * 400; i++) {
    // You circle close over and beside it, so the fight stays around the hull.
    const a = i / 120 / 6, p = w.player;
    p.hp = 100;
    p.jet.pos = b.place(vec(Math.cos(a) * 420, 160 + Math.sin(a * 0.7) * 260, Math.sin(a * 0.6) * 700)); p.jet.path = b.path; p.jet.speed = 200;
    if (b.hits(p.jet.pos)) p.jet.pos = b.place(vec(0, 500, 0));
    w.step(still);
    for (const f of w.combat.fighters) if (f.alive && (f.kind === 'jackal' || f.kind === 'wingman')) { ids.add(f.id); if (length(sub(f.jet.pos, b.pos)) < 700) near++; }
    for (const e of w.events.splice(0)) if (e.type === 'destroyed' && !e.on.mount && length(sub(e.on.jet.pos, b.pos)) < 700 && e.by === null) hull++;
    if (w.wingman && !w.wingman.alive) w['resetWingman']();
  }
  flights = ids.size;
  console.log('HULL', hull, 'flew into it, of', flights, 'pilots,', Math.round(near / 120), 's spent within 700 m');
  expect(near / 120).toBeGreaterThan(60);
  expect(hull).toBeLessThanOrEqual(2);
}, 60000);

it('a fire runs out through the tunnel once it is beaten: full power beats it, dawdling does not', () => {
  const escape = (from: number, throttle: number): { deaths: number; hp: number } => {
    const w = fresh(); reach(w, 1);
    const b = w.boss!, p = w.player;
    while (b.doors < 1) { w.jet.pos = add(b.pos, vec(0, 2500, 0)); w.step(still); }
    p.jet = createJet(b.place(vec(0, 0, from)), Math.atan2(b.path.x, -b.path.z), 230); p.hp = 100;
    for (const f of w.enemies()) if (f.kind === 'reactor') w.combat.destroy(f, p);
    for (const f of w.enemies()) if (!f.mount) w.combat.destroy(f, null); // only the fire counts here
    for (let i = 0; i < 120 * 7 && !w.deaths; i++) {
      const c = neutralControls(), z = b.local(p.jet.pos).z;
      c.aim = normalize(sub(b.place(vec(0, 0, z - 350)), p.jet.pos)); c.throttle = throttle; c.brake = throttle ? 0 : 1;
      w.step(c);
    }
    if (!w.deaths) expect(b.fire).toBeNull(); // burnt out: you can fly through it again
    return { deaths: w.deaths, hp: p.hp };
  };
  expect(escape(100, 1)).toEqual({ deaths: 0, hp: 100 });
  expect(escape(100, 0).deaths).toBe(1);
  expect(escape(1500, 0.5).deaths).toBe(0); // it never leaves by the stern
});

it('it falls in two halves that leave a wreck, and can be hit where it is drawn', () => {
  const b = new Boss(d, vec(-10000, 1950, -9000), 0.5), nose = vec(110, 0, -500), tail = vec(125, 0, 500);
  b.ignite(); drift(b, 5);
  expect(b.hits(b.place(nose))).toBe(true);
  const apart = length(sub(b.place(nose), b.place(tail)));
  b.falling = true; drift(b, 6);
  expect(b.broken).toBe(true);
  expect(length(sub(b.place(nose), b.place(tail)))).toBeGreaterThan(apart);
  // The middle drops first: each end is higher than the break.
  const cut = b.place(vec(0, 0, d.breakAt! + 1)).y;
  expect(b.place(nose).y).toBeGreaterThan(cut); expect(b.place(tail).y).toBeGreaterThan(cut);
  expect(b.hits(b.place(nose))).toBe(true); expect(b.hits(b.place(tail))).toBe(true);
  expect(b.hits(b.place(vec(0, 0, 200)))).toBe(false); // still hollow
  drift(b, 20);
  expect(b.gone).toBe(true);
});
