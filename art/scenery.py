"""Builds towns, wind turbines, the canyon bridge and rocks in Blender.   python art/scenery.py [--shots folder]
Every object stands on y=0 at its own origin, with footings below for sloping ground. Metres, real size."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from world import *

SPAN = 560  # bridge length, sized for the canyon with its deck 215 m above the river (src/sim/landmarks.ts)

def gable(k, x, z, w, d, h, rise, roof, wall, over=.6):
    """House body with a pitched roof along z."""
    a, b = w / 2, d / 2
    k.c(wall, .9, 0).loft([[(x - a, -5, q), (x + a, -5, q), (x + a, h, q), (x, h + rise, q), (x - a, h, q)] for q in (z - b, z + b)])
    k.c(roof, .8, 0); o = over; s = rise / a
    for f in (-1, 1): k.loft([[(x, h + rise + .35, q), (x + f * (a + o), h - o * s + .35, q), (x + f * (a + o), h - o * s, q), (x, h + rise, q)] for q in (z - b - o, z + b + o)])

def windows(k, x, z, w, d, rows, n, m):
    k.c(GLASS, .2, .3, 'window')
    for y in rows:
        for f in (-1, 1):
            for i in range(n): k.box(x + (i - (n - 1) / 2) * w / n, y, z + f * d / 2, 1.1, 1.5, .16)
            for i in range(m): k.box(x + f * w / 2, y, z + (i - (m - 1) / 2) * d / m, .16, 1.5, 1.1)

def rock(k, size, seed):
    r = random.Random(seed); k.c(STONE, .95, 0); N, M = 16, 10
    lump = [(r.uniform(-1, 1), r.uniform(-.2, 1), r.uniform(-1, 1), r.uniform(.5, .95)) for _ in range(15)]
    rows = []
    for j in range(M + 1):
        b = math.pi * (j / M - .5); row = []
        for i in range(N):
            a = 2 * math.pi * i / N; d = np.array([math.cos(a) * math.cos(b), math.sin(b), math.sin(a) * math.cos(b)]); R = 1.25
            for x, y, z, c in lump:  # cut flat faces off a ball
                n = np.array([x, y, z]); n /= np.linalg.norm(n); q = float(d @ n)
                if q > .05: R = min(R, c / q)
            row.append((d[0] * R * size, d[1] * R * size * .85, d[2] * R * size * .8))
        rows.append(row)
    k.loft(rows)

def scenery():
    k = W(); n = 0
    def at(name, x=0, y=0, z=0):
        nonlocal n
        ox = n * 700; n += 1; k.move = lambda p: (p[0] + ox, p[1], p[2]); k.begin(name, (ox + x, y, z)); return ox
    at('house'); gable(k, 0, 0, 9, 12, 5.2, 3.6, TILE, PLASTER); windows(k, 0, 0, 9, 12, (1.7, 4.1), 3, 4); k.c(STONE, .9, 0).box(2, 8.2, 3, 1, 3.2, 1); k.c(RUST, .7, 0).box(0, 1.1, -6, 1.2, 2.2, .2)
    at('house2'); gable(k, 0, 0, 8, 15, 5, 3.4, SLATE, WHITE); gable(k, 6, 3, 7, 7, 3.4, 2.8, SLATE, WHITE); windows(k, 0, 0, 8, 15, (1.7, 4), 2, 5); k.c(STONE, .9, 0).box(-1.8, 7.8, -4, 1, 3, 1)
    at('block'); k.c(PLASTER, .9, 0).box(0, 4, 0, 14, 18, 20); k.c(TILE, .8, 0).loft([[(sx * a, y, sz * b) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for a, b, y in ((7.8, 10.8, 13), (7.8, 10.8, 13.4), (2, 5, 17.5))]); windows(k, 0, 0, 14, 20, (1.8, 5, 8.2, 11.2), 4, 6)
    at('barn'); gable(k, 0, 0, 14, 26, 6, 5.4, SLATE, RUST, .9); k.c(DARK, .8, 0).box(0, 2.4, -13, 5, 4.8, .3); k.c(STEEL, .4, .6).tube([(-4, 3), (13, 3), (15, 2), (15.8, .3)], 18, 12, 6, (True, True), axis='y')
    at('church'); gable(k, 0, 8, 12, 28, 9, 7, SLATE, STONE); k.c(STONE, .9, 0).box(0, 10, -9, 8, 30, 8, .2); k.c(SLATE, .6, .2).loft([[(sx * a, y, -9 + sz * a) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for a, y in ((4.6, 24.6), (4.2, 26), (.15, 45))])
    k.c(GLASS, .2, .3, 'window')
    for f in (-1, 1):
        for i in range(5): k.box(f * 6, 5, i * 5 - 2, .2, 5, 1.6)
        k.box(f * 4, 20, -9, .2, 4, 2.2); k.box(0, 20, -9 + f * 4, 2.2, 4, .2)
    at('hall'); k.c(STEEL, .6, .3).box(0, 2, 0, 30, 14, 60)
    for i in range(6): k.c(SLATE, .6, .3).loft([[(x, 9, z), (x, 13, z + .4), (x, 9.4, z + 9.6), (x, 9, z + 9.6)] for x, z in ((-15, i * 10 - 30), (15, i * 10 - 30))])
    k.c(CONCRETE, .9, 0).tube([(-4, 2.4), (38, 1.7), (38.4, 1.9), (39, 1.9)], 16, 21, 12, (False, False), axis='y'); k.c(DARK, .8, 0).box(0, 3, -30, 8, 6, .3)
    at('turbine'); k.c(CONCRETE, .9, 0).tube([(-6, 6), (.6, 5)], 20, axis='y', close=(False, True)); k.c(WHITE, .45, .1).tube([(0, 2.6), (30, 2.2), (82, 1.4)], 18, axis='y', close=(False, True)); k.box(0, 83.4, 1.5, 3.4, 3.6, 11, .7)
    ox = (n - 1) * 700; k.begin('turbine-rotor', (ox, 83.4, -5)); k.tube([(-7, .2), (-6, 1.3), (-4, 1.7)], 14, 0, 83.4, (True, True))
    for i in range(3):
        a = 2 * math.pi * i / 3; rows = []
        for r, c, t, w in ((1, .8, .8, .2), (6, 2.6, .5, .45), (18, 1.9, .28, .25), (39, .5, .08, .05)):
            rows.append([(math.cos(a) * r - math.sin(a) * u, 83.4 + math.sin(a) * r + math.cos(a) * u, -5.2 + v + u * w) for u, v in ((-c * .35, 0), (0, t), (c * .65, 0), (0, -t))])
        k.loft(rows)
    # Suspension bridge along x. The deck is at y=0; the towers go down to the river's banks.
    at('bridge'); H = SPAN / 2; T = 165
    k.c(CONCRETE, .9, 0).box(0, -.6, 0, SPAN + 80, 1.2, 22); k.c(DARK, .9, 0).box(0, .06, 0, SPAN + 80, .15, 17); k.c(RUST, .6, .3)
    for s in (-1, 1):
        k.box(0, -3, s * 9.5, SPAN + 60, 4, .8)
        for i in range(29): k.box(-H + i * 20, -3, 0, .7, 3.4, 19) if s > 0 else None
        for x in (-T, T): k.c(RUST, .6, .3).box(x, -62, s * 12.6, 8, 270, 5, .5, .8)
        k.c(DARK, .5, .4); pts = []
        for i in range(57):
            x = -H + i * 10; y = 68 - 58 * (1 - (x / T)**2) if abs(x) <= T else 68 - (abs(x) - T) / (H - T) * 66; pts.append((x, y))
        k.loft([[(x, y + .55 * a, s * 12 + .55 * b) for a, b in ((-1, 0), (0, 1), (1, 0), (0, -1))] for x, y in pts])
        for x, y in pts[2:-2:2]:
            if abs(abs(x) - T) > 8: k.box(x, y / 2, s * 12, .28, y, .28)
        k.c(RUST, .6, .3)
    for x in (-T, T):
        for y in (-14, 34, 66): k.c(RUST, .6, .3).box(x, y, 0, 5, 6, 24, .4)
        k.c(CONCRETE, .9, 0).box(x, -190, 0, 26, 70, 44, 2)
    at('rock'); rock(k, 10, 3); at('rock2'); rock(k, 10, 12)
    k.end(); return k

if __name__ == '__main__':
    shots = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None
    reset(); out = os.path.join(ROOT, 'public', 'models', 'scenery.glb'); k = scenery(); ob = k.build('scenery', 34)

    unwrap(ob, .001); m = bake(ob, 2048, [('POSITION', 1), ('NORMAL', 1), ('EMIT', 1), ('AO', 32)], 8)
    c, orm, n = paint(m, 2.2, 5.3, .3); a, o, n = picture('colour', c**(1 / 2.2)), picture('orm', orm, False), picture('normal', n, False)
    for mat in ob.data.materials:
        if mat.name == 'window': plain(mat, (.03, .05, .07), .15, .3)  # the game lights these at night
        else: dress(mat, a, o, n)
    split(k); export(out, 76)
    if shots:
        for i, nm in enumerate(('house', 'block', 'church', 'bridge', 'rock')):
            j = {'house': 0, 'block': 2, 'church': 4, 'bridge': 7, 'rock': 8}[nm]; q = 420 if nm == 'bridge' else 45
            shot(os.path.join(shots, f'sc-{nm}.png'), (j * 700, -30 if nm == 'bridge' else 8, 0), (j * 700 - q * .8, q * .35, -q), (420, 300), 40)
        sheet = [bpy.data.images.load(os.path.join(shots, f'sc-{nm}.png')) for nm in ('house', 'block', 'church', 'bridge', 'rock')]; A = np.concatenate([np.array(i.pixels[:]).reshape(300, 420, 4) for i in sheet], 1)
        im = bpy.data.images.new('sheet', A.shape[1], 300); im.pixels.foreach_set(A.astype(np.float32).ravel()); im.filepath_raw = os.path.join(shots, 'sc-sheet.png'); im.file_format = 'PNG'; im.save()
