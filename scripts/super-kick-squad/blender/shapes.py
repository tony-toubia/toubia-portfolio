"""Sculpted volumes for the Super Kick Squad characters.

Pure numpy: every part is a soft blend of simple shapes (a signed distance
field) turned into a mesh. build.py finishes them in Blender.

Units and axes are the game's: metres, +Y up, the character faces +Z, feet at
y = 0. Side s = -1 is the character's own right (at -X).
"""
import numpy as np
from skimage.measure import marching_cubes

ARM = 0.75   # bind pose: arms lifted sideways by this angle
LEG = 0.10   # bind pose: legs apart
HEAD = np.array([0, 1.10, 0.012])
SHOULDER = lambda s: np.array([s * 0.166, 0.818, 0.0])
HIP = lambda s: np.array([s * 0.082, 0.47, 0.0])
ARM_DIR = lambda s: np.array([s * np.sin(ARM), -np.cos(ARM), 0.0])
LEG_DIR = lambda s: np.array([s * np.sin(LEG), -np.cos(LEG), 0.0])
EYE = lambda s: HEAD + [s * 0.082, 0.020, 0.122]
EYE_R = 0.074


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def sphere(P, c, r):
    return np.linalg.norm(P - np.asarray(c), axis=-1) - r


def ellipsoid(P, c, r):
    q = (P - np.asarray(c)) / np.asarray(r)
    k0 = np.linalg.norm(q, axis=-1)
    k1 = np.linalg.norm(q / np.asarray(r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def along(P, a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    ab = b - a
    return ((P - a) @ ab) / (ab @ ab)


def capsule(P, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    a, b = np.asarray(a, float), np.asarray(b, float)
    h = np.clip(along(P, a, b), 0, 1)
    return np.linalg.norm(P - a - h[..., None] * (b - a), axis=-1) - (ra + (rb - ra) * h)


def frame(d):
    """Two directions square to d (first one as close to +Z as possible)."""
    d = np.asarray(d, float) / np.linalg.norm(d)
    f = np.array([0, 0, 1.0]) - d * d[2]
    f = f / np.linalg.norm(f) if np.linalg.norm(f) > 0.05 else np.array([1.0, 0, 0])
    return f, np.cross(d, f)


class Field:
    """A distance field on a grid, built up shape by shape."""

    def __init__(self, lo, hi, res):
        self.lo, self.res = np.asarray(lo, float), res
        self.ax = [np.arange(l, h + res, res) for l, h in zip(lo, hi)]
        self.d = np.full([len(a) for a in self.ax], 1.0, np.float32)
        self.m = np.zeros_like(self.d)  # a mask carried along, e.g. root-to-tip of hair

    def window(self, lo=None, hi=None):
        if lo is None:
            sl = tuple(slice(None) for _ in range(3))
        else:
            sl = tuple(slice(max(0, int((l - a[0]) / self.res)), max(0, int((h - a[0]) / self.res) + 2)) for l, h, a in zip(lo, hi, self.ax))
        P = np.stack(np.meshgrid(*[a[s] for a, s in zip(self.ax, sl)], indexing='ij'), -1).astype(np.float32)
        return sl, P

    def add(self, fn, k=0.0, box=None, op='add'):
        pad = k + 0.02
        sl, P = self.window(*((np.asarray(box[0]) - pad, np.asarray(box[1]) + pad) if box else (None, None)))
        if P.size == 0:
            return self
        d = fn(P)
        m = None
        if isinstance(d, tuple):
            d, m = d
        if op == 'add':
            if m is not None:
                self.m[sl] = np.where(d < self.d[sl], m, self.m[sl])
            self.d[sl] = smin(self.d[sl], d, k)
        elif op == 'cut':
            self.d[sl] = smax(self.d[sl], -d, k)
        elif op == 'keep':
            self.d[sl] = smax(self.d[sl], d, k)
        else:
            self.d[sl] += d
        return self

    def strand(self, pts, r, k=0.012, groove=0.0, n=9, flat=1.0, tip=0.8, belly=0.35):
        """A lock of hair along a curve through control points (Bezier)."""
        pts = np.asarray(pts, float)
        t = np.linspace(0, 1, n)[:, None]
        if len(pts) == 3:
            c = (1 - t) ** 2 * pts[0] + 2 * t * (1 - t) * pts[1] + t * t * pts[2]
        else:
            c = (1 - t) ** 3 * pts[0] + 3 * t * (1 - t) ** 2 * pts[1] + 3 * t * t * (1 - t) * pts[2] + t ** 3 * pts[3]

        def fn(P):
            best = np.full(P.shape[:-1], 9.0, np.float32)
            tt = np.zeros_like(best)
            for i in range(n - 1):
                a, b = c[i], c[i + 1]
                h = np.clip(along(P, a, b), 0, 1)
                T = (i + h) / (n - 1)
                v = P - a - h[..., None] * (b - a)
                f, g = frame(b - a)
                x, y = v @ f, v @ g
                rad = r * ((1 - T) ** tip) * (1 + belly * np.sin(np.pi * np.minimum(1, T * 1.3))) + 0.003
                dist = np.sqrt((x / flat) ** 2 + y ** 2 + (v @ ((b - a) / np.linalg.norm(b - a))) ** 2)
                if groove:
                    rad = rad * (1 - groove * (0.5 + 0.5 * np.cos(np.arctan2(y, x) * 6)) * (1 - T))
                d = dist - rad
                q = d < best
                best, tt = np.where(q, d, best), np.where(q, T, tt)
            return best * 0.85, tt
        R = r * 1.5 * max(1, flat)
        return self.add(fn, k, (c.min(0) - R, c.max(0) + R))

    def mesh(self):
        v, f, _, _ = marching_cubes(self.d, 0.0)
        i = np.clip(np.rint(v).astype(int), 0, np.array(self.d.shape) - 1)
        return (v * self.res + self.lo).astype(np.float32), f.astype(np.int32), self.m[i[:, 0], i[:, 1], i[:, 2]]


# ---------------------------------------------------------------- surfaces

def grid_faces(n, m, flip=False):
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij')
    a = (i * m + j).ravel()
    q = np.stack([a, a + m, a + m + 1, a + 1], 1)
    f = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    return f[:, ::-1] if flip else f


def join(items):
    vs, fs, n = [], [], 0
    for v, f in items:
        vs.append(v)
        fs.append(f + n)
        n += len(v)
    return np.concatenate(vs), np.concatenate(fs)


def rope(p, r, closed=False, seg=8):
    """A tube through points p; r may vary along it."""
    n = len(p)
    r = np.broadcast_to(r, n)
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0) if closed else np.gradient(p, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
    side = np.cross(d, [0, 0, 1.0])
    side /= np.linalg.norm(side, axis=1, keepdims=True) + 1e-9
    up = np.cross(side, d)
    a = np.linspace(0, 2 * np.pi, seg)
    v = p[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * side[:, None] + np.sin(a)[None, :, None] * up[:, None])
    if closed:
        v = np.concatenate([v, v[:1]])
    return v.reshape(-1, 3), grid_faces(len(v), seg, True)


# ---------------------------------------------------------------- body

def arm_pt(s, t, side=0.0, fwd=0.0):
    d = ARM_DIR(s)
    out = np.array([d[1], -d[0], 0]) * -s  # away from the body
    return SHOULDER(s) + d * t + out * side + np.array([0, 0, fwd])


def leg_pt(s, t, side=0.0, fwd=0.0):
    d = LEG_DIR(s)
    return HIP(s) + d * t + np.array([-d[1], d[0], 0]) * side + np.array([0, 0, fwd])


def arms(glove=False):
    f = Field([-0.55, 0.42, -0.1], [0.55, 0.92, 0.12], 0.0048)
    for s in (-1, 1):
        b = (np.minimum(arm_pt(s, 0), arm_pt(s, 0.45)) - 0.1, np.maximum(arm_pt(s, 0), arm_pt(s, 0.45)) + 0.1)
        f.add(lambda P: capsule(P, arm_pt(s, 0.02), arm_pt(s, 0.16), 0.047, 0.041), 0, b)
        f.add(lambda P: capsule(P, arm_pt(s, 0.17), arm_pt(s, 0.225), 0.040, 0.044), 0.03, b)
        f.add(lambda P: capsule(P, arm_pt(s, 0.225), arm_pt(s, 0.315), 0.043, 0.032), 0.03, b)
        if not glove:
            hand(f, s, b)
    return f.mesh()


def hand(f, s, b, big=1.0):
    # Palm faces the thigh; the thumb is in front.
    o = 0.318
    p = lambda t, side, fwd: arm_pt(s, o + t * big, side * big, fwd * big)
    f.add(lambda P: capsule(P, p(0.022, 0, 0.012), p(0.026, 0, -0.014), 0.031 * big), 0.022, b)
    f.add(lambda P: capsule(P, p(0.045, 0, 0.014), p(0.045, 0, -0.016), 0.027 * big), 0.02, b)
    for i in range(4):
        z = 0.030 - i * 0.0205
        L = [0.036, 0.042, 0.038, 0.027][i]
        a, m, e = p(0.058, 0.002, z * 0.95), p(0.058 + L * 0.62, -0.002, z * 1.08), p(0.058 + L, -0.016, z * 1.08)
        r = 0.0125 * big
        f.add(lambda P: np.minimum(capsule(P, a, m, r * 1.05, r), capsule(P, m, e, r, r * 0.92)), 0.0075, b)
    a, m, e = p(0.014, -0.004, 0.026), p(0.036, -0.012, 0.052), p(0.058, -0.018, 0.056)
    f.add(lambda P: np.minimum(capsule(P, a, m, 0.0165 * big, 0.0145 * big), capsule(P, m, e, 0.0145 * big, 0.0125 * big)), 0.012, b)


def gloves():
    f = Field([-0.6, 0.36, -0.13], [0.6, 0.8, 0.14], 0.0052)
    for s in (-1, 1):
        b = (np.minimum(arm_pt(s, 0.24), arm_pt(s, 0.52)) - 0.12, np.maximum(arm_pt(s, 0.24), arm_pt(s, 0.52)) + 0.12)
        hand(f, s, b, 1.62)
        f.add(lambda P: capsule(P, arm_pt(s, 0.345), arm_pt(s, 0.40), 0.05, 0.053), 0.02, b)
    return f.mesh()


def tube(rings, res=0.005, pad=0.03):
    """Round bands: (centre a, centre b, radius, bulge) per item, fully soft edges."""
    lo = np.min([np.minimum(a, b) - r for a, b, r, _ in rings], 0) - pad
    hi = np.max([np.maximum(a, b) + r for a, b, r, _ in rings], 0) + pad
    f = Field(lo, hi, res)
    for a, b, r, e in rings:
        a, b = np.asarray(a, float), np.asarray(b, float)
        L = np.linalg.norm(b - a)

        def fn(P):
            h = along(P, a, b)
            ax = np.abs(h - 0.5) * L - (L / 2 - e)
            rad = np.linalg.norm(P - a - h[..., None] * (b - a), axis=-1) - (r - e)
            q = np.maximum(np.stack([ax, rad], -1), 0)
            return np.linalg.norm(q, axis=-1) + np.minimum(np.maximum(ax, rad), 0) - e
        f.add(fn, 0, (np.minimum(a, b) - r, np.maximum(a, b) + r))
    return f.mesh()


def wristbands():
    return tube([(arm_pt(s, 0.262), arm_pt(s, 0.308), 0.045, 0.011) for s in (-1, 1)], 0.0045)


def glove_cuffs():
    return tube([(arm_pt(s, 0.30), arm_pt(s, 0.355), 0.062, 0.012) for s in (-1, 1)], 0.005)


def legs():
    f = Field([-0.2, 0.1, -0.11], [0.2, 0.55, 0.12], 0.005)
    for s in (-1, 1):
        b = ([min(0, s * 0.2), 0.1, -0.1], [max(0, s * 0.2), 0.55, 0.12])
        f.add(lambda P: capsule(P, leg_pt(s, 0.02), leg_pt(s, 0.19), 0.066, 0.050), 0, b)
        f.add(lambda P: sphere(P, leg_pt(s, 0.212, 0, 0.012), 0.047), 0.03, b)
        f.add(lambda P: capsule(P, leg_pt(s, 0.23), leg_pt(s, 0.32), 0.046, 0.044), 0.03, b)
    return f.mesh()


def socks():
    f = Field([-0.2, 0.0, -0.11], [0.2, 0.3, 0.12], 0.0046)
    for s in (-1, 1):
        b = ([min(0, s * 0.2), 0.0, -0.1], [max(0, s * 0.2), 0.3, 0.11])
        f.add(lambda P: capsule(P, leg_pt(s, 0.27), leg_pt(s, 0.31, 0, -0.008), 0.050, 0.058), 0, b)
        f.add(lambda P: capsule(P, leg_pt(s, 0.31, 0, -0.008), leg_pt(s, 0.41), 0.057, 0.045), 0.02, b)

        def cuff(P):  # turned-over top with ribs
            h = along(P, leg_pt(s, 0.238), leg_pt(s, 0.285))
            q = P - leg_pt(s, 0.238) - h[..., None] * (leg_pt(s, 0.285) - leg_pt(s, 0.238))
            a = np.arctan2(q[..., 0], q[..., 2])
            rad = np.linalg.norm(q, axis=-1) - 0.0535 - 0.0016 * np.cos(a * 22)
            ax = np.abs(h - 0.5) * 0.047 - 0.0135
            w = np.maximum(np.stack([ax, rad], -1), 0)
            return np.linalg.norm(w, axis=-1) + np.minimum(np.maximum(ax, rad), 0) - 0.0085
        f.add(cuff, 0.004, b)
    return f.mesh()


def sock_trim():
    return tube([(leg_pt(s, t), leg_pt(s, t + w), r, 0.005) for s in (-1, 1) for t, w, r in ((0.298, 0.018, 0.0605), (0.326, 0.012, 0.0600))], 0.004)


# Foot frame: origin at the ankle, pointing forward, level with the ground.
def ankle(s):
    return leg_pt(s, 0.435) * [1, 0, 1] + [0, 0.045, 0]


def boots():
    f = Field([-0.22, -0.01, -0.11], [0.22, 0.14, 0.2], 0.0042)
    for s in (-1, 1):
        o = ankle(s)
        b = ([min(0, s * 0.22), -0.01, -0.11], [max(0, s * 0.22), 0.14, 0.2])
        f.add(lambda P: ellipsoid(P, o + [0, 0.004, -0.018], [0.053, 0.052, 0.056]), 0, b)         # heel
        f.add(lambda P: ellipsoid(P, o + [s * 0.004, -0.008, 0.088], [0.061, 0.044, 0.069]), 0.05, b)  # toe box
        f.add(lambda P: capsule(P, o + [0, 0.018, 0.0], o + [0, 0.008, 0.06], 0.046, 0.041), 0.03, b)  # instep
        f.add(lambda P: capsule(P, o + [0, 0.03, -0.012], o + [0, 0.056, -0.012], 0.05, 0.052), 0.014, b)  # collar
        f.add(lambda P: capsule(P, o + [0, 0.035, 0.026], o + [0, 0.074, 0.040], 0.021, 0.018), 0.012, b)  # tongue
        f.add(lambda P: capsule(P, o + [0, 0.062, -0.012], o + [0, 0.12, -0.012], 0.0445), 0.004, b, 'cut')
        f.add(lambda P: -(P[..., 1] - 0.014), 0.008, b, 'keep')
        # stitched toe-cap line and side stripes
        f.add(lambda P: 0.0016 * np.exp(-((np.linalg.norm(P - (o + [0, -0.02, 0.15]), axis=-1) - 0.052) / 0.0035) ** 2), 0, b, 'raise')
    return f.mesh()


def boot_marks():
    f = Field([-0.22, 0.0, -0.11], [0.22, 0.14, 0.2], 0.004)
    for s in (-1, 1):
        o = ankle(s)
        for side in (-1, 1):
            for i in range(3):
                z = 0.012 + i * 0.019
                x = 0.051 + i * 0.002
                a, e = o + [side * (x + 0.001), -0.012, z + 0.012], o + [side * (x - 0.013), 0.022, z - 0.004]
                f.add(lambda P: capsule(P, a, e, 0.0062, 0.005), 0, (np.minimum(a, e) - 0.01, np.maximum(a, e) + 0.01))
        for i in range(4):  # laces
            y, z, w = 0.066 - i * 0.0085, 0.040 + i * 0.0135, 0.018 + i * 0.002
            a, e = o + [-w, y - 0.006, z], o + [w, y - 0.006, z + 0.004]
            mid = o + [0, y + 0.003, z + 0.004]
            f.add(lambda P: np.minimum(capsule(P, a, mid, 0.0056), capsule(P, mid, e, 0.0056)), 0, (np.minimum(a, e) - 0.02, np.maximum(a, e) + 0.02))
    return f.mesh()


def soles():
    f = Field([-0.22, -0.03, -0.11], [0.22, 0.05, 0.2], 0.0042)
    for s in (-1, 1):
        o = ankle(s) * [1, 0, 1]
        b = ([min(0, s * 0.22), -0.03, -0.11], [max(0, s * 0.22), 0.05, 0.2])

        def slab(P):
            q = P * [1, 0, 1]
            d2 = smin(capsule(q, o + [0, 0, -0.018], o + [0, 0, 0.01], 0.053, 0.046), sphere(q, o + [s * 0.004, 0, 0.09], 0.063), 0.05)
            h = np.abs(P[..., 1] - 0.013) - 0.0075
            w = np.maximum(np.stack([d2, h], -1), 0)
            return np.linalg.norm(w, axis=-1) + np.minimum(np.maximum(d2, h), 0) - 0.005
        f.add(slab, 0, b)
        for x, z in ((-0.03, -0.045), (0.03, -0.045), (-0.034, 0.075), (0.034, 0.075), (-0.026, 0.12), (0.026, 0.12)):
            c = o + [x, 0, z]
            f.add(lambda P: capsule(P, c + [0, 0.004, 0], c + [0, -0.012, 0], 0.013, 0.0085), 0.006, (c - 0.03, c + 0.03))
    return f.mesh()


# ---------------------------------------------------------------- clothes

def folds(P, seed, scale=1.0):
    """Cloth creases: a few warped waves, sharp on one side."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    a = np.arctan2(x, z)
    w = np.sin(a * 3 + y * 21 * scale + seed) + 0.6 * np.sin(a * 5 - y * 33 * scale + seed * 2.1) + 0.45 * np.sin(a * 2 + y * 47 * scale + seed * 3.7)
    return np.abs(w) ** 1.4 * np.sign(w) * 0.55


def shirt():
    f = Field([-0.38, 0.45, -0.19], [0.38, 0.94, 0.19], 0.0056)
    ys = [0.44, 0.475, 0.51, 0.56, 0.64, 0.74, 0.80, 0.845, 0.875, 0.90, 0.93]
    rs = [0.187, 0.187, 0.183, 0.171, 0.158, 0.163, 0.160, 0.138, 0.108, 0.080, 0.07]

    def torso(P):
        r = np.interp(P[..., 1], ys, rs)
        rz = r * np.interp(P[..., 1], [0.48, 0.62, 0.78, 0.9], [0.80, 0.80, 0.78, 0.86])
        belly = 0.012 * np.exp(-((P[..., 1] - 0.60) / 0.07) ** 2)
        z = P[..., 2] - belly
        q = np.sqrt((P[..., 0] / r) ** 2 + (z / rz) ** 2)
        d = (q - 1) * rz * 0.95
        return smax(d, np.maximum(0.476 - P[..., 1], P[..., 1] - 0.902), 0.012)
    f.add(torso)
    for s in (-1, 1):
        a, e = arm_pt(s, -0.01), arm_pt(s, 0.135)
        b = (np.minimum(a, e) - 0.1, np.maximum(a, e) + 0.1)

        def sleeve(P):
            h = (P - SHOULDER(s)) @ ARM_DIR(s)
            d = capsule(P, a, arm_pt(s, 0.2), 0.062, 0.084)
            return smax(d, h - 0.128, 0.008)
        f.add(sleeve, 0.045, b)
        f.add(lambda P: smax(capsule(P, arm_pt(s, 0.108), arm_pt(s, 0.25), 0.0655, 0.075), 0.112 - (P - SHOULDER(s)) @ ARM_DIR(s), 0.004), 0.004, b, 'cut')

    def crease(P):
        y = P[..., 1]
        low = step(0.70, 0.52, y) * step(0.474, 0.50, y)
        pit = np.exp(-((np.abs(P[..., 0]) - 0.15) / 0.05) ** 2 - ((y - 0.735) / 0.05) ** 2)
        arm = step(0.17, 0.22, np.abs(P[..., 0])) * step(0.66, 0.70, y)
        return folds(P, 1.7) * (0.0030 * low + 0.0042 * pit + 0.0022 * arm + 0.0006)
    f.add(crease, op='raise')

    def hollow(P):  # open hem, so the shirt hangs over the shorts
        q = np.sqrt((P[..., 0] / 0.174) ** 2 + (P[..., 2] / 0.136) ** 2)
        return smax((q - 1) * 0.13, P[..., 1] - 0.50, 0.01)
    f.add(hollow, 0.005, op='cut')
    return f.mesh()


def collar():
    f = Field([-0.12, 0.84, -0.11], [0.12, 0.95, 0.12], 0.004)

    def ring(P):
        c = P - [0, 0.898, 0.006]
        dip = 0.020 * np.exp(-(c[..., 0] / 0.028) ** 2) * (c[..., 2] > 0)
        rad = np.sqrt((c[..., 0] / 1.0) ** 2 + (c[..., 2] / 0.92) ** 2) - 0.077
        return np.sqrt(rad ** 2 + ((c[..., 1] + dip) * 0.72) ** 2) - 0.0115
    f.add(ring)
    return f.mesh()


def sleeve_trim():
    f = Field([-0.38, 0.62, -0.12], [0.38, 0.86, 0.12], 0.0042)
    for s in (-1, 1):
        def ring(P):
            h = (P - SHOULDER(s)) @ ARM_DIR(s)
            q = np.linalg.norm(P - SHOULDER(s) - h[..., None] * ARM_DIR(s), axis=-1)
            return np.sqrt((q - 0.0725) ** 2 + ((h - 0.121) * 0.5) ** 2) - 0.0078
        c = arm_pt(s, 0.12)
        f.add(ring, 0, (c - 0.1, c + 0.1))
    return f.mesh()


def shorts():
    f = Field([-0.24, 0.26, -0.17], [0.24, 0.56, 0.17], 0.0055)
    f.add(lambda P: smax(ellipsoid(P, [0, 0.475, 0], [0.156, 0.10, 0.120]), P[..., 1] - 0.53, 0.01))
    for s in (-1, 1):
        def leg(P):
            h = (P - HIP(s)) @ LEG_DIR(s)
            return smax(capsule(P, leg_pt(s, -0.01), leg_pt(s, 0.2, s * 0.012), 0.084, 0.108), h - 0.142, 0.007)
        b = ([min(0, s * 0.24) - 0.02, 0.26, -0.17], [max(0, s * 0.24) + 0.02, 0.56, 0.17])
        f.add(leg, 0.02, b)
        f.add(lambda P: smax(capsule(P, leg_pt(s, 0.115), leg_pt(s, 0.25, s * 0.012), 0.080, 0.095), 0.118 - (P - HIP(s)) @ LEG_DIR(s), 0.004), 0.004, b, 'cut')
    f.add(lambda P: folds(P, 4.2, 0.8) * 0.0030 * step(0.50, 0.42, P[..., 1]), op='raise')
    return f.mesh()


def shorts_trim():
    f = Field([-0.24, 0.29, -0.15], [0.24, 0.5, 0.15], 0.0044)
    for s in (-1, 1):
        def ring(P):
            h = (P - HIP(s)) @ LEG_DIR(s)
            c = leg_pt(s, 0.135, s * 0.008)
            v = P - c
            q = np.linalg.norm(v - (v @ LEG_DIR(s))[..., None] * LEG_DIR(s), axis=-1)
            return np.sqrt((q - 0.1000) ** 2 + ((h - 0.137) * 0.62) ** 2) - 0.0085
        b = ([min(0, s * 0.24), 0.29, -0.15], [max(0, s * 0.24), 0.5, 0.15])
        f.add(ring, 0, b)
    return f.mesh()


# ---------------------------------------------------------------- head

def head_field(P, grumpy=False, ears=True):
    q = P - HEAD
    d = ellipsoid(q, [0, 0.022, -0.012], [0.214, 0.204, 0.206])
    d = smin(d, ellipsoid(q, [0, -0.075, 0.028], [0.166 if not grumpy else 0.182, 0.125, 0.160]), 0.09)
    for s in (-1, 1):
        d = smin(d, sphere(q, [s * 0.100, -0.070, 0.108], 0.064), 0.05)
    d = smin(d, sphere(q, [0, -0.150, 0.118], 0.045 if not grumpy else 0.056), 0.06)  # chin
    d = smin(d, ellipsoid(q, [0, -0.030, 0.205], [0.029, 0.025, 0.030]), 0.022)       # nose
    if grumpy:
        d = smin(d, capsule(q, [-0.09, 0.078, 0.168], [0.09, 0.078, 0.168], 0.028), 0.03)
    if ears:
        for s in (-1, 1):
            e = ellipsoid(q, [s * 0.218, -0.018, -0.012], [0.027, 0.055, 0.042])
            e = smax(e, -ellipsoid(q, [s * 0.244, -0.016, -0.002], [0.020, 0.036, 0.026]), 0.012)
            d = smin(d, e, 0.018)
    return d


def head(grumpy=False):
    f = Field([-0.27, 0.86, -0.25], [0.27, 1.35, 0.28], 0.0056)
    f.add(lambda P: head_field(P, grumpy))
    f.add(lambda P: capsule(P, [0, 0.86, 0.0], [0, 0.96, 0.0], 0.062, 0.066), 0.035)
    if not grumpy:
        for s in (-1, 1):  # sockets, with a soft lower lid
            c = HEAD + [s * 0.084, 0.024, 0.20]
            f.add(lambda P: ellipsoid(P, c, [0.060, 0.073, 0.052]), 0.014, (c - 0.09, c + 0.09), 'cut')
    return f.mesh()


def face_z(x, y, grumpy=False, lift=0.0):
    """Depth of the face surface at (x, y), measured from the head joint."""
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
    lo, hi = np.full(x.shape, 0.0), np.full(x.shape, 0.3)
    for _ in range(26):
        mid = (lo + hi) / 2
        inside = head_field(np.stack([x, y, mid], -1) + HEAD, grumpy, False) - lift < 0
        lo, hi = np.where(inside, mid, lo), np.where(inside, hi, mid)
    return lo


def lids():
    f = Field([-0.18, 1.02, 0.03], [0.18, 1.22, 0.23], 0.0046)
    for s in (-1, 1):
        c = EYE(s)
        b = (c - 0.09, c + 0.09)
        f.add(lambda P: smax(np.abs(sphere(P, c, EYE_R + 0.0045)) - 0.0042, c[1] - P[..., 1], 0.004), 0, b)
    return f.mesh()


def brows():
    f = Field([-0.17, 1.17, 0.1], [0.17, 1.28, 0.26], 0.004)
    for s in (-1, 1):
        x = np.array([0.036, 0.058, 0.082, 0.106, 0.126]) * s
        y = np.array([0.112, 0.122, 0.126, 0.121, 0.108])
        r = np.array([0.0125, 0.0150, 0.0145, 0.0115, 0.0070])
        pts = np.stack([x, y, face_z(x, y) + 0.004], -1) + HEAD
        for i in range(4):
            f.add(lambda P: capsule(P, pts[i], pts[i + 1], r[i], r[i + 1]), 0.006, (np.minimum(pts[i], pts[i + 1]) - 0.02, np.maximum(pts[i], pts[i + 1]) + 0.02))
    return f.mesh()


def shades():
    f = Field([-0.27, 1.02, -0.03], [0.27, 1.22, 0.28], 0.0046)
    for s in (-1, 1):
        def lens(P):
            q = P - HEAD
            x, y = q[..., 0] * s - 0.088, q[..., 1] - 0.030
            y = y + 0.10 * x
            box = np.maximum(np.stack([np.abs(x) - 0.050, np.abs(y) - 0.022], -1), 0)
            d2 = np.linalg.norm(box, axis=-1) - 0.024
            return smax(d2, np.abs(head_field(P, True, False) - 0.016) - 0.009, 0.006)
        f.add(lens)
        f.add(lambda P: capsule(P, HEAD + [s * 0.150, 0.045, 0.145], HEAD + [s * 0.226, 0.030, 0.0], 0.0095, 0.008), 0.008)
    f.add(lambda P: capsule(P, HEAD + [-0.03, 0.044, 0.226], HEAD + [0.03, 0.044, 0.226], 0.009), 0.008)
    return f.mesh()


def headband():
    f = Field([-0.27, 1.13, -0.27], [0.27, 1.28, 0.26], 0.005)

    def fn(P):
        q = P - HEAD
        y = q[..., 1] - 0.098 - 0.10 * q[..., 2]
        d = head_field(P, False, False)
        a = np.arctan2(q[..., 0], q[..., 2])
        rib = 0.0010 * np.cos(a * 60)
        w = np.maximum(np.stack([np.abs(y) - 0.0175, np.abs(d - 0.017) - 0.008 + rib], -1), 0)
        return np.linalg.norm(w, axis=-1) - 0.008
    f.add(fn)
    return f.mesh()


# ---------------------------------------------------------------- hair

def hairline(P, drop=0.0):
    """Positive where hair grows."""
    q = P - HEAD
    side = np.abs(q[..., 0])
    front = q[..., 1] * 0.86 - q[..., 2] * 0.56 - 0.022 + drop
    return front + 0.22 * np.maximum(0, side - 0.12) * (q[..., 2] > -0.02)


def scalp(f, thick=0.014, drop=0.0, k=0.012):
    f.add(lambda P: smax(head_field(P, False, False) - thick, -hairline(P, drop), 0.02), k)
    return f


def roots(n, drop=0.0, r=0.205):
    out = []
    for i in range(n * 3):
        y = 1 - (i + 0.5) / (n * 3) * 2
        a = i * 2.399963
        p = np.array([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)])
        if y > -0.62 and hairline(HEAD + p * r, drop) > 0.004:
            out.append(p)
    return out


def norm(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def hair_field(res=0.0062, up=0.38, side=0.42):
    return Field(HEAD + [-side, -0.26, -side], HEAD + [side, up, side], res)


def hair_spiky():  # Blaze: a crown of flames
    f = scalp(hair_field(up=0.54, side=0.48))
    rng = np.random.default_rng(4)
    for i, p in enumerate(roots(24)):
        up = max(0, p[1])
        L = 0.15 + 0.13 * up + rng.uniform(-0.015, 0.03)
        a = HEAD + p * 0.165
        out = norm(p + [0, 0.30, -0.10])
        tip = norm(p + [rng.uniform(-0.12, 0.12), 0.95, -0.28])
        f.strand([a, a + out * L * 0.62, a + out * L * 0.62 + tip * L * 0.62], 0.058 + 0.012 * up, 0.020, 0.16, tip=0.85, belly=0.30)
    for x in (-0.105, -0.045, 0.030, 0.095):  # fringe licks
        a = HEAD + [x, 0.155, 0.125]
        f.strand([a, a + [x * 0.25, 0.055, 0.075], a + [x * 0.6 + 0.012, 0.135, 0.062]], 0.043, 0.016, 0.14)
    return f.mesh()


def hair_swept():  # Frosty, the goalie: wind-swept to one side
    f = scalp(hair_field(up=0.46, side=0.50))
    rng = np.random.default_rng(7)
    for i, p in enumerate(roots(26)):
        L = 0.15 + 0.07 * max(0, p[1]) + rng.uniform(-0.01, 0.025)
        a = HEAD + p * 0.170
        out = norm(p + [0.35, 0.25, 0.05])
        tip = norm(p * 0.35 + [1.0, 0.42 + rng.uniform(-0.1, 0.2), -0.15])
        f.strand([a, a + out * L * 0.55, a + out * L * 0.55 + tip * L * 0.85], 0.058, 0.020, 0.18, tip=0.8)
    for i, x in enumerate((-0.12, -0.065, -0.005, 0.055)):  # long fringe
        a = HEAD + [x, 0.165, 0.118]
        f.strand([a, a + [0.035, 0.062, 0.095], a + [0.135, 0.020 + i * 0.012, 0.085]], 0.046, 0.016, 0.18)
    return f.mesh()


def buzz():  # shaved sides under the mohawk
    f = scalp(hair_field(0.0062, 0.26, 0.27), 0.0065, 0.004)
    return f.mesh()


def hair_mohawk():  # Sparky: a lightning crest
    f = hair_field(0.0062, 0.50, 0.36)
    for i in range(10):
        a = 0.80 - i * 0.325
        p = np.array([0, np.cos(a), np.sin(a)])
        L = 0.255 - 0.016 * abs(i - 3.2)
        r = HEAD + p * 0.172
        out = norm(p + [0, 0.12, 0.05])
        tip = norm(p + [0, 0.42, -0.75])
        x = 0.012 * (1 if i % 2 else -1)
        f.strand([r, r + out * L * 0.60 + [x, 0, 0], r + out * L * 0.60 + tip * L * 0.62 - [x, 0, 0]], 0.053, 0.022, 0.16, belly=0.42, tip=0.75)
    f.add(lambda P: smax(head_field(P, False, False) - 0.022, np.abs(P[..., 0]) - 0.040, 0.02), 0.02)
    f.add(lambda P: -(hairline(P) + 0.004), 0.03, op='keep')
    return f.mesh()


def curl(f, c, n, r, w, turns=1.7, k=0.006, spin=0.0):
    """A coiled ringlet sitting on the scalp, facing along n."""
    u, v = frame(n)
    m = 13
    t = np.linspace(0, 1, m)
    a = spin + t * turns * 2 * np.pi
    rad = r * (1 - 0.72 * t)
    pts = c + np.outer(np.cos(a) * rad, u) + np.outer(np.sin(a) * rad, v) + np.outer(t * r * 0.75, n)

    def fn(P):
        d = np.full(P.shape[:-1], 9.0, np.float32)
        m_ = np.zeros_like(d)
        for i in range(m - 1):
            q = capsule(P, pts[i], pts[i + 1], w * (1 - 0.25 * t[i]))
            m_ = np.where(q < d, t[i], m_)
            d = np.minimum(d, q)
        return d, m_
    f.add(fn, k, (pts.min(0) - w * 1.3, pts.max(0) + w * 1.3))


def hair_curly():  # Ziggy: chunky swirls
    f = scalp(hair_field(0.0058, 0.32, 0.34), 0.022)
    for i, p in enumerate(roots(34)):
        curl(f, HEAD + p * [0.226, 0.222, 0.226], norm(p + [0, 0.15, 0]), 0.054, 0.021, 1.6, spin=i * 1.9)
    for i, x in enumerate((-0.115, -0.04, 0.04, 0.115)):
        curl(f, HEAD + [x, 0.150 - abs(x) * 0.25, 0.172 - abs(x) * 0.42], norm([x * 3, 0.35, 1]), 0.046, 0.019, 1.6, spin=i * 2.2)
    return f.mesh()


def hair_afro():  # Boomer: big round cloud of coils
    f = hair_field(0.0066, 0.40, 0.42)
    f.add(lambda P: smax(ellipsoid(P, HEAD + [0, 0.075, -0.035], [0.292, 0.272, 0.272]), -(hairline(P) + 0.022), 0.03))
    f.m[:] = 0.25
    n = 120
    for i in range(n):
        y = 1 - (i + 0.5) / n * 2
        a = i * 2.399963
        p = np.array([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)])
        c = HEAD + [0, 0.075, -0.035] + p * [0.290, 0.270, 0.270]
        if hairline(c, 0.01) > 0.0:
            f.add(lambda P: (sphere(P, c, 0.047 + 0.007 * np.sin(i * 7.3)), np.full(P.shape[:-1], 0.8 if i % 3 else 0.45)), 0.013, (c - 0.06, c + 0.06))
    return f.mesh()


def hair_ponytail():  # Nova: smooth, pulled up, with a side fringe
    f = hair_field(0.0060, 0.32, 0.30)
    knot = HEAD + [0, 0.225, -0.105]

    def cap(P):
        d = smax(head_field(P, False, False) - 0.026, -hairline(P, -0.002), 0.024)
        q = P - knot
        a = np.arctan2(q[..., 0], q[..., 2])
        return d + 0.0030 * np.cos(a * 24), np.full(d.shape, 0.35)  # combed towards the knot
    f.add(cap)
    f.add(lambda P: capsule(P, HEAD + [0, 0.17, -0.075], knot, 0.072, 0.046), 0.05)
    for i in range(6):  # fringe sweeping from one side
        a0 = np.array([-0.055 + i * 0.012, 0.198 - i * 0.004, 0.095])
        end = np.array([0.045 + i * 0.027, 0.112 - i * 0.021, 0])
        end[2] = face_z(end[0], end[1]) + 0.018
        mid = (a0 + end) / 2 + [0.0, 0.052, 0.085]
        f.strand([HEAD + a0, HEAD + mid, HEAD + end], 0.035, 0.012, 0.14, tip=0.55)
    a0, end = np.array([-0.06, 0.195, 0.09]), np.array([-0.165, 0.045, 0])
    end[2] = face_z(end[0], end[1]) + 0.014
    f.strand([HEAD + a0, HEAD + (a0 + end) / 2 + [-0.045, 0.055, 0.06], HEAD + end], 0.036, 0.012, 0.14, tip=0.55)
    for s in (-1, 1):  # loose locks by the ears
        a = HEAD + [s * 0.200, 0.055, 0.055]
        f.strand([a, a + [s * 0.025, -0.055, 0.020], a + [s * 0.000, -0.135, 0.030]], 0.024, 0.012, 0.12, tip=0.6)
    return f.mesh()


TAIL = HEAD + [0, 0.245, -0.120]


def tail():
    f = Field(TAIL + [-0.16, -0.40, -0.30], TAIL + [0.16, 0.16, 0.10], 0.0058)
    for i, (x, w) in enumerate(((0, 0.056), (-0.030, 0.042), (0.030, 0.042), (0.012, 0.040), (-0.012, 0.040))):
        z = -0.02 * (i > 2)
        f.strand([TAIL, TAIL + [x * 1.2, 0.125, -0.100 + z], TAIL + [x * 2.6, 0.030, -0.250 + z], TAIL + [x * 1.4, -0.285 + 0.03 * i, -0.170 + z]], w, 0.016, 0.16, n=12, tip=0.6, belly=0.5)
    return f.mesh()


def hair_tie():
    f = Field(TAIL - 0.09, TAIL + 0.09, 0.004)
    n = norm([0, 0.80, -0.60])

    def fn(P):
        q = P - (TAIL - n * 0.008)
        h = q @ n
        r = np.linalg.norm(q - h[..., None] * n, axis=-1)
        u, v = frame(n)
        a = np.arctan2(q @ u, q @ v)
        return np.sqrt((r - 0.046) ** 2 + h ** 2) - 0.0175 - 0.003 * np.cos(a * 9)
    f.add(fn)
    return f.mesh()


PARTS = {  # name: (function, arguments, triangle budget)
    'arms': (arms, (), 5200), 'arms_long': (arms, (True,), 2000), 'gloves': (gloves, (), 5200), 'glove_cuffs': (glove_cuffs, (), 900),
    'wristbands': (wristbands, (), 900), 'legs': (legs, (), 2200), 'socks': (socks, (), 2400), 'sock_trim': (sock_trim, (), 1000),
    'boots': (boots, (), 3600), 'boot_marks': (boot_marks, (), 1800), 'soles': (soles, (), 1600),
    'shirt': (shirt, (), 7000), 'collar': (collar, (), 1000), 'sleeve_trim': (sleeve_trim, (), 1100),
    'shorts': (shorts, (), 4200), 'shorts_trim': (shorts_trim, (), 1300),
    'head': (head, (), 7000), 'head_grumpy': (head, (True,), 6000), 'lids': (lids, (), 1600), 'brows': (brows, (), 900),
    'shades': (shades, (), 1800), 'headband': (headband, (), 1800),
    'hair_spiky': (hair_spiky, (), 8000), 'hair_swept': (hair_swept, (), 8000), 'hair_mohawk': (hair_mohawk, (), 4500), 'buzz': (buzz, (), 1800),
    'hair_curly': (hair_curly, (), 13000), 'hair_afro': (hair_afro, (), 9500), 'hair_ponytail': (hair_ponytail, (), 7500),
    'tail': (tail, (), 2600), 'hair_tie': (hair_tie, (), 900),
}


# Lighter copies for the goalie and defenders, who are never close to the camera
FAR = {n: 0.26 for n in ('arms', 'arms_long', 'gloves', 'glove_cuffs', 'wristbands', 'legs', 'socks', 'sock_trim', 'boots', 'boot_marks', 'soles', 'shirt', 'collar',
                         'sleeve_trim', 'shorts', 'shorts_trim', 'head', 'head_grumpy', 'lids', 'brows', 'shades', 'hair_spiky', 'hair_swept', 'hair_mohawk', 'hair_curly', 'buzz')}


def make(name):
    fn, args, _ = PARTS[name]
    return name, fn(*args)
