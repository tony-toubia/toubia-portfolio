"""Modelling helpers shared by the car, wheel and room builders. X forward, Y left, Z up."""
import math

import bpy  # first: it provides bmesh and mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import meshio

# (r, g, b, roughness, metalness, glow). The game's shader keys effects off these values.
DARK = (.0037, .0041, .006, .32, .34, 0)
RUBBER = (.006, .007, .01, .68, 0, 0)
CHROME = (.812, .851, .883, .19, .92, 0)
GLASS = (.007, .027, .048, .1, .52, 0)
CREAM = (1, .8832, .6121, .29, 0, 0)
BRASS = (.9323, .482, .1036, .24, .75, 0)
LAMP = (1, .7593, .3345, .2, 0, 8)
TAIL = (1, .006, 0, .15, .2, 1.35)
AMBER = (1, .33, .01, .2, .1, .5)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    return s


def obj(name, verts, faces, mat, uvs=None, smooth=35):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    me.materials.append(meshio.material(tuple(mat[:6]), mat[6] if len(mat) > 6 else ""))
    layer = me.uv_layers.new(name="uv")
    if uvs is not None:
        for loop in me.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if smooth:
        shade(ob, smooth)
    return ob


def shade(ob, angle=35):
    me = ob.data
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(angle))
    return ob


def apply(ob):
    """Bake the modifier stack down to a plain mesh."""
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps), depsgraph=deps)
    ob.modifiers.clear()
    ob.data = me
    return ob


def edit(ob, fn):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    fn(bm)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def tidy(ob, dist=1e-4):
    def go(bm):
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return edit(ob, go)


def bevel(ob, width=.01, segments=2, angle=35):
    m = ob.modifiers.new("bevel", "BEVEL")
    m.width, m.segments, m.limit_method, m.angle_limit = width, segments, "ANGLE", math.radians(angle)
    m.use_clamp_overlap = True
    apply(ob)
    shade(ob, angle)
    w = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    w.keep_sharp = True
    return apply(ob)


def subsurf(ob, levels=2):
    m = ob.modifiers.new("sub", "SUBSURF")
    m.levels = m.render_levels = levels
    return apply(ob)


def solidify(ob, thickness, offset=1):
    m = ob.modifiers.new("solid", "SOLIDIFY")
    m.thickness, m.offset, m.use_even_offset = thickness, offset, True
    return apply(ob)


def cut(ob, *tools):
    for t in tools:
        m = ob.modifiers.new("cut", "BOOLEAN")
        m.operation, m.object, m.solver = "DIFFERENCE", t, "EXACT"
        apply(ob)
        bpy.data.objects.remove(t)
    return ob


def box(name, centre, size, mat, r=.012, seg=2, rot=(0, 0, 0)):
    x, y, z = (s / 2 for s in size)
    v = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    ob = obj(name, v, f, mat, smooth=0)
    if r:
        bevel(ob, min(r, x * .9, y * .9, z * .9), seg)
    ob.data.transform(Matrix.Translation(centre) @ rotation(rot))
    return ob


def rotation(r):
    return Matrix.Rotation(r[2], 4, "Z") @ Matrix.Rotation(r[1], 4, "Y") @ Matrix.Rotation(r[0], 4, "X")


def lathe(name, profile, mat, seg=32, axis="Y", centre=(0, 0, 0), smooth=35, arc=(0, math.tau)):
    """Spin a list of (radius, along-axis) points. Lens style uvs run -1..1 across the face."""
    full = abs(arc[1] - arc[0] - math.tau) < 1e-6
    n = seg if full else seg + 1
    v, uv, f = [], [], []
    top = max(p[0] for p in profile) or 1
    for k in range(n):
        a = arc[0] + (arc[1] - arc[0]) * k / seg
        c, s = math.cos(a), math.sin(a)
        for r, h in profile:
            p = {"Y": (r * c, h, r * s), "X": (h, r * c, r * s), "Z": (r * c, r * s, h)}[axis]
            v.append([p[i] + centre[i] for i in range(3)])
            uv.append((r * c / top, r * s / top))
    m = len(profile)
    for k in range(seg):
        a, b = k * m, (k + 1) % n * m
        for j in range(m - 1):
            f.append((a + j, a + j + 1, b + j + 1, b + j))
    ob = obj(name, v, f, mat, uv, 0)
    tidy(ob, 1e-5)
    return shade(ob, smooth)


def tube(name, points, radius, mat, sides=6, closed=False):
    """A round bar swept along points."""
    p = [Vector(q) for q in points]
    n = len(p)
    v, f = [], []
    up = None
    for k in range(n):
        d = (p[(k + 1) % n] - p[k - 1]) if closed or 0 < k < n - 1 else (p[1] - p[0] if k == 0 else p[-1] - p[-2])
        d.normalize()
        if up is None:
            up = d.orthogonal().normalized()
        up = (up - d * up.dot(d)).normalized()
        side = d.cross(up)
        r = radius[k] if hasattr(radius, "__len__") else radius
        for j in range(sides):
            a = math.tau * j / sides
            v.append(p[k] + (up * math.cos(a) + side * math.sin(a)) * r)
    for k in range(n if closed else n - 1):
        for j in range(sides):
            a, b, c = k * sides, (k + 1) % n * sides, (j + 1) % sides
            f.append((a + j, a + c, b + c, b + j))
    if not closed:
        f += [tuple(range(sides))[::-1], tuple(range((n - 1) * sides, n * sides))]
    return shade(tidy(obj(name, v, f, mat, smooth=0), 1e-6), 50)


def mirror(ob):
    """A left/right copy that stays a separate mesh."""
    me = ob.data.copy()
    me.transform(Matrix.Scale(-1, 4, (0, 1, 0)))
    me.flip_normals()
    c = bpy.data.objects.new(ob.name + "_r", me)
    bpy.context.scene.collection.objects.link(c)
    return c


def pair(ob):
    return [ob, mirror(ob)]


class Skin:
    """Raycasts onto a finished body so trim and paint follow its curves."""

    def __init__(self, *obs):
        v, f = [], []
        for ob in obs:
            b = len(v)
            v += [x.co.copy() for x in ob.data.vertices]
            f += [[i + b for i in p.vertices] for p in ob.data.polygons]
        self.tree = BVHTree.FromPolygons(v, f)

    def hit(self, origin, direction, lift):
        d = Vector(direction).normalized()
        p, n, _, _ = self.tree.ray_cast(Vector(origin), d)
        if p is None:
            return None
        return p - d * lift

    def side(self, x, z, lift=.003):
        return self.hit((x, 3, z), (0, -1, 0), lift)

    def top(self, x, y, lift=.003):
        return self.hit((x, y, 3), (0, 0, -1), lift)

    def front(self, y, z, lift=.003):
        return self.hit((4, y, z), (-1, 0, 0), lift)

    def back(self, y, z, lift=.003):
        return self.hit((-4, y, z), (1, 0, 0), lift)

    def line(self, view, points, radius=.006, mat=DARK, closed=False, step=.04):
        pts = []
        src = list(points) + ([points[0]] if closed else [])
        for a, b in zip(src, src[1:]):
            n = max(1, round(math.dist(a, b) / step))
            pts += [tuple(a[i] + (b[i] - a[i]) * k / n for i in range(2)) for k in range(n)]
        if not closed:
            pts.append(src[-1])
        hits = [getattr(self, view)(*q, 0.001) for q in pts]
        hits = [h for h in hits if h]
        return tube("line", hits, radius, mat, 5, closed)

    def decal(self, view, outline, mat, lift=.004, step=.06):
        """Fill a 2D outline, slice it into a grid so it can bend, and drop it on the skin."""
        bm = bmesh.new()
        bm.faces.new([bm.verts.new((*p, 0)) for p in outline])
        return self.project(view, bm, mat, lift, step)

    def project(self, view, bm, mat, lift=.004, step=.06):
        lo = [min(v.co[i] for v in bm.verts) for i in range(2)]
        hi = [max(v.co[i] for v in bm.verts) for i in range(2)]
        for i in range(2):
            for k in range(1, int((hi[i] - lo[i]) / step) + 1):
                co, no = [0, 0, 0], [0, 0, 0]
                co[i], no[i] = lo[i] + k * step, 1
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        for v in bm.verts:
            h = getattr(self, view)(v.co.x, v.co.y, lift)
            if h:
                v.co = h
        me = bpy.data.meshes.new("decal")
        bm.to_mesh(me)
        bm.free()
        me.materials.append(meshio.material(mat[:6]))
        me.uv_layers.new(name="uv")
        ob = bpy.data.objects.new("decal", me)
        bpy.context.scene.collection.objects.link(ob)
        want = {"side": (0, 1, 0), "top": (0, 0, 1), "front": (1, 0, 0), "back": (-1, 0, 0)}[view]
        if sum(p.normal.dot(Vector(want)) * p.area for p in me.polygons) < 0:
            me.flip_normals()
        return shade(ob, 40)

    def text(self, view, word, centre, size, mat, lift=.007, slant=.0, flip=False):
        me = text_mesh(word, size, slant)
        bm = bmesh.new()
        bm.from_mesh(me)
        for v in bm.verts:
            v.co = Vector((centre[0] + v.co.x * (-1 if flip else 1), centre[1] + v.co.y, 0))
        return self.project(view, bm, mat, lift, .08)


def text_mesh(word, size, slant=0, depth=0, bevel_=0):
    cu = bpy.data.curves.new("text", "FONT")
    cu.body, cu.size, cu.align_x, cu.align_y, cu.shear = word, size, "CENTER", "CENTER", slant
    cu.offset, cu.extrude, cu.bevel_depth, cu.resolution_u = size * .022, depth, bevel_, 4
    ob = bpy.data.objects.new("text", cu)
    bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    return me


def circle(cx, cy, r, n=32, ry=None):
    return [(cx + r * math.cos(math.tau * k / n), cy + (ry or r) * math.sin(math.tau * k / n)) for k in range(n)]


def rounded(cx, cy, w, h, r, n=5):
    out = []
    for sx, sy, a in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
        for k in range(n + 1):
            t = (a + k / n) * math.pi / 2
            out.append((cx + sx * (w / 2 - r) + r * math.cos(t), cy + sy * (h / 2 - r) + r * math.sin(t)))
    return out


def join(name, obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    obs[0].name = name
    return obs[0]


def bake_ao(obs, others=(), distance=.7, samples=64, floor=.0):
    """Cycles ambient occlusion into the red channel of a 'bake' vertex colour."""
    s = bpy.context.scene
    s.cycles.samples = samples
    s.world = s.world or bpy.data.worlds.new("w")
    s.world.light_settings.distance = distance
    s.render.bake.target = "VERTEX_COLORS"
    for ob in obs:
        if "bake" not in ob.data.color_attributes:
            ob.data.color_attributes.new("bake", "BYTE_COLOR", "POINT")
        ob.data.color_attributes.active_color = ob.data.color_attributes["bake"]
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type="AO")
        col = ob.data.color_attributes["bake"]
        c = np.empty(len(col.data) * 4, np.float32)
        col.data.foreach_get("color", c)
        c = c.reshape(-1, 4)
        c[:, 0] = floor + (1 - floor) * c[:, 0]
        c[:, 1:] = 1
        col.data.foreach_set("color", c.ravel())


def read_bake(ob):
    c = np.empty(len(ob.data.vertices) * 4, np.float32)
    ob.data.color_attributes["bake"].data.foreach_get("color", c)
    return (c.reshape(-1, 4).clip(0, 1) * 255 + .5).astype(np.uint8)


def preview(path, eye, target, size=(960, 600), samples=48, lens=50, sun=(.42, -.87, .61)):
    s = bpy.context.scene
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    cam.data.lens = lens
    cam.location = eye
    cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    s.camera = cam
    li = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    li.data.energy, li.data.angle = 3.5, .1
    li.rotation_euler = Vector(sun).to_track_quat("Z", "Y").to_euler()
    s.collection.objects.link(li)
    s.world = s.world or bpy.data.worlds.new("w")
    s.world.use_nodes = True
    if "Background" in s.world.node_tree.nodes:
        s.world.node_tree.nodes["Background"].inputs[0].default_value = (.55, .6, .7, 1)
    s.render.resolution_x, s.render.resolution_y = size
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    bpy.data.objects.remove(li)
