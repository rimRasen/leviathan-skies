# Build-ready combat designs (2026-12-26)

> Written for the browser version, which has been removed. Paths starting with `src/`, `tests/` or `public/` are in the [last commit with the browser version](https://github.com/rimRasen/leviathan-skies/tree/0352048).

Line numbers are from the code as read on this date. **[READ]** page fetched, **[SUM]** search summary only, **[CODE]** read in our source, **[MEASURED]** from a throwaway script outside the project (not committed), **[J]** judgement or a starting guess to tune.

## 1. Enemies that chase you low

**Today** [CODE] `src/sim/ai.ts` 268-273: three points along the path (0.8, 2, 3.5 s) need 180 m of room (90 for ROOK or a diving defender); the only escape is to climb.

**Idea** (same family as "context steering": score many directions, drop the dangerous ones [SUM] [Fray via gamedev.net](https://gamedev.net/articles/programming/artificial-intelligence/smarter-steering-using-context-for-direction-r3149); a hobby game does exactly this for canyons [READ] [mecha PR #20](https://github.com/dreamr-official/mecha/pull/20)).

```
every 12 steps (0.1 s), staggered by f.id:
  want = direction the current mood already chose (m.aim)
  if chasing and target is low: want = direction to a breadcrumb
        (target's own past position, ~1 s ahead of my nearest point on its trail)
  candidates = want + yaw {0,±12,±25,±45,±70}° × climb {0,8,20,40}°
  cost = |yaw| + 1.6*climb + 0.4*angle(candidate, last choice)     // climbing costs more than turning
  for candidate in cost order:
     predict 4 s in 0.25 s steps: path swings from jet.path to candidate at 0.6 * maxTurnRate,
                                  starting after 0.5 s (time to bank)
     if every sample passes !underground(x, y - floor, z): take it, stop
  if none: take the one that lasted longest, with aim.y = 1.4
throttle: aim for target speed + (range-700)/5, clamped 180 .. target+60
```
Do **not** add braking or high-G to the escape: both made crashes worse [MEASURED].

**Turn room.** At 250 m/s a JACKAL turns in about 800 m radius, at 350 m/s about 1600 m [J, from `tuning.ts`]. The canyon's tightest bend is 1040 m and it is about 460 m wide at 100 m above the floor [MEASURED]. So speed control is part of the design.

**Measured** (JACKAL physics, simplified chaser, leader on rails; not the real `decide`):

| Case | Method | Time below 200 m | Target in front (within 25°) | Crashes |
|---|---|---|---|---|
| Canyon, 3 spots, 220-280 m/s | today | 7-28% | 14-38% | 0 |
| | floor 50 only | 35-75% | 30-77% | 0 |
| | feelers, floor 50, 3 s | 82-100% | 66-100% | 0 |
| Dunes | today / floor 50 | ~20% / 100% | 83-100% | 0 |
| 32 weaving runs over rough land | today | 12% | 47% | 1 |
| | floor 50 only | 65% | 75% | 3 |
| | feelers 4 s, cautious turn (as above) | 68% | 66% | 1 |

So: **lowering the floor alone gets much of the gain** (one line). Feelers add canyon following and safety.

**Per type** (new `floor` in `PilotType`, metres; [J]): kite 180 (your refuge against trainees), jackal 70, ace 50, bolt 150, wingman 80, NEEDLE 40. LANCER and bombers unchanged. Cadet: keep 180. Apply the low floor only when the target is under 250 m or during a `dive` defence; otherwise keep 180.

**Cost** [MEASURED]: `underground` about 1.1-1.8 µs. A decision took 16-120 calls on average, worst case about 600 (1 ms). Ten pilots at 10 Hz is at most ~2% of one core. No per-step cost if staggered.

**What can go wrong**
- Crashes: about 1 in 30 hard chases. Acceptable and fun, but credit the player: in `combat.ts` 223 `destroy(f, null)` gives no score; pass the player if it was chasing them.
- Unfair kills: no extra missiles (shot spacing already applies); keep a 1.5 s delay before a missile after the chaser first drops below 200 m [J].
- Missile sites' 130 m rule: only the player's side is targeted, so low enemies are safe from them. In mixed waves, going low now means a jet behind and climbing means SAMs. That is good tension; watch Cadet.
- Porpoising: the chaser dives at a target below its floor, then escapes. Raise `want` to target height + floor.
- Feelers ignore bridges and rocks, which already don't stop enemies.
- Wobble can spoil gun aim: skip feelers when `jet.pos.y - ground > 600`.

**Steps**
1. Add `floor` to `PilotType` and use it at ai.ts 271. Play it.
2. New `src/sim/lowfly.ts` (pure, no Three.js): `steerClear(jet, want, last, floor, rate)`; replace 268-273.
3. Breadcrumb: a short ring buffer of positions on `Fighter` (`combat.ts` 16-49), 10 per second, 8 s.
4. Speed control in the `attack` branch (ai.ts 215).

**Test** `tests/lowchase.test.ts`: put the player on rails down the canyon at z 9000 and along the dunes course at 90 m, one JACKAL behind, real `Combat.step`. Expect: below 200 m over 60% of the time, behind within 1.5 km over 80%, no crash in 5 seeds. Then re-run `feel`, `combat`, `missions`, `ground` tests.

**Ask the player:** Should trainees stay a safe escape? Is it fun when a chaser follows into the canyon, or unfair?

## 2. Convoy mission ("Supply Line")

### What players think of it elsewhere
- AC7's truck mission (Mission 8) is split: a sandstorm hides the trucks, locks drop, drones harass, and it has a timed first phase. One poster calls it among the best, others among the worst. Tips are about *finding* the trucks. [READ] [Steam thread](https://steamcommunity.com/app/502500/discussions/0/2643000642393397671)
- PCGamesN counts truck hunting in that sandstorm as a series strength. [SUM] [review](https://www.pcgamesn.com/ace-combat-7-skies-unknown/pc-review)
- Lesson [J]: moving targets are fine; hunting for invisible ones is what annoys. Make them easy to see (dust trail, marker). Nothing useful found on anti-ship missions.

### Design
- **Region and route:** Red Waste, north along (-18300,7600), (-18600,6600), (-19200,5700), (-18900,4700), (-18700,3700), (-18300,2900), (-17500,2100), (-18000,1100), (-17400,200), (-17500,100). 9.8 km, steepest step 10%, 99% desert [MEASURED]. Store the points as data; do not path-find while playing. To make more routes: A* on a 100 m grid of `terrainHeight`, cost = distance × (1 + 30·slope + 150·slope²), forbid slope over 0.2, height under 12 m and within 1 km of the canyon (0.2 s per route) [MEASURED].
- **Speed and deadline:** start at (-19200,5700), about 6.4 km to go, at 28 m/s: under 4 minutes; par 180 s. Screen: "PASS 3.1 km · 1:50".
- **Vehicles**, 160 m apart: 8 TRUCK (hp 30, 150 points, 5 gun hits), 1 TANKER (hp 30, 200, blast like a depot), 2 GUN TRUCK (flak rules, 200), 1 LAUNCHER (missile rules, 300, joins halfway from a side point). All numbers [J].
- **Pressure:** first truck destroyed → radio, then 2 JACKAL after 20 s. Halfway → 1 BOLT.
- **Choice:** destroying the *lead* truck stops the column for 10 s while it drives round. Teach it in the tip.
- **Scoring:** arrivals give nothing and cost 200 each. The mission always completes (as NEXT.md says); the rank shows how well.
- **Versus a base attack:** targets move and are spread out (long strafing passes), the clock is visible, guards travel with the targets, and hills change who can see whom.

### Code [CODE]
- `tuning.ts` `groundTypes` (41): add `truck`, `tanker`; `missions.ts` `Stage`: add `convoy?: { route: [number, number][]; speed: number }`.
- `world.ts`: new `runConvoy()` called from `runMission`; arrival copies the cruise-missile code at 249-253 (`alive = false`, no score).
- Movement each step: set `f.prevPos = f.jet.pos` **first** (hit detection `passed()` uses it), then `f.jet = createJet(pos, heading, speed)` with y = `terrainHeight + 4`, so gun lead and missile steering see the motion.
- **Trap 1:** `place()` sends every unmounted ground target to `placeSite` (world.ts 185, 214); respawn would teleport the convoy. Skip convoy vehicles there.
- **Trap 2:** `startJet()` needs a convoy case (restart 4 km behind the lead truck).
- **Trap 3:** add the mission at the **end** of `missions`. `hangar.ts` paints are built from mission order and the saved paint is an index; tests use `missions[2]` and `[3]`.
- `depot` blast test (combat.ts 386) must include `tanker`.
- `render/ground.ts` (boxes first, then Blender models), `hud.ts` (distance and time, markers), dust trail in `effects.ts`.

**Order:** data and movement with boxes → hits and scoring → guards and radio → visuals → mission select text.
**Tests** `tests/convoy.test.ts`: vehicles stay on the ground and on the route; an idle player finishes with every truck arrived and a C; `scriptedPilot` with 4x GROUND kills at least 6; respawn leaves vehicle positions unchanged; `missions.test` passes with the new mission.
**Ships later:** same route and arrival code on open water (find sea by sampling `terrainHeight < -5`; not checked). A warship = a moving hull with mounted guns, like `boss.ts` with `mount` (combat.ts 182 limits firing arcs).
**Ask the player:** Should too many arrivals fail it after all? Desert again (Low Road is there), or elsewhere?

## 3. Pair tactics and rival phases

Basis: defensive split, drag (one lures, one strikes) and sandwich are real pair tactics [READ] [Wikipedia](https://en.wikipedia.org/wiki/Basic_fighter_maneuvers). Everything else here is [J].

### New states (`ai.ts`)
`Mood` (line 10) gains `'bait'` and `'hook'`. `Mind` gains `mate: Fighter | null`. `Combat` gains `playWait` (seconds until another pair play, so only one at a time).

| Play | Trigger | Bait | Hooker | Ends |
|---|---|---|---|---|
| Split | in `startDefending` (68): hunter is the player, a team mate within 1500 m is in attack/hold/formation | does its normal `break`, `side` = s | `side` = -s, mood `hook` | 8 s |
| Drag | JACKAL in `attack`, player lined up on its JACKAL mate (cone as at line 159, 1500 m) | mood `bait`: gentle weave ahead of the player, throttle holds 500-900 m, no sharp breaks | mood `hook` | 6 s |

`hook`: aim at `player.pos - player.path*900` (the `flank` code at line 230), throttle 1; when within 1200 m and behind, go to `attack` with `commit = 4`.
Both end early if either dies, a missile is chasing the bait (normal `evade` wins), or the player switches target to the hooker (hooker then uses `startDefending`).

Radio, sent 1 s **before** the hooker can fire, as new `trick` values in `combat.ts` 57, handled in `world.ts` 426-430: "They're splitting! One's coming round behind you." / "That one's bait. Check six!" / "Hooker's on your tail."

### Fairness limits
- One play at a time; 20 s rest after it (`playWait`).
- The hooker takes one of the existing attack places (`combat.attackers` counts `attack` only: count `hook` too).
- Shot spacing (`shotWait`, `level.gap`) unchanged; hooker's `missileWait` at least 1.5 s.
- Cadet: no plays. Pilot: split and drag. Ace: rest 12 s.
- Not for KITE, BOLT, LANCER or ROOK.

### Rival phases
`Rival` (missions.ts 34) gains `phases: { below: number; style: Partial<PilotType>; line: string }[]`. Apply in `world.ts report()` on a `hit` of a named ace: take the lowest threshold passed (one LONG AIR does 100 of 180 and may skip one), set `f.own = {...pilotTypes.ace, ...rival.style, ...phase.style}`. Health survives respawn (world.ts 201, 204), so the phase does. Rules: always hittable, never heals, every change is said first.

| Rival | One idea | Phase | Counter for the player |
|---|---|---|---|
| FROST | Strikes out of cloud: after each pass runs into the nearest cloud, comes out again | at 1/2: waits only 4 s inside | catch him on the way in; "He's gone into the white." |
| MIRAGE | Decoy artist: burns flares, then drops to the dunes | at 1/2: `floor: 40`, `moves: ['dive','break']` (needs part 1) | gun, or wait out his 8 flares; "He's out of tricks soon, stay on him." |
| HARLEQUIN | Brake bait with a tell: rocks its wings 0.5 s, then brakes | at 1/2: trick rest 16 s → 8 s | pull up when you see the rock; "Watch the wings. He's about to brake!" |
| VULTURE | Commander: calls two JACKALs who run a split with him | at 2/3 calls them once; at 1/3 alone, `patience: 0.5`, `missileWait: 3` | kill the pair or go for him; "He's calling his guards!" |
| NEEDLE | Canyon duellist: when hurt, runs down to the river and under the bridges | at 1/2: flies the canyon line (`canyonX`), `floor: 40` | attack from above, or follow him through; "He wants you in the canyon." |

VULTURE's guards are not in the stage's `need` list (only the core), so they cannot block completion. Without part 1, NEEDLE and MIRAGE's low flying must wait.

**Files:** `ai.ts`, `combat.ts`, `world.ts`, `missions.ts`, `tuning.ts`.
**Order:** split → radio → playtest → drag → phases for two rivals → the rest.
**Tests:** forced pair, player aimed at one: the other ends up behind the player within 8 s in most seeds; never more attackers than `level.slots`; no second play within 20 s; a phase changes once at its threshold and survives respawn; `feel.test` head-on stays under 12%.
**Ask the player:** Do you want to be tricked, or is it annoying? Should rivals be hard (several tries) or a bonus you usually win?

## 4. Second speaker (COMMAND)

**The fault** [CODE] `World.radio` (world.ts 393-397) returns when ROOK is dead. ROOK comes back at the next stage or wave (`resupply`, 484, called *before* the stage's opening line at 322-323, so those lines play) or on respawn (205). What goes silent is everything in between: missile warnings, station hits, trick calls, rival lines.

Ideas used: a general line pool per event, chatter that gives way to danger (Valve's system picks the most specific rule [READ] [summary of Ruskin's talk](https://emshort.blog/2012/03/16/gdc-2012-talk-on-dynamic-dialogue/)); overlapping radio is hard to follow [READ] [iXBT](https://ixbt.games/en/reviews/2026/10/07/440751-obzor-ace-combat-8-wings-of-theve-bolse-cem-call-of-duty-na-samoletax.html).

### Data (`src/data/radio.ts`, new)
```ts
type Who = 'ROOK' | 'COMMAND';
interface Cue { who: Who; pri: 1 | 2 | 3; cooldown: number; lines: string[]; backup?: string[] } // backup: said by COMMAND if ROOK is down
export const cues: Record<CueName, Cue> = { ... };
```
`World.say(cue)`: skip if on cooldown; if ROOK is down use `backup` as COMMAND, or drop it if there is none; speak if `pri > current priority` or the channel is free; pick a variant not used last time (use `Math.random`, not `combat.random`, so fights stay repeatable). Channel time = 1.5 s + 0.05 s per character. Priority 3 cuts in; 1 is dropped, never queued. The event becomes `{ type: 'radio', who, text }`; `hud.ts` 166 and 356 use `who` and its time instead of `ROOK:` and 3 s. COMMAND gets another colour.

### Lines (text between slashes are variants)
| Cue (who, pri) | Lines |
|---|---|
| missile (COMMAND 3) | Missile, break now! / Incoming! Turn hard! / Missile on you, move! |
| station hit (COMMAND 3) | Station is hit! Stop the rest! / We took a bomb. No more of those. |
| station critical (COMMAND 3) | One more hit and the station is gone. |
| station lost (COMMAND 3) | We've lost the station. Regroup. |
| SAM ahead (COMMAND 2) | Missile sites ahead. Stay low. / Radar ahead. Keep under 130 metres. |
| spotted (COMMAND 2) | They see you. Get down! |
| reinforcements (COMMAND 2) | New contacts inbound. / More of them, heads up. |
| stage done (COMMAND 1) | Target down. Well flown. / That's the job. Stay sharp. |
| low health (COMMAND 2) | You're badly hit. Take it easy. / Your jet won't take much more. |
| rook down (COMMAND 2) | Rook is out. You're on your own for now. |
| rook back (ROOK 2) | Rook's back with you. / Miss me? |
| own kill (ROOK 1) backup | Good kill. / Nice shot. / That's one less. // Command confirms the kill. |
| rook kill (ROOK 1) | Splash one! / Got mine. |
| bolt (ROOK 2) backup | Fast one coming in! // Fast contact, closing on you. |
| cloud (ROOK 1) | They're ducking into cloud. |
| counter (ROOK 2) backup | They're turning on you! // Contact is turning to attack. |
| brake (ROOK 2) backup | Braking! Don't overshoot! // Watch your speed, contact is slowing. |
| split (ROOK 2) backup | They're splitting! // Pair is splitting, check behind. |
| chased low (ROOK 1) | They're following you down! |
| convoy (COMMAND 2) | Column is moving. Don't let them reach the pass. / Halfway to the pass, hurry. / One got through. |
| hidden (COMMAND 1) | Good cover. They can't lock you in there. |

Order replies and wingman-missile replies stay ROOK only. Stage and rival lines in `missions.ts` get a `who` (mission intelligence = COMMAND, "That is FROST!" = ROOK with COMMAND backup). Wording avoids "he" for unnamed enemies.

**Files:** new `data/radio.ts`; `world.ts` (243, 250, 254, 264, 299-300, 330, 342, 347, 389, 393-433, 458, 463, 468); `hud.ts`; `missions.ts`; optionally `sound.ts` (a second click pitch).
**Order:** 1. the bug alone: COMMAND speaks when ROOK is down (under an hour). 2. cue table and priorities. 3. new cues (low health, station critical, spotted).
**Tests** `tests/radio.test.ts`: with ROOK dead a missile still produces a COMMAND warning; priority 1 never cuts off 3; no variant twice running; every cue has a line.
**Ask the player:** Is the radio too chatty or too quiet? Should COMMAND have a name?
