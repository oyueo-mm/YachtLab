"""Six-way lit cloud / smoke impostors.

A density volume is built with numpy and lit from the six axis directions. Because lights and the camera are axis aligned, light transport is a
running sum along an axis, so a sprite takes seconds on a CPU and needs no renderer. Output: two images per sheet,
  <name>.a.webp  R = lit from the right, G = lit from the top, B = lit from the back, A = opacity
  <name>.b.webp  R = lit from the left,  G = lit from below,   B = lit from the front, A = same
The shader mixes them by the light direction (src/lab/graphics/space/puffs.ts), so one sheet serves sunlight, a gate's glow and the light of a die.

  python clouds.py <out dir> [cloud|smoke] [tile px]
"""
import sys, os
import numpy as np
from scipy import ndimage, fft
from scipy.spatial import cKDTree
from PIL import Image


E = 0.8  # half width of the volume; the heaps fill the tile


def fbm(shape, seed, slope, lo=2.0, hi=1e9):
    """Gaussian noise with a power-law spectrum, in [-1, 1]."""
    r = np.random.default_rng(seed)
    f = fft.rfftn(r.standard_normal(shape, dtype=np.float32), workers=4)
    k = np.sqrt(sum(np.square(a) for a in np.meshgrid(*[np.fft.fftfreq(n) * max(shape) for n in shape[:2]], np.fft.rfftfreq(shape[2]) * max(shape), indexing="ij", sparse=True)))
    k = np.maximum(k, 1e-3)
    f *= np.where((k >= lo) & (k <= hi), k ** (-slope), 0)
    n = fft.irfftn(f, s=shape, workers=4).astype(np.float32)
    return n / (np.abs(n).max() + 1e-9)


def cumulus(n, seed, kind):
    """Density grid [y up, x, z toward the camera]: a heap of billows on a flat base, eroded by cellular noise."""
    r = np.random.default_rng(seed)
    d = int(n * 0.7)
    y, x, z = np.meshgrid(np.linspace(-E, E, n), np.linspace(-E, E, n), np.linspace(-0.7*E, 0.7*E, d), indexing="ij", sparse=True)
    warp = fbm((n, n, d), seed + 9, 2.6, 2)
    sdf = np.full((n, n, d), 9.0, np.float32)
    wide = r.uniform(0.5, 0.62) if kind == "cloud" else r.uniform(0.3, 0.42)
    peak = r.uniform(-0.25, 0.25)
    for _ in range(26):
        cx = np.clip(r.normal(0, wide * 0.62), -wide, wide)
        top = (1 - ((cx - peak) / (wide * 1.25)) ** 2) * (0.75 if kind == "cloud" else 1.15)
        cy = -0.42 + r.uniform(0, 1) ** 1.15 * max(0.05, top)
        rad = r.uniform(0.15, 0.3) * (1 - 0.35 * (cy + 0.42))
        cz = r.normal(0, 0.16)
        s = np.sqrt((x - cx) ** 2 + ((y - cy) * 1.06) ** 2 + (z - cz) ** 2) - rad
        k = 0.05
        h = np.clip(0.5 + 0.5 * (sdf - s) / k, 0, 1)
        sdf = (sdf * (1 - h) + s * h - k * h * (1 - h)).astype(np.float32)
    # cellular billows at two sizes (computed on a coarser grid, then scaled)
    m = n // 2
    g = np.stack(np.meshgrid(np.linspace(-E, E, m), np.linspace(-E, E, m), np.linspace(-0.7*E, 0.7*E, d // 2), indexing="ij"), -1).reshape(-1, 3)
    cell = np.zeros(g.shape[0], np.float32)
    for count, amp in ((420, 0.62), (3200, 0.38)):
        t = cKDTree(r.uniform([-1.1, -1.1, -0.8], [1.1, 1.1, 0.8], (count, 3)))
        q, _ = t.query(g, workers=4)
        cell += amp * (q / (1.05 * (2.2 * 2.2 * 1.6 / count) ** (1 / 3))).astype(np.float32)
    cell = ndimage.zoom(cell.reshape(m, m, d // 2), (n / m, n / m, d / (d // 2)), order=1)[:n, :n, :d]
    fine = fbm((n, n, d), seed + 3, 1.75, 6)
    sdf = sdf + 0.09 * warp + 0.17 * (cell - 0.35) + (0.1 if kind == "cloud" else 0.16) * fine
    dens = np.clip(-sdf / (0.055 if kind == "cloud" else 0.2), 0, 1)
    # flat, wispy base; nothing touches the tile's border
    dens *= np.clip((y + 0.62 + 0.12 * warp) / 0.22, 0, 1)
    edge = np.minimum(np.minimum(E - np.abs(x), E - np.abs(y)) / 0.08, 1)
    return dens * np.clip(edge, 0, 1)


def light(dens, axis, flip, sigma):
    """Light reaching every voxel from one side: three octaves stand in for multiple scattering (Wrenninge)."""
    a = np.flip(dens, axis) if flip else dens
    od = np.cumsum(a, axis=axis, dtype=np.float32) * sigma
    if flip:
        od = np.flip(od, axis)
    od = ndimage.gaussian_filter(od, 1.2)
    return 0.5 * np.exp(-od) + 0.3 * np.exp(-od * 0.3) + 0.2 * np.exp(-od * 0.08)


def tile(n, seed, kind):
    dens = cumulus(n, seed, kind)
    sigma = (24.0 if kind == "cloud" else 9.0) * 2 * E / n
    # camera looks along -z: z grows toward it, so the nearest slice is the last one
    od = np.cumsum(np.flip(dens, 2), axis=2, dtype=np.float32) * sigma
    trans = np.exp(-np.concatenate([np.zeros((n, n, 1), np.float32), od], 2))
    w = np.flip(trans[:, :, :-1] - trans[:, :, 1:], 2)
    alpha = 1 - trans[:, :, -1]
    out = {}
    for name, axis, flip in (("right", 1, True), ("left", 1, False), ("top", 0, True), ("under", 0, False), ("front", 2, True), ("back", 2, False)):
        L = light(dens, axis, flip, sigma)
        out[name] = (w * L).sum(2) / np.maximum(alpha, 1e-3)
    up = lambda im: np.flipud(im)
    a = np.stack([up(out["right"]), up(out["top"]), up(out["back"]), up(alpha)], -1)
    b = np.stack([up(out["left"]), up(out["under"]), up(out["front"]), up(alpha)], -1)
    return a, b


def main():
    out, kind, px = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "cloud"), int(sys.argv[3]) if len(sys.argv) > 3 else 256
    os.makedirs(out, exist_ok=True)
    A, B = np.zeros((2 * px, 2 * px, 4)), np.zeros((2 * px, 2 * px, 4))
    for i in range(4):
        a, b = tile(px, 11 + 37 * i, kind)
        y, x = (i // 2) * px, (i % 2) * px
        A[y:y + px, x:x + px], B[y:y + px, x:x + px] = a, b
    for s, im in (("a", A), ("b", B)):
        Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").save(f"{out}/{kind}.{s}.webp", quality=86, alpha_quality=90, exact=True)


main()
