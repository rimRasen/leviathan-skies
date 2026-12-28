"""Builds PLOUGH, a fortress 860 m long that crawls over the dunes, in Blender.   python art/plough.py

Its solid shape is in src/data/leviathans.ts: keep the two in step. y is 0 at its belly. The blades and legs go on far down, so they always reach the sand.
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from drover import D, finish, tile

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models', 'plough.glb')
SAND, PALE, DARK, RUST, AMBER, BLACK, STEEL, WARM, BLUE = (.74, .62, .44), (.86, .80, .68), (.27, .26, .26), (.56, .24, .11), (.90, .58, .10), (.08, .08, .09), (.48, .47, .45), (1, .80, .46), (.50, .82, 1)
LIFTERS = [(sx * 95, z) for sx in (1, -1) for z in (-210, 0, 210)]
GUNS = [(sx * x, z, r) for sx in (1, -1) for x, z, r in ((235, -340, 17), (235, 0, 17), (235, 370, 17), (150, -240, 17), (150, 270, 17), (110, -80, 20), (110, 80, 20))]

class P(D):
    def at(self, z): self.part = 'body'; return self
    def ring(self, outline, z): return [(x, y, z) for x, y in outline]
    def taper(self, x0, x1, z0, z1, y0, y1, dx, dz0, dz1):
        """A block whose sides lean in towards the top."""
        self.loft([[(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], [(x0 + dx, y1, z0 + dz0), (x1 - dx, y1, z0 + dz0), (x1 - dx, y1, z1 - dz1), (x0 + dx, y1, z1 - dz1)]])

def plough():
    k = P(); k.parts = ['body']; k.pivot = {'body': (0, 0, 0)}; k.part = 'body'; rnd = random.Random(8)
    free = lambda x, z, r: all(math.hypot(x - gx, z - gz) > gr + r for gx, gz, gr in GUNS)
    # The hull: a long slab with leaning shoulders and a step every 43 m, so its length can be read.
    zs = sorted(set([-430, -418, 418, 430] + [z + d for z in range(-387, 400, 43) for d in (-3, 0, 3)] + [-400, 400]))
    def side(z):
        i = 4 if (z + 387) % 43 == 0 and -390 < z < 390 else 0; n = 12 if abs(z) == 430 else 0
        return [(-262 + n, .02), (262 - n, .02), (279 - i - n, 14), (279 - i - n, 60 - n), (258 - i - n, 85 - n), (-258 + i + n, 85 - n), (-279 + i + n, 60 - n), (-279 + i + n, 14)]
    k.c(SAND).loft([k.ring(side(z), z) for z in zs])
    k.c(SAND).taper(-190, 190, -300, 330, 84, 130, 9, 22, 12)
    # Citadel: a stepped keep with rows of lit windows, funnels, masts.
    k.c(PALE).taper(-70, 70, 130, 300, 129, 172, 4, 5, 4); k.taper(-58, 58, 142, 282, 171, 206, 4, 5, 4); k.c(DARK).taper(-64, 64, 136, 220, 205, 220, 2, 2, 2); k.c(SAND).taper(-40, 40, 150, 210, 219, 234, 4, 4, 4)
    k.c(WARM, mat='lamp')
    for y, w, z0, z1, lean in ((140, 68.6, 131.6, 297.4, .09), (150, 67.7, 132.6, 296.4, .09), (160, 66.8, 133.8, 295.4, .09), (180, 56.8, 143.6, 280.6, .11), (192, 55.4, 145.4, 279.4, .11), (213, 63.4, 136.6, 218.4, .1)):
        for x in range(-54, 55, 9):
            if abs(x) < w - 5: k.box(x, y, z0, 5, 2.6, 1.6); k.box(x, y, z1, 5, 2.6, 1.6)
        for z in range(int(z0) + 8, int(z1) - 4, 11):
            for s in (1, -1): k.box(s * w, y, z, 1.6, 2.6, 6)
    k.c(STEEL).box(0, 262, 180, 3, 60, 3); k.box(0, 256, 180, 26, 1.6, 1.6); k.box(0, 270, 180, 16, 1.6, 1.6); k.box(26, 246, 196, 2, 28, 2); k.c(PALE).dish(-24, 236, 192, 12, 4, 20)
    for s in (1, -1):
        for z in (238, 262): k.c(DARK).tube([(200, 9), (236, 7.6), (237, 8.8), (243, 8.8), (243, 6.4), (232, 6)], 18, s * 32, z, (False, True), 'y'); k.c(RUST).tube([(224, 8.6), (229, 8.4)], 18, s * 32, z, axis='y')
    # A small town of sheds, tanks, cranes and pipes on the deck and the shoulders.
    keep = lambda x, z, r: free(x, z, r) and not (abs(x) < 78 + r and 118 - r < z < 312 + r)
    for lo, hi, y, x0, x1, n in ((-285, 318, 130, 0, 176, 210), (-415, 415, 85, 200, 254, 170), (-416, -304, 85, 0, 250, 90), (336, 416, 85, 0, 250, 60)):
        for _ in range(n):
            s = rnd.choice((1, -1)); x, z, w, l = s * rnd.uniform(x0, x1), rnd.uniform(lo, hi), rnd.uniform(5, 19), rnd.uniform(6, 26); r = math.hypot(w, l) / 2
            if not keep(x, z, r) or abs(x) + w / 2 > x1 + 2 or abs(x) - w / 2 < x0 - 4 and x0 > 0: continue
            h = rnd.choice([2, 3, 4, 6, 8, 11]); k.c(rnd.choice([SAND, SAND, PALE, DARK, STEEL, RUST])).box(x, y + h / 2 - .5, z, w, h + 1, l, 0, rnd.choice([1, 1, .85]))
            if h > 7 and rnd.random() < .6: k.c(WARM, mat='lamp').box(x, y + h * .6, z - l / 2 - .2, w * .5, 1.6, .6)
    for s in (1, -1):
        for z in (-190, -150, 20, 60):
            if keep(s * 48, z, 13): k.c(rnd.choice([PALE, RUST])).tube([(129, 12), (143, 12), (147, 8), (148, 1)], 20, s * 48, z, (True, True), 'y')
        k.c(STEEL)
        for x, z0, z1 in ((178, -210, 240), (70, -280, 100)): k.tube([(z0, 2), (z1, 2)], 8, s * x, 133, (True, True)); k.tube([(z0, 1.4), (z1, 1.4)], 8, s * (x - 5), 132.4, (True, True))
        # Cranes over the bow.
        k.c(AMBER).box(s * 150, 114, -384, 7, 58, 7, .5); k.box(s * 150, 143, -384, 5, 5, 74, .5, .8); k.c(DARK).box(s * 150, 137, -356, 10, 9, 12, 1)
        # Flanks: ports, ducts and plates.
        for z in range(-410, 415, 12):
            if (z + 387) % 43 > 6: k.c(WARM, mat='lamp').box(s * 279, 46, z, 1.6, 2.6, 5); k.box(s * 279, 26, z, 1.6, 2, 5) if z % 5 else None
        for _ in range(120):
            z, y, h, l = rnd.uniform(-405, 405), rnd.choice([rnd.uniform(17, 23), rnd.uniform(31, 41), rnd.uniform(50, 57)]), rnd.uniform(3, 7), rnd.uniform(5, 22); k.c(rnd.choice([SAND, PALE, DARK, STEEL, RUST])).box(s * 279, y, z, rnd.uniform(3, 7), h, l)
        # Skirts: hanging plates with a striped edge.
        for i, z in enumerate(range(-380, 380, 20)):
            k.c(DARK if i % 7 == 3 else SAND).box(s * 271, -15, z + 10, 12, 32, 18.6); k.c(AMBER if i % 2 else BLACK).box(s * 271, -32.5, z + 10, 13, 5, 18.6)
    # Bow: a dark brow with floodlights, and its name plate of stripes.
    k.c(DARK).taper(-250, 250, -430, -412, 60, 84, 6, 1, 0)
    for i in range(-11, 12): k.c(AMBER if i % 2 else BLACK).box(i * 20, 50, -430, 20, 9, 3)
    k.c(WARM, mat='lamp'); [k.box(x, 72, -430.5, 12, 5, 2) for x in range(-220, 221, 40)]; [k.box(x, 40, 430, 9, 4, 2) for x in range(-220, 221, 44)]
    # Exhausts at the stern.
    for s in (1, -1):
        for x in (70, 130, 190): k.c(DARK).tube([(418, 21), (436, 19)], 20, s * x, 46, (True, True)); k.c((1, .42, .12), mat='lamp-engine').tube([(435.5, 15), (437, 14)], 20, s * x, 46, (True, True))
    # Belly: girders, pipes, and lines of lamps that lead from end to end on both sides.
    for z in range(-408, 410, 43): k.c(DARK).box(0, -2.4, z, 520, 6, 5)
    for s in (1, -1):
        for x in (32, 158, 236): k.c(STEEL if x != 158 else RUST).box(s * x, -3, 0, 6, 8, 850)
        for x in (50, 140):
            for z in range(-415, 416, 16): k.c(WARM if x == 50 else BLUE, mat='lamp').box(s * x, -1.2, z, 3, 2.6, 8)
    for _ in range(330):
        x, z, w, l = rnd.uniform(-250, 250), rnd.uniform(-405, 405), rnd.uniform(5, 20), rnd.uniform(6, 24); r = max(w, l) / 2
        if any(math.hypot(x - a, z - b) < 27 + r for a, b in LIFTERS) or math.hypot(x, z - 105) < 34 + r or any(abs(abs(x) - q) < 4 + w / 2 for q in (50, 140)): continue
        h = rnd.uniform(1.5, 6); k.c(rnd.choice([SAND, DARK, DARK, STEEL, RUST])).box(x, -h / 2, z, w, h, l)
    for x, z in LIFTERS: k.c(DARK).tube([(-7, 25), (-3, 27), (1, 27)], 24, x, z, (True, True), 'y'); k.c(AMBER).tube([(-7.6, 23), (-7, 25)], 24, x, z, (True, False), 'y')
    k.c(DARK).tube([(-13, 27), (-8, 32), (1, 34)], 28, 0, 105, (True, True), 'y')
    # Ploughshares: a keen edge in front, flaring into a curved blade, scoured bright low down.
    for x0 in (-190, 0, 190):
        rows = []
        for y in (6, -30, -70, -110, -150, -190, -230, -280, -330, -420):
            t = min(1, max(0, (-y - 20) / 200)); w = 21 - 3 * t; tip = -419 + 14 * (1 - t); back = -331 - 22 * t
            rows.append([(x0, y, tip), (x0 + w * .55, y, tip + 24), (x0 + w, y, back - 26), (x0 + w, y, back), (x0 - w, y, back), (x0 - w, y, back - 26), (x0 - w * .55, y, tip + 24)])
        k.c(RUST).loft(rows[:5]); k.c(STEEL).loft(rows[4:])
        k.c(DARK); [k.box(x0, y, -374, 43.6, 6, 62) for y in (-8, -52, -96)]
        k.c(AMBER); [k.box(x0 + s * 21.6, -24, -350, 1.4, 14, 26) for s in (1, -1)]; k.c(WARM, mat='lamp'); [k.box(x0 + s * 22, y, -340, 1.4, 5, 4) for s in (1, -1) for y in (-40, -70, -100, -130)]
    # Tail legs: lattice posts with a broad ski.
    for s in (1, -1):
        for dx in (-9, 9):
            for dz in (-20, 20): k.c(DARK).box(s * 190 + dx, -207, 315 + dz, 5, 426, 5)
        for i in range(20): y = -10 - i * 21; k.c(RUST).box(s * 190, y, 315, 21, 3, 43); k.c(STEEL).loft([[(s * 190 + a * 9.5 + e, y - 21 * u, 315 + (20 - 40 * u) * (1 if i % 2 else -1) + f) for e, f in ((-1, -1.6), (1, -1.6), (1, 1.6), (-1, 1.6))] for u in (0, 1) for a in (1,)]); k.loft([[(s * 190 - 9.5 + e, y - 21 * u, 315 - (20 - 40 * u) * (1 if i % 2 else -1) + f) for e, f in ((-1, -1.6), (1, -1.6), (1, 1.6), (-1, 1.6))] for u in (0, 1)])
        k.c(WARM, mat='lamp'); [k.box(s * 190 + a * 11.6, y, 315, 1.2, 5, 5) for a in (1, -1) for y in (-30, -65, -100, -135)]
    return k

def lifter(k):
    """Hangs under the belly; built pointing up, and turned over in the game. A squat turbine with a glowing mouth."""
    k.parts.append('lifter'); k.pivot['lifter'] = (0, 0, 0); k.part = 'lifter'
    k.c(STEEL).tube([(-8, 15), (-3, 17), (5, 17), (8, 15), (8, 12), (3, 11)], 28, close=(True, False), axis='y')
    k.c(BLUE, mat='lamp').tube([(3.4, 11.2), (3.8, .3)], 28, close=(False, True), axis='y')
    k.c(DARK).tube([(2, 4), (8, 3), (10, .4)], 16, close=(False, True), axis='y')
    for i in range(8):
        a = i * math.pi / 4; c, s = math.cos(a), math.sin(a)
        k.c(DARK).loft([[(r * c - w * s, y, r * s + w * c) for w, y in ((-.7, 4), (.7, 5), (.7, 7), (-.7, 6))] for r in (3, 12)]); k.c(AMBER if i % 2 else RUST).box(17.4 * c, 1, 17.4 * s, 3, 8, 3)

if __name__ == '__main__':
    reset(); k = plough(); lifter(k); ob = k.build('plough', 34); finish(ob, 34, 44)
    c, o, n = tile(); c, o, n = picture('plates', c**(1 / 2.2)), picture('orm', o, False), picture('normal', n, False)
    for m in ob.data.materials:
        if m.name.startswith('lamp'): plain(m, (1, 1, 1), .5, 0)
        else: dress(m, c, o, n)
    for q in split(k): q.data.color_attributes.active_color = q.data.color_attributes['Color']
    export(OUT, 80)
