"""Builds ground targets and the flagship in Blender.   python art/world.py [ground] [flagship] [--shots folder]"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from jets import missile as aam

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
# Colours by number; the number is baked onto the surface and looked up here.
PAL = [(.33, .37, .25), (.42, .45, .47), (.10, .115, .115), (.72, .72, .67), (.52, .16, .09), (.42, .40, .35), (.50, .44, .30), (.14, .29, .43), (.33, .38, .43), (.17, .20, .23), (.03, .05, .07), (.60, .43, .08), (.36, .15, .09), (.66, .60, .49), (.20, .22, .25), (.40, .37, .32)]
OLIVE, STEEL, DARK, WHITE, RUST, CONCRETE, SAND, BLUE, HULL, HULL2, GLASS, YELLOW, TILE, PLASTER, SLATE, STONE = range(16)

class W(Kit):
    def c(self, colour, rough=.65, metal=.1, mat='paint'): return self.use(mat, (colour + .5) / 16, rough, metal)
    def prism(self, pts, y0, y1, bevel):
        """Flat shape from [x, z] corners with sloping rims."""
        n = len(pts); cx, cz = sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n
        def inset(d):
            out = []
            for i in range(n):
                (ax, az), (bx, bz), (px, pz) = pts[i - 1], pts[i], pts[(i + 1) % n]
                e1, e2 = np.array([bx - ax, bz - az], float), np.array([px - bx, pz - bz], float); e1 /= np.linalg.norm(e1); e2 /= np.linalg.norm(e2)
                n1, n2 = np.array([-e1[1], e1[0]]), np.array([-e2[1], e2[0]]); m = n1 + n2; m /= max(np.dot(m, n1), .35) * 1.0
                if np.dot(n1, [cx - bx, cz - bz]) < 0: m = -m
                out.append((bx + m[0] * d, bz + m[1] * d))
            return out
        rows = [(inset(bevel), y0), (pts, y0 + bevel * .6), (pts, y1 - bevel * .6), (inset(bevel), y1)]
        self.loft([[(x, y, z) for x, z in r] for r, y in rows])
    def ring(self, R, r, y, x=0, z=0, n=26, m=8):
        rows = [[(x + (R + r * math.cos(2*math.pi*j/m)) * math.cos(2*math.pi*i/n), y + r * math.sin(2*math.pi*j/m), z + (R + r * math.cos(2*math.pi*j/m)) * math.sin(2*math.pi*i/n)) for j in range(m)] for i in range(n)]
        self.loft(rows + [rows[0]], (False, False))
    def turned(self, deg, about, fn):
        """Tilts what fn makes: positive raises the front (nose is -z)."""
        old = self.move; a = math.radians(deg); X, Y, Z = about; ca, sa = math.cos(a), math.sin(a)
        rot = lambda p: (p[0], Y + (p[1] - Y) * ca - (p[2] - Z) * sa, Z + (p[1] - Y) * sa + (p[2] - Z) * ca)
        self.move = lambda p: old(rot(p)) if old else rot(p); fn(); self.move = old
    def dish(self, x, y, z, R, depth, tilt):
        def go():
            pts = [(z - depth * (1 - (r / R)**2) * -1 - depth, max(r, .02)) for r in np.linspace(0, R, 7)]
            self.tube(pts, 22, x, y, (True, False)); self.tube([(p[0] + .35, p[1]) for p in pts], 22, x, y, (True, False))
            self.c(DARK).tube([(z - depth * 2.3, .25), (z - .2, .12)], 6, x, y, (True, True))
        self.turned(tilt, (x, y, z), go)

def ground():
    k = W(); gap = 90
    kinds = ['sam', 'flak', 'depot', 'station', 'engine', 'turret', 'launcher', 'core']
    for n, kind in enumerate(kinds):
        ox = n * gap; k.move = lambda p, ox=ox: (p[0] + ox, p[1] - 4, p[2])  # the target point is 4 m up
        T = lambda x=0, y=0, z=0: k.begin(f'{kind}-turret', (ox, -4, 0)); B = lambda: k.begin(kind, (ox, 0, 0))
        B()
        if kind in ('sam', 'flak', 'depot', 'station'):
            R = 34 if kind == 'depot' else 24
            k.c(CONCRETE, .95, 0).tube([(-5, R + 2), (.1, R + 1.2), (.4, R)], 28, axis='y', close=(False, True))
        if kind == 'sam':
            k.c(OLIVE).box(0, 2.4, 0, 8, 2.2, 17, .5); k.box(0, 5, -6.6, 7.4, 3.6, 4, .8, .86); k.c(GLASS, .15, .5).box(0, 5.9, -8.4, 6, 1.2, .5)
            for s in (-1, 1):
                for z in (-6.3, -2.6, 2, 5.7):
                    old = k.move; k.move = lambda p, z=z, s=s: old((s * 4 + p[1] * 1.0, 1.7 + p[0], z + p[2]))
                    k.c(DARK, .9, 0).tube([(-.7, 1.55), (-.55, 1.7), (.55, 1.7), (.7, 1.55)], 14, axis='y', close=(True, True)); k.c(STEEL, .5, .5).tube([(-.75, .7), (.75, .7)], 10, axis='y', close=(True, True)); k.move = old
                k.c(OLIVE).box(s * 4.7, 1.3, 7.8, 1, 2.4, 1, .2)
            T(); k.c(OLIVE).tube([(3.4, 3), (4.4, 2.7)], 16, axis='y', close=(True, True)); k.box(0, 5, 3, 7, 1.4, 5, .3)
            def tubes():
                for x in (-2.7, 0, 2.7):
                    k.c(OLIVE).box(x, 7.6, .5, 2.35, 2.35, 13, .3); k.c(DARK).box(x, 7.6, -6.1, 1.9, 1.9, .3)
                    k.c(WHITE, .4).tube([(-7.6, .05), (-6.6, .55), (-6, .7)], 12, x, 7.6, (True, True))
                    for z in (-4, 0, 4): k.c(DARK).box(x, 7.6, z, 2.55, 2.55, .35)
            k.turned(38, (0, 6, 5), tubes)
            k.c(STEEL, .5, .4).box(0, 10, 7.2, .8, 9, .8, .1); k.dish(0, 15, 6.4, 4.6, 1.4, 12)
        elif kind == 'flak':
            for r in range(3): k.c(SAND, 1, 0).ring(12 - r * .5, 1.05, .9 + r * 1.25, n=30)
            for i in range(5): k.c(OLIVE).box(17 * math.cos(i * 1.1 + .6), 1.3, 17 * math.sin(i * 1.1 + .6), 3, 2, 2, .2)
            k.c(DARK).tube([(.4, 6), (1.6, 5.4), (2.6, 3.4)], 20, axis='y', close=(False, True))
            T(); k.c(OLIVE).box(0, 4, 1, 6.4, 2.6, 6, .6); k.box(0, 6.6, 2, 5, 3, 3.6, .7, .8); k.box(0, 6.6, -1.9, 7.6, 4, .45, .1)
            def guns():
                for x in (-2, 2):
                    for y in (-.45, .45): k.c(DARK, .4, .6).tube([(-14.5, .5), (-13, .5), (-12.9, .3), (-5, .34), (-4.9, .5), (1, .6)], 10, x + y * .9, 6.4 + abs(y), (True, True))
                    k.c(OLIVE).box(x * 1.05, 6.6, .4, 2.2, 2, 3.4, .3)
            k.turned(48, (0, 6.5, 0), guns)
        elif kind == 'depot':
            for i, (x, z) in enumerate([(-14, -10), (14, -10), (0, 14)]):
                k.c(WHITE, .5, .2).tube([(.3, 10), (12.2, 10), (12.6, 9.8), (14.6, 5), (15.2, .4)], 32, x, z, axis='y', close=(False, True))
                for y in (3, 6, 9, 12): k.c(RUST if y == 9 else WHITE, .5, .2).tube([(y - (.7 if y == 9 else .12), 10.12), (y + (.7 if y == 9 else .12), 10.12)], 32, x, z, axis='y')
                k.c(DARK).ring(10.2, .1, 13.6, x, z, 32, 4); k.c(STEEL).box(x + 10.4, 6.5, z, .5, 13, 1.4); k.c(STEEL, .4, .5).tube([(14.8, .8), (16.6, .8), (16.8, 1.3), (17, .2)], 10, x, z, axis='y', close=(False, True))
            k.c(STEEL, .4, .6); k.tube([(-22, .7), (22, .7)], 10, 0, 1.6, (True, True)); k.tube([(-24, .55), (18, .55)], 10, -4, 1.4, (True, True)); k.box(0, 1.6, -21, 16, 2.6, 4, .4); k.c(YELLOW).box(20, 2, 10, 5, 3.4, 8, .5); k.c(DARK).box(20, 2.6, 5, 4.4, 2.6, 2.4, .3)
            for i in range(9): k.c(CONCRETE).box(30 * math.cos(i * .7), 1.2, 30 * math.sin(i * .7), 5, 1.8, 1, .2)
        elif kind == 'station':
            k.c(WHITE, .6).box(-8, 4.5, 6, 26, 9, 16, .5); k.c(BLUE, .5).box(-8, 9.4, 6, 27, 1, 17, .2); k.c(GLASS, .1, .6)
            for y in (3, 6.4): k.box(-8, y, -2.1, 23, 1.5, .3); k.box(-8, y, 14.1, 23, 1.5, .3)
            k.c(STEEL); [k.box(-16 + i * 5, 10.6, 9, 3, 1.6, 3, .3) for i in range(4)]
            k.c(WHITE, .5).tube([(0, 4.8), (3, 3.6), (21, 2.7), (23, 5.4), (24, 5.6)], 24, 8, -6, axis='y', close=(False, True))
            k.c(GLASS, .1, .6).tube([(21.4, 4.4), (22.8, 5.5)], 24, 8, -6, axis='y')
            k.c(WHITE, .35).tube([(30 + 9 * math.sin(a), max(9 * math.cos(a), .05)) for a in np.linspace(-.75, math.pi / 2, 14)], 24, 8, -6, axis='y')
            k.c(STEEL, .4, .5).box(14, 12, 8, .5, 24, .5); k.box(14, 18, 8, 3, .3, .3); k.box(14, 21, 8, 2, .3, .3)
            T(); k.c(STEEL).tube([(9.6, 1.4), (13, .9)], 12, -14, 6, axis='y'); k.c(WHITE, .4).dish(-14, 15, 6, 6.4, 1.9, 24)
        elif kind == 'engine':
            k.move = lambda p, ox=ox: (p[0] + ox, p[1], p[2])
            k.c(HULL, .5, .4).tube([(-21, 7.6), (-20.4, 8.6), (-17, 9.2), (2, 8.8), (9, 8.2)], 32); k.c(DARK, .5, .5).tube([(-21, 7.6), (-20.6, 7.1), (-14, 6.4), (-13.8, 1)], 32, close=(False, True))
            k.c(STEEL, .4, .7).tube([(-20, .1), (-17.5, 1.6), (-14, 2)], 16, close=(True, False))
            for i in range(14):
                a = i * 2 * math.pi / 14; c, s = math.cos(a), math.sin(a); k.add([(c * 1.5 - s * .5, s * 1.5 + c * .5, -16), (c * 6.6 - s * .7, s * 6.6 + c * .7, -16.6), (c * 6.6 + s * .7, s * 6.6 - c * .7, -15.2), (c * 1.5 + s * .5, s * 1.5 - c * .5, -15)], [(0, 1, 2, 3), (3, 2, 1, 0)])
            k.c(RUST, .6, .2).tube([(-13, 9.28), (-10, 9.2)], 32); k.c(DARK, .45, .8).tube([(8.6, 8.3), (9, 8.6), (13, 7.6), (16, 6.6), (15.8, 6.1), (10, 7), (6, 1)], 32)
            k.c(HULL2).box(0, 9.4, -3, 3, 2.4, 20, .6)
        elif kind == 'turret':
            k.move = lambda p, ox=ox: (p[0] + ox, p[1] - 4, p[2]); k.c(HULL2, .5, .4).tube([(-2.5, 9), (-.6, 8.6), (.6, 7)], 26, axis='y', close=(True, True))
            T(); k.c(HULL, .5, .3).prism([[-3, -6], [3, -6], [5.4, -1], [5, 5.4], [-5, 5.4], [-5.4, -1]], .6, 6.4, 1.1); k.c(DARK).box(0, 7, 2, 2.4, 1.4, 2.4, .3)
            def guns():
                for x in (-2.3, 2.3): k.c(DARK, .35, .7).tube([(-20, .95), (-17.5, .95), (-17.4, .62), (-6, .75), (-5.8, 1.15), (0, 1.2)], 12, x, 4, (True, True))
            k.turned(16, (0, 4, 0), guns)
        elif kind == 'launcher':
            k.c(HULL2, .55, .3).box(0, 1.7, 1, 15, 6, 20, .8)
            for x in (-4.6, 0, 4.6):
                for z in (-5.4, 1, 7.4): k.c(DARK).box(x, 5, z, 4, .7, 5.4, .2); k.c(WHITE, .4).tube([(4.9, 1.25), (5.5, 1.1), (6.3, .15)], 14, x, z, axis='y', close=(False, True)); k.c(YELLOW).box(x, 5.4, z - 2.5, 3.6, .15, .35)
        else:
            k.c(HULL2, .5, .4).tube([(0, 14), (2.5, 13), (4, 10.5), (4.4, 8.6)], 32, axis='y', close=(True, True))
            for i in range(6):
                a = i * math.pi / 3; old = k.move; k.move = lambda p, a=a: old((p[0] * math.cos(a) - p[2] * math.sin(a), p[1], p[0] * math.sin(a) + p[2] * math.cos(a)))
                k.c(HULL, .5, .3).loft([[(-1.2, 1, r), (1.2, 1, r), (1.0, y, r - 1.2), (-1.0, y, r - 1.2)] for r, y in ((14, 3), (11.6, 9), (9.6, 13))]); k.move = old
            k.c(DARK, .4, .6).ring(9.4, .7, 5, n=30); k.ring(8.4, .5, 13.2, n=30)
        k.end(); k.move = None
    k.begin('missile', (0, 0, 200)); aam_mat = k.mat
    def m(): aam(k, 0, 0, 200, 1.6)
    m(); 
    for i in range(len(k.f)):  # the shared missile uses plain tones; map them to this palette
        idx, mat, part, t = k.f[i]
        if part == 'missile': k.f[i] = (idx, 'paint', part, ((WHITE if t[0] > .5 else DARK) + .5, t[1], t[2]) if False else (((WHITE if t[0] > .5 else DARK) + .5) / 16, t[1], t[2]))
    k.end(); return k

def flagship():
    k = W(); rnd = random.Random(5); H = lambda: k.c(HULL, .55, .25); D = lambda: k.c(HULL2, .5, .35)
    H().prism([[0, -64], [16, -56], [133, 6], [133, 30], [70, 46], [0, 54], [-70, 46], [-133, 30], [-133, 6], [-16, -56]], -6, 6, 2.6)
    D().prism([[0, -44], [12, -40], [96, 5], [96, 15], [50, 26], [0, 22], [-50, 26], [-96, 15], [-96, 5], [-12, -40]], 5, 7.8, .8); D().prism([[0, -40], [90, 8], [60, 30], [0, 36], [-60, 30], [-90, 8]], -8, -5, 1)
    H().body([[-78, 1, .8, .8, -1, 2], [-72, 8, 7, 6, -1, 2.2], [-58, 15.5, 13, 12, 0, 2.5], [-38, 19.6, 16.6, 16, 0, 2.7], [0, 20.4, 17, 17, 0, 2.8], [40, 20, 16.6, 16, 0, 2.7], [62, 14, 12, 11, 1, 2.5], [84, 3, 4, 3, 3, 2.2]], 46, 40)
    D().body([[-52, 5, 1, 3, 13, 3], [-40, 9, 4.6, 4, 15.4, 3.4], [6, 10, 3.4, 4, 16, 3.6], [46, 9, 2.6, 4, 15.6, 3.4], [60, 4, 1, 4, 13, 3]], 18, 24)
    # Bridge: stepped, with bands of lit windows.
    H().prism([[-9, -34], [9, -34], [11, -26], [10, -10], [-10, -10], [-11, -26]], 17, 25, 1.2); H().prism([[-7, -31], [7, -31], [8.4, -25], [7.6, -14], [-7.6, -14], [-8.4, -25]], 25, 30.5, 1)
    k.c(WHITE, mat='lamp')
    for y, z, w in ((22.4, -34.1, 16), (28.2, -31.1, 12.4)):
        for i in range(9): k.box(-w / 2 + w * (i + .5) / 9, y, z, w / 12, 1.3, .5)
        for s in (-1, 1):
            for i in range(6): k.box(s * (w / 2 + 2.3 if y < 25 else w / 2 + 2.05), y, z + 9 + i * 2, .5, 1.1, 1.1)
    k.c(STEEL, .4, .5).box(0, 36, -20, .9, 12, .9, .1, .4); k.box(0, 38, -20, 7, .4, .4); k.box(0, 35, -20, 5, .4, .4); k.c(WHITE, .4).dish(5, 33.5, -14, 3.2, 1, 25)
    for s in (-1, 1):
        # Fins, wing edge detail, engine cradles, running lights.
        a = s * .3; put = lambda p, s=s: (s * 118 + (p[0] * math.sin(.3) + p[1]) * s, 4 + p[0] * math.cos(.3), p[2])
        k.c(RUST, .6, .1); n0 = len(k.f); k.foil([[0, 0], [36, 16], [36, 30], [0, 34]], 3.2, 0, 1, 0, .8, 8, put); k.c(HULL2).foil([[0, 0], [36, 16], [36, 30], [0, 34]], 3, 0, 1, .81, 1, 8, put)
        for x in (55, 105): D().prism([[s * x - 8, 6], [s * x + 8, 6], [s * x + 6.5, 40], [s * x - 6.5, 40]], 1, 8.4 if x < 60 else 6.6, 1.4)
        k.c(WHITE, mat='lamp')
        for i in range(11): k.box(s * (26 + i * 9.6), 1, -50 + i * 5.05 - 2.9, 2.6, .8, 1.2)
        k.c(DARK, .7)
        for i in range(8): k.box(s * (30 + i * 9), 8, 14 + (i % 2) * 2, 5, .5, 3)
        k.c(RUST).prism([[s * 84, 4], [s * 112, 14], [s * 112, 19], [s * 84, 10]], 5.6, 6.35, .2)
        k.c(DARK, .5, .4)
        for i in range(6): k.box(s * 20.2, -3, -34 + i * 14, .8, 4, 7, .1)
        D()
        for i in range(34):  # clutter: hatches, vents and housings
            x, z = s * rnd.uniform(24, 116), rnd.uniform(-8, 28)
            if abs(x) * .47 - 52 > z - 6: continue
            up = rnd.random() < .6; k.c(rnd.choice([HULL, HULL2, HULL2, STEEL]), .6, .3).box(x, 6.8 if up else -6.8, z, rnd.uniform(1.4, 6), rnd.uniform(.8, 2.6), rnd.uniform(1.4, 7), .25)
    for i in range(26): k.c(rnd.choice([HULL2, STEEL, HULL]), .55, .35).box(rnd.uniform(-8, 8), 18.6 if i % 2 else -17, rnd.uniform(-6, 24) if i % 2 else rnd.uniform(-40, 44), rnd.uniform(1.5, 5), rnd.uniform(.8, 3), rnd.uniform(2, 8), .25)
    k.c(DARK, .8).prism([[-12, 46], [12, 46], [9, 72], [-9, 72]], -13.2, -9, .8)  # hangar mouth
    for i in range(5): k.c(YELLOW, .7).box(-8 + i * 4, -13.4, 58, .7, .3, 20)
    return k

def paint(m, unit, seed, wear=1, lines=1):
    """Plates, rust, streaks and grime over the baked colours. unit: size of a plate in metres."""
    P, N, AO, T = m['POSITION'], m['NORMAL'], m['AO'][..., 0], m['EMIT']; x, z, y = P[..., 0], -P[..., 1], P[..., 2]; nn = np.abs(N * 2 - 1); nx, ny, nz = nn[..., 0], nn[..., 2], nn[..., 1]
    hsh = lambda a, b: np.modf(np.abs(np.sin(a * 127.1 + b * 311.7 + seed) * 43758.5))[0]
    def noise(a, b, sd):
        i, j = np.floor(a), np.floor(b); f, g = a - i, b - j; f, g = f*f*(3-2*f), g*g*(3-2*g); H = lambda p, q: hsh(p + sd * 7.7, q)
        return (H(i, j) * (1-f) + H(i+1, j) * f) * (1-g) + (H(i, j+1) * (1-f) + H(i+1, j+1) * f) * g
    top = (ny > nx) & (ny > nz); u = np.where(top | (nz > nx), x, z); v = np.where(top, z, y)
    idx = np.clip(np.floor(T[..., 0] * 16), 0, len(PAL) - 1).astype(int); c = np.array(PAL)[idx]
    line = np.zeros_like(x); tone = np.ones_like(x)
    for s, amt in ((unit, 1), (unit * .37, .5)):
        row = np.floor(v / s); uu = u / (s * 1.7) + hsh(row, s) * .8; col = np.floor(uu); keep = hsh(col, row + s) < (1 if amt == 1 else .35)
        e = np.minimum(np.abs(uu - np.round(uu)) * s * 1.7, np.abs(v / s - np.round(v / s)) * s); w = unit * .018; line = np.maximum(line, np.clip(1 - (e - w * .5) / w, 0, 1) * amt * keep); tone *= 1 + (hsh(col, row + 9) - .5) * .2 * amt * (keep | (amt == 1))
    line *= lines; tone = 1 + (tone - 1) * lines
    grime = noise(u / unit * .9, v / unit * .5, 1) * .5 + noise(u / unit * 3.1, v / unit * 2.3, 2) * .3 + noise(u / unit * 9, v / unit * 7, 3) * .2; drip = noise(u / unit * 6, v / unit * .5, 4) * ~top
    soft = idx != SAND; c = c * (tone * np.where(soft, 1, 1))[..., None] * (1 - .42 * np.clip(grime - .42, 0, 1) - .25 * np.clip(drip - .5, 0, 1))[..., None]
    rust = np.clip((noise(u / unit * 4, v / unit * 4, 6) + (1 - np.clip(AO, 0, 1)) * .35 - .74) * 5, 0, 1) * (idx != CONCRETE) * (idx != GLASS) * (idx != SAND) * .55 * wear
    c = c * (1 - rust[..., None]) + np.array([.24, .12, .06]) * rust[..., None]; c = c * (1 - .42 * line)[..., None]
    ao = np.clip(AO, 0, 1); c = c * (.2 + .8 * ao**1.2)[..., None]; h = -line * .5; gy, gx = np.gradient(h); n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return np.clip(c, 0, 1), np.stack([ao, np.clip(T[..., 1] + rust * .35 + (grime - .5) * .25, .08, 1), np.clip(T[..., 2] - rust * .3, 0, 1)], -1), n * .5 + .5

if __name__ == '__main__':
    args = sys.argv[1:]; shots = args[args.index('--shots') + 1] if '--shots' in args else None; names = [a for a in args if a in ('ground', 'flagship')] or ['ground', 'flagship']
    for name in names:
        reset(); out = os.path.join(ROOT, 'public', 'models', name + '.glb')
        k = ground() if name == 'ground' else flagship(); ob = k.build(name, 34); unwrap(ob, .002)
        m = bake(ob, 2048, [('POSITION', 1), ('NORMAL', 1), ('EMIT', 1), ('AO', 48)], 12 if name == 'ground' else 30)
        c, orm, n = paint(m, 3 if name == 'ground' else 7, 4.2); a, o, n = picture('colour', c**(1 / 2.2)), picture('orm', orm, False), picture('normal', n, False)
        for mat in ob.data.materials:
            if mat.name == 'lamp': plain(mat, (1, .8, .45), .5, 0, 2.5)
            else: dress(mat, a, o, n)
        split(k); export(out, 78)
        if shots and name == 'flagship': shot(os.path.join(shots, 'flagship.png'), (0, 0, 0), (-150, 90, -190), lens=42); shot(os.path.join(shots, 'flagship-back.png'), (0, 0, 10), (110, 60, 190), lens=42)
        if shots and name == 'ground':
            shot(os.path.join(shots, 'ground1.png'), (135, 2, 0), (90, 90, -190), (1100, 420), 44); shot(os.path.join(shots, 'ground2.png'), (495, 2, 0), (430, 80, -170), (1100, 420), 44)
