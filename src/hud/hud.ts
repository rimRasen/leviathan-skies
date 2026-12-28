import { terrainHeight } from '../sim/terrain';
import { REGION_NAMES, regionName, type Region } from '../sim/regions';
import * as THREE from 'three';
import { stormRules, arms, groundRules, groundTypes, type GroundKind, groupRules, isGround, targetInfo } from '../data/tuning';
import { leadPoint } from '../sim/combat';
import type { Speaker, World } from '../sim/world';
import { groundAt } from '../sim/world';
import { DEG, forwardOf, rightOf, type Vec3 } from '../sim/math';
import type { Input } from '../input/input';

const GREEN = '#a8ffc6', RED = '#ff6355', AMBER = '#ffb454', SHADE = 'rgba(0,14,16,.8)', PLATE = 'rgba(4,16,20,.42)';
const FRIEND = '#8fd0ff';
const VOICES: Record<Speaker, string> = { ROOK: FRIEND, COMMAND: '#ffe08a' };

const threatRange = (k: GroundKind): number => ({ missiles: groundRules.samRange, guns: groundRules.flakRange, none: 0 })[groundTypes[k].fires ?? 'none'];

export class Hud {
  private g: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private note = '';
  private noteUntil = 0;
  private hitAt = new THREE.Vector3(); // where your last shot landed
  private hitUntil = 0;
  private killed = false;
  private hurtUntil = 0;
  private radio = '';
  private speaker: Speaker = 'ROOK';
  private radioUntil = 0;
  private banner = '';
  private bannerUntil = 0;
  cockpit = false;
  /** Paints one of the cockpit's screens. */
  screen(ctx: CanvasRenderingContext2D, which: 'radar' | 'flight' | 'weapons', world: World): void {
    const kept = this.g, S = ctx.canvas.width, jet = world.jet;
    this.g = ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#04100e'; ctx.fillRect(0, 0, S, S); ctx.lineWidth = 2; ctx.lineJoin = 'round';
    if (which === 'radar') { ctx.scale(S / 200, S / 200); this.radar(world, 100, 92, 78, true); }
    else if (which === 'weapons') { ctx.scale(S / 244, S / 244); this.text('STORES', 122, 22, 17, GREEN, 'center'); this.weapons(world, 6, 50); }
    else {
      // Artificial horizon: blue is sky, brown is ground.
      const f = forwardOf(jet.rot), r = rightOf(jet.rot), pitch = Math.asin(Math.max(-1, Math.min(1, f.y))), up = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
      ctx.scale(S / 200, S / 200); ctx.save(); ctx.translate(100, 100); ctx.rotate(Math.atan2(r.y, up.y));
      const drop = pitch * 130;
      ctx.fillStyle = '#1d5f93'; ctx.fillRect(-300, -500 + drop, 600, 500); ctx.fillStyle = '#6a4a28'; ctx.fillRect(-300, drop, 600, 500);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-300, drop); ctx.lineTo(300, drop);
      for (let d = -80; d <= 80; d += 10) if (d) { const y = drop - d * DEG * 130, l = d % 30 ? 12 : 26; ctx.moveTo(-l, y); ctx.lineTo(l, y); }
      ctx.stroke(); ctx.restore();
      ctx.strokeStyle = AMBER; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(60, 100); ctx.lineTo(86, 100); ctx.lineTo(100, 110); ctx.lineTo(114, 100); ctx.lineTo(140, 100); ctx.stroke();
      ctx.lineWidth = 2;
      this.text(String(Math.round(jet.speed * 3.6)), 8, 20, 22, '#fff', 'left'); this.text('KM/H', 8, 38, 11, '#fff', 'left');
      this.text(String(Math.round(jet.pos.y)), 192, 20, 22, '#fff', 'right'); this.text('ALT M', 192, 38, 11, '#fff', 'right');
      this.text(`${jet.gLoad.toFixed(1)} G`, 8, 184, 17, '#fff', 'left'); this.text(`THR ${Math.round(jet.throttle * 100)}%`, 192, 184, 17, jet.throttle > 0.55 ? AMBER : '#fff', 'right');
    }
    this.g = kept;
  }
  /** A new mission starts: drop the old headline. */
  reset(): void { this.bannerUntil = 0; this.place = null; }
  private place: Region | null = null;
  private placeSince = 0;
  /** Names the region for a few seconds when you cross into it. */
  private region(world: World): void {
    const t = world.time, now = regionName(world.jet.pos.x, world.jet.pos.z);
    if (now !== this.place) { this.place = now; this.placeSince = t; }
    const age = t - this.placeSince;
    if (age < 0 || age > 5) return;
    this.g.globalAlpha = Math.min(1, age * 1.5, (5 - age) * 1.2);
    this.text(REGION_NAMES[now].toUpperCase(), this.w / 2, this.h * 0.80, 20, GREEN, 'center');
    this.g.globalAlpha = 1;
  }
  constructor(private canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d')!; }

  resize(): void {
    const dpr = Math.min(devicePixelRatio, 2);
    this.w = innerWidth; this.h = innerHeight;
    this.canvas.width = this.w * dpr; this.canvas.height = this.h * dpr;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(world: World, input: Input, camera: THREE.PerspectiveCamera, jetPos: THREE.Vector3, shown: Map<number, THREE.Vector3>): void {
    const g = this.g, jet = world.jet, { w, h } = this;
    g.clearRect(0, 0, w, h);
    g.lineWidth = 2; g.lineJoin = 'round';
    if (world.crashed > 0) {
      this.text(world.failed ?? 'SHOT DOWN', w / 2, h * 0.4, 34, RED, 'center');
      if (world.mission) this.text('Back to the start of this stage', w / 2, h * 0.4 + 34, 15, GREEN, 'center');
      return;
    }

    this.region(world);

    const project = (dir: Vec3): { x: number; y: number } | null => {
      const p = new THREE.Vector3(dir.x, dir.y, dir.z).multiplyScalar(2000).add(jetPos).project(camera);
      const ahead = new THREE.Vector3(dir.x, dir.y, dir.z).dot(camera.getWorldDirection(new THREE.Vector3())) > 0.1;
      return ahead ? { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h } : null;
    };
    const colour = world.pullUp || jet.stall > 0.1 ? RED : GREEN;
    g.strokeStyle = colour;

    this.drawCombat(world, camera, shown);
    g.strokeStyle = colour;

    // Nose: where the guns would point. Dot: where the jet is really going.
    const nose = project(forwardOf(jet.rot));
    if (nose) {
      g.beginPath();
      g.moveTo(nose.x - 20, nose.y); g.lineTo(nose.x - 7, nose.y); g.lineTo(nose.x, nose.y + 7); g.lineTo(nose.x + 7, nose.y); g.lineTo(nose.x + 20, nose.y);
      this.ink();
    }
    const path = project(jet.path);
    if (path) { g.beginPath(); g.arc(path.x, path.y, 3, 0, 7); this.ink(); }

    const f = forwardOf(jet.rot), level = Math.hypot(f.x, f.z) || 1;
    // Horizon and climb lines, every 15 degrees, fixed to the world.
    g.lineWidth = 1.5; g.globalAlpha = 0.6;
    for (let deg = -60; deg <= 60; deg += 15) {
      const c = Math.cos(deg * DEG), at = (turn: number): { x: number; y: number } | null => {
        const a = Math.atan2(f.x, -f.z) + turn; return project({ x: Math.sin(a) * c, y: Math.sin(deg * DEG), z: -Math.cos(a) * c });
      };
      if (Math.abs(deg * DEG - Math.asin(Math.max(-1, Math.min(1, f.y)))) > 0.42 || level < 0.2) continue;
      const wide = (deg ? 0.085 : 0.16) / c, l = at(-wide), l2 = at(-wide * 0.55), q = at(wide * 0.55), q2 = at(wide);
      if (!l || !l2 || !q || !q2) continue;
      g.setLineDash(deg < 0 ? [7, 5] : []);
      g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(l2.x, l2.y); g.moveTo(q.x, q.y); g.lineTo(q2.x, q2.y); this.ink();
      if (deg) this.text(String(Math.abs(deg)), q2.x + 14, q2.y, 11, colour, 'center');
    }
    g.setLineDash([]); g.globalAlpha = 1; g.lineWidth = 2;

    const mid = h / 2, x = Math.min(w * 0.27, 330);
    this.tape(w / 2 - x, mid, -1, jet.speed * 3.6, 20, 0.5, 'KM/H', colour);
    this.tape(w / 2 + x, mid, 1, jet.pos.y, 50, 0.2, 'ALTITUDE M', colour);
    const above = jet.pos.y - groundAt(jet.pos.x, jet.pos.z);
    if (above < 600) this.text(`GROUND ${Math.round(above)}`, w / 2 + x + 4, mid + 112, 14, above < 130 ? AMBER : colour, 'left');
    this.text(`${jet.gLoad.toFixed(1)} G`, w / 2 - x - 4, mid + 112, 14, jet.highG > 0.4 ? AMBER : colour, 'right');
    // Throttle: white is normal power, amber is afterburner.
    const tx = w / 2 - x + 14, th = 120;
    g.fillStyle = PLATE; g.fillRect(tx, mid - th / 2, 6, th);
    g.fillStyle = jet.throttle > 0.55 ? AMBER : colour; g.fillRect(tx, mid + th / 2 - th * jet.throttle, 6, th * jet.throttle);

    // Compass strip.
    const heading = ((Math.atan2(f.x, -f.z) * 180) / Math.PI + 360) % 360, span = Math.min(170, w * 0.16), ppd = span / 45;
    g.save(); g.beginPath(); g.rect(w / 2 - span, 14, span * 2, 40); g.clip(); g.strokeStyle = colour; g.lineWidth = 1.5; g.beginPath();
    const marks: [string, number][] = [];
    for (let d = Math.ceil((heading - 45) / 5) * 5; d <= heading + 45; d += 5) {
      const px = w / 2 + (d - heading) * ppd, whole = ((d % 360) + 360) % 360;
      g.moveTo(px, 20); g.lineTo(px, d % 15 ? 24 : 29);
      if (d % 30 === 0) marks.push([({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' } as Record<number, string>)[whole] ?? String(whole).padStart(3, '0'), px]);
    }
    this.ink(); for (const [m, px] of marks) this.text(m, px, 42, 14, colour, 'center');
    g.restore(); this.arrow(w / 2, 13, Math.PI / 2, colour, 0.6); g.lineWidth = 2;

    if (!world.pullUp && world.hullAhead && !world.crashed) this.text('HULL AHEAD', w / 2, h * 0.3, 26, RED, 'center');
    if (world.pullUp) this.text('PULL UP', w / 2, h * 0.3, 30, RED, 'center');
    else if (jet.stall > 0.1) this.text('STALL', w / 2, h * 0.3, 30, RED, 'center');
    else if (world.outside) this.text('TURN BACK: LEAVING THE MAP', w / 2, h * 0.3, 22, RED, 'center');
    if (jet.postStall > 0.3) this.text('POST-STALL', w / 2, h * 0.36, 16, colour, 'center');
    else if (jet.highG > 0.4) this.text('HIGH-G', w / 2, h * 0.36, 16, colour, 'center');
    else if (input.controls.autopilot) this.text('AUTOPILOT', w / 2, h * 0.36, 16, colour, 'center');
    const mode = input.controls.expert ? 'EXPERT' : 'STANDARD';
    if (!this.cockpit) this.text(mode, w / 2, h - 18, 12, GREEN, 'center');
  }

  onEvent(e: World['events'][number], world: World): void {
    const say = (s: string): void => { this.note = s; this.noteUntil = world.time + 1.6; };
    if ((e.type === 'hit' || e.type === 'destroyed') && e.by === world.player) {
      this.hitAt.set(e.pos.x, e.pos.y, e.pos.z); this.killed = e.type === 'destroyed'; this.hitUntil = world.time + (this.killed ? 0.7 : 0.25);
    }
    if (e.type === 'hit' && e.on === world.player) this.hurtUntil = world.time + 0.4;
    if (e.type === 'radio') { this.radio = e.text; this.speaker = e.who; this.radioUntil = world.time + 3; }
    else if (e.type === 'cleared') { this.banner = world.mission ? 'STAGE CLEARED' : `WAVE ${world.wave} CLEARED`; this.bannerUntil = world.time + 3; }
    else if (e.type === 'stage') { this.banner = e.goal.toUpperCase(); this.bannerUntil = world.time + 5; }
    else if (e.type === 'ring') { if (e.done < e.of) say(`RING ${e.done} OF ${e.of}`); }
    else if (e.type === 'done') { this.banner = 'MISSION COMPLETE'; this.bannerUntil = world.time + 14; }
    else if (e.type === 'rival') { this.note = ''; say(`${e.name} HAS JOINED THE FIGHT`); this.noteUntil = world.time + 5; }
    else if (e.type === 'wave') {
      const count = new Map<string, number>();
      for (const k of e.kinds) count.set(targetInfo(k).label, (count.get(targetInfo(k).label) ?? 0) + 1);
      this.banner = `WAVE ${e.number}: ${[...count].map(([name, n]) => (n > 1 ? `${n} ${name}S` : name)).join(', ')}`;
      this.bannerUntil = world.time + 4.5;
    } else if (e.type === 'destroyed' && e.on.team === 1 && e.by !== world.wingman) {
      const type = targetInfo(e.on.kind!);
      say(e.by ? `${e.on.callsign ?? type.label} DESTROYED  +${e.on.worth ?? type.points}${world.chain > 1 ? ` x${world.chain}` : ''}` : `${type.label} CRASHED`);
    }
    else if (e.type === 'hit' && e.by === world.player && world.time > this.noteUntil - 1.2) say('HIT');
    else if (e.type === 'missed' && e.by === world.player) say(e.decoyed ? 'MISS: FLARES' : 'MISS');
  }

  /** Drawn by the flight display, or on the cockpit's screens. */
  private radar(world: World, cx: number, cy: number, R: number, small = false): void {
    const g = this.g, me = world.player, wing = world.wingman;
    // Radar: up is the way you are flying, edge is 6 km.
    const fwd = forwardOf(me.jet.rot), scaleTo = R / 6000;
    const fl = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / fl, fz = fwd.z / fl;
    g.fillStyle = 'rgba(4,20,22,.55)'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    g.strokeStyle = 'rgba(168,255,198,.28)'; g.lineWidth = 1;
    for (const k of [1 / 3, 2 / 3]) { g.beginPath(); g.arc(cx, cy, R * k, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - R * 0.5, cy - R * 0.866); g.moveTo(cx, cy); g.lineTo(cx + R * 0.5, cy - R * 0.866); g.stroke();
    g.strokeStyle = GREEN; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
    this.arrow(cx, cy, -Math.PI / 2, GREEN, 0.7);
    this.text('6 km', cx + R * 0.72, cy + R + 4, 11, GREEN, 'left');
    const blip = (p: Vec3, colour: string, size: number): void => {
      const dx = (p.x - me.jet.pos.x) * scaleTo, dz = (p.z - me.jet.pos.z) * scaleTo;
      let x = -dx * fz + dz * fx, y = -(dx * fx + dz * fz);
      const d = Math.hypot(x, y); if (d > R - 4) { x *= (R - 4) / d; y *= (R - 4) / d; }
      g.fillStyle = colour; g.fillRect(cx + x - size, cy + y - size, size * 2, size * 2);
    };
    // How far each missile site and gun can reach: stay outside, or go in on purpose.
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip(); g.lineWidth = 1;
    for (const f of world.combat.foesOf(me)) {
      const reach = isGround(f.kind) && !f.mount ? threatRange(f.kind) : 0, dx = (f.jet.pos.x - me.jet.pos.x) * scaleTo, dz = (f.jet.pos.z - me.jet.pos.z) * scaleTo;
      if (!reach) continue;
      g.strokeStyle = 'rgba(255,90,77,.75)'; g.beginPath(); g.arc(cx - dx * fz + dz * fx, cy - (dx * fx + dz * fz), reach * scaleTo, 0, 7); g.stroke();
    }
    g.restore();
    for (const f of world.combat.foesOf(me)) blip(f.jet.pos, isGround(f.kind) ? '#ffe08a' : f === me.target ? RED : '#ffb35c', isGround(f.kind) ? 2 : 3);
    for (const m of world.combat.missiles) blip(m.pos, m.owner.team === 0 ? '#fff' : RED, 1.5);
    if (world.station) blip(world.station.jet.pos, FRIEND, 4);
    if (wing) {
      if (wing.alive) blip(wing.jet.pos, FRIEND, 3);
      if (small) { this.text(wing.alive ? `ROOK ${Math.round(wing.hp)}%` : 'ROOK DOWN', 8, 190, 12, wing.alive ? FRIEND : RED, 'left'); return; }
      // The wingman's orders, beside the radar.
      const orders = { focus: 'ATTACK MY TARGET', free: 'SPREAD OUT', cover: 'COVER ME' }, tx = cx + R + 14;
      this.text(wing.alive ? `ROOK ${Math.round(wing.hp)}%` : 'ROOK DOWN', tx, cy + 18, 13, wing.alive ? FRIEND : RED, 'left');
      if (wing.alive) this.text(orders[world.combat.order], tx, cy + 35, 12, FRIEND, 'left');
      if (wing.alive) this.text(world.combat.wingmanMissiles ? 'MISSILES ON' : 'GUNS ONLY', tx, cy + 51, 12, FRIEND, 'left');
    }
  }
  private weapons(world: World, left: number, top: number): void {
    const g = this.g, me = world.player, weapons = world.combat.weapons;
    // Weapons: the one in use is lit. Numbers are the keys.
    const pw = 232, extra = me.loadout.slice(1);
    this.plate(left, top, pw, 3 * 26 + 74);
    [0, ...extra].forEach((weapon, n) => {
      const arm = arms[weapon - 1], stock = me.stock[weapon - 1], y = top + 18 + n * 26, on = me.weapon === weapon;
      const left2 = arm ? stock.left : me.missiles, wait = arm ? stock.wait / arm.reload : 0, c = !left2 ? RED : wait ? AMBER : GREEN;
      if (on) { g.fillStyle = 'rgba(168,255,198,.2)'; g.fillRect(left, y - 12, pw, 24); g.fillStyle = GREEN; g.fillRect(left, y - 12, 3, 24); }
      this.text(String(n + 1), left + 16, y, 12, GREEN, 'center');
      this.text(arm?.label ?? 'STANDARD', left + 32, y, 15, c, 'left');
      this.text(String(left2), left + pw - 12, y, 17, c, 'right');
      if (wait) { g.fillStyle = AMBER; g.fillRect(left + 32, y + 10, (pw - 44) * (1 - wait), 2); }
      if (!arm) me.rails.forEach((t, i) => { const full = 1 - t / weapons.reloadSeconds, bx = left + 128 + i * 26; g.fillStyle = 'rgba(168,255,198,.22)'; g.fillRect(bx, y - 3, 22, 6); g.fillStyle = t ? AMBER : GREEN; g.fillRect(bx, y - 3, 22 * full, 6); });
    });
    const low = top + 18 + 3 * 26 + 4, hp = Math.max(0, me.hp / 100), health = hp < 0.45 ? RED : hp < 0.75 ? AMBER : GREEN;
    this.text(`GUN ${me.ammo}`, left + 12, low, 14, me.ammo ? GREEN : RED, 'left');
    this.text(`FLARES ${me.flares}`, left + pw - 12, low, 14, me.flares ? GREEN : RED, 'right');
    this.text('AIRFRAME', left + 12, low + 26, 12, health, 'left'); this.text(`${Math.round(hp * 100)}%`, left + pw - 12, low + 26, 14, health, 'right');
    for (let i = 0; i < 10; i++) { g.fillStyle = i < Math.ceil(hp * 10) ? health : 'rgba(168,255,198,.16)'; g.fillRect(left + 84 + i * 10, low + 21, 8, 10); }
  }

  private drawCombat(world: World, camera: THREE.PerspectiveCamera, shown: Map<number, THREE.Vector3>): void {
    const g = this.g, { w, h } = this, me = world.player, weapons = world.combat.weapons;
    const toScreen = (p: THREE.Vector3): { x: number; y: number; ahead: boolean } => {
      const v = p.clone().applyMatrix4(camera.matrixWorldInverse), ahead = v.z < 0;
      v.applyMatrix4(camera.projectionMatrix);
      return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, ahead };
    };
    const needed = world.mission && !world.result ? new Set(world.needed()) : null;
    for (const f of world.combat.foesOf(me)) {
      const p = shown.get(f.id);
      if (!p) continue;
      const s = toScreen(p), locked = me.weapon ? (me.locks.get(f) ?? 0) >= 1 : me.lock >= 1, mine = f === me.target;
      const range = Math.hypot(p.x - me.jet.pos.x, p.y - me.jet.pos.y, p.z - me.jet.pos.z);
      // Lost in its own storm: only the one you follow keeps its marker, unless you are close.
      if (f.mount && !mine && f.cover > 0.6 && range > 900 && world.boss?.design.storm && !world.combat.stormSight) continue;
      // From under a crawler, what stands on its deck doesn't matter.
      if (f.mount && !mine && f.mount.y > 0 && world.inside && world.boss?.design.route.kind === 'crawl') continue;
      const colour = mine && locked ? RED : GREEN;
      g.strokeStyle = colour;
      if (s.ahead && s.x > 30 && s.x < w - 30 && s.y > 30 && s.y < h - 30) {
        const half = mine ? 16 : 9;
        this.brackets(s.x, s.y, half);
        const reach = isGround(f.kind) ? threatRange(f.kind) : 0;
        if (reach && range < reach) g.strokeStyle = RED; // it can shoot you from here
        if (isGround(f.kind)) { g.beginPath(); g.moveTo(s.x - half, s.y + half + 4); g.lineTo(s.x + half, s.y + half + 4); this.ink(); } // underlined: on the ground
        g.strokeStyle = colour;
        if (f.cover > 0.5 && range < 5000 && (!f.mount || mine)) this.text('IN CLOUD', s.x, s.y + half + 12, 10, colour, 'center');
        const special = me.locks.get(f);
        if (special !== undefined) {
          const r = 20 + (1 - special) * 40;
          g.strokeStyle = special >= 1 ? RED : '#ffe08a';
          g.beginPath(); g.moveTo(s.x, s.y - r); g.lineTo(s.x + r, s.y); g.lineTo(s.x, s.y + r); g.lineTo(s.x - r, s.y); g.closePath(); this.ink();
          g.strokeStyle = colour;
        }
        // Details for the target and anyone close; the rest stay uncluttered.
        const label = f.callsign ?? targetInfo(f.kind!).label;
        if (needed?.has(f)) this.text('TGT', s.x, s.y - half - 9, 11, '#ffe08a', 'center'); // counts towards the objective
        if (mine) {
          this.text(range < 1000 ? `${Math.round(range / 10) * 10} m` : `${(range / 1000).toFixed(1)} km`, s.x + 22, s.y - 8, 13, colour, 'left');
          this.text(`${label} ${Math.max(0, Math.round((f.hp / f.maxHp) * 100))}%`, s.x + 22, s.y + 8, 11, colour, 'left');
        } else if (range < 4000) this.text(label, s.x + 14, s.y, 11, colour, 'left');
        if (mine && !me.weapon && me.lock > 0.02) {
          // The seeker diamond closes in as the lock builds.
          const r = 24 + (1 - me.lock) * 70;
          g.beginPath(); g.moveTo(s.x, s.y - r); g.lineTo(s.x + r, s.y); g.lineTo(s.x, s.y + r); g.lineTo(s.x - r, s.y); g.closePath(); this.ink();
        }
      } else if (mine) {
        // Off screen: an arrow on a ring round the centre, pointing the way to turn.
        const flip = s.ahead ? 1 : -1, a = Math.atan2((s.y - h / 2) * flip, (s.x - w / 2) * flip), r = Math.min(w, h) * 0.3;
        this.arrow(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, a, colour);
        this.text(`${(range / 1000).toFixed(1)} km`, w / 2 + Math.cos(a) * (r - 30), h / 2 + Math.sin(a) * (r - 30), 12, colour, 'center');
      }
      if (mine && range < weapons.gunRange) {
        const l = leadPoint(me, f, weapons.gunSpeed), q = toScreen(new THREE.Vector3(l.x, l.y, l.z));
        if (q.ahead) { g.strokeStyle = '#ffe08a'; g.beginPath(); g.arc(q.x, q.y, 11, 0, 7); g.moveTo(q.x + 2, q.y); g.arc(q.x, q.y, 2, 0, 7); this.ink(); }
      }
    }

    if (world.time < this.hitUntil) {
      const s = toScreen(this.hitAt), a = this.killed ? 14 : 8, b = this.killed ? 30 : 17;
      if (s.ahead) {
        g.strokeStyle = this.killed ? RED : '#fff'; g.lineWidth = this.killed ? 4 : 2.5; g.beginPath();
        for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.moveTo(s.x + x * a, s.y + y * a); g.lineTo(s.x + x * b, s.y + y * b); }
        g.stroke(); g.lineWidth = 2;
      }
    }
    if (world.time < this.hurtUntil) {
      const edge = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.4, w / 2, h / 2, Math.max(w, h) * 0.65);
      edge.addColorStop(0, 'rgba(255,40,20,0)'); edge.addColorStop(1, `rgba(255,40,20,${(this.hurtUntil - world.time) * 1.3})`);
      g.fillStyle = edge; g.fillRect(0, 0, w, h);
    }

    const wing = world.wingman;
    if (wing?.alive && shown.has(wing.id)) {
      const s = toScreen(shown.get(wing.id)!);
      if (s.ahead) {
        g.strokeStyle = FRIEND; g.beginPath(); g.moveTo(s.x - 7, s.y - 20); g.lineTo(s.x, s.y - 13); g.lineTo(s.x + 7, s.y - 20); this.ink();
        this.text('ROOK', s.x, s.y - 28, 11, FRIEND, 'center');
      }
    }

    // In the cockpit these two are on the instrument screens instead.
    if (!this.cockpit) { this.radar(world, 106, h - 118, 78); this.weapons(world, w - 256, h - 182); }
    const ahead = forwardOf(me.jet.rot), flat = Math.hypot(ahead.x, ahead.z) || 1, fx = ahead.x / flat, fz = ahead.z / flat;
    const using = arms[me.weapon - 1];
    if (using) {
      const ready = [...me.locks.values()].filter((l) => l >= 1).length, stock = me.stock[me.weapon - 1], t = me.target;
      const far = t ? Math.hypot(t.jet.pos.x - me.jet.pos.x, t.jet.pos.y - me.jet.pos.y, t.jet.pos.z - me.jet.pos.z) : 0;
      const why = !stock.left ? 'EMPTY' : stock.wait ? 'RELOADING' : ready ? (using.targets > 1 ? `${ready} LOCKED` : 'LOCKED')
        : !t || !world.combat.suits(me, t) ? `NO ${using.hits === 'air' ? 'AIR' : 'GROUND'} TARGET` : far > using.range ? `IN RANGE AT ${using.range / 1000} km` : 'NO LOCK';
      this.text(why, w / 2, h * 0.46, 14, ready && !stock.wait ? RED : GREEN, 'center');
    }
    if (me.cover > 0.5) this.text(world.boss?.lit ? 'IN CLOUD: HIDDEN' : 'IN CLOUD: HARD TO LOCK', w / 2, h * 0.265, 14, FRIEND, 'center');
    if (world.chain > 1 && world.chainTime > 0) {
      this.text(`CHAIN x${world.chain}`, w - 28, 48, 16, '#ffe08a', 'right');
      g.fillStyle = '#ffe08a'; g.fillRect(w - 28 - 90 * (world.chainTime / groupRules.chainSeconds), 60, 90 * (world.chainTime / groupRules.chainSeconds), 3);
    }
    if (world.mission && !world.result) {
      const stage = world.mission.stages[world.stage], time = `${Math.floor(world.clock / 60)}:${String(Math.floor(world.clock % 60)).padStart(2, '0')}`;
      this.text(`${time}   SCORE ${world.score}   KILLS ${world.kills}`, w - 28, 26, 16, GREEN, 'right');
      const ring = world.nextRing();
      if (ring) this.text(world.rings.length > 1 ? `${world.goalText}: ring ${world.ringsDone + 1} of ${world.rings.length}` : world.goalText, 28, 26, 18, '#ffe08a', 'left');
      else if (stage && needed!.size) this.text(stage.either || stage.seconds ? stage.goal : `${stage.goal}: ${needed!.size} left`, 28, 26, 18, '#ffe08a', 'left');
      if (stage?.either) this.text(stage.either.map((way) => way.map((k) => `${targetInfo(k).label}S LEFT ${[...needed!].filter((f) => f.kind === k).length}`).join(', ')).join('  or  '), 28, 48, 14, GREEN, 'left');
      if (stage?.hull && world.boss!.burning) { if (world.inside && world.boss!.fire !== null) this.text('FIRE BEHIND YOU: FULL POWER', 28, 68, 14, RED, 'left'); }
      else if (stage?.hull === 'open') { const t = Math.ceil(world.boss!.openFor); this.text(t > 0 ? `STERN DOORS OPEN: ${t} s` : `STERN DOORS SHUT: OPEN IN ${Math.ceil(world.boss!.opensIn)} s`, 28, 68, 14, t > 12 ? GREEN : t > 0 ? RED : AMBER, 'left'); }
      if (stage && world.boss?.design.storm && !world.boss.falling) {
        const b = world.boss, hidden = me.cover > stormRules.hide, n = Math.ceil(b.pulseIn), soon = b.pulseIn < stormRules.charge + 2;
        if (b.lit > 0) this.text(`IT IS LIT UP: FIRE  ${Math.ceil(b.lit)} s`, 28, 48, 16, '#ffffff', 'left');
        else this.text(`PULSE IN ${n} s${hidden ? ': HIDDEN' : soon ? ': HIDE IN CLOUD' : ''}`, 28, 48, 16, hidden ? GREEN : soon ? RED : AMBER, 'left');
      }
      if (stage && world.boss?.design.route.kind === 'crawl' && !world.boss.falling) {
        const p = me.jet.pos, high = Math.round(p.y - groundAt(p.x, p.z)), floor = Math.round(world.combat.radarFloor(me)), hidden = high < floor || world.inside;
        this.text(world.inside ? `UNDER IT: ${high} m UP, ROOF ${Math.round(world.boss.pos.y - groundAt(p.x, p.z))} m` : `${high} m UP: ${hidden ? 'HIDDEN' : `GO BELOW ${floor}`}`, 28, stage.either ? 68 : 48, 16, hidden ? GREEN : RED, 'left');
      }
      if (stage?.seconds) this.text(`HULL FALLS IN ${Math.max(0, Math.ceil(stage.seconds - world.stageTime))} s: GET CLEAR`, 28, 48, 14, RED, 'left');
      if (ring) this.route(world, ring, toScreen);
      if (world.station) this.text(`STATION ${Math.max(0, Math.round((world.station.hp / world.station.maxHp) * 100))}%`, 28, 46, 14, world.station.hp > 50 ? FRIEND : RED, 'left');
    }
    const base = world.station;
    if (base && shown.has(base.id)) {
      const s = toScreen(shown.get(base.id)!);
      if (s.ahead) { g.strokeStyle = FRIEND; this.brackets(s.x, s.y, 12); this.text('STATION', s.x, s.y - 20, 12, FRIEND, 'center'); }
    }
    if (world.wave) this.text(`WAVE ${world.wave}   ${world.enemies().length} LEFT   SCORE ${world.score}`, w - 28, 24, 14, GREEN, 'right');
    if (world.time < this.bannerUntil) this.text(this.banner, w / 2, h * 0.14, 27, GREEN, 'center');
    if (world.time < this.radioUntil) this.text(`${this.speaker}: ${this.radio}`, w / 2, h * (this.cockpit ? 0.66 : 0.88), 18, VOICES[this.speaker], 'center');

    const threat = world.combat.threats(me)[0];
    if (threat) {
      const d = { x: threat.pos.x - me.jet.pos.x, z: threat.pos.z - me.jet.pos.z }, right = rightOf(me.jet.rot);
      const side = d.x * right.x + d.z * right.z, front = d.x * fx + d.z * fz;
      const a = Math.atan2(-front, side), dist = Math.hypot(d.x, threat.pos.y - me.jet.pos.y, d.z), r = Math.min(w, h) * 0.2;
      if (world.time * 8 % 2 < 1.4) this.text('MISSILE', w / 2, h * 0.22, 32, RED, 'center');
      this.text(dist < weapons.dodgeRange ? 'BREAK NOW: HIGH-G' : `${(dist / 1000).toFixed(1)} km`, w / 2, h * 0.22 + 24, 14, RED, 'center');
      this.arrow(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, a, RED);
    }
    else {
      // Someone is building a lock: time to turn, drop low or find a cloud.
      const lockers = world.combat.foesOf(me).filter((f) => f.target === me && f.lock > 0.25);
      if (lockers.length) this.text(lockers.some((f) => f.kind === 'sam') ? 'WARNING: SAM RADAR, GET LOW' : 'WARNING', w / 2, h * 0.22, 18, '#ffb35c', 'center');
    }
    if (world.time < this.noteUntil) this.text(this.note, w / 2, h * 0.40, 21, GREEN, 'center');
  }

  /** Marker for the next ring, always on screen: a diamond over it, or an arrow at the edge pointing to it. */
  private route(world: World, ring: World['rings'][number], toScreen: (p: THREE.Vector3) => { x: number; y: number; ahead: boolean }): void {
    const g = this.g, { w, h } = this, me = world.jet.pos, amber = '#ffe08a', s = toScreen(new THREE.Vector3(ring.pos.x, ring.pos.y, ring.pos.z));
    const far = Math.hypot(ring.pos.x - me.x, ring.pos.y - me.y, ring.pos.z - me.z), label = `${(far / 1000).toFixed(1)} km`;
    if (s.ahead && s.x > 60 && s.x < w - 60 && s.y > 60 && s.y < h - 60) {
      if (far > ring.size * 2) {
        g.strokeStyle = amber; g.beginPath(); g.moveTo(s.x, s.y - 13); g.lineTo(s.x + 13, s.y); g.lineTo(s.x, s.y + 13); g.lineTo(s.x - 13, s.y); g.closePath(); this.ink();
        this.text(label, s.x, s.y + 27, 13, amber, 'center');
      }
    } else {
      // Behind you the projection is mirrored, so flip it.
      const k = s.ahead ? 1 : -1, a = Math.atan2((s.y - h / 2) * k, (s.x - w / 2) * k), r = Math.min(w, h) * 0.3;
      this.arrow(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, a, amber, 1.4);
      this.text(label, w / 2 + Math.cos(a) * (r - 34), h / 2 + Math.sin(a) * (r - 34), 13, amber, 'center');
    }
    if (far < 3000 && me.y - terrainHeight(me.x, me.z) > ring.below) this.text(`TOO HIGH: GO BELOW ${ring.below} m`, w / 2, h * 0.265, 16, '#ffb35c', 'center');
  }
  /** Strokes the current path with a dark edge, so it reads against cloud and snow as well as forest. */
  private ink(): void {
    const g = this.g, c = g.strokeStyle, w = g.lineWidth;
    g.strokeStyle = SHADE; g.lineWidth = w + 2.5; g.stroke();
    g.strokeStyle = c; g.lineWidth = w; g.stroke();
  }
  /** Dark see-through backing with one cut corner. */
  private plate(x: number, y: number, w: number, h: number, cut = 10): void {
    const g = this.g;
    g.fillStyle = PLATE; g.beginPath(); g.moveTo(x + cut, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.lineTo(x, y + cut); g.closePath(); g.fill();
  }
  /** Four corners round a target. */
  private brackets(x: number, y: number, r: number): void {
    const g = this.g, k = r * 0.45;
    g.beginPath();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + a * r, y + b * (r - k)); g.lineTo(x + a * r, y + b * r); g.lineTo(x + a * (r - k), y + b * r); }
    this.ink();
  }
  /** Moving scale beside a boxed number: speed on the left, height on the right. */
  private tape(x: number, y: number, side: number, value: number, step: number, per: number, name: string, colour: string): void {
    const g = this.g, H = 92;
    g.strokeStyle = colour; g.lineWidth = 1.5;
    g.save(); g.beginPath(); g.rect(x - 90, y - H, 180, H * 2); g.clip();
    g.beginPath();
    const first = Math.ceil((value - H / per) / step) * step, big: [number, number][] = [];
    for (let v = first; v < value + H / per; v += step) {
      if (v < 0) continue;
      const at = y - (v - value) * per, major = Math.round(v / step) % 5 === 0;
      if (Math.abs(at - y) < 19) continue;
      g.moveTo(x, at); g.lineTo(x + side * (major ? 12 : 6), at);
      if (major) big.push([v, at]);
    }
    this.ink();
    for (const [v, at] of big) this.text(String(v), x + side * 18, at, 12, colour, side < 0 ? 'right' : 'left');
    g.restore();
    const w = 84, left = side < 0 ? x - w : x;
    g.fillStyle = 'rgba(4,16,20,.62)'; g.strokeStyle = colour; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x - side * 8, y); g.lineTo(x, y - 8); g.lineTo(x, y - 17); g.lineTo(x + side * w, y - 17); g.lineTo(x + side * w, y + 17); g.lineTo(x, y + 17); g.lineTo(x, y + 8); g.closePath(); g.fill(); g.stroke();
    this.text(String(Math.round(value)), left + w - 8, y + 1, 25, colour, 'right');
    this.text(name, x + side * (w / 2), y - H - 12, 12, colour, 'center');
    g.lineWidth = 2;
  }

  private arrow(x: number, y: number, angle: number, colour: string, size = 1): void {
    const g = this.g;
    g.save(); g.translate(x, y); g.rotate(angle); g.scale(size, size); g.fillStyle = colour; g.strokeStyle = SHADE; g.lineWidth = 3;
    g.beginPath(); g.moveTo(12, 0); g.lineTo(-7, -8); g.lineTo(-7, 8); g.closePath(); g.stroke(); g.fill(); g.restore();
  }

  private text(s: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign): void {
    const g = this.g, kept = g.strokeStyle;
    g.font = `600 ${size}px Bahnschrift, "DIN Alternate", "Segoe UI", system-ui, sans-serif`;
    g.textAlign = align; g.textBaseline = 'middle';
    g.strokeStyle = SHADE; const w = g.lineWidth; g.lineWidth = Math.min(4, 2 + size * 0.07); g.strokeText(s, x, y); g.lineWidth = w;
    g.fillStyle = colour;
    g.fillText(s, x, y);
    g.strokeStyle = kept;
  }
}
