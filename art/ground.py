"""Makes the close-up ground pictures.   python art/ground.py [canopy scree rock meadow]
Each repeats without a seam. Red and green: which way the surface leans (x, z). Blue: how bright it is.
canopy and scree are real models photographed from straight above; rock and meadow are calculated."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from mathutils import noise as mnoise, Vector, Matrix
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, 'public', 'textures'); os.makedirs(OUT, exist_ok=True)
N = 1024

def save(name, nx, nz, b):
    a = np.ones((N, N, 4), np.float32); a[..., 0] = nx * .5 + .5; a[..., 1] = nz * .5 + .5; a[..., 2] = b
    im = bpy.data.images.new(name, N, N); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.clip(a, 0, 1)[::-1].ravel())
    s = bpy.context.scene.render.image_settings; s.file_format = 'WEBP'; s.quality = 90; s.color_mode = 'RGB'
    im.file_format = 'WEBP'; p = os.path.join(OUT, name + '.webp'); im.save(filepath=p, quality=90); print('SAVED', name, os.path.getsize(p) // 1024, 'KB', 'mean', a[..., :3].mean((0, 1)).round(2))

# --- calculated ---
def fft(beta, seed, sx=1, sy=1, low=1):
    """Repeating random texture. Larger beta: smoother. sx, sy stretch it."""
    r = np.random.default_rng(seed); f = np.fft.fftfreq(N) * N; q = np.hypot(f[None] * sx, f[:, None] * sy); q[0, 0] = 1
    s = np.fft.fft2(r.normal(size=(N, N))) * q**(-beta / 2) * (q >= low); v = np.fft.ifft2(s).real; return (v - v.mean()) / v.std()
def cells(n, seed, sy=1):
    """Distance to the nearest and second nearest of n*n scattered points, repeating."""
    r = np.random.default_rng(seed); g = r.random((n, n, 2)); y, x = np.mgrid[0:N, 0:N] / N * n; ix, iy = x.astype(int), y.astype(int); a = np.full((N, N), 9.); b = a.copy(); who = np.zeros((N, N))
    val = r.random((n, n))
    for j in range(-1, 2):
        for i in range(-1, 2):
            cx, cy = (ix + i) % n, (iy + j) % n; d = np.hypot(ix + i + g[cy, cx, 0] - x, (iy + j + g[cy, cx, 1] - y) * sy); m = d < a; b = np.where(m, a, np.minimum(b, d)); who = np.where(m, val[cy, cx], who); a = np.where(m, d, a)
    return a, b, who
def lean(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength; gz = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength; l = np.sqrt(gx**2 + gz**2 + 1); return -gx / l, -gz / l
def rock():
    # Cliff face: rows run sideways (layers of stone), broken by upright cracks.
    warp = fft(3.2, 1); y, x = np.mgrid[0:N, 0:N] / N; h = np.zeros((N, N))
    for k, (n, amt) in enumerate(((7, 1), (17, .6), (41, .3))):
        q = y * n + warp * .22 * (n / 7)**.5 + .15 * fft(3, 20 + k, 1, .3); f = q - np.floor(q); step = np.sin(np.floor(q) % n * 12.9) * 43758.5; step -= np.floor(step); h += (np.minimum(f * 1.15, 1) ** 3 * .7 + step * .8) * amt
    a, b, w = cells(9, 3, .45); a2, b2, w2 = cells(26, 4, .5); crack = np.clip((b - a) * 7, 0, 1), np.clip((b2 - a2) * 5, 0, 1)
    h = h * 1.25 + w * .7 + w2 * .3 + crack[0] * .16 + crack[1] * .12 + fft(2.4, 5) * .3
    nx, nz = lean(h, 5); save('rock', nx, nz, np.clip(.5 + (h - h.mean()) * .13 + (crack[0] - .8) * .07 + (crack[1] - .8) * .07 + fft(1.8, 6) * .05, 0, 1))
def meadow():
    tuft = fft(1.5, 11, low=20); clump = fft(2.6, 12, low=4); a, b, w = cells(48, 13); h = tuft * .5 + clump * .5 + np.clip(.45 - a, 0, 1) * 2.2 * (w > .45)
    nx, nz = lean(h, 1.3); save('meadow', nx, nz, np.clip(.5 + tuft * .055 + clump * .075 + np.clip(.45 - a, 0, 1) * (w - .7) * .7, 0, 1))

# --- photographed ---
def blob(name, seed, sub, rough, scale, flat=1.):
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); o = Vector((seed * 7.3, seed * 1.7, seed * 3.1))
    for v in bm.verts:
        n = v.co.normalized(); d = 1 + rough * mnoise.fractal(n * scale + o, .9, 2.2, 5); v.co = Vector((n.x * d, n.y * d, n.z * d * flat))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return me
def pine(name, seed):
    import bmesh
    r = random.Random(seed); bm = bmesh.new()
    for t in range(9):
        R = 1 - t / 9.6; z = t * .3; top = bm.verts.new((0, 0, z + .5)); n = 18; rim = []
        for i in range(n): a = 2 * math.pi * i / n + t; q = R * (1 if i % 2 else .6) * r.uniform(.8, 1.15); rim.append(bm.verts.new((math.cos(a) * q, math.sin(a) * q, z - .22 * R)))
        for i in range(n): bm.faces.new((rim[i], rim[(i + 1) % n], top))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return me
def photograph(name, shapes, items, tile, floor=.12):
    """items: (shape, x, y, z, size, turn). Copies past the edges make it repeat."""
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; shapes = [f() for f in shapes]
    mat = bpy.data.materials.new('m'); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear(); em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(em.outputs[0], out.inputs[0])
    geo = nt.nodes.new('ShaderNodeNewGeometry'); half = nt.nodes.new('ShaderNodeVectorMath'); half.operation = 'MULTIPLY_ADD'; half.inputs[1].default_value = half.inputs[2].default_value = (.5, .5, .5); nt.links.new(geo.outputs['Normal'], half.inputs[0])
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.samples = 12; ao.inputs['Distance'].default_value = tile * .05
    info = nt.nodes.new('ShaderNodeObjectInfo'); mix = nt.nodes.new('ShaderNodeMath'); mix.operation = 'MULTIPLY_ADD'; mix.inputs[1].default_value = .45; mix.inputs[2].default_value = .62; nt.links.new(info.outputs['Random'], mix.inputs[0])
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; nt.links.new(ao.outputs['AO'], mul.inputs[0]); nt.links.new(mix.outputs[0], mul.inputs[1])
    for me in shapes:
        me.materials.append(mat); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    rnd = random.Random(5)
    for s, x, y, z, size, turn in items:
        luck = None
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                X, Y = x + i * tile, y + j * tile
                if max(abs(X), abs(Y)) > tile / 2 + size * 1.3: continue
                ob = bpy.data.objects.new('o', shapes[s]); ob.matrix_world = Matrix.Translation((X, Y, z)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Scale(size, 4); sc.collection.objects.link(ob)
    bpy.ops.mesh.primitive_plane_add(size=tile * 2); bpy.context.object.data.materials.append(mat)
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = tile; cam.clip_end = 1000; co = bpy.data.objects.new('c', cam); co.location = (0, 0, 300); sc.collection.objects.link(co); sc.camera = co
    r = sc.render; r.engine = 'CYCLES'; r.resolution_x = r.resolution_y = N; sc.cycles.samples = 12; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 1; sc.view_settings.view_transform = 'Raw'; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '32'
    got = []
    for src in (half.outputs[0], mul.outputs[0]):
        for l in list(em.inputs[0].links): nt.links.remove(l)
        nt.links.new(src, em.inputs[0]); r.filepath = os.path.join(bpy.app.tempdir, name + '.exr'); bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(r.filepath, check_existing=False); got.append(np.array(im.pixels[:], np.float32).reshape(N, N, -1)[::-1]); bpy.data.images.remove(im)
    n, b = got; save(name, n[..., 0] * 2 - 1, -(n[..., 1] * 2 - 1), b[..., 0])
def scatter(n, tile, gap, seed, make):
    r = random.Random(seed); got = []
    for _ in range(n * 30):
        if len(got) >= n: break
        size = make(r); x, y = (r.random() - .5) * tile, (r.random() - .5) * tile
        if all(math.hypot((x - a + tile / 2) % tile - tile / 2, (y - b + tile / 2) % tile - tile / 2) > (size + c) * gap for a, b, c in got): got.append((x, y, size))
    return r, got
def canopy():
    r, got = scatter(420, 130, .62, 3, lambda r: r.uniform(2.6, 5.4)); print('trees', len(got))
    photograph('canopy', [lambda: blob('a', 1, 5, .42, 2.1, .8), lambda: blob('b', 2, 5, .42, 2.3, .8), lambda: pine('p', 1), lambda: pine('q', 2)], [((r.choice((0, 1)) if r.random() < .4 else r.choice((2, 3))), x, y, s * .6 + r.uniform(0, 3), s, r.random() * 6.3) for x, y, s in got], 130)
def scree():
    r, got = scatter(1500, 24, .72, 7, lambda r: .16 + 1.1 * r.random()**5)
    photograph('scree', [(lambda k=k: blob(f's{k}', k + 5, 4, .55, 1.2, .6)) for k in range(5)], [(r.randrange(5), x, y, s * .15, s, r.random() * 6.3) for x, y, s in got], 24)

if __name__ == '__main__':
    todo = [a for a in sys.argv[1:] if a in ('canopy', 'scree', 'rock', 'meadow')] or ['canopy', 'scree', 'rock', 'meadow']
    for t in todo: globals()[t]()
