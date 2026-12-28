using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using Leviathan.Patching;

namespace Leviathan.Launcher
{
    /// <summary>The installed game: the updater, and the launcher's own copy and shortcuts.</summary>
    sealed class Game
    {
        readonly string home;
        readonly Updater updater;

        public Game(string home, string from)
        {
            this.home = home;
            updater = new Updater(home, from);
        }

        public Action<string, double> Report { set => updater.Report = value; }
        public string Version => updater.Installed?.Name;
        /// <summary>Why the installed version could not be brought up to date, if it couldn't.</summary>
        public Exception Problem { get; private set; }

        /// <summary>Throws only if there is no game to play afterwards.</summary>
        public void Update()
        {
            Problem = null;
            try
            {
                var newest = updater.Newest();
                if (!updater.UpToDate(newest)) updater.Install(newest);
                try { SettleIn(newest); }
                catch (Exception e) { Log(home, e); } // The game can be played all the same.
            }
            catch (Exception e) when (updater.Installed != null)
            {
                Log(home, e);
                Problem = e;
            }
        }

        public Process Start() => Process.Start(new ProcessStartInfo(updater.GameExe) { WorkingDirectory = Path.GetDirectoryName(updater.GameExe), UseShellExecute = false });

        /// <summary>Keeps a launcher beside the game, so that the downloaded one can be thrown away. The first time, adds shortcuts to it.</summary>
        void SettleIn(Manifest newest)
        {
            var running = Assembly.GetExecutingAssembly().Location;
            var installed = Path.Combine(home, "Leviathan Skies.exe");
            var firstTime = !File.Exists(installed);
            if (firstTime) Updater.Replace(installed, File.ReadAllBytes(running));
            updater.UpdateLauncher(newest, installed, running);
            if (!firstTime) return;
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            foreach (var place in new[] { Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.Programs })
            {
                var shortcut = shell.CreateShortcut(Path.Combine(Environment.GetFolderPath(place), "Leviathan Skies.lnk"));
                shortcut.TargetPath = installed;
                shortcut.WorkingDirectory = home;
                shortcut.Save();
            }
        }

        public static void Log(string home, Exception e)
        {
            try
            {
                Directory.CreateDirectory(home);
                File.WriteAllText(Path.Combine(home, "launcher.log"), DateTime.Now.ToString("s") + Environment.NewLine + e);
            }
            catch (Exception x) when (x is IOException || x is UnauthorizedAccessException) { }
        }
    }
}
