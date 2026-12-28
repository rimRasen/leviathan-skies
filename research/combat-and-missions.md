# Research: combat and missions (2026-12-26)

> Written for the browser version, which has been removed. Paths starting with `src/`, `tests/` or `public/` are in the [last commit with the browser version](https://github.com/rimRasen/leviathan-skies/tree/0352048).

**[READ]** = I fetched the page (through a tool that condenses it, so exact wording is not checked). **[SUM]** = only a search-result summary. **[J]** = my own judgement.
Sizes: small = hours, medium = a session or two, large = several sessions.
Some sites refused fetching (TV Tropes, CGMagazine, Fandom) and were skipped.

## 1. Which missions are loved or hated, and why

### Findings

Ace Combat 4
- Missions build on each other and each briefing says why the mission matters. "Comona" is praised as the best pure dogfight; "Deep Strike" is a canyon strike with a story reason for flying low; "Broken Arrows", a cruise-missile chase, is the writer's low point; escorts are called fine but hard to fail. [READ] [Skyward FM retrospective](https://www.skywardfm.com/post/ace-combat-04-a-modern-day-retrospective) (one writer).
- "Invincible Fleet" (strike a harbour full of docked ships) is a noted difficulty spike; "Whiskey Corridor" (support a ground advance) is remembered for ally radio, but is also called a marathon. [SUM] [TV Tropes](https://tvtropes.org/pmwiki/pmwiki.php/YMMV/AceCombat04ShatteredSkies)
- "Megalith" (final superweapon, ends in a tunnel run) is remembered as grand. [SUM] [Steam](https://steamcommunity.com/app/502500/discussions/0/1739980540114544782)

Ace Combat 5 and Zero
- One reviewer says AC5 dropped open mission areas for scripted ones, and many are a slog; another player names "Sea of Chaos" as a favourite. [SUM] [Backloggd](https://www.backloggd.com/u/KB0/review/204010/), [Reddit mirror](https://lr.sudovanilla.org/r/acecombat/comments/1dizaot/whats_everyones_favorite_ace_combat_5_mission_and)
- Zero "Mayhem": a big air-only battle where you nearly alone break an enemy force, including an ace squadron. Fans call it a best level. The ending is one long duel with your former wingman. [SUM] [TV Tropes](https://tvtropes.org/pmwiki/pmwiki.php/Awesome/AceCombatZeroTheBelkanWar)

Ace Combat 6: nothing usable found.

Ace Combat 7
- "Mission 7" (drones, then a timed second part with allies being shot down) is the most argued about: some call enemy drones unfair, others easy. Ace boss fights are said to drag because the aces are scripted to survive until story beats. [READ] [Steam thread](https://steamcommunity.com/app/502500/discussions/0/1840188800799010810)
- The escort mission is disliked because you cannot intercept missiles aimed at the friendlies or command them; the writer needed six tries, yet praised the first six missions. [READ] [Gamepressure](https://www.gamepressure.com/editorials/i-hate-escort-missions/zd247)
- Heavy missile-site missions ("Mission 9") and sparse checkpoints draw complaints. [SUM] [Steam](https://steamcommunity.com/app/502500/discussions/0/2842291719991703962), [PCGamesN](https://www.pcgamesn.com/ace-combat-7-skies-unknown/pc-review)
- Before release, the director said variety would sit *inside* missions (start as stealth, then change) and each mission would get its own map. [SUM] [WCCFTech](https://wccftech.com/ace-combat-7-gamescom-interview/)

Ace Combat 8
- 30 missions of 15-30 minutes. The reviewer praises changing objectives: strikes, support, escort, ace dogfights, "go wild" clear-outs with near-unlimited weapons, flying between radar coverage in an old attack plane, checking ship markings before sinking. Escort is the most tense because failure ends the mission whatever your kills. Radio overlaps and is hard to follow but adds atmosphere. [READ] [iXBT review](https://ixbt.games/en/reviews/2026/10/07/440751-obzor-ace-combat-8-wings-of-theve-bolse-cem-call-of-duty-na-samoletax.html)
- Other reviews: repetition of lock-and-fire is the main complaint; rigid escorts and repeated ground targets are weak points; most say variety makes up for it. [SUM] [Unboxholics](https://unboxholics.com/en/reviews/game-reviews/pc/136528-ace-combat-8-wings-of-theve-review-a-cinematic-spectacle), [Playority](https://playority.net/en/beyond-reviews/ace-combat-8-wings-of-theve/)

Project Wingman
- "Cold War" and the final "Kings" (long duel with a rival with several health bars) are fan highlights, though "Kings" also splits opinion. [SUM] [TV Tropes](https://tvtropes.org/pmwiki/pmwiki.php/YMMV/ProjectWingman)
- Common complaint: every mission is "go here, shoot things", plus no checkpoints in long ones. [SUM] [Metacritic](https://legacy.prod.metacritic.com/game/pc/project-wingman/critic-reviews)

### Disagreements
- Escort: "universally despised" (Gamepressure) vs tense and good (iXBT on AC8, Skyward on AC4). The difference seems to be whether you can actually affect the outcome. [J]
- AC7 drones: unfair vs easy.
- AC5: beloved story entry vs slog.

### For our game
What makes the loved ones work [J]: a clear single picture ("the harbour full of ships"), one rule that changes how you fly (stay low, don't be seen), a change partway, and a named opponent.

1. **One twist rule per mission** (small-medium). Stealth below radar, a time window, cloud only, etc. Mission 2 already does this. Why: the loved missions are remembered by their rule. Touches `src/data/missions.ts`, `Stage`, `world.ts`.
2. **A "harbour/convoy" set piece** (large): many still or slow targets plus defences, a free-for-all reward mission. Touches `tuning.ts` groundTypes, `ground.ts`, new ship models.
3. **Allies you can hear and see winning** (medium): a few friendly jets or ground units whose fate depends on you. Touches `world.ts` radio, `ai.ts`.
4. **Restart at the stage** is already done. Keep it; it answers the most repeated complaint.

## 2. Keeping arcade dogfights varied

### Findings

Ace Combat's own trick
- The AC7 team describes a "Sandwich Battle System": enemies circle the player at a deliberate pace so fights stay lively without endless tail-chasing; they say it can still improve. DLC added crewed aces and bosses because the main game was mostly AI drones; cloud radar rules were softened to stay readable. [READ] [Bandai Namco, Making of AC7 part 2](https://www.bandainamcostudios.com/en/behind-the-game/252)
- Producer Kono: enemies and players should follow the same rules, and enemy behaviour should teach the player. [SUM] [PSU interview](https://psu.com/news/ace-combat-7-gameplay-improvements-interview)

Squadron behaviour
- **Attack budgets.** Kingdoms of Amalur gives the player a capacity; each enemy and each *kind of attack* costs some of it. Waiting enemies still move to empty positions, which looks like flanking without them knowing about each other. Cooldowns stop many from using the same attack. Difficulty just changes the capacity. [READ] [Game AI Pro ch. 28](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter28_Beyond_the_Kung-Fu_Circle_A_Flexible_System_for_Managing_NPC_Attacks.pdf) (a melee game, so applying it to jets is my inference)
- Real pair tactics that are easy to script: **defensive split** (two targets turn opposite ways, the unchased one comes round behind), **drag** (lower/forward jet lures, partner strikes), **sandwich** (a chaser ends up between two). **Lag pursuit** (aiming behind the target) stops overshooting; **energy fighters** climb and dive while **angle fighters** turn tight. [READ] [Wikipedia: basic fighter manoeuvres](https://en.wikipedia.org/wiki/Basic_fighter_maneuvers)

Flying low (our known weak point)
- A hobby mecha game had bots crashing in canyons. Fix: simulate a few seconds ahead for many candidate headings (side, up, down), take the cheapest that survives, make climbing *cost extra* so a level turn along the canyon wins over popping out, keep the choice 0.5 s. Solo canyon crashes went 5 to 0 and time below the rim rose. Results come from the author's own uncommitted scripts. [READ] [mecha PR #20](https://github.com/dreamr-official/mecha/pull/20)
- **In our code** [READ source]: `ai.ts` checks three points ahead and demands 180 m of room for enemies (90 m for ROOK or a diving defender). The only escape is to pull up. A player under 130 m is therefore below where enemies are *allowed* to fly. This alone probably explains the complaint. [J, not tested]

Ace bosses
- AC7's Mihaly fights are said to drag because the ace cannot die until scripted beats; another poster says they are learnable patterns, like a Souls boss. [READ] [Steam](https://steamcommunity.com/app/502500/discussions/0/1840188800799010810)
- Zero's final duel has phases with new weapons, then a shield that only a head-on shot beats: a sudden rule change. [SUM] [guide](https://www.theclick.gg/?p=111190)
- Project Wingman's final boss (several health bars, new attacks) is praised as a great grudge match and criticised as a sharp difficulty cliff. [SUM] [Steam](https://steamcommunity.com/app/895870/discussions/1/3270185687347168466)

Not found: any GDC/CEDEC talk or paper on making jet enemies fun; anything on how AC aces pick moves; Project Wingman developer notes.

### Disagreements
- Scripted survival of aces: frustrating vs a pattern to learn.
- Hard final boss: payoff vs wall.

### For our game
1. **Let enemies go low** (medium). Why: it is a named weak point and makes low flying a fight, not an exit. Touches the "Staying out of the ground" block in `src/sim/ai.ts`: (a) room per pilot type, e.g. trainee 180 m, JACKAL 90 m, ACE 50 m, only while attacking a low target; (b) before pulling up, try turning left/right level; (c) optional: when the target is in the canyon or below ~200 m, aim at where it *was* ~1.5 s ago (a breadcrumb trail), which follows its safe line. Test with the existing `tests/feel.test.ts`: share of chase time and enemy crashes over dunes and canyon. Let trainees sometimes crash following you: a reward. [J]
2. **Pair tactics with a radio call** (medium). Split when you lock one of a pair; drag-and-strike for JACKAL pairs. Each gets a line ("They're splitting!") so the player *notices*. Touches `pickFoe`/`startDefending` in `ai.ts`, radio in `world.ts`.
3. **Attack budget by attack kind** (small). We already cap attackers and space missiles. Add weights, so only one "special" (BOLT charge, ACE brake, LANCER shot) is live at once. Touches `combat.attackers`, `levels`.
4. **Rivals with two or three phases** (medium). At 2/3 and 1/3 health change one thing (dives into cloud, calls a partner, drops low), each announced. Never make the ace invulnerable and never change what beats him without saying so. Touches `Rival.style` in `missions.ts` (make it a list), `combat.ts` damage.

## 3. Mission variety beyond "destroy everything"

### Findings

Escort
- Why hated: you babysit; the protected thing is fragile and reckless; one lapse fails you; your tactics shrink. In AC7 you could not intercept missiles aimed at friends or order them. [READ] [Gamepressure](https://www.gamepressure.com/editorials/i-hate-escort-missions/zd247)
- Proposed fixes: player controls the pace; the escorted thing can recover; you can draw enemies away; **capped waves, not endless spawns**; a slow helpless partner is the root problem. [READ] [Game Developer, J. Bycer](https://gamedeveloper.com/design/can-we-fix-escort-mission-game-design-)
- Good ones give orders (stay, go there, defensive), and failing is not instant game over. Making the escort invulnerable is seen as a cheat. [READ] [Nomads Reviews](https://www.nomadsreviews.co.uk/post/how-to-make-a-good-escort-quest-and-how-not-to) (about RPGs)
- AC4's escorts are called fine; AC8's are the tensest missions but end on failure regardless of kills. [READ] [Skyward](https://www.skywardfm.com/post/ace-combat-04-a-modern-day-retrospective), [iXBT](https://ixbt.games/en/reviews/2026/10/07/440751-obzor-ace-combat-8-wings-of-theve-bolse-cem-call-of-duty-na-samoletax.html)

Time limits
- XCOM 2 added turn limits; many players disliked and modded them out, and the expansion eased them. [SUM] [Game Maker's Toolkit transcript](https://amara.org/videos/IJ3rGCcjhibF/en/3100951) (a strategy game)
- AC7 Mission 7's timed second half, with allies dying, is a known sore point; others finish it easily. [READ] [Steam](https://steamcommunity.com/app/502500/discussions/0/1840188800799010810)
- A timer built into the world (something is visibly arriving) reads better than a bare countdown. [SUM] [Game Developer blog](https://gamedeveloper.com/design/a-different-take-on-turn-timers)

Stealth and low flying
- AC8 has a fly-between-radar sortie with an old attack plane, and one where you check ship markings before sinking. [READ] [iXBT](https://ixbt.games/en/reviews/2026/10/07/440751-obzor-ace-combat-8-wings-of-theve-bolse-cem-call-of-duty-na-samoletax.html)
- AC7's canyon mission annoyed a player who did not notice the canyon until a checkpoint restart: the safe route must be shown. [SUM] [Steam](https://steamcommunity.com/app/502500/discussions/0/2643000642393397671)

Not found: player opinion specific to convoy or ship missions, or to dynamic mid-mission events.

### Disagreements
Escort: hated outright, vs fine when the player has tools and failure is fair. Timed sections: unfair vs easy.

### For our game
We already have: bombers on a station, cruise missiles in a canyon, a flagship, SAM bases. So the gap is *things that move on the ground* and *mixed goals*.

1. **Moving convoy (strike it, don't escort it)** (medium). Trucks on a route with AA vehicles, ticking toward a tunnel or town: a time limit you can see. Why: moving targets are a named weak point, and it makes the gun and low passes useful. Touches `groundTypes` (a `path` like the `dart` rails), `combat.ts runGround`, `ground.ts`, `Stage`.
2. **Ships** (medium-large): a fleet on the sea with AA rings and weak spots, reusing the flagship's parts-on-a-hull idea (`boss.ts` `mount`). Low approach under radar already works.
3. **Partial success** (small). "Station survived 66%" or "8 of 10 trucks" changes score and rank instead of failing. Touches `missions.ts` rank and `world.ts`.
4. **If you ever escort** (medium): one tough friendly (a damaged bomber), a fixed route, a finite set of named attacker groups, a clear marker on whoever is firing at it, ROOK's cover order pointed at it, missiles aimed at it can be shot or decoyed. Avoid: endless spawns, instant fail.
5. **One mid-mission event per mission** (small each): weather closes in and locks shorten; a SAM wakes up behind you; friendly jets arrive. Our stages already allow new spawns; extend `Stage` with a rule change. [J]
6. **Side objective with a choice** (small): an optional fuel dump or a runway with jets taking off (kill them on the ground or fight them later). The choice gives replay value. [J]
7. Keep hard timers off the main path; use the par-time bonus you already have.

## 4. Progress and replay value

### Findings

- **Zero's Ace Style.** How you treat optional neutral targets (fleeing or damaged enemies, civilian facilities) sets a gauge: Mercenary (kill everything: most money, toughest aces), Soldier, Knight (spare: gentlest). It changes which ace squadron you face, plane unlocks, how people talk about you, the framing interviews and a paint. [READ] [Acepedia](https://acecombat.wiki.gg/wiki/Ace_Combat_Zero:_The_Belkan_War)
- **AC7 aircraft tree.** Bought with points; some players and reviewers call it grind, others enjoy optional ace-hunting and medals as replay with no grind. [SUM] [PC Gamer](https://pcgamer.com/ace-combat-7-skies-unknown-review), [r/patientgamers](https://lr.ggtyler.dev/r/patientgamers/comments/1fdrswl/just_finished_ace_combat_7_its_fun_but_not), [Penny Arcade forum](https://forums.penny-arcade.com/discussion/comment/40820907)
- **Project Wingman Conquest.** 43 missions on one life, start with weak jets, take territory, hire pilots and support airships, every mission ends with an enemy ace squadron, alert level raises difficulty. Death keeps only prestige and planes already bought. [READ] [Wikipedia](https://en.wikipedia.org/wiki/Project_Wingman). Widely praised, the thing that lifts it over its own campaign. [SUM] [COGConnected](https://cogconnected.com/review/project-wingman-review/)
- **Design argument:** unlocks should add *options*, not raw strength, so difficulty stays honest; risk is that unlocks feel hollow or good ones are locked too long. Other games (Hades) do the opposite and work; pick one. [READ] [design note](https://saschb2b.github.io/game-mechanics/concepts/meta-as-variety-not-power)

Not found: hard data on grind, or player complaints about Conquest itself.

### Disagreements
Grind: necessary evil vs good reason to replay. Power unlocks vs options only.

### For our game
We have ranks, 3 jets, paints and rival paints. Stay with options, not power.

1. **Medals with a reward** (small). 3 per mission, shown in the briefing: "no flares used", "gun kill on an ace", "whole base from under 130 m". Each unlocks a paint, a missile type or a jet variant. Why: reuses finished missions and teaches skills. Same mechanism as `Rival.earned` in `missions.ts`; save like `jet-rivals`.
2. **A reputation that the game notices** (medium). A light Ace Style: count optional targets (retreating, smoking enemy jets) spared or destroyed. It changes which rival shows up and what radio says. No branching maps needed. Touches `combat.ts` (a "fleeing" state), `missions.ts`, radio.
3. **A short "Campaign Run" replacing or beside endless waves** (large). 6-8 sorties, one life, pick the next of two targets on a map, pick one of three perks (extra flare, faster lock, second wingman), an ace at the end of each. Everything it needs exists: stages, regions, waves, ground sites. It is the best value from content already built. [J]
4. **Unlock the current three jets and missiles gently** only if it stays under an hour; no currency, no tree. [J]

## 5. Story and radio on a tiny budget

### Findings

- AC4 told its story with narrated still drawings (cheaper than animation) and radio; enemies admiring you and friends cheering build the legend of one pilot. [READ] [Skyward](https://www.skywardfm.com/post/ace-combat-04-a-modern-day-retrospective)
- AC8: radio gives orders, comments and story at once; troops you answer may return later; small choices about a wingman make you care; yes/no replies with a silent hero. [READ] [PlayStation Blog](https://blog.playstation.com/2026/09/25/how-ace-combat-8-wings-of-theve-uses-first-person-to-tell-a-more-personal-story/) (marketing)
- Complaints: overlapping lines are hard to follow [READ] [iXBT](https://ixbt.games/en/reviews/2026/10/07/440751-obzor-ace-combat-8-wings-of-theve-bolse-cem-call-of-duty-na-samoletax.html); in Project Wingman one reviewer treats chatter as mere ambience [READ] [PC Gamer](https://pcgamer.com/project-wingman-review); AC5 chatter can grate and AC8's melodrama splits reviewers [SUM, from earlier RESEARCH.md].
- Valve's line-picking: each line has conditions; the most specific matching line wins, general ones are the fallback; chatter breaks off when danger arrives. [READ] [Emily Short on Ruskin's GDC 2012 talk](https://emshort.blog/2012/03/16/gdc-2012-talk-on-dynamic-dialogue/), [slides](https://cdn.fastly.steamstatic.com/apps/valve/2012/GDC2012_Ruskin_Elan_DynamicDialog.pdf) (slides not read)

Not found: designer guidance specific to flight-game radio, or on subtitle readability while flying.

### Disagreements
Busy overlapping radio: atmosphere (same iXBT reviewer) vs hard to follow.

### For our game
**In our code** [READ source]: `hud.ts` draws every radio line as `ROOK: ...`, including briefing-style lines ("There it is...", rival introductions). Lines show for 3 s.

1. **Several speakers, text only** (small). ROOK, a controller (TOWER), and the named rival, each with a colour and short radio blip. Why: cheapest possible cast, and lets enemies talk about you. Touches the `radio` event in `world.ts`, `hud.ts` line ~356.
2. **Line variants and priority** (small). 3-4 wordings per event, never repeat the last, warnings cut in over flavour, longer lines stay longer. Touches `World.radio`.
3. **Memory across missions** (small-medium): rivals remember ("You again"), the controller mentions whether the station was damaged last mission, ROOK reacts to your medals. Save flags next to `jet-rivals`.
4. **A throughline in five briefings** (small): one enemy voice who grows from dismissive to afraid across the missions, ending at VULTURE/NEEDLE. No cutscenes. [J]
5. Keep warnings ("Missile on you, break!") unchanged and consistent: they are information, not story. [J]
6. **Found while checking** (small, likely a bug) [READ source]: `World.radio` in `world.ts` returns early when ROOK is dead, and mission lines, station warnings and "Missile on you, break!" all go through it. While ROOK is down they are all silent. Giving speakers their own names (item 1) fixes this too.

## Ranked shortlist
1. Let enemies follow you low (section 2, item 1).
2. A moving convoy mission (section 3, item 1).
3. Medals that unlock options (section 4, item 1).
4. Pair tactics plus rivals with announced phases (section 2, items 2 and 4).
5. Several radio speakers with priority, and the silent-radio fix (section 5, items 1, 2, 6).

Later, bigger: a one-life "Campaign Run" mode (section 4, item 3).

Weakest evidence: AC6 missions (nothing found), individual AC5 and Zero missions (summaries only), jet enemy AI and boss design (no talks or papers found), convoy/ship missions and mid-mission events (no player opinion found), grind.
