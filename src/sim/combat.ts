import { arms, cruise, type Arm, groundRules, groundTypes, groupRules, levels, sniper, type Level, type GroundKind, isGround, pilotTypes, shotRules, targetInfo, type AnyKind, type AssistTuning, type FlightTuning, type PilotType, type WeaponTuning, crawlRules, stormRules } from '../data/tuning';
import type { Boss } from './boss';
import { cloudAt } from './clouds';
import { decide, newMind, type Mind } from './ai';
import { createJet, stepJet, type JetState } from './flight';
import { DEG, add, clamp, cross, dot, forwardOf, length, normalize, quatFromRotation, rotate, scale, sub, vec, type Quat, type Vec3 } from './math';
import { flyControls, type Controls } from './pilot';
import { canyonX, terrainHeight, underground } from './terrain';

export interface Trigger { gun: boolean; missile: boolean; flares: boolean }
export const noTrigger = (): Trigger => ({ gun: false, missile: false, flares: false });

export type Team = 0 | 1; // 0: the player's side
/** Wingman orders, as in Ace Combat 8. */
export type Order = 'focus' | 'free' | 'cover';

export interface Fighter {
  id: number;
  team: Team;
  kind: AnyKind | null; // null: flown by the player
  maxHp: number;
  shotWait: number; // seconds before the other side's pilots may fire another missile at it
  jet: JetState;
  prevPos: Vec3;
  prevRot: Quat;
  hp: number;
  alive: boolean;
  missiles: number;
  rails: [number, number]; // seconds until each is ready
  flares: number;
  flareTime: number; // seconds the current burst still works
  ammo: number;
  gunWait: number;
  target: Fighter | null;
  toured: Set<number>; // targets already offered while tapping through them
  lock: number; // 0..1
  left: boolean; // a bomber that has dropped its bombs and is going home
  mount: Vec3 | null; // place on the flagship, if part of it
  cover: number; // how deep in cloud, 0..1
  /** Missile in use: 0 is the standard one, then the special ones in `arms`, with what is left and seconds to reload of each. */
  weapon: number;
  loadout: number[]; // types this jet carries, in key order
  armour: number; // divides damage taken
  stock: { left: number; wait: number }[];
  locks: Map<Fighter, number>; // of the special missile in use, 0..1 per target
  mind: Mind | null;
  /** A named ace, and how he differs from others of his kind. */
  callsign?: string;
  own?: PilotType;
  /** Points, where they differ from the usual for its kind. */
  worth?: number;
}
/** `shot`: how easy it is to dodge, from how it was fired. 1 is average. */
export interface Missile { pos: Vec3; prev: Vec3; dir: Vec3; speed: number; age: number; owner: Fighter; target: Fighter | null; decoyed: boolean; fooled: boolean; blind: number; arm: Arm | null; shot?: number }
export interface Bullet { pos: Vec3; prev: Vec3; vel: Vec3; age: number; owner: Fighter }

export type CombatEvent =
  | { type: 'launch' | 'flares'; by: Fighter; pos: Vec3 }
  | { type: 'gun'; by: Fighter }
  | { type: 'trick'; by: Fighter; trick: 'charge' | 'overshoot' | 'cloud' | 'counter' }
  | { type: 'hit'; by: Fighter; on: Fighter; pos: Vec3; weapon: 'missile' | 'gun' }
  | { type: 'destroyed'; by: Fighter | null; on: Fighter; pos: Vec3 }
  | { type: 'missed'; by: Fighter; on: Fighter | null; pos: Vec3; decoyed: boolean }
  | { type: 'struck'; by: Fighter; pos: Vec3 }; // a missile hit the hull, not a part of it

/** Is there no ground in the way? */
export function clearLine(a: Vec3, b: Vec3): boolean {
  for (let i = 1; i < 14; i++) {
    const p = add(a, scale(sub(b, a), i / 14));
    if (underground(p.x, p.y, p.z)) return false;
  }
  return true;
}

export class Combat {
  fighters: Fighter[] = [];
  missiles: Missile[] = [];
  bullets: Bullet[] = [];
  events: CombatEvent[] = [];
  order: Order = 'free';
  level: Level = levels.pilot;
  wingmanMissiles = true;
  /** Kinds that matter for the objective: offered first as targets. */
  wanted: AnyKind[] | null = null;
  goal: Vec3 | null = null; // where bombers are heading
  /** The leviathan in this mission: its hull can stop shots and locks, and jets steer round it. */
  hull: Boss | null = null;
  /** Won from PLOUGH: ground radar loses the player higher up. */
  lowProfile = false;
  /** Metres above the ground below which missile sites can't see this fighter. */
  radarFloor(f: Fighter): number { return groundRules.samFloor * (this.lowProfile && f === this.player ? crawlRules.lowProfile : 1); }
  /** Is this fighter high enough for a missile site's radar? */
  private seesLow(f: Fighter): boolean { return f.jet.pos.y - Math.max(0, terrainHeight(f.jet.pos.x, f.jet.pos.z)) > this.radarFloor(f); }
  /** Won from WHITEOUT: cloud hinders the player's locks less. */
  stormSight = false;
  private seed = 12345;
  private nextId = 0;
  private steps = 0;
  private lines = new Map<number, boolean>(); // clear lines of sight, refreshed 20 times a second

  constructor(readonly flight: FlightTuning, readonly assist: AssistTuning, readonly weapons: WeaponTuning) {}

  /** Repeatable random numbers, so a fight can be replayed exactly. */
  random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  addFighter(jet: JetState, team: Team, kind: AnyKind | null): Fighter {
    const f: Fighter = {
      id: this.nextId++, team, kind, maxHp: 100, shotWait: 0, jet, prevPos: jet.pos, prevRot: jet.rot, hp: 100, alive: true, missiles: 0, rails: [0, 0],
      flares: 0, flareTime: 0, ammo: 0, gunWait: 0, target: null, toured: new Set(), lock: 0, mind: null,
      left: false, mount: null, cover: 0, weapon: 0, loadout: [0, 1, 2, 3, 4], armour: 1, stock: [], locks: new Map(),
    };
    this.rearm(f, jet);
    this.fighters.push(f);
    return f;
  }

  rearm(f: Fighter, jet: JetState): void {
    const w = this.weapons, type = f.kind && !isGround(f.kind) ? f.own ?? pilotTypes[f.kind] : null, hp = f.kind ? targetInfo(f.kind).hp : 100;
    Object.assign(f, {
      jet, prevPos: jet.pos, prevRot: jet.rot, hp, maxHp: hp, alive: true, missiles: w.missiles, rails: [0, 0], flares: type ? type.flares : w.flares,
      flareTime: 0, ammo: w.ammo, lock: 0, target: null, shotWait: 0, mind: type ? newMind((f.id % 12) / 120) : null,
      cover: 0, stock: arms.map((a) => ({ left: a.ammo, wait: 0 })), locks: new Map(),
    });
  }

  foesOf(f: Fighter): Fighter[] { return this.fighters.filter((o) => o.alive && o.team !== f.team); }
  get player(): Fighter { return this.fighters[0]; }
  /** How many pilots other than `except` are pressing an attack on `on`. */
  attackers(on: Fighter, except: Fighter): number {
    return this.fighters.filter((o) => o !== except && o.alive && o.target === on && o.mind?.mood === 'attack').length;
  }
  /** Missiles still chasing this fighter, nearest first. */
  threats(f: Fighter): Missile[] {
    const d = (m: Missile): number => length(sub(m.pos, f.jet.pos));
    return this.missiles.filter((m) => m.target === f && !m.decoyed).sort((a, b) => d(a) - d(b));
  }
  nextTarget(f: Fighter): void {
    // Step through them from the one nearest the nose outwards.
    const nose = forwardOf(f.jet.rot);
    const off = (o: Fighter): number => { const to = sub(o.jet.pos, f.jet.pos), r = length(to); return r * (1.6 - dot(nose, scale(to, 1 / r))) * (this.wanted && !(this.wanted.includes(o.kind!) && !o.left) ? 3 : 1) * (this.suits(f, o) ? 1 : 8); };
    const foes = this.foesOf(f).sort((a, b) => off(a) - off(b));
    if (!f.target) f.toured.clear();
    else f.toured.add(f.target.id);
    let next = foes.find((o) => !f.toured.has(o.id));
    if (!next) { f.toured.clear(); if (f.target) f.toured.add(f.target.id); next = foes.find((o) => o !== f.target) ?? foes[0]; }
    f.target = next ?? null;
    f.lock = 0;
  }

  /** Can the missile in use hit this target? The flagship's parts count as both air and ground. */
  suits(f: Fighter, o: Fighter): boolean {
    const arm = arms[f.weapon - 1];
    return !arm || !!o.mount || isGround(o.kind) === (arm.hits === 'ground');
  }
  /** Picks a missile type, and a target it can hit. */
  select(f: Fighter, weapon: number): void {
    f.weapon = weapon; f.locks.clear();
    if (f.target && !this.suits(f, f.target) && this.foesOf(f).some((o) => this.suits(f, o))) { f.toured.clear(); this.nextTarget(f); }
  }

  /** Whether `f` has an unblocked view of `o`. */
  private sees(f: Fighter, o: Fighter): boolean {
    const k = f.id * 4096 + o.id;
    let clear = this.lines.get(k);
    if (clear === undefined) this.lines.set(k, (clear = clearLine(f.jet.pos, o.jet.pos) && !this.hull?.blocks(f.jet.pos, o.jet.pos)));
    return clear;
  }

  step(dt: number): void {
    if (this.steps++ % 6 === 0) {
      this.lines.clear();
      const storm = this.hull?.banks.length ? this.hull : null;
      for (const f of this.fighters) if (f.alive) {
        if (!isGround(f.kind)) f.cover = Math.max(cloudAt(f.jet.pos), storm?.fogAt(f.jet.pos) ?? 0);
        else if (f.mount && storm) f.cover = storm.lit > 0 ? 0 : storm.fogAt(f.jet.pos); // its pulse shows it through the cloud
      }
    }
    for (const f of this.fighters) {
      if (!f.alive) continue;
      f.shotWait = Math.max(0, f.shotWait - dt);
      if (isGround(f.kind)) { this.runGround(f, dt); continue; }
      if (f.mind && f.kind) this.flyPilot(f, f.own ?? pilotTypes[f.kind], dt);
      if (f.alive) this.updateLock(f, dt);
    }
    this.moveMissiles(dt);
    this.moveBullets(dt);
  }

  /** Missile sites and guns: they stand still, watch and shoot. */
  private runGround(f: Fighter, dt: number): void {
    const r = groundRules, w = this.weapons;
    f.gunWait -= dt; f.rails[0] -= dt;
    const fires = groundTypes[f.kind as GroundKind].fires;
    if (!fires) return;
    const range = fires === 'missiles' ? r.samRange : r.flakRange, gap = (o: Fighter): number => length(sub(o.jet.pos, f.jet.pos));
    // On the flagship, its own hull is in the way: top guns can't see below it, the belly gun can't see above. A solid hull does this by itself, in `sees`.
    const clear = (o: Fighter): boolean => !f.mount || !!this.hull?.design.solid || (f.mount.y > 0 ? o.jet.pos.y > f.jet.pos.y - 45 : o.jet.pos.y < f.jet.pos.y + 45);
    const seen = this.foesOf(f).filter((o) => gap(o) < range && clear(o) && o.cover < 0.6 && this.sees(f, o)
      && (fires === 'guns' || (f.mount && this.hull?.design.route.kind !== 'crawl') || this.seesLow(o))).sort((a, b) => gap(a) - gap(b));
    const t = seen.includes(f.target!) ? f.target : seen[0] ?? null;
    if (t !== f.target) { f.target = t; f.lock = 0; }
    if (!t) return;
    const to = sub(t.jet.pos, f.jet.pos), up = add(f.jet.pos, vec(0, f.mount && f.mount.y < 0 ? -7 : 7, 0));
    if (fires === 'missiles') {
      f.lock = Math.min(1, f.lock + dt / r.samLockSeconds);
      if (f.lock < 1 || f.rails[0] > 0 || t.shotWait > 0 || (f.mount && this.hull?.design.storm && !this.hull.lit)) return;
      f.rails[0] = (f.mount ? r.launcherWait : r.samWait) * (0.8 + this.random() * 0.4);
      t.shotWait = this.level.gap;
      this.missiles.push({ pos: up, prev: up, dir: normalize(add(normalize(to), vec(0, 0.35, 0))), speed: 180, age: 0, owner: f, target: t, decoyed: false, fooled: false, blind: 0, arm: null });
      this.events.push({ type: 'launch', by: f, pos: up });
    } else if (f.gunWait <= 0) {
      f.ammo--;
      f.gunWait = f.ammo % 12 === 0 ? 1.6 : 1 / r.flakRate;
      const s = f.mount ? r.turretSpread : r.flakSpread, wobble = (): number => (this.random() - 0.5) * s;
      const dir = normalize(add(normalize(sub(leadPoint(f, t, w.gunSpeed), up)), vec(wobble(), wobble(), wobble())));
      this.bullets.push({ pos: up, prev: up, vel: scale(dir, w.gunSpeed), age: 0, owner: f });
    }
  }

  private flyPilot(f: Fighter, type: PilotType, dt: number): void {
    f.prevPos = f.jet.pos; f.prevRot = f.jet.rot;
    if (type.style === 'cruise') {
      // On rails along the canyon, northwards.
      const p = f.jet.pos, z = p.z - 1, dx = canyonX(z) - canyonX(p.z), to = p.z - (cruise.speed * dt) / Math.hypot(1, dx), x = canyonX(to);
      const level = Math.max(0, terrainHeight(x, to)) + cruise.height;
      f.jet = { ...createJet(vec(x, p.y + (level - p.y) * Math.min(1, dt), to), Math.atan2(dx, 1), cruise.speed), throttle: 1 };
      return;
    }
    const { controls, trigger } = decide(f, type, this, dt);
    const k = type.turn * (f.team ? this.level.turn : 1), t = this.flight;
    const own = {
      ...t, turnAtStall: t.turnAtStall * k, bestTurnRate: t.bestTurnRate * k, turnAtCruise: t.turnAtCruise * k, turnAt400: t.turnAt400 * k,
      turnAtMax: t.turnAtMax * k, maxThrust: t.maxThrust * type.thrust,
    };
    this.fly(f, controls, trigger, own, dt);
    if (type.style === 'sniper') this.snipe(f, type, dt);
    if (trigger.missile && f.target) f.target.shotWait = this.level.gap;
    if (f.jet.pos.y < 2 || underground(f.jet.pos.x, f.jet.pos.y - 2, f.jet.pos.z) || (this.hull?.design.solid && this.hull.hits(f.jet.pos))) {
      // Flew into a hill or a hull while chasing the player: the player's kill.
      const lured = f.team === 1 && f.target === this.player && f.mind?.mood === 'attack';
      this.destroy(f, lured ? this.player : null);
    }
  }

  /** A LANCER lines up from far off, then sends one long-range missile. */
  private snipe(f: Fighter, type: PilotType, dt: number): void {
    const m = f.mind!, t = f.target, s = sniper;
    if (!t) return;
    const to = sub(t.jet.pos, f.jet.pos), range = length(to);
    const seen = range > s.min * 0.7 && range < s.range * (1 - this.weapons.cloudRange * t.cover) && dot(forwardOf(f.jet.rot), scale(to, 1 / range)) > Math.cos(s.angle * DEG) && this.sees(f, t);
    m.aimed = seen ? m.aimed + dt : 0;
    if (m.aimed < s.aimSeconds || m.missileWait > 0 || t.shotWait > 0) return;
    m.aimed = 0; m.missileWait = type.missileWait;
    t.shotWait = this.level.gap;
    const pos = add(f.jet.pos, vec(0, -2, 0));
    this.missiles.push({ pos, prev: pos, dir: forwardOf(f.jet.rot), speed: f.jet.speed + 60, age: 0, owner: f, target: t, decoyed: false, fooled: false, blind: 0, arm: { ...arms[0], damage: s.damage } });
    this.events.push({ type: 'launch', by: f, pos });
  }

  fly(f: Fighter, c: Controls, trigger: Trigger, flight: FlightTuning, dt: number): void {
    stepJet(f.jet, flyControls(f.jet, c, this.assist, flight), flight, dt);
    this.useWeapons(f, trigger, dt);
  }

  private useWeapons(f: Fighter, t: Trigger, dt: number): void {
    const w = this.weapons, nose = forwardOf(f.jet.rot);
    f.rails = [Math.max(0, f.rails[0] - dt), Math.max(0, f.rails[1] - dt)];
    f.flareTime = Math.max(0, f.flareTime - dt);
    f.gunWait -= dt;
    for (const s of f.stock) s.wait = Math.max(0, s.wait - dt);
    const arm = arms[f.weapon - 1], stock = f.stock[f.weapon - 1];
    if (t.missile && arm) {
      const ready = [...f.locks].filter(([o, lock]) => lock >= 1 && o.alive).map(([o]) => o);
      if (ready.length && stock.wait <= 0 && stock.left > 0) {
        stock.wait = arm.reload;
        ready.slice(0, stock.left).forEach((target, i) => {
          stock.left--;
          const pos = add(f.jet.pos, rotate(f.jet.rot, vec((i % 2 ? 1 : -1) * (2 + i), -1, 0)));
          // They fan out first, then close in.
          const dir = normalize(add(nose, rotate(f.jet.rot, vec((i % 2 ? 1 : -1) * (0.08 + 0.05 * i), 0.05, 0))));
          this.missiles.push({ pos, prev: pos, dir, speed: f.jet.speed + 60, age: 0, owner: f, target, decoyed: false, fooled: false, blind: 0, arm });
          this.events.push({ type: 'launch', by: f, pos });
        });
      }
    } else if (t.missile && f.missiles > 0) {
      const rail = f.rails.indexOf(0);
      if (rail >= 0) {
        f.rails[rail] = w.reloadSeconds; f.missiles--;
        const pos = add(f.jet.pos, rotate(f.jet.rot, vec(rail ? 3 : -3, -1, 0)));
        this.missiles.push({ pos, prev: pos, dir: nose, speed: f.jet.speed + 60, age: 0, owner: f, target: f.lock >= 1 ? f.target : null, decoyed: false, fooled: false, blind: 0, arm: null });
        this.events.push({ type: 'launch', by: f, pos });
      }
    }
    if (t.flares && f.flares > 0 && f.flareTime <= 0) {
      f.flares--; f.flareTime = 1.5;
      this.events.push({ type: 'flares', by: f, pos: f.jet.pos });
    }
    if (t.gun && f.gunWait <= 0 && f.ammo > 0) {
      f.gunWait = 1 / w.gunRate; f.ammo--;
      const spread = quatFromRotation(vec((this.random() - 0.5) * 0.006, (this.random() - 0.5) * 0.006, 0));
      const pos = add(f.jet.pos, scale(nose, 9));
      this.bullets.push({ pos, prev: pos, vel: add(scale(f.jet.path, f.jet.speed), scale(rotate(spread, nose), w.gunSpeed)), age: 0, owner: f });
      this.events.push({ type: 'gun', by: f });
    }
  }

  private updateLock(f: Fighter, dt: number): void {
    if (f.target && !f.target.alive) f.target = null;
    if (!f.target && !f.mind) this.nextTarget(f);
    if (!f.target) { f.lock = 0; return; }
    const w = this.weapons;
    f.lock = clamp(f.lock + this.seek(f, f.target, w.lockRange, w.lockAngle, w.lockSeconds, dt), 0, 1);
    const arm = arms[f.weapon - 1];
    if (!arm) { f.locks.clear(); return; }
    // Some lock several at once, starting with the current target.
    const wanted = arm.targets === 1 ? [f.target] : [...new Set([f.target, ...this.foesOf(f)])];
    for (const o of f.locks.keys()) if (!o.alive || !wanted.includes(o)) f.locks.delete(o);
    for (const o of wanted) {
      if (!this.suits(f, o)) continue;
      const had = f.locks.get(o);
      if (had === undefined && f.locks.size >= arm.targets) continue;
      const lock = (had ?? 0) + this.seek(f, o, arm.range, arm.angle, arm.lockSeconds, dt);
      if (lock <= 0) f.locks.delete(o); else f.locks.set(o, Math.min(1, lock));
    }
  }

  /** How much a lock grows or fades this step. Hills block it; cloud around either jet slows it and shortens its reach. */
  private seek(f: Fighter, o: Fighter, reach: number, angle: number, seconds: number, dt: number): number {
    const w = this.weapons, to = sub(o.jet.pos, f.jet.pos), range = length(to), lit = !!o.mount && !!this.hull?.lit;
    const cover = (lit ? 0 : Math.max(f.cover, o.cover)) * (this.stormSight && f === this.player ? stormRules.sight : 1);
    const seen = range < reach * (1 - w.cloudRange * cover) && dot(forwardOf(f.jet.rot), scale(to, 1 / range)) > Math.cos(angle * DEG) && this.sees(f, o);
    return seen ? (dt / seconds) * (1 - w.cloudLock * cover) : -dt * 3;
  }

  /** Judged once, at launch: far off or from in front gives the target time to act. */
  private judgeShot(m: Missile): number {
    const r = shotRules, t = m.target!, to = sub(t.jet.pos, m.pos), range = length(to);
    const far = clamp((range - r.near) / (r.far - r.near), 0, 1), front = dot(forwardOf(t.jet.rot), scale(to, 1 / Math.max(1, range))) < -0.3;
    return (r.nearChance + (r.farChance - r.nearChance) * far) * (front ? r.front : 1);
  }

  private moveMissiles(dt: number): void {
    const w = this.weapons;
    this.missiles = this.missiles.filter((m) => {
      if (m.target && m.shot === undefined) m.shot = this.judgeShot(m);
      m.age += dt; m.prev = m.pos;
      const speed = m.arm?.speed ?? w.missileSpeed, agility = m.arm?.turn ?? w.missileTurn, damage = m.arm?.damage ?? w.missileDamage;
      m.speed += (speed - m.speed) * Math.min(1, dt * 2.5);
      const t = m.target;
      if (t && !m.decoyed) {
        const R = sub(t.jet.pos, m.pos), range = length(R);
        // A crawler's radar guides its missiles, and loses you near the sand.
        const low = !!m.owner.mount && this.hull?.design.route.kind === 'crawl' && !this.seesLow(t);
        if (t.cover > 0.6 || low) m.blind += dt;
        if (t.flareTime > 0 && range < w.flareRange) m.decoyed = m.fooled = true;
        else if (m.blind > w.cloudBlind) m.decoyed = true;
        else if (!t.alive || dot(R, m.dir) < 0.35 * range) m.decoyed = m.age > 0.6; // lost sight of it
        else {
          // Proportional navigation: turn in step with how fast the line to the target swings.
          const Vr = sub(scale(t.jet.path, t.jet.speed), scale(m.dir, m.speed));
          let turn = scale(cross(R, Vr), 3.5 / (range * range));
          turn = add(turn, scale(cross(m.dir, scale(R, 1 / range)), 0.8)); // and lean towards it
          // As in Ace Combat 8, a high-G turn or post-stall flip close in shakes a missile off.
          const dodging = range < w.dodgeRange && Math.max(t.jet.highG, t.jet.postStall) > 0.5;
          // Extra bite just after launch, so close crossing shots can come round.
          const max = agility * DEG * (m.age < 1.2 ? 1.8 : 1) * (dodging ? w.dodgeGrip : 1) * (1 - 0.5 * t.cover), size = length(turn);
          if (size > max) turn = scale(turn, max / size);
          m.dir = normalize(rotate(quatFromRotation(scale(turn, dt)), m.dir));
        }
        if (m.decoyed) this.events.push({ type: 'missed', by: m.owner, on: t, pos: m.pos, decoyed: m.fooled });
      }
      // Fooled: it dives after the falling flare.
      if (m.fooled) m.dir = normalize(add(m.dir, vec(0, -w.missileTurn * DEG * dt * 1.5, 0)));
      m.pos = add(m.pos, scale(m.dir, m.speed * dt));
      for (const f of this.foesOf(m.owner)) if (passed(m, f) < 13 + wide(f)) {
        for (const o of m.arm?.blast ? this.foesOf(m.owner) : []) if (o !== f && length(sub(o.jet.pos, m.pos)) < m.arm!.blast && !this.hull?.blocks(m.pos, o.jet.pos)) this.damage(o, damage, m.owner, o.jet.pos, 'missile');
        if (f.alive) this.damage(f, damage, m.owner, m.pos, 'missile');
        return false;
      }
      if (this.hull?.blocks(m.prev, m.pos)) {
        if (t && !m.decoyed) this.events.push({ type: 'missed', by: m.owner, on: t, pos: m.pos, decoyed: false });
        this.events.push({ type: 'struck', by: m.owner, pos: m.prev });
        return false;
      }
      if (m.age > (m.arm?.seconds ?? w.missileSeconds) || underground(m.pos.x, m.pos.y, m.pos.z)) {
        if (t && !m.decoyed) this.events.push({ type: 'missed', by: m.owner, on: t, pos: m.pos, decoyed: false });
        return false;
      }
      return true;
    });
  }

  private moveBullets(dt: number): void {
    const w = this.weapons;
    this.bullets = this.bullets.filter((b) => {
      b.age += dt; b.prev = b.pos;
      b.pos = add(b.pos, scale(b.vel, dt));
      for (const f of this.foesOf(b.owner)) if (passed(b, f) < w.gunRadius + wide(f)) { this.damage(f, w.gunDamage, b.owner, b.pos, 'gun'); return false; }
      return b.age < w.gunRange / w.gunSpeed && !underground(b.pos.x, b.pos.y, b.pos.z) && !this.hull?.blocks(b.prev, b.pos);
    });
  }

  private damage(f: Fighter, amount: number, by: Fighter, pos: Vec3, weapon: 'missile' | 'gun'): void {
    f.hp -= amount * (f.kind === 'wingman' ? groupRules.wingmanDamage : f.kind ? 1 : this.level.damage) / f.armour;
    this.events.push({ type: 'hit', by, on: f, pos, weapon });
    if (f.hp <= 0) this.destroy(f, by);
  }

  destroy(f: Fighter, by: Fighter | null): void {
    if (!f.alive) return;
    f.alive = false; f.hp = 0;
    this.events.push({ type: 'destroyed', by, on: f, pos: f.jet.pos });
    if (f.kind === 'depot') for (const o of this.fighters) if (isGround(o.kind) && o.alive && length(sub(o.jet.pos, f.jet.pos)) < groundRules.depotBlast) this.destroy(o, by);
  }
}

const wide = (f: Fighter): number => (isGround(f.kind) ? groundTypes[f.kind].wide ?? 0 : 0);
/** Closest the two came during this step, so fast shots can't skip through a target. */
function passed(shot: { pos: Vec3; prev: Vec3 }, f: Fighter): number {
  const a = sub(shot.prev, f.prevPos), d = sub(sub(shot.pos, f.jet.pos), a);
  const t = clamp(-dot(a, d) / Math.max(1e-9, dot(d, d)), 0, 1);
  return length(add(a, scale(d, t)));
}
/** Where to point the gun so rounds and target arrive together. */
export function leadPoint(from: Fighter, to: Fighter, gunSpeed: number): Vec3 {
  const rel = sub(scale(to.jet.path, to.jet.speed), scale(from.jet.path, from.jet.speed));
  const time = length(sub(to.jet.pos, from.jet.pos)) / gunSpeed;
  return add(to.jet.pos, scale(rel, time));
}
