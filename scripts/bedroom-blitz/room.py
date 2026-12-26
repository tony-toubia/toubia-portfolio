"""Remodels the bedroom set pieces and bakes the room's lighting with Cycles.

    python room.py model <raw dir>            new geometry on top of Bedroom.src.bin
    python room.py rug <raw dir>              render the play rug artwork
    python room.py bake <raw dir> <pass>      ao | window | lamp | sun | bounce
    python room.py pack <raw dir>             merge the bakes, write Bedroom.bin, Track.bin, light maps

Room units: the floor is 148 x 122, a car is 3.4 long. The window faces -Y.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Matrix, Vector

import kit
import meshio
from cars import ball
from kit import BRASS, CREAM, DARK

FLOOR = (-74., -61., 74., 61.)
SUN = Vector((.42, -.87, .61)).normalized()
WINDOW, LAMP_AT = Vector((4, -57, 34)), Vector((-2, 51, 35))
RUG = (11.5, -30., 60.5, 48., .24)

RED = (.482, .0005, .0026, .155, .46, 0)
BLUE = (.0001, .2011, .3941, .155, .45, 0)
YELLOW = (1, .4704, .021, .45, 0, 0)
GREEN = (.0026, .4647, .3392, .45, 0, 0)
WOOD = (.62, .33, .12, .5, 0, 0)
FUR = (.52, .235, .07, .92, 0, 0, "fur")
FURPALE = (.88, .62, .36, .92, 0, 0, "fur")
TRESTLE, BRACE = (.008, .15, .52, .34, .03, 0), (1, .42, .012, .34, .03, 0)
THREAD = (.10, .03, .012, .8, 0, 0)

# x, y, heading, length, width, height. Must match the ramp table in game.js.
RAMPS = [(9, 2, -math.atan2(4, 3), 17, 9, 3.5), (35, -6, math.pi / 2, 21, 10, 5),
         (-41, 30, 0, 16, 10, 3), (-39, -19, math.pi / 2, 17, 9, 4)]


# ---------------------------------------------------------------- existing room

def islands(v, i):
    """Label triangles by connected piece, welding coincident corners first."""
    q, inv = np.unique(v["p"].round(3), axis=0, return_inverse=True)
    t = inv.ravel()[i]
    label = np.arange(len(q))
    while True:
        low = label[t].min(1)
        new = label.copy()
        for k in range(3):
            np.minimum.at(new, t[:, k], low)
        new = new[new]
        if (new == label).all():
            break
        label = new
    return label[t[:, 0]], q, t


def keep_from_source(chunks):
    """Drop the pieces this script rebuilds: floor, rug, bear, toy bricks and the outdoor card's twin."""
    out = []
    for mat, tex, v, i in chunks:
        if tex in ("wood_floor", "dirty_carpet", "brown_leather"):
            continue
        lab, q, t = islands(v, i)
        mask = np.ones(len(i), bool)
        for k in np.unique(lab):
            sel = lab == k
            p = q[t[sel]].reshape(-1, 3)
            lo, hi = p.min(0), p.max(0)
            size = hi - lo
            bear = lo[0] > 46 and hi[0] < 60 and lo[1] > -36 and hi[1] < -6 and hi[2] < 40
            brick = np.allclose(size, 3.96, atol=.05) and lo[0] > 44 and lo[1] > 25 and hi[1] < 43
            if bear or brick:
                mask[sel] = False
        i = i[mask]
        used, inv = np.unique(i, return_inverse=True)
        if len(used):
            out.append((mat, tex, v[used], inv.reshape(-1, 3)))
    return out


# ---------------------------------------------------------------- bear

def blob(parts, voxel=.55, smooth=8):
    """Fuse ellipsoids into one plush skin."""
    obs = [kit.obj("b", *ball(c, r, 40, 24), FUR) for c, r in parts]
    ob = kit.join("blob", obs)
    m = ob.modifiers.new("r", "REMESH")
    m.mode, m.voxel_size = "VOXEL", voxel
    kit.apply(ob)
    m = ob.modifiers.new("s", "SMOOTH")
    m.factor, m.iterations = .5, smooth
    kit.apply(ob)
    ob.data.materials.clear()
    ob.data.materials.append(meshio.material(FUR[:6], "fur"))
    return kit.shade(ob, 180)


def turned(c, r, rot, mat, n=36, m=20):
    ob = kit.obj("p", *ball((0, 0, 0), r, n, m), mat, smooth=180)
    ob.data.transform(Matrix.Translation(c) @ kit.rotation(rot))
    return ob


def stitches(points, mat=THREAD, r=.09, every=.75, gap=.38):
    """Short dashes along a path."""
    out, run = [], 0.
    pts = [Vector(p) for p in points]
    for a, b in zip(pts, pts[1:]):
        L = (b - a).length
        at = -run
        while at < L:
            s, e = max(0, at), min(L, at + every - gap)
            if e - s > .1:
                d = (b - a) / L
                out.append(kit.tube("st", [a + d * s, a + d * e], r, mat, 6))
            at += every
        run = (run + L) % every
    return out


def bear():
    cx, cy = 60.6, -21.
    p = [blob([((61.2, cy, 10.2), (9.0, 10.0, 11.6)), ((61.0, cy, 15.5), (7.4, 8.4, 8.0)), ((61.0, cy, 27.0), (9.6, 11.6, 9.8)),
               ((58.5, cy, 25.0), (8.6, 9.0, 7.0))])]
    skin = kit.Skin(p[0])
    for s in (1, -1):
        # Legs splay forward with upturned feet; arms hang and curl toward the lap.
        p.append(blob([((55.5, cy + s * 7.6, 5.2), (7.6, 5.0, 5.2)), ((49.8, cy + s * 8.0, 6.0), (3.4, 5.0, 5.9))], .5))
        p.append(blob([((60.4, cy + s * 9.6, 17.4), (4.2, 3.6, 4.4)), ((58.2, cy + s * 11.0, 13.0), (3.8, 3.4, 5.6)), ((55.6, cy + s * 10.4, 8.8), (3.7, 3.4, 3.8))], .5))
        p.append(turned((60.4, cy + s * 9.0, 34.6), (2.3, 4.5, 4.4), (s * -.35, 0, 0), FUR))
        p.append(turned((58.75, cy + s * 9.0, 34.5), (1.2, 3.1, 3.0), (s * -.35, 0, 0), FURPALE))
        p.append(turned((46.9, cy + s * 8.0, 6.1), (.75, 3.7, 4.4), (0, .08, 0), FURPALE))
        # Suede paw print on each sole.
        suede = (.36, .11, .035, .85, 0, 0)
        p.append(turned((46.2, cy + s * 8.0, 5.0), (.3, 1.7, 1.45), (0, .08, 0), suede, 24, 12))
        for k, (dy, dz) in enumerate(((-1.75, 2.0), (-.62, 2.95), (.62, 2.95), (1.75, 2.0))):
            p.append(turned((46.3, cy + s * 8.0 + dy, 5.0 + dz), (.28, .56, .68), (0, .08, 0), suede, 18, 10))
        # Button eyes: domed, rimmed, four holes.
        e = Vector((50.6, cy + s * 4.3, 29.0))
        p.append(kit.lathe("eye", [(0, 50.05), (.5, 50.08), (.95, 50.25), (1.2, 50.55), (1.25, 50.9), (1.1, 51.6)], (.012, .008, .008, .12, .3, 0), 32, "X", (0, e.y, e.z), 60))
        p.append(kit.lathe("rim", [(.78, 50.12), (.88, 50.02), (1.02, 50.1), (1.08, 50.3)], (.05, .03, .022, .15, .3, 0), 32, "X", (0, e.y, e.z), 60))
        for a, b in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            p.append(kit.lathe("hole", [(0, 50.03), (.13, 50.03)], THREAD, 10, "X", (0, e.y + a * .3, e.z + b * .3)))
        p += stitches([(50.35 + .9 * abs(t) , cy + s * 4.3 + t * 2.4, 31.2 + .7 * (1 - (2 * t) ** 2)) for t in np.linspace(-.5, .5, 7)], THREAD, .16, 9, 0)
    p.append(turned((51.6, cy, 24.4), (4.0, 5.3, 3.9), (0, 0, 0), FURPALE))
    muzzle = kit.Skin(p[-1])
    nose = kit.obj("nose", *ball((0, 0, 0), (1.0, 1.65, 1.1), 28, 16), (.012, .006, .005, .22, .3, 0), smooth=180)
    for v in nose.data.vertices:
        v.co.y *= 1 + .28 * v.co.z / 1.1
    nose.data.transform(Matrix.Translation((47.9, cy, 26.2)))
    p.append(nose)

    def on_muzzle(y, z):
        h = muzzle.hit((30, y, z), (1, 0, 0), .02)
        return h
    p.append(kit.tube("philtrum", [q for q in (on_muzzle(cy, z) for z in np.linspace(25.3, 23.4, 8)) if q], .13, THREAD, 8))
    for s in (1, -1):
        p.append(kit.tube("smile", [q for q in (on_muzzle(cy + s * 2.1 * t, 23.4 - .95 * math.sin(math.pi * .5 * min(1, t * 1.6)) + .8 * max(0, t - .45)) for t in np.linspace(0, 1, 12)) if q], .13, THREAD, 8))

    def tummy(y, z):
        return skin.hit((30, y, z), (1, 0, 0), -.02)
    # Pale belly with a stitched edge, and a mended patch.
    p += stitches([q for q in (tummy(cy, z) for z in np.linspace(17.5, 2.5, 30)) if q], THREAD, .10, .9, .4)
    patch = kit.obj("patch", *grid_on(lambda u, v: skin.hit((30, cy + 2.2 + 3.6 * u, 5.0 + 3.6 * v), (1, 0, 0), .55), 10, 10), (.02, .28, .30, .9, 0, 0, "rough_linen"), smooth=60)
    kit.solidify(patch, .18)
    p.append(patch)
    edge = [(cy + 2.2 + 3.6 * a, 5.0 + 3.6 * b) for a, b in [(.06, .06), (.94, .06), (.94, .94), (.06, .94), (.06, .06)]]
    line = []
    for (y0, z0), (y1, z1) in zip(edge, edge[1:]):
        line += [skin.hit((30, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t), (1, 0, 0), .72) for t in np.linspace(0, 1, 8)[:-1]]
    p += stitches([q for q in line if q] + [line[0]], CREAM, .10, .6, .25)
    p += bow(Vector((51.0, cy, 18.4)))
    # Swing tag.
    p.append(kit.box("tag", (56.2, cy + 13.6, 31.5), (.12, 1.8, 2.6), CREAM, .05))
    p.append(kit.tube("cord", [(59.0, cy + 11.6, 33.6), (57.0, cy + 13.2, 33.6), (56.2, cy + 13.6, 32.6)], .07, RED, 6))
    return p


def grid_on(fn, n, m):
    v = [fn(i / n, j / m) for i in range(n + 1) for j in range(m + 1)]
    f = [(i * (m + 1) + j, i * (m + 1) + j + 1, i * (m + 1) + m + 2 + j, i * (m + 1) + m + 1 + j) for i in range(n) for j in range(m)]
    return v, f


def ribbon(path, widths, axis, mat, thick=.16):
    v, f = [], []
    for c, w, a in zip(path, widths, axis):
        v += [Vector(c) - Vector(a) * w, Vector(c) - Vector(a) * w * .4 + Vector((-.18, 0, 0)), Vector(c) + Vector(a) * w * .4 + Vector((-.18, 0, 0)), Vector(c) + Vector(a) * w]
    for k in range(len(path) - 1):
        f += [(k * 4 + j, k * 4 + j + 1, k * 4 + 5 + j, k * 4 + 4 + j) for j in range(3)]
    ob = kit.obj("ribbon", v, f, mat, smooth=0)
    kit.solidify(ob, thick, 0)
    kit.subsurf(ob, 2)
    return kit.shade(ob, 60)


def bow(c):
    satin = (.72, .012, .016, .3, .1, 0)
    p, up = [], (0, 0, 1)
    for s in (1, -1):
        # A loop goes out, folds round and comes home pinched.
        path, wide, ax = [], [], []
        for t in np.linspace(0, 1, 15):
            a = math.pi * 2 * t
            reach = 2.75 * (1 - math.cos(a)) / 2 * 2
            path.append(c + Vector((-.9 - .95 * math.sin(a), s * (.45 + reach), .55 * math.sin(a / 2) + .12 * reach)))
            wide.append(.62 + 1.25 * math.sin(a / 2) ** .8)
            ax.append(Vector((.16 * math.sin(a), s * -.12, 1)).normalized())
        p.append(ribbon(path, wide, ax, satin))
        tail = [c + Vector((-.7 - .5 * math.sin(t * 2.6), s * (.4 + 2.4 * t), -.3 - 4.6 * t)) for t in np.linspace(0, 1, 8)]
        p.append(ribbon(tail, np.linspace(.5, 1.15, 8), [Vector((0, 1, s * .45)).normalized()] * 8, satin))
    knot = turned(c + Vector((-1.1, 0, .1)), (.95, 1.0, 1.15), (0, 0, 0), satin)
    p.append(knot)
    # Collar round the neck, hidden where it meets the chest.
    n = 40
    ring = [Vector((61.0 + 8.3 * math.cos(math.tau * k / n), -21 + 9.2 * math.sin(math.tau * k / n), 18.6 - .4 * math.cos(math.tau * k / n))) for k in range(n)]
    p.append(kit.tube("collar", ring, .62, satin, 10, True))
    return p


# ---------------------------------------------------------------- bricks and toys

def bricks(rng):
    """The staircase of toy bricks, now with studs. Same boxes, so collisions still match."""
    p = []
    colours = {(47, 0): RED, (51, 0): GREEN, (55, 0): YELLOW, (59, 0): BLUE, (51, 4): YELLOW, (55, 4): BLUE, (59, 4): RED,
               (55, 8): RED, (59, 8): GREEN, (59, 12): YELLOW}
    top = {47: 0, 51: 4, 55: 8, 59: 12}
    for (x, z), mat in colours.items():
        for y in (28, 32, 36, 40):
            jx, jy = rng.uniform(-.05, .05), rng.uniform(-.05, .05)
            p.append(kit.box("brick", (x + jx, y + jy, z + 1.98), (3.94, 3.94, 3.94), mat, .16, 3))
            for a in (-1, 1):
                for b in (-1, 1):
                    if top[x] != z:
                        continue
                    at = (x + jx + a * .98, y + jy + b * .98, 0)
                    p.append(kit.lathe("stud", [(0, z + 4.52), (.50, z + 4.52), (.60, z + 4.47), (.64, z + 4.38), (.64, z + 3.9)], mat, 24, "Z", at, 50))
                    p.append(kit.lathe("mark", [(.28, z + 4.522), (.30, z + 4.55), (.36, z + 4.55), (.38, z + 4.522)], mat, 20, "Z", at, 50))
    return p


def letter_block(c, word, mat, ink, turn, size=3.3):
    p = [kit.box("block", (0, 0, 0), (size,) * 3, WOOD, .22, 3)]
    h = size / 2
    faces = [Matrix.Rotation(math.pi / 2, 4, "X"), Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X"),
             Matrix.Rotation(-math.pi / 2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X"), Matrix()]
    for k, m in enumerate(faces):
        frame = kit.obj("frame", *plate(size * .80, size * .66, .05), ink, smooth=30)
        me = kit.text_mesh(word, size * .74, 0, .05, .012)
        me.materials.clear()
        me.materials.append(meshio.material(ink))
        t = bpy.data.objects.new("letter", me)
        bpy.context.scene.collection.objects.link(t)
        for o in (frame, t):
            o.data.transform(m @ Matrix.Translation((0, 0, h)))
            p.append(o)
    for o in p:
        o.data.transform(Matrix.Translation(c) @ Matrix.Rotation(turn, 4, "Z"))
    return p


def plate(outer, inner, depth):
    """A raised square picture frame."""
    v, f = [], []
    for s, z in ((outer, 0), (outer * .985, depth), (inner * 1.015, depth), (inner, 0)):
        v += [(-s / 2, -s / 2, z), (s / 2, -s / 2, z), (s / 2, s / 2, z), (-s / 2, s / 2, z)]
    for r in range(3):
        f += [(r * 4 + k, r * 4 + (k + 1) % 4, r * 4 + 4 + (k + 1) % 4, r * 4 + 4 + k) for k in range(4)]
    return v, f


def rocket(c):
    white, red = (.92, .88, .78, .25, .1, 0), (.82, .02, .012, .2, .3, 0)
    p = [kit.lathe("hull", [(0, 1.0), (.75, 1.0), (.95, 1.25), (1.35, 2.6), (1.5, 4.2), (1.38, 5.8), (1.12, 6.9)], white, 40, "Z", c, 60),
         kit.lathe("nose", [(1.12, 6.9), (.86, 7.75), (.5, 8.6), (.16, 9.2), (0, 9.3)], red, 40, "Z", c, 60),
         kit.lathe("tip", [(.09, 9.2), (.09, 9.7), (.17, 9.8), (.17, 9.95), (0, 10.05)], BRASS, 16, "Z", c, 50),
         kit.lathe("nozzle", [(.5, 1.1), (.8, .5), (.72, .5), (.4, 1.0)], (.3, .3, .33, .3, .8, 0), 32, "Z", c, 40)]
    for z in (2.6, 5.8):
        r = 1.36 if z < 3 else 1.385
        p.append(kit.lathe("band", [(r, z - .16), (r + .06, z - .1), (r + .06, z + .1), (r - .01, z + .16)], red, 40, "Z", c, 50))
    for k in range(3):
        a = math.tau * k / 3 + .5
        fin = kit.obj("fin", [(x, y, z) for y in (-.11, .11) for x, z in ((1.0, 3.0), (1.75, 2.3), (2.6, .9), (2.7, 0), (2.2, 0), (1.55, 1.0), (.9, 1.3))],
                      [tuple(range(7)), tuple(range(13, 6, -1)), *[(j, j + 7, (j + 1) % 7 + 7, (j + 1) % 7) for j in range(7)]], red, smooth=0)
        kit.tidy(fin)
        kit.bevel(fin, .07, 2, 40)
        fin.data.transform(Matrix.Translation(c) @ Matrix.Rotation(a, 4, "Z"))
        p.append(fin)
    # Porthole looks back at the start line.
    d = Matrix.Translation(Vector(c) + Vector((0, 0, 4.5))) @ Matrix.Rotation(2.2, 4, "Z")
    for prof, mat in (([(0, 1.62), (.42, 1.58), (.46, 1.5)], (.007, .027, .048, .1, .52, 0)), ([(.42, 1.45), (.44, 1.66), (.52, 1.7), (.62, 1.62), (.66, 1.3)], BRASS)):
        o = kit.lathe("port", prof, mat, 28, "X", smooth=60)
        o.data.transform(d)
        p.append(o)
    return p


def crayon(a, b, mat):
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    r = .5
    paper = tuple(min(1, x * .8 + .08) for x in mat[:3]) + (.75, 0, 0)
    p = [kit.lathe("wax", [(0, 0), (r * .94, 0), (r, .06), (r, L - 1.2), (r * .84, L - 1.15), (r * .32, L - .1), (0, L)], mat, 24, "X", smooth=40),
         kit.lathe("wrap", [(r * 1.0, .5), (r * 1.06, .52), (r * 1.06, L - 1.7), (r, L - 1.68)], paper, 24, "X", smooth=40)]
    p += [kit.lathe("ring", [(r * 1.062, x), (r * 1.075, x + .02), (r * 1.075, x + .16), (r * 1.062, x + .18)], DARK, 24, "X") for x in (.8, 1.1, L - 2.3, L - 2.0)]
    q = (b - a).to_track_quat("X", "Z").to_matrix().to_4x4()
    for o in p:
        o.data.transform(Matrix.Translation(a) @ q)
    return p


def toys(rng):
    p = rocket((10.2, -21.3, 8.5))
    inks = [RED, BLUE, (.02, .3, .12, .4, 0, 0), (.85, .22, .01, .4, 0, 0), RED]
    for k, ch in enumerate("BLITZ"):
        p += letter_block((14 + k * 3.95, 58.35 + rng.uniform(-.1, .1), 1.66), ch, WOOD, inks[k], rng.uniform(-.13, .13))
    p += letter_block((17.9, 58.4, 4.98), "3", WOOD, BLUE, .3)
    waxes = [(.75, .02, .02, .5, 0, 0), (.95, .45, .02, .5, 0, 0), (.02, .35, .14, .5, 0, 0), (.02, .12, .55, .5, 0, 0), (.32, .03, .4, .5, 0, 0)]
    for k, (a, b) in enumerate((((69.9, 40, .53), (69.6, 47.6, .53)), ((68.95, 41.5, .53), (69.1, 49, .53)), ((69.45, 40.4, 1.38), (69.35, 48, 1.38)),
                                ((69.8, 50, .53), (69.0, 57, .53)), ((-69.4, 0, .53), (-69.7, 7.2, .53)))):
        p += crayon(a, b, waxes[k])
    for x, y, r, c in ((-30, -58.6, 1.0, (.02, .35, .5)), (-27.4, -58.9, .8, (.7, .1, .02)), (-32.6, -58.5, .75, (.1, .45, .1)), (-28.6, -57.6, .6, (.6, .3, .02)), (30, 58.8, .9, (.35, .03, .45))):
        p.append(kit.obj("marble", *ball((x, y, r), (r,) * 3, 32, 18), (*c, .06, .35, 0), smooth=180))
    return p


# ---------------------------------------------------------------- track

def ramp(spec):
    """Moulded track piece on the exact curve the physics uses, plus its trestle."""
    x0, y0, yaw, L, W, H = spec
    base = .245 if x0 > 10 else .005
    m = Matrix.Translation((x0, y0, base)) @ Matrix.Rotation(yaw, 4, "Z")
    orange, rail, stripe = (.91, .081, .002, .23, .04, 0), (1, .153, .002, .23, .04, 0), (1, .81, .44, .3, .04, 0)
    white, black = (1, .93, .78, .3, .04, 0), (.02, .012, .01, .3, .04, 0)
    z = lambda x: H * max(0, x / L + .5) ** 2
    xs = np.linspace(-L / 2, L / 2, 49)
    track, frame = [], []

    def sweep(profile, mat, x_range=xs, closed=True):
        v, f, uv = [], [], []
        n = len(profile)
        for x in x_range:
            slope = 2 * H * max(0, x / L + .5) / L
            k = 1 / math.hypot(1, slope)
            for j, (y, h) in enumerate(profile):
                v.append((x - h * slope * k, y, z(x) + h * k))
                uv.append((x / L + .5, y / W + .5))
        for i in range(len(x_range) - 1):
            f += [(i * n + j, i * n + (j + 1) % n, i * n + n + (j + 1) % n, i * n + n + j) for j in range(n if closed else n - 1)]
        if closed:
            f += [tuple(range(n))[::-1], tuple(range((len(x_range) - 1) * n, len(x_range) * n))]
        o = kit.obj("track", v, f, mat, uv, 0)
        kit.shade(o, 40)
        return o

    w = W / 2
    track.append(sweep([(-w, 0), (w, 0), (w, -.24), (w - .12, -.3), (-w + .12, -.3), (-w, -.24)], orange))
    for s in (1, -1):
        lip = [(w - .30, 0), (w - .28, .26), (w - .22, .36), (w - .12, .40), (w + .02, .40), (w + .12, .36), (w + .17, .26), (w + .17, -.28), (w + .06, -.34), (w - .04, -.30)]
        track.append(sweep([(s * y, h) for y, h in lip], rail))
        track.append(sweep([(s * (w * .80 + a), h) for a, h in ((-.07, 0), (-.05, .022), (.05, .022), (.07, 0))], stripe))
    track.append(sweep([(-.05, 0), (-.03, .02), (.03, .02), (.05, 0)], rail))
    # Chevrons point the way up; the launch edge is chequered.
    for c in (-.18, -.02, .14):
        for s in (1, -1):
            v, f = [], []
            for i in range(13):
                t = i / 12
                y = s * t * w * .42
                a = c * L + (1 - t) * 1.25
                v += [(a, y, z(a) + .02), (a + .62, y, z(a + .62) + .02)]
            f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(12)]
            if s < 0:
                f = [q[::-1] for q in f]
            o = kit.obj("chevron", v, f, white, [(q[0] / L + .5, q[1] / W + .5) for q in v], smooth=60)
            track.append(o)
    n = 14
    for r in range(2):
        for k in range(n):
            a, y = L / 2 - .1 - (r + 1) * .5, -w * .78 + k * w * 1.56 / n
            q = [(a, y), (a + .5, y), (a + .5, y + w * 1.56 / n), (a, y + w * 1.56 / n)]
            track.append(kit.obj("check", [(px, py, z(px) + .022) for px, py in q], [(0, 1, 2, 3)], white if (k + r) % 2 else black, [(px / L + .5, py / W + .5) for px, py in q], smooth=0))
    # Cross ribs under the deck and a feathered tongue where cars drive on.
    for x in np.linspace(-L * .22, L / 2 - .2, 9):
        track.append(kit.box("rib", (x, 0, z(x) - .42), (.16, W - .3, .3), orange, .03, 1, (0, -math.atan(2 * H * (x / L + .5) / L), 0)))
    track.append(kit.obj("tongue", [(-L / 2 - .7, -w * .8, .004), (-L / 2, -w * .92, .012), (-L / 2, w * .92, .012), (-L / 2 - .7, w * .8, .004)], [(0, 1, 2, 3)], orange, smooth=0))
    # Trestle: paired posts, feet, cross braces and bolts, in blue toy plastic.
    for u in (.62, .80, .975):
        x = (u - .5) * L
        h = z(x) - .32
        y = w - .75
        for s in (1, -1):
            frame.append(kit.box("post", (x, s * y, h / 2), (.42, .42, h), TRESTLE, .06, 2))
            frame.append(kit.box("foot", (x, s * y, .09), (1.1, 1.1, .18), TRESTLE, .06, 2))
            frame.append(kit.box("cap", (x, s * y, h - .1), (.7, .8, .22), TRESTLE, .05, 2))
            for q in (1, -1):
                frame.append(kit.lathe("bolt", [(0, q * .27), (.09, q * .265), (.12, q * .23), (.12, 0)], CREAM, 16, "X", (x, s * y, h * .5), 50))
        frame.append(kit.box("beam", (x, 0, .32), (.26, 2 * y, .26), TRESTLE, .04, 1))
        if h > 1:
            frame.append(kit.tube("brace", [(x, -y, .4), (x, y, h - .25)], .13, BRACE, 10))
            frame.append(kit.tube("brace", [(x, y, .4), (x, -y, h - .25)], .13, BRACE, 10))
    for s in (1, -1):
        y = s * (w - .75)
        a, b = (.62 - .5) * L, (.975 - .5) * L
        frame.append(kit.tube("side", [(a, y, .5), (b, y, z(b) * .62)], .12, BRACE, 10))
    for o in track + frame:
        o.data.transform(m)
    return track, frame


# ---------------------------------------------------------------- rug

def rug():
    x0, y0, x1, y1, h = RUG
    v, f, uv = [], [], []
    nx, ny = 24, 38
    for i in range(nx + 1):
        for j in range(ny + 1):
            u, w = i / nx, j / ny
            v.append((x0 + (x1 - x0) * u, y0 + (y1 - y0) * w, h))
            uv.append((u, 1 - w))
    f = [(i * (ny + 1) + j, (i + 1) * (ny + 1) + j, (i + 1) * (ny + 1) + j + 1, i * (ny + 1) + j + 1) for i in range(nx) for j in range(ny)]
    p = [kit.obj("pile", v, f, (1, 1, 1, .92, 0, 0, "rug"), uv, 0)]
    # Whipped edge and a fringe on the two short ends.
    edge = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    loop = []
    for a, b in zip(edge, edge[1:] + edge[:1]):
        k = round(math.dist(a, b) / 1.2)
        loop += [(a[0] + (b[0] - a[0]) * t / k, a[1] + (b[1] - a[1]) * t / k, .13) for t in range(k)]
    p.append(kit.tube("whip", loop, .15, (.80, .52, .24, .85, 0, 0), 8, True))
    rng = random.Random(4)
    for y, s in ((y0, -1), (y1, 1)):
        n = 122
        for k in range(n):
            x = x0 + .2 + (x1 - x0 - .4) * k / (n - 1)
            lean, L = rng.uniform(-.22, .22), rng.uniform(1.0, 1.35)
            pts = [(x, y, .13), (x + lean * .2, y + s * .3, .12), (x + lean * .6, y + s * L * .65, .055), (x + lean, y + s * L, .05)]
            p.append(kit.tube("tassel", pts, (.055, .085, .07, .10), (.88, .70, .44, .9, 0, 0), 5))
    return p


def render_rug(raw):
    """Road-map play rug, laid out so the big ramp stands on the finish straight."""
    s = kit.reset()
    x0, y0, x1, y1, _ = RUG
    layer = [0.]

    def fill(points, colour):
        layer[0] += .01
        ob = kit.obj("a", [(*q, layer[0]) for q in points], [tuple(range(len(points)))], (*colour, 1, 0, 0), smooth=0)
        ob.data.materials.clear()
        m = bpy.data.materials.new("c")
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        e, o = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial")
        e.inputs[0].default_value = (*colour, 1)
        t.links.new(e.outputs[0], o.inputs[0])
        ob.data.materials.append(m)

    def band(path, width, colour, closed=True):
        n = len(path)
        L, R = [], []
        for k in range(n):
            a, b = path[k - 1 if closed or k else 0], path[(k + 1) % n if closed or k < n - 1 else k]
            d = math.dist(a, b)
            nx, ny = -(b[1] - a[1]) / d, (b[0] - a[0]) / d
            L.append((path[k][0] + nx * width / 2, path[k][1] + ny * width / 2))
            R.append((path[k][0] - nx * width / 2, path[k][1] - ny * width / 2))
        for k in range(n if closed else n - 1):
            q = (k + 1) % n
            fill([L[k], L[q], R[q], R[k]], colour)
            layer[0] -= .01
        layer[0] += .01

    ink, field, meadow = (.012, .035, .06), (.018, .115, .125), (.035, .19, .13)
    cream, amber, brick, sky, road = (.78, .60, .36), (.80, .33, .05), (.48, .055, .028), (.05, .25, .36), (.055, .06, .075)
    fill([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], ink)
    for inset, c in ((1.0, amber), (1.6, ink), (2.2, cream), (2.6, field)):
        fill(kit.rounded((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 - 2 * inset, y1 - y0 - 2 * inset, 1.6), c)
    for cx, cy, r in ((44, 38, 8), (52, -22, 6), (27, 12, 5.4), (49, 5, 6)):
        fill(kit.circle(cx, cy, r, 40, r * .8), meadow)
    # Circuit: up the ramp straight, round the top, home along the left.
    pts = [(34.2, -19.5), (35, -11), (35, 0), (35, 12), (35, 24), (33.8, 33), (28.5, 38.8), (22.2, 37.6), (19.4, 30.5), (21, 21.5), (19.6, 12), (19, 0), (19, -11), (21.8, -19.4), (28, -22.6)]
    path = []
    n = len(pts)
    for k in range(n):
        a, b, c, d = (np.array(pts[(k + q) % n], float) for q in (-1, 0, 1, 2))
        for t in np.linspace(0, 1, 14, endpoint=False):
            path.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    band(path, 8.4, cream)
    band(path, 7.5, road)
    for k in range(0, len(path), 6):
        band(path[k:k + 4], .42, cream, False)
    for r in range(2):
        for k in range(10):
            fill([(31.3 + k * .74, 9 + r * .8), (32.04 + k * .74, 9 + r * .8), (32.04 + k * .74, 9.8 + r * .8), (31.3 + k * .74, 9.8 + r * .8)], cream if (k + r) % 2 else ink)
    # Village, pond, trees and a sleeping sun.
    fill(kit.circle(26.5, 12, 3.6, 40, 4.6), cream)
    fill(kit.circle(26.5, 12, 3.2, 40, 4.2), sky)
    for a, b in ((25.5, 13.5), (27.4, 11)):
        band([(a - .8, b), (a - .3, b + .25), (a + .3, b), (a + .8, b + .25)], .22, cream, False)
    for hx, hy, c in ((44, -24, brick), (50, -20, amber), (55.5, -25, sky), (45, 5, amber), (52, 9, brick), (54, -2, sky), (27, -8, brick), (26.5, 28, amber)):
        fill([(hx - 1.9, hy - 1.6), (hx + 1.9, hy - 1.6), (hx + 1.9, hy + 1.2), (hx - 1.9, hy + 1.2)], cream)
        fill([(hx - 2.4, hy + 1.0), (hx + 2.4, hy + 1.0), (hx, hy + 3.2)], c)
        fill([(hx - .5, hy - 1.6), (hx + .5, hy - 1.6), (hx + .5, hy), (hx - .5, hy)], c)
    for tx, ty in ((47, -16), (57, -14), (42, -15), (57, 6), (48.5, 0), (42.5, 11), (25, 22), (28.5, 33), (29, 1), (24.5, 2), (55, 42), (43, 42.5), (15.6, 41.5), (28, -13)):
        fill([(tx - .25, ty - 1.4), (tx + .25, ty - 1.4), (tx + .25, ty), (tx - .25, ty)], brick)
        fill(kit.circle(tx, ty + .5, 1.35, 24), (.05, .30, .16))
        fill(kit.circle(tx - .3, ty + .8, .7, 20), (.10, .42, .22))
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    s.collection.objects.link(cam)
    cam.data.type, cam.data.ortho_scale = "ORTHO", y1 - y0
    cam.location = ((x0 + x1) / 2, (y0 + y1) / 2, 50)
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = 1024, round(1024 * (y1 - y0) / (x1 - x0))
    s.cycles.samples = 16
    s.view_settings.view_transform = "Standard"
    s.render.filepath = f"{raw}/rug_art.png"
    bpy.ops.render.render(write_still=True)
    from PIL import Image
    Image.open(f"{raw}/rug_art.png").convert("RGB").save(f"{raw}/rug_Diffuse.webp", quality=88)


# ---------------------------------------------------------------- build and bake

def floor(uvs):
    """Replaces 50k triangles of flat plane; its shading now lives in the light map."""
    x0, y0, x1, y1 = FLOOR
    v = [(x0, y0, -.02), (x1, y0, -.02), (x1, y1, -.02), (x0, y1, -.02)]
    return kit.obj("floor", v, [(0, 1, 2, 3)], (1, .9075, .7227, .45, 0, 0, "wood_floor"), [uvs(q) for q in v], 0)


def model(raw):
    kit.reset()
    src = meshio.read(f"{raw}/Bedroom.src.bin")
    # Recover the planks' uv mapping so the wood grain stays where it was.
    fl = [v for _, tex, v, _ in src if tex == "wood_floor"]
    fl = np.concatenate(fl)
    fl = fl[(fl["n"][:, 2] > .9) & (fl["p"][:, 2] > -.1)]
    A = np.c_[fl["p"][:, :2], np.ones(len(fl))]
    M, res, *_ = np.linalg.lstsq(A, fl["uv"], rcond=None)
    print("floor uv error", np.abs(A @ M - fl["uv"]).max())
    kept = keep_from_source(src)
    rng = random.Random(7)
    track, new = [], []
    for spec in RAMPS:
        t, fr = ramp(spec)
        track += t
        new += fr
    new += bear() + bricks(rng) + toys(rng) + rug() + [floor(lambda q: tuple(np.array([q[0], q[1], 1]) @ M))]
    meshio.write(f"{raw}/new.bin", meshio.from_blender([kit.join("new", new)]))
    meshio.write(f"{raw}/track.bin", meshio.from_blender([kit.join("track", track)]))
    meshio.write(f"{raw}/kept.bin", kept)
    for n in ("kept", "new", "track"):
        print(n, sum(len(c[3]) for c in meshio.read(f"{raw}/{n}.bin")), "triangles", flush=True)


TEXTURE_MEAN = {"wood_table_001": (.22, .10, .05), "painted_plaster_wall": (.75, .75, .72), "rough_linen": (.6, .55, .47), "rug": (.05, .12, .12)}
LIGHTMAP = (1184, 976)


def bake(raw, what):
    """One lighting term into every vertex, and into a floor light map."""
    s = kit.reset()
    s.world = bpy.data.worlds.new("w")
    s.world.light_settings.distance = 14
    white = what != "bounce"
    obs = {}
    for name in ("kept", "new", "track"):
        chunks = [c for c in meshio.read(f"{raw}/{name}.bin") if c[1] != "wood_floor" and c[0][5] != 4]
        if what == "lamp":
            # Bulb and shade glow; as solid meshes they would box the light in.
            for mat, _, v, _ in chunks:
                if mat[5] > 1:
                    v["p"][:, 2] -= 100
        obs[name] = meshio.to_blender(name, chunks)
    x0, y0, x1, y1 = FLOOR
    # Two receivers: the planks, and the rug's top so its pile is lit at its own height.
    fl = kit.obj("fl", [(x0, y0, -.02), (x1, y0, -.02), (x1, y1, -.02), (x0, y1, -.02)], [(0, 1, 2, 3)], (.42, .23, .11, .5, 0, 0), [(0, 0), (1, 0), (1, 1), (0, 1)], 0)
    for m in bpy.data.materials:
        b = m.node_tree.nodes["Principled BSDF"]
        c = (1, 1, 1) if white else m["finish"][:3]
        if not white and m["tex"] in TEXTURE_MEAN:
            c = [a * t for a, t in zip(c, TEXTURE_MEAN[m["tex"]])]
        b.inputs["Base Color"].default_value = (*c, 1)
        b.inputs["Metallic"].default_value = 0
        b.inputs["Roughness"].default_value = 1
        b.inputs["Specular IOR Level"].default_value = 0
        b.inputs["Emission Strength"].default_value = 0

    def point(p, r):
        li = bpy.data.lights.new("l", "POINT")
        li.energy, li.shadow_soft_size = 1, r
        li.use_nodes = True
        t = li.node_tree
        # Constant falloff: the game's shader applies its own distance curve.
        fall = t.nodes.new("ShaderNodeLightFalloff")
        fall.inputs["Strength"].default_value = 100
        em = next(n for n in t.nodes if n.type == "EMISSION")
        t.links.new(fall.outputs["Constant"], em.inputs["Strength"])
        o = bpy.data.objects.new("l", li)
        o.location = p
        s.collection.objects.link(o)

    if what in ("sun", "bounce"):
        o = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        o.data.energy, o.data.angle = math.pi, .022
        o.rotation_euler = SUN.to_track_quat("Z", "Y").to_euler()
        s.collection.objects.link(o)
    if what == "window":
        for x in (-22, -5, 12, 29):
            for z in (20, 34, 48):
                point((x, -56.9, z), 3)
    if what == "lamp":
        point(LAMP_AT, 1.2)

    s.cycles.samples = {"ao": 96, "sun": 32, "window": 48, "lamp": 64, "bounce": 128}[what]
    s.cycles.max_bounces = s.cycles.diffuse_bounces = 4 if what == "bounce" else 0
    s.cycles.sample_clamp_indirect = 6
    s.render.bake.margin = 4
    kind = {"type": "AO"} if what == "ao" else {"type": "DIFFUSE", "pass_filter": {"INDIRECT"} if what == "bounce" else {"DIRECT"}}

    def run(ob):
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(**kind)

    out = {}
    if what != "sun":
        s.render.bake.target = "VERTEX_COLORS"
        for name, ob in obs.items():
            # Old pieces already carry good ao, window and lamp terms.
            if name == "kept" and what != "bounce":
                continue
            a = ob.data.color_attributes.new("bake", "FLOAT_COLOR", "POINT")
            ob.data.color_attributes.active_color = a
            run(ob)
            c = np.empty(len(a.data) * 4, np.float32)
            a.data.foreach_get("color", c)
            out[name] = c.reshape(-1, 4)[:, :3].mean(1)
    s.render.bake.target = "IMAGE_TEXTURES"
    scale = {"sun": 1.5, "bounce": .5}.get(what, 1)
    # The rug hides the planks under it, so sample the light at pile height there.
    r = RUG
    plate = kit.obj("rugtop", [(r[0], r[1], .27), (r[2], r[1], .27), (r[2], r[3], .27), (r[0], r[3], .27)], [(0, 1, 2, 3)], (.05, .12, .12, 1, 0, 0),
                    [((x - x0) / (x1 - x0), (y - y0) / (y1 - y0)) for x, y in ((r[0], r[1]), (r[2], r[1]), (r[2], r[3]), (r[0], r[3]))], 0)
    for key, ob in (("floor", fl), ("rug", plate)):
        plate.hide_render = key == "floor"
        im = bpy.data.images.new(key, round(LIGHTMAP[0] * scale), round(LIGHTMAP[1] * scale), float_buffer=True)
        im.colorspace_settings.name = "Non-Color"
        for m in ob.data.materials:
            t = m.node_tree.nodes.new("ShaderNodeTexImage")
            t.image = im
            m.node_tree.nodes.active = t
        run(ob)
        px = np.empty(im.size[0] * im.size[1] * 4, np.float32)
        im.pixels.foreach_get(px)
        out[key] = px.reshape(im.size[1], im.size[0], 4)[:, :, :3].mean(2)
    np.savez_compressed(f"{raw}/bake_{what}.npz", **out)
    print("baked", what, {k: (float(v.mean().round(4)), float(v.max().round(3))) for k, v in out.items()}, flush=True)


def blur(a, r):
    k = np.exp(-.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2)
    k /= k.sum()
    for ax in (0, 1):
        pad = [(3 * r, 3 * r) if q == ax else (0, 0) for q in (0, 1)]
        a = np.apply_along_axis(lambda x: np.convolve(x, k, "valid"), ax, np.pad(a, pad, "edge"))
    return a


def pack(raw):
    from PIL import Image
    b = {k: np.load(f"{raw}/bake_{k}.npz") for k in ("ao", "window", "lamp", "sun", "bounce")}
    x0, y0, x1, y1 = FLOOR

    def floor_map(k):
        """Composite the rug's own bake over the planks'."""
        f, g = b[k]["floor"].copy(), b[k]["rug"]
        h, w = f.shape
        c = [(RUG[0] - x0) / (x1 - x0) * w, (RUG[1] - y0) / (y1 - y0) * h, (RUG[2] - x0) / (x1 - x0) * w, (RUG[3] - y0) / (y1 - y0) * h]
        c = [round(q) for q in c]
        f[c[1]:c[3], c[0]:c[2]] = g[c[1]:c[3], c[0]:c[2]]
        return f

    # Bakes are in light units; recover cosine x visibility from the brightest open texels.
    # Curtains and glazing bars never let more than about half the window through.
    scale, open_ = {}, {"window": .55, "lamp": 1.}
    for k, at in (("window", WINDOW), ("lamp", LAMP_AT)):
        f = floor_map(k)
        h, w = f.shape
        gx, gy = np.meshgrid(x0 + (np.arange(w) + .5) / w * (x1 - x0), y0 + (np.arange(h) + .5) / h * (y1 - y0))
        cos = at.z / np.sqrt((gx - at.x) ** 2 + (gy - at.y) ** 2 + at.z ** 2)
        scale[k] = open_[k] / np.percentile((f / cos)[f > 0], 99)
    sun = floor_map("sun")
    sun = sun / np.percentile(sun[sun > 0], 95)
    bounce = blur(floor_map("bounce"), 2)
    top = np.percentile(np.concatenate([bounce.ravel(), b["bounce"]["kept"], b["bounce"]["new"]]), 99.5)
    print("scales", scale, "bounce peak", top)
    g8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    # Square roots keep the dark end smooth in 8 bits; the shader squares them back.
    rgb = np.stack([floor_map("ao"), np.sqrt(np.clip(blur(floor_map("window") * scale["window"], 1), 0, 1)), np.sqrt(np.clip(blur(floor_map("lamp") * scale["lamp"], 1), 0, 1))], 2)
    Image.fromarray(g8(rgb)).save(f"{raw}/floor_light.webp", quality=92)
    Image.fromarray(g8(sun)).save(f"{raw}/floor_sun.webp", quality=88)
    Image.fromarray(g8(np.sqrt(np.clip(bounce / top, 0, 1)))).save(f"{raw}/floor_bounce.webp", quality=92)
    done = {}
    for name in ("kept", "new", "track"):
        at, chunks = 0, []
        for mat, tex, v, i in meshio.read(f"{raw}/{name}.bin"):
            if tex != "wood_floor" and mat[5] != 4:
                e = at + len(v)
                if name != "kept":
                    v["c"][:, 0] = g8(b["ao"][name][at:e])
                    v["c"][:, 1] = g8(b["window"][name][at:e] * scale["window"])
                    v["c"][:, 2] = g8(b["lamp"][name][at:e] * scale["lamp"])
                v["c"][:, 3] = g8(np.sqrt(np.clip(b["bounce"][name][at:e] / top, 0, 1)))
                at = e
            else:
                v["c"][:, 3] = 0
            chunks.append((mat, tex, v, i))
        done[name] = chunks
    merged = {}
    for mat, tex, v, i in done["kept"] + done["new"]:
        merged.setdefault((mat, tex), []).append((v, i))
    chunks = []
    for (mat, tex), parts in merged.items():
        base = np.cumsum([0] + [len(p[0]) for p in parts[:-1]])
        chunks.append((mat, tex, np.concatenate([p[0] for p in parts]), np.concatenate([p[1] + q for p, q in zip(parts, base)])))
    meshio.write(f"{raw}/Bedroom.bin", chunks, 3)
    meshio.write(f"{raw}/Track.bin", done["track"])


def look(raw, path):
    kit.reset()
    for n in ("kept", "new", "track"):
        meshio.to_blender(n, [c for c in meshio.read(f"{raw}/{n}.bin") if c[0][5] != 4])
    for k, (eye, at) in {"bear": ((36, -13, 17), (60, -21, 17)), "track": ((6, -14, 8), (32, 0, 1)), "bricks": ((36, 26, 9), (52, 36, 6)),
                         "rocket": ((-2, -8, 9), (11, -21, 8)), "blocks": ((22, 44, 5), (22, 58, 2.5)), "rug": ((36, 9, 88), (36, 8.9, 0))}.items():
        kit.preview(f"{path}/n_{k}.png", eye, at, (720, 405), 12, 35 if k != "rug" else 30, sun=(-.6, .4, .7))


if __name__ == "__main__":
    job, raw, *rest = sys.argv[1:]
    {"model": model, "rug": render_rug, "bake": bake, "pack": pack, "look": look}[job](raw, *rest)
