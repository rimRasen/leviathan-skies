import { arms, cruise, defaultWeapons, groundRules, groupRules, isGround, pilotTypes, stormRules, targetInfo, type AnyKind, type AssistTuning, type FlightTuning } from '../data/tuning';
import { carried, flightOf, jets, type Hangar, type PlayerJet } from '../data/hangar';
import { missedRing, rankByTime, rankFor, scoring, type Mission, type Rank } from '../data/missions';
import { leviathans } from '../data/leviathans';
import { Boss } from './boss';
import { Combat, noTrigger, type CombatEvent, type Fighter, type Order, type Trigger } from './combat';
import { createJet, type JetState } from './flight';
import { regionName } from './regions';
import { bridges, hitsLandmark, rocks, wonders } from './landmarks';
import { add, clamp, normalize, scale, sub, vec, type Vec3 } from './math';
import type { Controls } from './pilot';
import { AREA_HALF, SEA_LEVEL, canyonX, terrainHeight } from './terrain';

export const STEP = 1 / 120;
const RESPAWN_SECONDS = 1.8;
/** Lost per second inside a burning tunnel: about a second to live. */
const FIRE_DAMAGE = 90;

/** Who is on the radio: your wingman, or the controller who speaks when the wingman is out. */
export type Speaker = 'ROOK' | 'COMMAND';
export type GameEvent = { type: 'crashed'; pos: Vec3 } | { type: 'spawned' } | { type: 'rival'; name: string } | { type: 'wave'; number: number; kinds: AnyKind[] } | { type: 'cleared' } | { type: 'stage'; goal: string } | { type: 'ring'; done: number; of: number } | { type: 'bombed'; pos: Vec3 } | { type: 'bossDown' } | { type: 'doors'; open: boolean } | { type: 'ignited' } | { type: 'charge' } | { type: 'pulse'; hidden: boolean } | { type: 'gather' } | { type: 'settle' } | { type: 'bossGone'; pos: Vec3 } | { type: 'done' } | { type: 'radio'; who: Speaker; text: string } | CombatEvent;

export interface Result { rank: Rank; score: number; points: number; bonus: number; deaths: number; time: number; kills: number; /** The named ace, if he was shot down. */ rival: string | null }

export class World {
  readonly combat: Combat;
  readonly player: Fighter;
  readonly wingman: Fighter | null;
  kills = 0; // by the player
  score = 0; // by the whole flight
  /** Kills in quick succession multiply the points. */
  chain = 0;
  chainTime = 0;
  /** Waves started so far. */
  wave = 0;
  /** The mission being flown, or null for endless waves. */
  mission: Mission | null = null;
  stage = -1;
  /** Seconds since the mission began. */
  clock = 0;
  deaths = 0;
  result: Result | null = null;
  station: Fighter | null = null;
  boss: Boss | null = null;
  /** Why the last attempt ended, when it wasn't a crash. */
  failed: string | null = null;
  /** Points and kills when this stage began, so that repeating a stage can't earn them twice. */
  private before = { score: 0, kills: 0 };
  /** Rings of the current stage, and how many are done. */
  rings: { pos: Vec3; size: number; below: number }[] = [];
  ringsDone = 0;
  /** Seconds each finished stage took, rings really flown through, and whether you flew under a bridge: what brings the rival out. */
  stageTimes: number[] = [];
  stageDeaths: number[] = [];
  ringsFlown = 0;
  underBridge = false;
  rivalDown = false;
  private rivalDue: boolean | null = null;
  private stageStart = 0;
  /** Fighters sent out by a leviathan so far. */
  private launched = 0;
  /** Lines already said about the flight through a leviathan. */
  private said = new Set<string>();
  /** In a leviathan's tunnel. */
  inside = false;
  /** A solid hull is dead ahead. */
  hullAhead = false;
  private regrown = false;
  private doorCall = 0; // what was last said about its doors: 1 open, 2 about to shut
  private radioLater: { text: string; wait: number } | null = null;
  private rivalWait = 0; // seconds the mission still waits for him at the end
  private site: Vec3 | null = null;
  private active = false; // the current stage's targets are out
  private waveWait = 3;
  /** The jet from the hangar. Without one, the plain jet with every missile type. */
  private own: PlayerJet | null = null;
  private flareWait = 0;
  private quiet = 0; // seconds until minor radio chatter is allowed
  private warned: unknown = null;
  private hid = false;
  private cleared = 0; // last wave reported as finished
  time = 0;
  steps = 0;
  /** Seconds until respawn, or 0 while flying. */
  crashed = 0;
  pullUp = false;
  outside = false;
  events: GameEvent[] = [];

  /** `waves`: groups of enemies to fight in turn. Empty: just flying. */
  constructor(public flight: FlightTuning, public assist: AssistTuning, weapons = defaultWeapons, private waves: AnyKind[][] = [], wingman = false) {
    this.combat = new Combat(flight, assist, weapons);
    this.player = this.combat.addFighter(World.spawnJet(flight), 0, null);
    this.wingman = wingman ? this.combat.addFighter(World.spawnJet(flight), 0, 'wingman') : null;
    this.resetWingman();
  }

  get jet(): JetState { return this.player.jet; }

  private static spawnJet(flight: FlightTuning): JetState {
    return createJet(vec(canyonX(0), 900, 0), 0, flight.cruiseSpeed);
  }

  /** Puts the player in a jet from the hangar. Takes effect at the next start. */
  equip(h: Hangar): void {
    this.own = jets[h.jet];
    this.player.loadout = [0, ...h.loadout];
    this.player.armour = this.own.armour;
    this.combat.select(this.player, 0);
    this.stockUp();
  }
  private room(i: number): number { return this.own ? carried(this.own, i + 1) : arms[i].ammo; }
  private stockUp(): void { this.player.stock.forEach((s, i) => { s.left = this.room(i); }); }

  /** Starts a mission from the top, or endless waves. */
  begin(mission: Mission | null): void {
    const c = this.combat;
    this.mission = mission;
    c.fighters = c.fighters.filter((f) => f === this.player || f === this.wingman);
    Object.assign(this, { kills: 0, score: 0, chain: 0, chainTime: 0, wave: 0, cleared: 0, stage: -1, clock: 0, deaths: 0, result: null, station: null, boss: null, failed: null, site: null, active: false, waveWait: 3, stageTimes: [], stageDeaths: [], ringsFlown: 0, underBridge: false, rivalDown: false, rivalDue: null, rivalWait: 45, launched: 0, doorCall: 0 });
    c.goal = c.wanted = c.hull = null;
    this.said.clear(); this.inside = this.regrown = this.hullAhead = false;
    this.rings = []; this.ringsDone = 0;
    if (mission?.station) {
      const { x, z } = mission.station;
      this.station = c.addFighter(createJet(vec(x, Math.max(1, terrainHeight(x, z)) + 4, z), 0, 0), 0, 'station');
      c.goal = this.station.jet.pos;
    }
    if (mission?.boss) {
      const b = mission.boss, design = leviathans[b.is];
      c.hull = this.boss = new Boss(design, vec(b.x, design.height, b.z), b.heading, b.low);
    }
    this.respawn();
  }

  /** Where the player starts, or starts again. */
  private startJet(): JetState {
    const m = this.mission;
    if (!m) return World.spawnJet(this.flight);
    let pos = vec(m.start.x, m.start.y, m.start.z), heading = m.start.heading;
    const next = this.active ? this.nextRing() : null;
    if (next) {
      const last = this.rings[this.ringsDone - 1]?.pos, after = this.rings[this.ringsDone + 1]?.pos, to = next.pos;
      // From the last ring you passed: the way on from there is clear.
      if (last) return createJet(vec(last.x, last.y + 20, last.z), Math.atan2(to.x - last.x, -(to.z - last.z)), this.flight.cruiseSpeed);
      // Before the first ring: from the side with the gentlest clear way down, if possible in line with the route.
      const along = after ? Math.atan2(after.x - to.x, -(after.z - to.z)) : 0;
      let best = Infinity, turn = along, drop = 0.1;
      for (let k = 0; k < 16; k++) {
        const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3927, a = along + off;
        let steep = 0.1;
        for (let d = 150; d <= 2500; d += 75) steep = Math.max(steep, (terrainHeight(to.x - Math.sin(a) * d, to.z + Math.cos(a) * d) + 60 - to.y) / d);
        if (steep + Math.abs(off) * 0.06 < best) { best = steep + Math.abs(off) * 0.06; turn = a; drop = steep; }
      }
      return createJet(vec(to.x - Math.sin(turn) * 2500, to.y + drop * 2500, to.z + Math.cos(turn) * 2500), turn, this.flight.cruiseSpeed);
    }
    const stage = this.active ? m.stages[this.stage] : null;
    if (stage?.run) { const z = stage.run + stage.spawn.filter((k) => k === 'dart').length * cruise.gap + 300; pos = vec(canyonX(z), 850, z); heading = 0; } // behind the last cruise missile
    else if (this.boss) { pos = this.boss.ahead(-4500); heading = Math.atan2(this.boss.path.x, -this.boss.path.z); }
    else if (this.site) {
      const out = normalize(vec(pos.x - this.site.x, 0, pos.z - this.site.z));
      pos = add(this.site, scale(out, 6500));
      heading = Math.atan2(-out.x, out.z);
    }
    if (this.boss?.design.route.kind === 'crawl') {
      // Low already, or it would see you at once.
      const on = [0, 200, 400, 600].map((d) => terrainHeight(pos.x + Math.sin(heading) * d, pos.z - Math.cos(heading) * d));
      return createJet(vec(pos.x, Math.max(0, ...on) + 90, pos.z), heading, this.flight.cruiseSpeed);
    }
    pos.y = Math.max(pos.y, terrainHeight(pos.x, pos.z) + 500);
    return createJet(pos, heading, this.flight.cruiseSpeed);
  }

  respawn(): void {
    if (this.failed) {
      // The stage starts over with everyone in it.
      this.failed = null; this.active = false; this.waveWait = 2;
      this.combat.fighters = this.combat.fighters.filter((f) => f.team === 0);
      if (this.station) { this.station.hp = this.station.maxHp; this.station.alive = true; }
      this.stage--;
      Object.assign(this, this.before, { chain: 0, chainTime: 0 });
    }
    this.combat.rearm(this.player, this.startJet());
    this.stockUp();
    this.combat.missiles = [];
    this.combat.bullets = [];
    this.combat.fighters = this.combat.fighters.filter((f) => !f.left);
    // Same wave or stage again, against whoever is left.
    if (!this.mission || this.active) this.place(this.enemies());
    this.resetWingman();
    this.crashed = 0;
    this.pullUp = this.hullAhead = false;
    this.events.push({ type: 'spawned' });
  }

  enemies(): Fighter[] { return this.combat.fighters.filter((f) => f.team === 1 && f.alive); }

  private resetWingman(): void {
    if (!this.wingman) return;
    const p = this.player.jet, right = normalize(vec(-p.path.z, 0, p.path.x));
    const pos = add(add(p.pos, scale(right, 60)), scale(p.path, -30));
    this.combat.rearm(this.wingman, createJet(pos, Math.atan2(p.path.x, -p.path.z), Math.max(200, p.speed)));
    Object.assign(this.wingman.mind!, { leader: this.player, slot: vec(60, 4, -20) });
  }

  /** Puts a group in formation some way ahead of the player, inside the map. They cross your path or come from the side, not straight at you. */
  private place(all: Fighter[]): void {
    if (this.combat.goal && all.some((f) => f.kind === 'ox')) { this.placeRaid(all); return; }
    all.filter((f) => f.kind === 'dart').forEach((f, i) => {
      const z = (this.mission?.stages[this.stage]?.run ?? 9000) + i * cruise.gap, x = canyonX(z), hp = f.hp;
      this.combat.rearm(f, createJet(vec(x, Math.max(0, terrainHeight(x, z)) + cruise.height, z), 0, cruise.speed));
      f.hp = hp;
    });
    const group = all.filter((f) => !isGround(f.kind) && f.kind !== 'dart'), site = all.filter((f) => isGround(f.kind) && !f.mount && !(this.site && this.active));
    const p = this.player.jet, limit = AREA_HALF - 4000, ahead = normalize(vec(p.path.x, 0, p.path.z));
    // The first wave appears nearly ahead; later ones from anywhere but directly behind.
    const spread = this.wave + this.stage <= 1 ? 0.45 : 1.9, bearing = (this.combat.random() - 0.5) * 2 * spread;
    const at = (b: number): Vec3 => add(p.pos, scale(vec(ahead.x * Math.cos(b) - ahead.z * Math.sin(b), 0, ahead.x * Math.sin(b) + ahead.z * Math.cos(b)), 5500));
    let spot = at(bearing);
    // Keeps the fight in the mission's region: takes the nearest direction that leads there, but never from behind.
    const home = this.mission?.region;
    if (home && regionName(spot.x, spot.z) !== home) {
      for (let k = 1; k < 20; k++) {
        const b = bearing + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35, s = at(b);
        if (Math.abs(b) <= 1.9 && regionName(s.x, s.z) === home) { spot = s; break; }
      }
    }
    if (Math.max(Math.abs(spot.x), Math.abs(spot.z)) > limit) spot = add(p.pos, scale(normalize(vec(-p.pos.x, 0, -p.pos.z)), 6500));
    const back = normalize(vec(p.pos.x - spot.x, 0, p.pos.z - spot.z)), heading = Math.atan2(back.x, -back.z) + (this.combat.random() < 0.5 ? -1 : 1) * (0.7 + this.combat.random() * 0.8), above = 100 + this.combat.random() * 900;
    const right = vec(Math.cos(heading), 0, Math.sin(heading)), forward = vec(Math.sin(heading), 0, -Math.cos(heading));
    group.forEach((f, i) => {
      const slot = vec((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 70, 0, -Math.ceil(i / 2) * 60);
      const pos = add(add(spot, scale(right, slot.x)), scale(forward, slot.z));
      pos.y = clamp(p.pos.y + above, terrainHeight(pos.x, pos.z) + 900, 6000);
      const hp = f.hp;
      this.combat.rearm(f, createJet(pos, heading, 240));
      f.hp = hp; // damage carries over
      Object.assign(f.mind!, { leader: i ? group[0] : null, slot });
    });
    // The officer always leaves from the leviathan's bow.
    for (const f of group) if (f.kind === 'courier' && this.boss) { const b = this.boss; f.jet = createJet(b.ahead(700), Math.atan2(b.path.x, -b.path.z), 320); f.prevPos = f.jet.pos; f.prevRot = f.jet.rot; }
    const base = this.mission?.stages[this.stage]?.at;
    if (site.length) this.placeSite(site, base ? vec(base.x, 0, base.z) : spot, base ? 1600 : 5000);
  }

  /** A bomber raid: bombers side by side, heading for the station, with fighters above them. */
  private placeRaid(all: Fighter[]): void {
    const goal = this.combat.goal!, raids = this.mission!.stages.slice(0, this.stage).filter((s) => s.spawn.includes('ox')).length, from = raids * 2.1 + 0.6 + this.combat.random() * 0.6;
    const out = vec(Math.sin(from), 0, -Math.cos(from)), side = vec(out.z, 0, -out.x), heading = Math.atan2(-out.x, out.z);
    all.forEach((f, i) => {
      const bomber = f.kind === 'ox', pos = add(add(goal, scale(out, bomber ? 13500 : 12600)), scale(side, (i - all.length / 2) * 220));
      pos.y = Math.max(1500, terrainHeight(pos.x, pos.z) + 700) + (bomber ? 0 : 400);
      const hp = f.hp;
      this.combat.rearm(f, createJet(pos, heading, bomber ? 170 : 220));
      f.hp = hp;
    });
  }

  /** Runs the stages of a mission in order. */
  private runMission(m: Mission): void {
    if (this.result) return;
    this.clock += STEP;
    const c = this.combat;
    for (const f of c.fighters) if (f.alive && f.kind === 'ox' && !f.left && this.station && Math.hypot(f.jet.pos.x - this.station.jet.pos.x, f.jet.pos.z - this.station.jet.pos.z) < 600) {
      f.left = true;
      this.station.hp -= 34;
      this.events.push({ type: 'bombed', pos: this.station.jet.pos });
      if (this.station.hp <= 0) { this.fail('STATION LOST'); return; }
      this.radio('The station is hit! Stop the others!', true);
    }
    for (const f of c.fighters) if (f.alive && f.kind === 'dart' && this.station && f.jet.pos.z < this.station.jet.pos.z) {
      f.alive = false;
      this.station.hp -= 34;
      this.events.push({ type: 'bombed', pos: this.station.jet.pos });
      if (this.station.hp <= 0) { this.fail('STATION LOST'); return; }
      this.radio('One got through! The station is hit!', true);
    }
    if (!this.underBridge && this.jet.pos.y < bridges[0].y - 4 && bridges.some((b) => Math.hypot(this.jet.pos.x - b.x, this.jet.pos.z - b.z) < 120)) {
      this.underBridge = true;
      if (m.rival?.name === 'NEEDLE') this.radio('Under the bridge! Are you mad?', true);
    }
    if (this.steps % 60 === 0) c.fighters = c.fighters.filter((f) => !f.left || Math.hypot(f.jet.pos.x - this.jet.pos.x, f.jet.pos.z - this.jet.pos.z) < 9000);
    if (this.active) {
      const now = m.stages[this.stage];
      this.flyRings(now);
      if (now.launches) this.launch(now.launches);
      if (now.hull === 'open') this.callDoors();
      if (now.seconds && this.clock - this.stageStart > now.seconds) for (const f of this.needed()) f.left = true;
      if (this.needed().length || (this.nextRing() && !m.stages[this.stage].spawn.length)) return;
      this.ringsDone = this.rings.length;
      if (now.hull === 'open' && !this.boss!.burning) {
        this.boss!.ignite();
        this.events.push({ type: 'ignited' });
        this.radio(this.inside ? 'The reactors are going up! Fire behind you! Full power, get out!' : 'The reactors are going up! Stay clear of the tunnel!', true);
      }
      const rival = c.fighters.find((f) => f.callsign && f.alive);
      if (rival && this.stage + 1 === m.stages.length && this.rivalWait > 0) {
        // The job is done, but he is still here. The clock stops while you settle it.
        if (this.rivalWait === 45) this.radio(`Job done, but ${rival.callsign} is still here. Finish it!`, true);
        this.rivalWait -= STEP; this.clock -= STEP;
        return;
      }
      this.stageTimes[this.stage] = this.clock - this.stageStart; this.stageDeaths[this.stage] = this.deaths;
      this.active = false; this.waveWait = 3;
      if (this.stage + 1 === m.stages.length) { this.finish(m); return; }
      this.events.push({ type: 'cleared' });
    }
    if ((this.waveWait -= STEP) > 0) return;
    const stage = m.stages[++this.stage];
    this.site = null;
    c.wanted = stage.either ? stage.either.flat() : stage.need?.length ? stage.need : (stage.spawn.includes('ox') ? ['ox'] : null);
    this.stageStart = this.clock;
    this.player.target = null;
    const group = stage.spawn.map((k) => c.addFighter(createJet(vec()), 1, k));
    const last = this.stage === m.stages.length - 1;
    if (last) this.rivalDue ??= !!m.rival?.earned(this); // judged once: repeating the stage changes nothing
    const rival = last && this.rivalDue && !this.rivalDown ? m.rival! : null;
    if (rival) {
      // Takes the place of a nameless ACE, if there is one.
      let f = group.find((o) => o.kind === 'ace');
      if (!f) group.push((f = c.addFighter(createJet(vec()), 1, 'ace')));
      f.callsign = rival.name; f.own = { ...pilotTypes.ace, ...rival.style };
      this.events.push({ type: 'rival', name: rival.name });
    }
    this.boss?.mount(group.filter((f) => isGround(f.kind)));
    this.rings = (stage.route?.rings ?? []).map((r) => ({ pos: vec(r.x, terrainHeight(r.x, r.z) + r.up, r.z), size: r.size, below: r.below ?? Infinity }));
    this.ringsDone = 0;
    if (this.boss) {
      if (this.stage > 0) this.boss.lowered = true;
      this.boss.unlocked = stage.hull !== undefined;
      if (stage.hull === 'burning') { this.boss.ignite(); for (const f of this.enemies()) if (f.mount) c.destroy(f, null); }
    }
    if (stage.launches) group.filter((f) => f.kind === 'bay').forEach((f, i, all) => { f.rails[0] = 5 + (i * stage.launches!.every) / all.length; });
    if (group.length) this.place(group);
    this.active = true;
    this.before = { score: this.score, kills: this.kills };
    this.resupply();
    this.events.push({ type: 'stage', goal: stage.route?.goal ?? stage.goal });
    if (stage.radio) this.radio(stage.radio, true);
    if (rival) this.radioLater = { text: rival.radio, wait: 5 };
  }
  /** Seconds since this stage began. */
  get stageTime(): number { return this.clock - this.stageStart; }
  nextRing(): World['rings'][number] | null { return this.rings[this.ringsDone] ?? null; }
  /** What the player should do now, for the screen. */
  get goalText(): string { const s = this.mission?.stages[this.stage]; return (this.nextRing() ? s?.route?.goal : s?.goal) ?? ''; }
  private flyRings(stage: Mission['stages'][number]): void {
    const p = this.jet.pos;
    // The next ring, or the one after it if you missed one.
    for (let i = this.ringsDone; i < Math.min(this.rings.length, this.ringsDone + 2); i++) {
      const r = this.rings[i];
      if (Math.hypot(p.x - r.pos.x, p.y - r.pos.y, p.z - r.pos.z) > r.size || p.y - terrainHeight(p.x, p.z) > r.below) continue;
      this.ringsDone = i + 1; this.ringsFlown++;
      this.events.push({ type: 'ring', done: this.ringsDone, of: this.rings.length });
      if (this.ringsDone === this.rings.length && stage.spawn.length) this.events.push({ type: 'stage', goal: stage.goal });
      return;
    }
  }
  /** What still has to be destroyed in this stage. */
  needed(): Fighter[] {
    const stage = this.mission?.stages[this.stage], either = stage?.either, need = either ? either.flat() : stage?.need;
    const left = this.enemies().filter((f) => !f.left && !f.callsign && (!need || need.includes(f.kind!)));
    return either?.some((way) => !left.some((f) => way.includes(f.kind!))) ? [] : left;
  }
  /** Living bays send out fighters. After the first few these are worth nothing, so waiting for more never pays. */
  private launch(l: NonNullable<Mission['stages'][number]['launches']>): void {
    const boss = this.boss!, flying = (): number => this.enemies().filter((f) => f.kind === l.kind).length;
    for (const bay of this.enemies()) if (bay.kind === 'bay' && bay.rails[0] <= 0 && flying() < l.most) {
      bay.rails[0] = l.every;
      const side = Math.sign(bay.mount!.x), out = boss.place(vec(bay.mount!.x + side * 45, bay.mount!.y, bay.mount!.z));
      const f = this.combat.addFighter(createJet(out, Math.atan2(boss.path.x, -boss.path.z) + side * 0.8, 260), 1, l.kind);
      if (++this.launched > l.paid) f.worth = 0;
      this.radio('Fighter leaving the carrier!');
    }
  }
  private callDoors(): void {
    const t = this.boss!.openFor, call = t <= 0 ? 0 : t < 12 ? 2 : 1;
    if (call === this.doorCall || this.stageTime < 7) return; // after the stage's own opening line
    this.doorCall = call;
    if (call !== 2) this.events.push({ type: 'doors', open: call === 1 });
    if (call === 1) this.radio('Stern doors are opening! Line up behind it and fly straight through!', true);
    if (call === 2) this.radio('Doors are about to shut! Get out, or stay out!', true);
  }
  /** WHITEOUT: calls its pulses, and lets it make a second storm when its core is half gone. */
  private stormWatch(b: Boss, wait: number): void {
    if (b.falling || this.stage < 0) return;
    const once = (key: string, text: string): void => { if (!this.said.has(key)) { this.said.add(key); this.radio(text, true); } };
    if (wait > stormRules.charge && b.pulseIn <= stormRules.charge) { this.events.push({ type: 'charge' }); once('charge', "It's charging up! Get into the cloud before it goes off!"); }
    if (b.pulseIn > wait) {
      const hidden = this.player.cover > stormRules.hide;
      this.events.push({ type: 'pulse', hidden });
      for (const f of this.enemies()) if (f.kind === 'launcher') f.rails[0] = 0;
      if (hidden) once('hidden', "It missed you! It's lit up, hit it now!"); else once('found', 'It sees you! Missiles coming, get into that cloud!');
    }
    const core = this.enemies().find((f) => f.kind === 'core');
    if (core && core.hp <= core.maxHp / 2 && !this.regrown) {
      this.regrown = true;
      b.gather();
      this.events.push({ type: 'gather' });
      this.radio("It's making another storm! Follow it in and wait for the light!", true);
    }
  }
  /** The flight through the hull, as seen from the wing. */
  private tunnelTalk(): void {
    const t = this.boss?.design.tunnel;
    if (!t || this.boss!.gone) return;
    const d = this.boss!.local(this.jet.pos), was = this.inside, once = (key: string, text: string): void => { if (!this.said.has(key)) { this.said.add(key); this.radio(text, true); } };
    this.inside = Math.abs(d.x) < t.x && Math.abs(d.y) < t.y && d.z < t.stern && d.z > t.bow;
    if (this.inside && !was && !this.boss!.burning) once('in', "You're inside! Stay in the middle, reactors are in the walls!");
    if (was && !this.inside && d.z <= t.bow) { if (this.boss!.burning) once('escape', "You're out! I thought we'd lost you!"); else once('through', 'Out of the bow! You flew right through it!'); }
  }
  /** The flight between PLOUGH and the sand. */
  private underTalk(): void {
    const b = this.boss;
    if (b?.design.route.kind !== 'crawl') return;
    const was = this.inside, once = (key: string, text: string): void => { if (!this.said.has(key)) { this.said.add(key); this.radio(text, true); } };
    this.inside = b.under(this.jet.pos);
    if (this.inside && !was && !b.falling) once('under', "You're under it! Its big guns can't reach you there. Watch the legs!");
    if (!this.inside && !b.falling && this.combat.threats(this.player).some((m) => m.owner.kind === 'launcher')) once('seen', `It sees you! Get below ${Math.round(this.combat.radarFloor(this.player))} metres and the missile will lose you!`);
  }
  private fail(why: string): void {
    this.failed = why; this.crashed = 3; this.deaths++;
    this.events.push({ type: 'crashed', pos: vec(this.jet.pos.x, -9999, this.jet.pos.z) });
  }
  private finish(m: Mission): void {
    if (m.training) {
      const missed = this.rings.length - this.ringsFlown, time = this.clock + missed * missedRing;
      this.result = { rank: rankByTime(m, time), score: 0, points: 0, bonus: missed, deaths: this.deaths, time, kills: 0, rival: null };
      this.radio('Course done. Fly it again and take the corners closer.', true);
      this.events.push({ type: 'done' });
      return;
    }
    const points = this.score, bonus = Math.round((scoring.timeBonus * clamp((2.5 * m.par - this.clock) / (1.5 * m.par), 0, 1)) / 10) * 10;
    const score = Math.max(0, points + bonus - this.deaths * scoring.deathCost);
    this.result = { rank: rankFor(m, score), score, points, bonus, deaths: this.deaths, time: this.clock, kills: this.kills, rival: this.rivalDown ? m.rival?.name ?? null : null };
    if (this.boss) {
      this.boss.falling = true;
      for (const f of this.enemies()) if (f.mount) this.combat.destroy(f, null);
      this.events.push({ type: 'bossDown' });
    }
    this.radio(this.boss ? (this.boss.design.breakAt !== undefined ? "Its back is breaking! It's coming down in two!" : "It's going down! You did it!") : 'That is all of them. Good flying, let us go home.', true);
    this.events.push({ type: 'done' });
  }
  /** A new wave or stage brings the wingman, flares and some repairs back. */
  private resupply(): void {
    if (this.wingman && !this.wingman.alive) { this.resetWingman(); this.rook("Rook's back with you.", true); }
    const p = this.player, w = this.combat.weapons;
    p.flares = Math.max(p.flares, w.flares);
    p.hp = Math.min(100, p.hp + 40);
    p.stock.forEach((s, i) => { s.left = Math.max(s.left, Math.min(this.room(i), s.left + Math.ceil(this.room(i) / 3))); });
  }

  /** Sets up a ground base near `spot`: depots and guns together, missile sites around them. */
  private placeSite(site: Fighter[], spot: Vec3, spread: number): void {
    const random = (): number => this.combat.random() - 0.5;
    let best = spot, flattest = Infinity;
    for (let i = 0; i < 40; i++) {
      const x = spot.x + random() * spread, z = spot.z + random() * spread, h = terrainHeight(x, z);
      if (h < 25 || h > 600 || Math.abs(x - canyonX(z)) < 700 || wonders.some((o) => Math.hypot(o.x - x, o.z - z) < 260) || rocks.some((r) => r.kind !== 'spire' && Math.hypot(r.x - x, r.z - z) < (r.kind.startsWith('crag') ? 120 : 250 * r.size))) continue;
      const rough = Math.max(...[[250, 0], [-250, 0], [0, 250], [0, -250]].map(([a, b]) => Math.abs(terrainHeight(x + a, z + b) - h)));
      // Not under a hillside either: there must be room to dive in and pull out again.
      let wall = 0;
      for (let k = 0; k < 8; k++) wall = Math.max(wall, terrainHeight(x + Math.cos(k * 0.785) * 900, z + Math.sin(k * 0.785) * 900) - h - 60);
      const bad = rough + wall * 0.5;
      if (bad < flattest) { flattest = bad; best = vec(x, h, z); }
    }
    this.site = best;
    const count: Record<string, number> = {};
    for (const f of site) {
      const n = (count[f.kind!] = (count[f.kind!] ?? 0) + 1), side = n % 2 ? 1 : -1;
      const [dx, dz] = f.kind === 'depot' ? [side * 45, 0] : f.kind === 'flak' ? [side * 70, side * 70] : [side * 650, -side * 350];
      const x = best.x + dx, z = best.z + dz, hp = f.hp;
      this.combat.rearm(f, createJet(vec(x, Math.max(1, terrainHeight(x, z)) + 4, z), 0, 0));
      f.hp = hp; f.rails[0] = 4;
    }
  }

  private runWaves(): void {
    if (this.mission) { this.runMission(this.mission); return; }
    if (!this.waves.length || this.enemies().length) return;
    if (this.waveWait <= 0) this.waveWait = groupRules.waveGap;
    if ((this.waveWait -= STEP) > 0) return;
    const kinds = this.waves[this.wave++ % this.waves.length];
    this.combat.fighters = this.combat.fighters.filter((f) => f.team === 0);
    this.place(kinds.map((k) => this.combat.addFighter(createJet(vec()), 1, k)));
    this.resupply();
    this.events.push({ type: 'wave', number: this.wave, kinds });
    if (kinds.includes('sam')) this.radio(`SAMs ahead. Stay under ${groundRules.samFloor} metres and they can't see you.`, true);
  }

  /** Something you need to hear. The wingman says it, or COMMAND while the wingman is out. Minor lines are dropped when someone is already talking. */
  private radio(text: string, important = false): void {
    this.say(this.wingman?.alive ? 'ROOK' : 'COMMAND', text, important);
  }
  /** Something only the wingman can say, about itself. Silent while it is out. */
  private rook(text: string, important = false): void {
    if (this.wingman?.alive) this.say('ROOK', text, important);
  }
  private say(who: Speaker, text: string, important: boolean): void {
    if (this.quiet > 0 && !important) return;
    this.quiet = 4;
    this.events.push({ type: 'radio', who, text });
  }

  giveOrder(order: Order): void {
    this.combat.order = order;
    this.rook({ focus: 'Copy, on your target.', free: 'Copy, picking my own.', cover: "Copy, I've got your back." }[order], true);
  }
  /** Steps through the missile types, or picks one directly. */
  switchWeapon(step: number, direct?: number): void {
    const l = this.player.loadout, to = direct ?? (l.indexOf(this.player.weapon) + step + l.length) % l.length;
    if (l[to] !== undefined) this.combat.select(this.player, l[to]);
  }
  toggleWingmanMissiles(): void {
    this.combat.wingmanMissiles = !this.combat.wingmanMissiles;
    this.rook(this.combat.wingmanMissiles ? 'Missiles free.' : 'Guns only, copy.', true);
  }

  private report(e: CombatEvent): void {
    const { player, wingman } = this;
    if (e.type === 'destroyed' && e.on.team === 1) {
      if (e.on.callsign) { this.rivalDown = true; this.radioLater = null; this.radio(`${e.on.callsign} is down! Nobody will believe this.`, true); }
      if (e.by === player) this.kills++;
      if (e.by) {
        this.chain = this.chainTime > 0 ? Math.min(groupRules.chainMax, this.chain + 1) : 1;
        this.chainTime = groupRules.chainSeconds;
        this.score += (e.on.worth ?? targetInfo(e.on.kind!).points) * this.chain;
      }
      if (e.on.kind === 'seeder' && e.on.mount) this.boss?.shed(this.boss.design.mounts.seeder!.findIndex((m) => m.x === e.on.mount!.x && m.z === e.on.mount!.z));
      if (e.on.kind === 'lifter' && this.boss) { this.boss.lost++; this.events.push({ type: 'settle' }); }
      const left = this.enemies().filter((f) => f.kind === e.on.kind).length;
      if (e.by && e.on.kind === 'reactor' && left === 1) this.radio('One reactor down! One more in the other wall!', true);
      else if (e.by && e.on.kind === 'bay' && left === 2) this.radio('Two bays shut, two to go!', true);
      else if (e.by && e.on.kind === 'seeder' && left === 3) this.radio('Part of its storm is staying behind. We can hide in that!', true);
      else if (e.by && e.on.kind === 'seeder' && left === 1) this.radio('One storm maker left!', true);
      else if (e.by && e.on.kind === 'lifter' && left === 5) this.radio("It's sinking! The gap gets lower with every lifter!", true);
      else if (e.by && e.on.kind === 'lifter' && left === 1) this.radio('One lifter left! Mind your head!', true);
      else if (e.by && e.on.kind === 'vent' && left === 3) this.radio('Half the vents are gone. Keep at it!', true);
      else if (e.by === wingman && wingman) this.rook('Splash one!', true);
      else if (e.by === player) this.radio('Good kill.');
      if (!this.mission && !this.enemies().length && this.cleared !== this.wave) { this.cleared = this.wave; this.events.push({ type: 'cleared' }); }
    } else if (e.type === 'trick') {
      if (e.trick === 'charge') this.radio('Bolt coming in fast!', true);
      else if (e.trick === 'cloud') { if (player.target === e.by) this.radio("He's running for the clouds."); }
      else if (e.trick === 'counter') { if (e.by.target === player) this.radio("He's turning on you!", true); }
      else if (e.by.target === player) this.radio("He's braking, don't overshoot!", true);
    } else if (e.type === 'launch' && e.by === wingman) this.rook('Missile away.');
    else if (e.type === 'hit' && e.on === wingman && e.weapon === 'missile') this.rook("I'm hit!");
    else if (e.type === 'destroyed' && e.on === wingman) this.events.push({ type: 'radio', who: 'ROOK', text: "I'm out! I'll be back." });
  }

  step(controls: Controls, trigger: Trigger = noTrigger()): void {
    this.time += STEP;
    this.steps++;
    if (this.crashed > 0) {
      this.crashed -= STEP;
      if (this.crashed <= 0) this.respawn();
      return;
    }
    const p = this.player, jet = p.jet;
    p.prevPos = jet.pos; p.prevRot = jet.rot;
    this.combat.fly(p, controls, trigger, this.own ? flightOf(this.own, this.flight) : this.flight, STEP);
    if (this.boss && !this.boss.gone) {
      const wait = this.boss.pulseIn;
      this.boss.step(STEP, this.combat.fighters.filter((f) => f.mount), jet.pos);
      if (this.boss.design.storm) this.stormWatch(this.boss, wait);
    }
    if (this.boss?.gone && this.combat.fighters.some((f) => f.mount)) {
      this.combat.fighters = this.combat.fighters.filter((f) => !f.mount);
      this.events.push({ type: 'bossGone', pos: this.boss.pos });
    }
    this.combat.step(STEP);
    for (const e of this.combat.events.splice(0)) {
      this.events.push(e);
      this.report(e);
    }
    if (this.boss?.inFire(jet.pos)) { p.hp -= FIRE_DAMAGE * STEP; if (p.hp <= 0) p.alive = false; }
    this.tunnelTalk(); this.underTalk();
    this.quiet = Math.max(0, this.quiet - STEP);
    if (this.radioLater && (this.radioLater.wait -= STEP) <= 0) { this.radio(this.radioLater.text, true); this.radioLater = null; }
    const w = this.combat.weapons;
    if (p.flares >= w.flares) this.flareWait = w.flareRegrow;
    else if ((this.flareWait -= STEP) <= 0) { p.flares++; this.flareWait = w.flareRegrow; }
    const threat = this.combat.threats(p)[0];
    if (threat && threat !== this.warned) { this.warned = threat; this.radio('Missile on you, break!', true); }
    this.chainTime = Math.max(0, this.chainTime - STEP);
    const hidden = p.cover > 0.7;
    if (hidden && !this.hid && this.combat.fighters.some((f) => f.team === 1 && f.alive && f.target === p)) this.radio("Good cover, they can't lock you in there.");
    this.hid = hidden;
    this.runWaves();

    if (jet.pos.y < groundAt(jet.pos.x, jet.pos.z) + 1.5 || !p.alive || hitsLandmark(jet.pos) || (this.boss && !this.boss.gone && this.boss.hits(jet.pos))) {
      p.alive = false;
      if (this.result) { this.crashed = 0; return; }
      this.deaths++;
      this.crashed = RESPAWN_SECONDS;
      this.pullUp = false;
      this.events.push({ type: 'crashed', pos: { ...jet.pos } });
      return;
    }
    if (this.steps % 12 === 0) { this.pullUp = this.headingForGround(); this.hullAhead = this.headingForHull(); }
    this.outside = Math.max(Math.abs(jet.pos.x), Math.abs(jet.pos.z)) > AREA_HALF - 2000;
  }

  private headingForHull(): boolean {
    const b = this.boss;
    if (!b?.design.solid || b.gone) return false;
    return [0.4, 0.8, 1.2, 1.6, 2].some((t) => b.hits(add(this.jet.pos, sub(scale(this.jet.path, this.jet.speed * t), scale(b.path, b.design.speed * t)))));
  }
  private headingForGround(): boolean {
    for (let t = 0.3; t <= 2.4; t += 0.3) {
      const p = add(this.jet.pos, scale(this.jet.path, this.jet.speed * t));
      if (p.y < groundAt(p.x, p.z) || hitsLandmark(p)) return true;
    }
    return false;
  }
}

export const groundAt = (x: number, z: number): number => Math.max(SEA_LEVEL, terrainHeight(x, z));
