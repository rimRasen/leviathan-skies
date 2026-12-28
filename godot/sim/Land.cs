using System;

namespace Leviathan.Sim;

/// <summary>Generated ground. The same function shapes the picture and decides crashes. Safe to call from several threads.</summary>
public static class Land
{
    public const double SeaLevel = 0;
    /// <summary>Half the width of the play area, in metres.</summary>
    public const double AreaHalf = 30000;

    /// <summary>A whole random number for each square of a grid.</summary>
    public static uint Hash(int ix, int iz)
    {
        unchecked
        {
            uint h = (uint)ix * 374761393u ^ (uint)iz * 668265263u;
            h = (h ^ (h >> 13)) * 1274126177u;
            return h ^ (h >> 16);
        }
    }
    private static readonly double[] gradX = new double[16], gradZ = new double[16];
    static Land() { for (int i = 0; i < 16; i++) { gradX[i] = Math.Cos(i / 16.0 * Math.PI * 2); gradZ[i] = Math.Sin(i / 16.0 * Math.PI * 2); } }

    /// <summary>Smooth random hills, about -1..1.</summary>
    public static double Noise(double x, double z)
    {
        double bx = Math.Floor(x), bz = Math.Floor(z), fx = x - bx, fz = z - bz;
        int ix = (int)bx, iz = (int)bz;
        double u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
        double g00 = Corner(ix, iz, fx, fz), g10 = Corner(ix + 1, iz, fx - 1, fz), g01 = Corner(ix, iz + 1, fx, fz - 1), g11 = Corner(ix + 1, iz + 1, fx - 1, fz - 1);
        return M.Lerp(M.Lerp(g00, g10, u), M.Lerp(g01, g11, u), v) * 1.5;
    }
    private static double Corner(int ix, int iz, double dx, double dz) { uint h = Hash(ix, iz) & 15; return gradX[h] * dx + gradZ[h] * dz; }

    /// <summary>Centre line of the canyon, which runs north-south through the whole map.</summary>
    public static double CanyonX(double z) => 900 * Math.Sin(z / 2600) + 330 * Math.Sin(z / 640 + 1) * M.Smooth(400, 3000, Math.Abs(z));
    private static double CanyonSlope(double z) => (CanyonX(z + 5) - CanyonX(z - 5)) / 10;

    /// <summary>Volcanoes: middle x and z, how far the slopes reach, height above the plain, crater radius.</summary>
    public static readonly (double X, double Z, double Reach, double Tall, double Rim)[] Volcanoes =
    [
        (9000, -16500, 5000, 2300, 430), (-27000, 22500, 3400, 1350, 300),
        (14300, -14600, 900, 270, 170), (13300, -20100, 1150, 360, 210), (4100, -19800, 800, 230, 150), (6300, -11700, 950, 300, 180), (15600, -17600, 650, 170, 120),
    ];
    private struct Raw { public double H, Hills, Mountains, Crest; }

    private static void Volcano(double x, double z, ref Raw o)
    {
        foreach (var (vx, vz, reach, tall, rim) in Volcanoes)
        {
            double dx = x - vx, dz = z - vz;
            if (dx * dx + dz * dz > reach * reach) continue;
            double d = M.Hypot(dx, dz), t = d / reach, k = 1 - t, edge = 1 - rim / reach;
            // Steeper towards the top, like a real one. Inside the rim the ground drops to a flat floor.
            double up = tall * k * k * (0.55 + 0.45 * k);
            if (d < rim) up = tall * edge * edge * (0.55 + 0.45 * edge) - rim * 0.7 * (1 - M.Smooth(0.42, 1, d / rim));
            double calm = M.Smooth(0, 0.25, k); // the plain under it is evened out
            o.H = M.Lerp(o.H, Math.Max(60, 150 + (o.H - 150) * 0.35 * t * t), calm) + up;
            o.Mountains = Math.Max(o.Mountains * (1 - calm), calm * 0.75 * M.Smooth(rim * 0.9, rim * 1.5, d) * Math.Min(1, reach / 3000)); // rain cuts deep gullies in the slopes
            o.Crest *= 1 - calm;
            return;
        }
    }

    /// <summary>Land before water has worked on it: rolling hills everywhere, mountains in some regions.</summary>
    private static Raw Rough(double x, double z)
    {
        double hills = 0, size = 1, amount = 0.5;
        for (int i = 0; i < 5; i++) { hills += Noise(x / 5200 * size + i * 17.3, z / 5200 * size - i * 9.1) * amount; size *= 2.1; amount *= 0.47; }
        double mountains = M.Smooth(0, 0.45, Noise(x / 15000 + 5.2, z / 15000 + 1.7)), h = 130 + hills * 420, crest = 0;
        if (mountains > 0)
        {
            double ridge = 0; size = 1; amount = 0.55;
            for (int i = 0; i < 3; i++)
            {
                // The small number rounds the crest a little.
                double v = Noise(x / 4200 * size + 40, z / 4200 * size + i * 11), n = 1 - Math.Sqrt(v * v + 0.0002 * size);
                if (i < 2) crest = Math.Max(crest, n);
                ridge += n * n * amount;
                size *= 2.2; amount *= 0.45;
            }
            h += mountains * ridge * 1950;
        }
        var o = new Raw { H = h, Hills = hills, Mountains = mountains, Crest = crest };
        Volcano(x, z, ref o);
        return o;
    }

    private const double Rill = 900; // metres between the largest gullies
    /// <summary>
    /// Gullies and ridges, as if rain had run down the slopes for ages. Stripes follow the steepest way down; each finer set also follows the
    /// slopes the last one made, which is what makes them branch. Idea: Clay John and Rune Skovbo Johansen (see RESEARCH.md, section 21).
    /// </summary>
    private static double Gullies(double x, double z, double slopeX, double slopeZ, double depth)
    {
        double dx = slopeX, dz = slopeZ, sum = 0, cell = Rill, amount = depth;
        for (int o = 0; o < 4; o++)
        {
            double px = x / cell, pz = z / cell, bx = Math.Floor(px), bz = Math.Floor(pz), fx = px - bx, fz = pz - bz;
            int ix = (int)bx, iz = (int)bz;
            // Across the slope. Steeper ground has slightly tighter stripes.
            double steep = M.Hypot(dx, dz) + 1e-6, wave = 5.2 * Math.Min(1, steep * 2.4) / steep, ax = -dz * wave, az = dx * wave;
            double up = 0, turn = 0, total = 1e-9;
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++)
            {
                uint h = Hash(ix + i + o * 57, iz + j);
                double qx = fx - i - (h & 255) / 255.0 * 0.3, qz = fz - j - ((h >> 8) & 255) / 255.0 * 0.3, near = 1 - qx * qx - qz * qz;
                if (near <= 0) continue;
                double w = near * near, m = qx * ax + qz * az;
                up += Math.Cos(m) * w; turn -= Math.Sin(m) * w; total += w;
            }
            up /= total; turn /= total;
            sum += up * amount;
            dx += turn * ax * amount / cell; dz += turn * az * amount / cell;
            cell *= 0.47; amount *= 0.42;
        }
        return sum;
    }

    /// <summary>The most that Form() can add.</summary>
    private const double FormTop = 560;

    /// <summary>One dune field: long bent crests across the wind, a gentle side facing it and a steep one behind. 0..1.</summary>
    private static double Dunes(double u)
    {
        double f = u - Math.Floor(u);
        if (f < 0.75) { double s = f / 0.75; return s * (0.55 + s * (0.9 - 0.45 * s)); }
        return (1 - f) / 0.25;
    }

    /// <summary>What makes each region's land its own. Fades out before the region's border. `h` is the land so far.</summary>
    private static double Form(double x, double z, double h, double hills, double mountains)
    {
        var (kind, inside) = Regions.Border(x, z);
        double on = M.Smooth(150, 2300, inside);
        if (on <= 0) return h;
        if (kind == Region.Desert)
        {
            double n = Noise(x / 3100 + 31, z / 3100) + 0.11 * Noise(x / 620, z / 620 + 7);
            // Stepped mesas: two flat tops with cliffs between them.
            double mesa = (M.Smooth(0.16, 0.25, n) * 165 + M.Smooth(0.34, 0.42, n) * 125) * on;
            double erg = on * (1 - M.Smooth(0, 0.14, n)) * M.Smooth(12, 70, h) * (1 - mountains);
            if (erg <= 0) return h + mesa;
            double bend = Noise(x / 1300, z / 1300 + 3), size = 0.55 + 0.45 * M.Smooth(-0.5, 0.5, Noise(x / 1900 - 6, z / 1900));
            double big = Dunes((x * 0.93 + z * 0.37) / 620 + bend * 1.3), small = Dunes((x * 0.8 + z * 0.6) / 128 + bend * 2.4 + Noise(x / 330, z / 330) * 0.5);
            return M.Lerp(h, 75 + (h - 75) * 0.35, erg) + mesa + erg * (big * 100 * size + small * 8);
        }
        if (kind == Region.Snow)
        {
            // Ice fills the valleys to a broad flat floor, which leaves steep walls and sharper peaks above it.
            double icy = on * M.Smooth(0.1, 0.45, mountains), level = 170 + hills * 230 + mountains * 430, soft = 90;
            double over = h - level, filled = level + 0.5 * (over + Math.Sqrt(over * over + soft * soft)) + 7 * Noise(x / 190, z / 190) * (1 - M.Smooth(0, 160, over));
            h = M.Lerp(h, filled + 0.2 * Math.Max(0, h - 900), icy);
            // Ice cliffs where the snowfields meet the water.
            return h + 36 * on * M.Smooth(3, 9, h) * (1 - M.Smooth(60, 260, h));
        }
        if (kind == Region.Autumn)
        {
            // Limestone towers in groups, none near the radar station.
            double zone = on * M.Smooth(0.02, 0.2, Noise(x / 3600 - 12, z / 3600 + 4)) * M.Smooth(1500, 2300, M.Hypot(x + 9000, z + 9000)) * M.Smooth(15, 60, h) * (1 - M.Smooth(500, 800, h));
            if (zone <= 0) return h;
            int ix = (int)Math.Floor(x / 560), iz = (int)Math.Floor(z / 560);
            double wobble = 1 + 0.45 * Noise(x / 95, z / 95), up = 0;
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++)
            {
                uint r = Hash(ix + i + 911, iz + j - 377);
                if ((r & 7) < 3) continue;
                double wide = 85 + ((r >> 3) & 63) * 1.3, tall = 110 + ((r >> 9) & 127) * 1.6;
                double d = M.Hypot(x - (ix + i + 0.2 + ((r >> 16) & 255) / 425.0) * 560, z - (iz + j + 0.2 + ((r >> 24) & 255) / 425.0) * 560) / wide * wobble;
                if (d < 1.5) up = Math.Max(up, tall * (0.82 * (1 - M.Smooth(0.62, 1.02, d)) + 0.18 * (1 - M.Smooth(0, 1.5, d))));
            }
            return h + up * zone;
        }
        return h;
    }

    public static double Height(double x, double z) => Height(x, z, out _);
    /// <summary>Height of the land, and -1 in a gully to 1 on a ridge.</summary>
    public static double Height(double x, double z, out double ridge)
    {
        Raw here = Rough(x, z);
        double h = here.H, hills = here.Hills, mountains = here.Mountains, off = x - CanyonX(z), depth = 14 + 112 * mountains;
        ridge = 0;
        if (Math.Abs(off) > 900)
        {
            Raw east = Rough(x + 40, z), south = Rough(x, z + 40);
            double sx = (east.H - h) / 40, sz = (south.H - h) / 40, steep = M.Hypot(sx, sz);
            // Flat ground stays flat, and so does anything near the waterline. Gullies start below the crest.
            double reach = depth * M.Smooth(0.05, 0.42, steep) * M.Smooth(5, 90, h) * (1 - 0.6 * M.Smooth(0.88, 0.98, here.Crest));
            if (reach > 0.5) { double g = Gullies(x, z, sx, sz, reach); h += g - reach * 0.25; ridge = g / depth; }
        }
        h = Form(x, z, h, hills, mountains);

        // Raise a plateau around the canyon, then cut the canyon into it.
        if (Math.Abs(off) < 5000)
        {
            double slope = CanyonSlope(z), d = Math.Abs(off) / Math.Sqrt(1 + slope * slope), plateau = 480 + hills * 200;
            h = M.Lerp(plateau, h, M.Smooth(900, 3200, d));
            if (d < 420)
            {
                double c = M.Clamp(d / 120, 0, 1), floor = -10 + 26 * (c * c);
                // Buttresses and side gullies in the walls. The flying space above the river stays as wide as before.
                double cut = (Noise(x / 210, z / 210) * 62 + Noise(x / 74, z / 74) * 20) * M.Smooth(125, 230, d) * (1 - M.Smooth(330, 420, d));
                double wall = M.Clamp((d + cut - 120) / 300, 0, 1), steps = wall + 0.035 * Math.Sin(wall * Math.PI * 6); // rock ledges
                h = M.Lerp(floor, h, M.Smooth(0, 1, steps));
            }
        }
        return h;
    }
    /// <summary>The surface you would hit: land or sea.</summary>
    public static double Surface(double x, double z) => Math.Max(SeaLevel, Height(x, z));

    /// <summary>Same answer as y &lt; Height(x, z), but quick for anything clearly above the ground.</summary>
    public static bool Under(double x, double y, double z)
    {
        Raw here = Rough(x, z);
        // Gullies add at most their depth, the regions' own shapes at most FormTop; the canyon's plateau can lift the land near it.
        if (y >= Math.Max(here.H, 480 + Math.Abs(here.Hills) * 200) + 170 + FormTop) return false;
        var (kind, inside) = Regions.Border(x, z);
        double form = inside > 150 && kind != Region.Green && kind != Region.Ash ? FormTop : 0;
        double top = Math.Max(here.H + form + 14 + 112 * here.Mountains, Math.Abs(x - CanyonX(z)) < 5000 ? 480 + Math.Abs(here.Hills) * 200 : double.NegativeInfinity) + 40;
        return y < top && y < Height(x, z);
    }

    /// <summary>0 open land, 1 dense forest.</summary>
    public static double Forest(double x, double z, ReadOnlySpan<double> r) =>
        M.Smooth(0.02, 0.3, Noise(x / 2700 + 9.1, z / 2700 - 4.4) + 0.45 * Noise(x / 620, z / 620 + 7) + r[0] * 0.24 + r[1] * 0.1) * Regions.Fertile(r);
    /// <summary>0 wild, 1 farmland. Farms avoid forest.</summary>
    public static double Farm(double x, double z, double forest, ReadOnlySpan<double> r) =>
        M.Clamp(M.Smooth(0.05, 0.2, Noise(x / 6100 - 2.7, z / 6100 + 12.2)) - forest * 1.5 - (1 - Regions.Fertile(r)) * 2 - r[1] * 0.9 - r[0] * 0.3, 0, 1);
}

public enum Region { Green, Autumn, Snow, Desert, Ash }

/// <summary>The world's regions. They change how places look and what stands there, never the rules of a fight.</summary>
public static class Regions
{
    public static string Name(Region r) => r switch { Region.Autumn => "Emberwood", Region.Snow => "White Reach", Region.Desert => "Red Waste", Region.Ash => "Cinderlands", _ => "Heartland" };
    private static readonly (Region Kind, double X, double Z)[] centres =
    [
        (Region.Green, 0, 1500), (Region.Green, -5000, -26000), (Region.Green, 19000, 14000), (Region.Green, -27000, -12000),
        (Region.Autumn, -10500, -7500), (Region.Autumn, 25000, -22000), (Region.Autumn, -14000, 21000),
        (Region.Snow, 17000, -5000), (Region.Snow, 11500, 4500), (Region.Snow, -25000, -28000), (Region.Snow, 23000, 27000),
        (Region.Desert, -18500, 6500), (Region.Desert, 5000, 20000),
        (Region.Ash, 9000, -16500), (Region.Ash, -29000, 24000),
    ];
    // Bent borders, so no edge is a straight line.
    private static double BentX(double x, double z) => x + Land.Noise(x / 3900 + 5, z / 3900) * 2300 + Land.Noise(x / 1100, z / 1100 + 9) * 500;
    private static double BentZ(double x, double z) => z + Land.Noise(x / 3900, z / 3900 - 8) * 2300 + Land.Noise(x / 1100 - 4, z / 1100) * 500;

    /// <summary>Which region a place is in, and how deep inside it: about twice the metres to the border.</summary>
    public static (Region Kind, double Inside) Border(double x, double z)
    {
        double bx = BentX(x, z), bz = BentZ(x, z), near = double.PositiveInfinity, other = double.PositiveInfinity;
        int kind = -1;
        foreach (var c in centres)
        {
            double d = M.Hypot(bx - c.X, bz - c.Z);
            if (d < near) { if ((int)c.Kind != kind) other = near; near = d; kind = (int)c.Kind; }
            else if ((int)c.Kind != kind && d < other) other = d;
        }
        return ((Region)kind, other - near);
    }
    /// <summary>Shares of autumn, snow, desert and ash at a place, 0..1. What is missing to 1 is green.</summary>
    public static void Shares(double x, double z, Span<double> o)
    {
        double bx = BentX(x, z), bz = BentZ(x, z), near = double.PositiveInfinity, total = 0;
        foreach (var c in centres) near = Math.Min(near, M.Hypot(bx - c.X, bz - c.Z));
        o[..4].Clear();
        foreach (var c in centres)
        {
            double w = Math.Exp((near - M.Hypot(bx - c.X, bz - c.Z)) / 420);
            total += w; if (c.Kind != Region.Green) o[(int)c.Kind - 1] += w;
        }
        for (int i = 0; i < 4; i++) o[i] /= total;
    }
    public static Region At(double x, double z)
    {
        Span<double> r = stackalloc double[4]; Shares(x, z, r);
        for (int i = 0; i < 4; i++) if (r[i] > 0.5) return (Region)(i + 1);
        return Region.Green;
    }
    /// <summary>How much of the usual growth the soil allows.</summary>
    public static double Fertile(ReadOnlySpan<double> r) => M.Clamp(1 - M.Smooth(0.15, 0.6, r[2]) - r[3] * 0.55, 0, 1);
}
