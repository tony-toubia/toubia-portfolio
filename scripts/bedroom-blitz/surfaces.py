"""Makes the sky behind the window and the tiling detail maps for untextured materials.

    python surfaces.py <raw dir> <sunny_vondelpark_4k.hdr>

The panorama is https://polyhaven.com/a/sunny_vondelpark (CC0).
"""
import math
import sys

import bpy
import numpy as np
from PIL import Image

SUN_AZIMUTH = math.degrees(math.atan2(.42, .87))   # of the game's sunlight, from the window's -Y
SKY_LOW, SKY_HIGH, SKY_LIFT = -25, 75, 12          # degrees covered, and how far the horizon is raised
SKY_PEAK = 16                                      # game.js decodes texel^2 * 16


def sky(raw, path):
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)[::-1, :, :3]
    luma = a.mean(2)
    top = luma[:h * 6 // 10]
    y, x = np.unravel_index(np.argmax(sum(np.roll(top, s, 1) for s in range(-6, 7))), top.shape)
    # Looking out of the window, +X is on the left, so the sun belongs left of centre.
    centre = x + SUN_AZIMUTH / 360 * w
    cols = (centre + np.linspace(-.25, .25, 1536, endpoint=False) * w).astype(int) % w
    el = np.linspace(SKY_HIGH, SKY_LOW, 854, endpoint=False) - SKY_LIFT
    rows = np.clip(((90 - el) / 180 * h).astype(int), 0, h - 1)
    out = a[rows][:, cols] * np.array([1.12, 1., .80])
    out *= 1.5 / np.median(out.mean(2)[:500])
    out = np.sqrt(np.clip(out / SKY_PEAK, 0, 1))
    Image.fromarray((out * 255 + .5).astype(np.uint8)).save(f"{raw}/sky.webp", quality=84)
    print("sky: sun elevation", round(90 - y / h * 180 + SKY_LIFT), "degrees")


N = 512
rng = np.random.default_rng(7)


def noise(lo, hi, stretch=(1, 1)):
    """Tiling noise holding only wavelengths between lo and hi cycles per tile, unit variance."""
    f = np.fft.fft2(rng.standard_normal((N, N)))
    k = np.hypot(np.fft.fftfreq(N)[:, None] * N * stretch[0], np.fft.fftfreq(N)[None] * N * stretch[1])
    a = np.real(np.fft.ifft2(f * np.exp(-(k / hi) ** 2) * (1 - np.exp(-(k / lo) ** 2)) * (k > 0)))
    return a / a.std()


def scratches(count, length, width=.7):
    a = np.zeros((N, N))
    gy, gx = np.mgrid[:N, :N]
    for _ in range(count):
        cx, cy, t = rng.random() * N, rng.random() * N, rng.random() * math.pi
        dx, dy = (gx - cx + N / 2) % N - N / 2, (gy - cy + N / 2) % N - N / 2
        along, off = dx * math.cos(t) + dy * math.sin(t), dy * math.cos(t) - dx * math.sin(t)
        reach = length * (.4 + rng.random())
        off = off + along ** 2 * (rng.random() - .5) * .006
        a = np.maximum(a, np.exp(-(off / width) ** 2) * np.clip(1.4 - np.abs(along) / reach, 0, 1) * (.35 + .65 * rng.random()))
    return a


def save(path, height, slope, rough):
    """Normal XY in red and green, roughness offset around .5 in blue."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2 * slope
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2 * slope
    inv = 1 / np.sqrt(1 + dx * dx + dy * dy)
    a = np.stack([.5 - .5 * dx * inv, .5 - .5 * dy * inv, .5 + rough], 2)
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=90)


def details(raw):
    # Lacquer and moulded plastic: faint orange peel, handling scratches, greasy smudges.
    marks = scratches(110, 26)
    smudge = np.clip(noise(2, 7) * .5 + noise(5, 16) * .3, -1, 1.6)
    save(f"{raw}/detail_paint.webp", noise(14, 40) * .55 - marks * .9, .32, smudge * .13 + marks * .22 + noise(60, 150) * .02)
    # Card, cloth and rubber: pulp fibres over a soft tooth.
    fibre = noise(20, 160, (1, .16)) + noise(20, 160, (.16, 1))
    save(f"{raw}/detail_paper.webp", fibre * .5 + noise(30, 90) * .6, .42, fibre * .05 + noise(3, 14) * .07)


if __name__ == "__main__":
    details(sys.argv[1])
    sky(sys.argv[1], sys.argv[2])
