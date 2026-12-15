# Cinematic 3D plates: fixed, reviewed playback script run by scripts/blender.mjs (never generated, never edited per chapter).
#   blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P blender_plate.py -- <job.json>
# job.json: {"version": 1, "jobs": [{"out": <folder>, "track": <data-only track from blender.mjs>}]}
# The track holds names from fixed lists and numbers only; this script checks both and computes NO motion: every position, scale and camera
# pose was solved by the same code Three.js uses. It draws environment + objects; the guide, labels and captions are added by Remotion.
# Prints "PLATE <job> <done>/<count>" per picture and "PLATE_ERROR <reason>" before failing.
import json
import math
import os
import re
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ENVS = {  # same values as src/cinematic3d/Stage.tsx ENV_DEF
    'daylight': dict(top='#4F9BE6', horizon='#CFE8F7', ground='#79C267', hills=True, key=2.3, rim=0.8, keyc='#FFF1D2', rimc='#FFE3A8'),
    'studio': dict(top='#EFE6D3', horizon='#F6F1E7', ground='#E8DCC3', key=1.8, rim=0.7, keyc='#FFFFFF', rimc='#BFD7FF'),
    'lab': dict(top='#1A2058', horizon='#2B3A8C', ground='#242E6B', grid='#5568D8', key=1.9, rim=1.0, keyc='#FFFFFF', rimc='#6FB7FF'),
    'blueprint': dict(top='#0A1442', horizon='#14256B', ground='#0F1F5C', grid='#3E5BC9', key=1.7, rim=0.9, keyc='#EAF0FF', rimc='#6FB7FF'),
    'night': dict(top='#03040F', horizon='#161C4E', ground='#0B0E2C', stars=True, key=1.8, rim=1.1, keyc='#CFD8FF', rimc='#F2A33A'),
}
C = dict(indigo='#3B4CCA', teal='#1F9D8F', amber='#F2A33A', red='#D6453D', green='#2E9E5B', white='#F6F1E7', ink='#2B2F55', sky='#6FB7FF',
         wood='#C9A66B', skin='#F2B98C', grey='#9AA0BF', purple='#8B6FE0', pink='#F28CB1', gold='#FFD166')
PROPS = {'cricket_ball', 'football', 'car', 'plane', 'tree', 'leaf', 'atom', 'planet', 'sun', 'cloud', 'flask', 'magnifier', 'compass', 'thermometer',
         'house', 'book', 'clock', 'sack', 'drop', 'phone', 'person', 'dam', 'microscope', 'magnet', 'bulb', 'balance', 'ruler', 'cell'}
SHAPES = {'sphere', 'cube', 'cylinder', 'cone', 'torus', 'disc', 'capsule', 'pyramid'}
HEX = re.compile(r'^#[0-9a-fA-F]{6}$')
INK = '#1B1F3B'


class Bad(Exception):
    pass


def num(v, lo=-1e4, hi=1e4):
    f = float(v)
    if not math.isfinite(f):
        raise Bad('non-finite number')
    return max(lo, min(hi, f))


def lin(h):
    if not isinstance(h, str) or not HEX.match(h):
        raise Bad('bad colour')
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mix(a, b, t):
    A, B = lin(a), lin(b)
    out = [A[i] + (B[i] - A[i]) * t for i in range(3)]
    return '#' + ''.join('%02x' % round(255 * (x * 12.92 if x <= 0.0031308 else 1.055 * x ** (1 / 2.4) - 0.055)) for x in out)


# ---- coordinates: three.js (y up, z toward viewer) -> Blender (z up) ----------------------------------------------------------------------
M3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
M4 = M3.to_4x4()


def b(v):
    return Vector((v[0], -v[2], v[1]))


def T(x=0, y=0, z=0):
    return Matrix.Translation((x, y, z))


def R(rx=0, ry=0, rz=0):  # three.js Euler 'XYZ' (= Rx @ Ry @ Rz)
    return Euler((rx, ry, rz), 'ZYX').to_matrix().to_4x4()


def S(sx, sy=None, sz=None):
    m = Matrix.Identity(4)
    m[0][0], m[1][1], m[2][2] = sx, sx if sy is None else sy, sx if sz is None else sz
    return m


def to_blender(m3):
    return M4 @ m3 @ M4.transposed()


# ---- geometry, generated in three.js space so every proportion matches src/cinematic3d/props3d.tsx -------------------------------------------
def g_sphere(r, w=32, h=16):
    v = [(0, r, 0)]
    for i in range(1, h):
        th = math.pi * i / h
        for j in range(w):
            ph = 2 * math.pi * j / w
            v.append((r * math.sin(th) * math.cos(ph), r * math.cos(th), -r * math.sin(th) * math.sin(ph)))
    v.append((0, -r, 0))
    f = [(0, 1 + (j + 1) % w, 1 + j) for j in range(w)]
    for i in range(h - 2):
        a = 1 + i * w
        f += [(a + j, a + (j + 1) % w, a + w + (j + 1) % w, a + w + j) for j in range(w)]
    last = len(v) - 1
    a = 1 + (h - 2) * w
    f += [(a + j, a + (j + 1) % w, last) for j in range(w)]
    return v, f


def g_frustum(rt, rb, h, seg=32, open_=False):
    v = [(rb * math.cos(2 * math.pi * j / seg), -h / 2, -rb * math.sin(2 * math.pi * j / seg)) for j in range(seg)]
    v += [(rt * math.cos(2 * math.pi * j / seg), h / 2, -rt * math.sin(2 * math.pi * j / seg)) for j in range(seg)]
    f = [(j, (j + 1) % seg, seg + (j + 1) % seg, seg + j) for j in range(seg)]
    if not open_:
        f.append(tuple(reversed(range(seg))))
        if rt > 1e-6:
            f.append(tuple(range(seg, 2 * seg)))
    if rt <= 1e-6:  # cone: merge the top ring into an apex
        v = v[:seg] + [(0, h / 2, 0)]
        f = [(j, (j + 1) % seg, seg) for j in range(seg)] + ([] if open_ else [tuple(reversed(range(seg)))])
    return v, f


def g_box(w, h, d):
    x, y, z = w / 2, h / 2, d / 2
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 4, 7, 3)]
    return v, f


def g_torus(R_, r, rs=12, ts=48, arc=2 * math.pi):
    closed = arc >= 2 * math.pi - 1e-6
    n = ts if closed else ts + 1
    v = []
    for i in range(n):
        u = arc * i / ts
        for j in range(rs):
            a = 2 * math.pi * j / rs
            v.append(((R_ + r * math.cos(a)) * math.cos(u), (R_ + r * math.cos(a)) * math.sin(u), r * math.sin(a)))
    f = []
    for i in range(ts):
        i2 = (i + 1) % n
        for j in range(rs):
            j2 = (j + 1) % rs
            f.append((i * rs + j, i2 * rs + j, i2 * rs + j2, i * rs + j2))
    return v, f


def g_capsule(r, length, w=24, h=12):
    v, f = g_sphere(r, w, h)
    return [(x, y + (length / 2 if y > 1e-9 else -length / 2 if y < -1e-9 else 0), z) for x, y, z in v], f


def g_disc(r, seg=32):
    return [(0, 0, 0)] + [(r * math.cos(2 * math.pi * j / seg), r * math.sin(2 * math.pi * j / seg), 0) for j in range(seg)], [(0, 1 + j, 1 + (j + 1) % seg) for j in range(seg)]


def g_plane(w, h):
    return [(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [(0, 1, 2, 3)]


def g_leaf(depth=0.05, n=20):
    def bez(p0, p1, p2, p3, t):
        return tuple((1 - t) ** 3 * p0[i] + 3 * (1 - t) ** 2 * t * p1[i] + 3 * (1 - t) * t * t * p2[i] + t ** 3 * p3[i] for i in range(2))
    pts = [bez((0, 0), (0.7, 0.3), (0.7, 1.1), (0, 1.6), i / n) for i in range(n)] + [bez((0, 1.6), (-0.7, 1.1), (-0.7, 0.3), (0, 0), i / n) for i in range(n)]
    k = len(pts)
    v = [(x, y, 0) for x, y in pts] + [(x, y, depth) for x, y in pts]
    f = [tuple(reversed(range(k))), tuple(range(k, 2 * k))] + [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)]
    return v, f


GEOM = {'sphere': g_sphere, 'cyl': g_frustum, 'box': g_box, 'torus': g_torus, 'capsule': g_capsule, 'disc': g_disc, 'plane': g_plane, 'leaf': g_leaf}
_meshes = {}


def mesh(kind, args):
    key = (kind, tuple(round(a, 5) if isinstance(a, float) else a for a in args))
    if key not in _meshes:
        v, f = GEOM[kind](*args)
        _meshes[key] = new_mesh(kind, v, f, kind not in ('box', 'plane', 'disc'), kind not in ('plane', 'disc', 'leaf'))
    return _meshes[key]


def new_mesh(name, v, f, smooth=False, fix_normals=True):
    """Mesh from three-space points. Two empty material slots: the material itself is set per object (slot 0 surface, slot 1 outline)."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(b(p)) for p in v], [], f)
    if fix_normals:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    me.materials.append(None)
    me.materials.append(None)
    return me


def assign(ob, *mats):
    for i, m in enumerate(mats):
        ob.material_slots[i].link = 'OBJECT'
        ob.material_slots[i].material = m
    return ob


# ---- materials: a handful of shaders shared by everything (each object's colour and alpha live on the object), compiled once per video --------
MAT = {}


def node_mat(name, build, method='DITHERED', cull=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.surface_render_method = method
    m.use_backface_culling = cull
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(build(nt), out.inputs[0])
    return m


def _obj_info(nt):
    return nt.nodes.new('ShaderNodeObjectInfo')


def _toon(nt, alpha=False, rim_light=True):
    """Cel look: lit diffuse -> 3 flat bands, tinted by the object colour, plus a thin rim light; emission keeps the bands flat.
    The world does not light objects (see build_env), so the diffuse value is the sun's alone: white facing the key light = 0.8."""
    info = _obj_info(nt)
    diff = nt.nodes.new('ShaderNodeBsdfDiffuse')
    s2r = nt.nodes.new('ShaderNodeShaderToRGB')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'CONSTANT'
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.64, 0.66, 0.74, 1)
    e[1].position, e[1].color = 0.1, (0.84, 0.85, 0.9, 1)
    e3 = e.new(0.38)
    e3.color = (1, 1, 1, 1)
    tint = nt.nodes.new('ShaderNodeMix')
    tint.data_type, tint.blend_type = 'RGBA', 'MULTIPLY'
    tint.inputs[0].default_value = 1.0
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs[0].default_value = 0.25
    rim = nt.nodes.new('ShaderNodeMath')
    rim.operation = 'GREATER_THAN'
    rim.inputs[1].default_value = 0.62
    rimk = nt.nodes.new('ShaderNodeMath')
    rimk.operation = 'MULTIPLY'
    rimk.inputs[1].default_value = 0.16
    add = nt.nodes.new('ShaderNodeMix')
    add.data_type, add.blend_type = 'RGBA', 'ADD'
    add.inputs[7].default_value = (1, 1, 1, 1)
    emit = nt.nodes.new('ShaderNodeEmission')
    L = nt.links.new
    L(diff.outputs[0], s2r.inputs[0])
    L(s2r.outputs[0], ramp.inputs[0])
    L(ramp.outputs[0], tint.inputs[6])
    L(info.outputs['Color'], tint.inputs[7])
    L(lw.outputs['Facing'], rim.inputs[0])
    L(rim.outputs[0], rimk.inputs[0])
    if rim_light:  # not on the ground: at grazing angles the whole far ground would light up
        L(rimk.outputs[0], add.inputs[0])
    else:
        add.inputs[0].default_value = 0.0
    L(tint.outputs[2], add.inputs[6])
    L(add.outputs[2], emit.inputs[0])
    if not alpha:
        return emit.outputs[0]
    return _with_alpha(nt, info, emit.outputs[0])


def _with_alpha(nt, info, shader):
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    mx = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(info.outputs['Alpha'], mx.inputs[0])
    nt.links.new(tr.outputs[0], mx.inputs[1])
    nt.links.new(shader, mx.inputs[2])
    return mx.outputs[0]


def _basic(nt, alpha=False):
    info = _obj_info(nt)
    emit = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(info.outputs['Color'], emit.inputs[0])
    return _with_alpha(nt, info, emit.outputs[0]) if alpha else emit.outputs[0]


def _outline(nt):
    emit = nt.nodes.new('ShaderNodeEmission')
    emit.inputs[0].default_value = tuple(lin(INK)) + (1,)
    return emit.outputs[0]


def _shadow(nt):
    """Soft contact shadow: a radial fade from the centre of a ground disc; strength in the object's alpha."""
    info = _obj_info(nt)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    ln = nt.nodes.new('ShaderNodeVectorMath')
    ln.operation = 'LENGTH'
    sm = nt.nodes.new('ShaderNodeMapRange')
    sm.inputs[1].default_value, sm.inputs[2].default_value = 0.15, 1.0
    sm.inputs[3].default_value, sm.inputs[4].default_value = 1.0, 0.0
    a = nt.nodes.new('ShaderNodeMath')
    a.operation = 'MULTIPLY'
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    blk = nt.nodes.new('ShaderNodeEmission')
    blk.inputs[0].default_value = (0, 0, 0.02, 1)
    mx = nt.nodes.new('ShaderNodeMixShader')
    L = nt.links.new
    L(tc.outputs['Object'], ln.inputs[0])
    L(ln.outputs['Value'], sm.inputs[0])
    L(sm.outputs[0], a.inputs[0])
    L(info.outputs['Alpha'], a.inputs[1])
    L(a.outputs[0], mx.inputs[0])
    L(tr.outputs[0], mx.inputs[1])
    L(blk.outputs[0], mx.inputs[2])
    return mx.outputs[0]


def _ground(nt):
    """Lit toon ground that fades into the horizon colour with distance (the haze Three.js gets from its fog), so there is no hard edge."""
    toon = _toon(nt, rim_light=False)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    ln = nt.nodes.new('ShaderNodeVectorMath')
    ln.operation = 'LENGTH'
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs[1].default_value, mr.inputs[2].default_value = 35.0, 120.0
    hz = nt.nodes.new('ShaderNodeEmission')
    hz.name = 'horizon'
    mx = nt.nodes.new('ShaderNodeMixShader')
    L = nt.links.new
    L(tc.outputs['Object'], ln.inputs[0])
    L(ln.outputs['Value'], mr.inputs[0])
    L(mr.outputs[0], mx.inputs[0])
    L(toon, mx.inputs[1])
    L(hz.outputs[0], mx.inputs[2])
    return mx.outputs[0]


def materials():
    MAT['toon'] = node_mat('toon', _toon)
    MAT['glass'] = node_mat('glass', lambda nt: _toon(nt, alpha=True), 'BLENDED')
    MAT['basic'] = node_mat('basic', _basic)
    MAT['basic_t'] = node_mat('basic_t', lambda nt: _basic(nt, alpha=True), 'BLENDED')
    MAT['outline'] = node_mat('outline', _outline, cull=True)
    MAT['shadow'] = node_mat('shadow', _shadow, 'BLENDED')
    MAT['ground'] = node_mat('ground', _ground)


# ---- props: same parts, sizes and origins as src/cinematic3d/props3d.tsx; each part = geometry, colour, local matrix (maybe animated) --------
class Part:
    def __init__(self, geo, color, m=None, outline=0.035, alpha=1.0, basic=False, anim=None, main=False):
        self.geo, self.color, self.m, self.outline, self.alpha, self.basic, self.anim, self.main = geo, color, m or Matrix.Identity(4), outline, alpha, basic, anim, main


def P(geo, color, pos=(0, 0, 0), rot=(0, 0, 0), scale=1, **kw):
    sc = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
    return Part(geo, color, T(*pos) @ R(*rot) @ S(*sc), **kw)


def G(parts, pos=(0, 0, 0), rot=(0, 0, 0), scale=1, anim=None):
    """Group transform (and optional time-dependent group motion) applied to child parts, like a three.js <group>."""
    sc = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
    g = T(*pos) @ R(*rot) @ S(*sc)
    for p in parts:
        inner_anim, inner = p.anim, p.m
        if anim or inner_anim:
            p.anim = (lambda t, ia=inner_anim, im=inner: g @ (anim(t) if anim else Matrix.Identity(4)) @ (ia(t) if ia else im))
        p.m = g @ inner
    return parts


def prop_parts(name, variant, color, t0=0.0):
    sph = lambda r: ('sphere', (r,))
    cyl = lambda rt, rb, h, seg=32, op=False: ('cyl', (rt, rb, h, seg, op))
    box = lambda w, h, d: ('box', (w, h, d))
    cone = lambda r, h, seg=32: ('cyl', (0.0, r, h, seg))
    tor = lambda R_, r, rs=12, ts=48, arc=2 * math.pi: ('torus', (R_, r, rs, ts, arc))
    cap = lambda r, l: ('capsule', (r, l))
    if name in ('cricket_ball', 'football'):
        real = variant != 'plain'
        base = C['amber'] if variant == 'plain' else ('#F6F1E7' if name == 'football' else (color or C['red']))
        parts = [P(sph(0.3), color or base if variant == 'plain' else base, outline=0.05, main=True)]
        if real and name == 'cricket_ball':
            parts.append(P(tor(0.3, 0.012, 6, 28), C['white'], outline=0))
        if real and name == 'football':
            parts += [P(sph(0.085), C['ink'], (d[0] * 0.285, d[1] * 0.285, d[2] * 0.285), outline=0) for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
        return G(parts, (0, 0.3, 0), anim=lambda t: R(t * 1.4, t * 0.6, 0))
    if name == 'car':
        if variant == 'point':
            return [P(sph(0.32), C['gold'], (0, 0.4, 0), outline=0.06)]
        body = color or C['red']
        parts = [P(box(1.9, 0.5, 0.95), body, (0, 0.5, 0), main=True), P(box(1.0, 0.42, 0.85), mix(body, '#FFFFFF', 0.35), (-0.1, 0.95, 0))]
        for x, z in ((-0.6, 0.48), (0.6, 0.48), (-0.6, -0.48), (0.6, -0.48)):
            parts.append(Part(cyl(0.24, 0.24, 0.16, 18), C['ink'], anim=lambda t, x=x, z=z: T(x, 0.24, z) @ R(math.pi / 2, t * 4, 0)))
        return parts
    if name == 'plane':
        return [P(cap(0.28, 2.2), color or C['white'], (0, 0.5, 0), (0, 0, math.pi / 2), main=True), P(box(0.7, 0.06, 3.0), C['sky'], (0.1, 0.5, 0)),
                P(box(0.35, 0.5, 0.06), C['sky'], (-1.15, 0.85, 0)), P(box(0.3, 0.05, 1.0), C['sky'], (-1.1, 0.55, 0))]
    if name == 'tree':
        g = color or C['green']
        return [P(cyl(0.12, 0.18, 1.0), C['wood'], (0, 0.5, 0)), P(sph(0.75), g, (0, 1.55, 0), scale=(1, 0.9, 1), main=True), P(sph(0.5), mix(g, '#FFFFFF', 0.15), (0.45, 1.95, 0.1))]
    if name == 'leaf':
        veins = [P(box(0.02, 0.5, 0.01), C['white'], ((i - 1) * 0.16, 0.8 + (0.15 if i == 1 else 0), 0.06), (0, 0, (i - 1) * 0.5), outline=0) for i in range(3)]
        return G([P(('leaf', ()), color or C['green'], outline=0.03, main=True)] + veins + [P(box(0.03, 1.5, 0.012), C['white'], (0, 0.8, 0.06), outline=0)], (0, 0.1, 0), (-0.3, 0, 0))
    if name == 'atom':
        v = variant or 'shells'
        if v == 'solid':
            return [P(sph(0.9), C['sky'], (0, 0.9, 0), main=True)]
        if v == 'plum':
            dots = [P(sph(0.11), C['ink'], p, outline=0) for p in ((0.3, 0.2, 0.2), (-0.4, -0.1, 0.3), (0.1, -0.4, -0.3), (-0.2, 0.4, -0.2), (0.45, -0.2, -0.1))]
            return G([P(sph(0.95), C['pink'], alpha=0.55, outline=0, main=True)] + dots, (0, 0.9, 0))
        far = 1.5 if v == 'nuclear' else 1.1
        rings = [far] if v == 'nuclear' else [0.55, 0.85, 1.15]
        parts = [P(sph(0.09 if v == 'nuclear' else 0.2), C['red'], outline=0.06, main=True)]
        for i, r in enumerate(rings):
            ring = [P(tor(r, 0.008, 6, 64), C['grey'], outline=0, basic=True),
                    Part(sph(0.08), C['sky'], outline=0.05, anim=lambda t, i=i, r=r: T(math.cos(t * (1.6 - i * 0.35) + i * 2) * r, math.sin(t * (1.6 - i * 0.35) + i * 2) * r, 0))]
            parts += G(ring, rot=(math.pi / 2 + i * 0.5, i * 0.4, 0))
        return G(parts, (0, 1.1, 0))
    if name == 'planet':
        base = C['sky'] if (variant or 'earth') == 'earth' else (color or C['amber'])
        parts = [P(sph(1.0), base, main=True)]
        if (variant or 'earth') == 'earth':
            parts += [P(sph(p[3]), C['green'], (p[0], p[1], p[2] * 0.85), scale=(1, 1, 0.35), outline=0) for p in ((0.35, 0.5, 0.75, 0.38), (-0.5, -0.2, 0.8, 0.3), (0.1, -0.65, 0.7, 0.22))]
        if variant == 'ringed':
            parts.append(P(tor(1.6, 0.09), C['gold'], rot=(math.pi / 2.4, 0, 0), outline=0))
        return G(parts, (0, 1, 0), (0.2, 0, 0), anim=lambda t: R(0, t * 0.25, 0))
    if name == 'sun':
        return G([P(sph(1.0), C['gold'], basic=True, outline=0, main=True),
                  Part(sph(1.0), C['amber'], alpha=0.25, basic=True, outline=0, anim=lambda t: S(1.25 + math.sin(t * 2) * 0.03))], (0, 1, 0))
    if name == 'cloud':
        col = C['white'] if (variant or 'white') == 'white' else '#6B7090'
        parts = [P(sph(p[3]), col, (p[0], p[1], p[2]), outline=0.03, main=i == 0) for i, p in enumerate(((0, 0, 0, 0.6), (0.55, -0.05, 0.1, 0.45), (-0.55, -0.1, 0, 0.45), (0.2, 0.3, 0, 0.45)))]
        if variant == 'rain':
            parts += [Part(sph(0.04), C['sky'], basic=True, outline=0, anim=lambda t, i=i: T((i - 2.5) * 0.22, -0.4 - ((t * 1.2 + i * 0.37) % 1) * 1.1, 0.05)) for i in range(6)]
        return G(parts, (0, 1.2, 0))
    if name == 'flask':
        parts = [P(cyl(0.18, 0.62, 0.9, 32, True), '#CFEFF7', (0, 0.5, 0), alpha=0.5, outline=0), P(cyl(0.19, 0.19, 0.5), '#CFEFF7', (0, 1.15, 0), alpha=0.5, outline=0)]
        if variant == 'liquid':
            parts.append(P(cyl(0.34, 0.57, 0.42), C['teal'], (0, 0.27, 0), outline=0, main=True))
            parts += [Part(sph(0.04), C['white'], basic=True, outline=0, anim=lambda t, i=i: T(math.sin(i * 2) * 0.18, 0.2 + ((t * 0.5 + i * 0.33) % 1) * 0.45, 0.1)) for i in range(3)]
        return parts
    if name == 'magnifier':
        return G([P(tor(0.45, 0.06, 10, 28), C['gold'], main=True), P(('disc', (0.43,)), '#BFE8F2', alpha=0.4, basic=True, outline=0),
                  P(cyl(0.05, 0.06, 0.6), C['wood'], (0, -0.78, 0))], (0, 0.9, 0), (0, 0, -0.5))
    if name == 'compass':
        needle = G([P(cone(0.08, 0.5, 4), C['red'], (0, 0, -0.25), (-math.pi / 2, 0, 0), outline=0.04), P(cone(0.08, 0.5, 4), C['sky'], (0, 0, 0.25), (math.pi / 2, 0, 0), outline=0.04)],
                   (0, 0.14, 0), anim=lambda t: R(0, math.sin(t * 1.7) * 0.25 * math.exp(-t * 0.1), 0))
        return G([P(cyl(0.7, 0.7, 0.16), C['grey'], main=True), P(cyl(0.6, 0.6, 0.02), C['white'], (0, 0.1, 0), outline=0)] + needle, (0, 0.1, 0))
    if name == 'thermometer':
        lvl = lambda t: 0.35 + 0.25 * (0.5 + 0.5 * math.sin(t * 0.6))
        return [P(cap(0.1, 1.4), '#E6F3F8', (0, 0.95, 0), outline=0.04, main=True), P(sph(0.2), '#E6F3F8', (0, 0.2, 0), outline=0.04),
                P(sph(0.14), C['red'], (0, 0.2, 0.01), outline=0), Part(box(0.06, 1.0, 0.06), C['red'], outline=0, anim=lambda t: T(0, 0.2 + lvl(t), 0.03) @ S(1, lvl(t) * 2, 1))]
    if name == 'house':
        return [P(box(1.8, 1.2, 1.5), color or C['wood'], (0, 0.6, 0), main=True), P(cone(1.5, 0.8, 4), C['red'], (0, 1.6, 0), (0, math.pi / 4, 0)),
                P(box(0.35, 0.65, 0.05), C['indigo'], (0, 0.33, 0.76), outline=0.02), P(box(0.35, 0.35, 0.05), C['sky'], (0.55, 0.7, 0.76), outline=0.02)]
    if name == 'book':
        cov = color or C['indigo']
        return [P(box(0.9, 0.18, 1.2), C['white'], (0, 0.09, 0)), P(box(0.94, 0.06, 1.24), cov, (0, 0.03, 0), outline=0.02, main=True), P(box(0.94, 0.06, 1.24), cov, (0, 0.18, 0), outline=0.02)]
    if name == 'clock':
        return G([P(cyl(0.7, 0.7, 0.14, 48), C['white'], rot=(math.pi / 2, 0, 0), main=True),
                  Part(box(0.04, 0.5, 0.02), C['ink'], basic=True, outline=0, anim=lambda t: T(0, 0, 0.09) @ R(0, 0, -t * 0.9)),
                  Part(box(0.06, 0.32, 0.02), C['red'], basic=True, outline=0, anim=lambda t: T(0, 0, 0.1) @ R(0, 0, -t * 0.075))], (0, 1.0, 0))
    if name == 'sack':
        w = color or C['wood']
        return [P(sph(0.55), w, (0, 0.5, 0), scale=(1, 1.1, 0.9), main=True), P(cyl(0.2, 0.28, 0.25), mix(w, '#000000', 0.15), (0, 1.15, 0))]
    if name == 'drop':
        d = color or C['sky']
        return G([P(sph(0.32), d, main=True), P(cone(0.3, 0.5), d, (0, 0.4, 0))], (0, 0.4, 0))
    if name == 'phone':
        return G([P(box(0.45, 0.9, 0.06), color or C['ink'], main=True), P(('plane', (0.38, 0.8)), C['sky'], (0, 0, 0.035), basic=True, outline=0)], (0, 0.7, 0))
    if name == 'person':
        k = 0.75 if (variant or 'kid') == 'kid' else 1.0
        return G([P(cap(0.2, 0.55), color or C['teal'], (0, 0.8, 0), main=True), Part(sph(0.24), C['skin'], anim=lambda t: T(0, 1.5 + math.sin(t * 2.2) * 0.01, 0)),
                  P(sph(0.255), '#2A1B14', (0, 1.56, -0.03), scale=(1, 0.85, 1), outline=0.03),
                  P(cyl(0.07, 0.07, 0.5), C['ink'], (-0.09, 0.25, 0), outline=0.04), P(cyl(0.07, 0.07, 0.5), C['ink'], (0.09, 0.25, 0), outline=0.04)], scale=k)
    if name == 'dam':
        return [P(box(4.2, 2.0, 0.7), '#B9B2A4', (0, 1.0, 0), main=True), P(box(4.0, 1.5, 3), C['sky'], (0, 0.75, -1.9), alpha=0.75, outline=0),
                Part(('plane', (4.0, 3.0)), C['white'], alpha=0.25, basic=True, outline=0, anim=lambda t: T(0, 1.55 + math.sin(t * 1.5) * 0.02, -1.9) @ R(-math.pi / 2, 0, 0))]
    if name == 'microscope':
        return [P(box(0.9, 0.12, 0.7), C['ink'], (0, 0.06, 0)), P(box(0.16, 1.1, 0.2), C['grey'], (-0.3, 0.65, 0), main=True), P(box(0.55, 0.06, 0.45), C['grey'], (0.05, 0.55, 0)),
                P(cyl(0.1, 0.1, 0.75), C['white'], (0.05, 1.05, 0), (0, 0, -0.35)), P(cyl(0.07, 0.05, 0.18), C['ink'], (0.14, 0.7, 0), (0, 0, -0.35), outline=0.03),
                P(cyl(0.08, 0.08, 0.16), C['ink'], (-0.08, 1.45, 0), (0, 0, -0.35), outline=0.03), P(box(0.3, 0.015, 0.12), '#CFEFF7', (0.05, 0.59, 0), outline=0)]
    if name == 'magnet':
        return G([P(tor(0.38, 0.14, 10, 24, math.pi), C['red'], main=True), P(cyl(0.14, 0.14, 0.45), C['red'], (0.38, -0.22, 0)), P(cyl(0.14, 0.14, 0.45), C['red'], (-0.38, -0.22, 0)),
                  P(cyl(0.145, 0.145, 0.2), C['white'], (0.38, -0.55, 0)), P(cyl(0.145, 0.145, 0.2), C['white'], (-0.38, -0.55, 0))], (0, 0.75, 0))
    if name == 'bulb':
        return [P(cyl(0.2, 0.2, 0.32), C['grey'], (0, 0.16, 0)), P(sph(0.42), '#FFF4C2', (0, 0.72, 0), alpha=0.75, outline=0.03, main=True),
                P(tor(0.1, 0.018, 6, 20), C['amber'], (0, 0.66, 0), basic=True, outline=0),
                Part(sph(0.62), C['gold'], alpha=0.18, basic=True, outline=0, anim=lambda t: T(0, 0.72, 0) @ S(0.75 + 0.1 * math.sin(t * 3)))]
    if name == 'balance':
        tilt = lambda t: math.sin(t * 0.9) * 0.08 * math.exp(-t * 0.08)
        def pan(x):
            return G([P(cyl(0.012, 0.012, 0.42, 8), C['ink'], (0, -0.21, 0), outline=0), P(cyl(0.34, 0.26, 0.06), C['gold'], (0, -0.44, 0))],
                     anim=lambda t, x=x: T(x, -math.sin(tilt(t)) * x, 0))
        beam = [Part(box(1.6, 0.07, 0.07), C['grey'], anim=lambda t: R(0, 0, -tilt(t)))] + pan(0.78) + pan(-0.78)
        return [P(cyl(0.4, 0.5, 0.12), C['wood'], (0, 0.06, 0), main=True), P(cyl(0.06, 0.06, 1.25), C['grey'], (0, 0.72, 0))] + G(beam, (0, 1.32, 0))
    if name == 'ruler':
        ticks = [P(box(0.015, 0.01, 0.16 if i % 5 == 0 else 0.08), C['ink'], (-0.95 + i * 0.19, 0.03, 0.12 - (0.04 if i % 5 == 0 else 0)), basic=True, outline=0) for i in range(11)]
        return G([P(box(2.0, 0.05, 0.36), C['gold'], outline=0.02, main=True)] + ticks, (0, 0.03, 0), (0, -0.3, 0))
    if name == 'cell':
        plant = variant == 'plant'
        bits = ((0.4, 0.15, 0.25), (-0.45, 0.2, -0.2), (0.2, -0.25, -0.35), (-0.3, -0.2, 0.3))
        parts = [P(box(1.5, 1.2, 1.2), C['green'], alpha=0.35, outline=0.02)] if plant else []
        parts += [P(sph(0.62 if plant else 0.72), '#BFE8B0' if plant else C['pink'], scale=(1.15, 0.92, 0.92) if plant else (1.1, 0.85, 1), alpha=0.55, outline=0, main=True),
                  P(sph(0.24), C['purple'], (-0.08, 0.05, 0), outline=0.03)]
        parts += [P(sph(0.12), C['green'], p, scale=(1.5, 0.8, 0.8), outline=0) if plant else P(cap(0.06, 0.16), C['amber'], p, (0, 0, 1.2 + i), outline=0) for i, p in enumerate(bits)]
        return G(parts, (0, 0.75, 0), anim=lambda t: R(0, t * 0.15, 0))
    raise Bad('unknown prop')


def shape_parts(shape):
    geo = {'sphere': ('sphere', (0.5,)), 'cube': ('box', (0.9, 0.9, 0.9)), 'cylinder': ('cyl', (0.4, 0.4, 0.9, 32, False)), 'cone': ('cyl', (0.0, 0.5, 1.0, 32, False)),
           'torus': ('torus', (0.4, 0.14, 12, 32, 2 * math.pi)), 'disc': ('cyl', (0.6, 0.6, 0.12, 32, False)), 'capsule': ('capsule', (0.28, 0.5)), 'pyramid': ('cyl', (0.0, 0.65, 1.0, 4, False))}[shape]
    return [P(geo, C['grey'], (0, 0.5, 0), outline=0.04, main=True)]


# ---- scene building ---------------------------------------------------------------------------------------------------------------------
def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def make_part(p, parent, col_hex):
    kind, args = p.geo
    ob = link(bpy.data.objects.new('part', mesh(kind, args)))
    ob.parent = parent
    if kind == 'box':
        bev = ob.modifiers.new('bevel', 'BEVEL')
        bev.width, bev.segments, bev.limit_method = min(args) * 0.12, 2, 'ANGLE'
    translucent = p.alpha < 0.999
    ob.color = lin(col_hex) + (p.alpha,)
    assign(ob, MAT['basic_t' if p.basic and translucent else 'basic' if p.basic else 'glass' if translucent else 'toon'], MAT['outline'])
    if p.outline > 0 and not translucent:
        # inverted hull: a slightly larger, back-face-only copy in ink gives the cartoon outline
        sol = ob.modifiers.new('outline', 'SOLIDIFY')
        sol.thickness, sol.use_flip_normals, sol.material_offset, sol.use_rim = -p.outline * 0.9, True, 1, False
    m = p.anim(0.0) if p.anim else p.m
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_basis = to_blender(m)
    return ob


def build_env(env):
    e = ENVS[env]
    world = bpy.data.worlds.new('w')
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs[1].default_value, mr.inputs[2].default_value = -1.0, 1.0
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    el[0].position, el[0].color = 0.42, lin(e['ground']) + (1,)
    el[1].position, el[1].color = 1.0, lin(e['top']) + (1,)
    h = el.new(0.5)
    h.color = lin(e['horizon']) + (1,)
    m = el.new(0.6)
    m.color = lin(mix(e['horizon'], e['top'], 0.51)) + (1,)
    bg = nt.nodes.new('ShaderNodeBackground')
    # The sky is seen by the camera only; it does not light the objects, so the toon bands are the same in every setting.
    lp = nt.nodes.new('ShaderNodeLightPath')
    dark = nt.nodes.new('ShaderNodeBackground')
    dark.inputs[0].default_value = (0, 0, 0, 1)
    mx = nt.nodes.new('ShaderNodeMixShader')
    out = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], mr.inputs[0])
    nt.links.new(mr.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs[0])
    nt.links.new(dark.outputs[0], mx.inputs[1])
    nt.links.new(bg.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs[0])
    # ground (fades into the horizon colour with distance)
    g = link(bpy.data.objects.new('ground', mesh('disc', (130.0, 64))))
    g.matrix_basis = to_blender(R(-math.pi / 2, 0, 0))
    g.color = lin(e['ground']) + (1,)
    assign(g, MAT['ground'])
    MAT['ground'].node_tree.nodes['horizon'].inputs[0].default_value = lin(e['horizon']) + (1,)
    if e.get('grid'):
        v, f = [], []
        for i in range(-40, 41, 2):
            for a, b_, c, d in ((i - 0.03, -40, i + 0.03, 40), (-40, i - 0.03, 40, i + 0.03)):
                k = len(v)
                v += [(a, 0.01, b_), (c, 0.01, b_), (c, 0.01, d), (a, 0.01, d)]
                f.append((k, k + 3, k + 2, k + 1))
        gr = link(bpy.data.objects.new('grid', new_mesh('grid', v, f, fix_normals=False)))
        gr.color = lin(e['grid']) + (0.45,)
        assign(gr, MAT['basic_t'])
    if e.get('hills'):
        for i, (x, z, sx, sy) in enumerate(((-60, -90, 30, 14), (10, -110, 40, 18), (70, -95, 28, 12))):
            hl = link(bpy.data.objects.new('hill', mesh('sphere', (1.0, 24, 12))))
            hl.matrix_basis = to_blender(T(x, 0, z) @ S(sx, sy, 14))
            hl.color = lin(mix(e['ground'], '#2E6A7A', 0.35 + i * 0.1)) + (1,)
            assign(hl, MAT['toon'])
    if e.get('stars'):
        import random
        rnd = random.Random(7)
        v, f = [], []
        for _ in range(420):
            th, ph = rnd.random() * 2 * math.pi, math.acos(rnd.random() * 0.95 + 0.04)
            c = (math.sin(ph) * math.cos(th) * 600, math.cos(ph) * 600, math.sin(ph) * math.sin(th) * 600)
            k = len(v)
            s = 0.9
            v += [(c[0] - s, c[1] - s, c[2]), (c[0] + s, c[1] - s, c[2]), (c[0] + s, c[1] + s, c[2]), (c[0] - s, c[1] + s, c[2])]
            f.append((k, k + 1, k + 2, k + 3))
        st = link(bpy.data.objects.new('stars', new_mesh('stars', v, f, fix_normals=False)))
        st.color = (1, 1, 1, 1)
        assign(st, MAT['basic'])
    for name, dirv, energy, colhex in (('key', (-9, -16, -10), e['key'], e['keyc']), ('rim', (10, -8, 12), e['rim'], e['rimc'])):
        ld = bpy.data.lights.new(name, 'SUN')
        # key: pi gives white facing it a diffuse value of 0.8 (the toon thresholds assume this); rim: a little, lifting back faces one band
        ld.energy = math.pi if name == 'key' else 0.8 * energy
        ld.color = lin(colhex)
        ld.angle = 0.35
        lo = link(bpy.data.objects.new(name, ld))
        lo.rotation_mode = 'QUATERNION'
        lo.rotation_quaternion = b(dirv).normalized().to_track_quat('-Z', 'Y')


def build_objects(track):
    built = []
    for o in track['objects']:
        typ = o['type']
        root = link(bpy.data.objects.new(o['id'], None))
        parts = []
        if typ == 'arrow':
            a, c = [num(x) for x in o['from']], [num(x) for x in o['to']]
            d = Vector(c) - Vector(a)
            ln = max(d.length, 0.01)
            head = min(ln * 0.4, 0.07 * 5)
            rot = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_matrix().to_4x4()
            g = T(*a) @ rot
            for p in (P(('cyl', (0.07, 0.07, ln - head, 16, False)), C['grey'], (0, (ln - head) / 2, 0), basic=True, outline=0),
                      P(('cyl', (0.0, 0.07 * 2.4, head, 16, False)), C['grey'], (0, ln - head / 2, 0), basic=True, outline=0)):
                p.m = g @ p.m
                p.main = True
                parts.append(p)
        elif typ == 'prop':
            if o['prop'] not in PROPS:
                raise Bad('unknown prop')
            parts = prop_parts(o['prop'], o.get('variant'), None)
        elif typ == 'shape':
            if o['shape'] not in SHAPES:
                raise Bad('unknown shape')
            parts = shape_parts(o['shape'])
        else:
            raise Bad('object type not drawn by Blender')
        obs = [(p, make_part(p, root, p.color)) for p in parts]
        halo = link(bpy.data.objects.new('halo', mesh('sphere', (1.0, 24, 12))))
        halo.parent = root
        assign(halo, MAT['basic_t'])
        halo.color = lin(C['gold']) + (0.0,)
        shadow = None
        if o.get('shadow'):
            shadow = assign(link(bpy.data.objects.new('shadow', mesh('disc', (1.0, 32)))), MAT['shadow'])
        built.append(dict(o=o, root=root, parts=obs, halo=halo, shadow=shadow))
    return built


def ease(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def key_frame(built, fr, fi, cam):
    for k, B in enumerate(built):
        o = B['o']
        op, x, y, z, sc, spin, glow, hop, shake, col = fr['o'][k]
        op, sc, spin, glow, hop, shake = num(op, 0, 1), num(sc, 0, 10), num(spin), num(glow, 0, 2), num(hop, -5, 5), num(shake, -2, 2)
        root = B['root']
        # Objects pop in and out by scale instead of turning see-through: no dithering grain at 4 samples, a cartoon "pop" instead.
        # (the solved opacity includes the spec's own base opacity, which is a look, not a fade)
        op = min(1.0, op / num(o.get('alpha', 1), 0.05, 1))
        s = 1e-4 if op < 0.02 else ease(op)
        size = num(o.get('size', 1), 0.05, 10)
        if o['type'] == 'arrow':
            m = T(shake, 0, 0) @ S(max(1e-4, s))
            pivot = Vector([num(v) for v in o['from']])
            m = T(*pivot) @ m @ T(*(-pivot))
        else:
            m = T(num(x) + shake, num(y) + hop, num(z)) @ R(0, spin, 0) @ S(size * sc * s)
        root.matrix_basis = to_blender(m)
        for path in ('location', 'rotation_euler', 'scale'):
            root.keyframe_insert(path, frame=fi)
        for p, ob in B['parts']:
            if p.anim:
                ob.matrix_basis = to_blender(p.anim(fr['t']))
                for path in ('location', 'rotation_euler', 'scale'):
                    ob.keyframe_insert(path, frame=fi)
            if (p.main and (o['type'] == 'shape' or o.get('hasColor') or o['type'] == 'arrow')) and col:
                ob.color = lin(col) + (p.alpha,)
                ob.keyframe_insert('color', frame=fi)
        r = num(o.get('r', 0.75), 0.05, 20)
        B['halo'].matrix_basis = to_blender(T(0, 0.6, 0) @ S(r / size * 1.15 * (1 + glow * 0.2)))
        B['halo'].color = lin(C['gold']) + (0.28 * glow * (1 if op > 0.02 else 0),)
        B['halo'].keyframe_insert('color', frame=fi)
        for path in ('location', 'scale'):
            B['halo'].keyframe_insert(path, frame=fi)
        if B['shadow']:
            kk = 1 / (1 + max(0.0, hop) * 0.12)
            rad = (0.55 if o['type'] == 'prop' else 0.5) * size * sc * (0.7 + kk * 0.6) * 1.15
            B['shadow'].matrix_basis = to_blender(T(num(x), 0.02, num(z)) @ R(-math.pi / 2, 0, 0) @ S(max(1e-4, rad)))
            B['shadow'].color = (0, 0, 0, 0.42 * kk * ease(op) if num(y) < 0.4 else 0.0)
            for path in ('location', 'scale', 'color'):
                B['shadow'].keyframe_insert(path, frame=fi)
    c = [num(v) for v in fr['c']]
    cam.location = b(c[0:3])
    cam.rotation_quaternion = (b(c[3:6]) - cam.location).to_track_quat('-Z', 'Y')
    cam.data.angle_y = math.radians(num(c[6], 5, 120))
    cam.keyframe_insert('location', frame=fi)
    cam.keyframe_insert('rotation_quaternion', frame=fi)
    cam.data.keyframe_insert('lens', frame=fi)


def reset():
    for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.lights, bpy.data.cameras, bpy.data.worlds, bpy.data.actions):
        for x in list(coll):
            coll.remove(x)
    _meshes.clear()


def render_job(index, job):
    tr = job['track']
    if tr.get('version') != 1 or tr.get('env') not in ENVS or tr.get('quality') not in ('lean', 'mid'):
        raise Bad('bad track header')
    frames = tr['frames']
    if not (1 <= len(frames) <= 6000) or not (1 <= len(tr['objects']) <= 26):
        raise Bad('track too large')
    out = os.path.abspath(job['out'])
    os.makedirs(out, exist_ok=True)
    reset()
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
    sc.render.resolution_x, sc.render.resolution_y = int(num(tr['width'], 320, 1920)), int(num(tr['height'], 180, 1080))
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 92
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'
    sc.eevee.taa_render_samples = 8 if tr['quality'] == 'mid' else 4
    sc.eevee.use_shadows = tr['quality'] == 'mid'
    sc.eevee.use_raytracing = False
    build_env(tr['env'])
    built = build_objects(tr)
    cd = bpy.data.cameras.new('cam')
    cd.sensor_fit = 'VERTICAL'
    cd.clip_start, cd.clip_end = 0.1, 1500
    cam = link(bpy.data.objects.new('cam', cd))
    cam.rotation_mode = 'QUATERNION'
    sc.camera = cam
    for fi, fr in enumerate(frames):
        key_frame(built, fr, fi, cam)
    # Every picture sits exactly on a key, so Blender shows the solved state itself (no interpolation in between matters).
    sc.frame_start, sc.frame_end = 0, len(frames) - 1
    sc.render.filepath = os.path.join(out, 'p-####')
    done = [0]

    def on_write(_scene, _depsgraph=None):
        done[0] += 1
        print('PLATE %d %d/%d' % (index, done[0], len(frames)), flush=True)
    bpy.app.handlers.render_write.clear()
    bpy.app.handlers.render_write.append(on_write)
    bpy.ops.render.render(animation=True)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:]
    with open(argv[0], encoding='utf-8') as fh:
        job = json.load(fh)
    if job.get('version') != 1 or not isinstance(job.get('jobs'), list):
        raise Bad('bad job file')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials()
    for i, j in enumerate(job['jobs']):
        render_job(i, j)


try:
    main()
except Exception as e:  # noqa: BLE001 - the reason goes to the adapter, which falls back to Three.js
    print('PLATE_ERROR ' + (type(e).__name__ + ': ' + str(e))[:300], flush=True)
    sys.exit(1)
