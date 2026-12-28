# The Windows launcher

A small program that players download once. Each time it starts, it looks for a new version of the [Godot game](../godot/README.md), downloads only the parts that changed, and starts the game.

- `app/` the program: one window. It uses .NET Framework 4.8, which is part of Windows 10 and 11, so it is a single file of under 200 kB.
- `core/` installing and patching, without a window.
- `pack/` run when the game is built. It cuts the game's files into pieces of about 80 kB and writes `game.manifest` (which pieces make up which file) and `game-….pack` (the pieces, compressed).
- `tests/` run with `cd tests && dotnet run -c Release`. On Windows, [the workflow](../.github/workflows/godot.yml) also runs the real launcher with the real game.

## Good to know

- The game lives in `%LocalAppData%\Leviathan Skies`. To uninstall, delete that folder and the shortcuts on the desktop and in the Start menu. The last error is in `launcher.log` there.
- A new version is put together beside the old one and only takes its place when complete. A download that was cut short carries on the next time. Without a connection, the installed version can still be played.
- Launchers update themselves too, but old ones stay around. Keep the names in the release and the format of the manifest as they are, or players will have to download the launcher again.
- The launcher isn't signed, so Windows may warn about it the first time. Getting rid of that needs a code signing certificate.
