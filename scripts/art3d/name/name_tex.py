"""닉네임 효과: 글자 안을 채우는 재질 띠. 가로는 이어 붙고(주기) 세로는 글자 한 줄 높이라 윗면 빛과 아랫면 그늘을 함께 굽는다.
사용: python name_tex.py <출력 폴더>   (384x72, 2배 화면의 18px 글자까지 또렷하다)"""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

W, H = 384, 72
SS = 2
w, h = W * SS, H * SS
Y, X = np.mgrid[0:h, 0:w] / np.array([h, w]).reshape(2, 1, 1)  # 0(위)..1(아래), 0..1 주기
TAU = 2 * np.pi


def rgb(c):
    c = c.lstrip("#")
    return np.array([int(c[i:i + 2], 16) for i in (0, 2, 4)]) / 255


def ramp(t, stops):
    """stops = [(자리, 색)]. 부드럽게 잇는다"""
    p, c = [s[0] for s in stops], np.array([rgb(s[1]) ** 2.2 for s in stops])
    return np.stack([np.interp(t, p, c[:, k]) for k in range(3)], -1) ** (1 / 2.2)


def noise(sx, sy, seed, octaves=1):
    """가로로 이어지는 잡음, 평균 0·표준편차 1. sx, sy는 화면 픽셀 단위의 덩어리 크기"""
    r, out = np.random.default_rng(seed), 0
    for o in range(octaves):
        n = gaussian_filter(r.standard_normal((h * 3, w)), (sy * SS / 2**o, sx * SS / 2**o), mode=("reflect", "wrap"))[h:2 * h]
        out = out + (n - n.mean()) / n.std() / 1.8**o
    return (out - out.mean()) / out.std()


def cells(n, seed, stretch=1.0):
    """가장 가까운 두 점까지의 거리. 가로 주기"""
    r = np.random.default_rng(seed)
    px, py = r.random(n), r.random(n) * 1.4 - 0.2
    asp = w / h
    d = np.stack([np.hypot((np.abs((X - a + 0.5) % 1 - 0.5)) * asp, (Y - b) * stretch) for a, b in zip(px, py)])
    i = np.argsort(d, 0)[:2]
    return np.take_along_axis(d, i[:1], 0)[0], np.take_along_axis(d, i[1:2], 0)[0], i[0]


mix = lambda a, b, k: a * (1 - k[..., None]) + (rgb(b) if isinstance(b, str) else b) * k[..., None]
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
glaze = lambda c, k=0.5: mix(c, "#ffffff", k * step(0.40, 0.10, Y))  # 윗면이 하늘빛을 받는다


def enamel(top, mid, low):
    return ramp(Y + 0.02 * np.sin(TAU * X), [(0.10, top), (0.45, mid), (0.90, low)])


def gold():
    y = Y + 0.018 * noise(30, 40, 1) + 0.03 * np.sin(TAU * X * 2)
    c = ramp(y, [(0.08, "#fffbe0"), (0.30, "#ffe17a"), (0.47, "#ffc02e"), (0.54, "#a85f06"), (0.62, "#e39a17"), (0.80, "#ffd75a"), (0.95, "#fff0b0")])
    return np.clip(c * (1 + 0.035 * noise(26, 0.7, 2))[..., None], 0, 1)


def sunset():
    y = Y + 0.05 * np.sin(TAU * X) * 0.5
    c = ramp(y, [(0.05, "#8a5cf0"), (0.25, "#ee5aa8"), (0.48, "#ff7a55"), (0.70, "#ffa53a"), (0.92, "#ffe27a")])
    cl = noise(26, 2.6, 5, 3)
    return mix(mix(c, "#ffe3b0", 0.75 * step(0.5, 1.6, cl)), "#8c2f7e", 0.35 * step(0.7, 1.8, -cl))


def ocean():
    d1, d2, _ = cells(46, 7, 1.7)
    line = step(0.13, 0.0, d2 - d1)
    c = ramp(Y + 0.05 * noise(20, 12, 3), [(0.05, "#9af3ff"), (0.35, "#25b9ea"), (0.72, "#1f86ea"), (1.0, "#1558c4")])
    return mix(c, "#d4fbff", line * (0.6 - 0.35 * Y))


def forest():
    a, b, i = cells(150, 11, 1.2)
    tone = np.random.default_rng(3).random(150)[i]
    c = ramp(np.clip(tone * 0.75 + (0.5 - Y) * 0.5 + 0.12, 0, 1), [(0, "#4db548"), (0.35, "#6fd04f"), (0.75, "#a4e85a"), (1, "#e6ff9a")])
    return mix(c, "#1f7a3a", 0.28 * step(0.05, 0.0, b - a))


def aurora():
    fold = Y * 0.25 + 0.05 * np.sin(TAU * X * 2) + 0.035 * np.sin(TAU * X * 5 + 1)
    hue = 0.5 + 0.5 * np.sin(TAU * (X * 1 + fold))
    c = ramp(hue * 0.6 + Y * 0.45, [(0.0, "#5dffb0"), (0.35, "#22e0c4"), (0.65, "#4aa3ff"), (0.95, "#b46cff")])
    ray = noise(2.6, 60, 9, 2)
    return np.clip(mix(c, "#f2fff8", 0.7 * step(0.3, 2.0, ray) * (1 - 0.6 * Y)) * (1 - 0.18 * step(0, 1.6, -ray))[..., None], 0, 1)


def ember():
    n = noise(9, 8, 21, 4)
    heat = np.clip(0.40 + 0.56 * Y + 0.12 * n, 0, 1)
    c = ramp(heat, [(0.0, "#9c1408"), (0.25, "#d92a0c"), (0.5, "#ff6a13"), (0.75, "#ffb52e"), (1.0, "#fff3b0")])
    d1, d2, _ = cells(60, 8, 1.0)
    return mix(c, "#fff0a0", 0.8 * step(0.07, 0.0, d2 - d1) * step(0.15, 0.7, Y))


def holo():
    """은박: 바탕은 밝은 은색이고 기울기에 따라 옅은 무지개가 스친다. 무지개 효과와는 채도로 갈린다"""
    t = X * 2 + Y * 0.4 + 0.05 * noise(40, 18, 13)
    c = 0.80 + 0.20 * np.stack([np.cos(TAU * (t + p)) for p in (0, 0.33, 0.67)], -1)
    c = mix(c, "#b9c6e6", 0.45 * step(0.45, 0.95, Y))
    return mix(c, "#ffffff", 0.9 * step(0.80, 1.0, 0.5 + 0.5 * np.sin(TAU * (X * 4 + Y * 0.8))))


def rainbow():
    t = (X + Y * 0.10) % 1
    c = ramp(t, [(0, "#ff4d5e"), (0.16, "#ff9a2e"), (0.33, "#ffe23f"), (0.5, "#3fdc6b"), (0.67, "#2fb4ff"), (0.84, "#9a66ff"), (1, "#ff4d5e")])
    return mix(glaze(c, 0.6), "#1a0f50", 0.22 * step(0.62, 1.0, Y))


def glow():
    c = ramp(np.hypot((Y - 0.55) * 1.2, 0.25 * np.sin(TAU * X)), [(0, "#fffdf0"), (0.35, "#fff3d6"), (0.7, "#ffd9a0"), (1, "#ffb56b")])
    return c


def neon():
    k = np.abs(Y - 0.5) * 2
    return ramp(k, [(0, "#ffffff"), (0.5, "#ffe3f4"), (1, "#ffb0dd")])


TEX = {
    "sky": lambda: glaze(enamel("#8fd3ff", "#3aa0f5", "#1668c9"), 0.55),
    "mint": lambda: glaze(enamel("#8ff5d6", "#2ad3a4", "#10a881"), 0.55),
    "coral": lambda: glaze(enamel("#ffcab0", "#ff8f6b", "#f2664a"), 0.5),
    "violet": lambda: glaze(enamel("#dccbff", "#a283ff", "#7a4cf0"), 0.5),
    "gold": gold, "sunset": sunset, "ocean": ocean, "forest": forest, "aurora": aurora, "ember": ember, "holo": holo, "rainbow": rainbow, "glow": glow, "neon": neon,
}

def wave():
    """물마루가 이어지는 파도 두 겹. 끝이 말린 마루와 흰 거품, 아래로 갈수록 옅어진다. 192x48, 투명"""
    ww, hh = 192 * 4, 48 * 4
    y, x = np.mgrid[0:hh, 0:ww].astype(float)
    y, x = y / hh, x / ww
    out = np.zeros((hh, ww, 4))
    for ph, base, amp, top, low in ((0.5, 0.30, 0.20, "#bff4ff", "#2f9df0"), (0.0, 0.46, 0.24, "#7fe3ff", "#1668d8")):
        u = (x * 4 + ph + 0.10 * np.cos(TAU * (x * 4 + ph))) % 1  # 마루가 한쪽으로 기운다
        crest = base + amp * np.abs(np.sin(np.pi * u)) ** 0.8 - 0.02
        a = step(0, 0.03, y - crest)
        c = ramp(np.clip((y - crest) / 0.5, 0, 1), [(0, top), (1, low)])
        c = mix(c, "#ffffff", step(0.11, 0.05, y - crest))
        out[..., :3] = out[..., :3] * (1 - a[..., None]) + c * a[..., None]
        out[..., 3] = np.maximum(out[..., 3], a)
    out[..., 3] *= step(1.0, 0.75, y)
    return out


def flame():
    """이어지는 불꽃 혀 한 줄. 높이가 다른 혀가 섞이고 속은 노랗고 끝은 붉다. 192x64, 투명"""
    ww, hh = 192 * 4, 64 * 4
    y, x = np.mgrid[0:hh, 0:ww].astype(float)
    y, x = 1 - y / hh, x / ww  # 0이 바닥
    r, field = np.random.default_rng(4), np.zeros((hh, ww))
    for i in range(16):
        cx, tall, wide, lean = (i + 0.35 * r.random()) / 16, 0.45 + 0.5 * r.random(), 0.050 + 0.018 * r.random(), 0.05 * (r.random() - 0.3)
        k = np.clip(y / tall, 0, 1)
        d = np.abs((x - cx - lean * k**2 - 0.012 * np.sin(k * 7 + i) + 0.5) % 1 - 0.5)
        field = np.maximum(field, (1 - d / (wide * (1 - k) ** 0.75 * (0.75 + 0.9 * k) + 1e-6)) * (k < 1))
    a = step(0.0, 0.10, field)
    heat = np.clip(field * 1.1 + 0.45 * (1 - y) ** 2 - 0.10, 0, 1)
    c = ramp(heat, [(0, "#ff3a0c"), (0.3, "#ff7a14"), (0.62, "#ffc62e"), (1, "#fff6bf")])
    return np.dstack([c, a * step(0.0, 0.16, y)])


if __name__ == "__main__":
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for name, f in TEX.items():
        im = Image.fromarray((np.clip(f(), 0, 1) * 255).astype("uint8")).resize((W, H), Image.LANCZOS)
        p = f"{out}/{name}.webp"
        im.save(p, quality=82, method=6)
        print(name, os.path.getsize(p))
    im = Image.fromarray((np.clip(flame(), 0, 1) * 255).astype("uint8"), "RGBA").resize((192, 64), Image.BOX)
    im.save(f"{out}/_flame.webp", quality=85, method=6, exact=True)
    im = Image.fromarray((np.clip(wave(), 0, 1) * 255).astype("uint8"), "RGBA").resize((192, 48), Image.BOX)
    im.save(f"{out}/_wave.webp", quality=85, method=6, exact=True)
