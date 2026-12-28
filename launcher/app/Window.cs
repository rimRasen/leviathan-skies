using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Leviathan.Launcher
{
    /// <summary>One picture with a line of text and a bar. Buttons appear only when something went wrong.</summary>
    sealed class Window : Form
    {
        readonly string home, from;
        readonly Image background;
        readonly Button again, play;
        readonly float scale;
        Game game;
        string text = "", version = "";
        double share = -1;

        public Window(string home, string from)
        {
            this.home = home;
            this.from = from;
            using (var screen = CreateGraphics()) scale = screen.DpiX / 96;
            background = Image.FromStream(Assembly.GetExecutingAssembly().GetManifestResourceStream("background.jpg"));
            Text = "Leviathan Skies";
            Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
            Font = new Font("Segoe UI", 11 * 96 / 72f * scale, GraphicsUnit.Pixel);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(At(720), At(405));
            DoubleBuffered = true;
            again = AddButton("Try again", 540, () => Run());
            play = AddButton("Play anyway", 392, () => Play());
            Shown += (s, e) => Run();
        }

        int At(double x) => (int)Math.Round(x * scale);

        Button AddButton(string label, int x, Action click)
        {
            var button = new Button
            {
                Text = label, Visible = false, FlatStyle = FlatStyle.Flat, ForeColor = Color.White, BackColor = Color.FromArgb(38, 58, 74),
                Bounds = new Rectangle(At(x), At(358), At(148), At(34)),
            };
            button.FlatAppearance.BorderSize = 0;
            button.Click += (s, e) => click();
            Controls.Add(button);
            return button;
        }

        void Say(string what, double howFar)
        {
            if (InvokeRequired)
            {
                try { BeginInvoke((Action)(() => Say(what, howFar))); }
                catch (InvalidOperationException) { } // The window was just closed.
                return;
            }
            text = what;
            share = howFar;
            Invalidate();
        }

        async void Run()
        {
            again.Visible = play.Visible = false;
            try
            {
                await Task.Run(() =>
                {
                    game = new Game(home, from) { Report = Say };
                    version = game.Version ?? "";
                    game.Update();
                    version = game.Version;
                });
            }
            catch (Exception e)
            {
                Game.Log(home, e);
                Say("Could not install the game. " + e.Message, -1);
                again.Visible = true;
                return;
            }
            if (game.Problem == null)
            {
                Play();
                return;
            }
            Say("Could not update. " + game.Problem.Message, -1);
            again.Visible = play.Visible = true;
        }

        async void Play()
        {
            again.Visible = play.Visible = false;
            Say("Starting the game", 1);
            try
            {
                // Stay until the game shows its own window.
                await Task.Run(() =>
                {
                    using (var running = game.Start())
                        for (var i = 0; i < 100 && !running.HasExited && running.MainWindowHandle == IntPtr.Zero; i++)
                        {
                            System.Threading.Thread.Sleep(100);
                            running.Refresh();
                        }
                });
                Close();
            }
            catch (Exception e)
            {
                Game.Log(home, e);
                Say("Could not start the game. " + e.Message, -1);
                again.Visible = true;
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.DrawImage(background, ClientRectangle);
            var line = new Rectangle(At(32), At(319), At(656), At(38));
            TextRenderer.DrawText(g, text, Font, line, Color.White, TextFormatFlags.Left | TextFormatFlags.WordBreak | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPadding);
            if (again.Visible) return;
            TextRenderer.DrawText(g, version, Font, new Rectangle(At(32), At(368), At(656), At(24)), Color.FromArgb(150, 170, 185), TextFormatFlags.Left | TextFormatFlags.NoPadding);
            using (var empty = new SolidBrush(Color.FromArgb(38, 58, 74))) g.FillRectangle(empty, At(32), At(350), At(656), At(6));
            if (share > 0)
                using (var full = new SolidBrush(Color.FromArgb(255, 122, 60))) g.FillRectangle(full, At(32), At(350), (int)(At(656) * Math.Min(1, share)), At(6));
        }
    }
}
