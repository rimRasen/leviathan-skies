"""Models ten kinds of tree in Blender.   python art/trees.py [--shots folder]
1. Builds real twigs with needles and leaves, and photographs them. 2. Builds each tree from a trunk and cards showing those twigs.
3. Photographs the whole tree from the side and above for a very light far version ("-far"). All in public/models/nature.glb with one picture."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from mathutils import Vector, Matrix
from kit import reset, export, shot
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); S = 384; COLS, ROWS = 4, 10
KINDS = ('spruce', 'oak', 'birch', 'pine', 'maple', 'cypress', 'acacia', 'palm', 'dead', 'bush')
TALL = dict(spruce=19, oak=14.5, birch=16.5, pine=18.5, maple=13.5, cypress=15, acacia=10, palm=14.5, dead=13.5, bush=3.6); WIDE = dict(spruce=11, oak=14, birch=9, pine=11, maple=13, cypress=4.6, acacia=15, palm=11, dead=10, bush=5.2)
sheet = np.zeros((S * ROWS, S * COLS, 4), np.float32); BARK = 54

class Mesh:
    def __init__(s): s.v, s.f, s.c, s.uv = [], [], [], []
    def face(s, pts, colour, uv=None):
        b = len(s.v); s.v += [tuple(p) for p in pts]; s.f.append(tuple(range(b, b + len(pts)))); s.c += [colour] * len(pts) if not isinstance(colour, list) else colour; s.uv += uv or [(0, 0)] * len(pts)
    def make(s, name, mat):
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f); a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); u = me.uv_layers.new(name='uv')
        a.data.foreach_set('color', np.array([(*c, 1) for c in s.c], np.float32).ravel()); u.data.foreach_set('uv', np.array(s.uv, np.float32).ravel()); me.materials.append(mat)
        ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); return ob

def nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; m.node_tree.nodes.clear(); return m, m.node_tree.nodes.new, m.node_tree.links.new
def leafy():
    m, N, L = nodes('leafy'); a = N('ShaderNodeAttribute'); a.attribute_name = 'Color'; d = N('ShaderNodeBsdfDiffuse'); o = N('ShaderNodeOutputMaterial'); L(a.outputs[0], d.inputs[0]); L(d.outputs[0], o.inputs[0]); return m
def flat(image):
    """Shows the picture times the painted shade, with no lighting."""
    m, N, L = nodes('flat'); t = N('ShaderNodeTexImage'); t.image = image; a = N('ShaderNodeAttribute'); a.attribute_name = 'Color'; x = N('ShaderNodeVectorMath'); x.operation = 'MULTIPLY'
    e = N('ShaderNodeEmission'); h = N('ShaderNodeBsdfTransparent'); mix = N('ShaderNodeMixShader'); o = N('ShaderNodeOutputMaterial'); cut = N('ShaderNodeMath'); cut.operation = 'GREATER_THAN'; cut.inputs[1].default_value = .45
    L(t.outputs[0], x.inputs[0]); L(a.outputs[0], x.inputs[1]); L(x.outputs[0], e.inputs[0]); L(t.outputs[1], cut.inputs[0]); L(cut.outputs[0], mix.inputs[0]); L(h.outputs[0], mix.inputs[1]); L(e.outputs[0], mix.inputs[2]); L(mix.outputs[0], o.inputs[0]); return m

def photo(col, row, at, direction, size, samples):
    """Straight-on picture into one cell. Colours stay linear; the see-through part comes back as alpha."""
    s = bpy.context.scene; cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = size; cam.clip_end = 200; co = bpy.data.objects.new('c', cam); s.collection.objects.link(co); d = Vector(direction)
    co.location = Vector(at) + d * 60; co.rotation_euler = (0, 0, 0) if d.z > .9 else d.to_track_quat('Z', 'Y').to_euler(); s.camera = co; r = s.render; r.resolution_x = r.resolution_y = S; r.film_transparent = True; s.view_settings.view_transform = 'Raw'; s.cycles.samples = samples; s.cycles.transparent_max_bounces = 48
    r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_mode = 'RGBA'; r.filepath = os.path.join(bpy.app.tempdir, f'{col}{row}.exr'); bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(r.filepath, check_existing=False); px = np.array(im.pixels[:], np.float32).reshape(S, S, 4); bpy.data.images.remove(im); bpy.data.objects.remove(co)
    px[..., :3] /= np.maximum(px[..., 3:], 1e-3); px[..., 3] = np.clip(px[..., 3], 0, 1); sheet[row*S:row*S+S, col*S:col*S+S] = px

def shade(c, r, spread=.25): k = 1 + r.uniform(-spread, spread); return (c[0] * k * r.uniform(.85, 1.2), c[1] * k, c[2] * k * r.uniform(.8, 1.15))
def stick(m, a, b, w0, w1, colour):
    d = (b - a).normalized(); n = d.cross(Vector((0, 0, 1)));  n = n.normalized() if n.length > .01 else Vector((1, 0, 0)); m.face([a - n * w0, a + n * w0, b + n * w1, b - n * w1], colour)

def frond(r):
    """One spruce branch lying flat, from x=-1 to x=1: side twigs, each full of needles."""
    m = Mesh(); wood = (.10, .065, .04); base = Vector((-1, 0, 0)); stick(m, base, Vector((.92, 0, 0)), .016, .004, wood)
    def needles(a, b, n):
        d = b - a; u = d.normalized(); side = Vector((-u.y, u.x, 0)); old = r.random()
        for i in range(n):
            t = (i + r.random()) / n; s = r.choice((-1, 1)); p = a + d * t; q = (u * r.uniform(.5, 1.1) + side * s * r.uniform(.5, 1) + Vector((0, 0, r.uniform(-.2, .7)))).normalized() * r.uniform(.055, .085) * (1.1 - .35 * t)
            tip = t > .8; g = (.115, .20, .065) if tip and old > .4 else (.045, .105, .045); w = side.cross(q); n2 = Vector((-q.y, q.x, 0)).normalized() * .0065; p.z += r.uniform(0, .03); m.face([p - n2, p + n2, p + q], shade(g, r))
    n = 17
    for i in range(n):
        t = (i + .3) / n; x = -.93 + t * 1.8; reach = .60 * (1 - t)**.75 * (min(1, t * 5 + .35)) + .07
        for s in (-1, 1):
            L = reach * r.uniform(.78, 1.12); a = Vector((x + r.uniform(-.02, .02), 0, 0)); b = a + Vector((L * .72, s * L, r.uniform(-.05, .03))); stick(m, a, b, .007, .002, wood); needles(a, b, int(150 * L) + 14)
            for k in (.35, .62):
                if L > .25: c = a.lerp(b, k); e = c + Vector((L * .36, s * L * .06, 0)); needles(c, e, int(55 * L) + 6)
    needles(base, Vector((.95, 0, 0)), 260); return m

def leaf(m, p, normal, along, size, colour, lobed):
    n = normal.normalized(); u = (along - n * along.dot(n)).normalized(); v = n.cross(u); w = [(0, 0), (.3, .22), (.55, .34), (.78, .24), (1, 0)] if not lobed else [(0, 0), (.18, .2), (.3, .13), (.45, .33), (.56, .2), (.72, .33), (.86, .17), (1, 0)]
    pts = [p + u * a * size + v * b * size for a, b in w] + [p + u * a * size - v * b * size for a, b in reversed(w[1:-1])]; m.face(pts, colour)
STYLE = dict(  # twigs, leaves on each, leaf length, colour, shape, hang
    oak=(30, 30, .125, (.085, .165, .035), 'lobed', .2), birch=(34, 40, .085, (.17, .27, .055), 'plain', -.9), maple=(30, 32, .125, (.50, .17, .025), 'lobed', -.2), pine=(26, 34, .15, (.06, .125, .06), 'needle', .5),
    cypress=(40, 40, .10, (.035, .085, .03), 'needle', 1.2), acacia=(38, 46, .055, (.15, .19, .055), 'plain', 0), bush=(34, 36, .085, (.21, .22, .11), 'plain', .5))
def leaves(r, kind):
    """A bushy end of a branch: twigs fanning out from the bottom middle with leaves along them."""
    m = Mesh(); twigs, per, size, green, shape, hang = STYLE[kind]; wood = (.09, .07, .05); start = Vector((0, -.95, -.3))
    for i in range(twigs):
        a = r.uniform(0, 6.283); q = r.random()**.5 * .80; end = Vector((math.cos(a) * q, math.sin(a) * q * .95 + .02, r.uniform(-.35, .35) * (1 - q))); mid = start.lerp(end, .55) + Vector((r.uniform(-.1, .1), .1, -.1)); stick(m, start, mid, .006, .005, wood); stick(m, mid, end, .006, .003, wood)
        for k in range(per):
            t = r.random()**.6; p = mid.lerp(end, t) + Vector((r.gauss(0, .055), r.gauss(0, .055), r.gauss(0, .04))); depth = .75 + .5 * (p.z + .3); tint = tuple(c * depth for c in green); d = Vector((r.gauss(0, 1), r.gauss(0, 1) + hang, 0))
            if shape == 'needle':
                for _ in range(5): e = Vector((r.gauss(0, 1), r.gauss(0, 1) + hang, r.gauss(0, .6))).normalized() * size * r.uniform(.6, 1); n = Vector((-e.y, e.x, 0)).normalized() * .008; m.face([p - n, p + n, p + e], shade(tint, r, .22))
            else: leaf(m, p, Vector((r.gauss(0, .55), r.gauss(0, .55) + .25, 1)), d, size * r.uniform(.7, 1.2), shade(tint, r, .22), shape == 'lobed')
    return m
def palm_leaf(r):
    m = Mesh(); stick(m, Vector((-1, 0, 0)), Vector((.95, 0, 0)), .022, .004, (.20, .19, .06))
    for i in range(58):
        t = i / 57; x = -.88 + 1.78 * t; L = .52 * math.sin(math.pi * min(1, .16 + t * .86))**.8 + .04
        for s in (-1, 1): L2 = L * r.uniform(.85, 1.08); a = Vector((x, 0, 0)); e = a + Vector((L2 * (.55 + .5 * t), s * L2 * .8, r.uniform(0, .05))); n = Vector((.013, 0, 0)); m.face([a - n, a + n, a.lerp(e, .6) + n * 1.1, e, a.lerp(e, .6) - n * 1.1], shade((.11, .20, .045) if r.random() > .12 else (.26, .22, .08), r))
    return m
def bare(r):
    """Dead twigs, forking three times."""
    m = Mesh()
    def grow(a, d, L, w, n):
        b = a + d * L; stick(m, a, b, w, w * .6, shade((.16, .145, .13), r, .2))
        if n:
            for _ in range(r.choice((2, 3))): e = Vector((d.x + r.uniform(-.75, .75), d.y + r.uniform(-.3, .6), 0)).normalized(); grow(a.lerp(b, r.uniform(.55, 1)), e, L * r.uniform(.6, .85), w * .6, n - 1)
    for _ in range(3): grow(Vector((0, -.95, 0)), Vector((r.uniform(-.5, .5), 1, 0)).normalized(), .52, .02, 4)
    return m

def cell(col, row, u, v): i = 3 / S; return ((col + i + u * (1 - 2 * i)) / COLS, (row + i + v * (1 - 2 * i)) / ROWS)
def bark(row, u, v): k = BARK / S; return ((3 + k * (.12 + .76 * u)) / COLS, (row + k * (.12 + .76 * v)) / ROWS)
def limb(m, row, pts, sides, dark=1):
    """A tapering trunk or branch through (place, radius) points."""
    rings = []
    for i, (p, w) in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)][0] - pts[max(i - 1, 0)][0]).normalized(); q = d.to_track_quat('Z', 'Y'); rings.append([p + q @ Vector((math.cos(6.283 * k / sides) * w, math.sin(6.283 * k / sides) * w, 0)) for k in range(sides)])
    for i, (a, b) in enumerate(zip(rings, rings[1:])):
        for k in range(sides): j = (k + 1) % sides; m.face([a[k], a[j], b[j], b[k]], (dark,) * 3, [bark(row, k / sides, i % 2), bark(row, (k + 1) / sides, i % 2), bark(row, (k + 1) / sides, 1 - i % 2), bark(row, k / sides, 1 - i % 2)])

def spruce(r, row):
    m = Mesh(); limb(m, row, [(Vector((0, 0, -1.5)), .42), (Vector((0, 0, 6)), .28), (Vector((.1, 0, 17.6)), .04)], 5, .8); n = 17
    for t in range(n):
        q = t / (n - 1); z = 1.7 + 15.4 * q**.94; R = 4.7 * (1 - q)**.82 + .55; count = 8 if q < .55 else 6 if q < .85 else 4
        for i in range(count):
            a = 6.283 * (i + r.uniform(-.22, .22)) / count + t * 1.9; L = R * r.uniform(.8, 1.14); out = Vector((math.cos(a), math.sin(a), 0)); side = Vector((-out.y, out.x, 0)); fall = -.38 + .75 * q + r.uniform(-.08, .08); base = Vector((0, 0, z + r.uniform(-.5, .5))); tip = base + out * L + Vector((0, 0, L * fall)); w = L * .46 + .25; sag = Vector((0, 0, -w * .62)); col = r.choice((0, 1)); inner, outer = (.42 + .2 * q,) * 3, (1.0,) * 3
            for s in (-1, 1): pts = [base, tip, tip + side * s * w + sag, base + side * s * w + sag]; m.face(pts if s < 0 else pts[::-1], [inner, outer, outer, inner] if s < 0 else [inner, outer, outer, inner][::-1], [cell(col, row, u, v) for u, v in ([(0, .5), (1, .5), (1, 0), (0, 0)] if s < 0 else [(0, 1), (1, 1), (1, .5), (0, .5)])])
    for a in (0, 1.57):  # the leading shoot
        s = Vector((math.cos(a), math.sin(a), 0)) * .55; m.face([Vector((0, 0, 16.2)) - s, Vector((0, 0, 16.2)) + s, Vector((0, 0, 18.9)) + s, Vector((0, 0, 18.9)) - s], (1, 1, 1), [cell(0, row, 0, .1), cell(0, row, 0, .9), cell(0, row, 1, .9), cell(0, row, 1, .1)])
    return m
def crown(r, row, lobes, cards, size, trunk, droop, flat=1, floor=.30):
    m = Mesh(); trunk(m); mid = sum((l[0] for l in lobes), Vector()) / len(lobes); area = [l[1]**2 for l in lobes]; done = 0; lo = min(l[0].z - l[1] for l in lobes); hi = max(l[0].z + l[1] for l in lobes)
    while done < cards:
        c, R = r.choices(lobes, area)[0]; d = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(.15, 1))).normalized(); p = c + Vector((d.x, d.y, d.z * flat)) * R * r.uniform(.70, .95)
        if any((p - o).length < q * .62 for o, q in lobes): continue
        n = (d + Vector((r.gauss(0, .38), r.gauss(0, .38), r.gauss(.12, .3)))).normalized(); up = Vector((r.gauss(0, .5), r.gauss(0, .5), -1 if droop else 1)); up = (up - n * up.dot(n)).normalized(); s = n.cross(up); h = size * r.uniform(.8, 1.2) / 2; col = r.choice((0, 1)); pts = [p - s * h - up * h, p + s * h - up * h, p + s * h + up * h, p - s * h + up * h]
        # Darker low down and deep inside, as in a real crown. This is what makes it look round.
        tone = [(lambda k: (k, k, k))(min(1.08, max(.34, floor + .52 * (v.z - lo) / (hi - lo) + .30 * min(1, (v - mid).length / (hi - lo) * 1.9)))) for v in pts]; m.face(pts, tone, [cell(col, row, u, v) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))]); done += 1
    return m
def oak(r, row):
    lobes = [(Vector((0, 0, 9.6)), 4.1)] + [(Vector((math.cos(a) * 3.5, math.sin(a) * 3.5, 7.4 + r.uniform(-.8, 1.3))), r.uniform(2.2, 2.9)) for a in (0.2, 1.5, 2.7, 3.9, 5.2)]
    def trunk(m):
        limb(m, row, [(Vector((0, 0, -1.5)), .75), (Vector((0, 0, 1)), .48), (Vector((.1, .1, 5)), .36), (Vector((0, 0, 9)), .12)], 6, .8)
        for c, _ in lobes[1:]: limb(m, row, [(Vector((.05, .05, 3.6)), .22), (c * .55 + Vector((0, 0, 2.6)), .15), (c, .05)], 3, .6)
    return crown(r, row, lobes, 118, 3.5, trunk, False)
def birch(r, row):
    lobes = [(Vector((r.uniform(-.7, .7), r.uniform(-.7, .7), z)), R) for z, R in ((4.9, 1.7), (7, 2.5), (9.3, 2.75), (11.6, 2.35), (13.7, 1.7))] + [(Vector((math.cos(a) * 1.7, math.sin(a) * 1.7, z)), 1.7) for a, z in ((.5, 6.6), (2.6, 8.4), (4.6, 7.2))]
    def trunk(m):
        limb(m, row, [(Vector((0, 0, -1.5)), .34), (Vector((.15, 0, 4)), .24), (Vector((-.1, .1, 9)), .15), (Vector((0, 0, 14.5)), .03)], 5, 1)
        for a, z in ((1, 5), (3, 6.5), (5, 8)): limb(m, row, [(Vector((0, 0, z)), .08), (Vector((math.cos(a) * 2, math.sin(a) * 2, z + 2.4)), .03)], 3, .8)
    return crown(r, row, lobes, 112, 2.5, trunk, True)

def around(r, n, out, z, R, spin=0): return [(Vector((math.cos(6.283 * i / n + spin) * out * r.uniform(.8, 1.2), math.sin(6.283 * i / n + spin) * out * r.uniform(.8, 1.2), z + r.uniform(-.5, .5))), R * r.uniform(.85, 1.15)) for i in range(n)]
def branches(m, row, lobes, fork, w, tone=.6):
    for c, _ in lobes: limb(m, row, [(Vector((0, 0, min(fork, c.z - 1))), w), (Vector((c.x * .55, c.y * .55, (fork + c.z) / 2 - .3)), w * .65), (c, w * .25)], 3, tone)
def pine(r, row):  # tall bare trunk, crown in flat clumps high up
    lobes = around(r, 3, 2.6, 10.2, 1.7) + around(r, 4, 2.7, 12.6, 1.9, 1) + around(r, 3, 1.5, 14.8, 1.8, .5) + [(Vector((0, 0, 16.4)), 1.7)]
    def trunk(m): limb(m, row, [(Vector((0, 0, -1.5)), .42), (Vector((.2, .1, 6)), .30), (Vector((-.1, 0, 11)), .22), (Vector((0, 0, 16)), .07)], 6, 1); branches(m, row, lobes[:7], 8.8, .12, .8)
    return crown(r, row, lobes, 104, 2.6, trunk, False, .55, .42)
def maple(r, row):
    lobes = [(Vector((0, 0, 9.2)), 3.7)] + around(r, 6, 3.3, 6.9, 2.4)
    def trunk(m): limb(m, row, [(Vector((0, 0, -1.5)), .55), (Vector((0, 0, 1)), .36), (Vector((0, .1, 8)), .14)], 5, .8); branches(m, row, lobes[1:], 3, .16)
    return crown(r, row, lobes, 116, 3.2, trunk, False, 1, .46)
def cypress(r, row):
    lobes = [(Vector((0, 0, z)), R) for z, R in ((2.2, 1.35), (4.2, 1.65), (6.2, 1.7), (8.2, 1.55), (10, 1.3), (11.7, 1), (13.2, .7))]
    return crown(r, row, lobes, 84, 2.1, lambda m: limb(m, row, [(Vector((0, 0, -1.5)), .3), (Vector((0, 0, 8)), .1)], 4, .7), False, 1, .4)
def acacia(r, row):  # flat umbrella
    lobes = [(Vector((0, 0, 8.4)), 2.7)] + around(r, 6, 3.9, 7.9, 2.4) + around(r, 3, 1.9, 8.6, 2.2)
    def trunk(m): limb(m, row, [(Vector((0, 0, -1.5)), .36), (Vector((.4, .1, 2.6)), .26), (Vector((.2, 0, 5)), .16)], 5, .9); branches(m, row, lobes[1:7], 3.6, .13, .8)
    return crown(r, row, lobes, 100, 2.7, trunk, False, .30, .5)
def palm(r, row):
    m = Mesh(); top = Vector((1.1, .3, 11)); limb(m, row, [(Vector((0, 0, -1.5)), .34), (Vector((.15, 0, 3.5)), .24), (Vector((.6, .15, 7.5)), .2), (top, .17)], 5, .9)
    for i in range(19):
        a = 6.283 * i * .382 + r.uniform(-.1, .1); lift = 1.15 - 1.75 * i / 18; out = Vector((math.cos(a), math.sin(a), 0)); side = Vector((-out.y, out.x, 0)); L = r.uniform(4.3, 5.1); col = r.choice((0, 1)); spine = [top + out * L * t * math.cos(lift * (1 - t * .5)) + Vector((0, 0, L * (t * math.sin(lift) - .62 * t * t))) for t in (0, .35, .7, 1)]; k = .62 + .42 * (1 - i / 18)
        for j in range(3):
            for s in (-1, 1): w = 1.15; sag = Vector((0, 0, -.45)); u0, u1 = (0, .35, .7, 1)[j:j + 2]; pts = [spine[j], spine[j+1], spine[j+1] + side * s * w + sag, spine[j] + side * s * w + sag]; uv = [cell(col, row, u, v) for u, v in ((u0, .5), (u1, .5), (u1, .5 + s * .26), (u0, .5 + s * .26))]; m.face(pts if s < 0 else pts[::-1], (k, k, k), uv if s < 0 else uv[::-1])
    return m
def dead(r, row):
    lobes = around(r, 4, 2.5, 7.4, 1.8) + around(r, 3, 1.4, 10.4, 1.6, 1); m = Mesh(); limb(m, row, [(Vector((0, 0, -1.5)), .45), (Vector((.2, 0, 4)), .30), (Vector((-.2, .2, 8.5)), .16), (Vector((.1, 0, 11.8)), .04)], 5, 1); branches(m, row, lobes, 4.6, .14, .9)
    for c, R in lobes * 3:
        d = (c - Vector((0, 0, 5))).normalized() + Vector((r.gauss(0, .5), r.gauss(0, .5), r.gauss(0, .3))); d.normalize(); s = d.cross(Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1)))).normalized(); h = 1.6; p = c - d * .4; m.face([p - s * h, p + s * h, p + s * h + d * 2 * h, p - s * h + d * 2 * h], (1, 1, 1), [cell(r.choice((0, 1)) * 0, row, u, v) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))])
    return m
def bush(r, row):
    lobes = [(Vector((0, 0, 1.2)), 1.4)] + around(r, 4, 1.2, .8, 1.1); return crown(r, row, lobes, 40, 1.7, lambda m: None, False, .85, .5)

def far(row, tall, wide, lift):
    """Two crossed side photos and one from above."""
    m = Mesh(); ext = max(tall, wide); w = ext / 2; one = (1, 1, 1); k = wide / ext / 2; tall = ext
    for a in (0, 1.5708): s = Vector((math.cos(a), math.sin(a), 0)); m.face([s * -w * 2 * k + Vector((0, 0, -.5)), s * w * 2 * k + Vector((0, 0, -.5)), s * w * 2 * k + Vector((0, 0, tall - .5)), s * -w * 2 * k + Vector((0, 0, tall - .5))], one, [cell(2, row, u, v) for u, v in ((.5 - k, 0), (.5 + k, 0), (.5 + k, 1), (.5 - k, 1))])
    ring = [(math.cos(6.283 * (i + .5) / 6), math.sin(6.283 * (i + .5) / 6)) for i in range(6)]; m.face([Vector((x * wide / 2, y * wide / 2, lift)) for x, y in ring], one, [cell(3, row, .5 + x / 2, .5 + y / 2) for x, y in ring]); return m

def fill():
    """Spreads leaf colour under the see-through parts, so edges don't turn dark when the picture shrinks."""
    out = sheet.copy()
    for row in range(ROWS):
        for col in range(COLS):
            c = out[row*S:row*S+S, col*S:col*S+S]; a = (c[..., 3] > .35).astype(np.float32); mean = (c[..., :3] * a[..., None]).sum((0, 1)) / max(a.sum(), 1); rgb = c[..., :3] * a[..., None]; w = a.copy()
            for _ in range(20):
                sr, sw = rgb.copy(), w.copy()
                for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)): sr += np.roll(rgb, d, ax); sw += np.roll(w, d, ax)
                new = (w < .5) & (sw > 0); rgb[new] = sr[new] / sw[new][:, None]; w[new] = 1
            c[..., :3] = np.where(w[..., None] > .5, rgb, mean)
            c[..., 3] = np.maximum(c[..., 3], 3 / 255)  # WebP throws away colour where alpha is exactly 0
    return out
def image():
    p = fill(); srgb = np.where(p[..., :3] < .0031308, p[..., :3] * 12.92, 1.055 * np.clip(p[..., :3], 0, 1)**(1 / 2.4) - .055); im = bpy.data.images.new('trees', S * COLS, S * ROWS, alpha=True); im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(np.concatenate([np.clip(srgb, 0, 1), p[..., 3:]], 2).astype(np.float32).ravel()); im.update(); im.pack(); return im

def main():
    shots = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None; reset(); s = bpy.context.scene
    try:
        pref = bpy.context.preferences.addons['cycles'].preferences; pref.compute_device_type = 'OPTIX'; pref.get_devices()
        for d in pref.devices: d.use = d.type == 'OPTIX'
        if any(d.use for d in pref.devices): s.cycles.device = 'GPU'
    except Exception as e: print('no GPU:', e)
    s.world.use_nodes = True; s.world.node_tree.nodes.clear(); bg = s.world.node_tree.nodes.new('ShaderNodeBackground'); wo = s.world.node_tree.nodes.new('ShaderNodeOutputWorld'); s.world.node_tree.links.new(bg.outputs[0], wo.inputs[0]); bg.inputs[0].default_value = (1, 1, 1, 1)
    green = leafy(); r = random.Random(11)
    for row, kind in enumerate(KINDS):
        for col in (0, 1): ob = (frond(r) if kind == 'spruce' else palm_leaf(r) if kind == 'palm' else bare(r) if kind == 'dead' else leaves(r, kind)).make('twig', green); photo(col, row, (0, 0, 0), (0, 0, 1), 2, 48); bpy.data.objects.remove(ob)
    y, x = np.mgrid[0:BARK, 0:BARK] / BARK; g = np.random.default_rng(4); barks = []
    for kind in KINDS:
        n = np.repeat(g.random((1, BARK)), BARK, 0) * .6 + g.random((BARK, BARK)) * .4; c = np.array(dict(spruce=(.13, .085, .06), oak=(.15, .12, .09), birch=(.62, .60, .55), pine=(.30, .15, .075), maple=(.12, .10, .085), cypress=(.16, .11, .08), acacia=(.17, .13, .09), palm=(.24, .19, .13), dead=(.15, .14, .13), bush=(.15, .12, .09))[kind])[None, None] * (.65 + .7 * n[..., None])
        if kind == 'birch':
            for _ in range(16): a, b = g.integers(0, BARK - 4), g.integers(0, BARK - 20); c[a:a + g.integers(1, 4), b:b + g.integers(8, 20)] *= .18
        barks.append(c)
    def lay():
        for row in range(ROWS): sheet[row*S:row*S+BARK, 3*S:3*S+BARK, :3] = barks[row]; sheet[row*S:row*S+BARK, 3*S:3*S+BARK, 3] = 1
    lay(); mat = flat(image()); trees = []
    for row, kind in enumerate(KINDS):
        ob = globals()[kind](random.Random(5 + row), row).make(kind, mat); trees.append(ob); t, w = TALL[kind], WIDE[kind]
        ext = max(t, w); photo(2, row, (0, 0, ext / 2 - .5), (0, -1, 0), ext, 24); photo(3, row, (0, 0, 0), (0, 0, 1), w, 24); ob.hide_render = True
    lay(); done = image(); m = bpy.data.materials.new('trees'); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); t = nt.nodes.new('ShaderNodeTexImage'); t.image = done; nt.links.new(t.outputs[0], b.inputs['Base Color']); nt.links.new(t.outputs[1], b.inputs['Alpha'])
    for row, kind in enumerate(KINDS): trees.append(far(row, TALL[kind], WIDE[kind], TALL[kind] * (.3 if kind == 'spruce' else .74 if kind in ('palm', 'acacia') else .58)).make(kind + '-far', m))
    if shots:
        im = done.copy(); im.file_format = 'PNG'; im.save(filepath=os.path.join(shots, 'trees-sheet.png')); look = flat(done)
        for i, ob in enumerate(trees): ob.hide_render = False; ob.location.x = (i % 10) * 14 - 63; ob.location.y = 0 if i < 10 else 22; ob.data.materials[0] = look
        s.render.film_transparent = False; s.render.image_settings.file_format = 'PNG'; bg.inputs[0].default_value = (.45, .6, .8, 1); shot(os.path.join(shots, 'trees.png'), (0, 6, -8), (0, 30, 120), (1600, 560), 30); im = bpy.data.images.load(os.path.join(shots, 'trees.exr')) if os.path.exists(os.path.join(shots, 'trees.exr')) else None
        for ob in trees: ob.location = (0, 0, 0)
    for ob in trees: ob.data.materials[0] = m
    export(os.path.join(ROOT, 'public', 'models', 'nature.glb'), 86); print('triangles', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in trees})
main()
