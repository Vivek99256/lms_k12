# Builds the reusable "student" character GLB from the CC0 Quaternius Universal Base Characters (Standard).
# Adds school clothing (shirt, shorts, socks, shoes) skinned to the same skeleton, tints hair/skin textures, resizes textures.
# Run: blender -b -P build_student.py   ->  ../../public/hq/char/student.glb
import bpy, bmesh, os, math
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
Q = os.path.join(HERE, '..', 'quaternius', 'ubc', 'Universal Base Characters[Standard]')
OUT = os.path.abspath(os.path.join(HERE, '..', '..', 'public', 'hq', 'char'))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(Q, 'Base Characters', 'Godot - UE', 'Superhero_Male_FullBody.gltf'))
main_arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
body = bpy.data.objects['SuperHero_Male']
hp = os.path.join(Q, 'Hairstyles', 'Rigged to Head Bone', 'glTF (Godot -Unreal)')
extra = []
for h in ['Hair_SimpleParted', 'Eyebrows_Regular']:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(hp, h + '.gltf'))
    extra += [o for o in bpy.data.objects if o not in before]
# re-point imported hair meshes at the main skeleton; drop duplicate armatures and bone-shape helper meshes
for o in list(extra):
    if o.type == 'MESH' and o.name.startswith('Icosphere'):
        bpy.data.objects.remove(o); continue
    if o.type == 'MESH':
        for m in o.modifiers:
            if m.type == 'ARMATURE': m.object = main_arm
        o.parent = main_arm
for o in list(bpy.data.objects):
    if o.type == 'ARMATURE' and o is not main_arm: bpy.data.objects.remove(o)
    elif o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o.name in ('Eyebrows',) and any(x.name == 'Eyebrows_Regular' for x in bpy.data.objects):
        pass  # the body-bundled eyebrows stay; extra regular brows are removed below
for o in list(bpy.data.objects):
    if o.name.startswith('Eyebrows_Regular'): bpy.data.objects.remove(o)

def mat(name, rgb, rough=0.8):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough
    return m

def garment(name, cuts, inflate, thick, material, smooth=0):
    """Copy the body and keep the slab between clean plane cuts. cuts = [((x,y,z) normal, point)], geometry on the normal side is kept."""
    me = body.data.copy(); ob = bpy.data.objects.new(name, me)
    for vg in body.vertex_groups: ob.vertex_groups.new(name=vg.name)
    ob.parent = main_arm; ob.matrix_parent_inverse = body.matrix_parent_inverse
    bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new(); bm.from_mesh(me)
    for normal, point in cuts:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=point, plane_no=normal, clear_inner=True, clear_outer=False)
    if name == 'Shirt':  # neck opening: remove the neck/trapezius column above the collar line
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > 1.50 and math.hypot(v.co.x, v.co.y - 0.03) < 0.078], context='VERTS')
    bm.verts.ensure_lookup_table()
    if name == 'Shirt':  # relax the neck-hole boundary so the cut reads as a clean collar line
        for _ in range(14):
            for v in [v for v in bm.verts if v.is_boundary and v.co.z > 1.49 and abs(v.co.x) < 0.12]:
                nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
                if len(nb) == 2: v.co = v.co * 0.4 + (nb[0].co + nb[1].co) * 0.3
    bm.verts.ensure_lookup_table()
    for _ in range(smooth): bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    for v in bm.verts: v.co += v.normal * inflate
    bm.to_mesh(me); bm.free()
    me.materials.clear(); me.materials.append(material)
    mod = ob.modifiers.new('arm', 'ARMATURE'); mod.object = main_arm
    sol = ob.modifiers.new('solid', 'SOLIDIFY'); sol.thickness = thick; sol.offset = 1
    return ob

white = mat('Shirt', (0.93, 0.94, 0.95), 0.9)
navy = mat('Shorts', (0.06, 0.10, 0.26), 0.88)
sock = mat('Socks', (0.92, 0.92, 0.92), 0.95)
shoe = mat('Shoes', (0.06, 0.06, 0.07), 0.55)
shirt = garment('Shirt', [((0,0,1),(0,0,0.985)), ((0,0,-1),(0,0,1.565)), ((-1,0,0),(0.405,0,0)), ((1,0,0),(-0.405,0,0))], 0.014, 0.006, white)
shorts = garment('Shorts', [((0,0,1),(0,0,0.60)), ((0,0,-1),(0,0,1.02)), ((-1,0,0),(0.30,0,0)), ((1,0,0),(-0.30,0,0))], 0.012, 0.006, navy)
socks = garment('Socks', [((0,0,1),(0,0,0.09)), ((0,0,-1),(0,0,0.30)), ((-1,0,0),(0.30,0,0)), ((1,0,0),(-0.30,0,0))], 0.006, 0.004, sock)
shoes = garment('Shoes', [((0,0,-1),(0,0,0.10)), ((-1,0,0),(0.30,0,0)), ((1,0,0),(-0.30,0,0))], 0.020, 0.008, shoe, smooth=6)

# --- textures: resize, tint hair dark, warm the skin ---
def edit_image(img, fn, size=None):
    if size and (img.size[0] > size): img.scale(size, size)
    w, h = img.size[0], img.size[1]
    px = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(px); px = px.reshape(-1, 4)
    if fn: px = fn(px)
    img.pixels.foreach_set(px.reshape(-1)); img.update()
for img in bpy.data.images:
    n = img.name
    if n.startswith('T_Hair_1_BaseColor'):
        def tint(px):
            lum = (px[:, 0] * 0.3 + px[:, 1] * 0.59 + px[:, 2] * 0.11)[:, None]
            px[:, 0:3] = np.clip(lum * np.array([0.30, 0.19, 0.12]) * 1.35, 0, 1); return px
        edit_image(img, tint, 1024)
    elif n.startswith('T_Superhero_Male_Dark'):
        edit_image(img, lambda px: (px.__setitem__((slice(None), slice(0, 3)), np.clip(px[:, 0:3] * np.array([0.95, 0.82, 0.70]), 0, 1)) or px), 1024)
    elif img.size[0] > 1024: edit_image(img, None, 1024)

for o in bpy.data.objects: o.select_set(False)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'student.glb'), export_format='GLB', export_animations=False, export_apply=False, export_yup=True, export_image_format='AUTO')
print('EXPORTED', [(o.name, o.type) for o in bpy.data.objects])
