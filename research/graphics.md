# Graphics and rendering: how other jet games do it

Read on 28 December 2026, before phase 1 of the Godot game. "Said" means the linked page says it; what we make of it is ours.

## What the best ones do, and what people say about it

| Game | What it does | What reviewers and players say |
|---|---|---|
| Ace Combat 7 | Volumetric clouds from 3D noise. Drops and ice on the canopy, a wet sheen on the jet in rain, muffled sound in cloud ([how the sky was made](https://automaton-media.com/devlog/report/20190910-101532/)). Lightning blinds you and upsets the instruments ([clouds and weather](https://www.skywardfm.com/post/the-form-and-function-of-clouds-and-weather-in-ace-combat-7)) | A dogfight in a thunderstorm at night is named as a standout; hunting trucks in a sandstorm "grew tiring pretty quickly" ([GameSpot](https://gamespot.com/reviews/ace-combat-7-skies-unknown-review-sortie-it-out/1900-6417067/)). "Looking great without taxing your PC overly" ([PC Gamer](https://pcgamer.com/ace-combat-7-skies-unknown-review)) |
| Ace Combat 8 | Clouds differ by height, so they work as a rough altimeter; the director wants no better looks "without improved functionality" ([PC Gamer](https://www.pcgamer.com/games/action/ace-combat-8-will-feature-custom-cloud-tech-but-not-just-for-prettier-skies-i-personally-am-not-particularly-interested-in-improved-visuals-without-improved-functionality)) | Praised: clouds that jets cast shadows on and explosions light up ([Qualbert](https://www.qualbert.com/reviews/ace-combat-8-wings-of-theve-review/)); beads of water, ice, lightning in cloud, glowing exhaust and the air shimmering behind it ([SmashPad](https://smashpad.com/ace-combat-8-wings-of-theve-review/)). Criticised: heavy demands on the graphics card |
| Project Wingman | Volumetric clouds, moisture on the canopy, large fires | "Everything looks incredible", "bombastic" explosions with smouldering debris, over 60 fps on an RTX 2060 Super ([PC Gamer](https://www.pcgamer.com/project-wingman-review/)). In VR, clouds you fly into "devolve into a starfield of strange dots" ([Gaming Trend](https://gamingtrend.com/reviews/project-wingman-frontline-59-review-maximum-furball/)) |
| DCS World 2.7 | Several layers and kinds of cloud, from a few to nearly closed | Players praise cloud shadows on the ground, colours and light even at midday ([forum](https://forum.dcs.world/topic/267943-dcs-27-appreciation-thread/)). "Nothing feels painted on anymore", but shimmer far off and glare that hides everything are criticised ([Stormbirds](https://stormbirds.blog/2021/04/18/transformative-first-impressions-of-dcs-world-2-7/)) |
| War Thunder | Sky, cloud and fog became one model of the air. Light bounces inside clouds; sunbeams and columns of rain follow from it ([devblog](https://warthunder.com/en/news/6909-development-new-skies-in-war-thunder-en?page=23)) | One player: the rain looks like real thunderstorms seen from the air |
| Nuclear Option | Scorched earth, fire, smoke and wrecks that stay ([Steam](https://store.steampowered.com/app/2168680/Nuclear_Option)) | 95% of reviews are positive (for the whole game, not only its looks) |

## What we take from it

1. **One model of the air for sky, cloud, haze and light**, with real times of day and weather as data. Today there is only dawn, and its pink haze flattens everything.
2. **Clouds that hold up from inside**: no dots, no judder. They stay where the rules put them, because they hide you. Higher layers, out of reach, may differ from sky to sky.
3. **Light through cloud**: sunbeams, shadows on the ground, explosions and lightning lighting cloud from within.
4. **Weather you feel on the jet**: rain, drops on the glass, a wet sheen, lightning. But never a thick fog that makes finding targets a chore.
5. **Fire that lights its surroundings and leaves a mark**: smoke that stays, scorched ground, glowing debris.
6. **Heat**: the air shimmers behind engines and over fire.
7. **It must run well.** Ace Combat 7 and Project Wingman are praised for that, Ace Combat 8 marked down.

## How to pay for it

- Clouds cost the most. One developer measured 16.3 ms at full size, 7.75 at half and 4.8 at a quarter on a GTX 1070, with flicker hidden by blending over frames ([measurements](https://emmyvoita.github.io/posts/Real-Time-Optimizations-For-Volumetric-Rendering)). Ace Combat 7's sky first took about 60% of the graphics card, later 30 to 40%. So: march clouds at half size, blend over frames, put them together with the scene at full size.
- Godot 4.8 can run our own compute steps inside a frame (`CompositorEffect`), with colour and depth at hand.
- Nobody has measured this game on a real graphics card. So a speed readout and a test flight that saves its numbers come first.

Not found: how Project Wingman made its clouds, and the numbers in Guerrilla's talk on clouds you can fly through (the file could not be opened).
