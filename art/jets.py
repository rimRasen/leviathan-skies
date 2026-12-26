"""Builds every jet in Blender and saves public/models/jet-<name>.glb.   python art/jets.py [names] [--shots folder]"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
TWIN = dict(wing=[[.9, -3.6], [1.7, -1.9], [5.9, 2.9], [5.9, 4.1], [1.5, 4.9]], tail=[[1.4, 5], [3.7, 7], [3.7, 7.9], [1.5, 7.6]], engines=[1.15], size=1, fins=[1.5], lean=.38, fin=2.5, L=1, W=1, stores=[3, 4.4], intake='box', nose=2.2)
D = dict(
  kestrel=TWIN,
  swift=dict(wing=[[.8, -4.6], [2, -1.6], [5.2, 3], [5.2, 4], [2.6, 3.6], [1, 5.2]], canard=[[.7, -5.6], [2.3, -4.4], [2.3, -3.8], [.8, -4.1]], engines=[0], size=1.25, fins=[1], lean=.6, fin=2.3, L=.92, W=.85, stores=[2.6, 3.8], intake='chin', nose=2.2),
  hammer=dict(wing=[[1, -2.4], [7.6, -.4], [7.6, 1.7], [1.2, 2.6]], tail=[[1, 5.4], [4, 6], [4, 7.4], [1, 7.6]], engines=[1.6], size=1.15, fins=[3], lean=0, fin=2.4, L=.9, W=1.25, stores=[2.9, 4.2, 5.5], intake='round', nose=2.6),
  kite=dict(wing=[[.7, -1.8], [4.6, .2], [4.6, 1.9], [.8, 2.3]], tail=[[.6, 4.6], [2.3, 5.6], [2.3, 6.5], [.6, 6.6]], engines=[0], size=1.05, fins=[0], lean=0, fin=2.4, L=.8, W=.95, stores=[3.2], intake='side', nose=2),
  jackal=dict(wing=[[1, -2.2], [5.7, 4.3], [5.7, 5.2], [1.2, 5.6]], canard=[[.7, -5.2], [2.7, -3.6], [2.7, -2.9], [.8, -3.3]], engines=[.75], size=.85, fins=[0], lean=0, fin=3.1, L=.95, W=.95, stores=[2.8, 4.2], intake='box', nose=2),
  bolt=dict(wing=[[.9, .2], [4.2, 4.8], [4.2, 5.8], [1.1, 5.4]], tail=[[1.3, 6.4], [3.1, 8.4], [3.1, 9.2], [1.3, 8.8]], engines=[.95], size=1.1, fins=[1.3], lean=.12, fin=2.3, L=1.35, W=.85, stores=[2.6], intake='wedge', nose=2.4),
  ace=dict(wing=[[1.1, .6], [6.6, -2.6], [6.8, -1.2], [3, 4], [1.4, 4.8]], tail=[[1.5, 5.2], [3.6, 7.6], [3.4, 8.4], [1.5, 7.8]], canard=[[.8, -5], [3, -3.7], [3, -2.9], [.9, -3]], engines=[1.3], size=1.05, fins=[1.9], lean=.55, fin=2.7, L=1.05, W=1.1, stores=[2.8, 4.2], intake='box', nose=2.6),
  lancer=dict(wing=[[.9, -4.8], [6.2, 4], [6.2, 5], [1.3, 5.8]], engines=[.8], size=.95, fins=[3.4], lean=.25, fin=2.2, L=1.2, W=.95, stores=[2.4], intake='box', nose=2.8),
  ox=dict(wing=[[.9, -2.6], [8.5, 1.4], [8.5, 2.5], [1, 1.2]], tail=[[.5, 6], [3.2, 7.4], [3.2, 8.2], [.5, 7.8]], engines=[2.7, 5], size=.62, fins=[0], lean=0, fin=3, L=1.05, W=1.15, stores=[], intake='pod', nose=2),
)
D['dart'] = dict(wing=[[.3, -.9], [3.1, .3], [3.1, 1], [.3, .4]], engines=[0], size=.6, fins=[0], lean=0, fin=1.2, L=.62, W=.5, stores=[], intake='chin', nose=1)
def make_dart(d):
    """Cruise missile: a tube with short straight wings, a cross of tail fins and a scoop below."""
    k = Kit(); r = .46
    k.use('skin').tube([(-3.9, r), (-1, r), (2.6, r), (3.7, r * .8), (4.1, r * .62)], 32)
    k.use('parts', .75, .35, .1).tube([(-5.1, .03), (-5.0, .16), (-4.7, .3), (-4.3, .41), (-3.9, r)], 32, 0, 0, (True, False))
    k.use('parts', .55, .5, .3).tube([(-3.5, r + .012), (-3.2, r + .012)], 32)
    nozzle(k, 0, 0, 3.5, .36); duct(k, 0, -.52, .6, .26, .2, 2.6, 3, .1, .9)
    k.mirror(lambda s: k.use('skin', .85).foil(d['wing'], .1, spans=6))
    k.use('skin', .8)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2; c, n = math.cos(a), math.sin(a)
        k.foil([[.3, 2.5], [1.35, 3.2], [1.35, 3.9], [.3, 3.8]], .07, spans=4, place=lambda p, c=c, n=n: (p[0] * c - p[1] * n, p[0] * n + p[1] * c, p[2]))
    k.use('lampL').tube([(-.5, .02), (-.4, .07), (-.25, .07), (-.15, .02)], 8, 0, r + .04, (True, True))
    return k
def missile(k, x, y, z, s=1):
    k.use('parts', .82, .45, .1); r = .1 * s
    k.tube([(z - 1.3, r), (z + 1.35, r)], 10, x, y)
    k.use('parts', .12, .3, .2).tube([(z - 1.72, .012), (z - 1.62, .05 * s), (z - 1.45, .085 * s), (z - 1.3, r)], 10, x, y, (True, False))
    k.use('parts', .1, .7, .5).tube([(z + 1.35, r), (z + 1.4, r * .7), (z + 1.25, r * .5)], 10, x, y, (False, True))
    k.use('parts', .55, .5, .3)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2; c, n = math.cos(a), math.sin(a)
        for f, b, w in ((z + .95, z + 1.33, .3), (z - .95, z - .7, .2)):
            q = lambda d, zz, t: (x + c * d - n * t, y + n * d + c * t, zz)
            v = [q(r * .9, f, .012), q(r + w * s, f + .22, .006), q(r + w * s, b, .006), q(r * .9, b, .012)]; v += [q(r * .9, f, -.012), q(r + w * s, f + .22, -.006), q(r + w * s, b, -.006), q(r * .9, b, -.012)]
            k.add(v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3)])

def nozzle(k, x, y, z, r):
    n = 40; petals = 20
    def ring(zz, rr, notch=0): return [(x + rr * math.cos(2 * math.pi * i / n) * (1 - (notch if i % 2 else 0)), y + rr * math.sin(2 * math.pi * i / n) * (1 - (notch if i % 2 else 0)), zz) for i in range(n)]
    k.use('parts', .30, .38, .85).loft([ring(z - .1, r * 1.03), ring(z + .12, r * 1.02), ring(z + .14, r * .97, .03), ring(z + .6, r * .9, .035), ring(z + 1.0, r * .76, .03)], (False, False))
    k.use('parts', .16, .6, .7).loft([ring(z + 1.0, r * .76, .03), ring(z + .98, r * .71), ring(z + .5, r * .80), ring(z - .35, r * .78)], (False, False))
    k.use('parts', .05, .8, .4).loft([ring(z - .35, r * .78), ring(z - .3, r * .25), ring(z - .1, r * .02)], (False, True))

def duct(k, x, y, z, w, h, back, sq, rake=0, tone=1):
    """Intake: an open box with a sharp lip, a dark throat, and a skin running back into the body."""
    n = 28
    def ring(zz, ww, hh, rk): 
        r = []
        for i in range(n):
            a = 2 * math.pi * i / n; q = 2 / sq; ca, sa = math.cos(a), math.sin(a)
            hx, hy = abs(ca)**q * math.copysign(1, ca) * ww, abs(sa)**q * math.copysign(1, sa) * hh
            r.append((x + hx, y + hy, zz - rk * hy / hh))
        return r
    k.use('skin', tone).loft([ring(z, w, h, rake), ring(z + .3, w * 1.03, h * 1.03, rake * .8), ring(z + 1.4, w * 1.06, h * 1.05, 0), ring(z + (back - z) * .6, w * 1.04, h, 0), ring(back, w * .9, h * .85, 0)], (False, True))
    k.use('parts', .5, .4, .5).loft([ring(z, w, h, rake), ring(z - .03, w * .97, h * .97, rake), ring(z + .06, w * .94, h * .94, rake)], (False, False))
    k.use('parts', .07, .9, 0).loft([ring(z + .06, w * .94, h * .94, rake), ring(z + 1.5, w * .8, h * .8, 0)], (False, True))

def make(name, d):
    k = Kit(); L, W, bomber = d['L'], d['W'], name == 'ox'
    S = lambda rows: [[z * L, w * W, t * W, b * W, c * W, p] for z, w, t, b, c, p in rows]
    # Fuselage: round nose, taller around the cockpit, wide and flat over the engines.
    k.use('skin').body(S([[-7.7, .405, .35, .33, -.05, 2], [-6.6, .59, .52, .5, 0, 2.1], [-5.4, .74, .66, .66, .04, 2.25], [-4, .88, .78, .8, .06, 2.4], [-2.4, 1, .92, .84, .06, 2.5], [0, 1.1, .92, .8, .08, 2.6], [2.4, 1.1, .82, .72, .08, 2.6], [4.6, .92, .62, .55, .1, 2.5], [6.4, .62, .4, .34, .1, 2.2], [7.5, .22, .14, .12, .1, 2]]), 44, 32)
    k.use('parts', .22, .55, .05).body(S([[-9.25, .015, .015, .015, -.17, 2], [-8.9, .13, .11, .11, -.15, 2], [-8.3, .28, .235, .23, -.1, 2], [-7.7, .408, .352, .332, -.05, 2]]), 12, 32, close=(True, False))
    k.use('parts', .3, .3, .8).tube([(-9.25 * L - 1.0, .012), (-9.25 * L - .4, .02), (-9.1 * L, .03)], 8, 0, -.17 * W, (True, False))
    # Canopy: glass, sill, bows and what can be seen of the seat.
    can = S([[-6.2, .03, .04, .1, .50, 2], [-5.7, .27, .24, .2, .55, 2], [-5, .42, .46, .3, .62, 2], [-4.1, .47, .60, .3, .67, 2], [-3.1, .42, .52, .3, .72, 2], [-2, .27, .3, .25, .78, 2], [-1.1, .06, .08, .1, .84, 2]])
    k.use('glass').body(can, 26, 22)
    rows = smooth(can, 60); k.use('skin', .7, .5)
    for at in (-5.05 * L, -3.0 * L):
        z, w, t, b, c, p = rows[np.argmin(abs(rows[:, 0] - at))]
        arc = lambda dz, e: [((w + e) * math.cos(a), c + (t + e) * math.sin(a), z + dz) for a in np.linspace(-.25, math.pi + .25, 18)]
        k.loft([arc(-.06, -.02), arc(-.06, .022), arc(.06, .022), arc(.06, -.02)], (False, False), False)
    k.use('skin', .92).body(S([[-2.9, .05, .1, .3, .82, 2.4], [-1.6, .24, .2, .3, .84, 2.6], [1.5, .26, .16, .3, .82, 2.8], [4.6, .16, .1, .3, .62, 2.6], [6, .05, .04, .2, .42, 2]]), 16, 14)  # spine
    k.use('skin', .75).box(0, 1.12 * W, .6 * L, .05, .3, .5, taper=.6)
    k.box(0, -.84 * W, -3.2 * L, .05, .32, .45, taper=1)

    r = .57 * d['size']; back = -1.6 if bomber else (L - 1) * 7
    if bomber: y = -.55
    else: y = -.12
    def engine(s, x):
        z0 = back + (3.4 if bomber else 6.3)
        if bomber:
            duct(k, x, y, -2.6 + .2, .5, .52, 1.6, 2, 0); k.use('skin', .95).tube([(-1.2, .5), (0, .53), (1.2, .44), (z0 - 1.5, .36)], 24, x, y)
            nozzle(k, x, y, z0 - 1.5, .36); k.use('skin', .8).box(x, y + .42, -.2, .16, .5, 2.6, .05)
            return
        kind = d['intake']; R = r * 1.18
        if x:
            k.use('skin').body([[-1.2 + back, R * 1.02, R, R, 0, 2.6], [1 + back, R * 1.08, R * 1.05, R * 1.05, 0, 2.5], [3.6 + back, R * 1.06, R * 1.03, R * 1.03, .01, 2.2], [5.4 + back, R, R, R, .02, 2], [z0 + .05, r * 1.03, r * 1.03, r * 1.03, .05, 2]], 22, 28, x, y, (True, False))
            if kind == 'round': duct(k, x, y + .25, -1.6 + back, R * .98, R * .98, 3 + back, 2)
            elif kind == 'wedge': duct(k, x + .08, y, -3.6 + back, .52, .74, 2 + back, 5, .5, .97)
            else: duct(k, x + .1, y - .02, -3.0 + back, .56 * d['size'] + .04, .62 * d['size'] + .04, 2 + back, 4, .34, .97)
        else:
            k.use('skin').body([[1.0, .8 * W, .7 * W, .74 * W, .02, 2.4], [3 + back, r * 1.25, r * 1.2, r * 1.2, .03, 2.2], [5 + back, r * 1.14, r * 1.14, r * 1.14, .04, 2], [z0 + .05, r * 1.03, r * 1.03, r * 1.03, .05, 2]], 18, 28, 0, y, (True, False))
        nozzle(k, x, y + .05, z0 + .05, r)
    for x in d['engines']:
        if x: k.mirror(lambda s, x=x: engine(s, x))
        else: engine(1, 0)
    if d['intake'] == 'chin': duct(k, 0, -.86 * W, -3.9 * L, .78, .44, 2.6, 3.2, .3, .97)
    if d['intake'] == 'side': k.mirror(lambda s: duct(k, .95 * W, .0, -2.6 * L, .34, .5, 2.4, 3, .2, .97))
    if len(d['engines']) and d['engines'][0] and not bomber:  # flat deck joining the engines
        e = d['engines'][0]; k.use('skin').body([[-2.0 + back, e * .6, .3, .3, -.05, 3], [0 + back, e + r * .75, .5, .5, -.05, 3.4], [3.5 + back, e + r * .8, .44, .42, -.05, 3.4], [6.2 + back, e + r * .3, .22, .2, .0, 3], [7.4 + back, e * .5, .07, .07, .03, 3]], 20, 28)

    wing, n = d['wing'], len(d['wing']); edge = max(p[0] for p in wing)
    tip = max(p[1] for p in wing if p[0] > edge - .3)
    if not bomber and 'canard' not in d:  # a blade blending the wing into the nose
        ax, az = wing[0]
        k.mirror(lambda s: k.use('skin').foil([[ax - .45, az - 2.4], [ax + .12, az - .9], [wing[1][0], wing[1][1] + .1] if wing[1][0] < 2.2 else [ax + .5, az + .35], [ax - .45, az + 1.6]], .07, spans=6, place=lambda p: (p[0], p[1] + .08, p[2])))
    def side(s):
        lift = lambda p: (p[0], p[1] + .05, p[2]); th = .2 if not bomber else .3
        k.use('skin').foil(wing, th, 0, 1, 0, .77, 14, lift)
        k.foil(wing, th * .92, 0, .1, .765, 1, 2, lift); k.foil(wing, th * .92, .93, 1, .765, 1, 2, lift)
        k.use('skin', .9).foil(wing, th * .92, .115, .5, .785, 1, 5, lift)
        # Aileron, hinged on its own front edge.
        xs = [p[0] for p in wing]; x0 = min(xs); xm = x0 + (edge - x0) * .72
        def cut(x):
            zz = [wing[i][1] + (wing[(i+1) % n][1] - wing[i][1]) * (x - wing[i][0]) / (wing[(i+1) % n][0] - wing[i][0]) for i in range(n) if wing[i][0] != wing[(i+1) % n][0] and min(wing[i][0], wing[(i+1) % n][0]) <= x <= max(wing[i][0], wing[(i+1) % n][0])]
            return min(zz), max(zz)
        f, b = cut(xm); k.begin('aileron' + 'LR'[s > 0], (s * xm, .05, f + (b - f) * .785))
        k.use('skin', .88).foil(wing, th * .92, .52, .915, .785, 1, 5, lift); k.end()
        if d.get('tail'):
            t = d['tail']; zc = (min(p[1] for p in t) + max(p[1] for p in t)) / 2
            k.begin('tail' + 'LR'[s > 0], (s * t[0][0], 0, zc)); k.use('skin', .93).foil(t, .1, 0, 1, 0, .8, 7); k.use('skin', .84).foil(t, .09, .0, 1, .8, 1, 7); k.end()
        if d.get('canard'):
            t = d['canard']; k.begin('canard' + 'LR'[s > 0], (s * t[0][0], .22, (t[0][1] + t[-1][1]) / 2)); k.use('skin', .9).foil(t, .08, spans=6, place=lambda p: (p[0], p[1] + .22, p[2])); k.end()
        if not bomber:  # wingtip rail with a missile
            k.use('skin', .7).box(edge + .04, .05, tip - .55, .1, .13, 2.2, .03); missile(k, edge + .2, .05, tip - .8, .85)
        else: k.use('skin', .8).body([[tip - 1.6, .02, .02, .02, .05, 2], [tip - 1, .12, .12, .12, .05, 2], [tip + .6, .02, .02, .02, .05, 2]], 8, 12, edge)
        k.use('lampL' if s < 0 else 'lampR').tube([(tip - 1.72, .01), (tip - 1.66, .06), (tip - 1.55, .07)], 8, edge + .04, .12, (True, True))
        for x in d['stores']:
            f, b = cut(x); z = f + (b - f) * .42
            k.use('skin', .72).box(x, -.22, z + .1, .1, .36, 1.7, .04); missile(k, x, -.5, z - .1, 1.15)
        for q in range(2):  # static wicks on the trailing edge
            x = x0 + (edge - x0) * (.6 + q * .3); f, b = cut(x); k.use('parts', .1, .8, 0).tube([(b - .02, .008), (b + .28, .005)], 4, x, .05, (False, True))
    k.mirror(side)

    def fin(x, s):
        h = d['fin']; base = 3.6 + (L - 1) * 7; a = d['lean']; o = [[0, base], [h, base + 2.5], [h, base + 3.5], [0, base + 3.4]]
        # Outline runs upwards; lean it away from the middle.
        put = lambda p: (x + p[0] * math.sin(a) + p[1] * math.cos(a), .3 + p[0] * math.cos(a) - p[1] * math.sin(a), p[2])
        k.use('skin', .93).foil(o, .11, 0, 1, 0, .74, 9, put); k.use('skin', .82).foil(o, .1, .06, .86, .755, 1, 6, put); k.use('skin', .93).foil(o, .1, .88, 1, .75, 1, 2, put)
        k.use('parts', .16, .5, .1).foil([[h, base + 2.45], [h + .14, base + 2.7], [h + .14, base + 3.55], [h, base + 3.55]], .1, spans=2, place=put)
        k.use('lampL').tube([(base + 3.5, .05), (base + 3.6, .05), (base + 3.66, .01)], 8, *put((h * .97, 0, 0))[:2], (True, True))
    for x in d['fins']:
        if x: k.mirror(lambda s, x=x: fin(x, s))
        else: fin(0, 1)
    if not bomber and name != 'kite':  # small keels under the tail
        e = (d['engines'][0] or .5) + .15; zb = 3.9 + back
        k.mirror(lambda s: k.use('skin', .85).foil([[0, zb], [.62, zb + 1], [.62, zb + 1.7], [0, zb + 1.8]], .06, spans=4, place=lambda p: (e + p[0] * .45 + p[1], -.5 - p[0] * .85, p[2])))
    return k

def paint(name, d, m, seed):
    """Turns what Blender baked into colour, roughness and bumps: panel lines, rivets, stains, markings."""
    P, N, AO, T = m['POSITION'], m['NORMAL'], m['AO'][..., 0], m['EMIT']
    x, z, y = P[..., 0], -P[..., 1], P[..., 2]; nx, ny = np.abs(N[..., 0] * 2 - 1), np.abs(N[..., 2] * 2 - 1); L = d['L']
    hsh = lambda a, b: np.modf(np.abs(np.sin(a * 127.1 + b * 311.7 + seed) * 43758.5))[0]
    size = P.shape[0]; px = 1.15 * 26 / size  # metres per pixel, about
    flat = ny > nx; u = np.where(flat, np.abs(x), y * 1.0 + 40)
    height = np.zeros_like(x); line = np.zeros_like(x); tone = np.ones_like(x)
    for (lz, lu, amt) in ((1.55, 1.05, 1.0), (.62, .52, .55)):
        row = np.floor(u / lu); zz = z / lz + hsh(row, 3 * lz) * .9; col = np.floor(zz)
        dz, du = np.abs(zz - np.round(zz)) * lz, np.abs(u / lu - np.round(u / lu)) * lu
        keep = hsh(col, row + lz) < (1 if amt == 1 else .3)
        e = np.minimum(dz, du); l = np.clip(1 - (e - px * .2) / (px * .9), 0, 1) * amt * np.where(keep, 1, 0)
        line = np.maximum(line, l); tone *= 1 + (hsh(col, row + 9 * lz) - .5) * .09 * amt * (keep | (amt == 1))
        rivet = (np.abs(e - .07) < px * .6) & (np.modf(np.abs(z + u) / .13)[0] < .3); line = np.maximum(line, rivet * .3 * keep)
    skin = T[..., 0] > .6
    # Streaks along the airflow, and patchy fading.
    def noise(a, b, sd):
        i, j = np.floor(a), np.floor(b); f, g = a - i, b - j; f, g = f*f*(3-2*f), g*g*(3-2*g); H = lambda p, q: hsh(p + sd * 7.7, q)
        return (H(i, j) * (1-f) + H(i+1, j) * f) * (1-g) + (H(i, j+1) * (1-f) + H(i+1, j+1) * f) * g
    streak = noise(u * 7, z * .55, 1) * .6 + noise(u * 19, z * 1.3, 2) * .4; blot = noise(x * .8 + 5, z * .5, 3) * .6 + noise((x + y) * 2.3, z * 1.7, 4) * .4
    c = np.ones(P.shape) * (T[..., :1] * tone[..., None]); wear = 1 - .16 * np.clip(streak - .45, 0, 1) - .12 * (blot - .5)
    c *= np.where(skin, wear, 1)[..., None]
    big = noise(np.abs(x) * .42 + 3, z * .34, 6 + seed) * .7 + noise(np.abs(x) * 1.1, z * .9 + 2, 8) * .3
    top = ny * np.sign(N[..., 2] - .5) > .15
    edge = max(p[0] for p in d['wing'])
    c *= np.where(skin & (big > .53) & (top | (nx > .7)), .80, 1)[..., None]                    # second camouflage tone
    c *= np.where(skin & ~top & (nx < .75), 1.12, 1)[..., None]                                                    # lighter belly
    c *= np.where(skin & (z < -5.3 * L) & (np.abs(x) < .3) & top, .36, 1)[..., None]                                # anti-glare strip
    c *= np.where(skin & (y > d['fin'] * .72) & (np.abs(z - 4) < 9) & (nx > .4) & (y < d['fin'] * .72 + .28), .4, 1)[..., None]  # band on the fin
    ends = 6.2 + (L - 1) * 7; c *= (1 - .45 * np.clip((z - ends + 1.2) / 2.4, 0, 1) * skin * (np.abs(x) < 2.6))[..., None]   # soot
    # Ring and bar on the wings.
    wx, wz = edge * .62, None
    zz = [p[1] for p in d['wing']]; o = d['wing']; hit = [o[i][1] + (o[(i+1) % len(o)][1] - o[i][1]) * (wx - o[i][0]) / (o[(i+1) % len(o)][0] - o[i][0]) for i in range(len(o)) if o[i][0] != o[(i+1) % len(o)][0] and min(o[i][0], o[(i+1) % len(o)][0]) <= wx <= max(o[i][0], o[(i+1) % len(o)][0])]
    wz = min(hit) + (max(hit) - min(hit)) * .42; q = np.hypot(np.abs(x) - wx, z - wz); mark = skin & (ny > .8) & (y > -.15) & (y < .4) & (((q < .42) & (q > .3)) | ((np.abs(z - wz) < .055) & (np.abs(np.abs(x) - wx) < .62) & (q > .3)) | (q < .12))
    c = np.where(mark[..., None], .28, c)
    line = line * np.where(skin, 1, .0)
    c *= (1 - .4 * line)[..., None]; chip = skin & (noise(u * 9, z * 9, 5) > .8) & (line > .25); c = np.where(chip[..., None], np.minimum(c * 1.5, 1), c)
    ao = np.clip(AO, 0, 1); c *= (.22 + .78 * ao**1.15)[..., None]
    rough = np.clip(T[..., 1] + np.where(skin, (streak - .5) * .22 + line * .25 - (tone - 1) * 1.2, 0), .1, 1)
    height -= line * .38; gy, gx = np.gradient(height); nrm = np.stack([-gx * 1.1, -gy * 1.1, np.ones_like(gx)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    return np.clip(c, 0, 1), np.stack([ao, rough, np.clip(T[..., 2], 0, 1)], -1), nrm * .5 + .5

if __name__ == '__main__':
    args = sys.argv[1:]; shots = args[args.index('--shots') + 1] if '--shots' in args else None
    names = [a for a in args if a in D] or list(D)
    for i, name in enumerate(names):
        reset(); d = D[name]; k = make_dart(d) if name == 'dart' else make(name, d); ob = k.build(name); unwrap(ob); size = 2048 if name in ('kestrel', 'swift', 'hammer') else 1024
        m = bake(ob, size, [('POSITION', 1), ('NORMAL', 1), ('EMIT', 1), ('AO', 96)])
        colour, orm, normal = paint(name, d, m, list(D).index(name) * 3.1)
        a, o, n = picture('colour', colour**(1 / 2.2)), picture('orm', orm, False), picture('normal', normal, False)
        for mat in ob.data.materials:
            if mat.name in ('skin', 'parts'): dress(mat, a, o, n)
            elif mat.name == 'glass': plain(mat, (.025, .035, .045), .06, .9)
            else: plain(mat, (1, .12, .08) if mat.name == 'lampL' else (.1, 1, .3), .4, 0, 3)
        split(k)
        export(os.path.join(ROOT, 'public', 'models', f'jet-{name}.glb'), 72)
        if shots: shot(os.path.join(shots, f'{name}.png')); shot(os.path.join(shots, f'{name}-back.png'), frm=(8, 6, 21))
