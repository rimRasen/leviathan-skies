import { isGround, shotRules, sniper, type PilotType } from '../data/tuning';
import { leadPoint, noTrigger, type Combat, type Fighter, type Trigger } from './combat';
import { add, clamp, cross, dot, forwardOf, length, normalize, scale, sub, vec, type Vec3 } from './math';
import { neutralControls, type Controls } from './pilot';
import { clouds } from './clouds';
import { maxTurnRate } from './flight';
import { LOW_TARGET, SAFE_FLOOR, heightOver, pullOut, steerClear } from './lowfly';
import { AREA_HALF, terrainHeight, underground } from './terrain';

// Every pilot but the player. They produce the same Controls a player does, so they obey the same physics.

export type Mood = 'formation' | 'attack' | 'hold' | 'evade' | 'recover' | 'extend' | 'panic' | 'overshoot' | 'defend'
  | 'snipe'; // LANCER lining up from far off. Doesn't take one of the two attack places, but its missiles share the same spacing.
/** Ways to shake off someone pointing at you. */
export type Move = 'break' | 'climb' | 'dive' | 'scissors' | 'cloud';
export interface Mind {
  mood: Mood; time: number; trickWait: number; think: number; aim: Vec3; missileWait: number; judged: unknown; breaks: boolean; side: number;
  /** Formation: who to follow, and where beside them (right, up, forward). No leader: fly on, turning gently. */
  leader: Fighter | null; slot: Vec3;
  /** Defending: the current move, how many in a row, and the cloud being run to. */
  move: Move; moves: number; cloud: Vec3 | null;
  /** Attacking: swing over (1) or under (-1) the target on the way round behind it. */
  high: number;
  circling: number; // seconds spent trying to get behind the target
  commit: number; // seconds left of pressing an attack whatever the angle
  breakWait: number; // seconds until it can make another hard break
  aimed: number; // LANCER: seconds it has had its target lined up
  /** Following someone low: whether it is, seconds until it looks at the ground again, and the way round it found (null: the way it wants is clear). */
  low: boolean; look: number; way: Vec3 | null;
}
/** `look`: seconds until its first look at the ground, so that not everyone looks in the same step. */
export const newMind = (look = 0): Mind => ({
  mood: 'formation', time: 0, trickWait: 0, think: 0, aim: vec(0, 0, -1), missileWait: 6, judged: null, breaks: false, side: 1, leader: null, slot: vec(),
  move: 'break', moves: 0, cloud: null, high: 0, circling: 0, commit: 0, breakWait: 0, aimed: 0, low: false, look, way: null,
});

const setMood = (m: Mind, mood: Mood): void => { if (m.mood !== mood) { m.mood = mood; m.time = 0; } };
const gap = (a: Fighter, b: Fighter): number => length(sub(a.jet.pos, b.jet.pos));
const nearest = (list: Fighter[], to: Fighter): Fighter | null => list.reduce<Fighter | null>((best, o) => (!best || gap(o, to) < gap(best, to) ? o : best), null);

/** Who this pilot should be attacking now, or null to stay out of it. */
function pickFoe(f: Fighter, combat: Combat): Fighter | null {
  const foes = combat.foesOf(f).filter((o) => !isGround(o.kind)), player = combat.player; // ground targets only when told
  if (f.team === 0) {
    if (combat.order === 'cover') return nearest(foes.filter((o) => o.target === player && (o.mind?.mood === 'attack' || o.mind?.mood === 'snipe')), player);
    if (combat.order === 'focus') return player.target?.alive ? player.target : nearest(foes, player);
    const others = foes.filter((o) => o !== player.target);
    return nearest(others.length ? others : foes, f);
  }
  // Only a few press the same target at once; the others wait their turn.
  const open = foes.filter((o) => combat.attackers(o, f) < (f.team ? combat.level.slots : 2));
  return open.includes(player) && gap(f, player) < 9000 ? player : nearest(open, f);
}

function engage(f: Fighter, combat: Combat): void {
  const m = f.mind!, foe = pickFoe(f, combat);
  if (foe && foe !== f.target) f.lock = 0;
  if (foe) {
    if (m.mood !== 'attack' || foe !== f.target) {
      // Swing round on whichever side it is already on; pairs split to opposite sides.
      const to = sub(foe.jet.pos, f.jet.pos), off = dot(cross(foe.jet.path, vec(0, 1, 0)), scale(to, -1));
      const mate = combat.fighters.find((o) => o !== f && o.alive && o.team === f.team && o.target === foe && o.mind?.mood === 'attack');
      m.side = mate ? -mate.mind!.side : Math.abs(off) > 300 ? Math.sign(off) : combat.random() < 0.5 ? -1 : 1;
      m.high = combat.random() * 2 - 1;
    }
    f.target = foe; setMood(m, 'attack');
  }
  else if (f.team === 0) { f.target = null; setMood(m, 'formation'); }
  else { f.target = nearest(combat.foesOf(f).filter((o) => !isGround(o.kind)), f); setMood(m, 'hold'); }
}

/** Picks a different way out each time, from what this pilot knows. */
function startDefending(f: Fighter, from: Fighter, type: PilotType, combat: Combat): void {
  const m = f.mind!, jet = f.jet, last = m.mood === 'defend' ? m.move : null;
  const height = jet.pos.y - Math.max(0, terrainHeight(jet.pos.x, jet.pos.z)), away = normalize(sub(jet.pos, from.jet.pos));
  m.cloud = null;
  let near = 4500;
  for (const c of clouds) {
    const to = sub(c, jet.pos), d = length(to);
    if (d < near && d > 400 && dot(to, away) > -0.2 * d && dot(to, forwardOf(jet.rot)) > 0) { near = d; m.cloud = vec(c.x, c.y, c.z); }
  }
  const able = type.moves.filter((o) => o !== last && (o !== 'cloud' || m.cloud) && (o !== 'dive' || height > 500) && (o !== 'climb' || (jet.speed > 170 && jet.pos.y < 5000)));
  m.moves = last ? m.moves + 1 : 1;
  m.mood = 'defend'; m.time = 0;
  m.move = able[Math.floor(combat.random() * able.length)] ?? 'break';
  m.side = combat.random() < 0.5 ? -1 : 1;
  m.breaks = combat.random() < type.breakChance;
  if (m.move === 'cloud') combat.events.push({ type: 'trick', by: f, trick: 'cloud' });
}

export function decide(f: Fighter, type: PilotType, combat: Combat, dt: number): { controls: Controls; trigger: Trigger } {
  const m = f.mind!, c = neutralControls(), t = noTrigger(), jet = f.jet, w = combat.weapons, nerve = f.team ? combat.level.nerve : 1, slash = type.style === 'slash';
  m.time += dt; m.think -= dt; m.missileWait -= dt; m.trickWait -= dt; m.commit -= dt; m.breakWait -= dt;
  // Will it shake this missile off with a hard break? Depends on the pilot, the level and how well the shot was placed.
  const breaksFrom = (shot: number): boolean => {
    if (m.breakWait > 0 || combat.random() >= Math.min(0.95, type.breakChance * (f.team ? combat.level.breaks : 1) * shot)) return false;
    m.breakWait = shotRules.rest;
    return true;
  };
  if (type.style === 'bomber' && combat.goal) {
    const threat = combat.threats(f)[0], to = f.left ? scale(jet.path, 1000) : sub(combat.goal, jet.pos);
    if (threat && m.judged !== threat && length(sub(threat.pos, jet.pos)) < 1000) { m.judged = threat; t.flares = combat.random() < type.flareChance; }
    c.aim = normalize(vec(to.x, clamp(Math.max(1500, terrainHeight(jet.pos.x + jet.path.x * 2500, jet.pos.z + jet.path.z * 2500) + 700) - jet.pos.y, -400, 400) * 3, to.z));
    c.throttle = 0.35;
    return { controls: c, trigger: t };
  }
  if (type.style === 'runner') {
    // Straight away from whoever is nearest, weaving, back towards the middle at the map's edge.
    const from = nearest(combat.foesOf(f).filter((o) => !isGround(o.kind)), f), threat = combat.threats(f)[0], edge = Math.max(Math.abs(jet.pos.x), Math.abs(jet.pos.z)) > AREA_HALF - 3000;
    if (threat && m.judged !== threat && length(sub(threat.pos, jet.pos)) < 1100) {
      m.judged = threat; m.side = combat.random() < 0.5 ? -1 : 1;
      t.flares = combat.random() < type.flareChance; m.breaks = breaksFrom(threat.shot ?? 1);
    }
    const off = edge ? vec(-jet.pos.x, 0, -jet.pos.z) : from && gap(f, from) < 2500 ? sub(jet.pos, from.jet.pos) : jet.path, flee = normalize(vec(off.x, 0, off.z)), weave = Math.sin(m.time * 0.9) * 0.45;
    const low = terrainHeight(jet.pos.x + jet.path.x * 1500, jet.pos.z + jet.path.z * 1500) + 500 > jet.pos.y;
    c.aim = normalize(add(add(normalize(vec(jet.path.x, 0, jet.path.z)), scale(flee, 0.6)), vec(-flee.z * weave, low ? 0.6 : 0, flee.x * weave)));
    c.throttle = 0.65;
    if (threat && length(sub(threat.pos, jet.pos)) < 1100) { c.aim = normalize(add(jet.path, vec(-jet.path.z * m.side * 1.5, 0, jet.path.x * m.side * 1.5))); c.highG = m.breaks; }
    c.aim = combat.hull?.wayRound(jet.pos, jet.path, jet.speed, [1, 2]) ?? c.aim;
    return { controls: c, trigger: t };
  }
  if (type.style === 'sniper') {
    // Backs off from whoever is close, but shoots at someone far enough away, so one chaser can't silence it.
    const foes = combat.foesOf(f).filter((o) => !isGround(o.kind)), close0 = nearest(foes, f), away = nearest(foes.filter((o) => length(sub(o.jet.pos, jet.pos)) > sniper.min * 0.7), f);
    const foe = (f.target = away ?? close0), threat = combat.threats(f)[0];
    const close = threat ? length(sub(threat.pos, jet.pos)) : Infinity;
    if (threat && m.judged !== threat && close < 1200) {
      m.judged = threat; m.side = combat.random() < 0.5 ? -1 : 1;
      t.flares = combat.random() < type.flareChance; m.breaks = breaksFrom(threat.shot ?? 1);
    }
    const floor = Math.max(0, terrainHeight(jet.pos.x + jet.path.x * 1500, jet.pos.z + jet.path.z * 1500)) + 900, lift = jet.pos.y < floor ? 0.5 : 0;
    c.throttle = 0.55;
    if (foe) {
      const to = sub(foe.jet.pos, jet.pos), d = length(to);
      if (d > sniper.range * 0.9) c.throttle = 1; // too far to shoot: catch up
      // Runs when someone is near or it has just fired. Turns back on a timer, so a chaser can't silence it for good,
      // and that turn is when you can catch it.
      const reload = m.missileWait > 4, pressed = d < sniper.min * 0.7;
      if (m.mood === 'extend') { if (m.time > 12 || (!reload && away && m.time > 5)) setMood(m, 'snipe'); }
      else if ((reload && d < sniper.range * 0.6) || (pressed && m.time > 7)) setMood(m, 'extend');
      else setMood(m, 'snipe');
      const way = scale(normalize(to), m.mood === 'extend' ? -1 : 1), edge = Math.max(Math.abs(jet.pos.x), Math.abs(jet.pos.z)) > AREA_HALF - 3000;
      c.aim = m.mood === 'extend' && edge ? normalize(vec(-jet.pos.x, 0, -jet.pos.z)) : normalize(vec(way.x, m.mood === 'extend' ? 0.05 : way.y, way.z));
      if (m.mood === 'extend') c.throttle = 1;
    } else c.autopilot = true;
    if (threat && close < 1200) { c.aim = normalize(add(jet.path, vec(-jet.path.z * m.side * 1.5, 0, jet.path.x * m.side * 1.5))); c.highG = m.breaks; }
    if (lift && c.aim) c.aim = normalize(vec(c.aim.x, lift, c.aim.z));
    if (c.aim) {
      c.aim = combat.hull?.wayRound(jet.pos, jet.path, jet.speed, [0.6, 1.4, 2.4, 3.4]) ?? c.aim;
      // Coming down on someone from far above, it must be able to pull out again.
      if ((m.look -= dt) <= 0) { m.look = 0.1; m.way = pullOut(jet, c.aim, 0.6 * maxTurnRate(jet.speed, combat.flight) * type.turn * (f.team ? combat.level.turn : 1)); }
      if (m.way) c.aim = m.way;
    }
    return { controls: c, trigger: t };
  }
  const nose = forwardOf(jet.rot), threat = combat.threats(f)[0];
  const flat = normalize(vec(nose.x, 0, nose.z)), right = cross(flat, vec(0, 1, 0));

  if (m.think <= 0) {
    m.think = type.reaction * (0.7 + combat.random() * 0.8); // people don't react instantly
    const close = nearest(combat.foesOf(f).filter((o) => !isGround(o.kind) || o === f.target || (combat.order === 'focus' && o === combat.player.target)), f), range = f.target ? gap(f, f.target) : Infinity;
    const lost = m.mood === 'attack' && f.target && f.target.cover > 0.7 && m.time > 2.5; // can't see into cloud
    if (threat && length(sub(threat.pos, jet.pos)) < 1500 && m.judged !== threat) {
      // One decision per missile: notice it or not, and maybe spend a flare.
      m.judged = threat;
      m.side = combat.random() < 0.5 ? -1 : 1;
      m.breaks = breaksFrom(threat.shot ?? 1);
      if (m.breaks || combat.random() < type.dodgeChance) setMood(m, 'evade');
      if (combat.random() < type.flareChance) t.flares = true;
    }
    // A chaser: close behind and pointing this way.
    const chaser = combat.foesOf(f).find((o) => {
      const to = sub(jet.pos, o.jet.pos), d = length(to);
      return d < (type.trick === 'panic' ? 2500 : 750) && dot(to, forwardOf(o.jet.rot)) > 0.93 * d && dot(to, nose) > 0.5 * d;
    });
    if (chaser && m.trickWait <= 0 && m.mood !== 'evade') {
      if (type.trick === 'panic' && chaser.target === f && chaser.lock >= 1) { setMood(m, 'panic'); m.trickWait = 9; }
      if (type.trick === 'overshoot' && jet.speed > 170) {
        setMood(m, 'overshoot'); m.trickWait = 16; f.target = chaser; m.side = combat.random() < 0.5 ? -1 : 1;
        combat.events.push({ type: 'trick', by: f, trick: 'overshoot' });
      }
    }
    // Anyone lined up on this pilot, from any side, unless this pilot already has the upper hand.
    const hunter = combat.foesOf(f).find((o) => {
      const to = sub(jet.pos, o.jet.pos), d = length(to);
      // Someone busy with another target only scares it up close, so its friends are free to come for you.
      return !isGround(o.kind) && d < (f.team === 0 ? 1300 : o.target === f ? 2700 : 600) && dot(to, forwardOf(o.jet.rot)) > 0.94 * d && dot(o.jet.path, to) > -0.2 * d;
    });
    const charging = slash && f.target !== null && dot(nose, normalize(sub(f.target.jet.pos, jet.pos))) > 0.9;
    const free = (m.mood === 'attack' && m.commit <= 0 && !charging) || m.mood === 'hold' || m.mood === 'formation';
    if (hunter && free && type.moves.length && m.time > 0.6) startDefending(f, hunter, type, combat);
    if (m.mood === 'defend') {
      if (m.time > (m.move === 'cloud' ? 7 : 3.6)) {
        if (hunter && m.moves < (nerve > 1 ? 2 : 3)) startDefending(f, hunter, type, combat);
        else if (combat.random() < type.counter * nerve) { m.moves = 0; engage(f, combat); m.commit = 6; m.missileWait = Math.min(m.missileWait, 1); combat.events.push({ type: 'trick', by: f, trick: 'counter' }); }
        else { m.moves = 0; if (hunter) setMood(m, 'recover'); else engage(f, combat); } // out of ideas: a fair opening
      }
    }
    else if (m.mood === 'panic') { if (m.time > 4) setMood(m, 'recover'); }
    else if (m.mood === 'overshoot') { if (m.time > 3) engage(f, combat); }
    else if (m.mood === 'evade') { if (!threat || m.time > 3.5) {
      if (f.team && m.breaks && combat.random() < combat.level.strikeBack) { engage(f, combat); m.commit = 5; m.missileWait = Math.min(m.missileWait, 1.5); }
      else setMood(m, 'recover');
    } } // a fair opening for the other side
    else if (m.mood === 'recover') { if (m.time > 2.2) engage(f, combat); }
    else if (m.mood === 'extend') { if (m.time > (slash ? 7 : 5)) engage(f, combat); }
    else if (m.mood === 'hold') engage(f, combat);
    else if (m.mood === 'attack') {
      if (lost || range < (f.target && isGround(f.target.kind) ? 900 : slash ? 700 : 350) || m.time > (slash ? 14 : 22)) { setMood(m, 'extend'); m.side = combat.random() < 0.5 ? -1 : 1; }
      else if (!f.target || f.team === 0) engage(f, combat); // the wingman follows new orders at once
    } else if (close && (f.team === 0 ? combat.order !== 'free' || gap(f, close) < 7000 : m.time > 3 && gap(f, close) < 5500)) engage(f, combat);

    if (m.mood === 'recover') m.aim = flat;
    else if (m.mood === 'extend') m.aim = normalize(add(add(flat, scale(right, (slash ? 0.15 : 0.5) * m.side)), vec(0, 0.12, 0)));
    else if (m.mood === 'evade' && threat) m.aim = normalize(add(scale(normalize(cross(threat.dir, vec(0, 1, 0))), m.side), vec(0, -0.15, 0)));
    else if (m.mood === 'formation' && !m.leader) m.aim = normalize(add(flat, scale(right, 0.12)));
  }

  const foe = f.target;
  if (m.mood === 'attack' && foe) {
    const to = sub(foe.jet.pos, jet.pos), range = length(to), dir = scale(to, 1 / range), lead = leadPoint(f, foe, w.gunSpeed);
    const behind = dot(foe.jet.path, dir); // 1: right on its tail, -1: face to face
    const swing = !slash && !isGround(foe.kind) && behind < type.shotAngle && m.commit <= 0 && range < 5000;
    // Far away: straight at them. Close: lead for the gun. At a bad angle: lag, to stay behind.
    const point = range < 900 || slash ? lead : dot(foe.jet.path, dir) < 0.3 ? sub(foe.jet.pos, scale(foe.jet.path, 200)) : foe.jet.pos;
    let want = normalize(sub(point, jet.pos));
    if (swing && (m.circling += dt) > type.patience / nerve) { m.circling = 0; m.commit = 5; m.missileWait = Math.min(m.missileWait, 0.5); }
    if (swing) {
      // In front of the target there is only a head-on charge. Pass wide, over or under, and come round behind.
      const across = normalize(cross(foe.jet.path, vec(0, 1, 0))), wide = clamp(range * 0.6, 700, 1500);
      const gate = add(add(foe.jet.pos, scale(across, m.side * wide)), add(scale(foe.jet.path, -500), vec(0, m.high * 450, 0)));
      want = normalize(sub(gate, jet.pos));
    }
    m.aim = normalize(add(scale(m.aim, 1 - dt * 3), scale(want, dt * 3)));
    // A slasher slows down to come round, then charges.
    if (slash && dot(nose, dir) < 0.85 && jet.speed > 190) c.brake = 0.7;
    if (type.trick === 'charge' && foe === combat.player && m.trickWait <= 0 && range < 3500 && dot(nose, dir) > 0.97) {
      m.trickWait = 12;
      combat.events.push({ type: 'trick', by: f, trick: 'charge' });
    }
    c.throttle = slash ? (c.brake ? 0.2 : 1) : range > 1800 ? 0.9 : range < 700 ? 0.45 : 0.6;
    const allowed = f.team === 1 || combat.wingmanMissiles;
    if (allowed && !swing && f.lock >= 1 && range > 500 && m.missileWait <= 0 && foe.shotWait <= 0) {
      t.missile = true;
      m.missileWait = type.missileWait * (f.team ? combat.level.wait : 1) * (0.8 + combat.random() * 0.5);
    }
    // Short bursts only.
    t.gun = range < 800 && dot(nose, normalize(sub(lead, jet.pos))) > 0.9985 && m.time % 1.6 < (f.team ? combat.level.burst : 0.5);
  } else if (m.mood === 'hold' && foe) {
    // Circle the fight in view, close enough to join when a place opens.
    const to = sub(foe.jet.pos, jet.pos), range = length(to), dir = scale(to, 1 / range);
    m.aim = normalize(add(scale(cross(dir, vec(0, 1, 0)), m.side), scale(dir, clamp((range - 2300) / 1200, -0.8, 1.5))));
    c.throttle = 0.6;
    if (type.trick === 'flank') {
      // Lurk behind the target, ready to take over the attack from there.
      m.aim = normalize(sub(sub(foe.jet.pos, scale(foe.jet.path, 1300)), jet.pos));
      c.throttle = range > 2500 ? 0.9 : 0.5;
    }
  } else if (m.mood === 'defend') {
    const turn = scale(right, m.side * 1.6);
    c.throttle = 0.8;
    if (m.move === 'break') { m.aim = normalize(add(flat, add(turn, vec(0, 0.1, 0)))); c.highG = m.breaks && m.time < 1.1; }
    else if (m.move === 'climb') { m.aim = normalize(add(flat, add(scale(turn, 0.6), vec(0, 1.1, 0)))); c.throttle = 1; }
    else if (m.move === 'dive') { m.aim = normalize(add(flat, add(scale(turn, m.time < 1.5 ? 0.7 : 0.3), vec(0, m.time < 1.8 ? -0.9 : -0.1, 0)))); c.throttle = 1; }
    else if (m.move === 'scissors') { m.aim = normalize(add(flat, scale(right, (Math.floor(m.time / 1.3) % 2 ? -1 : 1) * m.side * 1.5))); c.throttle = 0.45; }
    else if (m.cloud) { m.aim = normalize(sub(m.cloud, jet.pos)); c.throttle = 1; }
  } else if (m.mood === 'panic') {
    m.aim = normalize(add(add(flat, scale(right, Math.sin(m.time * 3) * 1.1)), vec(0, Math.sin(m.time * 4.3) * 0.3, 0)));
    c.throttle = 1;
  } else if (m.mood === 'overshoot') {
    // Stand on the brakes in a tight climbing turn: a careless chaser shoots past.
    m.aim = normalize(add(add(flat, scale(right, m.side * 1.4)), vec(0, 0.5, 0)));
    c.brake = m.time < 1.4 ? 1 : 0; c.throttle = m.time < 1.4 ? 0 : 1; c.highG = m.time < 2;
  } else if (m.mood === 'formation' && m.leader?.alive) {
    const lead = m.leader.jet, ahead = normalize(vec(lead.path.x, 0, lead.path.z)), side = cross(ahead, vec(0, 1, 0));
    const spot = add(add(lead.pos, scale(side, m.slot.x)), add(vec(0, m.slot.y, 0), scale(ahead, m.slot.z)));
    const to = sub(spot, jet.pos), behind = dot(to, lead.path);
    m.aim = normalize(add(to, scale(lead.path, 450 + Math.max(0, -behind)))); // aim past the spot, so it settles instead of weaving
    c.throttle = clamp(lead.throttle + behind / 300 + (lead.speed - jet.speed) / 60, 0, 1);
    c.brake = behind < -60 && jet.speed > lead.speed ? 1 : 0;
  } else {
    if (m.mood === 'formation') m.leader = null;
    c.throttle = m.mood === 'evade' || m.mood === 'extend' ? 1 : 0.5;
  }
  if (m.mood === 'evade' && m.breaks && threat && length(sub(threat.pos, jet.pos)) < w.dodgeRange) c.highG = true;
  if (jet.speed < 130) c.throttle = 1;

  c.aim = m.aim;
  // Keep clear of friends.
  for (const o of combat.fighters) if (o !== f && o.alive && o.team === f.team) {
    const away = sub(jet.pos, o.jet.pos), d = length(away);
    if (d > 0 && d < 45) c.aim = normalize(add(c.aim, scale(away, (0.25 * (45 - d)) / 45 / d)));
  }
  c.aim = combat.hull?.wayRound(jet.pos, jet.path, jet.speed, [0.6, 1.4, 2.4, 3.4]) ?? c.aim;
  // Staying out of the ground beats everything else.
  if (f.team === 1 && type.floor < SAFE_FLOOR && combat.level.low) {
    // These pilots follow you down and look for a way round the hills. Ten looks a second.
    if ((m.look -= dt) <= 0) {
      m.look = 0.1;
      m.low = (m.mood === 'attack' && !!foe && !isGround(foe.kind) && heightOver(foe.jet.pos) < LOW_TARGET) || (m.mood === 'defend' && m.move === 'dive');
      const rate = 0.6 * maxTurnRate(jet.speed, combat.flight) * type.turn * combat.level.turn, way = steerClear(jet, c.aim, m.way, m.low ? type.floor : SAFE_FLOOR, rate);
      m.way = way === c.aim ? null : way;
    }
    if (m.way) c.aim = m.way;
  } else {
    for (const s of [0.8, 2, 3.5]) {
      const p = add(jet.pos, scale(jet.path, jet.speed * s));
      const room = f.team === 0 || (m.mood === 'defend' && m.move === 'dive') ? 90 : SAFE_FLOOR;
      if (p.y < room || underground(p.x, p.y - room, p.z)) { c.aim = normalize(vec(nose.x, clamp(1.6 - s * 0.3, 0.5, 1.4), nose.z)); break; }
    }
    if (slash) {
      // Too fast and clumsy for that alone: it also checks that it could still pull out a moment later.
      if ((m.look -= dt) <= 0) { m.look = 0.1; m.way = pullOut(jet, c.aim, 0.6 * maxTurnRate(jet.speed, combat.flight) * type.turn * (f.team ? combat.level.turn : 1)); }
      if (m.way) c.aim = m.way;
    }
  }
  if (jet.pos.y > 7000) c.aim = normalize(vec(m.aim.x, -0.3, m.aim.z));
  return { controls: c, trigger: t };
}
