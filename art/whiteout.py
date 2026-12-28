"""Builds WHITEOUT, a manta ray of a ship 900 m across, in Blender.   python art/whiteout.py

Its solid shape is in src/data/leviathans.ts: keep the two in step. The wing and body are one smooth surface; everything else stands on it.
The lines called 'lamp-pulse' are dim until its pulse goes off (src/render/boss.ts).
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from drover import D, finish, tile

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models', 'whiteout.glb')
SKIN, DARK, BELLY, RUST, BLACK, STEEL, GLOW = (.84, .87, .89), (.22, .26, .31), (.42, .47, .53), (.55, .24, .14), (.07, .08, .10), (.45, .48, .51), (.45, .92, 1)

def curve(x, keys):
    """Smoothly between (x, value) pairs."""
    x = min(max(x, keys[0][0]), keys[-1][0])
    for (a, u), (b, v) in zip(keys[:-1], keys[1:]):
        if x <= b: t = (x - a) / (b - a); return u + (v - u) * t * t * (3 - 2 * t)
def line(x, keys):
    for (a, u), (b, v) in zip(keys[:-1], keys[1:]):
        if x <= b: return u + (v - u) * (x - a) / (b - a)
    return keys[-1][1]
front = lambda x: line(x, [(0, -334), (18, -331), (36, -318), (52, -288), (64, -244), (76, -206), (100, -172), (190, -106), (320, -18), (420, 52), (444, 84), (450, 112)])
back = lambda x: line(x, [(0, 292), (30, 290), (58, 268), (80, 226), (140, 206), (250, 196), (360, 206), (430, 204), (450, 170)])
top = lambda x: curve(x, [(0, 43), (34, 41), (104, 16), (250, 13), (400, 9), (450, 3)])
under = lambda x: curve(x, [(0, 36), (34, 34), (104, 13), (250, 10), (400, 6), (450, 2)])
def rise(x, t):
    """The profile from nose (0) to tail (1): round in front, flat where things stand, thin behind."""
    end = curve(x, [(0, .84), (110, .72)]); a = math.sqrt(max(0, 1 - (1 - min(1, t / .16)) ** 2)); b = 1 if t < end else 1 - .93 * ((t - end) / (1 - end)) ** 1.5
    return a * b
def at(x, t, side=1, lift=0):
    q = abs(x); f, b = front(q), back(q); return (x, side * ((top(q) if side > 0 else under(q)) * rise(q, t) + lift), f + (b - f) * t)
def spot(x, z, side=1, lift=0): f, b = front(abs(x)), back(abs(x)); return at(x, (z - f) / (b - f), side, lift)

def whiteout():
    k = D(); k.parts = ['body']; k.pivot = {'body': (0, 0, 0)}; k.part = 'body'; rnd = random.Random(5)
    ts = [0, .004, .015, .035, .07, .115, .16, .24, .32, .4, .5, .6, .7, .76, .82, .88, .94, 1]
    xs = [0, 9, 18, 27, 36, 44, 52, 58, 64, 70, 76, 88, 100, 118, 140, 165, 190, 215, 240, 265, 290, 320, 350, 380, 405, 420, 432, 444, 450]; xs = [-x for x in xs[:0:-1]] + xs
    # Back and belly are two sheets of one skin, so each has its own colour.
    k.c(SKIN).loft([[at(x, t) for t in ts] for x in xs], (False, False), False); k.c(BELLY).loft([[at(x, t, -1) for t in ts] for x in xs], (False, False), False)
    k.c(BLACK).loft([[at(x, 1), at(x, 1, -1)] for x in xs], (False, False), False)
    def strip(points, wide, high, side, colour, mat='hull'):
        """A raised band along places on the skin."""
        k.c(colour, mat=mat); rows = []
        for i, (x, z) in enumerate(points):
            (ax, az), (bx, bz) = points[max(0, i - 1)], points[min(len(points) - 1, i + 1)]; d = math.hypot(bx - ax, bz - az) or 1; nx, nz = -(bz - az) / d * wide / 2, (bx - ax) / d * wide / 2
            rows.append([spot(x + nx, z + nz, side, -1), spot(x + nx * .8, z + nz * .8, side, high), spot(x - nx * .8, z - nz * .8, side, high), spot(x - nx, z - nz, side, -1)])
        k.loft(rows)
    along = lambda s, share, a, b, n=26: [(s * x, front(x) + (back(x) - front(x)) * share) for x in [a + (b - a) * i / n for i in range(n + 1)]]
    for s in (1, -1):
        for side in (1, -1):
            # Dark armour behind the front edge, seams across the wing, and the lines that light up.
            strip(along(s, .075, 84, 436), 13, 1.6, side, DARK)
            strip(along(s, .93, 90, 420), 9, 1.4, side, DARK)
            strip(along(s, .17, 80, 428), 3, 1.2, side, GLOW, 'lamp-pulse')
            strip(along(s, .80, 90, 410), 2.4, 1.2, side, GLOW, 'lamp-pulse')
            for x in (132, 200, 265, 300, 372, 408): strip([(s * x, front(x) + (back(x) - front(x)) * (.2 + .57 * i / 12)) for i in range(13)], 1.6 if x in (200, 300) else 3.4, .9, side, GLOW if x in (200, 300) else DARK, 'lamp-pulse' if x in (200, 300) else 'hull')
        strip([(s * 27, z) for z in range(-285, 262, 14)], 2.4, 1.2, 1, GLOW, 'lamp-pulse'); strip([(s * 40, z) for z in range(-255, 240, 14)], 6, 1.8, 1, DARK)
        # Gills under the front of the body.
        for i in range(6): z = -250 + i * 17; strip([(s * (8 + 3.2 * j), z + j * 3.2) for j in range(12)], 5, 1.5, -1, BLACK); strip([(s * (10 + 3.2 * j), z + 4.6 + j * 3.2) for j in range(11)], 1.6, 1.6, -1, GLOW, 'lamp-pulse')
        # Horns beside the mouth, curling in.
        def horn(t):
            z = -210 - 148 * t; r = 13 * (1 - .55 * t * t); return [(s * (57 - 9 * t * t + r * .75 * math.cos(a)), 2 - 9 * t + r * 1.15 * math.sin(a), z) for a in [i * math.pi / 6 for i in range(12)]]
        k.c(SKIN).loft([horn(i / 12) for i in range(13)]); k.c(DARK).loft([[(x, y, z) for x, y, z in horn(1)], [(s * (48 + (abs(x) - 48) * .5), -7 + (y + 7) * .5, z - 6) for x, y, z in horn(1)]])
        k.c(GLOW, mat='lamp-pulse').box(s * 60.5, 6, -300, 9, 2.4, 40)
        # Fins, leaning out a little.
        old = k.move; k.move = lambda p, s=s: (s * (103 + p[1] + p[0] * .06), 8 + p[0], p[2])
        k.c(SKIN).foil([[0, 128], [98, 188], [98, 228], [0, 236]], 9, 0, 1, 0, .8, 8); k.c(DARK).foil([[0, 128], [98, 188], [98, 228], [0, 236]], 8.6, 0, 1, .82, 1, 8); k.move = old
        k.c(GLOW, mat='lamp-pulse').box(s * 109, 108, 208, 2.4, 3, 34)
        # Engines set into the back edge.
        for x, w in ((112, 26), (160, 22), (206, 18)):
            z = back(x); k.c(DARK).box(s * x, 0, z - 14, w * 1.5, 17 - x * .02, 46, 3); k.c(BLACK).box(s * x, 0, z + 9, w * 1.3, 12, 3); k.c((.55, .8, 1), mat='lamp-engine').box(s * x, 0, z + 11, w * 1.1, 7, 1.5)
        # Pads under the guns and storm makers.
        for x, z, r, side in ((165, -30, 21, 1), (330, 115, 19, 1), (235, 70, 13, 1), (110, 90, 13, -1)):
            y = spot(x, z, side)[1]; k.c(DARK).tube([(y - 5 * side, r + 3), (y + 1.6 * side, r + 2), (y + 2.4 * side, r)], 20, s * x, z, (True, True), 'y')
    for z, r, side in ((-170, 14, 1), (150, 14, 1), (-150, 13, -1), (70, 24, -1)): y = spot(0, z, side)[1]; k.c(DARK).tube([(y - 5 * side, r + 3), (y + 1.6 * side, r + 2), (y + 2.4 * side, r)], 20, 0, z, (True, True), 'y')
    # Mouth, and the tail with its row of lamps.
    k.c(BLACK).box(0, 0, -331, 60, 9, 7); k.c(GLOW, mat='lamp-pulse'); [k.box(x, 0, -335, 3, 5, 1.4) for x in range(-24, 25, 8)]
    k.c(DARK).loft([[(r * 1.5 * math.cos(a), 2 + r * math.sin(a), z) for a in [i * math.pi / 6 for i in range(12)]] for z, r in ((262, 19), (292, 15), (318, 10), (344, 6), (352, 2))])
    k.c(GLOW, mat='lamp-pulse'); [k.box(0, 2 + (352 - z) * .24 + 1.5, z, 2.6, 2.4, 6) for z in range(296, 345, 12)]
    # A spine of housings, then small works all over.
    pads = [(sx * x, z, r) for sx in (1, -1) for x, z, r in ((165, -30, 26), (330, 115, 24), (235, 70, 18), (110, 90, 18))]
    for z in range(-300, 270, 38):
        if min(abs(z + 170), abs(z - 150)) > 30: k.c(rnd.choice([DARK, STEEL])); k.box(0, spot(0, z)[1] + 1.5, z, 22, 7, 27, 2, .8)
    for side, mid, n in ((1, (0, -170, 150), 230), (-1, (0, -150, 70), 230)):
        for _ in range(n):
            x = rnd.uniform(-405, 405); t = rnd.uniform(.2, .78); _, y, z = at(x, t, side); w, l = rnd.uniform(3, 11), rnd.uniform(4, 18); r = max(w, l) / 2
            if any(math.hypot(x - px, z - pz) < pr + r for px, pz, pr in pads) or (abs(x) < 46 + w / 2 and (side > 0 or z < -120)) or any(math.hypot(x, z - m) < 28 + r for m in mid[1:]): continue
            h = rnd.uniform(1, 4); k.c(rnd.choice([SKIN, SKIN, DARK, STEEL, RUST] if side > 0 else [BELLY, BELLY, DARK, STEEL])).box(x, y + side * (h / 2 - 1), z, w, h + 2, l, .4)
    return k

def seeder(k):
    """A storm maker, on the back of the wing: a ring of throats round a drum."""
    k.parts.append('seeder'); k.pivot['seeder'] = (0, 0, 0); k.part = 'seeder'
    k.c(STEEL).tube([(-6, 15), (2, 15), (5, 12), (5, 0.5)], 24, close=(True, True), axis='y')
    k.c(DARK).tube([(4, 7.5), (13, 6), (15, 8), (17, 8), (17, 5.6), (9, 5)], 20, close=(False, True), axis='y')
    k.c(GLOW, mat='lamp-pulse').tube([(8.4, 5.2), (8.8, .3)], 20, close=(False, True), axis='y')
    for i in range(6):
        a = i * math.pi / 3; x, z = 11.4 * math.cos(a), 11.4 * math.sin(a)
        k.c(DARK).tube([(3, 3.6), (9, 3), (10.5, 3.8), (11.4, 3.8), (11.4, 2.8), (7, 2.4)], 12, x, z, (False, True), 'y'); k.c(RUST).box(x * 1.32, 4, z * 1.32, 3, 5, 3, .4)

if __name__ == '__main__':
    reset(); k = whiteout(); seeder(k); ob = k.build('whiteout', 34); finish(ob, 30)
    c, o, n = tile(); c, o, n = picture('plates', c**(1 / 2.2)), picture('orm', o, False), picture('normal', n, False)
    for m in ob.data.materials:
        if m.name.startswith('lamp'): plain(m, (1, 1, 1), .5, 0)
        else: dress(m, c, o, n)
    for q in split(k): q.data.color_attributes.active_color = q.data.color_attributes['Color']
    export(OUT, 80)
