# Research: arcade jet combat in the browser

Checked 2026-12-26. Written for the browser version, which has been removed ([last commit with the browser version](https://github.com/rimRasen/leviathan-skies/tree/0352048)); sections 4, 5 and 8 are partly about browsers. What it says about the games still holds.

How far to trust each claim:

- **[V]** verified: read directly in the primary source (package registry, source code, official docs, licence).
- **[S]** sourced: reported by a linked page, read through a summary. Re-check before relying on an exact number.
- **[J]** judgement: engineering or design opinion with no source.

## 1. The main findings

1. **Flight feel and readable combat make or break this kind of game.** Graphics come after. Build an ugly prototype and prove it is fun first. [J]
2. **Small teams succeed by cutting.** Sky Rogue dropped its open-world plan for short island missions. Tiny Combat Arena's developer called an older version deliberately over-scoped. [S]
3. **Clouds are part of the gameplay.** They show speed and altitude, and give cover. An empty sky makes a fast jet feel parked. [S]
4. **Use Three.js's older WebGL renderer for version 1.** The newer WebGPU renderer is still labelled experimental, and the best cloud and post-processing libraries don't run on it. [V]
5. **Nobody has published Ace Combat's exact handling numbers.** I looked and found none. Ace Combat 8 has had a free demo since 18 December 2026, so we can time them ourselves. [V that the demo exists, per Wikipedia]
6. **Ready-made fighter models are the weakest supply line.** No free-licence modern fighter of confirmed quality turned up. [S]

## 2. The games

| Game | What to learn from it | What went wrong |
|---|---|---|
| [Ace Combat 04](https://en.wikipedia.org/wiki/Ace_Combat_04:_Shattered_Skies) | 18 missions, radio chatter, a ranking after each mission. The story used narrated still images because they were cheaper than animation | - |
| [Ace Combat 5](https://en.wikipedia.org/wiki/Ace_Combat_5:_The_Unsung_War) | Superweapon bosses, varied missions, wingmen | Wingman orders felt gimmicky; some chatter was annoying |
| [Ace Combat Zero](https://en.wikipedia.org/wiki/Ace_Combat_Zero:_The_Belkan_War) | Named enemy ace squadrons with their own paint and personality; the game reacts to how you fight | Little innovation |
| [Ace Combat 7](https://en.wikipedia.org/wiki/Ace_Combat_7:_Skies_Unknown) | Clouds hide you, weaken missiles and ice up your jet | Sparse checkpoints, unclear objectives, drone-heavy timed missions |
| [Ace Combat 8](https://en.wikipedia.org/wiki/Ace_Combat_8:_Wings_of_Theve) | Released 2 Oct 2026, Metacritic 86-88, a million sold in about a week. Destroyed targets damage their neighbours | Story and cutscenes split reviewers |
| [Project Wingman](https://en.wikipedia.org/wiki/Project_Wingman) | Proof a tiny team can do this: 21 missions, strong audio-visual feedback | Five years of work; "go here, shoot things" missions |
| [Sky Rogue](https://www.skywardfm.com/post/interview-with-fractal-phase-developer-of-sky-rogue) | Low-poly style; began as one plane, missiles and endless waves | - |
| [Tiny Combat Arena](https://www.skywardfm.com/post/interview-why485-developer-of-tiny-combat-arena-part-1) | Keeps realism only where it makes play interesting | Players complained of slow updates |
| [H.A.W.X.](https://en.wikipedia.org/wiki/Tom_Clancy%27s_H.A.W.X) | Assists the player can switch off | Ground looked pixelated at low level |
| [After Burner](https://en.wikipedia.org/wiki/After_Burner) | Lock on by sweeping a crosshair, then fire | - |
| [VTOL VR](https://bdynamicsstudio.com/2025/08/) | Built by one developer | Its AI fighters don't dogfight well, even years later |

All rows [S].

## 3. How Ace Combat plays

**Controls**
- Standard and Expert differ mainly in the left stick's sideways axis: Standard turns the jet, Expert rolls it. [S] ([guide](https://gamepressure.com/ace-combat-7/standard-and-expert-handling-modes/zabcd1))
- A **high-G turn** (accelerate + brake + pull) turns tighter, burns a lot of speed and can stall you. [S] ([wiki](https://acecombat.wiki.gg/wiki/High-G_Turn))
- Tapping the target button switches target. **Holding it points the camera at the target.** That is how players keep track of a fight. [S] ([guide](https://www.pushsquare.com/news/2019/02/guide_ace_combat_7_skies_unknown_-_tips_and_tricks_for_beginners))

**Missiles** [S] ([wiki](https://acecombat.wiki.gg/wiki/Missile))
- Jets carry an unrealistic 50-300 missiles, with a quick reload.
- Fighters die in 1-2 hits, large aircraft in about 3.
- Lock range is about 1,600 m in the PS2 games and 2,500 m in Ace Combat 6.
- Each jet also carries one special weapon type.

**Threats**
- An incoming missile turns the HUD red, sounds an alarm that speeds up, and shows its direction. [S] ([guide](https://guides.gamepressure.com/ace-combat-7/guide.asp?ID=48332))
- Flares are scarce: about 2-6 per jet. Fired too early, they fail. [S] ([wiki](https://acecombat.wiki.gg/wiki/Countermeasure))

**Not found anywhere:** lock time, missile reload seconds, turn rates, gun range and heat, camera behaviour, enemy AI internals. The numbers in the plan are starting guesses to tune.

## 4. Concepts you need

**Kinematic flight model.** A simulator calculates lift, drag and torque, and the turning emerges from them. An arcade game sets "this jet turns 25 degrees per second at this speed" directly. That is easier to tune and harder to break.

A developer recreating Ace Combat 3's feel [measured it from footage](https://deerest-love.neocities.org/ac3/ac3.html) and arrived at this recipe [V]:
- Separate speed curves for full throttle, idle and braking.
- Throttle takes a second or two to respond.
- Turning costs speed, in proportion to how hard you turn.
- Gravity adds or removes speed depending on pitch.
- Turn rate changes with speed; roll rate changes less.
- A soft stall: between two speeds, control fades and the nose drops.
- The jet travels where it was pointing a moment ago, through a weighted average of recent directions. This slight slide gives it weight.

**Energy.** Speed is money. Hard turns spend it; diving and throttle earn it back. Without that cost, every fight becomes two jets circling forever.

**Mouse aim.** Moving the mouse directly as a joystick feels bad. In War Thunder, the mouse picks a *direction* and an [autopilot flies there](https://old-wiki.warthunder.com/Instructor/How_the_instructor_works). The MIT-licensed [MouseFlight](https://github.com/brihernandez/MouseFlight) shows the maths [V]:
- Convert the aim point into the jet's local space. Its sideways and vertical offsets become yaw and pitch.
- If the target is far off the nose, roll into it. If it is nearly ahead, level the wings. Blend between the two by angle.
- Keyboard input overrides the autopilot.
- Its author warns this overshoots without damping (a "PID controller", which corrects based on error and how fast the error is changing).
- Unity's axes are mirrored compared with Three.js, so signs must be re-derived, not copied.

**Proportional navigation.** This is how most real homing missiles steer. If the direction to the target stays constant while the distance shrinks, you will collide. So the missile turns in proportion to how fast that direction is *rotating*. [V] ([formula](https://en.wikipedia.org/wiki/Proportional_navigation))

```
R  = targetPos - missilePos
Vr = targetVel - missileVel
omega = cross(R, Vr) / dot(R, R)      // how fast the line of sight rotates
turn the missile at N * omega, N = 3 to 5, limited to its maximum turn rate
```

The turn limit is what makes dodging possible. A hard turn across the missile's path at close range demands more turn than it has.

**Pursuit curves.** [S] ([overview](https://en.wikipedia.org/wiki/Basic_fighter_maneuvers)) *Lead*: aim ahead of the target, for guns. *Pure*: aim at it. *Lag*: aim behind it, to avoid overshooting. An enemy pilot is mostly a choice between these three plus "evade" and "extend away".

**Fixed timestep.** Run the game rules at a constant rate, separate from drawing, and [interpolate between steps](https://gafferongames.com/post/fix_your_timestep/). Otherwise the jet handles differently on a 60 Hz and a 144 Hz monitor.

## 5. Browser technology

### Renderer

| | WebGLRenderer | WebGPURenderer |
|---|---|---|
| Status | Maintained, no big new features [V] | ["Still in an experimental state"](https://threejs.org/manual/pages/webgpurenderer.html) [V] |
| Volumetric clouds (takram) | Works [V] | [Not supported yet](https://github.com/takram-design-engineering/three-geospatial/tree/main/packages/clouds) [V] |
| Classic post-processing | Works | Not supported, uses a new system [V] |
| Many separate objects | Fast | [About 4x slower in an open issue](https://github.com/mrdoob/three.js/issues/30560) [S] |
| Reach | Practically everywhere | [79.9% in one survey](https://web3dsurvey.com/webgpu), others fall back to WebGL [S] |

The cost of choosing WebGL: custom shaders must be rewritten if we move later. So keep them few and in one folder.

### Package versions (npm registry, 2026-12-26) [V]

| Package | Version | Licence | Note |
|---|---|---|---|
| three | 0.188.0 latest; **use 0.187.0** | MIT | `postprocessing` refuses 0.188 |
| postprocessing | 6.39.6 | Zlib | Requires three below 0.188.0 |
| @takram/three-clouds | 0.7.6 | MIT | Lists React as a peer dependency; loads default textures from GitHub unless we host them |
| @takram/three-atmosphere | 0.19.1 | MIT | Same React note |
| three.quarks (particles) | 0.18.0 | MIT | Needs three 0.182 or newer |
| vite / vitest / typescript | 8.4.6 / 5.1.2 / 7.1.2 | MIT / MIT / Apache-2.0 | |
| @playwright/test | 1.66.1 | Apache-2.0 | |

### Clouds
Takram's published speeds, measured on an old version: iPhone 13 on Low, 36-53 fps; M3 Max at 4K on High, 92-95 fps with upscaling and 31 without. [S] There is **no figure for ordinary integrated PC graphics**. Its README warns of ghosting and smearing, and suggests a skybox if Low is too slow. [V] Ghosting is a real worry for a game about flying fast.

There is a second problem. If clouds hide you from missiles, the game rules must know where the clouds are. A cloud that exists only inside a shader can't answer "is this jet in cloud?" [J]

### Large world
- 32-bit numbers, which graphics cards use, lose precision far from the origin. Within 32 km of the centre the error is at most about 2 mm (arithmetic), so a 60 km map centred on the origin should not need the "floating origin" trick. Larger maps would. [J, test it]
- Near and far objects flicker against each other when the depth range is huge. Three.js's `reversedDepthBuffer` option fixes that where the browser supports `EXT_clip_control`. The logarithmic alternative costs performance. [V]
- [Copernicus GLO-30](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) gives real elevation at 30 m, free to adapt and distribute, with a required credit line. A newer licence version may exist. [S]
- 30 m data looks blurry at low altitude, so it needs added detail noise. [J]

### Existing browser projects

| Project | Useful for | Licence [V] |
|---|---|---|
| [saizazur1/dogfight](https://github.com/saizazur1/dogfight) | Closest to our idea: Three.js, 30 x 30 km real terrain, missiles, flares, mouse aim, 120 Hz rules separate from drawing | **None: ideas only, no code** |
| [djancz/dogfights3D](https://github.com/djancz/dogfights3D) | WWII, WebGL 2, volumetric clouds, quality levels, test setup | MIT |
| [ahmetbir/dogfight](https://github.com/ahmetbir/dogfight) | Multiplayer server design | MIT |
| [fly.pieter.com](https://fly.pieter.com/) | Shows instant-play flying can spread widely. Its revenue claims are unaudited and later reports say it faded [S] | Closed |

The three GitHub projects have 0-1 stars, so treat them as examples, not proven designs. I found no polished single-player campaign jet game in the browser. That is an opening, but my search was not exhaustive.

### Sound
- Browsers block sound until the player clicks something. [S] ([Chrome](https://developer.chrome.com/blog/autoplay))
- Doppler shift was removed from Web Audio, so fly-by pitch must be calculated by hand. [S]

### Assets

| Need | Source | Watch out |
|---|---|---|
| Jets | Original designs | No good free source found |
| Textures, skies | [Poly Haven](https://polyhaven.com/license), CC0 | - |
| Props | [Quaternius](https://quaternius.com/faq.html) | Licence varies by kit |
| Sound | [Freesound](https://www.freesound.org/help/faq), [Sonniss bundles](https://sonniss.com/gdc-bundle-license/) | Avoid non-commercial clips; Sonniss raw files can't sit in a public repo |

## 6. Legal limits (not legal advice)

- Ace Combat [licenses real aircraft](https://www.xbox.com/en-US/games/store/ace-combat-8-wings-of-theve/9nt1n9zvhxjk) from their manufacturers. [S]
- US cases point both ways. Activision [won over Humvees](https://www.pcgamer.com/judge-rules-that-call-of-duty-can-have-humvees-in-it-because-games-are-art) in Call of Duty. EA's helicopter case against Textron [survived dismissal](https://www.courthousenews.com/eas-motion-to-dismiss-trademark-case-denied/) and then settled privately. [S]
- Safe route: fictional jets, an original title and world, and no Ace Combat names, music, voices, HUD art or aircraft designs. Game mechanics such as lock-on and high-G turns are used across the genre. [J]

## 7. Where sources disagree

- **Project Wingman's team:** "largely one man", three people, or about five, depending on the source. Don't treat it as proof that one person can match it.
- **Ace Combat 7's missions:** some call them varied, others repetitive.
- **Sense of speed:** some Ace Combat 7 players say it feels slow; Ace Combat 8 reviewers praise it.
- **Draw-call limits in Three.js:** guides say anything from 100 to 500. Neither figure comes with measurements.
- **three.quarks on WebGPU:** its docs say yes, its roadmap says not yet.

## 8. What I could not confirm

- Frame rates on ordinary laptops for any of this. Only our own test will tell.
- That circling fights and poor mouse controls are the genre's top complaints. It is widely believed, but I found no solid source.
- Whether takram's clouds work with the reversed depth buffer, or without React.

## 9. Ace Combat 8 handling (added 2026-12-26)

The target for our controls. Mostly guides and player impressions; no official numbers exist.

**Controls** [S] ([Outsider Gaming](https://outsidergaming.com/ace-combat-8-controls/), [Keymap](https://keymap.io/controls/ace-combat-8/))
- Standard and Expert differ only in the stick's sideways axis: turn, or roll.
- PC defaults: S climb, W dive, A/D turn or roll, Q/E yaw, Space accelerate, Ctrl decelerate, Shift both, Z or C autopilot, V view, F look with the mouse, T target, X flares, left mouse gun, right mouse missile.
- High-G Type A is accelerate + decelerate + steer. Type B is decelerate + steer.
- Mouse flight acts as a stick, not War Thunder style, and [players call it sluggish](https://steamcommunity.com/app/2288340/discussions/0/592942834747827395/).

**Weight** [S]
- Slower to accelerate and heavier in roll and pitch than Ace Combat 7, with strong inertia ([player notes](https://note.com/grbcr/n/n34acd209914e)).
- Low-stability jets respond late, "fighting their own momentum" ([review](https://rexzakel.neocities.org/posts/ace-combat-8-review/)).
- Low speed turns better; high-G trades speed for a sharp turn, and also works pushing the nose down ([keyboard guide](https://steamcommunity.com/sharedfiles/filedetails/?id=3816609133)).

**Post-stall manoeuvre** [S] ([guide](https://allthings.how/ace-combat-8-how-to-perform-a-post-stall-maneuver-psm/))
- Below 500 km/h, centre the stick, hold accelerate + decelerate, wait a beat, then pull right back. Skipping the centring gives a normal high-G turn.
- Recover early for a Cobra, keep pulling for a Kulbit. Only some jets can do it.

**Our guesses, because no source gives them:** every turn rate, acceleration, lag time and drag value; how fast the nose swings post-stall; the camera holding still during it; how quickly the mouse stick springs back.

## 10. Mouse flight in other jet games (added 2026-12-26)

Player posts and guides, read as search summaries, not measured.

- **Roll on the mouse causes accidental rolls.** A Battlefield 2042 player says moving roll to A/D [stopped them rolling while aiming](https://forums.ea.com/discussions/battlefield-2042-general-discussion-en/flying-on-pc/6959000). A [Battlefield 6 guide](https://www.sportskeeda.com/esports/battlefield-6-jet-guide-fly-tips-tricks-explained) also puts roll on A/D, but puts yaw on the mouse.
- **The usual default is the opposite:** [EA's Battlefield 6 layout](https://www.ea.com/games/battlefield/battlefield-6/news/aerial-vehicles-guide-how-to-fly-jets) has mouse pitch and roll with A/D yaw. We follow our own playtest instead.
- **Our layout after two playtests:** mouse pitch plus gentle mouse yaw, banking on A/D. This is the Battlefield 6 guide's layout. Too sensitive a sideways mouse was disliked, and so was none at all.
- **Response curve:** gentle near the centre, stronger further out, gives [finer control for small corrections](https://flyawaysimulation.com/ask/answers/adjust-joystick-sensitivity-flight-simulator/).
- **Raw input** keeps Windows' pointer acceleration [out of the controls](https://attackshark.com/blogs/knowledges/war-thunder-mouse-aim-sensor-calibration-guide).
- **Sensitivity is personal.** Some call [Ace Combat 8's mouse too slow](https://www.dtgre.com/2026/10/ace-combat-8-mouse-controls-too-slow.html); mouse hardware differs too. So it needs a visible slider.

**Combat depth, for later:** a [review of Ace Combat: Assault Horizon](https://www.theregister.com/2011/10/13/games_review_ace_combat_assault_horizon/?page=2) warned that long, similar dogfights turn repetitive. No useful source was found on Project Wingman's enemy design.

## 11. Enemy variety, groups and wingmen (added 2026-12-26)

Read as search summaries. Most sources are guides, player posts and hobby developers.

- **Wingman orders:** Ace Combat 8 has [forward attack, dispersed attack, cover and a special-weapons switch](https://powerupgaming.co.uk/2026/09/29/ace-combat-8-wings-of-theve-all-wingman-commands-guide/) on the arrow keys or D-pad. We copy the layout; the switch controls the wingman's missiles, because we have no special weapons yet.
- **Weak wingmen are disliked.** Ace Combat 7's were [toned down so they would not steal kills](https://acecombat.fandom.com/wiki/Wingman), and players [called them useless](https://steamcommunity.com/app/502500/discussions/0/1777135944138578005). Ours can kill, and its kills add to the player's score.
- **Attack slots:** games often let [only a few enemies attack at once](https://www.strayspark.studio/blog/attack-token-system-ue5-group-combat-that-feels-fair) while the rest keep moving. Our limits (two attackers, 4.5 s between missiles) are guesses.
- **Not found:** how Ace Combat's enemy aircraft differ in behaviour. Our four types are our own design.

## 12. Impact and enemy identity (added 2026-12-26)

Read as search summaries.

- **Impact:** [a study of action games](https://arxiv.org/abs/2208.06155) names hit stop (a brief freeze), matching sound and camera control as strong influences on how hits feel. We use all three; the amounts are guesses.
- **Readable enemies:** they should be [recognisable by outline alone](https://bugnet.io/blog/how-to-design-a-readable-enemy-design), [show what they are about to do](https://saschb2b.github.io/game-mechanics/concepts/enemy-intent-telegraph), and each need a different answer.

## 13. Clouds, cover and special weapons (added 2026-12-26)

Read as search summaries.

- **Clouds as a rule, not scenery:** in Ace Combat 7, cloud [slows lock-on, shortens lock range and weakens homing](https://www.skywardfm.com/post/the-form-and-function-of-clouds-and-weather-in-ace-combat-7). We copy all three; the amounts are guesses. We left out icing.
- **Special weapon:** the series' [4AAM locks up to four targets at once](https://acecombat.wiki.gg/wiki/4AAM). A Japanese guide says Ace Combat 8 jets carry two special weapon types. Ours is one type and, unlike 4AAM, also hits ground targets.
- **Drawing clouds:** Three.js developers say fully simulated clouds are [expensive without heavy optimisation](https://discourse.threejs.org/t/how-do-you-use-a-shader-to-create-clouds-in-three-js-part-2/9224). We use soft blobs instead. This replaces the plan's cloud library.
- **Not found:** Ace Combat 8's weapon-switch button, and how the series designs missile sites and low flying. The radar floor is our own design.

## 14. Why fights felt samey (added 2026-12-26)

Read as search summaries.

- **Real dogfights are about getting behind.** Attackers aim [ahead of, at or behind the target](https://en.wikipedia.com/wiki/Air-to-air_combat) to control closing speed; defenders break hard and reverse. Ours only ever aimed at the target.
- **Predictable pilots are a common complaint.** Players of the simulator DCS dislike opponents that [repeat one move, such as an endless vertical loop](https://forum.dcs.world/topic/279560-its-time-to-end-the-never-ending-ai-vertical-loop/). So ours never use the same escape twice running.
- **Even good games tire.** Reviews mention fatigue with repeated dogfights, which is another reason for ground targets and mixed waves.
- **Not found:** how Ace Combat or Project Wingman handle head-on passes. The wide swing and counter-attack are our own design.

## 15. Missions, ranks and bosses (added 2026-12-26)

Read as search summaries.

- **Ranks:** Ace Combat 7 adds a [time bonus to destruction points](https://gameranx.com/features/id/170148/article/ace-combat-7-score-time-requirements-to-earn-s-rank-in-every-mission/), with its own ideal time for each mission. Ours works the same way. Exact limits online come from players reading game data, not from the publisher.
- **Bosses:** guides describe the Arsenal Bird as a fight in steps: [propellers first, then a core unit](https://www.gamepressure.com/ace-combat-7/how-to-defeat-arsenal-bird-boss/zdbcce). In [one discussion](https://lr.in.psf.lt/r/acecombat/comments/1e9jlvn/what_is_the_best_flying_boss_battle_in_ace_combat) a player calls it too easy, and another praises the Aigaion because enemy aces join in. So our flagship has parts, a weak side and an ace, and no invulnerable shield. That is one thread, not a consensus.
- **Not found:** anything useful on how missions are paced or when to spring a twist. The surprise attacks here are our own guess.

## 16. Hard turns and missile types (added 2026-12-26)

- **Keys:** sources disagree. [Samurai Gamers](https://samurai-gamers.com/ace-combat-8/ac8-high-g-turn/) says Space + Ctrl while turning; another guide found by search says Shift. Both work here.
- **Cost:** guides mention rapid speed loss and stalling. None mentions losing height; that comes from the player's own experience of the game. The 40 m/s sink is our guess.
- **Missiles:** [one guide](https://gamerblurb.com/guides/ace-combat-8-weapons-special-weapons-guide) lists 29 special weapons, split into air and ground, single and multiple targets, short and long range. The game describes its long-range ground missile as [safe to fire from outside anti-air fire](https://acecombat.wiki.gg/wiki/Long-Range_Air-to-Ground_Missile). Ranges and damage here are our own.
- **Difference:** Ace Combat 8 lets an aircraft carry two special types. We carry all four, because there is no hangar yet.

## 17. Hangar (added 2026-12-26)

Search summaries only; pages not read in full.

- No full stat sheets for Ace Combat 8 aircraft turned up. Published tier lists ([Destructoid](https://www.destructoid.com/ace-combat-8-wings-of-theve-aircraft-tier-list/), [Power Up Gaming](https://powerupgaming.co.uk/2026/09/29/ace-combat-8-wings-of-theve-best-aircraft-tier-list/)) are therefore opinion or in-game ratings. Our multipliers are our own.
- Guides describe jets by role: [Vandal](https://vandal.elespanol.com/guias/guia-ace-combat-8-wings-of-theve-trucos-consejos-y-secretos/aviones) calls the A-10C a tough ground attacker and the Gripen E multirole. That is the basis for three roles here.
- Sources disagree on how many aircraft there are: one says over 30, another counts 18 named plus about 11 seen in trailers.
- LANCER is our own idea, not taken from a source.

## 18. Look and interface (added 2026-12-26, search summaries only)

- [Reviews of Ace Combat 7](https://www.skywardfm.com/post/the-form-and-function-of-clouds-and-weather-in-ace-combat-7) single out clouds and light as its main visual strength. Several critics say its pale display vanishes against clouds, so ours has dark outlines and backing.
- [Blender's glTF guide](https://docs.blender.org/manual/en/4.5/addons/import_export/scene_gltf2.html) describes baking shadows and bumps into textures for export. That is the method used here.
- Nothing useful was found on panel lines or reflections in jet games; those are our own judgement.

## 19. Weather and time of day (added 2026-12-26, search summaries only)

- [The Click on Ace Combat 8 weather](https://www.theclick.gg/ace-combat-8-weather/): weather should show as separate fronts, bright cloud edges and darker layers, not one tint over everything; lightning can briefly show terrain and jets. We light sky, haze, clouds, ground and sea separately for that reason.
- [Skyward FM on Ace Combat 7](https://www.skywardfm.com/post/the-form-and-function-of-clouds-and-weather-in-ace-combat-7): rain and moisture are the usual low-visibility weather, and the multiplayer map with every weather effect is often the most skipped. So storms here do not change handling or locks.
- Not found: which mission lighting players like best. The choice of sky per mission is ours.

## 20. Harder dogfights and cockpit views (added 2026-12-26, search summaries only)

- [GamerBlurb on Ace Combat 8's Elite level](https://gamerblurb.com/guides/ace-combat-8-elite-difficulty-how-hard-is-it): enemies dodge more, use flares more and punish mistakes harder. Player reports, not official.
- [Ace Combat Zero guide](https://www.speedrun.com/acecombat0/guides/ibwbw): enemy aces have a defensive mode that defeats most missile shots.
- [Steam thread on Ace Combat 7](https://steamcommunity.com/app/502500/discussions/0/2291716608413476205): hard levels feel like missile spam. Anecdotal; the reason ours adds a dodge rule and not only more missiles.
- [UploadVR](https://uploadvr.com/ace-combat-7-skies-unknown-psvr-preview/) and [Push Square](https://www.pushsquare.com/news/2019/01/hands_on_ace_combat_7_skies_unknown_in_psvr_passes_with_flying_colours) on Ace Combat 7 in VR: looking around makes enemies easier to follow, and fixed cockpit parts help you know which way you face.
- [Steam thread on Project Wingman](https://steamcommunity.com/app/895870/discussions/1/3109143313941180493): Ace Combat 7's flat cockpit view feels too narrow. One thread.
- Not found: published difficulty numbers, or cockpit field-of-view numbers. Ours are our own.

## 21. Making the land look real (added 2026-12-26, search summaries only)

- [Rune Skovbo Johansen's blog](https://blog.runevision.com/2026/03/) and [80 Level](https://80.lv/articles/fast-terrain-erosion-filter-that-emulates-erosion-without-simulation): erosion-like gullies and ridges can be calculated point by point, without simulating water. It builds on Clay John's 2018 work. Our version is our own code after that idea.
- [Unreal Engine interview](https://www.unrealengine.com/developer-interviews/ace-combat-7-soars-high-with-ue4-to-become-franchise-s-best-installment) and [Famitsu](https://www.famitsu.com/news/201909/05182747.html): Ace Combat 7 moved from flat cloud pictures to true volume clouds (trueSKY), and worried about their cost. Ours stay pictures, but lit as volumes.
- Not found: how Ace Combat makes its ground.

## 22. Trees and regions (added 2026-12-26, search summaries only)

- [GPU Gems 3, chapter 4](https://developer.nvidia.com/gpugems/GPUGems3/gpugems3_ch04.html): cut-out leaves look smooth when the cut edge is blended through antialiasing ("alpha to coverage"). Used here.
- [Simplygon, 2026](https://developer.microsoft.com/en-us/games/articles/2026/01/how-to-optimize-vegetation-with-simplygon/): lighter models close by, flat photos far away. Used here.
- [Polycount thread](https://polycount.com/discussion/comment/2651952) and others: far leaves thin out as their picture shrinks; loosen the cut with distance. Used here.
- [Guide to open-world maps](https://www.positioniseverything.net/how-developers-turn-a-game-world-bible-into-a-playable-open-world-map/): a map should read as a diagram before it is pretty, and landmarks should help you find your way. Hence few, strongly coloured regions with one landmark kind each.
- [CGMagazine's Ace Combat 7 review](https://www.cgmagonline.com/review/ace-combat-7-skies-unknown-ps4-review/) and others praise the variety of places. Nothing found on Project Wingman, or on how flight games blend regions; those choices are ours.

## 23. A place for every mission (added 2026-12-26, search summary only)

- Reviews of Ace Combat 7 ([PC Gamer](https://www.pcgamer.com/uk/ace-combat-7-skies-unknown-review), [Wccftech](https://wccftech.com/review/ace-combat-7-skies-unknown/) and others) describe a different large map per mission and terrain that matters at low height. Which mission type suits which landscape was not covered; our pairing is our own.
- Our check: old and new places flown six times each by the scripted pilot (average time, times shot down). First Light 174 s, 0 -> 200 s, 0. Low Road 440 s, 3.8 -> 378 s, 2.8. Leviathan 656 s, 3.3 -> 591 s, 2.7. The ranges overlap.

## 24. Land shapes (added 2026-12-26, one search, summaries only)

- [Galin and others, survey of terrain modelling](https://www.cs.purdue.edu/homes/bbenes/papers/Galin19CGF.pdf): a height map stores one height per place, so it cannot hold overhangs or caves. Ours is one; the arches are separate models for that reason.
- [Paper on terracing for games, 2025](https://arxiv.org/pdf/2505.09350) covers stepped land.
- Not found: formulas for volcanoes, dunes or glacier valleys. Ours are our own, from general knowledge (loose sand rests at about 30-34 degrees; volcanoes steepen towards the top; glaciers leave broad valley floors).
- Difficulty, scripted pilot, same starts, old land -> new land. Six runs each: First Light 200 -> 218 s, 0 -> 0 times down; Hold the Line 492 -> 474 s, 2.2 -> 2.2; Leviathan 591 -> 609 s, 2.7 -> 2.5. Low Road, 16 runs each: 379 -> 388 s, 3.2 -> 3.3 (finished runs).

## 25. Goals that use the land (added 2026-12-26, search summaries only)

- [Ace Combat wiki: canyon flight](https://acecombat.wiki.gg/wiki/Canyon_flight): low flight through ravines to avoid fire from above is a series tradition. Ace Combat 7's mission 14 has a 600 m limit ([guide](https://www.nerdsandscoundrels.com/ace-combat-7-mission-14/), [guide](https://www.theclick.gg/?p=104912)). Used here: rings below 130 m, the missile sites' existing limit.
- [PCGamesN](https://www.pcgamesn.com/ace-combat-7-skies-unknown-pc-review) found its checkpoints frustrating; [one Steam player](https://steamcommunity.com/app/502500/discussions/0/3818543331795208237) could not tell where to dive. Hence: the next ring is always marked and passed rings are kept.
- Not found: how popular such sections are.
- Scripted pilot, before -> after (runs): Low Road 395 s, 4.0 down (6; 16 runs earlier: 3.3) -> 463 s, 3.8 (6). Hold the Line 474 s, 2.2 (6) -> 461 s, 1.3 (12). Leviathan with the old circle 600 s, 3.3 (12) -> 604 s, 3.5 (12). Low Road's base now stands in a fixed place.

## 26. Named aces, cruise missiles, training (added 2026-12-26, search summaries only)

- [Guide to all 24 aces](https://www.nerdsandscoundrels.com/ace-combat-7-aces/) and [wiki](https://acecombat.wiki.gg/wiki/Ace_Combat_7:_Skies_Unknown/Aces): in Ace Combat 7, named aces appear under hidden conditions when you replay a mission, unlock a paint, and count only if you finish. Used here, but the condition is shown in the briefing and no replay is needed.
- Nothing found on cruise missile missions; that design is our own.
- Player feedback overrides section 25: rings are fun but belong in training, not combat. They were removed from missions 2-4.
- Scripted pilot: every mission and course can be finished. Last Salvo about 170-210 s, 4 times down.

## 27. Broad research for the next steps (added 2026-12-26)

In `research/combat-and-missions.md` and `research/feel-and-tech.md`; ranked plan in `NEXT.md`.
