"""Stadium props: the crowd, seats, photographers and the trophy.

Same conventions as shapes.py. Each part keeps its own colour in the game, so
one fan is several parts (body, head, face, hair ...).
"""
import numpy as np

from shapes import Field, capsule, ellipsoid, join, smax, smin, sphere, step


def rbox(P, c, half, r):
    q = np.abs(P - np.asarray(c)) - (np.asarray(half) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r


def solid(lo, hi, res, *ops):
    """Each op is a shape, or (shape, blend radius), or (shape, blend radius, 'cut')."""
    f = Field(lo, hi, res)
    for op in ops:
        op = op if isinstance(op, tuple) else (op,)
        fn, k, how = op + (0, 'add')[len(op) - 1:]
        f.add(fn, k, op=how)
    return f.mesh()


HEAD = np.array([0, 0.70, 0.0])


def fan_body():
    return solid([-0.24, 0.02, -0.2], [0.24, 0.62, 0.2], 0.011,
                 lambda P: capsule(P * [1, 1, 1.25], [0, 0.20, 0], [0, 0.46, 0], 0.168, 0.118),
                 (lambda P: capsule(P, [-0.10, 0.475, 0], [0.10, 0.475, 0], 0.062), 0.05),
                 (lambda P: capsule(P, [0, 0.5, 0], [0, 0.58, 0], 0.05), 0.02))


def fan_head():
    return solid([-0.21, 0.5, -0.2], [0.21, 0.9, 0.2], 0.011,
                 lambda P: ellipsoid(P, HEAD, [0.150, 0.142, 0.142]),
                 (lambda P: ellipsoid(P, HEAD + [0, -0.05, 0.02], [0.118, 0.088, 0.112]), 0.05),
                 (lambda P: np.minimum(sphere(P, HEAD + [0.15, -0.01, 0], 0.030), sphere(P, HEAD + [-0.15, -0.01, 0], 0.030)), 0.01),
                 (lambda P: sphere(P, HEAD + [0, -0.018, 0.142], 0.019), 0.01))


def grown(P, t):
    return ellipsoid(P, HEAD, np.array([0.150, 0.142, 0.142]) + t)


LINE = lambda P, a, c: -((P[..., 1] - HEAD[1]) - a * P[..., 2] - c)


def hair_short():
    f = Field([-0.24, 0.5, -0.24], [0.24, 0.96, 0.24], 0.011)
    f.add(lambda P: smax(grown(P, 0.018), LINE(P, 0.65, -0.005), 0.02))
    for i in range(9):
        a = i * 0.7
        c = HEAD + [np.sin(a) * 0.085, 0.125, np.cos(a) * 0.075]
        f.add(lambda P: capsule(P, c, c + [np.sin(a) * 0.05 + 0.02, 0.05, np.cos(a) * 0.05], 0.040, 0.012), 0.02)
    return f.mesh()


def hair_long():
    return solid([-0.24, 0.4, -0.24], [0.24, 0.92, 0.24], 0.011,
                 lambda P: smax(grown(P, 0.024), LINE(P, 0.75, 0.0), 0.02),
                 (lambda P: capsule(P, [-0.13, 0.70, -0.045], [-0.135, 0.50, -0.02], 0.052, 0.036), 0.03),
                 (lambda P: capsule(P, [0.13, 0.70, -0.045], [0.135, 0.50, -0.02], 0.052, 0.036), 0.03),
                 (lambda P: capsule(P, [0, 0.70, -0.10], [0, 0.50, -0.09], 0.08, 0.06), 0.05))


def beanie():
    return solid([-0.24, 0.6, -0.24], [0.24, 1.02, 0.24], 0.011,
                 lambda P: smax(grown(P, 0.026), -(P[..., 1] - 0.745), 0.01),
                 (lambda P: np.sqrt((np.sqrt((P[..., 0] / 1.05) ** 2 + P[..., 2] ** 2) - 0.150) ** 2 + ((P[..., 1] - 0.755) * 0.6) ** 2) - 0.022, 0.004),
                 (lambda P: sphere(P, [0, 0.905, 0], 0.048) + 0.004 * np.sin(P[..., 0] * 160) * np.sin(P[..., 1] * 160) * np.sin(P[..., 2] * 160), 0.004))


def cap():
    return solid([-0.24, 0.6, -0.24], [0.24, 0.95, 0.34], 0.011,
                 lambda P: smax(grown(P, 0.020), -(P[..., 1] - 0.750), 0.01),
                 (lambda P: smax(np.abs(P[..., 1] - 0.762 + 0.9 * P[..., 0] ** 2 + (P[..., 2] - 0.14) * 0.18) - 0.010, np.sqrt((P[..., 0] / 0.115) ** 2 + ((P[..., 2] - 0.12) / 0.155) ** 2) * 0.12 - 0.12, 0.008), 0.004),
                 (lambda P: sphere(P, [0, 0.866, 0], 0.014), 0.004))


def scarf():
    return solid([-0.22, 0.25, -0.2], [0.22, 0.66, 0.22], 0.010,
                 lambda P: np.sqrt((np.sqrt(P[..., 0] ** 2 + (P[..., 2] * 1.05) ** 2) - 0.088) ** 2 + ((P[..., 1] - 0.535) * 0.72) ** 2) - 0.036,
                 (lambda P: rbox(P, [0.062, 0.415, 0.142 - 0.0], [0.040, 0.115, 0.018], 0.014), 0.012))


def fan_arm():
    """Points straight up from the shoulder at the origin."""
    return solid([-0.09, -0.07, -0.09], [0.09, 0.36, 0.09], 0.010,
                 lambda P: capsule(P, [0, 0, 0], [0, 0.20, 0], 0.050, 0.044))


def fan_hand():
    return solid([-0.09, 0.14, -0.09], [0.10, 0.42, 0.09], 0.009,
                 lambda P: capsule(P, [0, 0.19, 0], [0, 0.26, 0], 0.034, 0.030),
                 (lambda P: ellipsoid(P, [0, 0.30, 0], [0.044, 0.048, 0.030]), 0.015),
                 (lambda P: capsule(P, [0.03, 0.285, 0.005], [0.062, 0.315, 0.01], 0.016, 0.013), 0.008))


def foam_finger():
    return solid([-0.16, 0.2, -0.08], [0.16, 0.72, 0.08], 0.011,
                 lambda P: rbox(P, [0, 0.36, 0], [0.105, 0.10, 0.042], 0.038),
                 (lambda P: capsule(P * [1, 1, 1.15], [-0.045, 0.42, 0], [-0.045, 0.62, 0], 0.046, 0.042), 0.02),
                 (lambda P: capsule(P, [0.085, 0.34, 0.01], [0.125, 0.41, 0.01], 0.030, 0.026), 0.015))


# A photographer kneeling behind a long lens, facing +Z
def photo_body():
    return solid([-0.36, -0.02, -0.36], [0.36, 0.95, 0.5], 0.012,
                 lambda P: capsule(P * [1, 1, 1.15], [0, 0.34, -0.03], [0, 0.66, 0.03], 0.165, 0.125),
                 *[(lambda P, s=s: smin(capsule(P, [s * 0.15, 0.70, 0.03], [s * 0.24, 0.62, 0.17], 0.060, 0.050), capsule(P, [s * 0.24, 0.62, 0.17], [s * 0.10, 0.79, 0.27], 0.050, 0.042), 0.02), 0.03) for s in (-1, 1)])


def photo_legs():
    return solid([-0.36, -0.02, -0.40], [0.36, 0.5, 0.42], 0.012,
                 lambda P: smin(capsule(P, [-0.09, 0.27, -0.02], [-0.13, 0.30, 0.25], 0.088, 0.074), capsule(P, [-0.13, 0.30, 0.25], [-0.13, 0.07, 0.24], 0.068, 0.055), 0.03),
                 (lambda P: smin(capsule(P, [0.09, 0.27, -0.02], [0.13, 0.08, 0.16], 0.088, 0.070), capsule(P, [0.13, 0.08, 0.16], [0.13, 0.06, -0.20], 0.064, 0.050), 0.03), 0.04),
                 (lambda P: np.minimum(ellipsoid(P, [-0.13, 0.045, 0.29], [0.06, 0.05, 0.10]), ellipsoid(P, [0.13, 0.05, -0.27], [0.055, 0.05, 0.08])), 0.02))


def photo_head():
    c = np.array([0, 0.91, 0.045])
    return solid([-0.24, 0.7, -0.2], [0.24, 1.12, 0.3], 0.011,
                 lambda P: ellipsoid(P, c, [0.150, 0.142, 0.142]),
                 (lambda P: np.minimum(sphere(P, c + [0.15, -0.01, 0], 0.030), sphere(P, c + [-0.15, -0.01, 0], 0.030)), 0.01),
                 *[(lambda P, s=s: ellipsoid(P, [s * 0.10, 0.80, 0.29], [0.045, 0.042, 0.045]), 0.0) for s in (-1, 1)])


def photo_camera():
    y = 0.885
    return solid([-0.2, 0.7, 0.12], [0.2, 1.05, 0.86], 0.0105,
                 lambda P: rbox(P, [0, y, 0.255], [0.105, 0.070, 0.050], 0.018),
                 (lambda P: rbox(P, [0, y + 0.075, 0.255], [0.040, 0.028, 0.040], 0.014), 0.012),
                 (lambda P: smax(capsule(P, [0, y, 0.2], [0, y, 0.9], 0.058), P[..., 2] - 0.60, 0.006), 0.006),
                 (lambda P: smax(capsule(P, [0, y, 0.5], [0, y, 0.95], 0.074), np.maximum(P[..., 2] - 0.72, 0.60 - P[..., 2]), 0.008), 0.004),
                 (lambda P: smax(capsule(P, [0, y, 0.6], [0, y, 0.95], 0.060), 0.69 - P[..., 2], 0.004), 0.004, 'cut'),
                 *[(lambda P, z=z: np.sqrt((np.linalg.norm(P[..., :2] - [0, y], axis=-1) - 0.058) ** 2 + (P[..., 2] - z) ** 2) - 0.0085, 0.003) for z in (0.36, 0.40, 0.52)])


def trophy():
    ys = [0.0, 0.035, 0.05, 0.075, 0.11, 0.20, 0.235, 0.26, 0.30, 0.38, 0.47, 0.56, 0.62, 0.64]
    rs = [0.150, 0.150, 0.128, 0.105, 0.050, 0.030, 0.046, 0.036, 0.085, 0.152, 0.186, 0.200, 0.214, 0.222]
    f = Field([-0.42, -0.02, -0.28], [0.42, 0.72, 0.28], 0.0055)

    def cup(P):
        r = np.linalg.norm(P[..., [0, 2]], axis=-1)
        a = np.arctan2(P[..., 0], P[..., 2])
        flute = 0.0075 * np.abs(np.cos(a * 10)) * step(0.27, 0.32, P[..., 1]) * step(0.47, 0.40, P[..., 1])
        d = (r - np.interp(P[..., 1], ys, rs) + flute) * 0.72
        return smax(d, np.maximum(-P[..., 1], P[..., 1] - 0.64), 0.008)
    f.add(cup)
    for y, r, w in ((0.045, 0.142, 0.012), (0.225, 0.048, 0.014), (0.487, 0.190, 0.009), (0.635, 0.218, 0.013)):
        f.add(lambda P: np.sqrt((np.linalg.norm(P[..., [0, 2]], axis=-1) - r) ** 2 + (P[..., 1] - y) ** 2) - w, 0.006)
    f.add(lambda P: smax(ellipsoid(P, [0, 0.66, 0], [0.192, 0.22, 0.192]), 0.50 - P[..., 1], 0.01), 0.006, op='cut')
    for s in (-1, 1):  # scrolled handles
        t = np.linspace(0, 1, 26)
        ang = -1.15 + t * 3.6
        rad = 0.105 * (1 + 0.10 * np.sin(t * np.pi))
        p = np.stack([s * (0.215 + np.cos(ang) * rad), 0.465 + np.sin(ang) * rad * 1.15, 0 * t], -1)

        def handle(P):
            d = np.full(P.shape[:-1], 9.0)
            for i in range(25):
                d = np.minimum(d, capsule(P, p[i], p[i + 1], 0.0165 - 0.004 * abs(t[i] - 0.5)))
            return d
        f.add(handle, 0.012, (p.min(0) - 0.03, p.max(0) + 0.03))
        f.add(lambda P: sphere(P, p[-1], 0.024), 0.008, (p[-1] - 0.04, p[-1] + 0.04))

    def star(P):  # raised badge on the front
        x, y = P[..., 0], P[..., 1] - 0.555
        a = np.arctan2(x, y)
        k = np.abs(((a / (2 * np.pi) * 5) % 1) - 0.5) * 2
        d2 = np.hypot(x, y) - (0.026 + 0.034 * k ** 1.4)
        depth = np.linalg.norm(P[..., [0, 2]], axis=-1) - np.interp(P[..., 1], ys, rs)
        return np.where(P[..., 2] > 0, smax(d2 * 0.6, np.abs(depth) - 0.012, 0.006), 1)
    f.add(star, 0.003)
    return f.mesh()


def plinth():
    return solid([-0.32, -0.30, -0.32], [0.32, 0.03, 0.32], 0.0085,
                 lambda P: smax(np.linalg.norm(P[..., [0, 2]], axis=-1) - 0.205, np.abs(P[..., 1] + 0.125) - 0.125, 0.008),
                 (lambda P: smax(np.linalg.norm(P[..., [0, 2]], axis=-1) - 0.255, np.abs(P[..., 1] + 0.215) - 0.035, 0.014), 0.004),
                 (lambda P: smax(np.linalg.norm(P[..., [0, 2]], axis=-1) - 0.225, np.abs(P[..., 1] + 0.018) - 0.016, 0.010), 0.004))


def seat():
    return solid([-0.26, -0.02, -0.3], [0.26, 0.52, 0.2], 0.011,
                 lambda P: rbox(P, [0, 0.19, -0.03], [0.21, 0.026, 0.17], 0.024),
                 (lambda P: rbox(P @ np.array([[1, 0, 0], [0, 0.98, 0.17], [0, -0.17, 0.98]]).T, [0, 0.32, -0.245], [0.21, 0.145, 0.024], 0.022), 0.05),
                 (lambda P: rbox(P, [0, 0.09, -0.05], [0.035, 0.09, 0.05], 0.01), 0.01))


# name: (function, triangle budget)
PARTS = {f'prop_{fn.__name__}': (fn, n) for fn, n in (
    (fan_body, 60), (fan_head, 90), (hair_short, 80), (hair_long, 70), (beanie, 80), (cap, 74), (scarf, 60), (fan_arm, 16), (fan_hand, 28), (foam_finger, 60),
    (photo_body, 900), (photo_legs, 700), (photo_head, 600), (photo_camera, 1200), (trophy, 14000), (plinth, 1500), (seat, 40))}


# Even lighter copies for fans further away
FAR = {f'prop_{n}': 0.5 for n in ('fan_body', 'fan_head', 'hair_short', 'hair_long', 'beanie', 'cap', 'fan_arm')}


def make(name):
    return name, PARTS[name][0]()


def surfaces():
    """Thin things that are easier to draw than to sculpt."""
    def blob(c, rx, ry, n=9, tilt=0.0):
        a = np.linspace(0, 2 * np.pi, n)
        rim = np.stack([np.cos(a) * rx, np.sin(a) * ry, np.zeros(n)], -1)
        v = np.concatenate([[[0, 0, 0.004]], rim]) + c
        i = np.arange(1, n)
        return v, np.stack([np.zeros(n - 1, int), i, i + 1], 1)
    face = [blob(HEAD + [s * 0.055, 0.018, 0.139], 0.017, 0.025) for s in (-1, 1)]
    a = np.linspace(np.pi, 2 * np.pi, 8)
    m = np.concatenate([[[0, 0, 0.004]], np.stack([np.cos(a) * 0.045, np.sin(a) * 0.042, 0 * a], -1)]) + HEAD + [0, -0.045, 0.140]
    i = np.arange(1, 8)
    face.append((m, np.stack([0 * i, i, i + 1], 1)))
    yield 'prop_fan_face', join(face)


FAN = ['prop_fan_body', 'prop_fan_head', 'prop_scarf']
GROUPS = [
    (FAN, [*FAN, 'prop_hair_short']), *[([h], ['prop_fan_head', 'prop_fan_body']) for h in ('prop_hair_short', 'prop_hair_long', 'prop_beanie', 'prop_cap')],
    (['prop_foam_finger'], []), (['prop_photo_body', 'prop_photo_legs', 'prop_photo_head', 'prop_photo_camera'],) * 2,
    (['prop_trophy', 'prop_plinth'],) * 2, (['prop_seat'],) * 2,
]
