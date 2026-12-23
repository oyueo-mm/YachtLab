"""Cumulus seen from above, as one tile that repeats without a seam. A density volume is built with numpy and lit by a low sun from the upper left, so the board can tint
the light and the shade by itself and lay the tile over itself at several depths.
Out: R = sunlight that reaches the cloud, G = light of the open sky, B = how high the cloud stands, A = opacity.
Run: python cloud_tile.py <out.webp> [px] [seed]   (needs numpy, scipy, pillow; about a minute)"""
import sys, math
import numpy as np
from scipy import fft, ndimage
from scipy.spatial import cKDTree
from PIL import Image
out = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 1024; SEED = int(sys.argv[3]) if len(sys.argv) > 3 else 5
K = N / 1024; NZ = 76; DZ = 2.4 * K; r = np.random.default_rng(SEED)                             # NZ layers, DZ pixels apart, layer 0 lowest
def fbm(shape, seed, slope, lo):
    """Periodic noise with a power-law spectrum, about -1..1."""
    f = fft.rfftn(np.random.default_rng(seed).standard_normal(shape, dtype="f4"), workers=4); ax = [np.fft.fftfreq(n) * shape[0] for n in shape[:-1]] + [np.fft.rfftfreq(shape[-1]) * shape[0]]
    k = np.sqrt(sum(np.square(a) for a in np.meshgrid(*ax, indexing="ij", sparse=True))); f *= np.where(k >= lo, np.maximum(k, 1e-3) ** -slope, 0); n = fft.irfftn(f, s=shape, workers=4).astype("f4"); return n / (2.6 * n.std())
# ---- heaps: a few big bodies, each grown over with ever smaller domes
S = []; heads = []
while len(heads) < 11:
    p = r.uniform(0, N, 2)
    if all(np.hypot(*((p - q + N / 2) % N - N / 2)) > 215 * K for q in heads): heads.append(p)
for h in heads:
    size = r.uniform(.62, 1.15); ang = r.uniform(0, math.pi); ec = r.uniform(1.1, 1.9); body = []
    for q in range(9): t = r.normal(0, 58 * size, 2) * (ec, 1 / ec); body.append((h[0] + (t[0] * math.cos(ang) - t[1] * math.sin(ang)) * K, h[1] + (t[0] * math.sin(ang) + t[1] * math.cos(ang)) * K, r.uniform(18, 46) * size * K, r.uniform(44, 74) * size * K))
    S += body
    for lvl, (cnt, a, b) in enumerate(((60, .34, .56), (150, .17, .30))):
        for q in range(cnt):
            x, y, z, R = body[r.integers(len(body))]; d = r.normal(0, 1, 3); d[2] = abs(d[2]) * .8 - .15; d /= np.linalg.norm(d); S.append((x + d[0] * R * .92, y + d[1] * R * .92, z + d[2] * R * .92, R * r.uniform(a, b)))
sdf = np.full((NZ, N, N), 40. * K, "f4"); zs = (np.arange(NZ) * DZ).astype("f4")
for (x, y, z, R) in S:
    m = int(R + 14 * K); ix, iy = np.arange(int(x) - m, int(x) + m + 1), np.arange(int(y) - m, int(y) + m + 1); k0, k1 = max(0, int((z - m) / DZ)), min(NZ, int((z + m) / DZ) + 2)
    if k1 <= k0: continue
    d = np.sqrt((ix - x)[None, None, :] ** 2 + (iy - y)[None, :, None] ** 2 + (zs[k0:k1] - z)[:, None, None] ** 2).astype("f4") - R; sel = np.ix_(range(k0, k1), iy % N, ix % N); o = sdf[sel]; w = 7. * K; h_ = np.clip(.5 + .5 * (o - d) / w, 0, 1); sdf[sel] = o * (1 - h_) + d * h_ - w * h_ * (1 - h_)
# ---- billows eat into the domes, and the lower rims fray away
M = N // 2; g = np.stack(np.meshgrid(np.arange(NZ) * DZ, np.arange(M) * 2., np.arange(M) * 2., indexing="ij"), -1).reshape(-1, 3); near = np.where(ndimage.minimum_filter(sdf, 3)[:, ::2, ::2].ravel() < 14 * K)[0]; cell = np.zeros(NZ * M * M, "f4")
for (sp, amp) in ((26 * K, 7.5 * K), (11 * K, 3.4 * K)):
    H = NZ * DZ + 60 * K; pts = r.uniform(0, 1, (int(N * N * H / sp ** 3), 3)) * (H, N, N); q, _ = cKDTree(pts, boxsize=(1e6, N, N)).query(g[near], workers=4); cell[near] += amp * (q / sp * 1.7 - .75).astype("f4")
sdf += ndimage.zoom(cell.reshape(NZ, M, M), (1, 2, 2), order=1, mode="grid-wrap", grid_mode=True)
wisp = np.stack([ndimage.zoom(a, 2, order=1, mode="grid-wrap", grid_mode=True) for a in fbm((M, M, NZ), SEED + 3, 1.9, 4).transpose(2, 0, 1)])
low = np.clip(1 - zs / (46 * K), 0, 1)[:, None, None]; sdf += wisp * (3. + 15. * low) * K; dens = np.clip(-sdf / ((3.2 + 26. * low) * K), 0, 1); dens *= np.clip(zs / (9 * K), 0, 1)[:, None, None]; del sdf, wisp, cell
# ---- light, layer by layer from the top down: the sun's way is slanted, so its shadow map slides a little with every layer
sig = .105 / K * DZ; elev = math.radians(33); step = DZ / math.tan(elev); dx, dy = -.62 * step, -.78 * step; sun = np.zeros((N, N), "f4"); sky = np.zeros((N, N), "f4"); T = np.ones((N, N), "f4"); acc = np.zeros((3, N, N), "f4")
soft = lambda od: .56 * np.exp(-od) + .28 * np.exp(-od * .26) + .16 * np.exp(-od * .06)
for k in range(NZ - 1, -1, -1):
    d = dens[k] * sig; sun = ndimage.shift(sun, (-dy, -dx), order=1, mode="grid-wrap"); a = 1 - np.exp(-d); w = T * a; acc += w * np.stack([soft(sun + d * .5), soft((ndimage.uniform_filter(sky, int(15 * K) | 1, mode="wrap") * .6 + sky * .15)), np.full((N, N), k / NZ, "f4")]); T *= 1 - a; sun += d / math.sin(elev); sky += d
A = 1 - T; C = acc / np.maximum(A, 1e-3); W = np.maximum(A, 1e-4)
for q in range(3): bl = ndimage.gaussian_filter(C[q] * W, 9 * K, mode="wrap") / ndimage.gaussian_filter(W, 9 * K, mode="wrap"); C[q] = np.where(A > .06, C[q], bl)        # colour runs on under the thin rims, so they never darken
print("cover", round(float(A.mean()), 2), "sun", np.percentile(C[0][A > .5], (5, 50, 95)).round(2), "sky", np.percentile(C[1][A > .5], (5, 50, 95)).round(2))
Image.fromarray((np.clip(np.concatenate([C, A[None]]), 0, 1).transpose(1, 2, 0) * 255 + .5).astype("u1"), "RGBA").save(out, quality=88, alpha_quality=90, method=5, exact=True)
