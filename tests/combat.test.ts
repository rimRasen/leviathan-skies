import { arms } from '../src/data/tuning';
import { describe, expect, it } from 'vitest';
import { defaultAssist as A, defaultFlight as F, defaultWeapons as W, waves, isGround, groundRules, type AnyKind, type Kind } from '../src/data/tuning';
import { clouds } from '../src/sim/clouds';
import { Combat, clearLine, noTrigger, leadPoint, type Order, type Trigger } from '../src/sim/combat';
import { createJet } from '../src/sim/flight';
import { length, normalize, sub, vec, type Vec3 } from '../src/sim/math';
import { neutralControls, type Controls } from '../src/sim/pilot';
import { World } from '../src/sim/world';
import { terrainHeight } from '../src/sim/terrain';

const DT = 1 / 120;
/** Fires one missile at a target flying `react(distance)`. Returns true if it hit. */
function shoot(range: number, aspect: number, react: (distance: number) => Partial<Controls>, flaresAt = 0) {
  const c = new Combat(F, A, W);
  const shooter = c.addFighter(createJet(vec(0, 4000, 0)), 0, null), victim = c.addFighter(createJet(vec(0, 4000, -range), aspect), 1, null); // flown by the test
  shooter.target = victim; shooter.lock = 1;
  c.fly(shooter, neutralControls(), { ...noTrigger(), missile: true }, F, DT);
  for (let i = 0; i < 7 * 120 && c.missiles.length; i++) {
    victim.prevPos = victim.jet.pos;
    const d = length(sub(c.missiles[0].pos, victim.jet.pos));
    c.fly(victim, { ...neutralControls(), expert: false, ...react(d) }, { ...noTrigger(), flares: flaresAt > 9000 ? i === 0 : d < flaresAt }, F, DT);
    c.step(DT);
    if (victim.hp < 100) return true;
  }
  return false;
}
const aspects = [0, 0.8, 1.6, 2.4, 3.1];

it.skipIf(!process.env.SCAN)('scan', () => {
  const keep = W.missileTurn;
  for (const turn of [18, 21, 25]) {
    W.missileTurn = turn;
    const wide = [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8, 3.1];
    const rate = (react: (d: number) => Partial<Controls>) => [900, 1400, 2000].flatMap((r) => wide.map((a) => shoot(r, a, react))).filter((hit) => !hit).length;
    const brk = (at: number, hg: boolean) => rate((d) => (d < at ? { stickX: 1, highG: hg, throttle: 1 } : {}));
    console.log(`turn ${turn} misses/27: idle ${rate(() => ({}))} gentle ${rate(() => ({ stickX: 0.4 }))} hard ${brk(900, false)} | high-G at 1200:${brk(1200, true)} 900:${brk(900, true)} 700:${brk(700, true)} 500:${brk(500, true)} 300:${brk(300, true)}`);
  }
  W.missileTurn = keep;
});

describe('missiles', () => {
  it('hit a target that does nothing, from any side', () => {
    for (const range of [800, 1500, 2200]) for (const a of aspects) expect(shoot(range, a, () => ({})), `${range} m, ${a}`).toBe(true);
  });
  it('hit someone who only turns gently', () => {
    expect(aspects.filter((a) => shoot(1500, a, () => ({ stickX: 0.4 }))).length).toBeGreaterThanOrEqual(4);
  });
  it('miss a well-timed high-G break', () => {
    const dodge = (d: number) => (d < 750 ? { stickX: 1, highG: true, throttle: 1 } : {});
    expect(aspects.filter((a) => !shoot(1800, a, dodge)).length).toBeGreaterThanOrEqual(3);
  });
  it('are fooled by flares, but not by flares dropped too early', () => {
    expect(shoot(2200, 0, () => ({}), 700)).toBe(false);
    expect(shoot(2300, 0, () => ({}), 99999)).toBe(true);
  });
  it('two rails reload separately', () => {
    const c = new Combat(F, A, W), f = c.addFighter(createJet(vec(0, 4000, 0)), 0, null);
    let shots = 0;
    for (let i = 0; i < 120 * 3; i++) { c.fly(f, neutralControls(), { ...noTrigger(), missile: true }, F, DT); shots += c.events.splice(0).length; }
    expect(shots).toBe(2);
  });
});

type Skill = 'plain' | 'idle' | 'dodge only';
/** A plain player: chases, fires when locked, dodges with a delay. */
function fight(seconds: number, skill: Skill, waves: AnyKind[][], wingman = false, order: Order = 'free') {
  const w = new World(F, A, W, waves, wingman);
  w.combat.order = order;
  const log = { waves: 0, kills: 0, wingKills: 0, deaths: 0, shotsAtMe: 0, hits: 0, firstKill: 0, firstDeath: 0, crashed: 0, wingDown: 0, mostPressing: 0, minMissileGap: 99, score: 0 };
  let lastShot = -99, seen = 0;
  for (let i = 0; i < seconds * 120; i++) {
    const c = neutralControls(), t: Trigger = noTrigger(), p = w.player, foe = p.target;
    c.autopilot = skill !== 'plain' || !foe;
    if (skill === 'plain' && foe) {
      c.aim = normalize(sub(leadPoint(p, foe, W.gunSpeed), p.jet.pos));
      const range = length(sub(foe.jet.pos, p.jet.pos));
      c.throttle = range > 1500 ? 1 : 0.5;
      t.missile = p.lock >= 1 && i % 300 === 0;
      t.gun = range < 700;
      if (isGround(foe.kind) && range < 1000) c.aim = normalize(vec(p.jet.path.x, 0.7, p.jet.path.z)); // pull out of the dive
      if (terrainHeight(p.jet.pos.x + p.jet.path.x * 600, p.jet.pos.z + p.jet.path.z * 600) + (foe && isGround(foe.kind) ? 90 : 250) > p.jet.pos.y + p.jet.path.y * 600) c.aim = normalize(vec(p.jet.path.x, 0.6, p.jet.path.z));
    }
    const threat = w.combat.threats(p)[0];
    if (skill !== 'idle' && threat && length(sub(threat.pos, p.jet.pos)) < 700) { c.autopilot = false; c.aim = null; c.stickX = 1; c.highG = true; c.throttle = 1; }
    w.step(c, t);
    log.mostPressing = Math.max(log.mostPressing, w.combat.fighters.filter((f) => f.team === 1 && f.alive && f.target === p && f.mind?.mood === 'attack').length);
    seen = Math.max(seen, w.enemies().length);
    for (const e of w.events.splice(0)) {
      if (e.type === 'launch' && e.by.team === 1 && e.by.target === p) { log.shotsAtMe++; log.minMissileGap = Math.min(log.minMissileGap, w.time - lastShot); lastShot = w.time; }
      if (e.type === 'hit' && e.on === p) log.hits++;
      if (e.type === 'crashed') { log.deaths++; log.firstDeath ||= w.time; }
      if (e.type === 'destroyed' && e.on === w.wingman) log.wingDown++;
      if (e.type === 'destroyed' && e.on.team === 1) { if (!e.by) log.crashed++; else if (e.by === p) { log.kills++; log.firstKill ||= w.time; } else log.wingKills++; }
    }
  }
  log.waves = w.wave; log.score = w.score;
  return log;
}
describe('group fights', () => {
  const show = (name: string, r: object): void => console.log(`fight ${name}`, JSON.stringify(r));
  it('are winnable alone, never gang up, and space their missiles', () => {
    const r = fight(400, 'plain', waves); show('alone', r);
    expect(r.waves).toBeGreaterThanOrEqual(4);
    expect(r.mostPressing).toBeLessThanOrEqual(2);
    expect(r.minMissileGap).toBeGreaterThan(4);
    expect(r.crashed).toBeLessThanOrEqual(1);
  });
  it('are easier with a wingman, who does not win them for you', () => {
    const r = fight(400, 'plain', waves, true); show('with wingman', r);
    expect(r.wingKills).toBeGreaterThan(0);
    expect(r.kills).toBeGreaterThan(r.wingKills);
    const lazy = fight(240, 'dodge only', waves, true); show('wingman, lazy player', lazy);
    const cover = fight(240, 'dodge only', waves, true, 'cover'); show('cover, lazy player', cover);
  });
  it('punish doing nothing, but not at once', () => {
    const r = fight(200, 'idle', [['jackal', 'jackal']]); show('idle', r);
    expect(r.hits).toBeGreaterThan(0);
    expect(r.firstDeath).toBeGreaterThan(25);
  });
  it('play out the same way every time', () => { expect(fight(60, 'plain', waves, true)).toEqual(fight(60, 'plain', waves, true)); });
  for (const k of ['kite', 'jackal', 'bolt', 'ace'] as const) it(`one ${k}`, () => {
    const r = fight(180, 'plain', [[k]]); show(k, r);
    expect(r.kills).toBeGreaterThan(0);
  });
});
describe('enemy tricks', () => {
  /** Puts the player `gap` metres behind one enemy and holds the lock. */
  const chase = (kind: Kind, gap: number, seconds: number) => {
    const w = new World(F, A, W, [[kind]]), moods = new Set<string>();
    for (let i = 0; i < 120 * 5; i++) w.step(neutralControls());
    const e = w.enemies()[0], p = w.player;
    p.jet = createJet(vec(0, 3000, 0)); e.jet = createJet(vec(0, 3000, -gap)); e.prevPos = e.jet.pos; p.target = e; e.mind!.mood = 'recover'; e.mind!.time = 0;
    for (let i = 0; i < seconds * 120; i++) { w.step({ ...neutralControls(), aim: normalize(sub(e.jet.pos, p.jet.pos)) }); moods.add(e.mind!.mood); }
    return moods;
  };
  it('a KITE panics when locked', () => { expect(chase('kite', 900, 4)).toContain('panic'); });
  it('an ACE brakes to make you overshoot', () => { expect(chase('ace', 400, 4)).toContain('overshoot'); });
  it('a JACKAL does neither', () => { const m = chase('jackal', 400, 4); expect(m.has('panic') || m.has('overshoot')).toBe(false); });
});
describe('cover', () => {
  const cloud = clouds[0].lobes[0], inside = vec(cloud.x, cloud.y, cloud.z);
  /** Seconds to lock a target 1.5 km ahead, or null within 6 s. */
  const lockTime = (at: Vec3) => {
    const c = new Combat(F, A, W), me = c.addFighter(createJet(vec(at.x, at.y, at.z + 1500), 0, 0), 0, null), foe = c.addFighter(createJet(at, 0, 0), 1, null);
    me.target = foe;
    for (let i = 0; i < 720; i++) { c.step(DT); if (me.lock >= 1) return i * DT; }
    return null;
  };
  it('cloud makes a target slower to lock', () => {
    expect(lockTime(vec(0, 5000, 0))).toBeLessThan(1);
    expect(lockTime(inside) ?? 99).toBeGreaterThan(2);
  });
  it('a missile loses a target that stays in cloud', () => {
    const c = new Combat(F, A, W), me = c.addFighter(createJet(vec(inside.x, inside.y, inside.z + 1900)), 0, null), foe = c.addFighter(createJet(inside, 0, 0), 1, null);
    me.target = foe; me.lock = 1;
    c.fly(me, neutralControls(), { ...noTrigger(), missile: true }, F, DT);
    for (let i = 0; i < 120 * 2; i++) c.step(DT);
    expect(c.events.some((e) => e.type === 'missed')).toBe(true);
  });
  it('hills block the view', () => {
    const x = 0, z = 0, y = terrainHeight(x, z);
    expect(clearLine(vec(x, y + 2000, z), vec(x + 1000, y + 2000, z))).toBe(true);
    expect(clearLine(vec(x - 3000, terrainHeight(x - 3000, z) - 50, z), vec(x + 3000, terrainHeight(x + 3000, z) - 50, z))).toBe(false);
  });
});
describe('ground targets', () => {
  /** Missiles a SAM fires at a player circling 2.5 km away at this height above the ground. */
  const watched = (height: number) => {
    const c = new Combat(F, A, W), z = 9000, x = 9000, me = c.addFighter(createJet(vec(), 0, 0), 0, null), ground = Math.max(0, terrainHeight(x, z));
    me.jet.pos = vec(x + 1500, Math.max(0, terrainHeight(x + 1500, z)) + height, z);
    const sam = c.addFighter(createJet(vec(x, ground + 600, z), 0, 0), 1, 'sam'); // on a tower, so only the height rule matters
    void sam;
    for (let i = 0; i < 120 * 5; i++) c.step(DT);
    return c.events.filter((e) => e.type === 'launch').length;
  };
  it('a SAM sees you high up, but not below its floor', () => {
    expect(watched(1500)).toBeGreaterThan(0);
    expect(watched(groundRules.samFloor - 30)).toBe(0);
  });
  it('a depot takes its neighbours with it', () => {
    const c = new Combat(F, A, W), me = c.addFighter(createJet(vec(0, 5000, 0)), 0, null);
    const depot = c.addFighter(createJet(vec(0, 500, 0), 0, 0), 1, 'depot'), near = c.addFighter(createJet(vec(60, 500, 0), 0, 0), 1, 'flak'), far = c.addFighter(createJet(vec(900, 500, 0), 0, 0), 1, 'flak');
    c.destroy(depot, me);
    expect([near.alive, far.alive]).toEqual([false, true]);
  });
});
describe('the special weapon', () => {
  it('locks and hits four targets at once', () => {
    const c = new Combat(F, A, W), me = c.addFighter(createJet(vec(0, 5000, 0)), 0, null);
    const foes = [-600, -300, 0, 300, 600].map((x) => c.addFighter(createJet(vec(x, 5000, -3000), 0, 200), 1, null));
    c.select(me, 2); me.target = foes[2];
    for (let i = 0; i < 120 * 2; i++) c.step(DT);
    expect([...me.locks.values()].filter((l) => l >= 1)).toHaveLength(4);
    c.fly(me, neutralControls(), { ...noTrigger(), missile: true }, F, DT);
    expect(c.missiles).toHaveLength(4);
    expect(me.stock[1].left).toBe(arms[1].ammo - 4);
    for (let i = 0; i < 120 * 6; i++) c.step(DT);
    expect(foes.filter((f) => f.hp < 100).length).toBeGreaterThanOrEqual(3);
  });
});
describe('the wingman', () => {
  it('holds formation beside the player', () => {
    const w = new World(F, A, W, [], true);
    for (let i = 0; i < 120 * 40; i++) w.step({ ...neutralControls(), stickX: i > 1200 && i < 2400 ? 1 : 0, throttle: i > 3000 ? 1 : 0.5 });
    const d = length(sub(w.wingman!.jet.pos, w.jet.pos));
    console.log('fight formation gap', d);
    expect(d).toBeLessThan(400);
  });
});

describe('missile types', () => {
  const setup = () => {
    const c = new Combat(F, A, W), me = c.addFighter(createJet(vec(0, 5000, 0)), 0, null);
    const jet = c.addFighter(createJet(vec(0, 5000, -6000), Math.PI / 2, 1), 1, null), depot = c.addFighter(createJet(vec(200, 5000, -5000), 0, 0), 1, 'depot');
    return { c, me, jet, depot };
  };
  it('each one only locks what it is made for', () => {
    for (const [weapon, want] of [[1, 'jet'], [3, 'depot']] as const) {
      const s = setup();
      s.c.select(s.me, weapon); s.c.nextTarget(s.me);
      for (let i = 0; i < 120 * 2; i++) s.c.step(DT);
      expect([...s.me.locks.keys()]).toEqual([s[want]]);
    }
  });
  it('the long air missile reaches where the standard one cannot', () => {
    const { c, me, jet } = setup();
    c.select(me, 1); me.target = jet;
    for (let i = 0; i < 120 * 2; i++) c.step(DT);
    expect(me.lock).toBe(0);
    c.fly(me, neutralControls(), { ...noTrigger(), missile: true }, F, DT);
    for (let i = 0; i < 120 * 11; i++) c.step(DT);
    expect(jet.hp).toBeLessThan(100);
  });
});
