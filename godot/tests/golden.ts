// Writes golden.json: numbers from the browser version, for the C# rules to be compared with.
// Run from the repository root: npx rolldown godot/tests/golden.ts --platform node --file /tmp/golden.mjs && node /tmp/golden.mjs > godot/tests/golden.json
import { scriptedPilot } from '../../src/dev/autoplay';
import { jets } from '../../src/data/hangar';
import { missions } from '../../src/data/missions';
import { defaultAssist as A, defaultFlight as F, defaultWeapons as W } from '../../src/data/tuning';
import { cloudAt } from '../../src/sim/clouds';
import { createJet, stepJet } from '../../src/sim/flight';
import { normalize, vec } from '../../src/sim/math';
import { flyControls, neutralControls } from '../../src/sim/pilot';
import { terrainHeight } from '../../src/sim/terrain';
import { World } from '../../src/sim/world';

const spots: number[][] = [];
for (let i = 0; i < 3000; i++) {
  const x = Math.sin(i * 12.9898) * 25000, z = Math.sin(i * 78.233) * 25000, y = 800 + (i % 50) * 60;
  spots.push([x, y, z, terrainHeight(x, z), cloudAt(vec(x, y, z))]);
}
// One jet, flown every way there is.
const flight: number[][] = [], jet = createJet(vec(0, 3000, 0), 0.3, 250);
for (let i = 0; i < 120 * 90; i++) {
  const s = i / 120, c = neutralControls(), leg = Math.floor(s / 6) % 7;
  if (leg === 0) c.aim = normalize(vec(Math.sin(s), Math.sin(s * 0.7) * 0.6, Math.cos(s)));
  if (leg === 1) { c.stickX = Math.sin(s * 2); c.stickY = 0.4; c.throttle = 1; }
  if (leg === 2) { c.stickX = -1; c.highG = true; c.throttle = 1; }
  if (leg === 3) c.autopilot = true;
  if (leg === 4) { c.yaw = 1; c.brake = 1; c.throttle = 0; }
  if (leg === 5) { c.highG = true; c.throttle = 0.5; if (s % 6 > 0.5) c.stickY = 1; }
  if (leg === 6) { c.expert = true; c.stickX = 0.5; c.stickY = 0.7; c.throttle = 0.8; }
  stepJet(jet, flyControls(jet, c, A, F), F, 1 / 120);
  if (i % 60 === 0) flight.push([jet.pos.x, jet.pos.y, jet.pos.z, jet.speed, jet.rot.x, jet.rot.y, jet.rot.z, jet.rot.w, jet.gLoad]);
}
// Whole missions, flown by the scripted pilot.
const battles = jets.map((j, n) => {
  const w = new World(F, A, W, [], true);
  w.equip({ jet: n, loadout: [...j.loadout], paint: 0 } as never);
  w.begin(missions.find((m) => m.id === 'drover')!);
  const step = scriptedPilot(w), trace: number[][] = [];
  for (let i = 0; i < 120 * 900 && !w.result; i++) {
    if (i % 120 === 0) trace.push([w.stage, w.score, w.deaths, w.enemies().length, w.jet.pos.x, w.jet.pos.y, w.jet.pos.z, w.player.hp, w.wingman!.jet.pos.x, w.combat.missiles.length]);
    step();
  }
  return { jet: n, trace, score: w.result?.score ?? -1, time: w.result?.time ?? -1 };
});
console.log(JSON.stringify({ spots, flight, battles }));
