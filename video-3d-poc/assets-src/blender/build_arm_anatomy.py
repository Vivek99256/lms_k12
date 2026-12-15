# Right-arm anatomy for the "voluntary movement" sample: skeleton (rigid pieces), forearm muscle masses and the textures
# used by the runtime-generated biceps / triceps. Everything is in the same rest-pose space as the student GLB.
# Rigid pieces are named  <part>__<boneName>  so the player can attach each to the matching bone of the student skeleton.
# Run: blender -b -P build_arm_anatomy.py -> public/hq/anatomy/arm.glb, public/hq/anatomy/anchors.json, public/hq/tex/{muscle,tendon}_*.png
import bpy, os, sys, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_blender import *
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.abspath(os.path.join(HERE, '..', '..', 'public', 'hq'))
os.makedirs(os.path.join(PUB, 'anatomy'), exist_ok=True); os.makedirs(os.path.join(PUB, 'tex'), exist_ok=True)
Q = os.path.join(HERE, '..', 'quaternius', 'ubc', 'Universal Base Characters[Standard]')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(Q, 'Base Characters', 'Godot - UE', 'Superhero_Male_FullBody.gltf'))
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
def bone(n): b = arm.pose.bones[n]; return Vector(b.head), Vector(b.tail)
# remove the imported character; we only needed the skeleton positions
for o in list(bpy.data.objects):
    if o.type == 'MESH': bpy.data.objects.remove(o)

S, _ = bone('upperarm_r'); E, _ = bone('lowerarm_r'); W, _ = bone('hand_r')
V = Vector
# ---------------- textures ----------------
H = Wd = 512
# bone: ivory with cloudy mottling + fine pores
m1 = fbm(H, Wd, 4, 4, 5, 11); m2 = fbm(H, Wd, 16, 16, 3, 23)
bone_rgb = np.stack([0.90 + 0.06 * m1, 0.85 + 0.06 * m1, 0.72 + 0.07 * m1], -1) * (0.93 + 0.12 * m2[..., None])
bone_alb = save_image('bone_albedo', bone_rgb, os.path.join(PUB, 'tex', 'bone_albedo.png'), True)
bone_nor = save_image('bone_normal', normal_from_height(fbm(H, Wd, 24, 24, 4, 5), 3.0), os.path.join(PUB, 'tex', 'bone_normal.png'), False)
# muscle: long parallel fibres (streaks run along v), darker fascicle boundaries, faint cross-banding
Hm = 1024; Wm = 1024
col = fbm(1, Wm, 1, 220, 3, 31)[0]                       # per-column fibre brightness
slow = fbm(Hm, Wm, 6, 4, 3, 41)                           # slow variation along the fibre
fib = np.clip(0.55 * col[None, :] + 0.45 * slow, 0, 1)
fasc = (fbm(1, Wm, 1, 22, 2, 51)[0] > 0.72).astype(float)  # a few pale fascicle boundaries
band = 0.5 + 0.5 * np.sin(np.arange(Hm)[:, None] / Hm * 2 * math.pi * 96)   # striation bands
lo = np.array([0.46, 0.05, 0.06]); hi = np.array([0.86, 0.20, 0.17])
mus = lo + (hi - lo) * fib[..., None]
mus = mus * (0.94 + 0.06 * band[..., None]) 
mus = mus * (1 - 0.35 * fasc[None, :, None]) + np.array([0.9, 0.55, 0.5]) * 0.35 * fasc[None, :, None]
mus_alb = save_image('muscle_albedo', mus, os.path.join(PUB, 'tex', 'muscle_albedo.png'), True)
mus_h = 0.8 * fib + 0.2 * band
mus_nor = save_image('muscle_normal', normal_from_height(mus_h, 5.0), os.path.join(PUB, 'tex', 'muscle_normal.png'), False)
# tendon: pale, silky, fine longitudinal streaks
ten = np.stack([0.95 + 0 * fib, 0.92 + 0 * fib, 0.84 + 0 * fib], -1) * (0.88 + 0.12 * fbm(Hm, Wm, 2, 180, 2, 61)[..., None])
ten_alb = save_image('tendon_albedo', ten, os.path.join(PUB, 'tex', 'tendon_albedo.png'), True)
ten_nor = save_image('tendon_normal', normal_from_height(fbm(Hm, Wm, 2, 180, 2, 61), 4.0), os.path.join(PUB, 'tex', 'tendon_normal.png'), False)
M_bone = textured_material('Bone', bone_alb, bone_nor, rough_val=0.55, normal_strength=0.8)
M_mus = textured_material('Muscle', mus_alb, mus_nor, rough_val=0.42, normal_strength=1.0)
M_ten = textured_material('Tendon', ten_alb, ten_nor, rough_val=0.3, normal_strength=0.7)

parts = []   # (object, bone)
def add(ob, bone_name): ob.name = f'{ob.name}__{bone_name}'; parts.append(ob)

# ---------------- humerus (rigid to upperarm_r) ----------------
n = 12
x0, x1 = S.x - 0.012, E.x + 0.004
pts = [V((x0 + (x1 - x0) * i / (n - 1), S.y + 0.0 + (E.y - S.y) * i / (n - 1) - 0.002, S.z + 0.002)) for i in range(n)]
rz = lerp_list([(0, .017), (.12, .0145), (.45, .0125), (.8, .0155), (.92, .021), (1, .017)], n)
ry = lerp_list([(0, .017), (.12, .0145), (.45, .0125), (.8, .0135), (.92, .016), (1, .013)], n)
add(loft('humerus', pts, rz, ry, 20, M_bone), 'upperarm_r')
add(sphere('humerus_head', (S.x - 0.006, S.y - 0.002, S.z + 0.010), 0.0235, mat=M_bone), 'upperarm_r')
for dz in (-1, 1): add(sphere(f'epicondyle{dz}', (E.x + 0.010, E.y + 0.002, E.z + dz * 0.019), 0.0155, (1, 1, 1), M_bone), 'upperarm_r')
add(sphere('trochlea', (E.x + 0.003, E.y, E.z), 0.0165, (1.0, 1.0, 1.6), M_bone), 'upperarm_r')
# ---------------- ulna & radius (rigid to lowerarm_r) ----------------
pu = [V((E.x + 0.026, E.y + 0.020, E.z)), V((E.x + 0.012, E.y + 0.020, E.z - 0.001)), V((E.x - 0.002, E.y + 0.009, E.z - 0.002))]
for i in range(1, 10): t = i / 9; pu.append(V((E.x - 0.012 + (W.x + 0.010 - E.x + 0.012) * t, E.y + 0.009 + (W.y + 0.004 - E.y - 0.009) * t, E.z - 0.002 + (W.z - 0.004 - E.z + 0.002) * t)))
nu = len(pu)
add(loft('ulna', pu, lerp_list([(0, .0125), (.12, .0165), (.28, .012), (.7, .0085), (.92, .0095), (1, .0075)], nu), lerp_list([(0, .0105), (.12, .014), (.28, .0115), (.7, .008), (.92, .0095), (1, .0075)], nu), 18, M_bone), 'lowerarm_r')
pr = [V((E.x - 0.008 + (W.x + 0.010 - E.x + 0.008) * t, E.y - 0.004 + (W.y - 0.006 - E.y + 0.004) * t + 0.003 * math.sin(math.pi * t), E.z + 0.014 - 0.004 * t)) for t in [i / 11 for i in range(12)]]
nr = len(pr)
add(loft('radius', pr, lerp_list([(0, .0125), (.09, .0105), (.3, .0085), (.8, .0095), (.95, .0135), (1, .012)], nr), lerp_list([(0, .0125), (.09, .0105), (.3, .0085), (.8, .0095), (.95, .0105), (1, .009)], nr), 18, M_bone), 'lowerarm_r')
# ---------------- shoulder girdle (rigid to clavicle_r) ----------------
c0, c1 = bone('clavicle_r')
pc = [c0 + (c1 - c0) * (i / 9) + V((0, 0.006 * math.sin(math.pi * i / 9), 0.004 * math.sin(math.pi * i / 9))) for i in range(10)]
add(loft('clavicle', pc, lerp_list([(0, .0105), (.5, .0072), (1, .0105)], 10), lerp_list([(0, .0105), (.5, .0072), (1, .0105)], 10), 16, M_bone), 'clavicle_r')
add(sphere('scapula_blade', (S.x + 0.07, S.y + 0.05, S.z - 0.01), 0.048, (1.0, 0.14, 1.2), M_bone, rot=(0, 0, math.radians(18))), 'clavicle_r')
add(loft('acromion', [V((S.x + 0.02, S.y + 0.012, S.z + 0.044)), V((S.x + 0.0, S.y - 0.004, S.z + 0.048)), V((S.x - 0.012, S.y - 0.010, S.z + 0.040))], [.008, .008, .006], [.006, .007, .005], 12, M_bone), 'clavicle_r')
add(loft('coracoid', [V((S.x + 0.026, S.y - 0.004, S.z + 0.020)), V((S.x + 0.016, S.y - 0.026, S.z + 0.020)), V((S.x + 0.010, S.y - 0.034, S.z + 0.016))], [.0075, .0065, .005], [.0065, .0058, .0045], 12, M_bone), 'clavicle_r')
# ---------------- hand skeleton ----------------
for i, (dx, dy, dz) in enumerate([(0.006, -0.004, 0.006), (0.012, 0.0, -0.004), (0.016, -0.007, 0.004), (0.020, 0.004, 0.0), (0.024, -0.004, -0.006), (0.027, 0.003, 0.007)]):
    add(sphere(f'carpal{i}', (W.x + dx, W.y + dy, W.z + dz), 0.0075, mat=M_bone, seg=12), 'hand_r')
side = 'r'
for fname in ['index', 'middle', 'ring', 'pinky', 'thumb']:
    chain = [bone(f'{fname}_0{k}_{side}') for k in (1, 2, 3)]
    first = chain[0][0]
    base = W + (first - W) * 0.0
    if fname != 'thumb':
        add(loft(f'meta_{fname}', [W + (first - W) * 0.15 + V((-0.004, 0, 0)), first], [.0058, .0066], [.0052, .006], 10, M_bone), 'hand_r')
    for k, (h, t) in enumerate(chain, start=1):
        r0 = 0.0052 - 0.0006 * k
        r0 = 0.0040 - 0.0004 * k
        add(loft(f'{fname}_phalanx{k}', [h + (t - h) * 0.10, h + (t - h) * 0.5, h + (t - h) * 0.9], [r0 * 1.15, r0 * 0.85, r0 * 1.15], [r0 * 1.1, r0 * 0.85, r0 * 1.1], 12, M_bone, caps=True), f'{fname}_0{k}_{side}')
        add(sphere(f'{fname}_joint{k}', h + (t - h) * 0.02, r0 * 1.25, mat=M_bone, seg=10), f'{fname}_0{k}_{side}')
# ---------------- forearm muscle masses (rigid to lowerarm_r) ----------------
def mass(name, y_off, z_off, r0, peak, length_frac, n=14):
    p0 = E + V((-0.014, y_off, z_off)); p1 = E + (W - E) * length_frac + V((0, y_off * 0.45, z_off * 0.5))
    pts = [p0 + (p1 - p0) * (i / (n - 1)) for i in range(n)]
    prof = lerp_list([(0, .45), (.2, 1.0), (.4, peak), (.75, .35), (1, .14)], n)
    return loft(name, pts, [r0 * v for v in prof], [r0 * 0.86 * v for v in prof], 18, M_mus, uv_len=2.0)
add(mass('flexor_mass', -0.022, -0.004, 0.0205, 1.05, 0.80), 'lowerarm_r')
add(mass('extensor_mass', 0.024, 0.002, 0.0175, 0.95, 0.78), 'lowerarm_r')
add(mass('brachioradialis', -0.030, 0.014, 0.0125, 1.0, 0.70), 'lowerarm_r')
for k, dz in enumerate((-0.008, -0.002, 0.004)):   # flexor tendons crossing the wrist into the palm
    add(loft(f'wrist_tendon{k}', [E + (W - E) * 0.78 + V((0, -0.010, dz)), W + V((-0.012, -0.006, dz)), W + V((-0.04, -0.004, dz * 1.2))], [.0028] * 3, [.0022] * 3, 8, M_ten, uv_len=2.0), 'lowerarm_r')

# deltoid cap over the shoulder joint (rigid to upperarm_r)
# (a spherical deltoid read as a ball in X-ray and is not in the approved content, so it is left out)

# ---------------- export ----------------
for o in bpy.data.objects: o.select_set(False)
bpy.ops.export_scene.gltf(filepath=os.path.join(PUB, 'anatomy', 'arm.glb'), export_format='GLB', export_animations=False, export_yup=True, export_apply=True)
# anchors for the procedural muscles / nerve (Blender rest-pose space converted to three space; 'bone' = rigid parent)
O_b = V((S.x + 0.022, S.y - 0.018, S.z + 0.020))
anchors = {
  'bicepsOrigin':    {'bone': 'clavicle_r', 'p': to_three(O_b)},
  'bicepsInsertion': {'bone': 'lowerarm_r', 'p': to_three(E + V((-0.014, -0.014, 0.008)))},
  'tricepsOrigin':   {'bone': 'clavicle_r', 'p': to_three(V((S.x + 0.018, S.y + 0.040, S.z - 0.006)))},
  'tricepsInsertion':{'bone': 'lowerarm_r', 'p': to_three(E + V((0.028, 0.022, 0.0)))},
  'humerusAxisMid':  {'bone': 'upperarm_r', 'p': to_three((S + E) * 0.5)},
  'nerveStart':      {'bone': 'clavicle_r', 'p': to_three(V((S.x + 0.09, S.y - 0.012, S.z + 0.038)))},
  'nerveMid':        {'bone': 'upperarm_r', 'p': to_three(S + (E - S) * 0.35 + V((0, -0.032, 0.0)))},
  'elbow':           {'bone': 'lowerarm_r', 'p': to_three(E)},
  'shoulder':        {'bone': 'upperarm_r', 'p': to_three(S)},
}
json.dump(anchors, open(os.path.join(PUB, 'anatomy', 'anchors.json'), 'w'), indent=1)
print('PARTS', len(parts), [o.name for o in parts][:8])
