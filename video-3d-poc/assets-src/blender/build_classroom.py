# Science classroom corner + props for the HQ sample (Blender coords: z up, the student faces -y).
# Textures: Poly Haven CC0 (floor, wall, wood). Everything else is modelled here.
# Run: blender -b -P build_classroom.py -> public/hq/env/classroom.glb, public/hq/env/glass.glb
import bpy, bmesh, os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_blender import *
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.abspath(os.path.join(HERE, '..', '..', 'public', 'hq'))
bpy.ops.wm.read_factory_settings(use_empty=True)
V = Vector

def pbr(name, base=None, tex=None, rough=0.7, metal=0.0, normal=None, emit=None, emit_strength=1.0, alpha=None, nstr=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(PUB, 'tex', tex)); t.image.colorspace_settings.name = 'sRGB'
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    elif base: b.inputs['Base Color'].default_value = (*base, 1)
    if normal:
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = bpy.data.images.load(os.path.join(PUB, 'tex', normal)); tn.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nstr
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = emit_strength
    if alpha is not None: b.inputs['Alpha'].default_value = alpha; m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
    return m

def box(name, size, loc, mat, bevel=0.006, uvscale=1.0, rot_z=0.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co.x *= size[0]; v.co.y *= size[1]; v.co.z *= size[2]
    if bevel > 0: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect='EDGES')
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            p = l.vert.co
            u, v = [(p.y, p.z), (p.x, p.z), (p.x, p.y)][ax]
            l[uv].uv = (u * uvscale, v * uvscale)
    bm.normal_update()
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = False
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    ob.location = loc; ob.rotation_euler = (0, 0, rot_z); me.materials.append(mat)
    return ob

floor_m = pbr('Floor', tex='laminate_floor_02_Diffuse.jpg', normal='laminate_floor_02_nor_gl.jpg', rough=0.45, nstr=0.6)
wall_m = pbr('Wall', tex='beige_wall_001_Diffuse.jpg', normal='beige_wall_001_nor_gl.jpg', rough=0.9, nstr=0.5)
paint_m = pbr('Wainscot', base=(0.16, 0.36, 0.40), rough=0.6)
white_m = pbr('Trim', base=(0.9, 0.9, 0.88), rough=0.5)
wood_m = pbr('Wood', tex='wood_table_001_Diffuse.jpg', normal='wood_table_001_nor_gl.jpg', rough=0.5, nstr=0.6)
dark_wood = pbr('DarkWood', base=(0.20, 0.11, 0.06), rough=0.55)
sky_m = pbr('Sky', base=(0.75, 0.88, 1.0), rough=1.0, emit=(0.75, 0.88, 1.0), emit_strength=2.6)
metal_m = pbr('Metal', base=(0.55, 0.57, 0.6), rough=0.35, metal=1.0)
# chalkboard: dark slate with faint chalk dust and a few strokes (generated, no text)
H, W = 512, 1024
dust = fbm(H, W, 6, 12, 4, 71)
img = np.zeros((H, W, 3)); img[...] = np.array([0.07, 0.17, 0.13]) + 0.05 * dust[..., None]
rng = np.random.default_rng(3)
for _ in range(14):
    x0, y0 = rng.integers(60, 900), rng.integers(60, 440); L = rng.integers(60, 220); ang = rng.random() * 0.5 - 0.25
    for s in range(L):
        x = int(x0 + s); y = int(y0 + s * ang)
        if 0 <= y < H - 2 and 0 <= x < W: img[y:y + 2, x] = np.array([0.82, 0.84, 0.8]) * (0.6 + 0.4 * rng.random())
img = np.clip(img + 0.10 * fbm(H, W, 3, 6, 3, 81)[..., None] * 0.4, 0, 1)
cb = save_image('chalkboard', img, os.path.join(PUB, 'tex', 'chalkboard.png'), True)
board_m = bpy.data.materials.new('Chalkboard'); board_m.use_nodes = True
tb = board_m.node_tree.nodes.new('ShaderNodeTexImage'); tb.image = cb
board_m.node_tree.links.new(tb.outputs['Color'], board_m.node_tree.nodes['Principled BSDF'].inputs['Base Color']); board_m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9

# ---- room shell (x:-4..3, y:-4..3) ----
box('floor', (8.0, 8.0, 0.05), (-0.5, -0.5, -0.025), floor_m, 0, 0.7)
box('wall_back', (8.0, 0.12, 3.2), (-0.5, 3.06, 1.6), wall_m, 0, 0.45)      # y = +3
box('wall_side', (0.12, 8.0, 3.2), (3.06, -0.5, 1.6), wall_m, 0, 0.45)      # x = +3 (window wall)
box('wainscot_back', (8.0, 0.02, 0.95), (-0.5, 2.99, 0.475), paint_m, 0.0, 1)
box('wainscot_side', (0.02, 8.0, 0.95), (2.99, -0.5, 0.475), paint_m, 0.0, 1)
box('skirting_back', (8.0, 0.03, 0.10), (-0.5, 2.985, 0.05), white_m, 0.004)
box('skirting_side', (0.03, 8.0, 0.10), (2.985, -0.5, 0.05), white_m, 0.004)
box('rail_back', (8.0, 0.04, 0.045), (-0.5, 2.98, 0.97), white_m, 0.004)
box('rail_side', (0.04, 8.0, 0.045), (2.98, -0.5, 0.97), white_m, 0.004)
# ---- window on the x=+3 wall: opening is visual only (sky plane behind panes) ----
wy, wz, ww, wh = -0.4, 1.75, 2.4, 1.5
box('sky', (0.02, ww, wh), (3.0, wy, wz), sky_m, 0)
for k, (cy) in enumerate([wy - ww / 2, wy + ww / 2]): box(f'win_post{k}', (0.12, 0.10, wh + 0.1), (2.95, cy, wz), white_m, 0.006)
for k, (cz) in enumerate([wz - wh / 2, wz + wh / 2]): box(f'win_rail{k}', (0.12, ww + 0.1, 0.10), (2.95, wy, cz), white_m, 0.006)
box('win_mullion_v', (0.10, 0.05, wh), (2.95, wy, wz), white_m, 0.004); box('win_mullion_h', (0.10, ww, 0.05), (2.95, wy, wz), white_m, 0.004)
box('win_sill', (0.30, ww + 0.30, 0.05), (2.88, wy, wz - wh / 2 - 0.07), white_m, 0.008)
# ---- chalkboard on the y=+3 wall ----
bx, bz = -1.4, 1.55
box('board', (2.8, 0.03, 1.25), (bx, 2.96, bz), board_m, 0, 0.3)
box('board_frame_top', (2.96, 0.05, 0.08), (bx, 2.955, bz + 0.665), wood_m, 0.006, 1); box('board_frame_bot', (2.96, 0.05, 0.08), (bx, 2.955, bz - 0.665), wood_m, 0.006, 1)
for k, sx in enumerate((-1, 1)): box(f'board_frame_side{k}', (0.08, 0.05, 1.41), (bx + sx * 1.44, 2.955, bz), wood_m, 0.006, 1)
box('chalk_tray', (2.7, 0.10, 0.04), (bx, 2.92, bz - 0.70), wood_m, 0.006, 1)
for k, cx in enumerate((-0.4, -0.3, 0.2)): box(f'chalk{k}', (0.07, 0.016, 0.016), (bx + cx, 2.92, bz - 0.675), white_m, 0.004, 1, 0.3 * k)
# ---- shelf unit under the window (books, jars) ----
box('shelf_unit', (0.35, 1.6, 0.9), (2.80, 1.6, 0.45), dark_wood, 0.01, 1)
rng = np.random.default_rng(5); palette = [(0.7, 0.15, 0.12), (0.15, 0.35, 0.6), (0.2, 0.5, 0.3), (0.85, 0.65, 0.15), (0.45, 0.2, 0.5), (0.9, 0.9, 0.85)]
yy = 0.85
for i in range(11):
    w_ = 0.035 + 0.02 * rng.random(); h_ = 0.22 + 0.1 * rng.random()
    box(f'book{i}', (0.2, w_, h_), (2.78, yy + w_ / 2, 0.9 + h_ / 2), pbr(f'book{i}', base=palette[i % len(palette)], rough=0.6), 0.003, 1); yy += w_ + 0.004
# ---- lab bench (student stands at its end; bench runs along x) ----
BX, BY, BH = 0.1, -0.62, 0.86
box('bench_top', (2.2, 0.72, 0.05), (BX, BY, BH - 0.025), wood_m, 0.008, 0.8)
box('bench_apron', (2.0, 0.60, 0.10), (BX, BY, BH - 0.10), dark_wood, 0.004, 1)
for sx in (-1, 1):
    for sy in (-1, 1): box(f'bench_leg{sx}{sy}', (0.07, 0.07, BH - 0.05), (BX + sx * 0.98, BY + sy * 0.27, (BH - 0.05) / 2), dark_wood, 0.004, 1)
box('bench_shelf', (1.9, 0.56, 0.03), (BX, BY, 0.22), dark_wood, 0.004, 1)
# props on the bench: books, notebook, ruler, pencil box
for i, (c, dx, dy, rz, h_) in enumerate([((0.15, 0.30, 0.55), 0.55, -0.1, 0.12, 0.04), ((0.75, 0.25, 0.2), 0.56, -0.1, 0.12, 0.035), ((0.9, 0.8, 0.2), 0.56, -0.1, 0.08, 0.03)]):
    box(f'prop_book{i}', (0.24, 0.17, h_), (BX + dx, BY + dy, BH + 0.01 + sum([0.04, 0.035, 0.03][:i]) + h_ / 2), pbr(f'pb{i}', base=c, rough=0.6), 0.004, 1, rz)
box('notebook', (0.21, 0.15, 0.012), (BX - 0.62, BY + 0.12, BH + 0.007), pbr('nb', base=(0.9, 0.9, 0.85), rough=0.8), 0.002, 1, 0.3)
box('ruler', (0.30, 0.03, 0.004), (BX - 0.55, BY - 0.14, BH + 0.004), pbr('ruler', base=(0.85, 0.75, 0.4), rough=0.5), 0.001, 1, -0.2)
# stool + school bag on the floor
box('stool_seat', (0.34, 0.34, 0.04), (-1.15, -0.55, 0.50), wood_m, 0.01, 1)
for k, (sx, sy) in enumerate([(-1, -1), (1, -1), (-1, 1), (1, 1)]): box(f'stool_leg{k}', (0.035, 0.035, 0.48), (-1.15 + sx * 0.13, -0.55 + sy * 0.13, 0.24), metal_m, 0.003, 1)
box('bag', (0.30, 0.16, 0.38), (-1.55, -0.2, 0.19), pbr('bag', base=(0.12, 0.22, 0.48), rough=0.8), 0.04, 1, 0.5)
box('bag_pocket', (0.22, 0.04, 0.16), (-1.51, -0.29, 0.14), pbr('bagp', base=(0.9, 0.7, 0.15), rough=0.8), 0.015, 1, 0.5)
# ---- export room (static, no animation) ----
for o in bpy.data.objects: o.select_set(False)
bpy.ops.export_scene.gltf(filepath=os.path.join(PUB, 'env', 'classroom.glb'), export_format='GLB', export_animations=False, export_yup=True, export_apply=True)

# ---- the drinking glass (separate file: it is attached to the student's hand) ----
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
glass_m = pbr('GlassMat', base=(0.92, 0.97, 1.0), rough=0.04, alpha=0.20)
water_m = pbr('WaterMat', base=(0.55, 0.78, 0.95), rough=0.05, alpha=0.55)
def lathe(name, prof, mat, seg=40):
    bm = bmesh.new(); rings = []
    for (r, z) in prof:
        rings.append([bm.verts.new((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), z)) for k in range(seg)])
    for i in range(len(rings) - 1):
        for k in range(seg):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); me.materials.append(mat); return ob
# glass: outside wall, rim, inside wall, base (origin at the glass's base centre, 0.11 m tall)
outer = [(0.030, 0.0), (0.034, 0.004), (0.0345, 0.05), (0.0385, 0.108), (0.0395, 0.110), (0.0375, 0.1105), (0.0345, 0.108), (0.031, 0.05), (0.0295, 0.008), (0.0, 0.007)]
lathe('glass', outer, glass_m)
lathe('water', [(0.0, 0.009), (0.0295, 0.009), (0.031, 0.05), (0.0335, 0.092), (0.0, 0.092)], water_m)
for o in bpy.data.objects: o.select_set(False)
bpy.ops.export_scene.gltf(filepath=os.path.join(PUB, 'env', 'glass.glb'), export_format='GLB', export_animations=False, export_yup=True, export_apply=True)
print('DONE')
