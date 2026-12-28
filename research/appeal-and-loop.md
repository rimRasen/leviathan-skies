# What makes jet games appealing, and how their loops work (2026-12-26)

> Written for the browser version, which has been removed. Paths starting with `src/`, `tests/` or `public/` are in the [last commit with the browser version](https://github.com/rimRasen/leviathan-skies/tree/0352048).

Marks: [READ] page opened through a condensing tool; [SUM] search summary only; [J] my own judgement.
Limits: mostly reviews, a few interviews, one review-aggregator page. No player surveys. Bandai Namco's own article on emotional design, the Unreal and VGC interviews and PC Gamer's Ace Combat 8 column could not be read.

## 1. Why people love them
1. **Being the ace, not the pilot.** Realism is dropped where it hurts the fun. Series goals reported as: a sky that feels free, instant satisfaction from fighting, becoming an ace. [SUM] [Unreal interview](https://www.unrealengine.com/developer-interviews/ace-combat-7-soars-high-with-ue4-to-become-franchise-s-best-installment)
2. **Every shot answers back.** Producer Kono (2011): the team built shooting and destroying first (picture, sound, controls, vibration), then the rest, because shooting is the player's only way to talk to the game. [READ] [Game Developer](https://gamedeveloper.com/design/interview-the-future-of-i-ace-combat-i-starts-here)
3. **Easy to fly, dramatic to watch.** Steep dives and last-second shots; missions like action-film scenes. [READ] [PCGamesN](https://www.pcgamesn.com/ace-combat-7-skies-unknown/pc-review)
4. **The world notices you.** Radio, music and wingmen make fights feel bigger. Split opinion: some find the chatter cringeworthy. Kono calls story a plus that keeps boredom away, not the core. [SUM for radio and music, READ for Kono]
5. **Freedom of the sky.** AC7 has a free flight mode with no enemies. [SUM] [Slant](https://www.slantmagazine.com/games/review-ace-combat-7-skies-unknown-is-a-poetic-ode-to-flight/)
6. **Understanding why you died.** Tiny Combat Arena's developer: dying without knowing why is no fun; he plans fewer, slower missiles that each matter more. [READ] [Skyward](https://www.skywardfm.com/post/interview-why485-developer-of-tiny-combat-arena-part-2)

## 2. The loop, at four speeds
| Length | What the player does | What makes it good |
|---|---|---|
| Seconds | find, chase, lock, fire, dodge | position matters; strong reaction to every hit |
| About half a minute to two | pick the next target; stay or break off | a real choice with a cost |
| One mission, 5-15 min | calm, first contact, surprise, climax, release | the situation changes on the way |
| Between missions | rank, reward, new jet or weapon, next briefing | a reason to go again |

The lengths for jets are [J]. General design writing describes tension and release repeating about every 30 seconds in Halo 3, and a few seconds in Tetris. [READ] [Game Developer](https://gamedeveloper.com/game-platforms/managing-in-game-tension-crucial-to-game-creation)

How others fill the second and fourth rows:
- **Ace Combat 2:** optional enemies, marked white, pay extra for extra danger; missions change half way (a ship strike becomes a fighter fight). [READ] [Retro XP](https://retroxp.substack.com/p/its-new-to-me-ace-combat-2)
- **Ace Combat 7:** score missions of 15 minutes; flying to the Return Line refills weapons but costs time. [SUM] [Long Day](https://acecombat.wiki.gg/wiki/Long_Day)
- **Sky Rogue:** after the objective, run for the carrier or turn and fight the pursuers for more reward. [READ] [Nintendo World Report](https://www.nintendoworldreport.com/review/47197/sky-rogue-switch-review)
- **Project Wingman Conquest:** one life, high risk, high reward. [SUM] [Steam](https://store.steampowered.com/app/895870)
- **Nuclear Option:** big battles that develop by themselves; praised for its balance of arcade and simulation, criticised for sudden missile deaths and thin variety. [READ] [review summary](https://vaporlens.app/app/2168680/nuclear_option)

## 3. Why they get dull
- **"Aim, lock, fire" never grows.** PC Gamer on AC7: places change, the actions don't. [READ] [review](https://pcgamer.com/ace-combat-7-skies-unknown-review)
- **Follow the arrow, fire two missiles into its back.** PCGamesN on AC7. Same review: losing a whole mission on failure kills risk-taking. [READ]
- **Slow openings.** Both reviews call the first missions flat.
- **Too few kinds of objective** (Sky Rogue). [READ]
- **Taking the controls away.** Assault Horizon's Dogfight Mode flew the jet for you and split fans. [SUM] [GameWatcher](https://www.gamewatcher.com/ace-combat-assault-horizon/review)
- AC8 is said to have reduced the reliance on repeated high-G turns; some reviewers still find the loop repetitive after many dogfights. [SUM] [PC Gamer](https://www.pcgamer.com/games/action/ace-combat-8-wings-of-theve-review/), [ComicBook](https://comicbook.com/gaming/review/ace-combat-8-wings-of-theve-review/)

## 4. Where sources disagree
- Radio: atmosphere or noise. Dogfight Mode: a rock concert (GamesRadar) or loss of control.
- Easy flying: the reason people come (PC Gamer on Project Wingman) or the reason it goes flat (PCGamesN on AC7). Both can be true: easy to fly, but with decisions. [J]

## 5. Our game against this [J, from the code and the player's comments; not a play test]
| Loop | Today | Verdict |
|---|---|---|
| Seconds | shots judged by angle and distance, hard turns, flares, several enemy types | good base; enemies still can't follow low |
| Half a minute | some stages have targets you may skip, but nothing marks them as a tempting extra; 80 missiles and a refill at each stage, so little to weigh | **weakest** |
| Mission | stages, a boss, rivals | twists announced as new stages; few real surprises |
| Between | ranks, paints | weak: nothing new to use |

The game already multiplies points for quick kills and shows it on screen (CHAIN). It rewards speed, not danger.

## 6. What follows
1. **Optional targets worth extra, in dangerous places.** Small to medium. A tanker behind missile sites, a fleeing officer's jet. Marked differently, never needed to win. Gives every fight a "should I?".
2. **One turn per mission.** Medium. The situation changes mid-fight, on the radio, without a pause.
3. **Bigger reaction to a kill.** Small. Clearer sound, picture and radio.
4. **Leave or stay.** Medium. After the goal, leave with your score or stay for a last dangerous wave.
5. **Rewards that change how you fly.** Small to medium. Missile types or jet variants, not more strength.
These support the plan in NEXT.md: low-chasing enemies serve the seconds loop, the convoy the mission loop.

First test: add optional targets to ONE existing mission and ask whether the player ever went for one, and why. If not, 4 is not worth building.
