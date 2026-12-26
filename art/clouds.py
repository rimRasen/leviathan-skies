"""Models cloud puffs in Blender and photographs them lit from six sides.   python art/clouds.py
Out: public/textures/puff-a.webp (light from right, left, top; opacity) and puff-b.webp (bottom, front, back). Four puffs, 2 x 2."""
import sys, os, math, random
import bpy, bmesh, numpy as np
from mathutils import noise as N, Vector
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, 'public', 'textures'); S = 512

def puff(seed):
    r = random.Random(seed); bm = bmesh.new(); balls = [(Vector((0, 0, 0)), .56)]
    for _ in range(26):
        v = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized(); s = r.uniform(.17, .34); balls.append((v * (.80 - s) * r.uniform(.8, 1), s))
    for c, s in balls:
        n0 = len(bm.verts); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=s); bm.verts.ensure_lookup_table()
        for v in bm.verts[n0:]: v.co += c
    me = bpy.data.meshes.new('puff'); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('puff', me); bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob
    m = ob.modifiers.new('j', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .014; bpy.ops.object.modifier_apply(modifier='j'); me = ob.data; o = Vector((seed * 3.7, 1, 2)); ns = [v.normal.copy() for v in me.vertices]
    for v, n in zip(me.vertices, ns):  # cauliflower: round bumps on round bumps
        q = v.co; b = sum((1 - abs(N.noise(q * f + o)) * 2) * a for f, a in ((4, .055), (9, .034), (19, .019), (38, .010))); v.co = q + n * (b - .05)
        if v.co.length > .96: v.co *= .96 / v.co.length
    return ob
def main():
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; r = sc.render; r.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = True; sc.cycles.volume_bounces = 10; sc.cycles.max_bounces = 12; sc.cycles.volume_step_rate = 2
    try:
        pref = bpy.context.preferences.addons['cycles'].preferences; pref.compute_device_type = 'OPTIX'; pref.get_devices(); [setattr(d, 'use', d.type == 'OPTIX') for d in pref.devices]; sc.cycles.device = 'GPU' if any(d.use for d in pref.devices) else 'CPU'
    except Exception as e: print('no GPU:', e)
    print('device', sc.cycles.device)
    r.resolution_x = r.resolution_y = S; r.film_transparent = True; sc.view_settings.view_transform = 'Raw'; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_mode = 'RGBA'
    mat = bpy.data.materials.new('cloud'); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear(); vol = nt.nodes.new('ShaderNodeVolumeScatter'); vol.inputs['Color'].default_value = (1, 1, 1, 1); vol.inputs['Density'].default_value = 11; vol.inputs['Anisotropy'].default_value = .25
    out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(vol.outputs[0], out.inputs['Volume'])
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 2; co = bpy.data.objects.new('c', cam); co.location = (0, 0, 5); sc.collection.objects.link(co); sc.camera = co
    sun = bpy.data.lights.new('s', 'SUN'); sun.energy = 5; sun.angle = .2; so = bpy.data.objects.new('s', sun); sc.collection.objects.link(so)
    sides = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]; sheet = np.zeros((S * 2, S * 2, 7), np.float32)
    for k in range(4):
        ob = puff(k + 3); ob.data.materials.clear(); ob.data.materials.append(mat)
        for i, d in enumerate(sides):
            so.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler(); r.filepath = os.path.join(bpy.app.tempdir, 'p.exr'); bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(r.filepath, check_existing=False); px = np.array(im.pixels[:], np.float32).reshape(S, S, 4)[::-1]; bpy.data.images.remove(im)
            y, x = (k // 2) * S, (k % 2) * S; a = px[..., 3]; sheet[y:y+S, x:x+S, i] = px[..., 0] / np.maximum(a, .05); sheet[y:y+S, x:x+S, 6] = a
        bpy.data.objects.remove(ob)
    top = np.percentile(sheet[..., :6][sheet[..., 6] > .9], 98); print('mean per side', [(sheet[..., i][sheet[..., 6] > .9].mean() / top).round(2) for i in range(6)])
    light = np.clip(sheet[..., :6] / top, 0, 1)**.7
    st = r.image_settings; st.file_format = 'WEBP'
    for name, rgb, alpha in (('puff-a', light[..., :3], sheet[..., 6]), ('puff-b', light[..., 3:], None)):
        px = np.ones((S * 2, S * 2, 4), np.float32); px[..., :3] = rgb
        if alpha is not None: px[..., 3] = np.clip(alpha, 0, 1)
        im = bpy.data.images.new(name, S * 2, S * 2, alpha=alpha is not None); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(px[::-1].ravel()); im.file_format = 'WEBP'; p = os.path.join(OUT, name + '.webp'); im.save(filepath=p, quality=88); print('SAVED', name, os.path.getsize(p) // 1024, 'KB')
main()
