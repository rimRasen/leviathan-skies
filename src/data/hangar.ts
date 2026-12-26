import { missions } from './missions';
import { arms, type FlightTuning } from './tuning';

/** The player's jets. Numbers multiply the shared flight settings, so the tuning panel still affects all of them. */
export interface PlayerJet {
  id: 'kestrel' | 'swift' | 'hammer';
  name: string; role: string; about: string;
  turn: number; speed: number; thrust: number; roll: number;
  armour: number; // 2 would halve damage taken
  air: number; ground: number; // share of the usual special missiles carried
  loadout: [number, number]; // special missiles fitted at first, as positions in `arms` plus one
}
export const jets: PlayerJet[] = [
  { id: 'kestrel', name: 'KESTREL', role: 'All-rounder', about: 'Good at everything, best at nothing. Start here.', turn: 1, speed: 1, thrust: 1, roll: 1, armour: 1, air: 1, ground: 1, loadout: [2, 3] },
  { id: 'swift', name: 'SWIFT', role: 'Dogfighter', about: 'The sharpest turner, with extra air missiles, but three missile hits finish it.', turn: 1.18, speed: 1.08, thrust: 1.12, roll: 1.2, armour: 0.75, air: 1.5, ground: 0.5, loadout: [1, 2] },
  { id: 'hammer', name: 'HAMMER', role: 'Ground attack', about: 'Shrugs off hits and carries twice the ground missiles, but turns and climbs slowly.', turn: 0.86, speed: 0.88, thrust: 0.9, roll: 0.8, armour: 1.6, air: 0.5, ground: 2, loadout: [3, 4] },
];
/** `rival`: only after shooting down the named ace of that mission. */
export const paints: { name: string; colour: number; rival?: string }[] = [{ name: 'Grey', colour: 0x9aa1a8 }, { name: 'Navy', colour: 0x35506e }, { name: 'Sand', colour: 0xb39a6b }, { name: 'Red', colour: 0xc8483c },
  ...missions.flatMap((m) => (m.rival ? [{ name: m.rival.name, colour: m.rival.colour, rival: m.id }] : []))];

export const flightOf = (j: PlayerJet, t: FlightTuning): FlightTuning => ({
  ...t, turnAtStall: t.turnAtStall * j.turn, bestTurnRate: t.bestTurnRate * j.turn, turnAtCruise: t.turnAtCruise * j.turn, turnAt400: t.turnAt400 * j.turn, turnAtMax: t.turnAtMax * j.turn,
  maxSpeed: t.maxSpeed * j.speed, maxThrust: t.maxThrust * j.thrust, rollRate: t.rollRate * j.roll,
});
/** How many of special missile `weapon` (position in `arms` plus one) this jet carries. */
export const carried = (j: PlayerJet, weapon: number): number => { const a = arms[weapon - 1]; return Math.round(a.ammo * (a.hits === 'air' ? j.air : j.ground)); };

/** What the player flies: saved between visits. */
export interface Hangar { jet: number; loadout: [number, number]; paint: number }
export function cleanHangar(h: Partial<Hangar> | null): Hangar {
  const pick = (v: unknown, n: number): number => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < n ? (v as number) : 0);
  const jet = pick(h?.jet, jets.length), l = h?.loadout, ok = Array.isArray(l) && l.length === 2 && l[0] !== l[1] && l.every((x) => Number.isInteger(x) && x >= 1 && x <= arms.length);
  return { jet, loadout: ok ? [l[0], l[1]] : [...jets[jet].loadout], paint: pick(h?.paint, paints.length) };
}
