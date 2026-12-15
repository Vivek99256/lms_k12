# Shared Blender helpers for the HQ asset pipeline (loft meshes, noise textures, material builders).
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector

def to_three(p):  # Blender (x, y, z-up) -> glTF/three (x, z, -y)
    return [round(p[0], 5), round(p[2], 5), round(-p[1], 5)]

def noise(h, w, cells_y, cells_x, seed):
    """Bilinear value noise on an (h, w) grid with the given number of lattice cells (tileable in x and y)."""
    rng = np.random.default_rng(seed)
    g = rng.random((cells_y, cells_x))
    ys = np.linspace(0, cells_y, h, endpoint=False); xs = np.linspace(0, cells_x, w, endpoint=False)
    y0 = np.floor(ys).astype(int); x0 = np.floor(xs).astype(int); fy = (ys - y0)[:, None]; fx = (xs - x0)[None, :]
    y1 = (y0 + 1) % cells_y; x1 = (x0 + 1) % cells_x
    fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
    a = g[np.ix_(y0, x0)]; b = g[np.ix_(y0, x1)]; c = g[np.ix_(y1, x0)]; d = g[np.ix_(y1, x1)]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy

def fbm(h, w, base_y, base_x, octaves, seed):
    out = np.zeros((h, w)); amp = 1.0; tot = 0.0
    for o in range(octaves):
        out += amp * noise(h, w, base_y * 2 ** o, base_x * 2 ** o, seed + o); tot += amp; amp *= 0.5
    return out / tot

def normal_from_height(hf, strength):
    gx = np.roll(hf, -1, 1) - np.roll(hf, 1, 1); gy = np.roll(hf, -1, 0) - np.roll(hf, 1, 0)
    n = np.stack([-gx * strength, gy * strength, np.ones_like(hf)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5

def save_image(name, rgb, path, srgb):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False)
    lin = np.clip(rgb, 0, 1)
    if srgb: lin = lin ** 2.2
    px = np.concatenate([lin, np.ones((h, w, 1))], -1).astype(np.float32).reshape(-1)
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'  # must precede the pixel write or the buffer is reset
    img.pixels.foreach_set(px)
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    return img

def textured_material(name, albedo, normal=None, rough=None, rough_val=0.5, normal_strength=1.0, emission=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    def tex(img, loc):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; n.location = loc; return n
    t = tex(albedo, (-600, 300)); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if normal is not None:
        tn = tex(normal, (-600, 0)); nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = rough_val
    return m

def loft(name, pts, rz, ry, seg=20, mat=None, caps=True, up=Vector((0, 0, 1)), uv_len=1.0):
    """Tube along `pts` with per-ring half-extents (rz along `up`, ry across). Smooth shaded, UV: u around, v along (x uv_len)."""
    pts = [Vector(p) for p in pts]
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap')
    rings = []
    N = len(pts)
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, N - 1)] - pts[max(i - 1, 0)]).normalized()
        n1 = (up - t * up.dot(t)); n1 = n1.normalized() if n1.length > 1e-6 else Vector((0, 1, 0))
        n2 = t.cross(n1).normalized()
        rings.append([bm.verts.new(p + n1 * (rz[i] * math.cos(2 * math.pi * k / seg)) + n2 * (ry[i] * math.sin(2 * math.pi * k / seg))) for k in range(seg)])
    for i in range(N - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            f = bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))
            for loop, (vi, kk) in zip(f.loops, [(i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k)]):
                loop[uvl].uv = (kk / seg, vi / (N - 1) * uv_len)
    if caps:
        for end, idx in ((0, 0), (1, N - 1)):
            c = bm.verts.new(pts[idx]); ring = rings[idx]
            for k in range(seg):
                f = bm.faces.new((c, ring[(k + 1) % seg], ring[k]) if end == 0 else (c, ring[k], ring[(k + 1) % seg]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    if mat: me.materials.append(mat)
    return ob

def sphere(name, c, r, scale=(1, 1, 1), mat=None, seg=24, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1.0)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    ob.scale = (r * scale[0], r * scale[1], r * scale[2]); ob.location = c; ob.rotation_euler = rot
    if mat: me.materials.append(mat)
    bpy.context.view_layer.update()
    me.transform(ob.matrix_world); ob.scale = (1, 1, 1); ob.location = (0, 0, 0); ob.rotation_euler = (0, 0, 0)
    return ob

def lerp_list(keys, n):
    """Piecewise-linear profile through (t, value) keys sampled at n points."""
    out = []
    for i in range(n):
        t = i / (n - 1)
        for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
            if t0 <= t <= t1:
                out.append(v0 + (v1 - v0) * (t - t0) / max(t1 - t0, 1e-9)); break
    return out
