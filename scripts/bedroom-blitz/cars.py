"""Builds Switchback, Boardwalk, Nightfall and the four wheel sets.

    python cars.py <raw dir> [--preview <dir>] [--only Name,...]
"""
import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Matrix, Vector

import kit
import meshio
from kit import AMBER, BRASS, CHROME, CREAM, DARK, GLASS, LAMP, RUBBER, TAIL

FRONT, REAR, RADIUS = 1.03, -1.04, .366


# ---------------------------------------------------------------- body shells

def shell(name, stations, mat, levels=3):
    """Loft half sections (bottom centre to top centre) into a smooth symmetric body."""
    m = len(stations[0][1])
    v, f = [], []
    for x, half in stations:
        for y, z in half:
            v.append((x, y, z))
        for y, z in half[1:-1]:
            v.append((x, -y, z))
    ring = 2 * m - 2
    right = lambda s, j: s * ring + (j if j in (0, m - 1) else m + j - 1)
    left = lambda s, j: s * ring + j
    for s in range(len(stations) - 1):
        for j in range(m - 1):
            f.append((left(s, j), left(s + 1, j), left(s + 1, j + 1), left(s, j + 1)))
            f.append((right(s, j), right(s, j + 1), right(s + 1, j + 1), right(s + 1, j)))
    for s in (0, len(stations) - 1):
        for j in range(m - 1):
            q = [left(s, j), left(s, j + 1), right(s, j + 1), right(s, j)]
            f.append(tuple(dict.fromkeys(q)))
    ob = kit.obj(name, v, f, mat, smooth=0)
    kit.tidy(ob)
    kit.subsurf(ob, levels)
    return kit.shade(ob, 40)


def section(w, low, belt, top, crown=.03, shoulder=.09, tuck=.04, flare=.0):
    """Half section: flat floor, tucked sill, near-upright flank, tight shoulder, crowned lid."""
    return [(0, low), (w * .7, low), (w - tuck - .02, low), (w - tuck, low + .03),
            (w + flare * .5, low + .16), (w + flare, (low + belt) / 2 + .05), (w, belt - .05), (w - .012, belt),
            (w - shoulder, top + .002), (w - shoulder - .07, top + crown * .35), (w * .4, top + crown * .85), (0, top + crown)]


def arches(body, w, r=.43):
    """Cut the wheel wells and line them, so there is dark depth behind each wheel."""
    parts = []
    for x in (FRONT, REAR):
        for s in (1, -1):
            c = kit.lathe("well", [(0, .56 * s), (r, .56 * s), (r, 1.5 * s), (0, 1.5 * s)], DARK, 48, centre=(x, 0, RADIUS))
            kit.cut(body, c)
        for s in (1, -1):
            parts.append(kit.lathe("liner", [(0, .565 * s), (r - .003, .565 * s), (r - .003, (w - .05) * s)], DARK, 40,
                                   centre=(x, 0, RADIUS), arc=(-.35, math.pi + .35)))
    kit.shade(body, 32)
    return parts


def flares(skin, mat, r=.43, out=.075, wide=.1, spread=(-.12, math.pi + .12), lip=.018):
    """Fender pods: a rolled lip over the tyre that closes inboard, so arches taller than the bonnet stay solid."""
    parts = []
    for x in (FRONT, REAR):
        v, f, n = [], [], 44
        for k in range(n + 1):
            a = spread[0] + (spread[1] - spread[0]) * k / n
            c, s = math.cos(a), math.sin(a)
            ease = math.sin(math.pi * min(1, max(0, k / n))) ** .35
            hit = skin.side(x + (r + wide) * c, RADIUS + (r + wide) * s, 0)
            y0 = hit.y if hit else .8
            edge = max(y0, .84) + out * (.45 + .55 * ease)
            for rr, y in ((r - .004, edge - .16), (r - .004, edge - .012), (r + .004, edge), (r + lip, edge + .004),
                          (r + wide * .55, edge - .018), (r + wide * .92, (edge + y0) / 2 - .02), (r + wide, min(y0, .84) - .07),
                          (r + wide * .97, .69), (r + wide * .80, .60), (r + wide * .35, .565), (r - .004, .56)):
                v.append((x + rr * c, y, RADIUS + rr * s))
        for k in range(n):
            for j in range(10):
                f.append((k * 11 + j, k * 11 + 11 + j, k * 11 + 12 + j, k * 11 + 1 + j))
        f += [tuple(range(11)), tuple(range(n * 11 + 10, n * 11 - 1, -1))]
        ob = kit.obj("flare", v, f, mat, smooth=0)
        kit.tidy(ob)
        parts += kit.pair(kit.shade(ob, 50))
        parts += kit.pair(kit.lathe("inboard", [(0, .554), (r + .004, .554)], mat, 40, centre=(x, 0, RADIUS), arc=(0, math.pi)))
    return parts


# ---------------------------------------------------------------- glasshouse

def cabin(paint, base, roof, z0, z1, posts, roofmat=None, crown=.035, bulge=.02, frame=.02, inset=(.06, .06), solid=()):
    """Glass body with a painted cage over it.

    base/roof are (x rear, x front, half width rear, half width front) at belt and gutter.
    posts splits each flank into windows by fraction of its length; solid lists flank
    cells to panel over. Windows are rounded openings in a solid frame.
    """
    def corner(t, k):
        b = [base[i] + (roof[i] - base[i]) * t for i in range(4)]
        return [(b[1], -b[3]), (b[1], b[3]), (b[0], b[2]), (b[0], -b[2])][k % 4]

    def at(face, u, t, lift=0.):
        # face 0 windscreen, 1 left flank, 2 back light, 3 right flank
        (x0, y0), (x1, y1) = corner(t, face), corner(t, face + 1)
        x, y = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u
        nx, ny = (y1 - y0), -(x1 - x0)
        d = math.hypot(nx, ny)
        nx, ny = nx / d, ny / d
        # Curve every pane outward, pinned at the corners so faces still meet.
        b = (bulge if face % 2 else bulge * 3) * 4 * u * (1 - u) + (bulge if face % 2 else 0) * math.sin(math.pi * t) * min(1, 6 * u * (1 - u))
        lean = Vector((nx, ny, .35)).normalized() * lift
        return Vector((x + nx * b, y + ny * b, z0 + (z1 - z0) * t)) + lean

    parts, cells = [], [(0, 0, 1), (2, 0, 1)]
    cuts = [0, *posts, 1]
    cells += [(1, a, b) for a, b in zip(cuts, cuts[1:])]
    # The right flank runs back to front, so mirror its fractions.
    cells += [(3, 1 - b, 1 - a) for a, b in zip(cuts, cuts[1:])]
    v, f = [], []
    gv, gf = [], []
    for face, a, b in cells:
        flank = (cuts.index(a) if face == 1 else cuts.index(1 - b) if 1 - b in cuts else min(range(len(cuts)), key=lambda i: abs(cuts[i] - 1 + b))) if face % 2 else -1
        n = 14
        rim = [(-1 + 2 * k / n, -1) for k in range(n)] + [(1, -1 + 2 * k / n) for k in range(n)] + \
              [(1 - 2 * k / n, 1) for k in range(n)] + [(-1, 1 - 2 * k / n) for k in range(n)]
        wide = (b - a) * math.dist(corner(.5, face), corner(.5, face + 1))
        mu, mt = min(.46, inset[0] / wide), min(.4, inset[1] / (z1 - z0))
        rings = 3
        start = len(v)
        for q in range(rings + 1):
            s = q / rings
            for x, y in rim:
                k = (abs(x) ** 9 + abs(y) ** 9) ** (-1 / 9)
                ix, iy = x * k * (1 - 2 * mu), y * k * (1 - 2 * mt)
                px, py = x + (ix - x) * s, y + (iy - y) * s
                v.append(at(face, a + (b - a) * (px + 1) / 2, (py + 1) / 2))
        c = len(rim)
        for q in range(rings):
            for k in range(c):
                i, j = start + q * c + k, start + q * c + (k + 1) % c
                f.append((i, j, j + c, i + c))
        if flank in solid:
            f.append(tuple(range(start + rings * c, start + (rings + 1) * c)))
        # Glass is one grid per cell, set just under the frame.
        g = len(gv)
        for i in range(13):
            for j in range(9):
                gv.append(at(face, a + (b - a) * i / 12, j / 8, -.012))
        gf += [(g + i * 9 + j, g + i * 9 + 9 + j, g + i * 9 + 10 + j, g + i * 9 + 1 + j) for i in range(12) for j in range(8)]
    cage = kit.obj("cage", v, f, paint, smooth=0)
    kit.tidy(cage, .0015)
    kit.solidify(cage, frame, 1)
    kit.bevel(cage, .006, 2, 50)
    glass = kit.obj("glass", gv, gf, GLASS, smooth=0)
    kit.shade(kit.tidy(glass, .001), 60)
    # Roof skin: follows the gutter outline inward and rises to a crown.
    outline = [at(face, k / 16, 1, .026) for face in range(4) for k in range(16)]
    mid = sum(outline, Vector()) / len(outline)
    v, f, c = [], [], len(outline)
    for grow, drop in ((.985, -.012), (1.0, -.004), (1.0, .012), (.985, .024), (.94, .032), (.8, .04), (.55, .045), (.28, .047)):
        for p in outline:
            q = mid + (p - mid) * grow
            v.append((q.x, q.y, z1 + drop + crown * (1 - grow ** 2) + .004))
    rows = len(v) // c
    for q in range(rows - 1):
        f += [(q * c + k, q * c + (k + 1) % c, q * c + c + (k + 1) % c, q * c + c + k) for k in range(c)]
    f.append(tuple(range((rows - 1) * c, rows * c)))
    f.append(tuple(range(c - 1, -1, -1)))
    lid = kit.obj("roof", v, f, roofmat or paint, smooth=0)
    kit.shade(kit.tidy(lid), 40)
    return [cage, glass, lid]


# ---------------------------------------------------------------- fittings

def lamp(x, y, z, r, mat=LAMP, ring=CHROME, face=1, depth=.05, dome=.3):
    """Domed lens in a bright bezel. uvs span the lens for the shader's fluting."""
    s = face
    lens = [(0, x + s * r * dome), *[(r * math.sin(a), x + s * r * dome * math.cos(a)) for a in (.4, .8, 1.2, math.pi / 2)]]
    out = [kit.lathe("lens", lens, mat, 28, "X", (0, y, z)),
           kit.lathe("bezel", [(r * .97, x - s * .01), (r * 1.0, x + s * .022), (r * 1.09, x + s * .03), (r * 1.2, x + s * .012),
                               (r * 1.24, x - s * depth)], ring, 32, "X", (0, y, z), 50)]
    return out


def mirror_pod(x, y, z, mat):
    a = kit.obj("pod", *ball((x, y + .115, z + .045), (.05, .062, .043), 16, 10), mat, smooth=60)
    b = kit.obj("glassface", *ball((x - .022, y + .115, z + .045), (.034, .051, .034), 14, 8), CHROME, smooth=60)
    c = kit.tube("stalk", [(x, y - .02, z), (x, y + .05, z + .012), (x, y + .09, z + .035)], .012, mat, 8)
    return sum((kit.pair(o) for o in (a, b, c)), [])


def ball(c, r, n=20, m=12):
    v = [(c[0], c[1], c[2] + r[2])]
    for j in range(1, m):
        t = math.pi * j / m
        v += [(c[0] + r[0] * math.sin(t) * math.cos(math.tau * k / n), c[1] + r[1] * math.sin(t) * math.sin(math.tau * k / n),
               c[2] + r[2] * math.cos(t)) for k in range(n)]
    v.append((c[0], c[1], c[2] - r[2]))
    f = [(0, 1 + k, 1 + (k + 1) % n) for k in range(n)]
    for j in range(m - 2):
        a = 1 + j * n
        f += [(a + k, a + n + k, a + n + (k + 1) % n, a + (k + 1) % n) for k in range(n)]
    e = len(v) - 1
    f += [(e, e - n + (k + 1) % n, e - n + k) for k in range(n)]
    return v, f


def pipes(x, ys, z, r=.045, mat=CHROME):
    out = []
    for y in ys:
        out.append(kit.lathe("pipe", [(r * .8, x + .16), (r * .8, x + .012), (r * .86, x), (r, x), (r * 1.04, x + .012), (r, x + .16)],
                             mat, 20, "X", (0, y, z), 50))
        out.append(kit.lathe("bore", [(0, x + .05), (r * .8, x + .05)], DARK, 16, "X", (0, y, z)))
    return out


def louvres(skin, x0, x1, y, w, n, mat=DARK, flip=1):
    out = []
    for k in range(n):
        x = x0 + (x1 - x0) * k / max(1, n - 1)
        h = skin.top(x, y, 0)
        if h:
            out.append(kit.box("louvre", (x, y, h.z + .004), (.032, w, .016), mat, .006, 1, (0, .3 * flip, 0)))
    return out


def number(skin, word, x, z, r, disc, ink):
    out = []
    for s in (1, -1):
        d = skin.decal("side", kit.circle(x, z, r, 40), disc, .004, .05)
        t = skin.text("side", word, (x, z), r * 1.35, ink, .008, flip=s == 1)
        # Text is laid out for the right flank; its left copy is flipped so both read properly.
        if s == -1:
            for o in (d, t):
                o.data.transform(Matrix.Scale(-1, 4, (0, 1, 0)))
                o.data.flip_normals()
        out += [d, t]
    return out


def both(obs):
    return sum((kit.pair(o) for o in obs), [])


def underside(w, x0, x1, z):
    return [kit.box("tray", ((x0 + x1) / 2, 0, z), (x1 - x0, w * 2, .06), DARK, .015),
            *[kit.lathe("axle", [(0, -.72), (.035, -.72), (.035, .72), (0, .72)], CHROME, 12, centre=(x, 0, RADIUS)) for x in (FRONT, REAR)]]


# ---------------------------------------------------------------- cars

def switchback():
    paint = (1, .43, .004, .16, .39, 0)
    white = CREAM
    S = section
    body = shell("body", [
        (-1.60, S(.70, .34, .66, .70, .02)), (-1.595, S(.78, .29, .70, .74, .02)), (-1.55, S(.835, .25, .73, .775, .02)),
        (-1.35, S(.855, .22, .745, .79, .02, flare=.01)), (-.6, S(.86, .2, .75, .80, .02, flare=.012)), (.35, S(.86, .2, .745, .80, .025, flare=.012)),
        (.7, S(.86, .2, .735, .795, .03, flare=.01)), (1.25, S(.85, .22, .70, .765, .03)), (1.50, S(.835, .24, .67, .735, .03)),
        (1.585, S(.81, .27, .65, .71, .025)), (1.61, S(.74, .32, .61, .67, .02))], paint)
    liners = arches(body, .86)
    skin = kit.Skin(body)
    p = [body, *liners, *underside(.72, -1.5, 1.5, .2)]
    p += flares(skin, DARK, out=.12, wide=.13)
    house = cabin(paint, (-1.47, .66, .80, .78), (-1.24, .13, .66, .64), .775, 1.40, (.36, .72), roofmat=paint, inset=(.045, .05))
    p += house
    roof = kit.Skin(house[2])
    # Rally roof: scoop, ribs, rear aerofoil and a light rack.
    p.append(kit.box("scoop", (-.12, 0, 1.485), (.34, .34, .085), DARK, .03, 3, (0, .07, 0)))
    p.append(kit.box("mouth", (.045, 0, 1.488), (.03, .27, .045), RUBBER, .01))
    for y in (-.46, -.3, .3, .46):
        p.append(roof.line("top", [(-1.12, y), (.02, y)], .011, paint))
    wing = kit.box("wing", (-1.42, 0, 1.475), (.27, 1.34, .035), DARK, .015, 3, (0, -.16, 0))
    p += [wing, *kit.pair(kit.box("plate", (-1.42, .68, 1.47), (.3, .025, .13), paint, .01, 2, (0, -.16, 0))),
          *kit.pair(kit.box("strut", (-1.33, .42, 1.43), (.12, .03, .08), DARK, .01))]
    # Face: black panel, twin round lamps, four spots on a bar.
    p.append(kit.box("grille", (1.585, 0, .575), (.07, 1.44, .245), DARK, .03, 3))
    for k in range(6):
        p.append(kit.box("bar", (1.622, 0, .49 + k * .033), (.012, .82, .009), CHROME if k in (0, 5) else DARK, .003, 1))
    p += both(lamp(1.60, .55, .575, .118))
    p += both(lamp(1.605, .745, .565, .045, AMBER, DARK))
    p.append(kit.tube("bar", [(1.60, -.52, .36), (1.70, -.46, .385), (1.70, .46, .385), (1.60, .52, .36)], .02, DARK, 10))
    for y in (-.36, -.12, .12, .36):
        p += lamp(1.715, y, .475, .088, LAMP, DARK, depth=.075)
        p.append(kit.box("bracket", (1.69, y, .405), (.03, .035, .07), DARK, .006))
    p.append(kit.box("bumper", (1.595, 0, .32), (.17, 1.60, .13), DARK, .045, 3))
    p.append(kit.box("skid", (1.55, 0, .235), (.3, .8, .025), CHROME, .01, 2, (0, -.35, 0)))
    p += both([kit.tube("hook", [(1.67, .58, .3), (1.73, .58, .3), (1.745, .58, .335), (1.72, .58, .36), (1.67, .58, .355)], .012, (1, .02, .005, .3, .1, 0), 8)])
    # Tail.
    p.append(kit.box("rearbumper", (-1.585, 0, .33), (.17, 1.62, .14), DARK, .045, 3))
    p += both([kit.box("tail", (-1.60, .64, .60), (.05, .27, .13), TAIL, .02, 3), kit.box("indicator", (-1.60, .465, .60), (.045, .07, .13), AMBER, .015),
               kit.box("tailframe", (-1.588, .585, .60), (.04, .42, .165), DARK, .02)])
    p.append(kit.box("plate", (-1.605, 0, .58), (.02, .44, .11), CREAM, .006))
    p += pipes(-1.72, (.42, .54), .245, .042)
    p += both([kit.box("mudflap", (x - .44, .80, .2), (.018, .24, .23), (.8, .012, .006, .5, 0, 0), .006, 1, (0, .12, 0)) for x in (FRONT, REAR)])
    spare = Vector((-1.62, 0, 1.02))
    p.append(kit.lathe("sparetyre", [(.10, .0), (.15, -.05), (.23, -.065), (.27, -.045), (.28, .0), (.27, .05), (.1, .05)], RUBBER, 36, "X", spare, 40))
    p.append(kit.lathe("sparecap", [(0, -.045), (.09, -.045), (.13, -.03), (.15, -.045), (.165, -.052)], CHROME, 28, "X", spare, 40))
    # Doors, bonnet and livery.
    p += both([skin.line("side", [(.47, .74), (.47, .40), (.40, .27), (-.42, .27), (-.45, .74)], .006),
               skin.line("side", [(-.45, .74), (-.45, .62), (-1.42, .62)], .004)])
    p.append(skin.line("top", [(.70, -.52), (1.47, -.52), (1.47, .52), (.70, .52)], .007))
    p += both([kit.box("handle", (-.33, .872, .715), (.13, .025, .026), DARK, .01)])
    p += both([kit.box("sill", (0, .87, .235), (1.18, .07, .07), DARK, .025, 3)])
    p += both(louvres(skin, .92, 1.16, .38, .30, 5))
    p.append(kit.box("bonnetscoop", (.86, 0, .85), (.26, .26, .05), DARK, .02, 3, (0, .1, 0)))
    for k, c in enumerate((white, (.82, .02, .006, .25, .1, 0), DARK)):
        x = -.40 - k * .10
        p += both([skin.decal("side", [(x, .33), (x + .065, .33), (x + .18, .69), (x + .115, .69)], c, .004)])
    p += number(skin, "27", .17, .50, .165, white, DARK)
    p.append(roof.decal("top", kit.rounded(-.72, 0, .36, .5, .06), white, .004))
    p += mirror_pod(.50, .80, .80, DARK)
    p += both([kit.tube("wiper", [(.665, .08 + k * .36, .80), (.56, .22 + k * .36, .93)], .008, DARK, 5) for k in (0,)])
    p.append(kit.tube("aerial", [(-1.05, .5, 1.44), (-1.22, .52, 1.62)], (.007, .003), DARK, 6))
    return p


def boardwalk():
    paint = (.0026, .50, .355, .17, .36, 0)
    cream = (1, .875, .58, .21, .13, 0)
    wood = (.47, .139, .032, .4, 0, 0)
    S = section
    body = shell("body", [
        (-1.615, S(.72, .38, .72, .76, .01, .05)), (-1.61, S(.79, .33, .78, .83, .01, .05)), (-1.57, S(.835, .29, .81, .87, .01, .05)),
        (-1.3, S(.85, .26, .82, .88, .01, .05, flare=.015)), (-.6, S(.85, .25, .82, .88, .01, .05, flare=.02)), (-.5, S(.85, .25, .82, .885, .015, .06, flare=.02)),
        (.45, S(.85, .25, .82, .89, .02, .07, flare=.02)), (.62, S(.845, .25, .82, .915, .035, .12, flare=.015)), (1.1, S(.83, .27, .80, .92, .055, .17)),
        (1.42, S(.81, .29, .765, .885, .055, .18)), (1.545, S(.785, .32, .72, .835, .045, .17)), (1.585, S(.72, .37, .66, .76, .03, .13))], paint)
    liners = arches(body, .85)
    # The load bed is a real opening, with a plank floor and turned rails.
    kit.cut(body, kit.box("bed", (-1.06, 0, .95), (.94, 1.46, .72), DARK, .03, 2))
    kit.shade(body, 32)
    skin = kit.Skin(body)
    p = [body, *liners, *underside(.72, -1.5, 1.5, .25)]
    p += flares(skin, paint, out=.115, wide=.17, lip=.03)
    p += cabin(paint, (-.56, .60, .775, .745), (-.45, .22, .655, .63), .875, 1.40, (), roofmat=cream, inset=(.06, .055), crown=.05)
    for k in range(9):
        p.append(kit.box("plank", (-1.06, -.64 + k * .16, .605), (.93, .148, .03), wood, .008))
    for k in range(4):
        p.append(kit.box("strip", (-1.06, -.48 + k * .32, .625), (.93, .018, .012), CHROME, .004, 1))
    rail = [(-.60, .78, .885), (-.62, .78, .985), (-1.50, .78, .985), (-1.56, .78, .95), (-1.565, .78, .885)]
    p += both([kit.tube("rail", rail, .021, CHROME, 10), *[kit.tube("post", [(x, .78, .88), (x, .78, .985)], .014, CHROME, 8) for x in (-.9, -1.2)]])
    p += both([kit.box("woodside", (-1.08, .80, .935), (.86, .02, .05), wood, .006)])
    # Two boards ride over the tailgate.
    for y, tint, stripe, roll in ((.24, cream, (.95, .10, .02, .25, 0, 0), .05), (-.27, (.98, .19, .03, .22, 0, 0), cream, -.06)):
        n, v, f = 28, [], []
        for k in range(n + 1):
            u = k / n
            half = .185 * math.sin(math.pi * u) ** .55 * (1 - .22 * u) + .001
            lift = .16 * max(0, u - .62) ** 1.6 + .05 * max(0, .2 - u)
            for yy, zz in ((-1, 0), (-.72, .023), (0, .032), (.72, .023), (1, 0), (.72, -.02), (0, -.028), (-.72, -.02)):
                v.append(((u - .5) * 1.72, yy * half, zz * min(1, half * 14) + lift))
        for k in range(n):
            f += [(k * 8 + j, k * 8 + (j + 1) % 8, k * 8 + 8 + (j + 1) % 8, k * 8 + 8 + j) for j in range(8)]
        b = kit.obj("surfboard", v, f, tint, smooth=0)
        kit.shade(kit.tidy(b, .0015), 60)
        kit.subsurf(b, 1)
        st = kit.Skin(b)
        extra = [st.decal("top", [(-.80, -.018), (.74, -.018), (.74, .018), (-.80, .018)], stripe, .003, .04),
                 *[st.decal("top", [(x, -.2), (x + .05, -.2), (x + .05, .2), (x, .2)], stripe, .0025, .04) for x in (.28, .36)],
                 kit.box("fin", (-.70, 0, -.07), (.09, .008, .06), DARK, .003, 1, (0, .4, 0))]
        # Decal strips wider than the board fall past its edge; trim what missed.
        for e in extra[1:3]:
            kit.edit(e, lambda bm: __import__("bmesh").ops.delete(bm, geom=[q for q in bm.verts if q.co.z == 0 or abs(q.co.y) > .172], context="VERTS"))
        for o in [b, *extra]:
            o.data.transform(Matrix.Translation((-1.06, y, 1.20)) @ kit.rotation((roll, -.36, 0)))
            p.append(o)
    p.append(kit.box("cooler", (-.76, .5, .72), (.24, .36, .2), (.95, .10, .02, .3, 0, 0), .025, 3))
    p.append(kit.box("coolerlid", (-.76, .5, .835), (.26, .38, .045), CREAM, .015, 3))
    # Face.
    p.append(kit.box("mask", (1.565, 0, .575), (.06, .86, .27), DARK, .05, 4))
    p.append(kit.tube("surround", [(1.602, y, z) for y, z in kit.rounded(0, .575, .9, .3, .09)], .02, CHROME, 10, True))
    for k in range(6):
        p.append(kit.box("slat", (1.60, 0, .475 + k * .04), (.024, .83, .016), CHROME, .006, 2))
    p.append(kit.lathe("badge", [(0, 1.64), (.035, 1.638), (.048, 1.628), (.05, 1.60)], BRASS, 24, "X", (0, 0, .575), 50))
    p += both(lamp(1.575, .623, .612, .142, dome=.35, depth=.11))
    p += both(lamp(1.592, .62, .425, .047, AMBER, CHROME))
    for x, s in ((1.70, 1), (-1.71, -1)):
        pts = [(x - s * .22, -.93, .345), (x - s * .07, -.88, .345), (x, -.7, .345), (x + s * .02, 0, .345), (x, .7, .345), (x - s * .07, .88, .345), (x - s * .22, .93, .345)]
        p.append(kit.tube("bumper", pts, [.04, .058, .062, .062, .062, .058, .04], CHROME, 14))
        p += both([kit.box("over", (x + s * .035, .34, .365), (.06, .055, .16), CHROME, .025, 3)])
        p += both([kit.box("iron", (x - s * .09, .5, .35), (.16, .05, .05), DARK, .01)])
    # Tail.
    p += both(lamp(-1.612, .665, .60, .073, TAIL, CHROME, -1))
    p.append(kit.box("gate", (-1.608, 0, .665), (.03, 1.08, .27), cream, .02, 3))
    word = kit.text_mesh("BOARDWALK", .15, .12, .006, .002)
    word.transform(Matrix.Translation((-1.627, 0, .662)) @ Matrix.Rotation(-math.pi / 2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X"))
    word.materials.clear()
    word.materials.append(meshio.material((.70, .03, .008, .25, .1, 0)))
    t = bpy.data.objects.new("script", word)
    bpy.context.scene.collection.objects.link(t)
    p.append(t)
    p.append(kit.box("latch", (-1.64, 0, .815), (.03, .16, .03), CHROME, .01))
    p.append(kit.box("plate", (-1.625, 0, .475), (.02, .34, .1), CREAM, .006))
    p += pipes(-1.70, (.44,), .24, .04)
    # Two tone flank with a chrome divider.
    p += both([skin.decal("side", [(-.50, .53), (.49, .53), (.49, .70), (-.50, .70)], cream, .003)])
    p += both([skin.line("side", [(x0, z), (x1, z)], .010, CHROME) for z in (.525, .705) for x0, x1 in ((-.52, .50),)])
    p += both([skin.line("side", [(.52, .84), (.52, .36), (.46, .30), (-.46, .30), (-.52, .36), (-.52, .84)], .006)])
    p.append(skin.line("top", [(.64, -.52), (1.40, -.50), (1.50, -.40), (1.50, .40), (1.40, .50), (.64, .52)], .006))
    p.append(kit.tube("hood", [skin.top(.72 + k * .08, 0, 0) for k in range(10)], .012, CHROME, 8))
    p += both([kit.box("handle", (-.36, .885, .765), (.13, .028, .024), CHROME, .011, 3), kit.box("step", (0, .86, .275), (1.1, .1, .035), CHROME, .015, 3)])
    p += mirror_pod(.42, .775, .90, CHROME)
    p.append(kit.tube("visor", [(.30, -.60, 1.405), (.36, -.3, 1.41), (.375, 0, 1.412), (.36, .3, 1.41), (.30, .60, 1.405)], .022, cream, 8))
    return p


def nightfall():
    paint = (.20, .016, .80, .14, .42, 0)
    glow = (.293, .867, 1, .15, .13, 3)
    pink = (1, .03, .35, .2, .3, 0)
    S = section
    body = shell("body", [
        (-1.605, S(.76, .34, .62, .66, .01, .07)), (-1.60, S(.83, .29, .67, .71, .012, .07)), (-1.55, S(.885, .25, .70, .745, .015, .08)),
        (-1.2, S(.915, .20, .715, .77, .02, .10, flare=.01)), (-.75, S(.92, .17, .70, .765, .02, .12, flare=.015)), (-.2, S(.90, .16, .62, .70, .02, .14)),
        (.35, S(.895, .16, .60, .665, .03, .15)), (.8, S(.90, .165, .60, .625, .04, .15)), (1.15, S(.90, .175, .56, .555, .045, .17)),
        (1.45, S(.875, .19, .44, .43, .04, .16)), (1.62, S(.82, .205, .335, .33, .025, .13)), (1.70, S(.72, .22, .285, .285, .012, .1))], paint)
    liners = arches(body, .9)
    # Side intakes are cut right into the haunches.
    for s in (1, -1):
        c = kit.box("duct", (-.42, .93 * s, .47), (.42, .22, .2), DARK, .03, 2, (0, .22, s * .22))
        kit.cut(body, c)
    kit.shade(body, 32)
    skin = kit.Skin(body)
    p = [body, *liners, *underside(.78, -1.45, 1.5, .17)]
    p += flares(skin, paint, out=.06, wide=.16, lip=.03)
    p += both([kit.box("ductlining", (-.42, .845, .47), (.36, .02, .15), DARK, .01, 1, (0, .22, .22)),
               *[kit.box("vane", (-.42 + k * .1, .86, .47), (.014, .05, .155), pink if k == -1 else DARK, .004, 1, (0, .22, .22)) for k in (-1, 0, 1)]])
    house = cabin(paint, (-1.05, .90, .60, .67), (-.52, .10, .50, .51), .665, 1.115, (.40,), roofmat=paint, inset=(.035, .04), bulge=.025, crown=.03)
    p += house
    roof = kit.Skin(house[2])
    p.append(roof.decal("top", kit.rounded(-.2, 0, .5, .52, .08), DARK, .003))
    p.append(kit.tube("snorkel", [(-.62, 0, 1.12), (-.40, 0, 1.17), (-.16, 0, 1.185)], (.05, .075, .07), DARK, 14))
    # Engine deck slats stepping down over the back light.
    for k in range(7):
        t = k / 6
        p.append(kit.box("slat", (-.62 - t * .56, 0, 1.085 - t * .30), (.075, 1.02 + t * .06, .018), DARK, .007, 2, (0, -.12, 0)))
    p += both([kit.tube("spine", [(-.54, .52, 1.10), (-1.2, .555, .775)], .018, paint, 10)])
    # Wing on swan neck pylons.
    p.append(kit.box("wing", (-1.52, 0, 1.12), (.34, 1.86, .035), DARK, .016, 3, (0, -.13, 0)))
    p.append(kit.box("gurney", (-1.68, 0, 1.115), (.018, 1.82, .05), pink, .006))
    p += both([kit.box("endplate", (-1.52, .935, 1.09), (.40, .024, .2), paint, .01, 2, (0, -.05, 0)),
               kit.tube("neck", [(-1.38, .42, .74), (-1.46, .42, .95), (-1.44, .42, 1.14), (-1.52, .42, 1.155)], .024, CHROME, 10)])
    # Light blades front and rear.
    for s in (1, -1):
        pts = [skin.top(1.50 - .025 * k, s * (.27 + k * .058), .006) for k in range(7)]
        pts = [q for q in pts if q]
        p.append(kit.tube("blade", pts, .020, glow, 10))
        p.append(kit.tube("bladebed", [q - Vector((.012, 0, .012)) for q in pts], .032, DARK, 10))
        lower = [skin.top(1.585 - .01 * k, s * (.30 + k * .07), .004) for k in range(5)]
        p.append(kit.tube("drl", [q for q in lower if q], .010, glow, 8))
    p.append(kit.box("splitter", (1.60, 0, .175), (.34, 1.72, .03), DARK, .012, 3))
    p += both([kit.box("fin", (1.66, .85, .235), (.24, .02, .11), DARK, .008), kit.box("canard", (1.52, .895, .32), (.2, .07, .014), DARK, .005, 1, (0, -.25, 0))])
    p.append(kit.box("intake", (1.665, 0, .245), (.07, 1.0, .055), RUBBER, .02))
    p.append(kit.box("tailpanel", (-1.592, 0, .555), (.05, 1.56, .19), DARK, .03, 3))
    p.append(kit.box("tailbar", (-1.622, 0, .60), (.022, 1.46, .035), TAIL, .011, 3))
    p += both([kit.box("tailhook", (-1.622, .715, .555), (.022, .035, .12), TAIL, .011, 3)])
    word = kit.text_mesh("NIGHTFALL", .1, .2, .004, .001)
    word.transform(Matrix.Translation((-1.621, 0, .515)) @ Matrix.Rotation(-math.pi / 2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X"))
    word.materials.clear()
    word.materials.append(meshio.material(CHROME))
    t = bpy.data.objects.new("script", word)
    bpy.context.scene.collection.objects.link(t)
    p.append(t)
    p.append(kit.box("diffuser", (-1.55, 0, .25), (.3, 1.4, .1), DARK, .02, 2, (0, .3, 0)))
    p += [kit.box("strake", (-1.60, y, .245), (.28, .018, .13), DARK, .006, 1) for y in (-.6, -.4, -.2, .2, .4, .6)]
    p += pipes(-1.70, (-.075, .075), .335, .055)
    # Shut lines and graphics.
    p += both([skin.line("side", [(.62, .60), (.56, .30), (.45, .23), (-.18, .23), (-.24, .40), (-.16, .62)], .006)])
    p.append(skin.line("top", [(.98, -.52), (1.42, -.50), (1.50, 0), (1.42, .50), (.98, .52)], .006))
    p += both(louvres(skin, 1.0, 1.22, .34, .28, 5, flip=1))
    p += both([skin.decal("side", [(-.12, .285), (.60, .285), (.66, .345), (-.10, .325)], pink, .004)])
    p += both([skin.decal("top", [(.92, .055), (1.60, .03), (1.60, .075), (.92, .135)], pink, .004, .05)])
    p += number(skin, "88", .22, .455, .105, CREAM, DARK)
    p += mirror_pod(.56, .655, .70, paint)
    p += both([kit.box("skirt", (0, .90, .19), (1.15, .06, .05), DARK, .015, 2)])
    return p


# ---------------------------------------------------------------- wheels

def tyre(blocks=0, r=RADIUS, w=.165, wall=None, chunk=.005):
    prof = [(.262, -w * .86), (.285, -w * 1.02), (.315, -w * 1.06), (r - .022, -w * 1.0), (r - .006, -w * .86), (r, -w * .6), (r, w * .6),
            (r - .006, w * .86), (r - .022, w), (.315, w * 1.06), (.285, w * 1.02), (.262, w * .86)]
    p = [kit.lathe("tyre", prof, RUBBER, 56, smooth=50)]
    if wall:
        for s in (1, -1):
            p.append(kit.lathe("wall", [(.281, s * w * 1.0), (.284, s * w * 1.05), (.300, s * w * 1.075), (.314, s * w * 1.09), (.318, s * w * 1.03)], wall, 56, smooth=60))
    for k in range(blocks):
        a = math.tau * k / blocks
        for row, y in enumerate((-.66, 0, .66)):
            b = a + (.5 if row == 1 else 0) * math.tau / blocks
            o = kit.box("block", (0, 0, 0), (math.tau * r / blocks * .66, w * .56, chunk * 2), RUBBER, .003, 1, (0, 0, .3 * (row - 1)))
            o.data.transform(Matrix.Rotation(-b, 4, "Y") @ Matrix.Translation((0, y * w, r - .001 + (0 if row == 1 else -.002))))
            p.append(o)
    # Raised sidewall lettering.
    if not wall:
        for word, at in (("BLITZ", math.pi / 2), ("BLITZ", -math.pi / 2)):
            me = kit.text_mesh(word, .052, .15, .0015)
            for q in me.vertices:
                a, rad = at - q.co.x / .306 * 1.15, .305 + q.co.y
                q.co = (rad * math.cos(a), -(w * 1.055 + q.co.z), rad * math.sin(a))
            me.materials.clear()
            me.materials.append(meshio.material(CREAM))
            o = bpy.data.objects.new("letters", me)
            bpy.context.scene.collection.objects.link(o)
            kit.tidy(o)
            p += kit.pair(o)
    return p


def barrel(mat, w=.165):
    """Rim lip and dish, plus a drilled brake disc deep inside, for both faces."""
    p = []
    for s in (1, -1):
        p.append(kit.lathe("lip", [(.225, s * .02), (.243, s * .06), (.25, s * w * .8), (.262, s * w * .97), (.272, s * w * 1.0), (.274, s * w * .9)], mat, 56, smooth=50))
        p.append(kit.lathe("disc", [(.06, s * .035), (.205, s * .035), (.21, s * .02)], (.35, .36, .38, .3, .8, 0), 40, smooth=40))
    return p


def spokes(n, mat, inner, outer, width, y0, y1, thick=.03, twin=0., r=.01):
    p = []
    for s in (1, -1):
        for k in range(n):
            for off in ((-twin, twin) if twin else (0,)):
                a = math.tau * k / n
                L = outer - inner
                o = kit.box("spoke", (0, 0, 0), (L, thick, width), mat, r, 2)
                for q in o.data.vertices:
                    t = min(1, max(0, q.co.x / L + .5))
                    q.co = (inner + t * L, s * (y0 + (y1 - y0) * t ** 1.5) + q.co.y, q.co.z * (1.25 - .45 * t) + off * (.35 + t))
                o.data.transform(Matrix.Rotation(a, 4, "Y"))
                p.append(o)
    return p


def hub(mat, cap, r=.055, y=.13, nuts=5, nr=.085, nut=CHROME):
    p = []
    for s in (1, -1):
        p.append(kit.lathe("hub", [(0, s * (y + .022)), (r * .7, s * (y + .02)), (r, s * (y + .006)), (r * 1.08, s * (y - .02)), (r * 1.1, s * .04)], cap, 28, smooth=40))
        p.append(kit.lathe("plate", [(r, s * (y - .02)), (nr + .025, s * (y - .025)), (nr + .035, s * (y - .05)), (nr + .035, s * .04)], mat, 32, smooth=40))
        for k in range(nuts):
            a = math.tau * (k + .5) / nuts
            p.append(kit.lathe("nut", [(0, s * (y - .002)), (.009, s * (y - .002)), (.0115, s * (y - .008)), (.0115, s * (y - .03))], nut, 6, "Y",
                               (nr * math.cos(a), 0, nr * math.sin(a)), 20))
    return p


def wheel_scarlet():
    p = tyre(34) + barrel(CHROME) + spokes(10, CHROME, .05, .25, .02, .135, .115, .026) + hub(DARK, BRASS)
    return p


def wheel_switchback():
    white = (.93, .9, .82, .3, .05, 0)
    return tyre(24, chunk=.011) + barrel(white) + spokes(8, white, .07, .252, .062, .075, .13, .03, r=.012) + hub(white, DARK, nuts=5)


def wheel_boardwalk():
    cream = (1, .875, .58, .21, .13, 0)
    p = tyre(30, wall=(.95, .91, .82, .5, 0, 0)) + barrel(CHROME)
    for s in (1, -1):
        p.append(kit.lathe("steel", [(.10, s * .10), (.16, s * .085), (.2, s * .10), (.235, s * .085), (.246, s * .06)], (.0026, .50, .355, .17, .36, 0), 48, smooth=50))
        p.append(kit.lathe("cap", [(0, s * .175), (.03, s * .173), (.04, s * .16), (.075, s * .155), (.115, s * .14), (.14, s * .115), (.146, s * .095)], CHROME, 48, smooth=50))
        p.append(kit.lathe("dot", [(0, s * .180), (.022, s * .178), (.03, s * .171)], (.95, .10, .02, .3, 0, 0), 24, smooth=60))
        for k in range(12):
            a = math.tau * k / 12
            p.append(kit.lathe("slot", [(0, s * .1005), (.011, s * .1005)], DARK, 10, "Y", (.198 * math.cos(a), 0, .198 * math.sin(a))))
    return p


def wheel_nightfall():
    violet = (.20, .016, .80, .14, .42, 0)
    p = tyre(0) + barrel(DARK) + spokes(5, (.28, .29, .33, .22, .85, 0), .05, .252, .024, .10, .142, .028, twin=.028) + hub(DARK, violet, .05, .115)
    for s in (1, -1):
        p.append(kit.lathe("ring", [(.253, s * .158), (.262, s * .168), (.270, s * .170), (.274, s * .163)], (1, .03, .35, .2, .3, 0), 56, smooth=60))
    # Directional slick grooves instead of blocks.
    for y in (-.07, 0, .07):
        p.append(kit.lathe("groove", [(RADIUS + .0008, y - .006), (RADIUS + .0008, y + .006)], (.001, .001, .001, .9, 0, 0), 56))
    return p


CARS = {"Switchback": switchback, "Boardwalk": boardwalk, "Nightfall": nightfall}
WHEELS = {"WheelScarlet": wheel_scarlet, "WheelSwitchback": wheel_switchback, "WheelBoardwalk": wheel_boardwalk, "WheelNightfall": wheel_nightfall}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("raw")
    ap.add_argument("--preview")
    ap.add_argument("--only")
    args = ap.parse_args()
    wanted = args.only.split(",") if args.only else [*WHEELS, "Scarlet", *CARS]
    for name in wanted:
        kit.reset()
        if name in WHEELS:
            ob = kit.join(name, WHEELS[name]())
            kit.bake_ao([ob], distance=.12, samples=32)
            meshio.write(f"{args.raw}/{name}.bin", meshio.from_blender([ob]))
        else:
            if name == "Scarlet":
                # Geometry stays as it is; only occlusion is added. Blender's custom normal
                # setter never returns on this mesh, so leave normals out of the round trip.
                source = meshio.read(f"{args.raw}/Scarlet.src.bin")
                ob = meshio.to_blender(name, source, normals=False)
            else:
                ob = kit.join(name, CARS[name]())
            wheels = []
            for k, (x, y) in enumerate(((FRONT, .87), (FRONT, -.87), (REAR, .87), (REAR, -.87))):
                w = meshio.to_blender("w", meshio.read(f"{args.raw}/Wheel{name}.bin")) if k == 0 else wheels[0].copy()
                if k:
                    bpy.context.scene.collection.objects.link(w)
                w.location = (x, y, RADIUS)
                wheels.append(w)
            kit.bake_ao([ob], distance=.5, samples=48)
            if name == "Scarlet":
                shade = kit.read_bake(ob)
                at = 0
                for _, _, v, _ in source:
                    v["c"] = shade[at:at + len(v)]
                    at += len(v)
                meshio.write(f"{args.raw}/{name}.bin", source)
            else:
                meshio.write(f"{args.raw}/{name}.bin", meshio.from_blender([ob]))
        chunks = meshio.read(f"{args.raw}/{name}.bin")
        print("built", name, sum(len(c[3]) for c in chunks), "triangles,", len(chunks), "chunks", flush=True)
        if args.preview:
            if name in WHEELS:
                kit.preview(f"{args.preview}/{name}.png", (.8, -1.3, .5), (0, 0, 0), (480, 400), 24)
            else:
                kit.box("ground", (0, 0, -.05), (30, 30, .1), (.35, .3, .25, .6, 0, 0), 0)
                kit.preview(f"{args.preview}/{name}_f.png", (4.4, -3.6, 1.9), (0, 0, .55), (900, 560), 24)
                kit.preview(f"{args.preview}/{name}_b.png", (-4.6, 3.0, 2.1), (0, 0, .6), (900, 560), 24, sun=(-.5, .6, .6))


if __name__ == "__main__":
    main()
