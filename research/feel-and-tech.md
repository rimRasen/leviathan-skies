# Research: feel and technology (2026-12-26)

> Written for the browser version, which has been removed. Paths starting with `src/`, `tests/` or `public/` are in the [last commit with the browser version](https://github.com/rimRasen/leviathan-skies/tree/0352048).

Marks: **[READ]** page opened and read (through a summarising fetch tool, so not necessarily word for word). **[SEARCH]** search summary only. **[CODE]** seen in our files. **[J]** my judgement. Sizes: S = hours, M = a day or two, L = several days. Frame-time figures are estimates unless a source is given. Nothing was installed, built or measured.

## 1. Sense of speed and impact

### Already in the game [CODE]
Chase camera falls back when accelerating, FOV (field of view: how wide the lens is) 58 to 86 degrees with speed, shake for speed / low height / high-G / stall / hits, hit stop (brief near-freeze), wingtip vapour lines, target and look camera, panned fly-by whoosh.

### Findings
- Close things passing fast do the most. Put clutter near the path, mix near and far (parallax), use coarse varied ground detail rather than a fine repeating pattern, and add things overhead to fly under. [READ] [Shawn Hargreaves, "vrrroom whoosh"](https://www.shawnhargreaves.com/blog/vrrroom-whoosh.html) (racing games, XNA developer)
- Ace Combat 8's producer ties speed to clouds: piercing them gives feedback that lets you feel velocity. [SEARCH] [Automaton](https://automaton-media.com/en/news/going-fast-will-feel-realer-than-ever-in-ace-combat-8-thanks-to-new-proprietary-cloud-engine-devs-detail-new-features-and-technology/) (page fetched, article body not returned). A preview notes water building up on the view after clouds. [SEARCH] [TheSixthAxis](https://www.thesixthaxis.com/?p=472087)
- Camera shake, FOV change, motion blur and sound are the usual list. [SEARCH] [80.lv](https://80.lv/articles/see-how-you-can-fake-extreme-speeds-in-unreal-engine-5)
- Project Wingman: reviewers say speed is felt when flying low. [SEARCH] [Tech-Gaming](https://tech-gaming.com/project-wingman)
- Hits: hit stop, matching sound and camera control strongly affect how hits feel. Already in RESEARCH.md section 12. [SEARCH, earlier] [arXiv 2208.06155](https://arxiv.org/abs/2208.06155)

### Motion sickness and accessibility
- Xbox Accessibility Guideline 117: avoid camera shake and motion blur or let players turn them off; offer an adjustable FOV; offer first or third person. Halo Infinite gives 0-100% sliders for shake, radial blur, full-screen effects and speed lines. [READ] [XAG 117](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/117) (archived copy; newer docs at docs.xbox.com)
- Research on reducing sickness (narrowed view, fixed reference frames) is nearly all virtual reality; I found nothing solid for flat monitors. [SEARCH] [VRCockpit](https://ar5iv.arxiv.org/html/2205.07041)

### Disagreements
- Motion blur: developers list it as a speed cue, accessibility guidance says make it optional, and one racing study reportedly found no gain in felt speed (or a loss). [SEARCH, study not identified precisely] Not worth building.
- Wide FOV is the best-known speed cue but is also what Halo warns can cause sickness at high values.

### Not found
How Ace Combat or Project Wingman tune shake and FOV; any Yu Suzuki account of After Burner's speed tricks; any developer or player-study account of kill cameras. One forum post complains a missile camera followed the missiles that missed. [SEARCH]

### For our game
1. **Comfort options on the start screen: camera shake 0-100%, speed FOV on/off or max FOV, flashes reduced.** Why: XAG 117; `feel.shake`, `fovSlow`, `fovFast` already exist but only in the `O` tuning panel. Default shake to low if the system asks for reduced motion. S. No frame cost. `index.html`, `src/main.ts`, `src/render/camera.ts`.
2. **Near-field air streaks and cloud-entry burst**: a few hundred short lines or motes in a box around the camera, wrapped as you move, visible mainly in cloud, rain, low flight and at high speed; a whoosh and brief jolt on entering a cloud. Why: high up there is nothing close to compare against [J, from the parallax finding]. S-M. One draw call, about 0.1-0.3 ms. `src/render/effects.ts` or `sprites.ts`, `camera.ts`, `sound.ts`. Keep them faint, with a slider.
3. **Wind noise rising with speed and G**, separate from the engine (filtered noise whose volume grows roughly with speed squared). S. No cost. `src/audio/sound.ts`.
4. **Vapour you can see**: soft cone or wing-root puffs at high G and near the speed of sound, reusing `Sprites`; current wingtip lines are one pixel wide `THREE.Line`. S. `src/render/jet.ts`.
5. **Things to skim past**: we have trees, towns, bridges; add a few tall thin objects along valleys (pylons with cables, masts) and water spray or dust when very low. S-M. `src/render/towns.ts`, `effects.ts`.
6. **Kill camera: do not take control away.** Offer "hold target button to watch your missile", or a small inset. Why: no good evidence either way, and in a browser game with several enemies a forced cut is risky [J]. M if an inset (second scene render, could cost as much as a full frame; the hold-to-watch version is S and free). `camera.ts`.
7. Water droplets on the view after cloud: cockpit view only, S-M, low priority. `cockpit.ts`.

## 2. Clouds, sky and WebGPU

### takram three-clouds / three-atmosphere
- MIT licence. Needs `three` and the `postprocessing` package's `EffectComposer` (not the one in Three.js examples). Plain Three.js is possible but no example is given. Clouds are a post effect composited by the atmosphere package. GLSL only; no WebGPU yet. Default noise/weather textures load from GitHub unless self-hosted. At most 4 layers. Its own warning: basic temporal upscaling (reusing earlier frames to fill in pixels) can ghost and smear. Cloud heights are measured from a globe (ellipsoid), with weather mapped on a globe. [READ] [clouds README](https://github.com/takram-design-engineering/three-geospatial/blob/main/packages/clouds/README.md)
- Measured by the author, old version 0.0.1, with upscaling: iPhone 13 Low 36-53 fps; M3 Max High 92-95 fps (31 without upscaling); RTX 4090 Ultra 60 fps. [READ, same page] No integrated-graphics figure and no millisecond figures. Custom terrain and flying through clouds are not covered there.
- **Fit with our game [J, from the above and CODE]: poor.** (a) Our haze writes final screen colours and glow works on the finished picture, so we would have to rebuild the colour pipeline and sky around their composer. (b) Its clouds come from its own weather textures, so what hides you would no longer match `src/sim/clouds.ts`. (c) Globe coordinates in a flat world.

### Other open implementations
- [leoawen/volumetric-clouds](https://discourse.threejs.org/t/volumetric-clouds-game-ready/86598): ray marching (stepping along each view ray through 3D noise) with a depth pre-pass so you can fly through. Author reports 60 fps on a GTX 1060; another user got 11 fps on an RTX 2080 under Linux. No licence stated in the post; author says it was AI-assisted and unreviewed. [READ] Ideas only until the repo licence is checked.
- [enuzzo/cloudia](https://github.com/enuzzo/cloudia) (MIT per search, fly-forward mode), [Token-Gremlin/natural-disasters](https://github.com/Token-Gremlin/natural-disasters) (MIT per search). [SEARCH] No timings.
- Cost tricks: blue-noise offset of each ray to hide banding with few steps; render at half resolution and upscale (author saw little difference). [READ] [Maxime Heckel](https://blog.maximeheckel.com/posts/real-time-cloudscapes-with-volumetric-raymarching/)
- Guerrilla's Nubis clouds (Horizon) ran in about 2 ms on a PS4 with quarter resolution and reuse of earlier frames. [SEARCH] [Guerrilla](https://www.guerrilla-games.com/read/nubis-authoring-real-time-volumetric-cloudscapes-with-the-decima-engine). That is a hand-tuned console engine, not a browser target.

### WebGPU
- Three.js manual: `WebGPURenderer` is still experimental; it may be slower or miss features. It falls back to WebGL 2. It does **not** support `ShaderMaterial`, `onBeforeCompile` or `EffectComposer`. `WebGLRenderer` is still maintained and recommended for pure WebGL 2 apps. [READ] [manual](https://threejs.org/manual/pages/webgpurenderer.html)
- Browsers: Chromium on Windows since version 113; Firefox on Windows since 141; Safari 26; Linux and Android partial. [READ] [gpuweb status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Brave: built on Chromium, so WebGPU should work on Windows [J]. Brave 1.93 (August 2026) hides graphics card names in WebGL and WebGPU by default. [SEARCH] [Thurrott](https://www.thurrott.com/cloud/web-browsers/340394/brave-adds-protections-against-gpu-fingerprinting). So **never pick quality settings from the card's name**; measure frame time. I did not test Brave or find Brave's own page.

### Disagreements
One ecosystem report says WebGPURenderer is safe to adopt because of the fallback, but warns of breaking changes nearly every release; others say production use is thin; the official manual says experimental. [SEARCH for the first two]

### Not found
Takram on flat custom terrain or weak cards; any measured cost of flying through clouds in a browser game.

### For our game
1. **Do not move to WebGPU now.** Why: experimental, and our look lives in hand-written GLSL (atmosphere, terrain, sprites, post, landmap) that would all need rewriting, for no visible gain at 5-13 ms a frame. Revisit if we need compute shaders.
2. **Do not adopt takram.** Reasons above. This confirms the earlier choice.
3. **Cheap upgrades to the puffs first** (S each, under 0.3 ms): fade a puff softly where it meets terrain (needs a depth texture; check it works with our reversed depth buffer) and as it nears the camera, so no flat card pops through your face; streaming wisps and a light jolt inside cloud (Q1); more small puffs at cloud edges near the camera. `src/render/sprites.ts`, `effects.ts`.
4. **Trial: ray-march our own ball clusters** for clouds within about 2-3 km, puffs beyond. The lobes in `src/sim/clouds.ts` become the shape, 3D noise erodes the edges, rendered at half resolution with blue-noise offset. Why: true volumes while cover stays truthful. L (several days, real risk of a visible seam at the switch). Cost unknown: my guess 1-4 ms on the 4050, far too much for integrated graphics, so High only. New `src/render/volclouds.ts`, plus `sprites.ts`, `main.ts`; download about 0.1-2 MB of noise, or generate at start.
5. Sky: no change of library. A thin scrolling high-cirrus layer in the sky shader is S and nearly free. `src/render/atmosphere.ts`, `mood.ts`.

## 3. Water, explosions, smoke trails, damage, terrain detail

### What we have [CODE]
Sea shader already has four wave sizes, fresnel (more reflective at low angles), sun glint, shore colour by depth, surf and whitecaps, ice. Explosions: flash, sparks, hanging smoke, fireball and debris for ground targets; falling wrecks. All particles are one `Sprites` pool of 3000 soft blobs. Missile smoke is two blobs roughly every 16 ms or more.

**Likely weak spot [J from CODE, not checked by eye]:** missiles fly 650-950 m/s, so blobs land about 10-20 m apart while each is about 1-4 m across. Trails are probably dotted. They last only 1.9 s, and many missiles at once (24 x 2 blobs x 60 per second x 1.9 s, about 5,500) would exceed the 3000 pool.

### Findings
- A good explosion is layered: smoke and fire as separate, aligned animated sheets ("flipbooks": frames packed in one picture), with light maps so smoke is lit by the sun. [READ] [Simon Schreibt on Battlefront II](https://simonschreibt.de/gat/battlefront-ii-layered-explosion/) (no timings given)
- Unity publishes 32 flipbooks (explosions, fireballs, smoke, clouds) as **CC0** (public domain dedication, no credit required). [READ] [Unity blog](https://unity.com/en/blog/engine-platform/free-vfx-image-sequences-flipbooks)
- Trails: ribbons (a strip that turns to face the camera) stay continuous at speed; they can vanish seen end-on and crinkle in tight turns, so people mix them with a few blobs. [SEARCH] [Babylon.js article](https://babylonjs.medium.com/trail-effect-with-babylon-js-786053389fdc), forum threads. No authoritative comparison found.
- Water: depth-driven colour and foam is the standard cheap method; we already do it. [SEARCH] [Ameye notes](https://alexanderameye.github.io/notes/stylized-water-shader)

### Disagreements
None of substance; sources are mostly forum-level.

### Not found
Frame costs for any of this in Three.js; published explosion timings.

### For our game (ranked by visible gain per work)
1. **Ribbon smoke trails** for missiles and falling wrecks, 6-10 s long, noisy edges, widening and fading; keep a small glow at the head. Why: trails are how Ace Combat-style fights read in the sky [J], and ours are likely dotted and short. M. One draw per trail or one shared buffer, about 0.2-0.5 ms (guess). New `src/render/trails.ts`, `effects.ts`. First look at a screenshot to confirm the problem.
2. **Explosion flipbooks** (2-3 sheets from the Unity CC0 set, shrunk to 1024-2048 px WebP) as a second sprite kind. M. About 0.3-1 MB download; fill-rate cost like today's puffs. `sprites.ts`, `effects.ts`, `public/textures/`.
3. **Light and shock on big kills**: briefly light nearby ground and smoke (one shared "flash position and strength" in the `air` array, no new Three.js light so shaders are not rebuilt), a fast expanding ring for depots and the flagship, debris with their own smoke strings. S. Negligible. `atmosphere.ts`, `effects.ts`, `terrain.ts`. Respect the reduced-flash setting.
4. **Damage you can see**: burn marks fading in on hurt jets, fire at low health, bits falling off on a missile hit; on your jet, cockpit cracks or smoke. S-M. `jet.ts`, `effects.ts`, `cockpit.ts`.
5. **Scorch marks** where ground targets die (a handful of dark circles read by the terrain shader). S. `terrain.ts`.
6. **Water interaction**: spray and a wake when the jet skims under about 30 m, splashes for wrecks and gun rounds. S. Cheap, and a strong speed cue. `effects.ts`.
7. Terrain: no change until someone names a spot that looks bad; it was just rebuilt.

## 4. Sound and music

### What we have [CODE]
All made in code. Engine = looped noise through a low-pass plus one whine oscillator; explosions, launch, gun and fly-by are filtered noise bursts; warnings are square-wave beeps; music is drums, bass, chords and a lead at 138 BPM that thickens with "heat". Radio is text only, with a noise click. No 3D positioning (left/right pan only), no music change in cloud.

### Findings
- Ace Combat 7: squad chatter and missile warnings carry the information; **music goes muffled inside cloud** ("like you're underwater") and swells back when you break out. [READ] [Kotaku](https://kotaku.com/ace-combat-7s-sound-design-is-amazing-1831879843)
- Adaptive music in the browser: split into synchronised loops ("stems": separate drum, bass, strings tracks), each with its own volume, all started at the same audio-clock time; schedule fades ahead instead of using timers; hold a layer a minimum time so it doesn't flap. Decoded stems are large in memory (about 40 MB for four 1-minute stereo loops). [SEARCH] [MDN](https://developer.mozilla.org/en-US/docs/Games/Techniques/Audio_for_Web_Games), [web.dev](https://web.dev/articles/webaudio-games), [Abratabia](https://www.abratabia.com/web-game-audio/dynamic-game-music.php)

### Free sources and their licences
| Source | Licence | Catches |
|---|---|---|
| [Freesound](https://freesound.org/help/faq/) [READ] | Per clip: **CC0** (no credit); **CC BY 4.0** or 3.0 (credit required, commercial fine); **CC BY-NC** (no earning money, avoid); old **Sampling+** (avoid) | Check each clip; uploader may not own it |
| [Sonniss GDC bundles](https://sonniss.com/gdc-bundle-license/) [READ] | Own licence v2.0 (27 Aug 2026): royalty-free, commercial, no credit, use in finished games | Must not distribute the sounds as sound files; no AI training. A web game serves raw files to anyone, and our repo may be public. Ask before relying on it, or mix and trim into game-specific files and keep originals out of the repo. Not legal advice |
| [Pixabay](https://pixabay.com/service/license-summary/) [READ] | Pixabay Content License: free, no credit, modify allowed | No redistribution "standalone"; summary page has no audio-specific terms |
| [Incompetech, Kevin MacLeod](https://incompetech.com/music/royalty-free/faq.html) [SEARCH] | **CC BY 4.0** (older tracks may say 3.0); paid licence if you cannot credit | Full tracks, not stems |
| Unity flipbooks (Q3) | CC0 | visuals only |

Not checked: OpenGameArt and Kenney (Kenney's page refused access). I found **no free orchestral stem set** with a clear licence.

### Radio voices
- Browser speech (`speechSynthesis`): free and no download, but its output **cannot be routed into Web Audio**, so no radio filter; Chrome's online voices stop after about 15 s and need a network; Brave gets only the voices installed in Windows. [SEARCH, informal developer pages] [summary of voices per platform](https://readium.org/speech/docs/WebSpeech.html)
- Alternative: generate the lines **ahead of time** and ship them as files. [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) weights are **Apache-2.0**; some training data is CC BY, and its text tool uses espeak-ng (GPL-3.0, so do not ship the tool). [SEARCH] Whether generated audio carries duties: not stated; check the model card before shipping. Recording a human friend is the other clean option.

### Disagreements
None found on facts. Sources on speech limits are informal.

### Not found
Any interview with an Ace Combat or Project Wingman audio designer; how they build engine or lock sounds.

### For our game
1. **Radio voices for ROOK and command, pre-generated**, played through band-pass, light distortion and a static bed; music ducks while someone talks. Why: biggest missing piece of the Ace Combat feel [J]; text is easy to miss in a fight (the player said the wingman went unnoticed). M. About 0.5-1.5 MB for 100-150 short lines at low bitrate mono. New `src/audio/radio.ts`, `hud.ts`, `public/audio/`.
2. **Cloud muffle**: one low-pass on music and engine driven by cloud depth. S, free. `sound.ts`, `main.ts`.
3. **Layered engine and missiles**: two or three CC0 recorded loops (rumble, roar, afterburner crackle) crossfaded by throttle, pitch from speed, plus the synth whine; recorded or layered explosion bodies with a low thump. M. 0.3-1 MB. `sound.ts`.
4. **Clearer warnings** in three stages: searching tone, solid lock tone, launch alarm plus a voice "Missile!". S. `sound.ts`.
5. **Spatial sound**: compute Doppler by hand for fly-bys (pitch falls as they pass) and duller sound behind you. S. `sound.ts`.
6. **Music**: keep the synth system for now; improve by adding a boss theme and a victory or failure sting (S). Replace with real stems only if you find or commission a set with clear rights (L).

## 5. Controls and display

### What we have [CODE]
Mouse: spring-back virtual stick; up/down pitches with a curve, sideways only points the nose; A/D banks. Gamepad: **axial** dead zone 0.12 (each axis cut separately, `deadzone()` in `src/input/input.ts`), no response curve on the stick, no vibration, no remapping. Flight display: canvas, green with dark outlines; red means "locked", "can shoot you" and "missile"; friend is blue; ROOK's words are one text line.

### Findings
- War Thunder style: mouse movement means a **desired direction**, and an "Instructor" (autopilot) flies the plane there; keys move control surfaces directly. [SEARCH] [War Thunder wiki](https://wiki.warthunder.com/Instructor/How_the_instructor_works) (fetch returned not found)
- Open Unity version: the mouse rotates an aim point relative to the camera, the camera follows the aim, the plane steers itself to it, W/S and A/D override, hold C to look. [READ] [MouseFlight README](https://raw.githubusercontent.com/brihernandez/MouseFlight/master/README.md) (no licence in the README; ideas only)
- We already own the needed autopilot: `steer` in `src/sim/pilot.ts`.
- Dead zones: use **scaled radial** (measure the stick's distance from centre, then rescale so output starts at 0) for precise aiming; typical threshold 0.1-0.2, controllers differ (one needed 0.25). [READ] [Sutphin](https://www.gamedeveloper.com/disciplines/doing-thumbstick-dead-zones-right)
- Vibration: `gamepad.vibrationActuator.playEffect('dual-rumble', ...)`; "limited availability" across browsers; returns null without hardware. [READ] [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad/vibrationActuator)
- Never carry meaning by colour alone: use shape, symbol or animation, and let players change key colours; a whole-screen colour-blind filter is not enough. [SEARCH] [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/ensure-no-essential-information-is-conveyed-by-a-fixed-colour-alone/), [XAG 103](https://devdocs.xbox.com/gaming/accessibility/xbox-accessibility-guidelines/103)

### Disagreements
Ace Combat puts roll on the main stick; War Thunder style lets the computer roll. Players of other jet games complain that mouse roll causes accidents (RESEARCH.md section 10). Our nose-only sideways mouse was chosen from playtest feedback, so it should stay the default.

### Not found
Any measured comparison of mouse schemes; gamepad curve values for jet games; contrast or text size numbers for this kind of display.

### For our game
1. **Scaled radial dead zone, gentle curve (power about 1.4) on the stick, sliders for both.** Why: current axial cut snaps diagonals. S. `src/input/input.ts`, `tuning.ts`.
2. **Gamepad rumble** on gun, launch, hit, stall, near-ground, missile warning, with off switch; no-op if unsupported. S. `input.ts`, `main.ts` (next to `impact()`).
3. **Optional "aim" mouse mode** (point where you want to go; the jet rolls and pulls there), off by default. Why: the best-known alternative for mouse players, and the autopilot exists. M. `input.ts`, `sim/pilot.ts`, `camera.ts`, `hud.ts`. Offer only as an experiment; the user already tuned the current scheme.
4. **Shape plus colour in the display**: locked target gets a different shape and the word SHOOT, not only red; radar missiles blink, enemies triangles, friends circles; a colour choice (green, amber, white, cyan) and a size slider. S. `src/hud/hud.ts`.
5. **Missile direction cue**: a large arrow around the centre pointing to each incoming missile with distance, pulsing faster as it closes (check what already exists first). S. `hud.ts`.
6. Gamepad test by a person before claiming support; the player has mouse and keyboard only.

## 6. Going online

### What we have [CODE]
`dist/` is 20 MB in 26 files. Models 16.7 MB, of which **8.5 MB is WebP pictures inside the models and about 8 MB is uncompressed shape data**; textures 2.5 MB; code 0.9 MB. gzip on the models alone gives about 12.5 MB (measured with a throwaway pipe, nothing written). `dist/index.html` loads `/assets/...` with a leading slash, and there is no `vite.config`, so models and textures also resolve from the site root.

### Findings
- **itch.io:** ZIP with `index.html`; 500 MB unpacked, 200 MB per file, 1,000 files, 240-character paths, case-sensitive names; **absolute paths break**; fullscreen button or click-to-launch. [READ] [itch HTML5 docs](https://itch.io/docs/creators/html5)
- **CrazyGames:** first download 50 MB at most (20 MB for the mobile home page), 250 MB total, 1,500 files, relative paths, playable within 20 s, Chrome and Edge expected. [READ] [technical](https://docs.crazygames.com/requirements/technical/). PEGI 12, original names and assets, no own fullscreen button [READ] [gameplay](https://docs.crazygames.com/requirements/gameplay/). Avoid keys browsers use: Escape, Ctrl/Cmd+W. [READ] [quality](https://docs.crazygames.com/requirements/quality/)
- **Poki:** SDK required, **blocks all outside requests**, desktop **and mobile and tablet** support, 16:9 scaling, Esc or space pauses, "keep initial download small". [READ] [Poki requirements](https://developers.poki.com/guide/requirements-quality). Size figure: sources disagree (under 8 MB, or 5 MB initial / 8 MB total). [SEARCH] We do not qualify without touch controls.
- **Steam:** 100 USD per game, recoverable after 1,000 USD revenue [READ] [app fee](https://partner.steamgames.com/doc/gettingstarted/appfee). **AI-generated content that players see must be declared and described** in the content survey; AI used only as a work tool need not. [READ] [content survey](https://partner.steamgames.com/doc/gettingstarted/contentsurvey). That likely applies to our generated code-made art, sound and writing [J]; ask Valve if unsure.
- **Wrappers:** Tauri is far smaller than Electron; several developer reports say Steam's overlay fails or needs workarounds, more so with Tauri/WebView2. [SEARCH] [overlay plugin note](https://crates.io/crates/tauri-plugin-steam-overlay-surface), [one project's test](https://github.com/mdrewt/monster-realm/pull/1064)
- **Compression:** Meshopt (shape-data compression) decodes faster with a small decoder; Draco is a bit smaller. Meshopt benefits further from gzip. [SEARCH] [glTF-Transform](https://gltf-transform.dev/modules/extensions/classes/EXTMeshoptCompression). KTX2/Basis textures stay compressed on the graphics card (less video memory), need a WebAssembly transcoder shipped with the game. [READ] [KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html). It will not necessarily shrink downloads compared with WebP [J].
- **Weak cards:** GPU timers are mostly unavailable in browsers, so adjust resolution from frame times, with a delay before changing back (hysteresis); this helps only if pixels are the limit, not vertices. [SEARCH] [MDN](https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query), [forum thread](https://discourse.threejs.org/t/adaptive-pixel-ratio-on-phones-step-up-only-what-the-device-sustains/96534)

### Legal care (not legal advice)
General rules and mechanics are not protected; art, names, music, and a game's distinctive overall look ("trade dress") can be. Writing it yourself does not by itself make a copy safe; being free does not either. [SEARCH] [Game Developer](https://www.gamedeveloper.com/game-platforms/analysis-clone-games-fan-games----legal-issues), [IPWatchdog](https://ipwatchdog.com/2016/08/07/trade-dress-game-developers/). CrazyGames: must not be easily confused with another game. [READ] For us: keep "Ace Combat" out of title, tags and store text ("arcade jet combat" instead); keep our own jets, map, HUD styling, names and sounds; review the HUD and radio phrasing side by side once; the code comments and docs saying "Ace Combat 8 defaults" are fine internally, but not in the shipped menu.

### Not found
Load-time abandonment numbers beyond Poki's 10 s remark; frame rates for our game on integrated graphics or phones; current fee terms for Electron-on-Steam from Valve.

### For our game
1. **Make the build portable: `base: './'` in a new `vite.config.ts`**, then test from a sub-folder. Why: it would show a blank or model-less game on itch.io today (inferred from the paths, not tried). S. Also check model and texture paths, which already use `BASE_URL`.
2. **First publish on itch.io**, unlisted or draft, fullscreen-on-launch. Why: fewest rules, and it gives real tests on other machines. S. No SDK.
3. **Meshopt the models** (with quantisation: storing numbers with fewer bits) in the Blender export step or with glTF-Transform. Estimated 20 MB to about 11-12 MB, about 9 with server gzip (estimate, not tried). S-M. `art/`, `src/render/models.ts`. Check solid shapes and panel textures still match.
4. **Staged loading with a progress bar**: player jet and first-mission scenery first, the rest behind the menu. S-M. `models.ts`, `main.ts`.
5. **Automatic quality**: watch frame time over a few seconds, step pixel ratio 1.5 to 1.0 to 0.75, then drop glow, shadow, tree and cloud counts. Never by GPU name (Brave hides it). S-M. `main.ts`. Test with an integrated laptop before claiming support.
6. **Before portals:** `C` as the advertised brake, Ctrl optional (Ctrl+W closes the tab); self-host everything (already the case as far as I saw); a pause on Esc and on losing focus. S.
7. Phones and Poki: only if wanted; needs touch controls and a much lighter scene (L). Steam: later, with Electron, an overlay test, and the AI disclosure (L).

## Ranked shortlist (all six questions are complete)

1. Pre-generated radio voices with a radio filter, plus music and engine muffle in cloud (Q4).
2. Ribbon smoke trails; look at a screenshot first to confirm today's are dotted (Q3).
3. Speed cues close to the camera: air streaks, cloud-entry burst, wind noise, low-level spray (Q1, Q3).
4. Comfort options on the start screen: shake, speed FOV, flashes; colour plus shape in the display (Q1, Q5).
5. Explosion flipbooks (CC0) and a light flash on terrain and smoke for big kills (Q3).
6. Publish on itch.io: relative paths first, then Meshopt and automatic quality (Q6).

Weakest evidence: how Ace Combat or Project Wingman tune camera and sound; kill cameras; measured browser cloud costs; performance on weak hardware; anything on the gamepad with a real controller.

## Correction (added with design-feel.md)
Air streaks (`Streaks` in `src/render/jet.ts`) and a ground shadow under jets already exist; Q1 item 2 is tuning, not new work.
