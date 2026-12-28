# Leviathan Skies in Godot

The game is moving from the browser to [Godot 4.8](https://godotengine.org) with C#. So far there are three missions: First Light (a dogfight), Market Day (an escort) and The Drover (a leviathan).

**Play it on Windows:** download the [launcher](https://github.com/rimRasen/leviathan-skies/releases/download/godot-latest/LeviathanSkies-Launcher.exe) once and start it. It installs the game, starts it, and patches it whenever there is something new. Every change to `godot/` on main is published this way. How it works: [`launcher/`](../launcher/README.md).

**Work on it:** install [Godot 4.8, the .NET version](https://godotengine.org/download), and the [.NET 10 SDK](https://dotnet.microsoft.com/download), then open this folder in Godot and press F5.

## Layout

- `sim/` the rules: flight, weapons, enemy pilots, the leviathan, missions. Plain C#, knows nothing of Godot, double precision, 120 steps a second. The same orders always give the same battle.
- `data/` numbers, missions, leviathans and radio lines.
- `game/` everything you see, hear and press. It reads the world and listens to its events, and never changes it. `Main.cs` ties it together.
- `shaders/` land, sky, clouds, smoke.
- `tests/` checks of the rules: `cd tests && dotnet run -c Release`. `golden.json` was recorded from the browser version by `golden.ts`; whole battles must come out the same.

## Rules that keep the bigger game possible

- Players are a list (`World.Seats`), for co-op flights of 2 to 4 friends. `World.Step` takes one set of orders for each.
- A battle can be copied whole (`Snapshot.Copy`) and carries on exactly as the original would.
- Missions are made of stages with goals that can be combined (`Destroy`, `Reach`, `BringHome`, `AnyOf`). A leviathan is optional, and so is a convoy.
- Everyone in a battle has a side: players, enemies, or neither. An `Unknown` aircraft can belong to any of them until a player has seen it from near. Use `Combat.FoesOf` to ask whom somebody may aim at.
- Trucks and cars drive on a `Road`, which is part of the map. `Convoy` holds the trucks and their orders.
- To add a mission: write it in `data/Missions.cs` and put it in `Mission.All`. The start screen, the records and the checkpoints follow from that.
- The scene is drawn round a movable origin (`Space`), so the map can grow.
- Every control has a name (`Keys`), and the display's colours are in one place (`Palette`).

## Checking without a player

Arguments after `--`: `photos=side,tunnel,chase@40,town,frost,menu` saves pictures in the folder named by `OUT`; `tryout` (with `mission=market-day` for another mission) presses real keys through the start screen, a flight, pause and restart. Without a graphics card, set `FAST=1`.
