using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Every sound is made in code when the game starts, and mixed on two buses: Effects and Music.</summary>
public sealed partial class Sound : Node
{
    private const int Rate = 44100;
    private readonly record struct Clip(float[] Left, float[]? Right, bool Loop);
    private static Dictionary<string, Clip>? clips;

    /// <summary>Slow: call it away from the main thread, before the first Sound is made.</summary>
    public static void Make()
    {
        var o = new Dictionary<string, Clip>(); var jobs = new (string, Func<Clip>)[]
        {
            ("engine", () => Loop(4, (d, n) => { Low(d, n, 380); }, 0.9f)), ("burner", () => Loop(4, (d, n) => Low(d, n, 1500), 0.7f)), ("wind", () => Loop(4, (d, n) => { Low(d, n, 700); High(d, 260); }, 0.9f)),
            ("whine", () => Whine()), ("beat", () => Beat()),
            ("gun", () => Mix(0.12, Burst(2400, 0.06, 0.5f), Burst(260, 0.1, 0.8f))), ("launch", () => Mix(1.3, Burst(3000, 1.1, 0.7f), Burst(300, 0.7, 0.5f))),
            ("near", () => Mix(3, Burst(1100, 1.6, 0.8f), Burst(150, 2.6, 1.1f), Thump(70, 24, 0.7, 0.8f))), ("far", () => Mix(3.2, Burst(420, 1.8, 0.8f), Burst(110, 3, 0.8f))),
            ("flyby", () => Mix(1.2, Swell(2600, 1.1, 0.8f))), ("hurt", () => Mix(0.7, Burst(1500, 0.5, 0.9f), Thump(110, 40, 0.3, 0.7f))),
            ("hit", () => Mix(0.06, Tone(2100, 0.05, 0.3f))), ("missile hit", () => Mix(0.5, Tone(1500, 0.05, 0.3f), Burst(2600, 0.4, 0.7f))), ("kill", () => Mix(1.6, Tone(880, 0.09, 0.3f), Tone(1320, 0.18, 0.3f, 0.09), Burst(500, 1.4, 0.9f))),
            ("radio", () => Mix(0.1, Burst(5000, 0.08, 0.5f))), ("pick", () => Mix(0.05, Tone(980, 0.04, 0.2f))),
            ("alarm", () => Mix(0.08, Tone(1150, 0.07, 0.6f))), ("locked", () => Mix(0.12, Tone(820, 0.11, 0.2f))), ("locking", () => Mix(0.06, Tone(620, 0.05, 0.2f))),
            ("fanfare", () => Mix(2.2, Tone(523, 0.2, 0.2f), Tone(659, 0.2, 0.2f, 0.15), Tone(784, 0.2, 0.2f, 0.3), Tone(1047, 1.3, 0.25f, 0.45))),
            ("doors open", () => Horn(98, 147)), ("doors shut", () => Horn(147, 98)), ("groan", () => Groan()),
        };
        var made = new Clip[jobs.Length]; var music = new Clip[3];
        Parallel.For(0, jobs.Length + 3, i => { if (i < jobs.Length) made[i] = jobs[i].Item2(); else music[i - jobs.Length] = Score(i - jobs.Length); });
        for (int i = 0; i < jobs.Length; i++) o[jobs[i].Item1] = made[i];
        for (int i = 0; i < 3; i++) o[$"music {i}"] = music[i];
        clips = o;
    }

    // ---- Building blocks. Noise is always the same, so every run sounds alike.
    private static float[] Hiss(double seconds, int seed) { var r = new Random(seed); var d = new float[(int)(seconds * Rate)]; for (int i = 0; i < d.Length; i++) d[i] = (float)(r.NextDouble() * 2 - 1); return d; }
    private static void Low(float[] d, int seed, double hz) { double k = 1 - Math.Exp(-6.2832 * hz / Rate), a = 0, b = 0; for (int i = 0; i < d.Length; i++) { a += (d[i] - a) * k; b += (a - b) * k; d[i] = (float)b; } }
    private static void High(float[] d, double hz) { double k = 1 - Math.Exp(-6.2832 * hz / Rate), a = 0; for (int i = 0; i < d.Length; i++) { a += (d[i] - a) * k; d[i] -= (float)a; } }
    /// <summary>Brings the loudest moment to `peak`.</summary>
    private static float[] Level(float[] d, float peak) { float top = 1e-6f; foreach (float v in d) top = Math.Max(top, Math.Abs(v)); for (int i = 0; i < d.Length; i++) d[i] *= peak / top; return d; }
    /// <summary>Noise whose end runs smoothly into its start. Left and right differ, which makes it wide.</summary>
    private static Clip Loop(double seconds, Action<float[], int> shape, float peak)
    {
        float[] One(int seed)
        {
            var d = Hiss(seconds + 0.5, seed); shape(d, seed); int n = (int)(seconds * Rate), extra = d.Length - n; var o = new float[n]; Array.Copy(d, o, n);
            for (int i = 0; i < extra; i++) { float t = (float)i / extra; o[i] = d[i] * Mathf.Sqrt(t) + d[n + i] * Mathf.Sqrt(1 - t); }
            return Level(o, peak);
        }
        return new(One(1), One(2), true);
    }
    /// <summary>Noise that starts bright and turns dull as it fades.</summary>
    private static float[] Burst(double hz, double seconds, float loud)
    {
        var d = Hiss(seconds, (int)hz); double a = 0, b = 0;
        for (int i = 0; i < d.Length; i++) { double t = (double)i / d.Length, k = 1 - Math.Exp(-6.2832 * hz * Math.Pow(0.125, t) / Rate); a += (d[i] - a) * k; b += (a - b) * k; d[i] = (float)(b * Math.Pow(0.001, t)); }
        return Level(d, loud);
    }
    /// <summary>A jet tearing past: it swells, then drops in pitch as it leaves.</summary>
    private static float[] Swell(double hz, double seconds, float loud)
    {
        var d = Hiss(seconds, 9); double a = 0, b = 0;
        for (int i = 0; i < d.Length; i++) { double t = (double)i / d.Length, k = 1 - Math.Exp(-6.2832 * hz * (t < 0.3 ? 1 : Math.Pow(0.1, (t - 0.3) / 0.7)) / Rate); a += (d[i] - a) * k; b += (a - b) * k; d[i] = (float)(b * Math.Min(1, t / 0.25) * Math.Pow(1 - t, 1.6)); }
        return Level(d, loud);
    }
    private static float[] Thump(double from, double to, double seconds, float loud) { var d = new float[(int)(seconds * Rate)]; double p = 0; for (int i = 0; i < d.Length; i++) { double t = (double)i / d.Length; p += from * Math.Pow(to / from, t) / Rate; d[i] = (float)(Math.Sin(p * 6.2832) * Math.Pow(0.004, t)) * loud; } return d; }
    private static float[] Tone(double hz, double seconds, float loud, double wait = 0)
    {
        int lead = (int)(wait * Rate), n = (int)(seconds * Rate); var d = new float[lead + n];
        for (int i = 0; i < n; i++) { double p = i * hz / Rate * 6.2832, t = (double)i / n; d[lead + i] = (float)((Math.Sin(p) + Math.Sin(p * 3) / 3 + Math.Sin(p * 5) / 6) * Math.Min(1, i / 60.0) * Math.Pow(0.01, t)) * loud; }
        return d;
    }
    private static Clip Mix(double seconds, params float[][] parts)
    {
        var o = new float[(int)(seconds * Rate)];
        foreach (var p in parts) for (int i = 0; i < Math.Min(o.Length, p.Length); i++) o[i] += p[i];
        for (int i = 0; i < o.Length; i++) o[i] = MathF.Tanh(o[i]) * Math.Min(1, (o.Length - i) / 200f);
        return new(o, null, false);
    }
    private static double Saw(double p) => 2 * (p - Math.Floor(p)) - 1;
    private static Clip Whine() { var d = new float[Rate]; for (int i = 0; i < Rate; i++) { double t = (double)i / Rate * 6.2832; d[i] = (float)(Math.Sin(t * 800) + 0.5 * Math.Sin(t * 1207) + 0.3 * Math.Sin(t * 1603)) * 0.4f; } return new(d, null, true); }
    private static Clip Beat()
    {
        const int n = Rate * 10; var d = new float[n]; // every note and the sway fit ten seconds exactly
        for (int i = 0; i < n; i++) { double t = (double)i / Rate; d[i] = (float)((Saw(t * 37) * 0.5 + Saw(t * 55.4) * 0.3 + Saw(t * 74.6) * 0.16) * (0.7 + 0.3 * Math.Sin(t * 1.7 * 6.2832))); }
        Low(d, 0, 240); return new(Level(d, 0.9f), null, true);
    }
    private static Clip Horn(double a, double b)
    {
        var d = new float[(int)(2.3 * Rate)];
        foreach (var (hz, wait) in new[] { (a, 0.0), (a * 1.01, 0), (b, 0.65), (b * 1.01, 0.65) }) for (int i = (int)(wait * Rate); i < d.Length; i++) { double t = (double)i / Rate - wait; if (t > 1.6) break; d[i] += (float)(Saw(t * hz) * Math.Min(1, t * 14) * Math.Pow(1 - t / 1.6, 1.3)); }
        Low(d, 0, 900); return new(Level(d, 0.8f), null, false);
    }
    private static Clip Groan()
    {
        var d = new float[(int)(4.6 * Rate)]; var rumble = Burst(160, 4.4, 0.6f);
        foreach (var (from, to, wait) in new[] { (92.0, 31.0, 0.0), (140, 44, 0.5), (61, 25, 1.3) }) { double p = 0; for (int i = (int)(wait * Rate); i < d.Length; i++) { double t = (double)i / Rate - wait; if (t > 2.8) break; p += from * Math.Pow(to / from, t / 2.6) / Rate; d[i] += (float)(Saw(p) * Math.Min(1, t * 8) * (1 - t / 2.8)); } }
        Low(d, 0, 420); High(d, 90); Level(d, 0.7f); for (int i = 0; i < rumble.Length; i++) d[i] += rumble[i];
        return new(Level(d, 0.95f), null, false);
    }

    // ---- Battle music: slow chords, then drums and a driving bass, then a melody. It thickens when a fight gets close.
    private static Clip Score(int layer)
    {
        const double step = 60 / 138.0 / 4; const int steps = 128; int n = (int)(steps * step * Rate); var left = new float[n]; var right = new float[n];
        int[][] chords = [[0, 3, 7, 12], [-4, 0, 3, 8], [3, 7, 10, 15], [-2, 2, 5, 10]]; int[] bass = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1];
        int[][] lead = [[12, 0, 0, 15, 0, 0, 14, 0, 12, 0, 0, 0, 7, 0, 10, 0], [8, 0, 0, 12, 0, 0, 15, 0, 12, 0, 0, 0, 8, 0, 7, 0], [15, 0, 0, 19, 0, 0, 17, 0, 15, 0, 0, 0, 10, 0, 14, 0], [14, 0, 0, 17, 0, 0, 14, 0, 10, 0, 0, 0, 5, 0, 7, 0]];
        static double Hz(int semitone) => 73.42 * Math.Pow(2, semitone / 12.0);
        // Whatever rings past the end carries on at the start.
        void Note(double hz, int at, double length, double loud, double cutoff, double attack, bool square, double pan)
        {
            int from = (int)(at * step * Rate), m = (int)(length * Rate); double a = 0, b = 0, k = 1 - Math.Exp(-6.2832 * cutoff / Rate);
            for (int i = 0; i < m; i++)
            {
                double t = (double)i / Rate, v = square ? (t * hz % 1 < 0.5 ? 1 : -1) : (Saw(t * hz * 1.004) + Saw(t * hz * 0.996 + 0.3)) * 0.6; a += (v - a) * k; b += (a - b) * k;
                double e = b * loud * Math.Min(1, t / attack) * (1 - (double)i / m); left[(from + i) % n] += (float)(e * (1 - pan)); right[(from + i) % n] += (float)(e * (1 + pan));
            }
        }
        void Kick(int at) { var d = Thump(150, 42, 0.26, 0.42f); int from = (int)(at * step * Rate); for (int i = 0; i < d.Length; i++) { left[(from + i) % n] += d[i]; right[(from + i) % n] += d[i]; } }
        void Snap(int at, double seconds, double cutoff, float loud, double pan) { var d = Hiss(seconds, at + 77); High(d, cutoff); int from = (int)(at * step * Rate); for (int i = 0; i < d.Length; i++) { float v = d[i] * loud * MathF.Pow(0.001f, (float)i / d.Length); left[(from + i) % n] += v * (float)(1 - pan); right[(from + i) % n] += v * (float)(1 + pan); } }
        for (int i = 0; i < steps; i++)
        {
            int s = i % 16, bar = i / 16 % 4; var chord = chords[bar];
            if (layer == 0) { if (s == 0) for (int c = 0; c < 4; c++) Note(Hz(chord[c] + 12), i, step * 18, 0.06, 1100, 0.25, false, (c - 1.5) * 0.35); if (s is 0 or 8) Kick(i); }
            if (layer == 1)
            {
                if (bass[s] > 0) Note(Hz(chord[0] - (chord[0] > 2 ? 12 : 0)), i, step * 0.9, 0.2, 650, 0.005, false, 0);
                if (s % 8 == 4) Snap(i, 0.18, 1700, 0.2f, 0); if (s % 2 == 0) Snap(i, 0.04, 8000, s % 4 == 2 ? 0.09f : 0.045f, 0.3);
            }
            if (layer == 2) { if (s is 6 or 11) Kick(i); if (lead[bar][s] > 0 && i >= 64) Note(Hz(lead[bar][s] + 24), i, step * 3.4, 0.07, 2200, 0.01, true, -0.2); if (i < 64 && s % 2 == 0) Note(Hz(chord[s / 2 % 4] + 24), i, step * 2, 0.045, 1800, 0.01, true, s % 4 == 0 ? -0.5 : 0.5); }
        }
        for (int i = 0; i < n; i++) { left[i] = MathF.Tanh(left[i]); right[i] = MathF.Tanh(right[i]); }
        return new(left, right, true);
    }

    // ---- Playing them.
    private readonly Dictionary<string, AudioStreamWav> streams = []; private readonly Dictionary<string, AudioStreamPlayer> loops = [];
    private readonly AudioStreamPlayer[] voices = new AudioStreamPlayer[24]; private readonly AudioEffectPanner[] pans = new AudioEffectPanner[4]; private readonly AudioStreamPlayer[] sided = new AudioStreamPlayer[4];
    private readonly List<(double Wait, string Name, float Loud, float Pan, float Pitch)> later = [];
    private readonly AudioStreamPlayer music = new() { Bus = "Music" }; private readonly AudioStreamSynchronized layers = new();
    private int voice, side; private double beep, heat; private readonly Dictionary<int, double> passing = [];

    public Sound()
    {
        ProcessMode = ProcessModeEnum.Always;
        foreach (string name in new[] { "Effects", "Music" }) { AudioServer.AddBus(); AudioServer.SetBusName(AudioServer.BusCount - 1, name); }
        // Loud moments are squeezed instead of crackling.
        AudioServer.AddBusEffect(AudioServer.GetBusIndex("Effects"), new AudioEffectCompressor { Threshold = -14, Ratio = 4, AttackUs = 400, ReleaseMs = 180 });
        AudioServer.AddBusEffect(0, new AudioEffectHardLimiter());
        foreach (var (name, c) in clips!) streams[name] = Stream(c);
        foreach (string name in new[] { "engine", "burner", "whine", "beat", "wind" }) { var p = new AudioStreamPlayer { Stream = streams[name], Bus = "Effects", VolumeLinear = 0 }; loops[name] = p; AddChild(p); }
        for (int i = 0; i < voices.Length; i++) AddChild(voices[i] = new() { Bus = "Effects" });
        for (int i = 0; i < sided.Length; i++)
        {
            string bus = $"Side {i}"; AudioServer.AddBus(); int n = AudioServer.BusCount - 1; AudioServer.SetBusName(n, bus); AudioServer.SetBusSend(n, "Effects"); AudioServer.AddBusEffect(n, pans[i] = new());
            AddChild(sided[i] = new() { Bus = bus });
        }
        layers.StreamCount = 3; for (int i = 0; i < 3; i++) layers.SetSyncStream(i, streams[$"music {i}"]);
        music.Stream = layers; AddChild(music);
    }
    public override void _Ready() { foreach (var p in loops.Values) p.Play(); music.Play(); }
    private static AudioStreamWav Stream(Clip c)
    {
        int n = c.Left.Length, wide = c.Right != null ? 2 : 1; var data = new byte[n * wide * 2];
        void Put(int at, float v) { short s = (short)(Math.Clamp(v, -1, 1) * 32700); data[at * 2] = (byte)s; data[at * 2 + 1] = (byte)(s >> 8); }
        for (int i = 0; i < n; i++) { Put(i * wide, c.Left[i]); if (c.Right != null) Put(i * 2 + 1, c.Right[i]); }
        return new() { Format = AudioStreamWav.FormatEnum.Format16Bits, MixRate = Rate, Stereo = wide == 2, Data = data, LoopMode = c.Loop ? AudioStreamWav.LoopModeEnum.Forward : AudioStreamWav.LoopModeEnum.Disabled, LoopEnd = n };
    }

    /// <summary>`pan`: -1 left, 1 right.</summary>
    public void Play(string name, float loud = 1, float pan = 0, double wait = 0, float pitch = 1)
    {
        if (wait > 0) { later.Add((wait, name, loud, pan, pitch)); return; }
        AudioStreamPlayer p;
        if (Math.Abs(pan) > 0.1f) { int i = side++ % sided.Length; pans[i].Pan = pan * 0.8f; p = sided[i]; } else p = voices[voice++ % voices.Length];
        p.Stream = streams[name]; p.VolumeLinear = loud; p.PitchScale = pitch; p.Play();
    }
    /// <summary>Far explosions arrive later, duller and quieter.</summary>
    public void Boom(double distance, float pan = 0) => Play(distance < 900 ? "near" : "far", (float)Math.Max(0.06, 0.95 - distance / 3200), pan, Math.Min(0.9, distance / 340 * 0.35), (float)GD.RandRange(0.85, 1.12));

    public void On(GameEvent e, World world, Seat me)
    {
        var at = me.Jet.Pos; double Away(Vec p) => (p - at).Length;
        float Side(Vec p) { Vec d = p - at; return (float)Math.Clamp(d.Dot(me.Jet.Rot.Side) / (d.Length + 60), -1, 1); }
        double boss = world.Boss is { } b ? Away(b.Pos) : 9999; var f = me.Fighter;
        switch (e)
        {
            case GunFired g when g.By == f: Play("gun", 0.45f, 0, 0, (float)GD.RandRange(0.94, 1.06)); break;
            case Launched l when l.By == f: Play("launch", 0.7f); break;
            case Hit h: if (h.Missile) Boom(Away(h.Pos), Side(h.Pos)); if (h.By == f) Play(h.Missile ? "missile hit" : "hit", 0.5f); else if (h.On == f) Play("hurt", h.Missile ? 1 : 0.5f); break;
            case Sim.Destroyed d: Boom(Away(d.Pos), Side(d.Pos)); if (d.By == f) Play("kill", 0.7f); break;
            case Crashed c: Boom(Away(c.Pos)); break;
            case BombBurst burst: Boom(Away(burst.Pos) * 0.7, Side(burst.Pos)); break;
            case GotHome or Recognised: Play("pick", 0.6f); break;
            case Struck s: Boom(Away(s.Pos), Side(s.Pos)); break;
            case DoorsMove d: Play(d.Open ? "doors open" : "doors shut", (float)Math.Max(0.08, 0.7 - boss / 9000)); break;
            case Ignited: Boom(boss / 3); break;
            case BossDown: Play("groan", (float)Math.Max(0.25, 1 - boss / 9000)); Boom(boss / 4); break;
            case BossGone g: Boom(Away(g.Pos) / 3); Play("groan", 0.6f, 0, 0.3); break;
            case MissionDone: Play("fanfare", 0.5f, 0, 0.4); break;
            case Radio r when r.To == null || r.To == me: Play("radio", 0.3f); break;
        }
    }

    public void Update(World? world, Seat? me, bool flying, Settings settings, double dt)
    {
        AudioServer.SetBusVolumeLinear(AudioServer.GetBusIndex("Effects"), settings.Volume); AudioServer.SetBusVolumeLinear(AudioServer.GetBusIndex("Music"), settings.Music * 0.9f);
        for (int i = later.Count - 1; i >= 0; i--) { var l = later[i]; if ((l.Wait -= dt) > 0) { later[i] = l; continue; } later.RemoveAt(i); Play(l.Name, l.Loud, l.Pan, 0, l.Pitch); }
        void Set(string name, double loud, double seconds, double pitch = 1) { var p = loops[name]; p.VolumeLinear += ((float)loud - p.VolumeLinear) * (float)M.Ease(dt, seconds); p.PitchScale += ((float)pitch - p.PitchScale) * (float)M.Ease(dt, 0.2); }
        double want = 0.1;
        if (world != null && me != null)
        {
            var jet = me.Jet; bool on = flying && me.Down <= 0; double burn = Math.Max(0, jet.Throttle - 0.55) * 2.2;
            Set("engine", on ? 0.3 + 0.2 * jet.Throttle : 0, 0.12, 0.8 + 0.5 * jet.Throttle + jet.Speed / 1600); Set("burner", on ? burn * 0.45 : 0, 0.12, 0.8 + jet.Speed / 1200); Set("whine", on ? 0.02 : 0, 0.12, 0.6 + 0.9 * jet.Throttle);
            Set("beat", world.Boss is { Gone: false } b ? (flying ? 0.75 : 0.25) * Math.Exp(-Math.Max(0, (b.Pos - jet.Pos).Length - 400) / 900) : 0, 0.3); Set("wind", on && me.Inside ? 0.8 : on ? 0.12 * M.Smooth(200, 500, jet.Speed) : 0, 0.12);
            double near = double.MaxValue;
            foreach (var f in world.Combat.FoesOf(me.Fighter))
            {
                double d = (f.Jet.Pos - jet.Pos).Length, was = passing.GetValueOrDefault(f.Id, d); near = Math.Min(near, d); passing[f.Id] = d;
                if (on && d < 160 && was >= 160 && f.Jet.Speed > 60) Play("flyby", 0.8f, (float)Math.Clamp((f.Jet.Pos - jet.Pos).Dot(jet.Rot.Side) / 100, -1, 1));
            }
            var threat = world.Combat.Threat(me.Fighter); want = !flying || world.Result != null ? 0 : threat != null ? 1 : near < 2500 ? 0.8 : near < 7000 ? 0.45 : 0.1;
            // Lock tone, and a missile alarm that quickens as it closes.
            var me2 = me.Fighter; double locked = me2.Weapon != 0 && me2.Target != null ? Math.Max(0, me2.LockOn(me2.Target)) : me2.Lock;
            if (on && (beep -= dt) <= 0)
            {
                if (threat != null) { Play("alarm", 0.6f); beep = Math.Clamp((threat.Pos - jet.Pos).Length / 4500, 0.09, 0.4); }
                else if (locked >= 1) { Play("locked", 0.45f); beep = 0.12; } else if (locked > 0.05) { Play("locking", 0.45f); beep = 0.24; }
            }
        }
        heat += (want - heat) * M.Ease(dt, 1.2);
        for (int i = 0; i < 3; i++) layers.SetSyncStreamVolume(i, Mathf.LinearToDb((float)Math.Max(0.0001, i == 0 ? 1 : i == 1 ? M.Smooth(0.2, 0.5, heat) : M.Smooth(0.55, 0.85, heat))));
    }
}
