using System;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using Leviathan.Sim;

namespace Leviathan.Game;

/// <summary>Pictures made in code when the game starts: noise, the map of regions, and the clouds as a volume.</summary>
public static class Pictures
{
    public static ImageTexture Noise = null!, Region = null!, CloudShadow = null!;
    public static ImageTexture3D CloudField = null!, CloudGap = null!, CloudDetail = null!;
    /// <summary>The box the cloud volume fills.</summary>
    public static readonly Vector3 CloudFrom = new(-39500, 1150, -39500), CloudSize = new(79000, 2600, 79000);
    public const float GapScale = 6000;

    public static void Make()
    {
        // Worked out side by side; only the last step needs Godot.
        var noise = Task.Run(MakeNoise); var region = Task.Run(MakeRegion); var shadow = Task.Run(MakeShadow);
        var field = Task.Run(MakeField); var gap = Task.Run(MakeGap); var detail = Task.Run(MakeDetail);
        Noise = Flat(noise.Result, 256, Image.Format.Rgba8, true); Region = Flat(region.Result, 256, Image.Format.Rgba8, false); CloudShadow = Flat(shadow.Result, 1024, Image.Format.R8, false);
        CloudField = Solid(field.Result, FX, FY, FX, Image.Format.R8, 1); CloudGap = Solid(gap.Result, GX, GY, GX, Image.Format.R8, 1); CloudDetail = Solid(detail.Result, D, D, D, Image.Format.Rg8, 2, true);
    }
    private static ImageTexture Flat(byte[] data, int size, Image.Format format, bool mipmaps)
    {
        var image = Image.CreateFromData(size, size, false, format, data);
        if (mipmaps) image.GenerateMipmaps();
        return ImageTexture.CreateFromImage(image);
    }
    private static ImageTexture3D Solid(byte[] data, int w, int h, int d, Image.Format format, int bytes, bool mipmaps = false)
    {
        var slices = new Godot.Collections.Array<Image>();
        for (int size = 1; ; size *= 2)
        {
            int a = Math.Max(1, w / size), b = Math.Max(1, h / size), c = Math.Max(1, d / size);
            if (size > 1) data = Halve(data, a * 2, b * 2, c * 2, bytes);
            for (int k = 0; k < c; k++) slices.Add(Image.CreateFromData(a, b, false, format, data.AsSpan(k * a * b * bytes, a * b * bytes).ToArray()));
            if (!mipmaps || a == 1 && b == 1 && c == 1) break;
        }
        var t = new ImageTexture3D(); t.Create(format, w, h, d, mipmaps, slices);
        return t;
    }
    private static byte[] Halve(byte[] from, int w, int h, int d, int bytes)
    {
        int a = w / 2, b = h / 2, c = d / 2; var to = new byte[a * b * c * bytes];
        for (int z = 0; z < c; z++) for (int y = 0; y < b; y++) for (int x = 0; x < a; x++) for (int n = 0; n < bytes; n++)
        {
            int sum = 0;
            for (int k = 0; k < 8; k++) sum += from[(((z * 2 + (k >> 2)) * h + y * 2 + ((k >> 1) & 1)) * w + x * 2 + (k & 1)) * bytes + n];
            to[((z * b + y) * a + x) * bytes + n] = (byte)(sum / 8);
        }
        return to;
    }
    private static byte Byte(double v) => (byte)Math.Clamp(v * 255, 0, 255);

    /// <summary>Repeating noise. Red: value. Green and blue: its slope, for bumps.</summary>
    private static byte[] MakeNoise()
    {
        const int size = 256; var v = new double[size * size]; var dice = new Dice(7); double amount = 1, total = 0;
        for (int cells = 8; cells <= 128; cells *= 2)
        {
            var g = new double[cells * cells]; for (int i = 0; i < g.Length; i++) g[i] = dice.Next();
            double s = (double)cells / size;
            double At(int p, int q) => g[q % cells * cells + p % cells];
            for (int j = 0; j < size; j++) for (int i = 0; i < size; i++)
            {
                double x = i * s, y = j * s; int a = (int)x, b = (int)y; double u = x - a, w = y - b, U = u * u * (3 - 2 * u), W = w * w * (3 - 2 * w);
                v[j * size + i] += amount * ((At(a, b) * (1 - U) + At(a + 1, b) * U) * (1 - W) + (At(a, b + 1) * (1 - U) + At(a + 1, b + 1) * U) * W);
            }
            total += amount; amount *= 0.55;
        }
        double V(int i, int j) => v[(j + size) % size * size + (i + size) % size] / total;
        var o = new byte[size * size * 4];
        for (int j = 0; j < size; j++) for (int i = 0; i < size; i++)
        {
            int k = (j * size + i) * 4;
            o[k] = Byte((V(i, j) - 0.5) * 1.9 + 0.5); o[k + 1] = Byte(0.5 + (V(i + 1, j) - V(i - 1, j)) * 3); o[k + 2] = Byte(0.5 + (V(i, j + 1) - V(i, j - 1)) * 3); o[k + 3] = 255;
        }
        return o;
    }
    /// <summary>Which region is where: autumn, snow, desert, ash.</summary>
    private static byte[] MakeRegion()
    {
        const int n = 256; var o = new byte[n * n * 4];
        Parallel.For(0, n, j =>
        {
            Span<double> r = stackalloc double[4];
            for (int i = 0; i < n; i++) { Regions.Shares(((i + 0.5) / n * 2 - 1) * 41000, ((j + 0.5) / n * 2 - 1) * 41000, r); for (int k = 0; k < 4; k++) o[(j * n + i) * 4 + k] = Byte(r[k]); }
        });
        return o;
    }
    /// <summary>Where clouds darken the ground, seen from above.</summary>
    private static byte[] MakeShadow()
    {
        const int size = 1024; const double half = 38000, scale = size / (half * 2); var o = new byte[size * size];
        foreach (var c in Clouds.All) foreach (var l in c.Lobes)
        {
            double x = (l.X + half) * scale, z = (l.Z + half) * scale, r = l.R * scale * 1.05;
            for (int j = Math.Max(0, (int)(z - r)); j <= Math.Min(size - 1, z + r); j++) for (int i = Math.Max(0, (int)(x - r)); i <= Math.Min(size - 1, x + r); i++)
            {
                double d = M.Hypot(i - x, j - z) / r;
                if (d < 1) o[j * size + i] = Math.Max(o[j * size + i], Byte(Math.Min(1, (1 - d) * 2)));
            }
        }
        return o;
    }

    private const int FX = 512, FY = 48, GX = 256, GY = 12, D = 96;
    /// <summary>How deep inside a ball of cloud each place is.</summary>
    private static byte[] MakeField()
    {
        var o = new byte[FX * FY * FX]; double cx = CloudSize.X / FX, cy = CloudSize.Y / FY;
        var lobes = Clouds.All.SelectMany(c => c.Lobes).ToArray();
        Parallel.For(0, FX, k =>
        {
            double z = CloudFrom.Z + (k + 0.5) * cx;
            foreach (var l in lobes)
            {
                double dz = z - l.Z; if (Math.Abs(dz) >= l.R) continue;
                int i0 = Math.Max(0, (int)((l.X - l.R - CloudFrom.X) / cx)), i1 = Math.Min(FX - 1, (int)((l.X + l.R - CloudFrom.X) / cx)), j0 = Math.Max(0, (int)((l.Y - l.R / Clouds.Flat - CloudFrom.Y) / cy)), j1 = Math.Min(FY - 1, (int)((l.Y + l.R / Clouds.Flat - CloudFrom.Y) / cy));
                for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++)
                {
                    double d = 1 - M.Hypot(CloudFrom.X + (i + 0.5) * cx - l.X, (CloudFrom.Y + (j + 0.5) * cy - l.Y) * Clouds.Flat, dz) / l.R;
                    if (d <= 0) continue;
                    int at = (k * FY + j) * FX + i;
                    // Balls that overlap swell a little where they meet, so there are no creases.
                    double was = o[at] / 255.0, now = Math.Max(was, d) + 0.35 * was * d;
                    o[at] = Byte(Math.Min(1, now));
                }
            }
        });
        return o;
    }
    /// <summary>Clear metres to the nearest cloud, never more than the truth, so rays can jump over empty sky.</summary>
    private static byte[] MakeGap()
    {
        var o = new byte[GX * GY * GX]; double cx = CloudSize.X / GX, cy = CloudSize.Y / GY, slack = M.Hypot(cx, cy, cx) + 160;
        Parallel.For(0, GX, k =>
        {
            for (int j = 0; j < GY; j++) for (int i = 0; i < GX; i++)
            {
                var p = new Vec(CloudFrom.X + (i + 0.5) * cx, CloudFrom.Y + (j + 0.5) * cy, CloudFrom.Z + (k + 0.5) * cx); double best = GapScale + slack;
                foreach (var c in Clouds.All)
                {
                    if ((c.Pos - p).Length - c.R * 1.7 > best) continue;
                    foreach (var l in c.Lobes) { double d = (new Vec(l.X, l.Y, l.Z) - p).Length - l.R; if (d < best) best = d; }
                }
                o[(k * GY + j) * GX + i] = Byte(Math.Max(0, best - slack) / GapScale);
            }
        });
        return o;
    }
    /// <summary>Repeating billows (red) and finer wisps (green), to eat away the edges of the clouds.</summary>
    private static byte[] MakeDetail()
    {
        var o = new byte[D * D * D * 2];
        static double[] Points(int cells, uint seed) { var dice = new Dice(seed); var p = new double[cells * cells * cells * 3]; for (int i = 0; i < p.Length; i++) p[i] = dice.Next(); return p; }
        int[] sizes = [6, 12, 24]; var all = sizes.Select((c, i) => Points(c, (uint)(11 + i))).ToArray();
        static double Cells(double x, double y, double z, int n, double[] pts)
        {
            x *= n; y *= n; z *= n; int a = (int)x, b = (int)y, c = (int)z; double best = 9;
            for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++)
            {
                int at = (((c + k + n) % n * n + (b + j + n) % n) * n + (a + i + n) % n) * 3;
                double dx = a + i + pts[at] - x, dy = b + j + pts[at + 1] - y, dz = c + k + pts[at + 2] - z; best = Math.Min(best, dx * dx + dy * dy + dz * dz);
            }
            return 1 - Math.Min(1, Math.Sqrt(best));
        }
        Parallel.For(0, D, k =>
        {
            for (int j = 0; j < D; j++) for (int i = 0; i < D; i++)
            {
                double x = (i + 0.5) / D, y = (j + 0.5) / D, z = (k + 0.5) / D, a = Cells(x, y, z, sizes[0], all[0]), b = Cells(x, y, z, sizes[1], all[1]), c = Cells(x, y, z, sizes[2], all[2]);
                int at = ((k * D + j) * D + i) * 2;
                o[at] = Byte((a * 0.6 + b * 0.28 + c * 0.12 - 0.15) * 1.35); o[at + 1] = Byte((b * 0.6 + c * 0.4 - 0.1) * 1.2);
            }
        });
        return o;
    }
}
