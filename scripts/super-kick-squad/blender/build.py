"""Builds the Super Kick Squad characters in Blender and exports them.

    python build.py OUT.glb [--blend OUT.blend]

Needs Blender's Python module (bpy 5.x) plus numpy, scipy and scikit-image.
See README.md next to this file.

Each part is sculpted by shapes.py, then finished here: smoothed, reduced to a
triangle budget, weighted to the skeleton, given baked ambient occlusion, and
exported. The game (characters.mjs) chooses parts and colours for each player.

Vertex colour channels: R = ambient occlusion, G and B = masks (blush and lash
line on the face, root-to-tip on hair, and so on).
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

import numpy as np
from scipy.spatial import cKDTree

import props
import shapes as S
from shapes import grid_faces, join, rope

OUT = next((a for a in sys.argv[1:] if a.endswith('.glb')), 'squad.glb')
BLEND = next((a for a in sys.argv[1:] if a.endswith('.blend')), None)

JOINTS = {  # name: (parent, position)
    'hips': (None, [0, 0.5, 0]), 'torso': ('hips', [0, 0.5, 0]), 'head': ('torso', S.HEAD), 'tail': ('head', S.TAIL),
}
for s, n in ((-1, 'R'), (1, 'L')):
    JOINTS.update({
        'arm' + n: ('torso', S.SHOULDER(s)), 'elbow' + n: ('arm' + n, S.arm_pt(s, 0.17)),
        'leg' + n: ('hips', S.HIP(s)), 'knee' + n: ('leg' + n, S.leg_pt(s, 0.215)),
        'eye' + n: ('head', S.EYE(s)), 'lid' + n: ('head', S.EYE(s)), 'brow' + n: ('head', S.HEAD + [s * 0.082, 0.12, 0.17]),
    })

to_blender = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], -1)
to_game = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], -1)



def points(ob):
    co = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get('co', co)
    return to_game(co.reshape(-1, 3))


# ------------------------------------------------------------- weights

def weights(name, v):
    """{joint: weight per vertex}"""
    one = np.ones(len(v))
    R = v[:, 0] < 0
    sided = lambda j, w=one: {j + 'R': w * R, j + 'L': w * ~R}
    arm_t = np.where(R, (v - S.SHOULDER(-1)) @ S.ARM_DIR(-1), (v - S.SHOULDER(1)) @ S.ARM_DIR(1))
    leg_t = np.where(R, (v - S.HIP(-1)) @ S.LEG_DIR(-1), (v - S.HIP(1)) @ S.LEG_DIR(1))
    if name in ('arms', 'arms_long', 'wristbands'):
        e = S.step(0.130, 0.210, arm_t)
        return {**sided('arm', 1 - e), **sided('elbow', e)}
    if name in ('gloves', 'glove_cuffs'):
        return sided('elbow')
    if name in ('legs', 'socks', 'sock_trim'):
        k = S.step(0.170, 0.260, leg_t)
        return {**sided('leg', 1 - k), **sided('knee', k)}
    if name in ('boots', 'boot_marks', 'soles'):
        return sided('knee')
    if name == 'shirt':
        a = S.step(-0.035, 0.055, arm_t) * S.step(0.105, 0.165, np.abs(v[:, 0]) + np.maximum(0, v[:, 1] - 0.80) * 0.4)
        axis = np.where(R[:, None], S.SHOULDER(-1) + arm_t[:, None] * S.ARM_DIR(-1), S.SHOULDER(1) + arm_t[:, None] * S.ARM_DIR(1))
        a = a * S.step(0.150, 0.085, np.linalg.norm(v - axis, axis=1))  # only the sleeve, not the hem below it
        return {'torso': 1 - a, **sided('arm', a)}
    if name == 'sleeve_trim':
        return sided('arm')
    if name == 'collar':
        return {'torso': one}
    if name in ('shorts', 'shorts_trim'):
        k = S.step(-0.030, 0.085, leg_t) * S.step(0.0, 0.045, np.abs(v[:, 0]))
        k = np.maximum(k, S.step(0.05, 0.10, leg_t) * 0.5)  # the seam between the legs follows both
        if name == 'shorts_trim':
            k = one
        other = 0.5 * (1 - S.step(0.0, 0.03, np.abs(v[:, 0]))) * k
        return {'hips': 1 - k, 'legR': k * R - other * R + other * ~R, 'legL': k * ~R - other * ~R + other * R}
    if name.startswith('head') and name != 'headband':
        n = S.step(0.955, 0.90, v[:, 1])
        return {'head': 1 - n, 'torso': n}
    if name in ('eyes', 'iris', 'pupil'):
        return sided('eye')
    if name == 'lids':
        return sided('lid')
    if name == 'brows':
        return sided('brow')
    if name == 'tail':
        k = S.step(0.0, 0.05, np.linalg.norm(v - S.TAIL, axis=1))
        return {'tail': k, 'head': 1 - k}
    return {'head': one}


# --------------------------------------------------------------- masks

def masks(name, v, m):
    q = v - S.HEAD
    g, b = np.zeros(len(v)), np.zeros(len(v))
    if name in ('head', 'head_grumpy'):
        for s in (-1, 1):
            g = np.maximum(g, 0.85 * np.exp(-(np.linalg.norm((q - [s * 0.128, -0.062, 0.150]) * [1, 1.25, 1], axis=1) / 0.040) ** 2))
            g = np.maximum(g, 0.7 * np.exp(-(np.linalg.norm(q - [s * 0.240, -0.016, -0.004], axis=1) / 0.022) ** 2))
        g = np.maximum(g, 0.45 * np.exp(-(np.linalg.norm(q - [0, -0.030, 0.235], axis=1) / 0.020) ** 2))
    elif name == 'lids':
        g[:] = 0.22
        b = S.step(0.0055, 0.0005, v[:, 1] - S.EYE(1)[1]) * S.step(0.0, 0.02, v[:, 2] - S.EYE(1)[2])
    elif name == 'legs':
        for s in (-1, 1):
            g = np.maximum(g, 0.6 * np.exp(-(np.linalg.norm(v - S.leg_pt(s, 0.212, 0, 0.055), axis=1) / 0.032) ** 2))
    elif name == 'arms':
        t = np.where(v[:, 0] < 0, (v - S.SHOULDER(-1)) @ S.ARM_DIR(-1), (v - S.SHOULDER(1)) @ S.ARM_DIR(1))
        g = 0.55 * S.step(0.375, 0.415, t)
    elif name == 'iris':
        for s in (-1, 1):
            w = v - S.EYE(s)
            r = np.linalg.norm(w[:, :2], axis=1)
            a = np.arctan2(w[:, 1], w[:, 0])
            near = np.abs(w[:, 0]) < 0.06
            g = np.where(near, np.clip(0.55 - w[:, 1] * 13 + 0.16 * np.sin(a * 11), 0, 1), g)  # light pooling low in the eye
            b = np.where(near, S.step(0.030, 0.0385, r), b)
    elif m is not None:
        g = m
    return g, b


# ---------------------------------------------- eyes and mouths (surfaces)

def cap(c, r, angle, rings=7, seg=36, tilt=(0, 0), oval=1.0):
    """A patch of sphere facing +Z."""
    a, t = np.meshgrid(np.linspace(0, 2 * np.pi, seg), np.linspace(0.002, angle, rings), indexing='ij')
    v = np.stack([np.cos(a) * np.sin(t), np.sin(a) * np.sin(t) * oval, np.zeros_like(a)], -1).reshape(-1, 3)
    v[:, 2] = np.sqrt(np.maximum(0, 1 - v[:, 0] ** 2 - v[:, 1] ** 2))
    cx, sx, cy, sy = np.cos(tilt[0]), np.sin(tilt[0]), np.cos(tilt[1]), np.sin(tilt[1])
    v = v @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]).T @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]).T
    return v * r + c, grid_faces(seg, rings, True)


def eyes():
    both = lambda fn: join([fn(s) for s in (-1, 1)])
    yield 'eyes', both(lambda s: cap(S.EYE(s), S.EYE_R, 1.4, 11, 32))
    yield 'iris', both(lambda s: cap(S.EYE(s), S.EYE_R + 0.0008, 0.56, 7, 44, oval=1.08))
    yield 'pupil', both(lambda s: cap(S.EYE(s), S.EYE_R + 0.0016, 0.325, 4, 32, oval=1.08))
    yield 'glint', join([p for s in (-1, 1) for p in (
        cap(S.EYE(s), S.EYE_R + 0.0026, 0.155, 3, 18, (-0.27, 0.25)), cap(S.EYE(s), S.EYE_R + 0.0026, 0.07, 3, 12, (0.28, -0.24)))])


def on_face(x, y, lift, grumpy=False):
    return np.stack([x, y, S.face_z(x, y, grumpy) + lift], -1) + S.HEAD


def patch(top, bottom, w, lift, bulge=0.0, nu=33, nv=9, grumpy=False):
    u, t = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv), indexing='ij')
    x, y = u * w, top(u) + (bottom(u) - top(u)) * t
    return on_face(x.ravel(), y.ravel(), lift + bulge * np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0, 1)).ravel(), grumpy), grid_faces(nu, nv, True)


def mouths():
    u = np.linspace(-1, 1, 41)

    def open_mouth(name, w, y0, lift_corners, depth, teeth, tongue):
        top = lambda q: y0 + lift_corners * q ** 2
        bot = lambda q: top(q) - depth * np.sqrt(np.clip(1 - np.abs(q) ** 2.4, 0, 1))
        yield f'mouth_{name}_in', patch(top, bot, w, 0.0022, nv=13)
        yield f'mouth_{name}_teeth', patch(lambda q: top(q * 0.86) - 0.001, lambda q: np.maximum(top(q * 0.86) - teeth * (1 - 0.35 * q ** 4), bot(q * 0.86)), w * 0.86, 0.0030, 0.0050)
        ty = lambda q: top(0) - depth * (0.60 + 0.30 * q ** 2) + 0.006 * np.exp(-(q / 0.12) ** 2) * -1
        yield f'mouth_{name}_tongue', patch(ty, lambda q: np.minimum(ty(q), bot(q * 0.62) + 0.002), w * 0.62 * tongue, 0.0030, 0.0040)
        edge = np.concatenate([np.stack([u * w, top(u)], 1), np.stack([u[::-1] * w, bot(u[::-1])], 1)[1:-1]])
        yield f'mouth_{name}_lip', rope(on_face(edge[:, 0], edge[:, 1], 0.0022), 0.0052, True)

    yield from open_mouth('grin', 0.074, -0.090, 0.020, 0.052, 0.017, 1.0)
    yield from open_mouth('cheer', 0.078, -0.082, 0.018, 0.084, 0.018, 1.05)
    yield from open_mouth('gasp', 0.036, -0.082, -0.022, 0.056, 0.008, 0.9)
    # Gritted teeth, for kicking hard
    top, bot = (lambda q: -0.088 + 0.012 * q ** 2), (lambda q: -0.122 + 0.016 * q ** 2)
    pinch = lambda f, q, k: f(q) + (top(q) + bot(q) - 2 * f(q)) * 0.5 * np.abs(q) ** k
    t2, b2 = (lambda q: pinch(top, q, 5)), (lambda q: pinch(bot, q, 5))
    yield 'mouth_grit_teeth', patch(t2, b2, 0.066, 0.0025, 0.0045)
    lines = [rope(on_face(np.full(6, x), np.linspace(t2(x / 0.066) - 0.001, b2(x / 0.066) + 0.001, 6), 0.0066), 0.0011) for x in (-0.044, -0.022, 0, 0.022, 0.044)]
    lines.append(rope(on_face(u * 0.063, (t2(u) + b2(u)) / 2, 0.0072), 0.0013))
    yield 'mouth_grit_in', join(lines)
    edge = np.concatenate([np.stack([u * 0.066, t2(u)], 1), np.stack([u[::-1] * 0.066, b2(u[::-1])], 1)[1:-1]])
    yield 'mouth_grit_lip', rope(on_face(edge[:, 0], edge[:, 1], 0.0025), 0.0050, True)
    taper = 0.0068 * (1 - 0.45 * u ** 2)
    yield 'mouth_sad_in', rope(on_face(u * 0.046, -0.108 - 0.026 * u ** 2, 0.0015), taper)
    yield 'mouth_grumpy_in', rope(on_face(u * 0.056, -0.112 - 0.020 * u ** 2 + 0.008 * u, 0.0015, True), taper)


# ---------------------------------------------------------------- main

def main():
    with ProcessPoolExecutor(4, mp_context=get_context('spawn')) as pool:
        sculpts = dict(pool.map(S.make, S.PARTS))
        extras = dict(pool.map(props.make, props.PARTS))

    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    link = scene.collection.objects.link

    # Skeleton. The game rebuilds the joints itself, so only names matter.
    rig = bpy.data.objects.new('rig', bpy.data.armatures.new('rig'))
    link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (parent, p) in JOINTS.items():
        bone = rig.data.edit_bones.new(name)
        bone.head = to_blender(np.asarray([p], float))[0]
        bone.tail = bone.head + type(bone.head)((0, 0, 0.05))
        if parent:
            bone.parent = rig.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')

    mat = bpy.data.materials.new('part')
    objects = {}

    def add(name, v, f, budget=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata(to_blender(np.asarray(v, float)), [], np.asarray(f).tolist())
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        link(ob)
        if budget:
            bpy.context.view_layer.objects.active = ob
            smooth = ob.modifiers.new('smooth', 'SMOOTH')
            smooth.factor, smooth.iterations = 0.5, 3
            dec = ob.modifiers.new('decimate', 'DECIMATE')
            dec.ratio = min(1, budget / len(f))
            for m in ('smooth', 'decimate'):
                bpy.ops.object.modifier_apply(modifier=m)
        me = ob.data
        me.validate()
        me.shade_smooth()
        objects[name] = ob
        return ob

    for name, (v, f, m) in sculpts.items():
        add(name, v, f, S.PARTS[name][2])
    for name, (v, f) in [*eyes(), *mouths()]:
        add(name, v, f)

    for name, (v, f, _) in extras.items():
        add(name, v, f, props.PARTS[name][1])
    for name, (v, f) in props.surfaces():
        add(name, v, f)

    # Ambient occlusion, each part among the parts it is worn with
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 96
    scene.world = bpy.data.worlds.new('w')
    scene.world.light_settings.distance = 0.22
    scene.render.bake.target = 'VERTEX_COLORS'
    face = ['head', 'lids', 'brows', 'eyes']
    player = ['arms', 'wristbands', 'legs', 'socks', 'sock_trim', 'boots', 'boot_marks', 'soles', 'shirt', 'collar', 'sleeve_trim', 'shorts', 'shorts_trim', *face]
    groups = [(player, player), (['arms_long', 'gloves', 'glove_cuffs'], ['shirt', 'sleeve_trim', 'shorts']), (['head_grumpy', 'shades'], ['collar', 'shirt']),
              (['headband'], ['head', 'hair_swept'])]
    for h in ('hair_spiky', 'hair_swept', 'hair_mohawk', 'hair_curly', 'hair_afro'):
        groups.append(([h], ['head']))
    groups += [(['buzz'], ['head', 'hair_mohawk']), (['hair_ponytail', 'tail', 'hair_tie'], ['head', 'hair_ponytail', 'tail'])]
    groups += props.GROUPS
    ao = {}
    for ob in objects.values():
        ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for bake, near in groups:
        for n, ob in objects.items():
            ob.hide_render = n not in bake and n not in near
        for n in bake:
            bpy.ops.object.select_all(action='DESELECT')
            objects[n].select_set(True)
            bpy.context.view_layer.objects.active = objects[n]
            bpy.ops.object.bake(type='AO')
            c = np.empty(len(objects[n].data.vertices) * 4, np.float32)
            objects[n].data.color_attributes['Col'].data.foreach_get('color', c)
            ao[n] = c[::4].copy()

    # Lighter copies, taking their baked shading from the full versions
    for name, ratio in {**S.FAR, **props.FAR}.items():
        v, f, _ = sculpts[name] if name in sculpts else extras[name]
        full = S.PARTS[name][2] if name in sculpts else props.PARTS[name][1]
        far = add(f'{name}_far', v, f, full * ratio)
        far.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        if name in ao:
            ao[f'{name}_far'] = ao[name][cKDTree(points(objects[name])).query(points(far), k=3)[1]].mean(1)

    total = 0
    for name, ob in objects.items():
        ob.hide_render = False
        me = ob.data
        n = len(me.vertices)
        v = points(ob)
        m = None
        part = name.removesuffix('_far')
        if part.startswith(('hair', 'buzz', 'tail')) and part in sculpts:
            m = sculpts[part][2][cKDTree(sculpts[part][0]).query(v)[1]]
        g, b = masks(part, v, m)
        a = ao.get(name, np.ones(n))
        if name == 'eyes':
            a = 0.45 + 0.55 * a  # keep the whites bright
        col = np.stack([np.clip(a, 0, 1), np.clip(g, 0, 1), np.clip(b, 0, 1), np.ones(n)], -1).astype(np.float32)
        me.color_attributes['Col'].data.foreach_set('color', col.ravel())
        for joint, w in (weights(part, v) if not name.startswith('prop') else {}).items():
            grp = ob.vertex_groups.new(name=joint)
            w = np.round(np.clip(w, 0, 1), 3)
            for i in np.nonzero(w > 0.004)[0]:
                grp.add([int(i)], float(w[i]), 'REPLACE')
        if part == 'shirt':
            shirt_uvs(me, v)
        if not name.startswith('prop'):
            ob.parent = rig
            ob.modifiers.new('rig', 'ARMATURE').object = rig
        total += len(me.polygons)
        print(f'{name:22s}{n:7d} verts {len(me.polygons):7d} tris', flush=True)
    print('total triangles', total)

    if BLEND:
        bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format='GLB', export_yup=True, export_materials='NONE', export_vertex_color='ACTIVE',
        export_animations=False, export_skins=True, export_def_bones=False, export_normals=True, export_texcoords=True)


def shirt_uvs(me, v):
    """Torso wraps round the top 80% of the texture (front in the middle of the
    seam-free half), sleeves use the bottom strip."""
    tri = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', tri)
    tri = tri.reshape(-1, 3)
    t = np.maximum((v - S.SHOULDER(-1)) @ S.ARM_DIR(-1), (v - S.SHOULDER(1)) @ S.ARM_DIR(1))
    s = np.sign(v[:, 0])
    sleeve = (t[tri].mean(1) > 0.022) & (np.abs(v[tri][:, :, 0]).mean(1) > 0.155)
    u = np.arctan2(v[:, 0], v[:, 2]) / (2 * np.pi) + 0.25  # front at 0.25, back at 0.75
    w = (0.905 - v[:, 1]) / 0.43 * 0.8
    axis = v - np.where(s[:, None] < 0, S.SHOULDER(-1), S.SHOULDER(1)) - t[:, None] * np.where(s[:, None] < 0, S.ARM_DIR(-1), S.ARM_DIR(1))
    su = np.arctan2(axis[:, 2], axis[:, 1]) / (2 * np.pi) + 0.5
    sw = 0.81 + np.clip(t / 0.13, 0, 1) * 0.18
    U = np.where(sleeve[:, None], su[tri], u[tri])
    V = np.where(sleeve[:, None], sw[tri], np.minimum(w[tri], 0.8))
    U = U + ((U.max(1, keepdims=True) - U) > 0.5)  # keep triangles that cross the seam whole
    layer = me.uv_layers.new(name='UV')
    layer.data.foreach_set('uv', np.stack([U, 1 - V], -1).astype(np.float32).ravel())


if __name__ == '__main__':
    main()
