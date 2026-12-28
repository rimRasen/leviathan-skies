# Leviathan Skies (working title)

An arcade jet combat game that runs in the browser, made with [Three.js](https://threejs.org) and TypeScript. Six combat missions over five regions, two flying bosses, endless waves, rival aces, a hangar with three jets, and four training courses.

![Chasing cruise missiles through the canyon, seen from the cockpit](docs/canyon.jpg)
![A training ring above the volcano at night](docs/volcano.jpg)

**The game is moving to a real engine.** The Godot version is in [`godot/`](godot/README.md), with three missions so far: a dogfight, an escort and the Drover. To play it on Windows, download the [launcher](https://github.com/rimRasen/leviathan-skies/releases/download/godot-latest/LeviathanSkies-Launcher.exe), which keeps it up to date. The browser version stays online.

It is an unfinished hobby project in the spirit of the Ace Combat games. It is not affiliated with or endorsed by Bandai Namco, and uses none of their material.

## Play

**[Play it in your browser](https://rimrasen.github.io/leviathan-skies/)** on a desktop computer with a mouse and keyboard. It downloads about 15 MB. In a normal tab Ctrl+W closes the page, so stay in full screen, or use `Shift` for hard turns.

### Run it yourself

You need [Node.js](https://nodejs.org) 22.12 or newer (24 also works).

```
npm install
npm run dev      # then open the address it prints
```

On Windows you can double-click `Play Leviathan Skies.cmd` instead, once `npm install` has run. It opens the game in a window without tabs, so that Ctrl+W flies the jet and doesn't close the page.

| Do this | Keys |
|---|---|
| Climb / dive | `S` / `W`, or mouse |
| Turn | `A` / `D` |
| Speed up / brake | `Space` / `Ctrl` or `C` |
| Hard turn | `Shift` + steer |
| Gun / missile | Left / right mouse button |
| Change missile type | `G`, mouse wheel, or `1` to `3` |
| Change target (hold to look at it) | `T` |
| Flares | `X` |

The start screen lists every control, including gamepad.

## Develop

```
npm test         # flight rules, combat, missions, land shapes
npm run build    # static files in dist/
```

The models and textures were made in Blender with the scripts in `art/`. Plan: [PLAN.md](PLAN.md). Ideas for what comes next: [NEXT.md](NEXT.md). Research notes: [RESEARCH.md](RESEARCH.md) and `research/`.

Controls follow Ace Combat 8's defaults and are listed on the start screen, with settings for Standard/Expert, high-G type and mouse sensitivity. Sideways mouse only points the nose, with a slight lean; banking and hard turns are A/D (Ace Combat 8 differs; this follows playtest feedback). `O` opens the tuning panel, which also shows frame times and a stopwatch for full turns.

## Layout

- `src/sim/` game rules: flight, control assists, terrain shape, crashes. Never imports Three.js; a test enforces it.
- `src/data/tuning.ts` every handling number.
- `src/render/`, `src/hud/`, `src/input/`, `src/dev/` drawing, overlay, devices, tuning panel.

## How it works

- Rules run 120 times a second whatever the monitor does; drawing blends between the last two steps.
- Everything that flies a jet produces one `PilotInput`. Enemies will use the same path.
- Post-stall manoeuvres are in `updatePostStall` in `src/sim/flight.ts`.
- Ctrl or C brakes. Ctrl + Space (or Shift) with steering is a high-G turn: `highGTurn` sharper, `highGDrag` slower, `highGSink` sinking. While flying, Ctrl shortcuts are kept from the browser, except Ctrl+W, T and N. Chrome, Edge and Brave leave those to the page only in full screen or in an app window without tabs. `Play Leviathan Skies.cmd` opens the game in such a window (and starts the server if needed), and take-off and resume go full screen by default (`fullscreen` setting, `enterFullscreen` in `src/main.ts`). Elsewhere pressing Ctrl in flight shows a warning, and closing asks first.
- The enemy pilot, autopilot and Standard steering share one assist (`steer` in `src/sim/pilot.ts`): roll until the jet's back faces the way you want to go, then pull.
- The ground is one function, `terrainHeight`. It shapes the picture and decides crashes, so they always agree up close; distant tiles are simplified.

## Tuning

Slider changes apply at once and are remembered in that browser. When it feels right, press **Copy settings** and put the numbers in `src/data/tuning.ts`.

## Not checked yet

- Whether it is fun. That is the M1 gate, and only people can answer it.
- How close it is to Ace Combat 8 side by side.
- Real mouse capture.
- A physical gamepad (tested with a simulated one).
- Integrated graphics, Firefox and Safari.

## Combat

- `src/sim/combat.ts`: locks, missiles, gun, flares, damage. `src/sim/ai.ts`: every other pilot, enemies and wingman. They use the same controls and physics as the player, with turn rate and engine power scaled by type.
- Pilot types, group rules and the wave list are `pilotTypes`, `groupRules` and `waves` in `src/data/tuning.ts`. `src/sim/world.ts` runs the waves and the wingman's radio.
- At most two enemies press one target at once; the others circle and wait. Enemy missiles at one target are at least 4.5 seconds apart.
- Dying repeats the current wave against whoever is left.
- Missiles always hit a target that doesn't defend. A high-G turn or post-stall flip within 1 km cuts their tracking; under about 300 m is too late. Flares work within 1.3 km for 1.5 seconds.
- All combat numbers are in `defaultWeapons` and the tables above in `src/data/tuning.ts`. They are our guesses, not Ace Combat 8's values, and are not in the `O` panel.
- `SCAN=1 npx vitest run tests/combat.test.ts -t scan --silent=false` prints dodge rates for several missile settings.
- `src/render/effects.ts` draws the fight, `src/audio/sound.ts` makes the sounds in code.
- First play feedback (2026-12-26): combat is a good start but basic.
- Each enemy type has a trick (`trick` in `pilotTypes`): KITE weaves in panic when locked, JACKAL waits behind you, BOLT charges, ACE brakes so you overshoot. ROOK calls out the last two.
- Impact: `impact()` in `src/main.ts` adds a short near-freeze, camera kick and sound. Falling wrecks in `effects.ts` are only for show.
- Up/down can be inverted separately for mouse, keyboard and gamepad (`invertMouse`, `invertKeys`, `invertPad`).
- Player feedback (2026-12-26): difficulty about right; enemies felt the same; hits felt weak; the wingman went unnoticed. The last three were worked on afterwards and need a new playtest.

## World and cover (2026-12-26)

- `src/sim/clouds.ts` defines every cloud as a cluster of balls. `src/render/sprites.ts` draws those same balls, so what looks like cover is cover. Deep cloud slows locks, shortens lock range and makes missiles lose you. Hills block locks too (`clearLine` in `combat.ts`).
- `src/render/atmosphere.ts` holds the sun, haze, shared noise and cloud shadows. It replaces Three.js's fog code, and `scene.fog.near` carries how deep in cloud the camera is. Import it before creating materials. Its colours are final screen colours.
- Ground colours are worked out per pixel in `src/render/terrain.ts`. `src/render/landcover.ts` places forest and farmland for both the ground and the trees.
- Ground targets: `groundTypes` and `groundRules` in `tuning.ts`; behaviour in `runGround` (`combat.ts`); models in `src/render/ground.ts`. SAMs can't see a jet below `samFloor`. A destroyed depot destroys everything within `depotBlast`.
- Missile types: the `arms` table in `tuning.ts`. Number keys 1 to 5, G, mouse wheel or gamepad X/Square.
- Kills within `chainSeconds` of each other multiply points, up to `chainMax`.
- `lowGraphics` (start screen) lowers resolution and the number of cloud blobs.
- Speed at 2880 x 1620 on an RTX 4050 laptop: graphics card about 1.2 ms a frame, 1.5 ms flying through a large cloud. The app's browser pane was capped at 90 fps even when drawing nothing, so judge speed by graphics-card time there, not fps. Integrated graphics are untested.

## How enemies fight (reworked 2026-12-26)

The player said fights felt samey because enemies always flew straight at them. Measured with `tests/feel.test.ts`, as shares of the time an enemy is within 3.5 km (old, new):

| Group | Head-on | Player chasing |
|---|---|---|
| 2 KITE | 33%, 8% | 2%, 18% |
| 2 JACKAL | 13%, 6% | 11%, 23% |
| ACE + JACKAL | 13%, 5% | 16%, 32% |
| 2 BOLT | 30%, 17% | 6%, 30% |

- **Low flying:** `floor` in `pilotTypes` is how low a pilot follows you; at 180 it stays up and only hops over hills. The others look 4 s ahead ten times a second and take the nearest clear way, turning before climbing (`steerClear` in `src/sim/lowfly.ts`). `low` in `levels` turns this off for Cadet. BOLTs are too fast for that: they pull out as soon as flying on for another 1.5 s would be too late (`pullOut`). An enemy that hits the ground while attacking you counts as your kill.
- **Attacking:** a pilot in front of its target passes wide, over or under, then comes round behind (`swing` in `ai.ts`). `shotAngle` in `pilotTypes` says from how far round it may fire a missile. BOLTs still charge on purpose.
- **Defending:** a pilot being lined up on picks a move from its `moves` list (break, climb, dive, scissors, cloud), never the same twice running. After up to three moves it gives an opening, attacks, or with chance `counter` turns on its hunter for 6 seconds.
- **Arrival:** waves after the first come from any side except directly behind, on a crossing course.
- `LOOK=1 npx vitest run tests/feel.test.ts --silent=false` prints the measurements.
- `patience` in `pilotTypes`: a pilot that circles this long without a shot presses one attack anyway. Added because one-on-one JACKALs and ACEs never got a shot.

## Missions (2026-12-26)

- `src/data/missions.ts` holds briefings, stages, par times and rank limits. `World.begin(mission)` starts one, `begin(null)` starts endless waves; `runMission` moves through the stages.
- Being shot down or losing the station restarts the current stage and costs 500 points. A repeated stage can't earn its points twice after the station is lost.
- Score = target points x chain + time bonus - 500 per death. `fairScore` is every target once plus the full time bonus; S needs 1.25 times that, so it takes chains.
- **Bombers (OX)** fly straight at the station and ignore you. Each one that arrives takes 34% off it.
- **Flagship:** `src/sim/boss.ts` moves the hull on a circle; its engines, guns and core are ordinary ground targets with a `mount`. Top guns can't see more than 45 m below them, and only one gun hangs underneath. Its hull stops jets but not shots.
- `needed()` lists what still has to be destroyed; those targets carry a TGT mark and are offered first.
- Best ranks are kept in the browser (`jet-best`).
- `src/dev/autoplay.ts` is a crude scripted pilot. `npx vitest run tests/missions.test.ts --silent=false` plays every mission with it and prints times, ranks and deaths. In the browser console, `game.start(game.missions[3])` jumps to a mission.
- Jet models are described by the `DESIGNS` table in `src/render/jet.ts`. Music is generated in `src/audio/music.ts` and thickens when enemies are near.

## Speed, corrected (2026-12-26)

With 19 enemy jets: rules 0.1 ms a step, drawing calls 1.7 ms a frame (worst 12.8). The app's browser pane shows the game at 90 fps, but a blank page at 180. Stopping all the game's drawing and removing its canvases left the page at 90, so drawing is not what limits it. The cause is not known; compare in Chrome with the `O` panel. One-second pauses happen on a blank page there too.

## Missile types and air defences (2026-12-26)

- The player said basic missiles aren't always practical, because getting near air defences is dangerous and nearly always needs flares. LONG GROUND locks at 6.5 km; missile sites reach 4.2 km (`samRange`).
- `tests/ground.test.ts` flies the same guarded base with three types. LONG GROUND: 4 of 5 targets, never shot at. Standard: 2 targets, 9 hits taken, shot down. 4x GROUND: 4 targets, 4 hits taken, shot down. The pilot never dodges or uses flares, so people should do better.
- `Combat.suits` says which targets a type can hit; choosing a type moves the target to one it can. Flagship parts count as both air and ground.
- The radar draws each site's reach as a red circle. A target's underline turns red when you are inside its reach.
- One flare returns every `flareRegrow` seconds. Only the player carries special missiles.

## Hangar and LANCER (2026-12-26)

- `src/data/hangar.ts` holds the player's jets: multipliers on `defaultFlight`, armour, missile share and usual missiles. `World.equip` puts the player in one; `src/hud/hangar.ts` draws the menu. The choice is saved in localStorage `jet-hangar` and applies at the next take-off.
- `Fighter.loadout` lists the missile types a jet carries. `Fighter.stock` is still indexed by the whole `arms` table.
- A `World` that was never equipped (most tests) has the plain jet with every missile type.
- LANCER (`style: 'sniper'` in `pilotTypes`, numbers in `sniper`) fires long-range missiles from 1.8 to 6 km. It runs after firing or when pressed, then turns back on a timer; without the timer ROOK chased it off for good and it never fired. It has its own branch in `ai.ts` and `snipe()` in `combat.ts`. `Mind.aimed` is its aiming time; `commit` belongs to the dogfighters.
- `scriptedPilot(world, true)` also uses special missiles. It climbs before using LONG GROUND, because hills block the lock.

## Graphics and Blender models (2026-12-26)

- `art/*.py` builds every model in Blender 5.3.1 and saves `public/models/*.glb` (20 MB with the DROVER). Blender runs as its official Python package; to rebuild: `python -m venv blender`, `blender/Scripts/pip install bpy==5.3.1` (Python 3.13), then `blender/Scripts/python art/jets.py` and `art/world.py`. The game itself doesn't need Blender.
- `jets.py`: one table of shapes. Panel lines, stains and crevice shadows are baked into textures. The game tints the `skin` material with the paint colour.
- `src/render/models.ts` loads the files before play and makes the sky picture that shiny surfaces reflect. `post.ts` adds the glow. The sun's shadow map covers only the player's jet.
- Low graphics turns off the glow and the jet's self-shadow, and draws fewer trees and cloud puffs.

## Time of day and weather (2026-12-26)

- Each mission has a `sky` in `src/data/missions.ts`: dawn, storm, sunset or night. Survival uses noon.
- `src/render/mood.ts` holds one table of numbers per sky (sun position, light, sky, haze, clouds, sea, smoke), plus rain and lightning. Change a look there.
- `air` in `atmosphere.ts` is one shared number array that every shader reads, so changing the sky rebuilds nothing.
- Looks only: `src/sim` never reads `sky`. Enemies see and lock the same in every weather.
- Lightning never flashes more than once in five seconds, and doesn't light up the scene when Flashes is set to Reduced (the bolt itself still shows).
- **Comfort settings** (start and pause screens): Camera shake, View widens with speed, Flashes. If the system asks for reduced motion they start calmer (`calmFeel` in `src/data/tuning.ts`); the player's own choice wins.

## Harder dogfights, cockpit and towns (2026-12-26)
- **Difficulty** (`levels` in `src/data/tuning.ts`): Cadet, Pilot (default), Ace. It changes how often enemies dodge, how many attack at once, the gap between their missiles, how hard they turn and how much they hurt.
- **Dodging** (`shotRules`, `breaksFrom` in `src/sim/ai.ts`): each missile is judged at launch. Close shots from behind are hard to dodge; far or head-on shots are easy. After a hard break an enemy cannot break again for 6 s.
- **Views** (V): behind, cockpit, clear nose view. `src/render/cockpit.ts` draws the cockpit as its own scene over the finished world; its three screens are drawn by `Hud.screen`. The head follows the target button and the mouse look.
- **World**: `src/sim/landmarks.ts` holds the bridges and wind turbines, which are solid for the player only. Enemies and missiles pass through them. `src/render/towns.ts` draws them with the towns and boulders, which are not solid.
- Models: `art/cockpit.py`, `art/scenery.py`, and the near trees in `art/world.py nature`.

## The land (rebuilt 2026-12-26)
- **Shape**: `src/sim/terrain.ts` adds branching gullies to hills and mountains and buttresses to the canyon. `src/render/landmap.ts` holds the same formula for the graphics card. **Change both together**; `game.terrain.land.check(terrainHeight, x, z)` gives the largest difference in metres (0.05 when written).
- **Tiles** are shaped in background threads (`tile.worker.ts`). Each gets a picture of its slopes from the graphics card, so ridges stay sharp far away.
- **Shadows**: `LandMap.relight` works out once per mission where mountains block the sun. `shadeByLand` gives trees and houses the same shadows.
- **Surface**: the shader in `src/render/terrain.ts` mixes grass, fields, forest, stones, cliffs and snow, using pictures from `art/ground.py`.
- **Rocks**: sculpted in `art/rocks.py`, placed and made solid in `src/sim/landmarks.ts` (player only), drawn by `src/render/rocks.ts`.
- **Clouds**: puffs from `art/clouds.py`, photographed lit from six sides and mixed by the sun's direction.
- **Checking looks**: in the dev console, `(await import('/src/dev/look.ts')).look('peaks')`; also low, coast, plain, canyon, arch, start.

## Regions and trees (added 2026-12-26)
- **Regions**: `src/sim/regions.ts` lists the centres of five kinds of country: Heartland (green), Emberwood (autumn), White Reach (snow), Red Waste (desert, with savanna at its edge) and Cinderlands (lava). Move or add a centre there and the ground, trees, water, rocks, landmarks and on-screen name follow. Regions never change combat rules.
- **On the graphics card** they arrive as one small picture, `shared.uRegion` (`REGION` in `atmosphere.ts`).
- **Trees**: `art/trees.py` models ten kinds. Within about 400 m a tree is built from branch cards; further away it is three photos of itself. `choose()` in `src/render/scenery.ts` decides what grows where.
- **Landmarks**: `art/wonders.py` builds one kind per region plus lighthouses; `src/sim/landmarks.ts` places them and makes them solid for the player. The wreck can be flown through.
- **Views for checking**: autumn, snow, desert, ash, savanna, forest, castle, lighthouse, pagoda, dish, temple, wreck (see `src/dev/look.ts`).

## Missions and regions (2026-12-26)
Each mission has a `region` in `src/data/missions.ts`: 1 White Reach, 2 Red Waste, 3 Emberwood, 4 Cinderlands. Survival starts in the Heartland. `World.place` turns a new group's direction until it appears in that region, never from directly behind. `boss: { x, z }` is the centre of the flagship's circle. Starting a mission waits behind a short cover (`arriving` in `src/main.ts`) until the ground there is ready.

## Land shapes (2026-12-26)
- **Where:** `landform()` and `VOLCANOES` in `src/sim/terrain.ts`. Red Waste: dunes and stepped mesas. White Reach: ice-filled valleys, sharper peaks, ice cliffs at lakes. Emberwood: limestone towers. Cinderlands: a 2 km volcano with a crater, plus cinder cones. The Heartland keeps its canyon.
- **Two copies:** the graphics card has the same formulas in `LAND` (`src/render/landmap.ts`). Change both, then run `game.terrain.land.check(terrainHeight, x, z)` in the browser console: it gives the largest difference in metres (0.11 or less on 2026-12-26).
- **Crash check:** `underground()` skips the full sum when clearly above ground. If a shape can add more than `FORM_TOP`, raise it. `tests/landforms.test.ts` checks this.
- **Ash plume:** `src/render/plume.ts`; looks only.
- **Bases** (`placeSite` in `src/sim/world.ts`) avoid spots above 600 m or hemmed in by high ground.
- `look()` in `src/dev/look.ts` also takes `{ x, y, z, turn, tilt }`.

## Training: ring courses (2026-12-26)
- The player's rule: rings belong in training, never in combat missions. A test enforces it.
- `training` in `src/data/missions.ts`: courses without enemies, ranked by time (`rankByTime`; `missedRing` seconds per ring skipped). A ring has a place, `up` (height above ground), `size` and optionally `below` (counts only under that height).
- Rings are flown in order and one at a time may be skipped. After a crash you restart at the last ring you passed (`flyRings`, `startJet` in `src/sim/world.ts`). Drawn by `src/render/rings.ts`.
- Placing rings: legs over 1 km, no hill in between, 100 m of room each side.

## Cruise missiles and rivals (2026-12-26)
- Kind `dart` (`cruise` in `src/data/tuning.ts`) flies north along the canyon on rails. `Stage.run` says where the first one starts; reaching the station costs it 34 of 100.
- `Mission.rival`: a named ace who joins the last stage if `earned` is true when that stage first begins. Not needed to win; the mission waits up to 45 s for him with the clock stopped. Shooting him down and finishing unlocks his paint (`paints` in `src/data/hangar.ts`, saved as `jet-rivals`).

## Leviathans and the DROVER (2026-12-28)

The first two stages of a bigger game: several colossal warships to hunt, then a war map.

- **Data:** `src/data/leviathans.ts` describes each warship: route, speed, part positions and hull boxes. You fly into the boxes (`src/sim/boss.ts`), and `src/render/boss.ts` draws the model, or the boxes themselves while the model isn't loaded. Keep the two in step.
- **Solid hulls** (`solid`): missiles, bullets and locks stop at the DROVER's hull (`Boss.blocks`, `Combat.hull`). The flagship still lets shots through, as before. Other pilots steer round the boxes in `keepOut` (`Boss.wayRound`).
- **Tunnel:** 160 x 90 m and 700 m long. Its doors open only on the straight legs of its route, because a simulated pilot mostly hit the walls when the hull was turning.
- **Two ways to win a stage:** `either` in a stage. The two reactors inside pay 2,000 points more than the six vents on the back.
- **Launch bays:** `launches` in a stage. Only the first four fighters are worth points.
- **Last stage:** `seconds` ends it after a minute; the officer's jet is a bonus.
- `tests/drover.test.ts` checks the tunnel, walls, route, both ways to win and that other jets stay out of the hull.
- **The fire:** once it is beaten, `Boss.ignite` sends a fire from the stern to the bow. Full power outruns it from most of the tunnel. It costs 90 health a second. It is drawn with few, large puffs, because many layers over the whole screen are slow.
- **The fall:** `breakAt` splits the hull in two. `Boss.half` says how far each half has tipped and drifted, for drawing and for hits alike. The wreck stays on the land until the next flight.
- **Model:** `art/drover.py` (Blender, as above). One tiling picture of plates, laid on by the metre, so walls stay sharp up close. Colour, grime and the tunnel's lamplight are stored in the corners of the shapes. Materials called `lamp` or `inner` carry their own light, because the sun has no shadows in there. 3.6 MB, loaded when you pick the mission.
- **Shadow on the land:** worked out in the ground shader (`hullShadow` in `src/render/atmosphere.ts`), not with a shadow map. It falls more steeply than the light, or a low sun would throw it out of sight.
- **Sound:** `Sound.setHull` (engines by distance, wind in the tunnel), `horn` and `groan`. All made in code.
- **Not there yet:** a check on slower graphics cards, and new players trying it.

## WHITEOUT (2026-12-28)

Mission 7: a manta-shaped hunter, 900 m across, that hides in a storm it makes itself.

- **Storm:** `storm` in its design is four banks of cloud in hull space, one for each `seeder` (storm maker). `Boss.banks` carries them along; a bank whose maker is destroyed is `loose` and hangs where it was. `Boss.fogAt` is to them what `cloudAt` is to other clouds, and `Combat` uses the deeper of the two. The mission is over a part of the White Reach with no clouds of its own.
- **Pulse:** every 15 seconds, with 3 seconds' warning (`stormRules` in `src/data/tuning.ts`). For 5 seconds its parts have no cover and its launchers may fire. Cloud hides you from it as it does from any launcher.
- **Hunting:** the `hunt` route turns slowly towards the player and turns back when it strays from its own ground.
- **Second storm:** made once, when the core is half gone.
- **Drawing:** `CloudView` draws the storm as one cloud and each loose bank as another. The pulse tints and thins it, more softly close up, and less with reduced flashes. Inside the storm the haze is thin (`haze`), so the hull can be seen in time; `HULL AHEAD` warns of any solid hull.
- **Storm sight:** the prize for winning, read from the saved best. Cloud slows your locks less than half as much in every mission.
- **LANCERs** now pull out of long dives, like BOLTs; before, they often flew into the ground when the player was far below them.
- **Model:** `art/whiteout.py`, 2.7 MB, using the tools in `art/drover.py`. Lines called `lamp-pulse` brighten with the pulse.
- `tests/whiteout.test.ts` checks cover, the pulse, the banks, the second storm, its route and storm sight.

## PLOUGH (2026-12-28)

Mission 8: a fortress 860 m long that crawls over the Red Waste on three ploughshares. The fight happens in the gap between its belly and the sand.

- **Crawling:** the `crawl` route is a circle. `Boss.survey` measures the highest ground under the hull for each step round it when the mission begins, so the belly rises and sinks slowly and the gap is never much under 125 m.
- **Lifters:** six hang under its belly, behind the skirts. Each one lost lowers it 12 m (`crawlRules` in `src/data/tuning.ts`). After that, either the core under its belly or the four vents on its deck finish it.
- **Staying low:** its launchers obey the same radar floor as missile sites (130 m), and missiles already in the air lose you below it. The line under the goal says how high you are, and how high the roof is when you're underneath.
- **LOW PROFILE:** the prize for winning, read from the saved best. Ground radar loses you below 195 m in every mission.
- **The end:** it settles on the sand and stays there until the next flight.
- **Model:** `art/plough.py`, 3.5 MB, using the tools in `art/drover.py`.
- `tests/plough.test.ts` checks the gap, the sinking, what hides the lifters, the radar floor, both ways to win and the prize.
