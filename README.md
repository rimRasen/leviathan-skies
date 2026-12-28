# Leviathan Skies (working title)

An arcade jet combat game for Windows, made in [Godot 4.8](https://godotengine.org) with C#. Three missions so far: a dogfight, an escort and the Drover, a flying carrier the size of a town.

**Play it:** download the [launcher](https://github.com/rimRasen/leviathan-skies/releases/download/godot-latest/LeviathanSkies-Launcher.exe) once and start it. It installs the game, starts it, and patches it from then on.

It is an unfinished hobby project in the spirit of the Ace Combat games. It is not affiliated with or endorsed by Bandai Namco, and uses none of their material.

## What is where

- [`godot/`](godot/README.md) the game: how to open it, how it is laid out, how to test it.
- [`launcher/`](launcher/README.md) the program that installs and patches it. Every change to `godot/` or `launcher/` on main reaches players through it.
- `art/` scripts that make the models and some of the pictures, in Blender's Python package (`pip install bpy==5.3.1`, Python 3.13; then for example `python art/jets.py`). They save straight into `godot/assets/` when the game already uses the file.
- `art/models/` finished models the Godot game doesn't use yet: WHITEOUT, PLOUGH, the flagship, the cockpit, rocks, landmarks, the LANCER jet and the cruise missile. Kept out of `godot/` so that players don't download them. To use one, move it to `godot/assets/`.
- [NEXT.md](NEXT.md) ideas for what comes next, [RESEARCH.md](RESEARCH.md) and `research/` what they rest on.

## The old browser version

The game began in the browser, with Three.js and TypeScript. That version was removed on 28 December 2026. Commit [`0352048`](https://github.com/rimRasen/leviathan-skies/tree/0352048) is the last one that has it, with a long README on how everything worked. Look there when bringing over what Godot doesn't have yet: the leviathans WHITEOUT and PLOUGH, the flagship, the other missions, endless waves, ring training, the cockpit view, bridges and landmarks. To run it:

```
git worktree add ../leviathan-skies-browser 0352048
cd ../leviathan-skies-browser && npm install && npm run dev
```

Paths in the notes that start with `src/`, `tests/` or `public/` mean files in that commit.
