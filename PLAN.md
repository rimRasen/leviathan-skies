# Project plan: browser jet combat game

Written 2026-12-26. Evidence and explanations are in [RESEARCH.md](RESEARCH.md). Every number here is a starting guess unless it links to a source.

## 1. What we are building

A single-player arcade jet combat game that runs from a link. You click, and within seconds you are flying low through mountains, locking missiles onto enemy jets while the radio talks to you.

**Version 1 contains**
- 5 missions of 5-10 minutes, with checkpoints and a rank at the end
- 3 fictional player jets, each with one special weapon
- 1 map, 60 x 60 km, reused with different weather and time of day
- 4 enemy air types (drone, fighter, bomber, ace), 3 ground types (anti-air gun, missile launcher, ship) and 1 boss
- Mouse + keyboard and gamepad, with Standard and Expert controls
- Text radio, a few voice lines, original music

**Version 1 does not contain:** multiplayer, mobile touch controls, VR, real aircraft, wingman commands, a cockpit view, landing or refuelling, or animated cutscenes. Each one is a large job that doesn't help prove the game is fun.

**Success test:** someone who has never seen the game shoots down an enemy within 3 minutes without help, and chooses to play a second mission.

## 2. Design rules

1. **Feel first.** No art until a grey box is fun to fly.
2. **Speed is a resource.** Hard turns spend it. This prevents endless circling.
3. **Always know where the enemy is.** Target boxes, off-screen arrows, and hold-to-look come before effects.
4. **Generous weapons, fair threats.** Plenty of missiles; every incoming one is announced and can be dodged.
5. **Never an empty sky.** Clouds, terrain or targets within a few seconds of flight, always.
6. **Every mission has a twist.** No two share the same main objective.

## 3. Technical decisions

| Decision | Choice | Why | What would change it |
|---|---|---|---|
| Renderer | Three.js **0.187.0**, WebGLRenderer | WebGPU version is still experimental; cloud and post libraries need WebGL; `postprocessing` rejects 0.188 | Milestone 3 measurements |
| Language, build | TypeScript, Vite | Type checks catch mistakes in a growing codebase | - |
| React | Not used in the game | A 60 fps loop gains nothing from it | - |
| Flight and collision | Our own code, no physics engine | We need a tuned feel, not realistic forces | Lots of tumbling debris |
| Game rules | Fixed 120 steps per second, no Three.js imports | Same handling on every monitor; testable without a browser | - |
| Entities | Plain classes with object pools | Under ~200 active things; an entity framework adds little | Thousands of entities |
| HUD | 2D canvas over the 3D view; HTML for menus | Sharp text, easy to change | - |
| Particles | Small custom system, three.quarks if it falls short | Trails and explosions are few and specific | Milestone 3 |
| Terrain | Generated hills first, then baked real elevation data, with detail reduced by distance | Real mountains look right, and the prototype isn't blocked on them | - |
| Clouds | Our own list of cloud volumes, known to the game rules | Missiles must know if you are hidden; shader-only clouds can't say | takram's clouds winning the Milestone 3 test |
| Hosting | Static files (Cloudflare or itch.io) | No server needed | Multiplayer |

### Structure

```
src/
  sim/      flight, missiles, guns, damage, AI, missions   (no Three.js, no browser)
  render/   scene, terrain, sky, clouds, effects, camera
  shaders/  every custom shader, kept together
  hud/      canvas HUD, radar, warnings
  input/    keyboard, mouse aim, gamepad -> one PilotInput
  audio/    engine, weapons, radio, music
  data/     jets, weapons, missions, tuning numbers
  dev/      tuning panel, performance readout
tests/
```

The main rule: **every jet, player or AI, is flown by the same `PilotInput`** (pitch, roll, yaw, throttle, fire). The AI can't cheat by accident, input can be recorded and replayed in tests, and multiplayer stays possible later.

The game rules report events such as `missileFired` and `targetDestroyed`. Rendering, sound and HUD react to them and never change the rules.

## 4. Starting numbers

**Flight values here are superseded:** handling now targets Ace Combat 8, and `src/data/tuning.ts` holds the current numbers.

These are for feel, not realism. All live in `data/` and can be changed while flying.

| Flight | Start | | Missile | Start |
|---|---|---|---|---|
| Stall begins / full stall | 80 / 55 m/s | | Speed | 800 m/s |
| Cruise | 250 m/s (900 km/h) | | Lock range | 2,500 m |
| Maximum, afterburner | 600 m/s | | Lock time | 1.0 s |
| Best turn rate | 30°/s at 140 m/s | | Maximum turn | 35°/s |
| Turn at cruise | 25°/s (~570 m radius) | | Guidance constant N | 3 |
| Turn at 400 m/s | 12°/s | | Fuel life | 6 s |
| High-G turn | 1.6x turn, heavy speed loss | | Reload | 4 s each, 2 rails |
| Roll rate | 180°/s | | Damage | 2 hits kill a fighter |
| Throttle response | 1.5 s | | Player stock | 80 missiles, 4 flares |

**AI limits that keep it beatable:** 0.3-0.8 s reaction delay, about 80% of the player's turn rate, at most 2 enemies attacking at once, and a short straight stretch after each evasive turn. Aces relax these limits one at a time.

## 5. Performance targets

Reference machine: a laptop with integrated graphics, 1080p, Chrome.

| Budget | Target |
|---|---|
| Frame rate | 60 fps, lowering resolution automatically under load |
| Game rules and other JavaScript | 4 ms per frame |
| Clouds | 5 ms of GPU time |
| Draw calls / triangles | 200 / 750,000 |
| Download before first flight | 10 MB |
| Total download | 50 MB |

There are three quality levels. No published measurements support these limits, so Milestone 3 confirms or replaces them.

## 6. Milestones

Each ends in a gate. If it fails, fix it or cut scope. Don't move on.

### M0. Skeleton (small) - built, gate passed by automated test
- Vite, TypeScript, test runner, fixed-step loop with interpolation
- On-screen tuning panel and frame-time readout
- **Gate:** a box moves identically at 60 and 144 Hz.

### M1. Flight feel (medium) - highest risk - built, gate waiting for a human playtest
- Flight model, chase camera, keyboard, mouse aim, gamepad
- Grey jet over simple generated hills, with speed cues (field-of-view change, wind streaks, camera lag)
- Time turns, acceleration and missile reloads in the free Ace Combat 8 demo as a reference for tuning
- **Gate:** you enjoy flying it for 10 minutes with nothing to shoot. Both mouse and gamepad can hold a canyon line.

### M2. Combat (medium) - built, gate waiting for human playtests
- Target selection, hold-to-look, lock-on, missiles, gun, flares, damage
- HUD: target boxes, off-screen arrows, radar, missile warning
- One fighter AI: patrol, chase, attack, evade
- **Gate:** 3 people who haven't played it each get a kill within 3 minutes, and a one-on-one fight is worth replaying. **If this isn't fun, stop and rework it. Nothing later will rescue it.**

### M3. World and performance (large)

**Status 2026-12-26:** terrain, haze, water, clouds, trails and explosions are built. We went straight to cloud sprites, without the takram comparison. Still open: bloom, map-edge check, the full stress scene and any test on a weaker computer. Some M4 ground targets are built too.

- Baked terrain with distance detail, sky, haze, water
- Test our cloud volumes against takram's clouds on the reference laptop, flying at 300 m/s
- Test the depth buffer and precision at the map edge
- Missile trails, explosions, afterburner, bloom
- Stress scene: 20 jets, 40 trails, 20 explosions
- **Gate:** the stress scene holds 60 fps on Medium. If clouds fail, use simple cloud sprites.

### M4. One finished mission (large)

**Status 2026-12-26:** built, together with much of M5: four missions, briefings, ranks, checkpoints, a boss, music. The gate (people playing it) is still open.
- Mission system: objectives, triggers, radio lines, checkpoints, ranking
- Ground targets, bomber, destruction that spreads to nearby targets
- One finished original jet model, engine and weapon sound, one music track
- Menu, briefing, results, settings with key rebinding
- **Gate:** the success test in section 1, with strangers, from a public link. This also tells you whether to continue.

### M5. Content (large)

| # | Mission | Twist |
|---|---|---|
| 1 | Intercept bombers | Teaches the controls through play |
| 2 | Strike a harbour | Ships and chained explosions |
| 3 | Canyon run | Stay low, under missile radar |
| 4 | Storm defence | Fight in and out of cloud; first ace |
| 5 | The airborne fortress | Boss with parts to destroy, ace returns |

- Two more jets, special weapons, remaining enemies, difficulty levels
- **Gate:** all five can be finished on Normal by someone other than you.

### M6. Release (medium)
- Browser checks (Chrome, Edge, Firefox, Safari), loading time, colour-blind and subtitle options, credits
- **Gate:** no crash in 10 complete playthroughs, and budgets met.

**After release, if people play it:** endless mode, more missions, then multiplayer. Multiplayer needs a server, lag compensation and cheat protection; treat it as a second project.

## 7. How we test

- **Automatic:** flight (turn rate at each speed, stall and recovery), missiles (hit a straight flyer, miss a well-timed break), mission logic, and recorded inputs giving the same result every time.
- **Browser:** the game loads, starts a mission and logs no errors.
- **Human:** feel can't be automated. M1, M2 and M4 need real people. Watch them silently and note where they get lost.

## 8. Risks

| Risk | Chance | Response |
|---|---|---|
| Flying isn't fun | Medium | M1 and M2 come before any art |
| Too much scope | **High** | Fixed list in section 1. Cut missions 3 and 4 first, then the third jet |
| Clouds too slow or smeared | High | Quality levels; sprite clouds as fallback |
| No good jet models | High | Low-poly original designs. Order or make one before M4 |
| Enemy AI looks stupid | Medium | Scripted flight paths for ordinary enemies; effort goes into aces |
| Mouse controls feel bad | Medium | Built and tested in M1, not added later |
| Legal complaint | Low | Original names, jets, music and world |

## 9. Choices for you

I've assumed a default for each so work isn't blocked.

| Question | Default | Decide by |
|---|---|---|
| Hobby or commercial? | Keep every asset safe for commercial use | M4 |
| Art style? | Clean low-poly with strong lighting: cheaper, and it hides missing detail | M3 |
| Who makes the jets? | Modelled in code first, then an artist if the game earns it | M4 |
| Title and setting? | Working title only | M4 |

## 10. First step

Build M0 and M1: a grey jet you can fly in the browser with a live tuning panel. It is the cheapest way to find out whether this game is worth making.
