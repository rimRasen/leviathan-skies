import { arms, isGround } from '../data/tuning';
import { leadPoint, noTrigger } from '../sim/combat';
import { add, length, normalize, scale, sub, vec } from '../sim/math';
import { neutralControls } from '../sim/pilot';
import { steerClear } from '../sim/lowfly';
import { canyonX, terrainHeight } from '../sim/terrain';
import type { World } from '../sim/world';

/** A plain scripted pilot, for playing whole missions in tests and in the browser: goes for what the stage needs, breaks for missiles, pulls away before hitting things. */
export function scriptedPilot(w: World, specials = false): () => void {
  const p = w.player;
  let away = 0, i = 0, run = false;
  return () => {
    i++;
    const c = neutralControls(), t = noTrigger();
    const wanted = (w.mission ? w.needed() : w.enemies()).filter((f) => f.kind !== 'reactor' && !(f.kind === 'vent' && w.boss?.design.route.kind === 'crawl')).sort((a, b) => Number(b.kind === 'ox') - Number(a.kind === 'ox') || length(sub(a.jet.pos, p.jet.pos)) - length(sub(b.jet.pos, p.jet.pos)));
    const foe = wanted[0], ring = w.nextRing();
    c.autopilot = !foe && !ring;
    if (ring) {
      // Rings: hug the ground on the way, then straight through the middle.
      const after = w.rings[w.ringsDone + 1], to0 = sub(ring.pos, p.jet.pos), lean = after ? Math.max(0, 1 - Math.hypot(to0.x, to0.z) / 700) * 0.05 : 0; // starts turning towards the ring after it
      const to = after ? add(to0, scale(sub(after.pos, ring.pos), lean)) : to0, flat = Math.hypot(to.x, to.z), low = ring.below < 1000;
      let y = to.y;
      if (flat > 350) for (const d of [150, 300, 500, 800, 1200]) if (d < flat - 250) y = Math.max(y, (terrainHeight(p.jet.pos.x + (to.x / flat) * d, p.jet.pos.z + (to.z / flat) * d) + (low ? 75 : 130) - p.jet.pos.y) * Math.min(4, flat / d));
      c.aim = normalize(vec(to.x, y, to.z)); c.throttle = 0.5;
    } else if (foe) {
      p.target = foe;
      const range = length(sub(foe.jet.pos, p.jet.pos)), fixed = isGround(foe.kind);
      c.aim = normalize(sub(leadPoint(p, foe, w.combat.weapons.gunSpeed), p.jet.pos)); c.throttle = range > (foe.mount && w.boss?.design.solid ? 3500 : 1500) ? 1 : 0.6;
      if (foe.mount && w.boss?.design.solid && range < 3500 && p.jet.speed > 280) { c.throttle = 0.3; c.brake = 1; }
      if (fixed && range < (foe.mount ? 450 : 650)) away = 5;
      if ((away -= 1 / 120) > 0) { c.aim = normalize(vec(p.jet.path.x, 0.45, p.jet.path.z)); c.throttle = 1; }
      else {
        // Uses a special missile when one fits the target and is ready, else the standard one.
        const ready = specials && i % 60 === 0 ? p.loadout.slice(1).find((n) => p.stock[n - 1].left && !p.stock[n - 1].wait && (foe.mount || isGround(foe.kind) === (arms[n - 1].hits === 'ground'))) ?? 0 : p.weapon;
        if (ready !== p.weapon) { w.combat.select(p, ready); p.target = foe; }
        t.missile = p.weapon ? i % 30 === 0 && (p.locks.get(foe) ?? 0) >= 1 : p.lock >= 1 && i % 240 === 0;
        t.gun = range < 900;
      }
      // A core on a leviathan's belly: gets well below it first, and leaves the way it came.
      const hull = w.boss, belly = foe.kind === 'core' && foe.mount && foe.mount.y < 0 && hull?.design.solid;
      if (belly) {
        const from = sub(foe.jet.pos, p.jet.pos), flat = Math.hypot(from.x, from.z);
        if (away > 0) c.aim = normalize(vec(p.jet.path.x, -0.12, p.jet.path.z));
        else if (from.y < Math.max(150, flat * 0.2)) c.aim = normalize(sub(add(add(foe.jet.pos, vec(0, -500, 0)), scale(hull.path, 300)), p.jet.pos));
      }
      // Long-range ground missiles need a clear view over the hills, so come in high.
      if (p.weapon === 3 && fixed && !foe.mount && range > 2500 && p.jet.pos.y < foe.jet.pos.y + 900) c.aim = normalize(vec(c.aim.x, 0.25, c.aim.z));
      const at = add(p.jet.pos, scale(p.jet.path, 700));
      if (foe.kind === 'dart') {
        // Follows the canyon just above its rim until it is close, then dives in from behind.
        const near = range < 1300 && p.jet.pos.z > foe.jet.pos.z, z = near ? foe.jet.pos.z : p.jet.pos.z + Math.sign(foe.jet.pos.z - p.jet.pos.z) * Math.min(700, range);
        if (!near) { c.aim = normalize(sub(vec(canyonX(z), 640, z), p.jet.pos)); c.throttle = 1; }
        const below = add(p.jet.pos, scale(p.jet.path, 350));
        if (terrainHeight(below.x, below.z) + 60 > below.y) c.aim = normalize(vec(p.jet.path.x, 0.6, p.jet.path.z));
      } else if (terrainHeight(at.x, at.z) + 200 > at.y) c.aim = normalize(vec(p.jet.path.x, 0.6, p.jet.path.z));
    }
    // Just out of a valley or the crater with nothing to do yet: climb.
    if (!foe && !ring && w.boss?.design.route.kind === 'crawl') { c.autopilot = false; c.aim = steerClear(p.jet, normalize(vec(p.jet.path.x, -0.1, p.jet.path.z)), null, 45, 0.35); c.throttle = 0.6; }
    else if (!foe && !ring) { if ([150, 300, 450, 700].some((d) => { const at = add(p.jet.pos, scale(p.jet.path, d)); return terrainHeight(at.x, at.z) + 150 > at.y; })) { c.autopilot = false; c.aim = normalize(vec(p.jet.path.x, 0.6, p.jet.path.z)); c.throttle = 1; } }
    // A crawler: comes round low to a place behind it, then flies under it from stern to bow, shooting what hangs there.
    const crawler = foe?.mount && w.boss?.design.route.kind === 'crawl' ? w.boss : null;
    if (crawler) {
      const d = crawler.local(p.jet.pos), lane = foe.mount!.x || 60, beside = d.x < 0 ? -1700 : 1700;
      if (run ? d.z < -650 || Math.abs(d.x - lane) > 0.5 * d.z + 400 : d.z > 1500 && Math.abs(d.x - lane) < 0.2 * d.z) run = !run;
      const to = sub(crawler.place(run ? vec(lane, -75, d.z - 600) : d.z < 1200 && Math.abs(d.x) < 1300 ? vec(beside, -60, d.z + 300) : d.z < 2300 ? vec(beside * 0.8, -60, 3000) : vec(lane, -75, 1900)), p.jet.pos);
      // Outside, it keeps below the radar: about 85 m over whatever is just ahead.
      if (!run || d.z > 500) {
        const flat = Math.hypot(to.x, to.z) || 1, ground = Math.max(...[0, 150, 300, 450].map((s) => terrainHeight(p.jet.pos.x + p.jet.path.x * s, p.jet.pos.z + p.jet.path.z * s)));
        to.y = ((ground + 85 - p.jet.pos.y) / 500) * flat;
      }
      c.aim = steerClear(p.jet, normalize(to), null, 45, 0.35); c.throttle = run ? 0.4 : 0.8; c.brake = 0; c.highG = false;
    } else {
      run = false;
      if (w.boss?.under(p.jet.pos)) { c.autopilot = false; c.aim = steerClear(p.jet, w.boss.path, null, 45, 0.35); c.throttle = 0.5; } // straight on until it is out
    }
    const threat = w.combat.threats(p)[0];
    if (!w.boss?.under(p.jet.pos) && !(crawler && threat?.owner.mount) && threat && length(sub(threat.pos, p.jet.pos)) < 700) { c.autopilot = false; c.aim = null; c.stickX = 1; c.throttle = 1;
      // Hard turns sink, so near the ground it climbs away instead.
      const ahead = add(p.jet.pos, scale(p.jet.path, 500)), room = p.jet.pos.y - Math.max(0, terrainHeight(p.jet.pos.x, p.jet.pos.z), terrainHeight(ahead.x, ahead.z));
      c.highG = room > 400; if (room < 600) c.stickY = 1; }
    // Goes round a leviathan's hull, never through it, and not into the ground on the way.
    const round = run || w.boss?.under(p.jet.pos) ? null : w.boss?.wayRound(p.jet.pos, p.jet.path, p.jet.speed, [0.5, 1.2, 2, 3]);
    if (round) {
      const next = add(p.jet.pos, scale(round, 900));
      c.autopilot = c.highG = false; c.stickX = c.stickY = 0; c.throttle = 0.7;
      c.aim = terrainHeight(next.x, next.z) + 200 > next.y ? normalize(vec(round.x, 0.5, round.z)) : round;
    }
    w.step(c, t);
  };
}
