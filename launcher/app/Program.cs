using System;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using Leviathan.Patching;

namespace Leviathan.Launcher
{
    static class Program
    {
        /// <summary>
        /// Without arguments: updates the game and starts it. For tests: --home folder, --from address,
        /// and --quiet to update without a window or starting anything. The exit code is then 0 if the update worked.
        /// </summary>
        [STAThread]
        static int Main(string[] args)
        {
            string home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Leviathan Skies");
            string from = "https://github.com/rimRasen/leviathan-skies/releases/download/godot-latest";
            var quiet = false;
            for (var i = 0; i < args.Length; i++)
            {
                if (args[i] == "--quiet") quiet = true;
                else if (args[i] == "--home" && i + 1 < args.Length) home = Path.GetFullPath(args[++i]);
                else if (args[i] == "--from" && i + 1 < args.Length) from = args[++i];
            }

            // Two launchers at once would write the same files.
            using (new Mutex(true, "LeviathanSkiesLauncher", out var first))
            {
                if (!first) return 0;
                if (quiet)
                {
                    try
                    {
                        var game = new Game(home, from);
                        game.Update();
                        return game.Problem == null ? 0 : 1;
                    }
                    catch (Exception e)
                    {
                        Game.Log(home, e);
                        return 1;
                    }
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new Window(home, from));
                return 0;
            }
        }
    }
}
