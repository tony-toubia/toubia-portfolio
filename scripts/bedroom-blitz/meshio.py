"""Read and write Bedroom Blitz's packed mesh format, and move meshes in and out of Blender.

A pack is a run of chunks. Each chunk is a 64 byte header (vertex count, base RGB,
roughness, metalness, glow, 32 byte texture name, index count), then vertices of
36 bytes (position, normal, uv as float32 and an RGBA8 bake), then uint16 indices.
"""
import struct

import numpy as np

VERT = np.dtype([("p", "<f4", 3), ("n", "<f4", 3), ("uv", "<f4", 2), ("c", "u1", 4)])


def read(path):
    raw, at, chunks = open(path, "rb").read(), 0, []
    while at < len(raw):
        count, *mat = struct.unpack_from("<I6f", raw, at)
        name = raw[at + 28:at + 60].split(b"\0")[0].decode()
        indices, = struct.unpack_from("<I", raw, at + 60)
        at += 64
        v = np.frombuffer(raw, VERT, count, at).copy()
        at += count * 36
        i = np.frombuffer(raw, "<u2", indices, at).reshape(-1, 3).astype(np.int32)
        at += indices * 2
        chunks.append((tuple(round(x, 4) for x in mat), name, v, i))
    return chunks


def weld(v, i):
    """Merge identical vertices so shared corners are stored once."""
    u, inv = np.unique(v.view(f"V{VERT.itemsize}").ravel(), return_inverse=True)
    tri = inv.ravel()[i]
    keep = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
    return u.view(VERT), tri[keep]


def write(path, chunks, places=4):
    out = []
    for mat, name, v, i in chunks:
        # Rounding costs nothing visible and lets gzip find repeats.
        v = v.copy()
        v["p"], v["n"], v["uv"] = v["p"].round(places), v["n"].round(2), v["uv"].round(3)
        v["p"] += 0.0
        v["n"] += 0.0
        v, i = weld(v, i)
        # Walk triangles in order and cut whenever 16 bit indices would run out.
        start = 0
        while start < len(i):
            end = min(len(i), start + 60000)
            while True:
                used, inv = np.unique(i[start:end], return_inverse=True)
                if len(used) <= 65535:
                    break
                end = start + (end - start) * 9 // 10
            # Number vertices by first use, which suits the GPU cache and gzip.
            flat = inv.ravel()
            first = np.full(len(used), len(flat))
            np.minimum.at(first, flat, np.arange(len(flat)))
            order = np.argsort(first)
            rank = np.empty_like(order)
            rank[order] = np.arange(len(order))
            head = struct.pack("<I6f", len(used), *mat) + name.encode().ljust(32, b"\0")
            out += [head, struct.pack("<I", len(flat)), v[used[order]].tobytes(),
                    rank[flat].astype("<u2").tobytes()]
            start = end
    open(path, "wb").write(b"".join(out))


def to_blender(name, chunks, normals=True):
    """One mesh object holding the chunks in vertex order, with a material slot per finish."""
    import bpy
    v = np.concatenate([c[2] for c in chunks])
    base = np.cumsum([0] + [len(c[2]) for c in chunks[:-1]])
    tri = np.concatenate([c[3] + b for c, b in zip(chunks, base)])
    me = bpy.data.meshes.new(name)
    me.from_pydata(v["p"], [], tri)
    slots = []
    face = []
    for mat, tex, _, i in chunks:
        if (mat, tex) not in slots:
            slots.append((mat, tex))
        face += [slots.index((mat, tex))] * len(i)
    for mat, tex in slots:
        me.materials.append(material(mat, tex))
    me.polygons.foreach_set("material_index", face)
    uv = me.uv_layers.new(name="uv")
    loops = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", loops)
    uv.data.foreach_set("uv", v["uv"][loops].ravel())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if normals:
        me.normals_split_custom_set_from_vertices(v["n"].astype(np.float64))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def material(mat, tex=""):
    import bpy
    key = f"{tex}|" + ",".join(f"{x:.4g}" for x in mat)
    m = bpy.data.materials.get(key)
    if not m:
        m = bpy.data.materials.new(key)
        m["finish"], m["tex"] = list(mat), tex
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*mat[:3], 1)
        b.inputs["Roughness"].default_value = mat[3]
        b.inputs["Metallic"].default_value = mat[4]
        if mat[5]:
            b.inputs["Emission Color"].default_value = (*mat[:3], 1)
            b.inputs["Emission Strength"].default_value = mat[5]
        m.diffuse_color = (*mat[:3], 1)
        m.metallic, m.roughness = mat[4], mat[3]
    return m


def from_blender(objects, bake="bake"):
    """Evaluated objects to chunks, grouped by finish. Colours come from the bake attribute."""
    import bpy
    groups = {}
    deps = bpy.context.evaluated_depsgraph_get()
    for ob in objects:
        ev = ob.evaluated_get(deps)
        me = ev.to_mesh()
        me.transform(ob.matrix_world)
        if ob.matrix_world.determinant() < 0:
            me.flip_normals()
        me.calc_loop_triangles()
        n = len(me.loops)
        if not n:
            continue
        vi = np.empty(n, np.int32)
        me.loops.foreach_get("vertex_index", vi)
        co = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", co)
        no = np.empty(n * 3, np.float32)
        me.corner_normals.foreach_get("vector", no)
        v = np.zeros(n, VERT)
        v["p"], v["n"] = co.reshape(-1, 3)[vi], no.reshape(-1, 3)
        if me.uv_layers:
            uv = np.empty(n * 2, np.float32)
            me.uv_layers[0].data.foreach_get("uv", uv)
            v["uv"] = uv.reshape(-1, 2)
        v["c"] = 255
        col = me.color_attributes.get(bake)
        if col:
            c = np.empty(len(col.data) * 4, np.float32)
            col.data.foreach_get("color", c)
            c = (c.reshape(-1, 4).clip(0, 1) * 255 + .5).astype(np.uint8)
            v["c"] = c if col.domain == "CORNER" else c[vi]
        t = np.empty(len(me.loop_triangles) * 3, np.int32)
        me.loop_triangles.foreach_get("loops", t)
        m = np.empty(len(me.loop_triangles), np.int32)
        me.loop_triangles.foreach_get("material_index", m)
        t = t.reshape(-1, 3)
        for s in np.unique(m):
            mt = me.materials[s]
            key = (tuple(mt["finish"]), mt["tex"])
            groups.setdefault(key, []).append((v, t[m == s]))
        ev.to_mesh_clear()
    chunks = []
    for (mat, tex), parts in groups.items():
        base = np.cumsum([0] + [len(p[0]) for p in parts[:-1]])
        allv = np.concatenate([p[0] for p in parts])
        tri = np.concatenate([p[1] + b for p, b in zip(parts, base)])
        used, inv = np.unique(tri, return_inverse=True)
        chunks.append((mat, tex, allv[used], inv.reshape(-1, 3)))
    return chunks
