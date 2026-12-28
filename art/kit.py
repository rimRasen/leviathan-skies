"""Shared Blender helpers: shapes in game axes (x right, y up, nose along -z), baking, export."""
import bpy, bmesh, math, os
import numpy as np

def home(file):
    """Where a finished file is saved: with the Godot game if it uses that file already, otherwise in art/models/, where it waits."""
    art = os.path.dirname(os.path.abspath(__file__)); used = os.path.join(art, '..', 'godot', 'assets', file)
    return used if os.path.exists(used) else os.path.join(art, 'models', file)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 32; s.cycles.use_denoising = False
    s.world = bpy.data.worlds.new('w')

def smooth(keys, n):
    """Smooth curve through rows of numbers sorted by their first column (no overshoot)."""
    k = np.array(keys, float); z = k[:, 0]; out = np.linspace(z[0], z[-1], n)
    out = np.unique(np.concatenate([out, z])); res = [out]
    h = np.diff(z)
    for c in range(1, k.shape[1]):
        y = k[:, c]; d = np.diff(y) / h; m = np.zeros(len(z)); m[0], m[-1] = d[0], d[-1]
        for i in range(1, len(z) - 1):
            if d[i - 1] * d[i] > 0:
                a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i])
        i = np.clip(np.searchsorted(z, out, side='right') - 1, 0, len(h) - 1); t = (out - z[i]) / h[i]
        res.append((2*t**3 - 3*t**2 + 1) * y[i] + (t**3 - 2*t**2 + t) * h[i] * m[i] + (-2*t**3 + 3*t**2) * y[i+1] + (t**3 - t**2) * h[i] * m[i+1])
    return np.stack(res, 1)

class Kit:
    """Collects faces with a material, a named moving part, and (tone, roughness, metal)."""
    def __init__(self):
        self.v, self.f = [], []
        self.parts = ['body']; self.pivot = {'body': (0, 0, 0)}
        self.part = 'body'; self.mat = 'skin'; self.tone = (1, .5, .25); self.move = None
    def use(self, mat, tone=1, rough=.5, metal=.25): self.mat, self.tone = mat, (tone, rough, metal); return self
    def begin(self, part, pivot):
        if part not in self.parts: self.parts.append(part)
        self.part = part; self.pivot[part] = pivot
    def end(self): self.part = 'body'
    def add(self, verts, faces):
        b = len(self.v)
        for p in verts: self.v.append(tuple(self.move(p)) if self.move else tuple(p))
        for f in faces: self.f.append(([b + i for i in f], self.mat, self.part, self.tone))
    def loft(self, rings, close=(True, True), loop=True):
        n = len(rings[0]); v = [p for r in rings for p in r]; f = []
        for s in range(len(rings) - 1):
            for i in range(n if loop else n - 1):
                j = (i + 1) % n; f.append((s*n + i, s*n + j, s*n + n + j, s*n + n + i))
        if close[0]: f.append(tuple(range(n))[::-1])
        if close[1]: f.append(tuple(range(len(v) - n, len(v))))
        self.add(v, f)
    def body(self, keys, rings=36, sides=28, x=0, y=0, close=(True, True)):
        """keys: z, half width, top, bottom, centre height, squareness (2 = oval, more = boxier)."""
        out = []
        for z, w, t, b, c, p in smooth(keys, rings):
            r = []
            for i in range(sides):
                a = 2 * math.pi * i / sides; ca, sa = math.cos(a), math.sin(a)
                q = 2 / max(p, 1); hx = abs(ca)**q * (1 if ca >= 0 else -1); hy = abs(sa)**q * (1 if sa >= 0 else -1)
                r.append((x + hx * w, y + c + hy * (t if sa >= 0 else b), z))
            out.append(r)
        self.loft(out, close)
    def tube(self, pts, sides=24, x=0, y=0, close=(False, False), axis='z'):
        """Round shape from (position along axis, radius)."""
        def at(a, z, r):
            c, s = r * math.cos(a), r * math.sin(a)
            return (x + c, y + s, z) if axis == 'z' else (x + c, z, y + s)
        self.loft([[at(2 * math.pi * i / sides * (1 if axis == 'z' else -1), z, r) for i in range(sides)] for z, r in pts], close)
    def box(self, cx, cy, cz, sx, sy, sz, bevel=.0, taper=1):
        b = min(bevel, sx * .45, sz * .45)
        def ring(y, k, ins):
            hx, hz = sx / 2 * k - ins, sz / 2 * k - ins
            return [(cx + a, y, cz + c) for a, c in [(-hx + b, -hz), (hx - b, -hz), (hx, -hz + b), (hx, hz - b), (hx - b, hz), (-hx + b, hz), (-hx, hz - b), (-hx, -hz + b)]] if b else [(cx + a, y, cz + c) for a, c in [(-hx, -hz), (hx, -hz), (hx, hz), (-hx, hz)]]
        rs = [ring(cy - sy/2, 1, 0), ring(cy + sy/2 - b * .7, taper, 0)] + ([ring(cy + sy/2, taper, b * .7)] if b else [])
        self.loft([r[::-1] for r in rs])
    def foil(self, outline, thick, lo=0, hi=1, a=0, b=1, spans=10, place=None, tipcap=True):
        """Wing with a rounded front and sharp back. outline: [x, z] corners. lo..hi: share of the span, a..b: share of the chord."""
        o = outline; xs = [p[0] for p in o]; x0, x1 = min(xs), max(xs)
        def cut(x):
            hit = []
            for i in range(len(o)):
                (ax, az), (bx, bz) = o[i], o[(i + 1) % len(o)]
                if ax == bx:
                    if abs(ax - x) < 1e-6: hit += [az, bz]
                elif min(ax, bx) - 1e-9 <= x <= max(ax, bx) + 1e-9: hit.append(az + (bz - az) * (x - ax) / (bx - ax))
            return min(hit), max(hit)
        s0, s1 = x0 + (x1 - x0) * lo, x0 + (x1 - x0) * hi
        xsn = sorted(set([round(s0 + (s1 - s0) * i / spans, 5) for i in range(spans + 1)] + [round(x, 5) for x in xs if s0 < x < s1]))
        cs = [a + (b - a) * c for c in (0, .015, .05, .13, .28, .5, .75, 1)]
        root = max(cut(x0 + (x1 - x0) * .02)[1] - cut(x0 + (x1 - x0) * .02)[0], .1)
        rings = []
        for x in xsn:
            f, k = cut(min(max(x, x0 + 1e-4), x1 - 1e-4)); c = k - f
            half = lambda t: thick * (.35 + .65 * c / root) * 2.6 * (math.sqrt(max(t, 0)) * .62 - .30 * t - .32 * t * t * .98) if c > .02 else .004
            up = [(x, max(half(t), .006), f + c * t) for t in cs]; dn = [(x, -max(half(t), .006) * .8, f + c * t) for t in reversed(cs)]
            r = up + dn; rings.append([place(p) for p in r] if place else r)
        self.loft(rings, (True, tipcap))
    def mirror(self, fn):
        """Runs fn for the right side, then the left."""
        old = self.move
        for s in (1, -1):
            n = len(self.f); self.move = (lambda p, s=s: (old(p) if old else p) if s > 0 else ((-(old(p) if old else p)[0],) + tuple((old(p) if old else p)[1:])))
            fn(s)
            if s < 0:
                for i in range(n, len(self.f)): self.f[i] = (self.f[i][0][::-1],) + self.f[i][1:]
        self.move = old

    # --- to Blender ---
    def build(self, name, sharp=38):
        me = bpy.data.meshes.new(name); bm = bmesh.new()
        vs = [bm.verts.new((x, -z, y)) for x, y, z in self.v]
        mats = sorted({f[1] for f in self.f}); part = bm.faces.layers.int.new('part'); tone = bm.loops.layers.float_color.new('tone')
        for idx, mat, p, t in self.f:
            idx = [i for k, i in enumerate(idx) if i != idx[k - 1]]
            try: f = bm.faces.new([vs[i] for i in idx])
            except ValueError: continue
            f.material_index = mats.index(mat); f[part] = self.parts.index(p); f.smooth = True
            for l in f.loops: l[tone] = (*t, 1)
        # Weld within each piece only: pieces are allowed to sit inside each other.
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0005)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=.0004)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for e in bm.edges: e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < math.radians(sharp)
        bm.to_mesh(me); bm.free()
        for m in mats: me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
        ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        self.ob, self.mats = ob, mats
        return ob

def unwrap(ob, margin=.003):
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=.3)
    bpy.ops.object.mode_set(mode='OBJECT')

def bake(ob, size, passes, reach=2.5):
    """Returns numpy pictures (rows from the bottom up) of what each pass sees on the surface."""
    out = {}
    bpy.context.scene.world.light_settings.distance = reach
    for p, samples in passes:
        im = bpy.data.images.new(p, size, size, float_buffer=True, alpha=True); im.colorspace_settings.name = 'Non-Color'
        for m in ob.data.materials:
            m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; nt.nodes.active = t
            o = nt.nodes.new('ShaderNodeOutputMaterial')
            if p == 'EMIT':
                a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'tone'; e = nt.nodes.new('ShaderNodeEmission')
                nt.links.new(a.outputs['Color'], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0])
            else: nt.links.new(nt.nodes.new('ShaderNodeBsdfDiffuse').outputs[0], o.inputs[0])
        bpy.context.scene.cycles.samples = samples
        kw = dict(normal_space='OBJECT') if p == 'NORMAL' else {}
        bpy.ops.object.bake(type=p, margin=6, use_clear=True, **kw)
        a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); out[p] = a.reshape(size, size, 4)[..., :3].copy()
        bpy.data.images.remove(im)
    return out

def picture(name, rgb, colour=True):
    s = rgb.shape[0]; im = bpy.data.images.new(name, s, s, alpha=False); im.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    im.pixels.foreach_set(np.concatenate([np.clip(rgb, 0, 1), np.ones((s, s, 1))], 2).astype(np.float32).ravel()); im.update(); im.pack()
    return im

def dress(mat, albedo, orm, normal, bump=1.0):
    mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear(); N, L = nt.nodes.new, nt.links.new
    b, o = N('ShaderNodeBsdfPrincipled'), N('ShaderNodeOutputMaterial'); L(b.outputs[0], o.inputs[0])
    t = N('ShaderNodeTexImage'); t.image = albedo; L(t.outputs[0], b.inputs['Base Color'])
    r = N('ShaderNodeTexImage'); r.image = orm; s = N('ShaderNodeSeparateColor'); L(r.outputs[0], s.inputs[0]); L(s.outputs[1], b.inputs['Roughness']); L(s.outputs[2], b.inputs['Metallic'])
    n = N('ShaderNodeTexImage'); n.image = normal; m = N('ShaderNodeNormalMap'); m.inputs[0].default_value = bump; L(n.outputs[0], m.inputs[1]); L(m.outputs[0], b.inputs['Normal'])

def plain(mat, colour, rough, metal, emit=0):
    mat.use_nodes = True; b = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not b:
        mat.node_tree.nodes.clear(); b = mat.node_tree.nodes.new('ShaderNodeBsdfPrincipled'); o = mat.node_tree.nodes.new('ShaderNodeOutputMaterial'); mat.node_tree.links.new(b.outputs[0], o.inputs[0])
    b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = (*colour, 1); b.inputs['Emission Strength'].default_value = emit

def split(kit):
    """One object per moving part, each turning around its own hinge."""
    src = kit.ob; made = []
    for i, name in enumerate(kit.parts):
        me = src.data.copy(); bm = bmesh.new(); bm.from_mesh(me); lay = bm.faces.layers.int['part']
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] != i], context='FACES')
        x, y, z = kit.pivot[name]; bmesh.ops.translate(bm, vec=(-x, z, -y), verts=bm.verts)
        bm.to_mesh(me); bm.free()
        for a in [a.name for a in me.attributes if a.name in ('part', 'tone')]: me.attributes.remove(me.attributes[a])
        ob = bpy.data.objects.new(name, me); ob.location = (x, -z, y); bpy.context.collection.objects.link(ob); made.append(ob)
    bpy.data.objects.remove(src)
    return made

def export(path, quality=82):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_image_format='WEBP', export_image_quality=quality, export_animations=False, export_vertex_color='NONE' if 'jet' in path else 'ACTIVE')
    print('SAVED', os.path.basename(path), os.path.getsize(path) // 1024, 'KB', sum(len(o.data.loop_triangles) or sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'), 'triangles')

def shot(path, at=(0, 0, 0), frm=(-14, 9, -17), size=(760, 430), lens=50):
    """A quick studio picture, to judge a model without the game. Positions in game axes."""
    from mathutils import Vector
    s = bpy.context.scene; B = lambda p: Vector((p[0], -p[2], p[1]))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); cam.location = B(frm); cam.data.lens = lens; cam.data.clip_end = 5000
    cam.rotation_euler = (B(at) - B(frm)).to_track_quat('-Z', 'Y').to_euler(); s.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); s.collection.objects.link(sun); sun.data.energy = 4; sun.data.angle = .02; sun.rotation_euler = B((-.5, -.8, .5)).to_track_quat('-Z', 'Y').to_euler()
    s.world.use_nodes = True; s.world.node_tree.nodes.clear(); bg = s.world.node_tree.nodes.new('ShaderNodeBackground'); wo = s.world.node_tree.nodes.new('ShaderNodeOutputWorld'); s.world.node_tree.links.new(bg.outputs[0], wo.inputs[0]); bg.inputs[0].default_value = (.45, .6, .8, 1); bg.inputs[1].default_value = .8
    s.render.resolution_x, s.render.resolution_y = size; s.cycles.samples = 24; s.view_settings.view_transform = 'AgX'; s.render.filepath = path; bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam); bpy.data.objects.remove(sun)
