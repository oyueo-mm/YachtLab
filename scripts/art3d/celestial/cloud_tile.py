"""Cumulus seen from above, as one tile that repeats without a seam. A density volume is built with numpy and lit by a low sun from the upper left, so the board can tint
the light and the shade by itself and lay the tile over itself at several depths.
Out: R = sunlight that reaches the cloud, G = light of the open sky, B = how high the cloud stands, A = opacity.
Few large heaps with middling domes only, a wide soft skin and gentle shadows: small knobs and hard shade read as popcorn from the height of a board.
Run: python cloud_tile.py <out.webp> [px] [seed] [edge,big,fine]   (needs numpy, scipy, pillow; about half a minute)"""
import sys, math
import numpy as np
from scipy import fft, ndimage
from PIL import Image
out = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 1024; SEED = int(sys.argv[3]) if len(sys.argv) > 3 else 5
K = N / 1024; NZ = 76; DZ = 2.4 * K; r = np.random.default_rng(SEED)                             # NZ layers, DZ pixels apart, layer 0 lowest
EDGE, BIG, FINE = (float(q) for q in (sys.argv[4].split(',') if len(sys.argv) > 4 else (30, .65, .36)))                     # how wide the skin is, and how strongly broad and fine turbulence tear it
def fbm(shape, seed, slope, lo):
    """Periodic noise with a power-law spectrum, about -1..1."""
    f = fft.rfftn(np.random.default_rng(seed).standard_normal(shape, dtype="f4"), workers=4); ax = [np.fft.fftfreq(n) * shape[0] for n in shape[:-1]] + [np.fft.rfftfreq(shape[-1]) * shape[0]]
    k = np.sqrt(sum(np.square(a) for a in np.meshgrid(*ax, indexing="ij", sparse=True))); f *= np.where(k >= lo, np.maximum(k, 1e-3) ** -slope, 0); n = fft.irfftn(f, s=shape, workers=4).astype("f4"); return n / (2.6 * n.std())
# ---- heaps: a few big bodies, each grown over with smaller domes
S = []; heads = []
while len(heads) < 11:
    p = r.uniform(0, N, 2)
    if all(np.hypot(*((p - q + N / 2) % N - N / 2)) > 215 * K for q in heads): heads.append(p)
for h in heads:
    size = r.uniform(.62, 1.15); ang = r.uniform(0, math.pi); ec = r.uniform(1.1, 1.9); body = []
    for q in range(9): t = r.normal(0, 58 * size, 2) * (ec, 1 / ec); body.append((h[0] + (t[0] * math.cos(ang) - t[1] * math.sin(ang)) * K, h[1] + (t[0] * math.sin(ang) + t[1] * math.cos(ang)) * K, r.uniform(18, 46) * size * K, r.uniform(44, 74) * size * K))
    S += body
    for q in range(34):
        x, y, z, R = body[r.integers(len(body))]; d = r.normal(0, 1, 3); d[2] = abs(d[2]) * .8 - .15; d /= np.linalg.norm(d); S.append((x + d[0] * R * .92, y + d[1] * R * .92, z + d[2] * R * .92, R * r.uniform(.42, .66)))
sdf = np.full((NZ, N, N), 40. * K, "f4"); zs = (np.arange(NZ) * DZ).astype("f4")
for (x, y, z, R) in S:
    m = int(R + 24 * K); ix, iy = np.arange(int(x) - m, int(x) + m + 1), np.arange(int(y) - m, int(y) + m + 1); k0, k1 = max(0, int((z - m) / DZ)), min(NZ, int((z + m) / DZ) + 2)
    if k1 <= k0: continue
    d = np.sqrt((ix - x)[None, None, :] ** 2 + (iy - y)[None, :, None] ** 2 + (zs[k0:k1] - z)[:, None, None] ** 2).astype("f4") - R; sel = np.ix_(range(k0, k1), iy % N, ix % N); o = sdf[sel]; w = 20. * K; h_ = np.clip(.5 + .5 * (o - d) / w, 0, 1); sdf[sel] = o * (1 - h_) + d * h_ - w * h_ * (1 - h_)
# ---- the bodies are bent by slow turbulence, then their skin dissolves into drifting threads instead of ending
M = N // 2; Z = np.arange(NZ); up = lambda a: np.stack([ndimage.zoom(q, 2, order=1, mode="grid-wrap", grid_mode=True) for q in a.transpose(2, 0, 1)])
w1, w2 = up(fbm((M, M, NZ), SEED + 1, 2.6, 3)), up(fbm((M, M, NZ), SEED + 2, 2.6, 3)); yy, xx = np.meshgrid(np.arange(N), np.arange(N), indexing="ij")
for k in Z: sdf[k] = ndimage.map_coordinates(sdf[k], (yy + w1[k] * 30 * K, xx + w2[k] * 30 * K), order=1, mode="grid-wrap")
del w1, w2; big, fine = up(fbm((M, M, NZ), SEED + 3, 2.35, 5)), up(fbm((M, M, NZ), SEED + 4, 1.75, 14))
low = np.clip(1 - zs / (60 * K), 0, 1)[:, None, None]; deep = np.clip(-sdf / (EDGE * K), -1, 1); skin = 1 - np.abs(deep)
dens = np.clip(deep + (big * BIG + fine * FINE) * (.45 + .55 * skin) - .02, 0, 1); dens = dens * dens * (3 - 2 * dens); dens *= np.clip(zs / (12 * K), 0, 1)[:, None, None] * (1 - .55 * low); del sdf, big, fine
# ---- light, layer by layer from the top down: the sun's way is slanted, so its shadow map slides a little with every layer
sig = .075 / K * DZ; elev = math.radians(33); step = DZ / math.tan(elev); dx, dy = -.62 * step, -.78 * step; sun = np.zeros((N, N), "f4"); sky = np.zeros((N, N), "f4"); T = np.ones((N, N), "f4"); acc = np.zeros((3, N, N), "f4")
soft = lambda od: .40 * np.exp(-od * .8) + .36 * np.exp(-od * .22) + .24 * np.exp(-od * .05)
for k in range(NZ - 1, -1, -1):
    d = dens[k] * sig; sun = ndimage.shift(sun, (-dy, -dx), order=1, mode="grid-wrap"); a = 1 - np.exp(-d); w = T * a; acc += w * np.stack([soft(sun + d * .5), soft((ndimage.uniform_filter(sky, int(15 * K) | 1, mode="wrap") * .6 + sky * .15)), np.full((N, N), k / NZ, "f4")]); T *= 1 - a; sun += d / math.sin(elev); sky += d
A = 1 - T; C = acc / np.maximum(A, 1e-3); W = np.maximum(A, 1e-4)
for q in range(3): bl = ndimage.gaussian_filter(C[q] * W, 9 * K, mode="wrap") / ndimage.gaussian_filter(W, 9 * K, mode="wrap"); C[q] = np.where(A > .06, C[q], bl)        # colour runs on under the thin rims, so they never darken
print("cover", round(float(A.mean()), 2), "sun", np.percentile(C[0][A > .5], (5, 50, 95)).round(2), "sky", np.percentile(C[1][A > .5], (5, 50, 95)).round(2))
Image.fromarray((np.clip(np.concatenate([C, A[None]]), 0, 1).transpose(1, 2, 0) * 255 + .5).astype("u1"), "RGBA").save(out, quality=88, alpha_quality=90, method=5, exact=True)
