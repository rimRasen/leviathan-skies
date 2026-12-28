using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using Leviathan.Patching;
using Leviathan.Patching.Tests;

// Checks installing and patching with a made-up game. On Windows it can also check the real thing, with three more arguments:
// the launcher, the folder made by Pack, and the build that was packed.
var root = Path.Combine(Path.GetTempPath(), "launcher-tests-" + Guid.NewGuid().ToString("N"));
var failed = 0;
void Check(string what, bool good)
{
    Console.WriteLine((good ? "ok    " : "WRONG ") + what);
    if (!good) failed++;
}
string At(params string[] parts) => Path.Combine([root, .. parts]);
void Put(string path, byte[] bytes)
{
    Directory.CreateDirectory(Path.GetDirectoryName(path)!);
    File.WriteAllBytes(path, bytes);
}
bool Same(string a, string b)
{
    string[] List(string folder) => Directory.GetFiles(folder, "*", SearchOption.AllDirectories).Select(f => Path.GetRelativePath(folder, f)).Order().ToArray();
    return List(a).SequenceEqual(List(b)) && List(a).All(f => File.ReadAllBytes(Path.Combine(a, f)).AsSpan().SequenceEqual(File.ReadAllBytes(Path.Combine(b, f))));
}

// Version one: a big file, a small one, an empty one, and one that compresses well. Version two puts something in the middle of
// the big file, which moves everything after it, and adds and removes a file.
var dice = new Random(1);
var big = new byte[12_000_000];
dice.NextBytes(big);
var extra = new byte[1001];
dice.NextBytes(extra);
Put(At("one", "game.exe"), big);
Put(At("one", "data", "small.dll"), [1, 2, 3]);
Put(At("one", "data", "empty.txt"), []);
Put(At("one", "data", "zeros.bin"), new byte[1_000_000]);
Put(At("two", "game.exe"), [.. big[..5_000_000], .. extra, .. big[5_000_000..]]);
Put(At("two", "data", "small.dll"), [1, 2, 3]);
Put(At("two", "data", "zeros.bin"), new byte[1_000_000]);
Put(At("two", "data", "new.txt"), [4, 5]);
var launcher = args.Length > 0 ? Path.GetFullPath(args[0]) : At("launcher.exe");
if (args.Length == 0) Put(launcher, [9, 9, 9]);
var web = At("web");
void Publish(string version) => Packer.Pack(At(version), "game.exe", launcher, web, version, "Version " + version);
Updater Open(Server from, string home) => new(At(home), from.Address);
bool Throws(Action act)
{
    try { act(); return false; }
    catch (IOException) { return true; }
}

using (var server = new Server(web))
{
    Publish("one");
    File.Copy(launcher, Path.Combine(web, Updater.LauncherName));
    var u = Open(server, "home");
    Check("nothing is installed at first", u.Installed == null);
    u.Install(u.Newest());
    var full = u.Downloaded;
    Check("a first install gives the same files", Same(At("one"), At("home", "game", "one")));
    Check("data that compresses well is sent small", full < 12_100_000);
    Check("the installed version is known after a restart", Open(server, "home") is var again && again.UpToDate(again.Newest()) && File.Exists(again.GameExe));

    Publish("two");
    u = Open(server, "home");
    Check("a new version is noticed", !u.UpToDate(u.Newest()));
    u.Install(u.Newest());
    Check("a patch gives the same files", Same(At("two"), At("home", "game", "two")));
    Check($"a patch downloads little ({u.Downloaded / 1000} kB of {full / 1000})", u.Downloaded is > 0 and < 600_000);
    Check("the old version is removed", !Directory.Exists(At("home", "game", "one")));

    File.Delete(At("home", "game", "two", "data", "new.txt"));
    using (var cut = File.OpenWrite(At("home", "game", "two", "game.exe"))) cut.SetLength(6_000_000);
    u = Open(server, "home");
    Check("missing and cut files are noticed", !u.UpToDate(u.Newest()));
    u.Install(u.Newest());
    Check("they are repaired", Same(At("two"), At("home", "game", "two")) && u.Downloaded < 7_500_000);

    server.BreakOff = 2;
    server.Damage = 1;
    u = Open(server, "bad-line");
    u.Install(u.Newest());
    Check("a bad connection is survived", Same(At("two"), At("bad-line", "game", "two")));

    // Stopped halfway through an update from "two" to a version that shares nothing with it.
    dice.NextBytes(big);
    Put(At("three", "game.exe"), big);
    Publish("three");
    server.Sent = 0;
    server.StopAfter = 6_000_000;
    u = Open(server, "home");
    Check("a server that stops ends the update", Throws(() => u.Install(u.Newest())));
    u = Open(server, "home");
    Check("the installed version still works then", u.Installed?.Id == "two" && Same(At("two"), At("home", "game", "two")));
    server.StopAfter = long.MaxValue;
    u.Install(u.Newest());
    Check("the next try carries on from there", Same(At("three"), At("home", "game", "three")) && u.Downloaded < 6_600_000);

    if (args.Length == 0)
    {
        u.UpdateLauncher(u.Newest(), At("home", "Leviathan Skies.exe"), At("nowhere.exe"));
        Check("the launcher is fetched", File.ReadAllBytes(At("home", "Leviathan Skies.exe")).SequenceEqual(File.ReadAllBytes(launcher)));
        Put(At("home", "Leviathan Skies.exe"), [1]);
        u.UpdateLauncher(u.Newest(), At("home", "Leviathan Skies.exe"), At("nowhere.exe"));
        Check("an old launcher is replaced", new FileInfo(At("home", "Leviathan Skies.exe")).Length == new FileInfo(launcher).Length);
    }
    else
    {
        int Launch(string from)
        {
            using var p = Process.Start(new ProcessStartInfo(launcher, ["--quiet", "--home", At("real"), "--from", from]) { UseShellExecute = false })!;
            p.WaitForExit();
            if (File.Exists(At("real", "launcher.log"))) Console.WriteLine(File.ReadAllText(At("real", "launcher.log")));
            File.Delete(At("real", "launcher.log"));
            return p.ExitCode;
        }
        Publish("one");
        Check("launcher: installs", Launch(server.Address) == 0 && Same(At("one"), At("real", "game", "one")));
        Check("launcher: keeps a copy of itself", File.ReadAllBytes(At("real", "Leviathan Skies.exe")).SequenceEqual(File.ReadAllBytes(launcher)));
        Check("launcher: makes a desktop shortcut", File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Leviathan Skies.lnk")));
        Publish("two");
        server.Sent = 0;
        Check("launcher: patches", Launch(server.Address) == 0 && Same(At("two"), At("real", "game", "two")) && server.Sent < 600_000);
        Put(At("real", "Leviathan Skies.exe"), [1]);
        Check("launcher: replaces an old launcher", Launch(server.Address) == 0 && new FileInfo(At("real", "Leviathan Skies.exe")).Length == new FileInfo(launcher).Length);
        Check("launcher: without a connection the game stays", Launch("http://nothing.invalid/") == 1 && Same(At("two"), At("real", "game", "two")));
    }
}
if (args.Length > 2)
    using (var server = new Server(args[1]))
    {
        using var p = Process.Start(new ProcessStartInfo(launcher, ["--quiet", "--home", At("game"), "--from", server.Address]) { UseShellExecute = false })!;
        p.WaitForExit();
        Check("launcher: installs the real game", p.ExitCode == 0 && Same(args[2], Directory.GetDirectories(At("game", "game")).Single()));
    }
Check("without a server, asking for news fails", Throws(() => new Updater(At("home"), "http://nothing.invalid/").Newest()));
Directory.Delete(root, true);
Console.WriteLine(failed == 0 ? "All good." : failed + " wrong.");
return failed == 0 ? 0 : 1;
