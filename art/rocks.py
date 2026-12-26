"""Sculpts the big rock formations in Blender.   python art/rocks.py [--shots folder]
Metres, standing on y=0 with roots below. No pictures: the game colours them like the cliffs around them (src/render/rocks.ts)."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, numpy as np
from mathutils import noise as N, Vector
from kit import *
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def lump(bm, at, size, turn=0, tip=0, sides=9, top=.55, rings=10):
    """A rough column: the raw block the sculpting starts from. z is up here."""
    rows = []
    for j in range(rings + 1):
        t = j / rings; r = 1 - (1 - top) * t; row = []
        for i in range(sides * 3):
            a = 2 * math.pi * i / (sides * 3); sq = 1 / max(abs(math.cos(((a * sides / 2 / math.pi) % 1 - .5) * 2 * math.pi / sides)), .5)
            x, y, z = math.cos(a) * r * size[0] * sq, math.sin(a) * r * size[1] * sq, t * size[2]
            x += z * math.tan(tip); c, s = math.cos(turn), math.sin(turn); row.append(bm.verts.new((at[0] + x * c - y * s, at[1] + x * s + y * c, at[2] + z)))
        rows.append(row)
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rows[-1]); bm.faces.new(rows[0][::-1])

def sculpt(name, make, voxel, tris, big, ledge, seed, flat_top=None, steps=.32):
    """Joins the blocks into one solid, carves ledges and cracks into it, then thins it out for the game."""
    bm = bmesh.new(); make(bm); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob
    m = ob.modifiers.new('join', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel; bpy.ops.object.modifier_apply(modifier='join')
    me = ob.data; me.update(); o = Vector((seed * 13.1, seed * 5.7, seed * 9.3)); normals = [v.normal.copy() for v in me.vertices]
    for v, n in zip(me.vertices, normals):
        p = v.co; out = Vector((n.x, n.y, 0)); side = out.length
        rough = N.fractal(p / big + o, .9, 2.1, 5) * big * .22 + (N.cell(Vector((p.x, p.y, p.z * .35)) / (big * .55) + o)) * big * .10
        q = p.z / ledge + N.noise(p / (big * 2) + o) * .8; f = q - math.floor(q); step = (min(1, f * 1.4)**2 - .5) * ledge * steps * (0.6 + N.cell(Vector((0, 0, math.floor(q)))))
        v.co = p + n * rough + (out * step if side > .3 else Vector())
        if flat_top and v.co.z > flat_top: v.co.z = flat_top + (v.co.z - flat_top) * .12
    d = ob.modifiers.new('thin', 'DECIMATE'); d.ratio = min(1, tris / max(1, sum(len(p.vertices) - 2 for p in me.polygons))); bpy.ops.object.modifier_apply(modifier='thin')
    for p in ob.data.polygons: p.use_smooth = True
    ob.data.set_sharp_from_angle(angle=math.radians(38)); return ob

def crag(seed):
    r = random.Random(seed)
    def make(bm):
        for i in range(13): a = r.random() * 6.3; q = r.uniform(0, 1)**.7 * 30; lump(bm, (math.cos(a) * q * 1.5, math.sin(a) * q * .7, -26), (r.uniform(9, 17), r.uniform(6, 11), r.uniform(44, 66) - q * .9), r.uniform(-.5, .5), r.uniform(-.1, .5), r.choice((4, 5, 6)), r.uniform(.08, .4))
    return make
def spire(bm):
    lump(bm, (0, 0, -25), (17, 15, 60), 0, 0, 8, .62); lump(bm, (1, 0, 30), (11, 10, 62), .5, .03, 7, .75); lump(bm, (3, 1, 88), (12.5, 11, 13), .2, 0, 8, .8); lump(bm, (12, 5, -25), (9, 8, 66), 1, .04, 6, .4); lump(bm, (-11, -7, -25), (10, 8, 50), 2, 0, 6, .4)
def mesa(bm):
    lump(bm, (0, 0, -30), (150, 118, 70), 0, 0, 11, .74); lump(bm, (0, 0, 30), (98, 76, 150), .2, 0, 12, .93); lump(bm, (92, 30, -20), (30, 26, 150), .5, 0, 7, .7); lump(bm, (-80, -48, -20), (36, 28, 120), 1.5, 0, 7, .72); lump(bm, (128, 44, -20), (17, 15, 118), .5, .02, 6, .65)
def arch(bm):
    # Two legs and a curved roof. The opening is about 100 m wide and 85 m high.
    for s in (-1, 1): lump(bm, (s * 74, 0, -30), (30, 27, 100), 0, 0, 8, .74); lump(bm, (s * 98, s * 8, -30), (24, 20, 72), 1, 0, 6, .5)
    for i in range(15):
        a = math.pi * i / 14; lump(bm, (math.cos(a) * 73, 0, 48 + math.sin(a) * 52), (20, 19 - 4 * math.sin(a), 24), a, 0, 7, .9, 4)

if __name__ == '__main__':
    shots = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None; reset()
    made = [sculpt('crag', crag(4), 1.7, 1100, 16, 7, 1, None, .06), sculpt('crag2', crag(9), 1.7, 1100, 16, 6, 2, None, .06), sculpt('spire', spire, 1.5, 1300, 13, 9, 3), sculpt('mesa', mesa, 4.2, 2600, 42, 24, 4, 176), sculpt('arch', arch, 2.6, 2200, 24, 13, 5)]
    for ob in made: ob.data.materials.clear(); m = bpy.data.materials.new('stone'); plain(m, (.45, .4, .35), .95, 0); ob.data.materials.append(m)
    out = os.path.join(ROOT, 'public', 'models', 'rocks.glb'); export(out); print('SAVED rocks', os.path.getsize(out) // 1024, 'KB', [len(o.data.polygons) for o in made])
    if shots:
        for i, ob in enumerate(made): ob.location.x = (0, 90, 190, 430, 740)[i]
        shot(os.path.join(shots, 'rocks.png'), (380, 60, 0), (330, 210, -760), (1500, 460), 38)
