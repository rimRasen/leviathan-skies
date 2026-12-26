"""Builds the big landmark of each region in Blender.   python art/wonders.py [--shots folder]
Castle ruin, lighthouse, pagoda, radio dish, stepped temple and the wreck of an older flagship. Metres, standing on y=0."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from world import *
NAMES = ('castle', 'lighthouse', 'pagoda', 'dish', 'temple', 'wreck'); GAP = 900

def tower(k, x, z, r, h, broken=0, seed=1, sides=18):
    rnd = random.Random(seed); k.c(STONE, .95, 0); rows = [[(x + math.cos(a) * q, y, z + math.sin(a) * q) for a in [2 * math.pi * i / sides for i in range(sides)]] for y, q in ((-25, r * 1.2), (0, r * 1.1), (h * .5, r))]
    top = [h - broken * (0.5 + 0.5 * math.sin(i * 6.283 / sides + seed)) * rnd.uniform(.7, 1.1) for i in range(sides)]; ring = lambda q, d=0: [(x + math.cos(2 * math.pi * i / sides) * q, top[i] + d, z + math.sin(2 * math.pi * i / sides) * q) for i in range(sides)]
    k.loft([p[::-1] for p in rows] + [ring(r)[::-1], ring(r * .78)[::-1], ring(r * .76, -9)[::-1]], (False, True))
    if not broken:
        for i in range(0, sides, 2): a = 2 * math.pi * (i + .5) / sides; k.box(x + math.cos(a) * r * .9, h + 1.4, z + math.sin(a) * r * .9, r * .3, 3, r * .3)
    k.c(DARK, .9, 0)
    for y in (h * .3, h * .6): 
        for i in range(4): a = i * 1.571 + .4; k.box(x + math.cos(a) * r * 1.02, y, z + math.sin(a) * r * 1.02, 1.2, 3.4, 1.2)
def wall(k, a, b, h, seed, thick=4):
    rnd = random.Random(seed); n = max(2, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 6)); dx, dz = (b[0] - a[0]) / n, (b[1] - a[1]) / n; L = math.hypot(dx, dz); ox, oz = -dz / L * thick / 2, dx / L * thick / 2; hs = [h * (1 if rnd.random() < .72 else rnd.uniform(.35, .85)) for _ in range(n + 1)]
    k.c(STONE, .95, 0).loft([[(a[0] + dx * i + ox, -25, a[1] + dz * i + oz), (a[0] + dx * i + ox, hs[i], a[1] + dz * i + oz), (a[0] + dx * i - ox, hs[i], a[1] + dz * i - oz), (a[0] + dx * i - ox, -25, a[1] + dz * i - oz)] for i in range(n + 1)])
    for i in range(n):
        if hs[i] == h and hs[i + 1] == h: k.box(a[0] + dx * (i + .5) + ox * .8, h + 1, a[1] + dz * (i + .5) + oz * .8, 2.6, 2.2, 2.6)

def wonders():
    k = W()
    def at(i): k.move = lambda p: (p[0] + i * GAP, p[1], p[2]); k.begin(NAMES[i], (i * GAP, 0, 0))
    at(0); c = [(-46, -34), (40, -42), (52, 30), (4, 50), (-48, 34)]
    for i, (x, z) in enumerate(c): wall(k, (x, z), c[(i + 1) % 5], 15, i); tower(k, x, z, 8.5, 27 if i != 2 else 19, 12 if i in (2, 4) else 0, i + 2)
    k.c(STONE, .95, 0).box(-6, 12, -4, 25, 74, 23, .3); 
    for x in (-1, 1):
        for z in (-1, 1): tower(k, -6 + x * 12, -4 + z * 11, 3.6, 57, 14 if x > 0 and z > 0 else 0, 3, 12)
    k.c(DARK, .9, 0)
    for y in (14, 26, 38):
        for i in (-1, 0, 1): k.box(-6 + i * 7, y, -15.6, 1.8, 4.4, .5); k.box(-6 + i * 7, y, 7.6, 1.8, 4.4, .5)
    gable(k, 24, 10, 13, 26, 9, 7, SLATE, STONE); k.c(DARK, .9, 0).box(-4, 5, -39, 6, 10, 9)
    at(1); k.c(STONE, .95, 0).tube([(-22, 13), (1, 11), (3, 10)], 20, axis='y', close=(False, True))
    for i in range(6): y0, y1 = 3 + i * 5.6, 8.6 + i * 5.6; k.c(WHITE if i % 2 else RUST, .7, 0).tube([(y0, 5.4 - i * .32), (y1, 5.4 - (i + 1) * .32)], 24, axis='y', close=(False, True))
    k.c(DARK, .6, .3).tube([(36.4, 5.2), (37.2, 5.2)], 24, axis='y', close=(True, True)); k.c(GLASS, .2, .3, 'window').tube([(37.2, 2.6), (41.6, 2.6)], 12, axis='y', close=(True, True)); k.c(RUST, .6, .2).tube([(41.6, 3.4), (43.4, 2.2), (45.4, .3)], 16, axis='y', close=(True, True)); gable(k, 12, 2, 8, 11, 4, 3, TILE, WHITE)
    at(2); k.c(STONE, .95, 0).box(0, -8, 0, 32, 22, 32, .4); k.box(0, 1.6, -19, 9, 3, 8)
    for i in range(5):
        w = 19 - i * 2.7; y = 3 + i * 8.6; k.c(RUST, .7, 0).box(0, y + 3, 0, w, 6, w); k.c(WHITE, .8, 0)
        for s in (-1, 1): k.box(s * w * .26, y + 3, 0, w * .26, 3.6, w + .3); k.box(0, y + 3, s * w * .26, w + .3, 3.6, w * .26)
        k.c(GLASS, .2, .2, 'window')
        for s in (-1, 1): k.box(s * w * .26, y + 3, 0, w * .16, 2.4, w + .6); k.box(0, y + 3, s * w * .26, w + .6, 2.4, w * .16)
        k.c(SLATE, .7, .1); e = w / 2 + 4.6; q = w / 2 - .6; rim = []
        for a in range(4):  # roof edge, lifted at the corners
            for t in (0, .25, .5, .75): u = -1 + 2 * t; lift = 1.9 * abs(u)**3; p = [(u, -1), (1, u), (-u, 1), (-1, -u)][a]; rim.append((p[0], p[1], lift))
        k.loft([[(x * e, y + 5.7 + l, z * e) for x, z, l in rim][::-1], [(x * e, y + 6.3 + l, z * e) for x, z, l in rim][::-1], [(x * (q + e) / 2.1, y + 7.2 + l * .25, z * (q + e) / 2.1) for x, z, l in rim][::-1], [(x * q, y + 9, z * q) for x, z, l in rim][::-1]])
    k.c(YELLOW, .35, .8).tube([(46, 1.1), (48, .5), (49, 1.3), (50, .5), (51, 1), (52, .4), (57, .1)], 12, axis='y', close=(True, True))
    at(3); k.c(CONCRETE, .9, 0).tube([(-18, 16), (4, 15)], 32, axis='y', close=(False, True)); k.c(WHITE, .5, .2).box(0, 13, 0, 13, 20, 13, .5, .7)
    for s in (-1, 1): k.c(STEEL, .5, .5).box(s * 9, 21, 0, 3, 24, 9, .3, .6)
    tip = math.radians(38); R = 31; D = lambda r, a, y: (math.cos(a) * r, 36 + y * math.cos(tip) + math.sin(a) * r * math.sin(tip), -y * math.sin(tip) + math.sin(a) * r * math.cos(tip)); N = 40; dish = lambda up: [[D(r, 2 * math.pi * i / N, r * r / 62 + up) for i in range(N)] for r in (1, 6, 12, 18, 24, 29, R)]
    k.c(WHITE, .45, .1).loft([p[::-1] for p in dish(0)] + dish(-.8)[::-1] and [p[::-1] for p in dish(0) + dish(-.8)[::-1]], (True, True))
    for i in range(16): a = 2 * math.pi * i / 16; k.c(STEEL, .5, .5).loft([[D(r, a + d, r * r / 62 - w) for d, w in ((-.012, .7), (.012, .7), (.012, w1), (-.012, w1))] for r, w1 in ((3, 6), (16, 4), (30, 1.4))])
    for i in range(3): a = 2.094 * i; k.loft([[D(r, a + d / max(r, 1), y + e) for d, e in ((-.3, 0), (0, .5), (.3, 0), (0, -.5))] for r, y in ((27, 12), (1.5, 25))])
    k.loft([[D(r, 2 * math.pi * i / 10, y) for i in range(10)][::-1] for r, y in ((2.2, 23), (2.4, 27), (1, 28))]); k.c(CONCRETE, .9, 0).box(34, 2, 14, 18, 16, 12, .2); k.c(GLASS, .2, .3, 'window').box(34, 6, 7.9, 14, 1.8, .3)
    at(4)
    for i in range(7): k.c(SAND if i % 2 else PLASTER, .95, 0).box(0, -6 + i * 9.4 if i else -12, 0, 150 - i * 19, 10 if i else 26, 150 - i * 19, .5, .97)
    for s, ax in ((-1, 0), (1, 0), (-1, 1), (1, 1)):  # stairs up each side
        rows = [(75.5 * s, 0), (12 * s, 56)]; f = lambda u, d, y: (d, y, u) if ax == 0 else (u, y, d); rr = [[f(u, d, y + e) for d, e in ((-7, -8), (-7, 3), (7, 3), (7, -8))] for u, y in rows]; k.c(CONCRETE, .95, 0).loft(rr); 
        for d in (-8, 8): k.c(STONE, .95, 0).loft([[f(u, d + q, y + e) for q, e in ((-1.2, -8), (-1.2, 5), (1.2, 5), (1.2, -8))] for u, y in rows])
    k.c(PLASTER, .9, 0).box(0, 62, 0, 20, 14, 20, .3, .94); k.c(DARK, .9, 0).box(0, 60, 0, 5, 9, 20.6); k.box(0, 60, 0, 20.6, 9, 5); k.c(TILE, .8, 0).box(0, 71, 0, 24, 4, 24, .3, .8); k.c(YELLOW, .3, .9).tube([(73, 3), (76, 3.4), (80, .2)], 4, axis='y', close=(True, True))
    for x in (-1, 1):
        for z in (-1, 1): k.c(SAND, .95, 0).box(x * 96, 12, z * 96, 7, 48, 7, .3, .55); k.c(YELLOW, .3, .9).tube([(36, 2.7), (40, .1)], 4, x * 96, z * 96, (True, True), axis='y')
    at(5); rnd = random.Random(8)  # half-buried ribs you can fly through
    for i in range(15):
        z = -190 + i * 27; w = 46 * math.sin(math.pi * (i + 1.6) / 17)**.55; h = w * 1.45; miss = rnd.random(); a0, a1 = (-.25, math.pi + .25) if miss > .4 else (-.25, rnd.uniform(1.1, 2.1)) if miss > .2 else (rnd.uniform(1.0, 1.9), math.pi + .25); n = 16; rib = []
        for j in range(n + 1): a = a0 + (a1 - a0) * j / n; o = lambda q: (math.cos(a) * w * q, math.sin(a) * h * q - 4); (x0, y0), (x1, y1) = o(1), o(.93); rib.append([(x0, y0, z - 1.4), (x0, y0, z + 1.4), (x1, y1, z + 1.4), (x1, y1, z - 1.4)])
        k.c(RUST if i % 3 else HULL2, .8, .4).loft(rib)
    for a, z0, z1 in ((.35, -190, 150), (1.0, -190, 40), (1.571, -170, 95), (2.2, -60, 190), (2.8, -190, 190)):
        rows = [];
        for i in range(15):
            z = -190 + i * 27; w = 46 * math.sin(math.pi * (i + 1.6) / 17)**.55
            if z0 <= z <= z1: x, y = math.cos(a) * w * .965, math.sin(a) * w * 1.45 * .965 - 4; rows.append([(x - 1.1, y - 1.1, z), (x + 1.1, y - 1.1, z), (x + 1.1, y + 1.1, z), (x - 1.1, y + 1.1, z)])
        k.c(HULL2, .8, .4).loft(rows)
    for i, a, b in ((2, .2, .95), (3, .2, .9), (4, 2.3, 2.9), (5, 2.2, 2.9), (8, .1, .8), (9, .1, 1.0), (11, 2.3, 3.0), (12, 2.2, 3.0)):  # hull plates still hanging on
        rows = []
        for j in range(7):
            q = a + (b - a) * j / 6; r = []
            for zi, s in ((0, 1.015), (1, 1.015), (1, 1.0), (0, 1.0)): z = -190 + (i + zi) * 27; w = 46 * math.sin(math.pi * (i + zi + 1.6) / 17)**.55; r.append((math.cos(q) * w * s, math.sin(q) * w * 1.45 * s - 4, z))
            rows.append(r)
        k.c(HULL, .75, .4).loft(rows)
    k.c(HULL2, .7, .5).tube([(-226, 13), (-200, 17), (-180, 16)], 20, -64, 6, (True, True)); k.c(DARK, .8, .2).tube([(-227, 9), (-212, 8)], 20, -64, 6, (False, True)); k.c(HULL2, .75, .4).box(66, 8, 60, 10, 60, 34, .4, .5)
    k.end(); return k

if __name__ == '__main__':
    from scenery import gable
    shots = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None
    reset(); out = os.path.join(ROOT, 'public', 'models', 'wonders.glb'); k = wonders(); ob = k.build('wonders', 34)
    unwrap(ob, .001); m = bake(ob, 2048, [('POSITION', 1), ('NORMAL', 1), ('EMIT', 1), ('AO', 20)], 14)
    c, orm, n = paint(m, 3.2, 5.3, .5); a, o, n = picture('colour', c**(1 / 2.2)), picture('orm', orm, False), picture('normal', n, False)
    for mat in ob.data.materials:
        if mat.name == 'window': plain(mat, (.03, .05, .07), .15, .3)
        else: dress(mat, a, o, n)
    split(k); export(out, 76)
    if shots:
        bpy.context.scene.cycles.samples = 12; A = []
        for i, nm in enumerate(NAMES):
            q = (95, 45, 62, 75, 160, 210)[i]; p = os.path.join(shots, f'w-{nm}.png'); shot(p, (i * GAP, q * .3, 0), (i * GAP - q * 1.2, q * .8, -q * 1.4), (400, 330), 40); im = bpy.data.images.load(p); A.append(np.array(im.pixels[:]).reshape(330, 400, 4))
        A = np.concatenate([np.concatenate(A[3:], 1), np.concatenate(A[:3], 1)], 0); im = bpy.data.images.new('sheet', 1200, 660); im.pixels.foreach_set(A.astype(np.float32).ravel()); im.filepath_raw = os.path.join(shots, 'wonders.png'); im.file_format = 'PNG'; im.save()
