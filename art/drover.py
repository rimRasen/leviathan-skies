"""Builds the DROVER, a carrier 1,100 m long that you fly through, in Blender.   python art/drover.py [--shots folder]

Its solid shape is in src/data/leviathans.ts: keep the two in step. What you see may stand out from that by a few metres at most.
One tiling picture of plates covers everything, so it stays sharp 40 m from a wall. Colour, grime in the corners and the tunnel's
lamplight are stored in the corners of the shapes. Made in two halves, 'front' and 'rear', which part at CUT when it falls.
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from world import PAL, W

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models', 'drover.glb')
CUT, TILE = -110, 48  # where its back breaks (z), and how many metres one picture covers
HULL, DARK, PALE, RUST, AMBER, BLACK, STEEL = (.60, .66, .70), (.27, .31, .35), (.86, .87, .84), (.66, .22, .10), (.88, .58, .10), (.09, .10, .115), (.45, .47, .49)

class D(W):
    def __init__(self): super().__init__(); self.parts = ['front', 'rear']; self.pivot = {'front': (0, 0, 0), 'rear': (0, 0, 0)}; self.part = 'rear'
    def c(self, colour, *_, mat='hull'): return self.use(mat, *(PAL[colour] if isinstance(colour, int) else colour))
    def at(self, z): self.part = 'front' if z < CUT else 'rear'; return self
    def block(self, x0, x1, y0, y1, z0, z1, bevel=0, taper=1): self.at((z0 + z1) / 2); self.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, abs(x1 - x0), y1 - y0, z1 - z0, bevel, taper)
    def both(self, x0, x1, *a, **k):
        for s in (1, -1): self.block(min(s * x0, s * x1), max(s * x0, s * x1), *a, **k)
    def beam(self, sections):
        """A closed shape from (z, outline) pairs. Outlines all have the same number of corners."""
        for front in (True, False):
            rows = [(z, o) for z, o in sections if (z <= CUT if front else z >= CUT)]
            if len(rows) > 1: self.part = 'front' if front else 'rear'; self.loft([[(x, y, z) for x, y in o] for z, o in rows])

def steps(a, b, d, extra=()):
    n = max(1, round((b - a) / d)); return sorted(set([a + (b - a) * i / n for i in range(n + 1)] + [e for e in extra if a < e < b] + ([CUT] if a < CUT < b else [])))

def drover():
    k = D(); rnd = random.Random(11)
    # The four sides of the tunnel. Every 50 m the outside steps in for a seam, so the length can be read.
    def outside(z): return -3 if abs((z + 350) % 50) < 1e-6 and -349 < z < 349 else 0
    zs = sorted(set(steps(-350, 350, 25) + [z + d for z in range(-300, 350, 50) for d in (-3, 3)]))
    k.c(HULL).beam([(z, [(-130 - i, 45.03), (130 + i, 45.03), (130 + i, 72), (112 + i, 95 + i * .3), (-112 - i, 95 + i * .3), (-130 - i, 72)]) for z in zs for i in [outside(z)]])
    k.beam([(z, [(-96 - i, -80 - i * .3), (96 + i, -80 - i * .3), (130 + i, -58), (130 + i, -45.03), (-130 - i, -45.03), (-130 - i, -58)]) for z in zs for i in [outside(z)]])
    for s in (1, -1):
        lo, hi, deep = (85, 170, 108) if s > 0 else (-245, -160, 108)
        rows = []
        for z in sorted(set(zs + [lo, hi])):
            i = outside(z)
            o = lambda inner: [(s * inner, -45), (s * (130 + i), -45), (s * (130 + i), -21), (s * (124 + i), -17), (s * (124 + i), 17), (s * (130 + i), 21), (s * (130 + i), 45), (s * inner, 45)]
            if z in (lo, hi): rows += [(z, o(80 if z == lo else deep)), (z, o(deep if z == lo else 80))]
            else: rows.append((z, o(deep if lo < z < hi else 80)))
        k.beam(rows)
    # The skin of the tunnel: its own faces, lit by its lamps (see `light`).
    k.c(STEEL, mat='inner')
    # Ribs, pipes and markings, all within 3 m of the walls.
    for z in range(-325, 350, 50):
        k.c(DARK, mat='inner'); k.block(-80, 80, 42.6, 45, z - 2, z + 2); k.block(-80, 80, -45, -43.6, z - 2, z + 2)
        for s in (1, -1):
            if not (85 < z < 170 if s > 0 else -245 < z < -160): k.block(min(s * 77.4, s * 80), max(s * 77.4, s * 80), -45, 45, z - 2, z + 2)
    for a, b in ((-345, -245), (-160, 345)): k.c(RUST, mat='inner'); [k.block(-80, -77.8, y, y + 3, a2, b2) for y in (18, 24) for a2, b2 in zip(steps(a, b, 30)[:-1], steps(a, b, 30)[1:])]
    for a, b in ((-345, 85), (170, 345)): k.c(AMBER, mat='inner'); [k.block(77.8, 80, y, y + 3, a2, b2) for y in (-26, -20) for a2, b2 in zip(steps(a, b, 30)[:-1], steps(a, b, 30)[1:])]
    k.c(PALE, mat='inner')
    for z in range(-335, 345, 34): k.block(-2, 2, -45, -44.7, z, z + 18)
    k.c(AMBER, mat='inner')
    for z in (-310, -60, 60, 300):  # arrows on the floor: the way out
        for s in (1, -1): k.at(z).loft([[(s * x, y, z + dz) for x, dz in ((3, -16), (30, 8), (30, 20), (3, -4))] for y in (-45, -44.7)])
    # Works around each reactor.
    for s, mid in ((1, 127.5), (-1, -202.5)):
        for dz in (-34, -26, 26, 34):
            k.c(DARK, mat='inner').block(min(s * 100, s * 108), max(s * 100, s * 108), -45, 45, mid + dz - 2, mid + dz + 2)
        k.c(AMBER, mat='inner')
        for y in (-40, 38): k.block(min(s * 78, s * 80), max(s * 78, s * 80), y, y + 3, mid - 42, mid - 38); 
        for y in (-30, 26): k.c(STEEL, mat='inner').block(min(s * 96, s * 108), max(s * 96, s * 108), y, y + 5, mid - 40, mid + 40)
    # Frames round both mouths, striped.
    for z, n in ((353, 1), (-353, -1)):
        for i in range(12):
            k.c(AMBER if i % 2 else BLACK); x = -88 + i * 176 / 12
            for y0, y1 in ((45.5, 54), (-54, -45.5)): k.block(x, x + 176 / 12, y0, y1, min(z, z - n * 6), max(z, z - n * 6))
        for i in range(7):
            k.c(BLACK if i % 2 else AMBER); y = -45.5 + i * 13
            k.both(80.5, 89, y, y + 13, min(z, z - n * 6), max(z, z - n * 6))
    # Back: a raised spine, landing marks, pipes and housings. Clear of the guns and vents.
    busy = [(sx * 95, z, 24) for sx in (1, -1) for z in (-290, 290)] + [(x, z, 26) for x, z in ((-45, -230), (45, -230), (-45, 0), (45, -60), (-45, 230), (45, 230))] + [(66, 140, 66)]
    free = lambda x, z, r: all(max(abs(x - bx), abs(z - bz)) > br + r for bx, bz, br in busy) and abs(z - CUT) > r + 2
    k.c(DARK)
    for z0, z1 in ((-340, -245), (-240, CUT - .5), (CUT + .5, -20), (-15, 100), (105, 220), (225, 340)): k.block(-14, 14, 94, 100, z0, z1, 3, .8)
    k.c(PALE)
    for s in (1, -1):
        for z in range(-330, 340, 22):
            if free(s * 74, z + 6, 7): k.block(s * 74 - 1.2, s * 74 + 1.2, 94, 95.4, z, z + 12)
    for n in range(210):
        x, z, w, l = rnd.uniform(-106, 106), rnd.uniform(-338, 338), rnd.uniform(3, 13), rnd.uniform(3, 17)
        if abs(x) < 16 + w / 2 or not free(x, z, max(w, l) / 2): continue
        k.c(rnd.choice([HULL, HULL, DARK, STEEL, RUST])).block(x - w / 2, x + w / 2, 94, 95 + rnd.uniform(1, 5.5), z - l / 2, z + l / 2, .5, .9)
    # Sides: rows of ports, ducts, boats of plating. Clear of the bays.
    for s in (1, -1):
        for z in range(-335, 340, 10):
            if abs(abs(z) - 190) > 52 and abs(z - CUT) > 6:
                k.c((1, .82, .5), mat='lamp').block(min(s * 123.5, s * 124.6), max(s * 123.5, s * 124.6), 6, 8.4, z - 2.2, z + 2.2)
                if z % 3: k.block(min(s * 123.5, s * 124.6), max(s * 123.5, s * 124.6), -4, -1.6, z - 2.2, z + 2.2)
        for n in range(80):
            z, y, h, l = rnd.uniform(-335, 335), rnd.choice([rnd.uniform(24, 64), rnd.uniform(-56, -24)]), rnd.uniform(2, 9), rnd.uniform(4, 26)
            if abs(z - CUT) < l / 2 + 2 or (abs(abs(z) - 190) < 44 + l / 2 and abs(y) < 30 + h) or (-66 - l / 2 < z < 146 + l / 2 and -4 < y < 36): continue
            k.c(rnd.choice([HULL, DARK, DARK, STEEL])).block(min(s * 129, s * (130 + rnd.uniform(1, 4.5))), max(s * 129, s * (130 + 3)), y - h / 2, y + h / 2, z - l / 2, z + l / 2, .4)
        k.c(RUST)
        for a, b in zip(steps(-350, 350, 50)[:-1], steps(-350, 350, 50)[1:]): k.block(min(s * 129.5, s * 131), max(s * 129.5, s * 131), 60, 68, a + 1, b - 1)
    # Belly: keel and tanks.
    k.c(DARK)
    for z0, z1 in ((-330, CUT - .5), (CUT + .5, 90), (96, 335)): k.block(-20, 20, -86, -79, z0, z1, 4)
    for n in range(90):
        x, z, w, l = rnd.uniform(-86, 86), rnd.uniform(-335, 335), rnd.uniform(5, 18), rnd.uniform(6, 26)
        if abs(x) < 22 + w / 2 or abs(z - CUT) < l / 2 + 2: continue
        k.c(rnd.choice([HULL, DARK, STEEL])).block(x - w / 2, x + w / 2, -80 - rnd.uniform(1, 5), -79, z - l / 2, z + l / 2, .4)
    # Prongs at the bow: plated blades, closing a little towards their tips.
    for s in (1, -1):
        def blade(z):
            t = max(0, (-z - 470) / 80); w = 1 - .45 * t; x0, x1 = 92 + 6 * t, 92 + 6 * t + 43 * w; top, bottom = 40 - 22 * t, -55 + 26 * t; c = 9 * w
            return [(s * x, y) for x, y in ((x0, bottom + c), (x0 + c, bottom), (x1 - c, bottom), (x1, bottom + c), (x1, top - c), (x1 - c, top), (x0 + c, top), (x0, top - c))]
        k.c(HULL).beam([(z, blade(z)) for z in steps(-550, -345, 18)])
        for z in range(-520, -360, 20):
            k.c(DARK).block(min(s * 91, s * 93), max(s * 91, s * 93), -34, 18, z - 6, z + 6, .5)
            k.c((1, .82, .5), mat='lamp').block(min(s * 90.4, s * 91.2), max(s * 90.4, s * 91.2), 22, 24, z - 5, z + 5)
        k.c(RUST); [k.block(min(s * 100, s * 126), max(s * 100, s * 126), 39.5, 41, z, z + 14) for z in range(-465, -360, 28)]
        # Engine housings: four-sided pods with a dark ring and a hot throat behind.
        def pod(z, grow=1):
            cx, cy, w, h = 125, 2.5, 30 * grow, 62 * grow; c = 14 * grow
            return [(s * (cx + x), cy + y) for x, y in ((-w, -h + c), (-w + c, -h), (w - c, -h), (w, -h + c), (w, h - c), (w - c, h), (-w + c, h), (-w, h - c))]
        k.c(HULL).beam([(z, pod(z, g)) for z, g in ((345, .9), (372, 1), (400, 1), (402, .965), (408, .965), (410, 1), (440, 1), (470, 1), (472, .965), (478, .965), (480, 1), (510, 1), (528, .94))])
        k.c(BLACK).beam([(527, pod(0, .9)), (546, pod(0, .8))])
        k.c((.55, .8, 1), mat='lamp-engine').beam([(545.8, pod(0, .7)), (547, pod(0, .68))])
        for z in range(380, 520, 15):
            k.c(DARK).block(min(s * 154, s * 157), max(s * 154, s * 157), -30, 36, z - 4, z + 4, .5)
        # Wings, thick at the root, with a tip pod.
        old = k.move; k.part = 'rear'
        k.move = lambda p, s=s: (s * p[0], 16 + p[1], p[2])
        k.c(HULL).foil([[128, -60], [420, 20], [420, 118], [128, 140]], 20, 0, 1, 0, .8, 16); k.c(DARK).foil([[128, -60], [420, 20], [420, 118], [128, 140]], 19, 0, 1, .82, 1, 16)
        k.move = old
        k.c(DARK).beam([(z, [(s * (412 + r * math.cos(a)), 16 + r * math.sin(a)) for a in [i * math.pi / 4 for i in range(8)]]) for z, r in ((2, 2), (16, 8), (60, 10.5), (118, 9), (134, 5))])
        k.c((.55, .8, 1), mat='lamp-engine').block(s * 412 - 2.5, s * 412 + 2.5, 13.5, 18.5, 133, 135)
        for x in range(160, 400, 40): k.c(RUST if x == 360 else STEEL).block(min(s * x, s * (x + 14)), max(s * x, s * (x + 14)), 25, 28, 30, 74, .5)
    # Bridge: stepped, with rows of lit windows and a mast.
    k.part = 'rear'; k.c(HULL).prism([[46, 96], [87, 96], [87, 186], [46, 186]], 94, 140, 3); k.prism([[49, 96], [84, 96], [84, 170], [49, 170]], 139, 168, 3); k.c(DARK).prism([[44, 91], [88, 91], [88, 130], [44, 130]], 166, 180, 3); k.c(HULL).prism([[56, 100], [78, 100], [78, 140], [56, 140]], 179, 190, 2)
    k.c((1, .82, .5), mat='lamp')
    for y, z, x0, x1, n in ((173, 90.6, 47, 85, 12), (158, 95.6, 52, 81, 9), (148, 95.6, 52, 81, 9), (126, 95.6, 50, 83, 10), (114, 95.6, 50, 83, 10)):
        for i in range(n): a = x0 + (x1 - x0) * (i + .5) / n; k.block(a - 1.1, a + 1.1, y - 1.3, y + 1.3, z, z + 1)
    for y, x0, x1, z0, z1 in ((173, 43.6, 88.4, 95, 126), (158, 48.6, 84.4, 102, 164), (126, 45.6, 87.4, 102, 180), (114, 45.6, 87.4, 102, 180)):
        for z in range(z0, z1, 6): k.block(x0, x0 + .8, y - 1.2, y + 1.2, z, z + 3); k.block(x1 - .8, x1, y - 1.2, y + 1.2, z, z + 3)
    k.c(STEEL).block(66, 68, 188, 222, 118, 120, .3, .5); k.block(58, 76, 205, 206, 118.4, 119.6); k.block(61, 73, 212, 213, 118.4, 119.6); k.c(PALE).dish(67, 196, 132, 9, 3, 20)
    # What shows when its back breaks: decks, hot edges and bent beams, hidden inside the other half until then.
    for part, n in (('front', 1), ('rear', -1)):
        k.part = part; z = CUT - n * .6
        for x0, x1, y0, y1 in ((-108, 108, 48, 90), (-92, 92, -76, -48), (84, 122, -43, 43), (-122, -84, -43, 43)):
            k.c((1, .30, .06), mat='lamp'); k.box((x0 + x1) / 2, (y0 + y1) / 2, z + n * .8, x1 - x0, y1 - y0, .5)
            k.c(BLACK)
            for i in range(round((x1 - x0) / 13)):
                x, l = x0 + 6 + i * 13, rnd.uniform(5, 26); k.box(x, (y0 + y1) / 2, z + n * l / 2, 3.4, y1 - y0 - 2, l)
            for y in range(int(y0) + 8, int(y1), 14): k.box((x0 + x1) / 2, y, z + n * 3, x1 - x0, 2.4, 7)
    return k

def parts(k):
    """Small targets, each at the middle of its own space: a launch bay (facing +x), a vent (facing up), a reactor (facing -x)."""
    def named(n): k.parts.append(n); k.pivot[n] = (0, 0, 0); k.part = n
    def box(x, y, z, w, h, l, b=0): k.box(x, y, z, w, h, l, b)
    named('bay')
    k.c(BLACK); box(-3, 0, 0, 8, 38, 66)
    k.c((1, .82, .5), mat='lamp'); [box(1.3, y, 0, .8, 1.6, 60) for y in (16.5, -16.5)]; [box(1.3, 0, z, .8, 1.2, 9) for z in (-22, 0, 22)]
    for z in range(-40, 41, 10): k.c(AMBER if z % 20 else BLACK); [box(2, y, z, 13, 6, 10) for y in (22, -22)]
    for y in (-14, -5, 5, 14): k.c(AMBER if y in (-14, 5) else BLACK); [box(2, y, z, 13, 9.4, 6) for z in (42, -42)]
    k.c(DARK); [box(3, 27, z, 15, 5, 12, 1) for z in (-28, 0, 28)]; box(4, -27, 0, 17, 5, 78, 1)
    named('vent')
    k.c(DARK)
    for s in (1, -1): box(0, 1, s * 13, 32, 10, 6, 1.5); box(s * 13, 1, 0, 6, 10, 20, 1.5)
    k.c(BLACK); [box(0, 5, z, 21, 1.6, 2) for z in (-7, -2.4, 2.4, 7)]
    k.c(AMBER); [box(sx * 14, 6.4, sz * 14, 5, 1, 5) for sx in (1, -1) for sz in (1, -1)]
    named('reactor')
    k.c(DARK); [k.tube([(a, 8), (a + 3, 16), (a + 9, 16), (a + 12, 12)], 20, axis='y', close=(True, True)) for a in (13, -25)]
    k.c(STEEL)
    for i in range(6): a = i * math.pi / 3; box(13.5 * math.cos(a), 0, 13.5 * math.sin(a), 2.4, 28, 2.4)
    k.c(AMBER); [k.ring(14.6, 1.1, y) for y in (12.5, -12.5)]

def light(p):
    """How brightly the tunnel's lamps and its two open ends light a place inside it."""
    x, y, z = np.abs(p[:, 0]), np.abs(p[:, 1]), p[:, 2]
    lamp = 1 / (1 + (np.hypot(x - 78, y - 42) / 17) ** 2) * (.72 + .28 * np.cos((z + 325 - 25) * 2 * np.pi / 50))
    glow = sum(np.exp(-(np.hypot(z - m, (p[:, 0] - s * 88)) / 42) ** 2) for s, m in ((1, 100), (-1, -230)))
    return lamp, np.exp(-(350 - np.abs(z)).clip(0) / 70), glow

def tile(n=1024):
    """Plates that repeat every TILE metres: colour, roughness and bumps."""
    m = TILE / n; g = (np.arange(n) + .5) * m; u, v = np.meshgrid(g, g); rnd = np.random.default_rng(4)
    def noise(cells, sd):
        r = np.random.default_rng(sd).random((cells, cells)); a, b = u / TILE * cells, v / TILE * cells; i, j = a.astype(int), b.astype(int); f, h = a - i, b - j; f, h = f*f*(3-2*f), h*h*(3-2*h); q = lambda x, y: r[y % cells, x % cells]
        return (q(i, j) * (1-f) + q(i+1, j) * f) * (1-h) + (q(i, j+1) * (1-f) + q(i+1, j+1) * f) * h
    tone, height = np.ones((n, n)), np.zeros((n, n)); rows = [0, 8, 14, 24, 30, 40, 48]
    for a, b in zip(rows[:-1], rows[1:]):
        off, cuts = rnd.uniform(0, TILE), [0]
        while cuts[-1] < TILE - 14: cuts.append(cuts[-1] + rnd.choice([6, 9, 12, 15]))
        cuts.append(TILE); x = (u + off) % TILE; band = (v >= a) & (v < b); edge = np.minimum(v - a, b - v)
        for c, d in zip(cuts[:-1], cuts[1:]):
            q = band & (x >= c) & (x < d); e = np.minimum(edge, np.minimum(x - c, d - x))
            tone[q] *= rnd.uniform(.84, 1.06); up = rnd.choice([0, 0, .35]); height[q] += (up * np.clip((e - .1) / .12, 0, 1) - np.clip(1 - e / .16, 0, 1))[q]
            tone[q & (e < .14)] *= .45
            riv = q & (np.abs(e - .55) < .11) & (np.where(np.minimum(x - c, d - x) < edge, v, x) % 1.0 < .22); height[riv] += .3; tone[riv] *= .85
            if rnd.random() < .45 and d - c > 8:  # a hatch or a louvre
                hx, hy, hw, hh = rnd.uniform(c + 1.5, d - 5), a + 1.4, rnd.uniform(2, 3.4), min(3.4, b - a - 2.8); h = q & (x > hx) & (x < hx + hw) & (v > hy) & (v < hy + hh)
                if rnd.random() < .5: s = (v * 2.2) % 1 < .45; height[h & s] -= .8; tone[h & s] *= .4
                else: r = h & ((x < hx + .14) | (x > hx + hw - .14) | (v < hy + .14) | (v > hy + hh - .14)); height[r] -= .7; tone[r] *= .5; tone[h] *= rnd.choice([.8, 1.12])
    grime = noise(6, 1) * .5 + noise(17, 2) * .3 + noise(53, 3) * .2; streak = np.random.default_rng(9).random(n)[(u / m).astype(int)] * .5 + noise(48, 5) * .5
    tone *= 1 - .5 * np.clip(grime - .42, 0, 1) - .22 * np.clip(streak * noise(4, 8) - .28, 0, 1); rust = np.clip((noise(29, 6) * .6 + noise(90, 7) * .4 - .66) * 6, 0, 1) * .6
    c = np.repeat(np.clip(tone * .92, 0, 1)[..., None], 3, 2); c = c * (1 - rust[..., None]) + np.array([.42, .24, .14]) * rust[..., None] * tone[..., None]
    gy, gx = (np.roll(height, -1, 0) - np.roll(height, 1, 0)), (np.roll(height, -1, 1) - np.roll(height, 1, 1)); nrm = np.stack([-gx * 1.1, -gy * 1.1, np.ones_like(gx)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    return c, np.stack([np.ones_like(tone), np.clip(.52 + (grime - .5) * .5 + rust * .3, .2, 1), np.clip(.3 - rust * .3, 0, 1)], -1), nrm * .5 + .5

def finish(ob, reach=38):
    """Marks the tunnel's skin, cuts long faces, lays the picture on by the metre, and stores colour, corners' shade and lamplight."""
    me = ob.data; names = [m.name for m in me.materials]; inner = names.index('inner') if 'inner' in names else -1; lamp = [i for i, n in enumerate(names) if n.startswith('lamp')]; hull = names.index('hull')
    bm = bmesh.new(); bm.from_mesh(me); part = bm.faces.layers.int['part']; tone = bm.loops.layers.float_color['tone']
    for f in bm.faces:
        c = f.calc_center_median(); x, y, z = c.x, c.z, -c.y; n = f.normal
        inside = abs(z) < 349.5 and f.material_index == hull and f[part] < 2 and abs(x) < 108.5 and abs(y) < 45.1 and (n.x * x < -.5 * abs(x) and abs(x) > 79 or n.z * y < -.5 * abs(y) or (abs(n.y) > .9 and 80 < abs(x) < 108))
        if inside and inner >= 0:
            f.material_index = inner
            for l in f.loops: l[tone] = (*STEEL, 1)
    bm.normal_update(); limit = 26
    for _ in range(5):
        long = [e for e in bm.edges if e.calc_length() > limit and any(f.material_index not in lamp for f in e.link_faces)]
        if not long: break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    uv = bm.loops.layers.uv.new('uv')
    for f in bm.faces:
        n = [abs(f.normal.x), abs(f.normal.y), abs(f.normal.z)]; a = n.index(max(n))
        for l in f.loops:
            x, y, z = l.vert.co.x, l.vert.co.z, -l.vert.co.y; l[uv].uv = ((z, y) if a == 0 else (x, y) if a == 1 else (z, x)); l[uv].uv /= TILE
    bm.to_mesh(me); bm.free(); me.validate()
    shade = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); me.color_attributes.active_color = shade
    # Shade in the corners, seen by rays. The reach is short, so the broad flat sides stay clean.
    for m in me.materials: m.use_nodes = True
    s = bpy.context.scene; s.world.light_settings.distance = reach; s.cycles.samples = 48
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    count = len(me.loops); ao = np.empty(count * 4, np.float32); shade.data.foreach_get('color', ao); ao = ao.reshape(-1, 4)[:, 0]
    t = np.empty(count * 4, np.float32); me.attributes['tone'].data.foreach_get('color', t); t = t.reshape(-1, 4)[:, :3]
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); vi = np.empty(count, np.int32); me.loops.foreach_get('vertex_index', vi); p = co[vi][:, [0, 2, 1]] * [1, 1, -1]
    mat = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mat); size = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', size); mat = np.repeat(mat, size)
    out = t * (.22 + .78 * np.clip(ao, 0, 1) ** 1.3)[:, None]; l, day, glow = light(p)
    lit = np.array([1, .84, .62]) * (.10 + 1.15 * l)[:, None] + np.array([.75, .85, 1]) * (.6 * day)[:, None] + np.array([.25, .75, .95]) * (.9 * glow)[:, None]
    out = np.where((mat == inner)[:, None], t * (.45 + .55 * ao)[:, None] * lit, out); out = np.where(np.isin(mat, lamp)[:, None], t, out)
    shade.data.foreach_set('color', np.concatenate([np.clip(out, 0, 1), np.ones((count, 1))], 1).astype(np.float32).ravel())

if __name__ == '__main__':
    shots = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None
    reset(); k = drover(); parts(k); ob = k.build('drover', 34); finish(ob)
    c, o, n = tile(); c, o, n = picture('plates', c**(1 / 2.2)), picture('orm', o, False), picture('normal', n, False)
    for m in ob.data.materials:
        if m.name.startswith('lamp'): plain(m, (1, 1, 1), .5, 0)
        else: dress(m, c, o, n)
    for q in split(k): q.data.color_attributes.active_color = q.data.color_attributes['Color']
    export(OUT, 80)
