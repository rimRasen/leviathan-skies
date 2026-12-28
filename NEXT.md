# What to improve next

Written 2026-12-26 from two research reports: `research/combat-and-missions.md` and `research/feel-and-tech.md` (findings, links, where sources disagree). Nothing here had been built then; finished items say so. The order is my judgement: what the player has complained about first, then visible gain for the work.

## Do first
1. **Built: warnings no longer go silent when ROOK is down.** A second speaker, COMMAND, says them while the wingman is out (`World.radio` in `src/sim/world.ts`); lines about ROOK itself stay ROOK's. Still open from the design: varied lines, priorities (one important line can still replace another on screen), and a queue before recorded voices.
2. **Built: enemies chase you low.** JACKALs and ACEs (and most rivals) follow you down and steer round hills (`src/sim/lowfly.ts`). Measured with the real pilot against a player on rails, JACKAL, before and after: within 1.5 km of you in the canyon 63% then 88% of the time, in rough country 50% then 72%; crashes in rough country 2 then 3 of 64 runs. Lowering the floor alone did less and crashed more. Tried and dropped: following your trail of past positions, and matching your speed. KITEs, and everyone on Cadet, still stay up, so low flying remains a way out there (my choice, not yet confirmed by the player). Not yet fun-tested. BOLTs keep their height, but now check that they can still pull out of a dive (`pullOut`): crashes against a low player went from 40 to 1 in 176 runs. In the canyon they also fire about half as often as before.
3. **Comfort settings.** Done 2026-12-28: camera shake, widening view and flashes are in Settings, and start calmer if the system asks for reduced motion. Still open from the design: base field of view, air streaks, pause on hits, display colour and size (`research/design-feel.md`, part 3).
4. **A moving convoy to strike.** Medium. First target that drives. A visible arrival deadline; what gets through costs points instead of failing the mission. Ships later. No rings in combat. A 9.8 km route through the Red Waste is worked out. Traps: `place()` would teleport vehicles when the player restarts, `prevPos` must follow them or hits miss, and the mission must go last in the list, because the saved paint is a position in a list built from the missions.

Designs for 1, 2, 4 and 5: `research/design-combat.md`.

## New from the appeal research (see `research/appeal-and-loop.md`)
Our weakest loop is the choice of what to do next inside a fight. Try optional, dangerous, well-paid targets in one existing mission before building the convoy. My recommendation; the player has not agreed to it yet.

## Then
5. **Pair tactics, called out on the radio.** Medium. One baits while the other comes round; rivals get two or three phases and can always be hurt. Every number in this design is a guess until played.
6. **Speed cues near the camera.** Small to medium. Air streaks exist already but are probably too faint at normal speed, so tune those; new are a burst when entering cloud, wind noise and spray low over water. Design: `research/design-feel.md`.
7. **Radio voices, and muffled sound in cloud.** Medium. Recorded in advance, several speakers, varied lines.
8. **Ribbon missile trails and better explosions.** Medium. Take a screenshot first: the trails are probably dotted, but nobody has looked.
9. **Medals that unlock options, not strength.** Small. Reuses the check that brings out rivals.

Designs for 6, 7, 8 and gamepad controls are in `research/design-feel.md`. Their looks, sounds and frame costs are guesses until built. Downloading a voice tool or explosion pictures needs the player's go-ahead.

## Bigger, later
- A one-life campaign run made from the existing stages, like Project Wingman's Conquest mode.
- Smaller downloads: the hosted game is 20 MB, 17 MB of it models. It is on GitHub Pages now; itch.io is still possible and needs the player's go-ahead.

## Decided against, for now
- WebGPU: still experimental in Three.js, and our shaders would need rewriting.
- The takram cloud package: built for a globe and other effects code; its clouds would not match the ones that hide you.

## Weak evidence: test instead of trusting
- Little or nothing found on: jet enemy AI from developers, convoy and ship missions, kill cameras, how Ace Combat tunes shake or engine sound, real cost of volumetric clouds in a browser.
- Sources disagree on escort missions and time limits. A few forum posts are not proof of what most players want.
- Never tested: weak graphics cards, phones, a real gamepad.

## Questions for the player
- Trainees are still easy to escape by flying low: right? Should a convoy ever fail the mission, or only cost points? How hard should rivals be? How chatty should the radio be?
- Last Salvo: exciting, or mostly hitting walls? Do the rivals feel different from each other? Are the training S times too easy?
