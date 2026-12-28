# Designs: feel, graphics, sound, controls (2026-12-26, research only)

> Written for the browser version, which has been removed. Paths starting with `src/`, `tests/` or `public/` are in the [last commit with the browser version](https://github.com/rimRasen/leviathan-skies/tree/0352048).

Line numbers are from the files as read on 2026-12-26. Numbers marked (guess) are starting points to tune by eye or ear. Nothing was built or run.

**Already exists (correction to NEXT.md and to feel-and-tech.md):** air streaks (`Streaks`, `src/render/jet.ts` 196-224, setting `feel.streaks`), a ground shadow under every jet (`drawShadow`, `jet.ts` 162-177), wingtip vapour, a low-flight camera shake, a fly-by whoosh. Missing: cloud-entry burst, wind noise, water spray.

## 1. Ribbon trails (missiles, wingtips)

**Today.** Missile smoke is two puffs per 16 ms tick (`effects.ts` 247, life 1.9 s). Wingtips are 1-pixel `THREE.Line`s of 90 points (`jet.ts` 113-122, 179-193), fading per frame, so their length in seconds changes with frame rate.

**Existing code.** [THREE.MeshLine](https://github.com/spite/THREE.MeshLine): MIT, camera-facing strips, width along the line, updated to r186 [READ]. [TrailRendererJS](https://github.com/mkkellogg/TrailRendererJS): page states no licence [READ], do not copy. Three.js `Line2` (MIT) has wide lines but I see no use for it here [J]: we need per-point age, haze and soft edges. **Write our own (about 100 lines), no dependency.**

**Design.** New `src/render/trails.ts`:
- One mesh, one draw. 64 slots x 128 points x 2 vertices (about 16k vertices), fixed index buffer. Attributes: point position, tangent, side (-1/+1), birth time, kind.
- CPU only adds a point every 1/16 s (128 points = 8 s; at 950 m/s about 60 m apart, turns of 15-27 deg/s stay smooth). The newest point follows the object every frame. Upload only changed slots (`addUpdateRange`).
- `WeakMap<Missile, slot>`; when a missile disappears its slot keeps fading. Reuse the oldest slot when full. Clear all if `world.time` goes backwards (new mission).
- Vertex shader: offset each side along `normalize(cross(viewTangent, viewPosition))`. Age = `uTime - birth` (`shared.uTime`, frozen on pause).
- Fragment: same haze lines and premultiplied blending as `sprites.ts` 25-52 (`HAZE`, `hazeAmount`, `inCloud`, `SMOKE` tint). Soft edge `1 - smoothstep(0.35, 1.0, abs(side))`; noise from `uNoise` varies width and opacity +-25%.
- End-on: fade where the cross product is small (0.05-0.3); keep the FIRE puff at the head.
- Far: width at least distance x 0.0012 (as sprites do), lowering opacity in proportion. Near: fade inside 15-60 m so it never blinds.

| Trail | Width start to end | Life | Peak opacity |
|---|---|---|---|
| Missile | 1.2 to 9 m | 7 s | 0.75 (guess) |
| Falling wreck (dark) | 3 to 20 m | 6 s | 0.6 (guess) |
| Wingtip | 0.25 to 1.2 m | 1.2 s | `smoothstep(5,11,g)*0.6` |

**Glow.** `post.ts` `pick` takes pixels brighter than 0.80; neutral white gets 25% weight. Keep trail colour at or below 0.78 so long trails do not bloom; only the head fire glows.

**Order.** Clouds are `renderOrder 1`, puffs 2 (`main.ts` 62, `effects.ts` 76). Use 1.5. Clouds write no depth, so a trail behind a cloud still shows over it, as puffs do today. Lower opacity by `cloudAt(point)` (`sim/clouds.ts`) for points inside cloud; accept the rest.

**Cost (guess).** Under 0.3 ms graphics, negligible processor time. Frees most of the 3000-puff pool.

**Files.** New `trails.ts`; `effects.ts` (242-250, 168, constructor); `jet.ts` (remove 113-122 and 179-193); `main.ts` 378 feeds the player's wingtips.

**Steps.** (1) Screenshot a missile from behind and the side today; confirm it is dotted. (2) Missiles. (3) Wrecks. (4) Wingtips.

**Check.** Same two screenshots; look straight down a trail; 24 missiles in Survival with the `O` panel open (puff and draw counts, frame time); pause holds trails still; new mission starts clean.

**Size.** Medium (about a day).

**Ask the player.** Should trails linger long enough to read the fight (7 s), or stay short? Enemy missile trails tinted differently from yours?

## 2. Speed cues and cloud entry

| Cue | State today | Work |
|---|---|---|
| Air streaks | Exists: 160 lines in a 160 m box, `smoothstep(180,520,speed)*0.4` opacity (`jet.ts` 197-224, `main.ts` 384). At 250 m/s that is about 0.04 opacity, so nearly invisible at ordinary speed (from the formula, not seen) | Tune |
| Ground shadow | Exists (`jet.ts` 162-177, shown under 500 m) | None |
| Cloud entry | Only the haze turning white over about 0.2 s (`main.ts` 403) | New |
| Wind sound | Only the engine filter rising with speed (`sound.ts` 59) | New |
| Spray over water | None | New |

**Streaks.** Add a `boost` argument to `Streaks.update`: `strength = max(speedTerm, 0.5*lowTerm, 0.8*cloudTerm) * amount`, where `lowTerm = (1 - smoothstep(20,150,height above groundAt)) * smoothstep(120,250,speed)` and `cloudTerm = shared.uWhite` (numbers are guesses). Setting: `feel.streaks` 0-1.

**Cloud entry.** In `main.ts` next to line 403, use `cloudAt(jet.pos)` (the jet, not the camera). Fire when it rises above 0.15 while armed; re-arm after it stays below 0.02 for 1 s. Speed above 100 m/s only.
- Sound: `burst(900, 0.6, 0.45)`, a soft whoosh. Follows volume.
- Camera: `chase.kick(0.25)` (a missile hit is 1.2). Follows `feel.shake`.
- Wisps: for 0.6 s, about 40 faint puffs placed 100-200 m ahead of the jet in a 30 m radius, standing still, life 0.8 s, size 3 to 8 m, `inside` colour from `mood.ts`, opacity 0.25. Catch: the puff code fades anything closer than 6 x size (`effects.ts` 41), which would hide them at the jet. Add a per-puff near-fade number. Skip when reduced motion is on.

**Wind.** In `sound.ts`: the shared noise loop into a band-pass (frequency `500 + 2*speed` Hz, Q 0.6) into a gain `0.20 * clamp((speed-120)/450, 0, 1)^2 * (1 + 0.6*highG)`, smoothed with `setTargetAtTime(…, 0.15)`. Add `speed, highG` to the `setEngine` call (`main.ts` 364). Follows volume only.

**Spray.** When `terrainHeight < SEA_LEVEL` under the jet, the jet is under 30 m and faster than 100 m/s: every 30 ms add 2 white puffs on the water 12 m behind, velocity up 6-14 m/s and sideways +-15, life 1.2 s, size 2 to 9 m, opacity scaled by `1 - height/30`. About 80 live puffs of 3000. Needs a `spray()` method on `CombatView`. In the snow region lakes are ice: same puffs read as snow dust. Over land, nothing at first. A looped hiss (high-pass 2 kHz, gain 0.08 x the same factor) sells it. Follows `feel.streaks`.

**Cost (guess).** Under 0.2 ms; no downloads.

**Files.** `jet.ts`, `main.ts`, `effects.ts`, `sound.ts`.

**Steps.** Wind; streak tuning; spray; cloud entry. Each can ship alone.

**Check.** Fly level at 100, 250, 500 m/s high and low; dive through a cloud twice (second burst only after leaving); skim the coast; set streaks to 0 and confirm no streaks and no spray; reduced motion on, no wisps or kick.

**Size.** Small to medium (about a day).

**Ask the player.** Does it feel faster low down? Are streaks welcome or visual noise?

## 3. Comfort and display settings

**Today.** `shake`, `streaks`, `fovSlow`, `fovFast` are in `defaultFeel` (`tuning.ts` 56-78) and only reachable in the `O` panel. Flashes have no setting at all. Only lightning respects reduced motion (`mood.ts` 71, 118). The Settings block is `index.html` 124-138; `main.ts` 213-240 wires `settings` (on/off selects) and `sliders`. Guidance: [XAG 117](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/117) [READ]: let players turn off shake and set the field of view.

| Control | New field | Default | Reduced motion on | Effect |
|---|---|---|---|---|
| Camera shake, slider 0-100% | `shake` (exists) | 1 | 0 | `camera.ts` 40 and 91; also set cockpit and hit kicks through it (they already are) |
| Speed widens view, slider 0-100% | `speedFov` | 1 | 0.3 | `camera.ts`: `fovSlow + (fovFast - fovSlow) * speedFov * s` (lines 42, 93). Cockpit `66 + 6*speedFov*s` |
| Field of view, slider 50-70 | `fovSlow` (exists) | 58 | 58 | Set `fovFast` as base + (fovFast - fovSlow) default 28 |
| Air streaks and spray, 0-100% | `streaks` | 1 | 0.3 | Part 2 |
| Flashes: Full / Reduced | `flashes: boolean` | true | false | Lightning, explosion flash puffs (opacity x0.35), terrain flash (part 6) |
| Pause on hits (brief freeze) | `hitStop: boolean` | true | true | `main.ts` 299-300 |
| Display colour: green, amber, white, cyan | `hudColour` | green | - | `hud.ts` 11, 95 |
| Display size 80-140% | `hudScale` | 1 | - | `hud.ts` `text()` 441-449 and `resize()` 71 |

**Display colour caveat.** Red means lock, "can shoot you" and missile (`hud.ts` 212-213, 260, 266). Whatever the colour choice, add shape: a locked target gets the word SHOOT and a full diamond.

**Reduced motion.** In `defaultFeel` or `loadTuning` (`panel.ts` 9-21): read `matchMedia('(prefers-reduced-motion: reduce)')` and use the right-hand column as defaults; a saved value always wins (that is how line 15 already merges). Guard for tests, where `matchMedia` does not exist (`typeof matchMedia === 'function'`), since `tuning.ts` is imported by the rules tests.

**Traps.** (1) `main.ts` 225 prints every slider as a percentage; field of view needs degrees. (2) The panel makes a slider from 0.25x to 3x the default (`panel.ts` 34), so a default of 0 gives a broken slider: apply reduced-motion values at load, not in `defaults`. (3) `panel.ts` `reset` restores `defaultFeel`, not the reduced values; acceptable, or reset through the same function. (4) `lightning` calm flag is private in `Storm`; pass `tuning.feel.flashes` into `storm.update` (`main.ts` 400).

**Order.** Fields; HTML rows under a "Comfort" subheading; wiring; `camera.ts`; flashes; display colour and size.

**Check.** Move each slider in flight; reload keeps values; emulate reduced motion and clear `jet-tuning-2` in a test browser (it erases saved tuning, so not the player's); `npm test`.

**Size.** Small (half a day); colour and size add a few hours.

**Ask the player.** Is any of the current shake or widening uncomfortable? Which display colour?

## 4. Sound

**Today (`src/audio/sound.ts`).** One output: `out` -> compressor -> master (lines 24-29); music joins at the compressor (33). Engine: looped noise through a low-pass plus one sine whine (35-40, 54-62). Lock and missile beeps are square tones (103-108). Launch is one noise burst (90). Radio is a click (69).

### Buses (do this first)
`world` (engine, wind, explosions, fly-by) -> low-pass -> compressor; `music` -> its own low-pass -> compressor; `warnings` and `radio` -> compressor directly.

**Cloud muffle.** Both low-passes: `frequency = 20000 * (700/20000)^cloud`, `setTargetAtTime(…, 0.25)`, `cloud = shared.uWhite`; music gain x `(1 - 0.3*cloud)`. Warnings and voices stay clear. [Kotaku on Ace Combat 7](https://kotaku.com/ace-combat-7s-sound-design-is-amazing-1831879843) [READ].

### Layered engine (all synthesised, guesses)
| Layer | Source | Control |
|---|---|---|
| Rumble | noise -> low-pass 120-300 Hz | gain 0.14-0.30 with throttle |
| Roar | noise -> band-pass, 400-1400 Hz, Q 0.5 | gain with throttle and speed |
| Whine | 2 sines at f and 2.01f, f = 700-2600 Hz, rising slowly (time constant 0.8 s: a turbine spools) | 0.008 and 0.004 |
| Afterburner | noise -> low-pass 900 Hz, gain wobbled by a second slow noise; plus random 20 ms clicks, 15-30 a second | only above throttle 0.55 |

Idea of separate turbine and combustion parts follows Andy Farnell's jet patch [SEARCH] ([book material](https://mitp-content-server.mit.edu/books/content/sectbyfn/books_pres_0/8375/designing_sound.zip/practical24.html)). A web.dev racing case study found synth engines unconvincing and used recorded loops [READ] ([Racer](https://web.dev/case-studies/racer-sound)); if synth disappoints, swap rumble and roar for CC0 loops.

### Missile and lock
Launch: thump (sine 90->40 Hz, 0.2 s) + hiss burst 5000->600 Hz, 1.2 s + the existing low burst. Lock: searching 620 Hz every 240 ms (as now); locking pitch rises 620->820 with `lock`; solid lock a continuous two-tone 820+1230 Hz; missile alarm alternates 1150/900 Hz, keeping the distance-based rate.

### Radio chain (concrete values, guesses to tune)
source -> high-pass 350 Hz -> high-pass 350 -> low-pass 3000 -> low-pass 3000 (Q 0.7 each) -> peaking 1800 Hz +5 dB Q 1 -> WaveShaper `tanh(3x)`, oversample 2x -> compressor (threshold -24 dB, ratio 8, attack 3 ms, release 100 ms) -> gain. Under it: band-passed noise 2000 Hz at 0.015 while speaking; the existing click at start and end. Duck music to 50% (0.1 s down, 0.4 s back).

**Queue needed.** `World.radio` (`world.ts` 393-397) lets important lines through at any time, so two voices can overlap. Play one at a time; a warning cuts in; drop chatter older than 3 s.

### Making voice lines in advance
| Tool or voice | Licence, from its own page | Notes |
|---|---|---|
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/README.md) | Model weights **Apache-2.0** [READ]. Page states no terms on generated audio. Lists CC BY training data (Japanese and French sets) | [English voices](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md): self-graded best are female (`af_heart` A, `af_bella` A-, `bf_emma` B-); best male C+ (`am_michael`, `am_fenrir`, `am_puck`) [READ]. Setup uses `espeak-ng` (GPL-3.0, [SEARCH]); run it offline, never ship it |
| [Piper `en_US-ljspeech-medium`](https://huggingface.co/rhasspy/piper-voices/raw/main/en/en_US/ljspeech/medium/MODEL_CARD) | Dataset **public domain**, trained from scratch [READ]; collection labelled MIT [READ header via summary] | One female voice. Current engine [piper1-gpl](https://github.com/OHF-Voice/piper1-gpl) is **GPL-3.0** [READ]; again, do not ship it |
| Other Piper voices | Vary | **Avoid unless checked:** the Lessac data is research-only and many English voices are fine-tuned from it [SEARCH] ([Lessac licence](https://www.cstr.ed.ac.uk/projects/blizzard/2013/lessac_blizzard2013_software/license.html)) |
| A friend with a microphone | Get written permission | No AI declaration |
| Browser speech | nothing to ship | Cannot pass through the radio chain |

Recommendation [J]: Kokoro, three speakers (ROOK, COMMAND, rival), radio filter hides most synthetic quality. Steam requires AI-made content players hear to be declared ([content survey](https://partner.steamgames.com/doc/gettingstarted/contentsurvey)) [READ]. Making lines means installing Python packages and downloading a model: **needs the player's go-ahead**.

**Files and sizes.** `tools/voices.py` (makes audio from a list), `public/audio/radio/<hash of the text>.ogg` so `src/sim` needs no change. Mono Opus at 32 kbit/s is about 4 KB a second: 150 lines of 2.5 s is about **1.5 MB** (arithmetic). Lines with a rival's name are generated once per name. Missing file: show text only. New `src/audio/radio.ts`; `sound.ts`; `main.ts` 331 passes `e.text`; a voice volume slider.

**Order.** Buses and muffle; radio queue with a few test files; voices; engine layers; missile and lock.

**Check.** Fly into cloud with a missile inbound (alarm stays sharp); fire several events at once (no overlap); volume 0 silences all; listen for clipping in a big fight; Brave.

**Size.** Muffle small; radio medium; engine medium.

**Ask the player.** May we download a voice tool? Which voices for ROOK and COMMAND? Is AI speech acceptable to you?

## 5. Gamepad

**Today (`src/input/input.ts`).** `deadzone()` (line 25) cuts each axis separately at 0.12; stick is linear (210-211); triggers are read raw (204, 214-215); no vibration; needs `mapping === 'standard'` (176).

**Stick.** Replace with a scaled radial zone ([Sutphin](https://www.gamedeveloper.com/disciplines/doing-thumbstick-dead-zones-right) [READ]):
`m = hypot(x,y); if (m < inner) 0; else k = min(1,(m-inner)/(outer-inner)) ^ curve; out = (x,y)/m * k`
`inner` 0.12 (slider 0.05-0.30), `outer` 0.95, `curve` 1.4 (slider 1.0-2.2) (curve and outer are guesses). Same for the right (look) stick with curve 1. New `feel` fields `padDeadzone`, `padCurve`; two sliders.

**Triggers.** `t = clamp((value - 0.05)/0.9, 0, 1)`. High-G: enter when both above 0.6, leave when either below 0.4, so it does not flicker (now a single 0.5, line 213).

**Vibration.** `pad.vibrationActuator?.playEffect('dual-rumble', {duration, strongMagnitude, weakMagnitude})` ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/GamepadHapticActuator/playEffect) [READ]): a new call replaces the old one; rejects when the page is hidden (so `.catch(() => {})`); "limited availability". **Brave: I found nothing on whether it changes or blocks gamepads or vibration.** Brave is Chromium, so it should work [J]; only a test will tell.

| Event | strong / weak | ms |
|---|---|---|
| You are hit by a missile | 1.0 / 0.7 | 450 |
| Hit by gun | 0.4 / 0.5 | 120 |
| Your kill | 0.5 / 0.3 | 250 |
| Missile launch | 0.25 / 0.6 | 150 |
| Gun firing | 0 / 0.25 | 80, repeated while firing |
| Missile alarm | 0 / 0.5 | 100, with each beep |
| Stall or ground warning | 0.3 / 0 | 200, repeated |

Because calls replace each other, keep one `rumble(strength, ms)` helper that ignores a weaker effect while a stronger one is running. Setting `feel.rumble` 0-1 (default 1), only used while `input.device === 'gamepad'`.

**Files.** `input.ts`, `tuning.ts`, `index.html`, `main.ts` (`impact` 297-302, launch 337, beeps 416-417).

**Check without hardware.** Unit-test the stick maths; feed a fake pad object.

**Five-minute test for a person.**
1. Open the game, press any pad button: does it respond? Note controller model and browser.
2. Hands off the sticks for 10 s: does the jet hold still?
3. Small stick movements: can you keep the gun on a target? Push diagonally: smooth, or snapping to straight lines?
4. Full stick: full turn rate?
5. Each trigger alone, then both with steering: accelerate, brake, high-G.
6. Fire gun and missile, take a hit: do you feel each?
7. Pause with a rumble running: does it stop? Unplug and replug: does it recover?
8. Change view, target (tap and hold), wingman orders, weapon switch.

**Size.** Small (half a day) plus the person's test.

**Ask the player.** Do you own a controller, and which one? If not, this can wait.

## 6. Explosions

**Today.** Flash, sparks, fireball and smoke are all the same soft blob (`effects.ts` 81-93, ground kills 104-117, jets 123-132); a jet kill is over 60 puffs. No light falls on the ground.

### Sheets: bake our own, or take free ones
| | Bake in Blender (`art/explosion.py`) | [Unity Labs CC0 sheets](https://unity.com/en/blog/engine-platform/free-vfx-image-sequences-flipbooks) |
|---|---|---|
| Licence | ours | **CC0** [READ] |
| Lighting | can match `art/clouds.py`: lit from six sides, mixed by sun direction, so night and storm look right | mostly pre-lit (some have "light" variants); grid and pixel size not confirmed |
| Effort | a new script; `clouds.py` has the camera, lights and packing already | shrink and convert |
| Needs | `bpy` set up again (no environment folder in the project now): **download, needs go-ahead** | download from unity.com: **needs go-ahead** |
| Risk | may look like a puffing cloud, not fire | style may not match |

Recommendation [J]: try one Unity sheet first to prove the player code (an hour of art work), then bake our own only if lighting looks wrong. Kenney's [Smoke Particles](https://kenney.nl/assets/smoke-particles) is listed as CC0 [SEARCH] but is still pictures, not animation.

**Sheets (baked version).** 16 frames, 4 x 4, 256 px each: 1024 x 1024 per sheet. Three sheets: light right/left/top + opacity; bottom/front/back; fire (emission) strength. 7 renders x 16 frames = 112 small renders. Download about **0.4-0.7 MB** WebP (guess, from `puff-a.webp` at 160 KB); video memory about 16 MB with mipmaps (arithmetic).

**Playing them.** A second `Sprites` instance, capacity 128, with its own fragment body. `more` (in `sprites.ts`) grows from 2 to 3 numbers to carry the frame; blend neighbouring frames so 16 frames over 0.9 s do not step. The premultiplied blending already allows glowing fire: `vec4(c*a + fire, a)`.

| Phase | Time | Jet kill | Depot / base |
|---|---|---|---|
| White flash | 0.08 s | 20 m | 70 m |
| Fireball (sheet) | 0.9 s | 3 sprites, 15 to 40 m | 8 sprites, 40 to 110 m |
| Smoke (last frames, then fade) | to 4 s | 45 m | 130 m, rising |
| Sparks and debris | 1-2 s | keep today's sparks; 4 debris pieces with dark ribbon trails (part 1) | 10 pieces |
| Ground ring (depot, flagship only) | 0.6 s | - | 0 to 250 m |

Sizes and times are guesses.

**Light.** One shared `uBlast` (position, strength) in `atmosphere.ts`; terrain and smoke shaders add warm light falling off to zero at 400 m, lasting 0.25 s. Not a Three.js light, so no shaders are rebuilt. With `flashes` reduced: strength x0.25 and no white flash.

**Cost (guess).** Fewer, larger sprites than now; about the same graphics time, under 0.5 ms extra in the worst case when the camera is inside one (the near fade limits this).

**Files.** `effects.ts`, `sprites.ts`, `atmosphere.ts`, `terrain.ts`, `public/textures/`, maybe `art/explosion.py`.

**Order.** Light flash (no art needed); sheet player with one sheet; timing; debris and ring; bake.

**Check.** A screenshot sequence of a jet kill and a depot kill, by day, night and storm; six kills at once with the `O` panel; prepare step (`effects.ts` 141) compiles the new shader so the first blast does not stutter.

**Size.** Medium (1-2 days with baking).

**Ask the player.** May we download sheets or Blender? Realistic or punchy arcade fire?

## Ready to build or still a guess
- **Ready:** comfort settings; wind, spray, streak tuning, cloud entry; sound buses, muffle and radio queue; stick dead zone and rumble; ribbon trails (after one screenshot).
- **Needs a go-ahead first:** voice tool download; explosion sheets or Blender; anything published.
- **Guess:** every look and sound value; all graphics-time figures; Brave vibration; whether synth engine layers sound good.
