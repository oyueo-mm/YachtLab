"""덩어리 재질(solid texture) 도구. 면마다 그림을 붙이지 않고 물체 안의 3차원 무늬를 표면에서 잘라 본다.
그래서 결·광맥이 모서리를 넘어 이어지고, 한 덩어리를 깎아 만든 물건처럼 보인다. numpy만 쓴다."""
import numpy as np

_P = np.random.default_rng(7).permutation(256).astype(np.int32)
_P = np.concatenate([_P, _P, _P])
_G = np.random.default_rng(11).normal(size=(256, 3)).astype(np.float32)
_G /= np.linalg.norm(_G, axis=1, keepdims=True)


def _h(x, y, z):
    return _P[_P[_P[x & 255] + (y & 255)] + (z & 255)]


def noise(p):
    """기울기 잡음, 대략 -1..1"""
    i = np.floor(p).astype(np.int32)
    f = (p - i).astype(np.float32)
    w = f * f * f * (f * (f * 6 - 15) + 10)
    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                g = _G[_h(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz)]
                d = (g * (f - np.array((dx, dy, dz), np.float32))).sum(-1)
                k = (w[..., 0] if dx else 1 - w[..., 0]) * (w[..., 1] if dy else 1 - w[..., 1]) * (w[..., 2] if dz else 1 - w[..., 2])
                r = r + d * k
    return r * 1.6


def fbm(p, oct=5, gain=0.5, lac=2.03):
    a, s, r = 1.0, 0.0, 0
    for k in range(oct):
        r = r + a * noise(p + 17.3 * k)
        s += a
        a *= gain
        p = p * lac
    return r / s


def ridged(p, oct=5, gain=0.5):
    a, s, r = 1.0, 0.0, 0
    for k in range(oct):
        r = r + a * (1 - np.abs(noise(p + 9.1 * k)) * 1.35)
        s += a
        a *= gain
        p = p * 2.07
    return r / s


def worley(p, jitter=0.95):
    """가장 가까운 점까지의 거리와 두 번째 거리, 칸 번호(0..1)"""
    i = np.floor(p).astype(np.int32)
    f = p - i
    f1 = np.full(p.shape[:-1], 9.0, np.float32)
    f2 = f1.copy()
    idx = np.zeros(p.shape[:-1], np.float32)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                h = _h(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz)
                c = np.array((dx, dy, dz), np.float32) + 0.5 + _G[h] * 0.5 * jitter
                d = np.sqrt(((c - f) ** 2).sum(-1)).astype(np.float32)
                n = d < f1
                f2 = np.where(n, f1, np.minimum(f2, d))
                idx = np.where(n, h / 255.0, idx)
                f1 = np.where(n, d, f1)
    return f1, f2, idx


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hexc(h):
    c = np.array([int(h[k : k + 2], 16) for k in (1, 3, 5)], np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def mix(a, b, t):
    t = np.asarray(t, np.float32)
    if t.ndim and (np.ndim(a) > t.ndim or np.ndim(b) > t.ndim or np.shape(a)[-1:] == (3,) or np.shape(b)[-1:] == (3,)):
        t = t[..., None]
    return a * (1 - t) + b * t


def ramp(x, stops):
    r = np.broadcast_to(hexc(stops[0][1]), x.shape + (3,)).copy()
    for (p0, _), (p1, c1) in zip(stops, stops[1:]):
        r = mix(r, hexc(c1), np.clip((x - p0) / (p1 - p0), 0, 1))
    return r
