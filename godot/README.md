# Leviathan Skies in Godot

The game, made in [Godot 4.8](https://godotengine.org) with C#. So far there are three missions: First Light (a dogfight), Market Day (an escort) and The Drover (a leviathan).

**Play it on Windows:** download the [launcher](https://github.com/rimRasen/leviathan-skies/releases/download/godot-latest/LeviathanSkies-Launcher.exe) once and start it. It installs the game, starts it, and patches it whenever there is something new. Every change to `godot/` on main is published this way. How it works: [`launcher/`](../launcher/README.md).

**Work on it:** install [Godot 4.8, the .NET version](https://godotengine.org/download), and the [.NET 10 SDK](https://dotnet.microsoft.com/download), then open this folder in Godot and press F5.

## Layout

- `sim/` the rules: flight, weapons, enemy pilots, the leviathan, missions. Plain C#, knows nothing of Godot, double precision, 120 steps a second. The same orders always give the same battle.
- `data/` numbers, missions, leviathans and radio lines.
- `game/` everything you see, hear and press. It reads the world and listens to its events, and never changes it. `Main.cs` ties it together.
- `shaders/` land, sky, clouds, smoke.
- `tests/` checks of the rules: `cd tests && dotnet run -c Release`. `golden.json` was recorded from the old browser version (removed, see the [main README](../README.md)); whole battles must come out the same. It can no longer be recorded there, so when a rule changes on purpose, record the new numbers from the C# rules.

## Rules that keep the bigger game possible

- Players are a list (`World.Seats`), for co-op flights of 2 to 4 friends. `World.Step` takes one set of orders for each.
- A battle can be copied whole (`Snapshot.Copy`) and carries on exactly as the original would.
- Missions are made of stages with goals that can be combined (`Destroy`, `Reach`, `BringHome`, `AnyOf`). A leviathan is optional, and so is a convoy.
- Everyone in a battle has a side: players, enemies, or neither. An `Unknown` aircraft can belong to any of them until a player has seen it from near. Use `Combat.FoesOf` to ask whom somebody may aim at.
- Trucks and cars drive on a `Road`, which is part of the map. `Convoy` holds the trucks and their orders.
- To add a mission: write it in `data/Missions.cs` and put it in `Mission.All`. The start screen, the records and the checkpoints follow from that.
- The scene is drawn round a movable origin (`Space`), so the map can grow.
- Every control has a name (`Keys`), and the display's colours are in one place (`Palette`).

## Light and air

- `Look.cs` holds the six skies as plain numbers, and any two can be mixed (`Heavens.Turn` changes the sky during a mission). A mission names its own (`Sky` in `data/Missions.cs`); the player can choose another on the start screen.
- `CloudPass.cs` draws clouds, haze, sunbeams and curtains of rain between the solid scene and everything see-through, in three steps: `cloud_march` at half size, `cloud_settle` blends with the frame before, `cloud_lay` puts them over the scene. The clouds are the balls in `sim/Clouds.cs`, because they decide what hides you.
- Haze is written twice, in `air.gdshaderinc` and `air.glslinc`. Change both together.
- See-through things multiply their strength by `past_cloud`, or they show through clouds in front of them.
- `Weather.cs`: rain, water on the glass and lightning. Only for show; the rules know nothing of it. Turning off "Bright flashes" in Settings dims the lightning.
- `Marks.cs`: scorched ground (decals, on layer 1 only) and places that go on burning. Smoke is on layer 2, so soot is never painted onto it.
- Smoke that should rise needs a low `slow` in `Puffs.Add`, or it stops and piles up into a black dome.
- `LandColours.cs` holds every colour of the ground, by region. Restyle the land there. The close-up pictures (`assets/meadow`, `rock`, `scree`, `sand`) are made from CC0 photographs by `art/photos.py` and only add grain. Import them as VRAM compressed, not high quality: BC7 is so slow without a graphics card that the automatic checks would time out.
- `sea.gdshader`: waves too small to see turn into roughness; foam follows the depth in `LandMap.Height`. `hull.gdshader`: painted plates, rust and soot over the model's own pictures.
- A leviathan's shadow on the land is worked out in `land_light.gdshaderinc`, so it reaches any distance.
- Anything handed to `RenderingDevice` goes through `Card.cs`, which keeps it alive during the call. Without that the game crashes now and then in release builds.
- When the graphics card can't hold 60, the game first draws at a lower sharpness (`ease` in `Main.cs`), then steps the graphics level down unless the player picked it.
- F3 shows the speed. Settings > Speed test flies through five heavy scenes and saves `speed-test.txt` in the game's user folder. `-- speed` does the same and quits; `SPEED=2` measures each for 2 seconds.
- Why it looks the way it does, and what other games do: [`research/graphics.md`](../research/graphics.md).

## Checking without a player

Arguments after `--`: `photos=side,tunnel,chase@40,town+night,frost,menu,cloud,incloud,beams,bolt,bombs@22,sea,coast,plain,autumn,snow,desert,ash` saves pictures in the folder named by `OUT`; `tryout` (with `mission=market-day` for another mission) presses real keys through the start screen, a flight, pause and restart. Without a graphics card, set `FAST=1`.
