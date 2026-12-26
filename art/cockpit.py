"""Builds the inside of the cockpit in Blender.   python art/cockpit.py [--shots folder]
The pilot's eyes are at 0,0,0, looking along -z. The three screens are left empty: the game draws on them (src/render/cockpit.ts)."""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from world import *

def arch(k, base, top, half, high, low, thick, n=22):
    """A bow across the canopy: from sill to sill, leaning back from `base` to `top` (z)."""
    rows = []
    for i in range(n + 1):
        a = math.pi * i / n; ca, sa = math.cos(a), math.sin(a); e = .8
        x, y = half * abs(ca)**e * (1 if ca > 0 else -1), low + (high - low) * sa**e; z = base + (top - base) * sa**e
        rows.append([(x * f, low + (y - low) * f + g * 0, z + d) for f, d, g in ((1, -thick, 0), (1.07, -thick, 0), (1.07, thick, 0), (1, thick, 0))])
    k.loft(rows)

def cockpit():
    k = W()
    PANEL = (0, -.36, -.74)
    k.c(DARK, .8, .1)
    # Tub, floor and side walls
    k.box(0, -1.12, -.2, 1.0, .05, 1.9)
    for s in (-1, 1):
        k.c(DARK, .8, .1).box(s * .50, -.72, -.2, .05, .86, 1.9)
        k.c(HULL2, .7, .2).box(s * .385, -.62, -.08, .20, .5, .98, .015)          # side console
        k.c(DARK, .6, .3).box(s * .385, -.366, -.08, .17, .012, .92, .004)
        # Canopy rail, curving in towards the nose
        rows = []
        for i in range(15):
            t = i / 14; z = .75 - t * 2.05; w = .475 - .20 * max(0, (t - .55) / .45)**2; y = -.255 + .03 * t
            rows.append([(s * (w + a), y + b, z) for a, b in ((-.035, -.05), (-.035, .012), (-.018, .026), (.04, .026), (.05, -.05))])
        k.c(DARK, .55, .35).loft(rows)
        # Switches, knobs and guarded covers on the consoles
        r = random.Random(4 + s)
        for i in range(8):
            z = -.46 + i * .105
            if s < 0 and -.40 < z < -.10: continue                                    # room for the throttle
            k.c(HULL2, .5, .2).box(s * .385, -.357, z, .155, .008, .095, .003)
            for j in range(3):
                x = s * .385 + (j - 1) * .048
                if r.random() < .5: k.c(DARK, .4, .3).box(x, -.343, z, .022, .022, .022, .006)
                else: k.c(r.choice((WHITE, WHITE, YELLOW, RUST)), .5, .1).box(x, -.349, z + r.uniform(-.02, .02), .018, .010, .026, .003)
    # Instrument panel with recesses for the screens
    def panel():
        x, y, z = PANEL
        k.c(HULL2, .75, .15).box(x, y - .03, z - .03, .80, .36, .05, .01)
        for sx, sy, w in ((-.255, 0, .205), (0, -.035, .205), (.255, 0, .205)):
            for dx, dy, bw, bh in ((0, w / 2 + .012, w + .048, .024), (0, -w / 2 - .012, w + .048, .024), (w / 2 + .012, 0, .024, w), (-w / 2 - .012, 0, .024, w)):
                k.c(DARK, .5, .25).box(sx + dx, y + sy + dy, z + .006, bw, bh, .026, .004)
            k.c(GLASS, .3, .2).box(sx, y + sy, z - .006, w, w, .004)
            for i in range(5):                                                         # keys round each screen
                q = (i - 2) * .036
                for dx, dy in ((q, w / 2 + .012), (q, -w / 2 - .012), (w / 2 + .012, q), (-w / 2 - .012, q)): k.c(STEEL, .5, .1).box(sx + dx, y + sy + dy, z + .021, .015, .015, .007, .002)
        for s in (-1, 1):
            for i in range(3): k.c((YELLOW, RUST, WHITE)[i], .4, .1).box(s * (.345 + 0), y - .155, z + .002 , .02, .012, .012, .002) if i == 0 else k.box(s * (.345 - i * .035), y - .155, z + .002, .02, .012, .012, .002)
    k.turned(-24, PANEL, panel)
    # Glare shield: a padded hood over the panel
    rows = []
    for z, w, y, d in ((-1.42, .24, -.215, .02), (-1.2, .34, -.19, .03), (-.95, .42, -.172, .03), (-.74, .445, -.170, .03), (-.665, .445, -.178, .028), (-.65, .44, -.196, .016)):
        rows.append([(w * q, y - .06 * abs(q)**2.6 + e, z) for e, qs in ((0, np.linspace(-1, 1, 15)), (-d, np.linspace(1, -1, 15))) for q in qs])
    k.c(DARK, .95, 0).loft(rows)
    # Head-up display: projector, posts and frame. The glass itself is separate.
    k.c(DARK, .5, .3).box(0, -.165, -.83, .17, .05, .22, .012, .9)
    k.c(STEEL, .35, .7)
    for s in (-1, 1): k.box(s * .098, -.085, -.84, .007, .17, .035, .002)
    k.box(0, -.145, -.76, .15, .03, .02, .004)
    for i in range(6): k.c(WHITE if i % 3 else YELLOW, .5, .1).box((i - 2.5) * .022, -.148, -.747, .014, .012, .008, .002)
    # Windscreen bow, and the frame behind the seat
    k.c(DARK, .5, .4); arch(k, -.98, -.50, .425, .40, -.24, .016)
    arch(k, .56, .50, .47, .40, -.24, .03)
    # Seat
    k.c(OLIVE, .95, 0).box(0, -.55, .40, .44, 1.0, .12, .03); k.box(0, -.86, .12, .44, .12, .5, .03)
    k.c(DARK, .8, .1).box(0, -.06, .43, .27, .24, .10, .035)
    for s in (-1, 1): k.c(DARK, .6, .4).box(s * .185, -.16, .47, .025, .5, .04, .008); k.c(DARK, .9, 0).box(s * .10, -.42, .325, .045, .55, .015, .004)
    for s in (-1, 1): k.c(YELLOW, .5, 0).box(s * .035, -.775, -.10, .015, .05, .03, .004)
    # Flight stick and throttle: each turns around its foot
    k.begin('stick', (0, -1.05, -.40)); 
    k.c(DARK, .6, .2).box(0, -.86, -.40, .036, .42, .036, .01); k.box(0, -.62, -.405, .052, .15, .062, .02); k.box(0, -.545, -.41, .066, .04, .066, .014)
    k.c(RUST, .4, 0).box(-.018, -.522, -.405, .016, .012, .016, .003); k.c(STEEL, .5, .2).box(.018, -.522, -.41, .018, .014, .018, .004)
    k.begin('throttle', (-.385, -.46, -.24)); k.c(DARK, .6, .2).box(-.385, -.37, -.24, .02, .16, .03, .005); k.c(HULL2, .55, .2).box(-.375, -.275, -.24, .10, .055, .075, .02)
    for i in range(3): k.c((RUST, WHITE, STEEL)[i], .5, .1).box(-.345 - i * .03, -.243, -.25, .013, .01, .016, .003)
    k.end(); return k

if __name__ == '__main__':
    shots = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None
    reset(); out = os.path.join(ROOT, 'public', 'models', 'cockpit.glb'); k = cockpit(); ob = k.build('cockpit', 34); unwrap(ob, .002)
    m = bake(ob, 2048, [('POSITION', 1), ('NORMAL', 1), ('EMIT', 1), ('AO', 48)], .35)
    c, orm, n = paint(m, .22, 2.1, .25, .12); a, o, n = picture('colour', c**(1 / 2.2)), picture('orm', orm, False), picture('normal', n, False)
    for mat in ob.data.materials:
        dress(mat, a, o, n)
    split(k); export(out, 82)
    if shots: shot(os.path.join(shots, 'cockpit.png'), (0, -.12, -1), (0, 0, .0), (1000, 600), 21); shot(os.path.join(shots, 'cockpit-out.png'), (0, -.3, -.3), (-1.3, .9, .9), (800, 520), 40)
