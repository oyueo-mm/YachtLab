"""Heaped cumulus seen from above, lit by a low sun from the upper left, as one tile that repeats without a seam: the clouds of the lying door.
Bodies are unions of large balls; every size of lump then swells out between creases (the absolute value of band-limited noise). The large lumps make the cloud; the small ones stay near its top, for spread evenly over the whole skin they read as popcorn.
Half of the outline is crisp, the other half melts into the sky, and faint shreds drift beside it.
Light is carried through the density layer by layer, so a cloud has a sunlit, a middle and a shaded side and throws shade on its own flank.
Out: R = sunlight that reaches the cloud, G = light of the open sky, B = how high the cloud stands, A = opacity.
Run: python cloud_deck.py <out.webp> [px] [seed] [heaps]      (needs numpy, scipy, pillow; 1536 px: about three minutes, 5 GB; the shapes depend on px, which is part of the noise)"""
import sys, math
import numpy as np
from scipy import fft, ndimage
from PIL import Image
out = sys.argv[1]; N, SEED, HEAPS = (int(a) for a in (sys.argv[2:] + ["1536", "11", "9"][len(sys.argv) - 2:])[:3])
BANDS = ((7, 46, 0), (14, 22, 0), (28, 9, .5), (56, 4.5, .85), (112, 2.2, 1), (3.5, 30, 0))    # lumps: waves to the tile, how far they swell, how much they keep to the top
EDGE, LOOSE, WISP, SOFT = 8, 45, .7, .17                                                   # width of the skin where crisp, how much wider where it melts, how torn it is there, share of light that scatters deep into the cloud
K = N / 1024; NZ = 80; DZ = 2.6 * K; r = np.random.default_rng(SEED)                       # NZ layers, DZ pixels apart, layer 0 lowest
def band(k0, seed):
    """Periodic noise with lumps of one size, about k0 waves to the tile, about -1..1."""
    f = fft.rfftn(np.random.default_rng(seed).standard_normal((N, N, NZ), dtype="f4"), workers=4, overwrite_x=True)
    a = (np.fft.fftfreq(N) * N).astype("f4"); c = (np.fft.rfftfreq(NZ) * 1024 / 2.6).astype("f4"); k = np.sqrt(a[:, None, None] ** 2 + a[None, :, None] ** 2 + c[None, None, :] ** 2)
    f *= np.exp(-(np.log(np.maximum(k, .5) / k0) / .32) ** 2); n = fft.irfftn(f, s=(N, N, NZ), workers=4, overwrite_x=True).astype("f4"); return (n / (2.2 * n.std())).transpose(2, 0, 1)
# ---- heaps of very different size, each a cluster of balls, higher in the middle
heads = []; sep = 300 * math.sqrt(6 / HEAPS)
while len(heads) < HEAPS:
    p = r.uniform(0, N, 2)
    if all(np.hypot(*((p - q + N / 2) % N - N / 2)) > sep * K for q in heads): heads.append(p)
    else: sep *= .999
balls = []
for i, h in enumerate(heads):
    size = (1.5, 1.15, .95, .8, .62, .5, .42, .7)[i % 8] * math.sqrt(6 / HEAPS); ang = r.uniform(-.5, .5); ec = r.uniform(1.25, 1.9); c, s = math.cos(ang), math.sin(ang)
    for q in range(11):
        t = r.normal(0, 62 * size, 2) * (ec, 1 / ec); far = np.hypot(t[0] / ec, t[1] * ec) / (62 * size)
        balls.append((h[0] + (t[0] * c - t[1] * s) * K, h[1] + (t[0] * s + t[1] * c) * K, max(12., min(74., (62 - 20 * far) * size)) * K, min(92., r.uniform(50, 80) * size * (1.15 - .2 * min(far, 2))) * K))
sdf = np.full((NZ, N, N), 60. * K, "f4"); zs = (np.arange(NZ) * DZ).astype("f4")
for (x, y, z, R) in balls:
    m = int(R + 60 * K); ix, iy = np.arange(int(x) - m, int(x) + m + 1)[:N], np.arange(int(y) - m, int(y) + m + 1)[:N]
    d = np.sqrt((ix - x)[None, None, :] ** 2 + (iy - y)[None, :, None] ** 2 + (zs - z)[:, None, None] ** 2).astype("f4") - R; sel = np.ix_(range(NZ), iy % N, ix % N); o = sdf[sel]; w = 26. * K
    h_ = np.clip(.5 + .5 * (o - d) / w, 0, 1); sdf[sel] = o * (1 - h_) + d * h_ - w * h_ * (1 - h_)
near = np.clip(1.25 - sdf / (34 * K), 0, 1); top = np.clip(zs / (110 * K), 0, 1)[:, None, None]      # lumps grow on the bodies only, or crumbs would float in the open sky
for i, (k0, a, up) in enumerate(BANDS): n = band(k0, SEED + 10 + i); sdf -= near * (np.abs(n) * a * 2. - a * .75) * K * (1 - up + up * top); del n
loose = np.clip(band(4, SEED + 30) * 1.6 + .5, 0, 1); wisp = band(9, SEED + 31) * .55 + band(20, SEED + 32) * .30 + band(44, SEED + 33) * .22
dens = np.clip(-sdf / ((EDGE + LOOSE * loose) * K) + .5 + wisp * loose * WISP, 0, 1); dens = dens * dens * (3 - 2 * dens)
drift = np.clip(band(6, SEED + 34) * .7 + wisp * .9 - .62, 0, 1) * np.clip(1.2 - np.abs(sdf) / (90 * K), 0, 1) * np.clip(1 - np.abs(zs / K - 60) / 40, 0, 1)[:, None, None]
dens = np.maximum(dens, drift * .05); del sdf, near, wisp, drift, loose; dens *= np.clip(zs / (26 * K), 0, 1)[:, None, None]
# ---- light, from the top layer down: the sun's way is slanted, so its shadow map slides a little with every layer
sig = .13 / K * DZ; elev = math.radians(24); step = DZ / math.tan(elev); dx, dy = -.62 * step, -.78 * step; sun, sky, T, acc = np.zeros((N, N), "f4"), np.zeros((N, N), "f4"), np.ones((N, N), "f4"), np.zeros((3, N, N), "f4")
for k in range(NZ - 1, -1, -1):
    d = dens[k] * sig; sun = ndimage.shift(sun, (-dy, -dx), order=1, mode="grid-wrap"); a = 1 - np.exp(-d); w = T * a; od = sun + d * .5; shut = ndimage.uniform_filter(sky, int(21 * K) | 1, mode="wrap") * .7 + sky * .3
    acc += w * np.stack([(1 - SOFT) * np.exp(-od * .55) + SOFT * np.exp(-od * .08), np.exp(-shut * .16), np.full((N, N), k / NZ, "f4")]); T *= 1 - a; sun += d / math.sin(elev); sky += d
A = 1 - T; C = acc / np.maximum(A, 1e-3); W = np.maximum(A, 1e-4); blur = lambda c, r: ndimage.gaussian_filter(c * W, r * K, mode="wrap") / ndimage.gaussian_filter(W, r * K, mode="wrap")
soft = blur(C[0], 7); C[0] = soft + (C[0] - soft) * np.clip((soft - .25) / .4, 0, 1)            # the shaded side is smooth, detail belongs to the light
for q in range(3): C[q] = np.where(A > .06, C[q], blur(C[q], 9))                               # colour runs on under the thin rims, so they never darken
print("cover", round(float(A.mean()), 2), "sun", np.percentile(C[0][A > .5], (5, 50, 95)).round(2))
Image.fromarray((np.clip(np.concatenate([C, A[None]]), 0, 1).transpose(1, 2, 0) * 255 + .5).astype("u1"), "RGBA").save(out, quality=88, alpha_quality=90, method=4, exact=True)
