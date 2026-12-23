"""주사위 재질 굽기. 여섯 면을 3x2 아틀라스 한 장에 담는다(칸 순서와 방향은 three.js BoxGeometry와 같음).
사용: python bake_dice.py <이름|all> [칸 크기]
결과: src/lab/graphics/assets/dice/<이름>.{c,s}.webp   c = 색, s = 노멀 xy + 거칠기(파랑), m = 금속(빨강)·빛 또는 서리(초록)"""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from solid import *

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../src/lab/graphics/assets/dice"))
os.makedirs(OUT, exist_ok=True)
RAD, PIP = 0.105, 0.078  # 모서리 둥글기, 눈 반지름 (die-geometry.ts와 같은 값)
V = lambda *a: np.array(a, np.float32)
FACES = [(2, V(1, 0, 0), V(0, 0, -1), V(0, 1, 0)), (5, V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0)), (1, V(0, 1, 0), V(1, 0, 0), V(0, 0, -1)),
         (6, V(0, -1, 0), V(1, 0, 0), V(0, 0, 1)), (3, V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)), (4, V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0))]
PIPS = {1: [(50, 50)], 2: [(28, 28), (72, 72)], 3: [(28, 28), (50, 50), (72, 72)], 4: [(28, 28), (72, 28), (28, 72), (72, 72)],
        5: [(28, 28), (72, 28), (50, 50), (28, 72), (72, 72)], 6: [(28, 25), (72, 25), (28, 50), (72, 50), (28, 75), (72, 75)]}


class Cell:
    """한 면의 모든 화소에 대한 위치·눈까지 거리·모서리까지 거리"""

    def __init__(s, k, n):
        s.value, N, U, W = FACES[k]
        a = (np.arange(n, dtype=np.float32) + 0.5) / n - 0.5
        s.u, s.v = np.meshgrid(a, -a)
        q = N * 0.5 + U * s.u[..., None] + W * s.v[..., None]
        inner = np.clip(q, -0.5 + RAD, 0.5 - RAD)
        d = q - inner
        s.p = inner + RAD * d / np.maximum(1e-6, np.linalg.norm(d, axis=-1, keepdims=True))
        s.n = d / np.maximum(1e-6, np.linalg.norm(d, axis=-1, keepdims=True))
        s.rho = np.min([np.hypot(s.u - (x / 100 - 0.5), s.v - (0.5 - y / 100)) for x, y in PIPS[s.value]], axis=0)
        s.edge = 0.5 - np.maximum(np.abs(s.u), np.abs(s.v))  # 0 = 이웃 면과 만나는 선
        px = 1.0 / n
        s.pip = step(PIP + px * 0.7, PIP - px * 0.7, s.rho)
        s.k = k


def box(s, r):
    """안쪽으로 r 들어온 둥근 사각형까지의 부호 거리(안이 음수)"""
    qx, qy = np.abs(s.u) - (0.5 - r) + 0.07, np.abs(s.v) - (0.5 - r) + 0.07
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - 0.07


def base(s, c, rough, h=None, metal=0.0, glow=None):
    z = np.zeros(s.rho.shape, np.float32)
    f = lambda x: np.broadcast_to(np.asarray(x, np.float32), z.shape)
    return dict(c=np.broadcast_to(np.asarray(c, np.float32), z.shape + (3,)), r=f(rough), h=z if h is None else h, m=f(metal), g=z if glow is None else glow)


def inlay(s, o, color, rough=0.2, metal=0.0, glow=0.0, ring=None):
    """눈: 몸체에 파낸 홈을 채운 재질. ring = 홈 둘레의 얇은 테(색)"""
    t = s.pip
    if ring is not None:
        k = step(PIP + 0.017, PIP + 0.011, s.rho) * (1 - t)
        o["c"], o["r"], o["m"], o["h"] = mix(o["c"], hexc(ring), k), mix(o["r"], 0.22, k), mix(o["m"], 0.6, k), o["h"] + 0.002 * k
    o["c"], o["r"], o["m"], o["g"], o["h"] = mix(o["c"], hexc(color), t), mix(o["r"], rough, t), mix(o["m"], metal, t), mix(o["g"], glow, t), o["h"] * (1 - t)
    return o


def smudge(s, k=1.0):
    return 0.05 * k * fbm(s.p * 5 + 3, 4)


# ------------------------------------------------------------------ 재질
def hush(s, k=0.72, w=0.075):
    """속이 비치는 주사위: 실시간 속 그림이 눈 둘레에서만 가라앉게 하는 밝기(색 시트에 담는다)"""
    return np.broadcast_to((1 - k * step(w, 0.012, s.rho - PIP))[..., None], s.p.shape).astype(np.float32)


def quiet(s, w=0.075):
    """눈 둘레의 빈자리: 무늬는 여기서 사라져 눈금이 먼저 읽힌다(0 = 눈 곁, 1 = 무늬 그대로)"""
    return step(PIP + 0.010, PIP + w, s.rho)


def border(s):
    """눈과 모서리 사이의 띠(폭 0.07). (띠 안 = 1, 가는 두 줄, 변을 따라 가운데에서 잰 거리, 띠 가운데에서 잰 거리, 귀까지 거리)"""
    big, run = np.maximum(np.abs(s.u), np.abs(s.v)), np.minimum(np.abs(s.u), np.abs(s.v))
    d = box(s, 0.130)
    wide = np.abs(d) - 0.034
    return step(0.002, -0.002, wide), step(0.0058, 0.0034, np.abs(wide)), run, -d, np.hypot(np.abs(s.u) - 0.355, np.abs(s.v) - 0.355)


def leaflet(x, y, L, w, turn):
    """원점에서 turn 방향으로 뻗은 잎: (가면, 잎맥)"""
    a, b = x * np.cos(turn) + y * np.sin(turn), -x * np.sin(turn) + y * np.cos(turn)
    t = np.clip(a / L, 0, 1)
    half = w * np.sin(np.pi * t ** 0.8)
    m = step(-0.0008, 0.0022, half - np.abs(b)) * (a > 0) * (a < L)
    return m, m * step(0.0030, 0.0010, np.abs(b))


def crease(f, n):
    """값이 0인 자리까지의 화면 거리: 맥이 어디서나 같은 굵기로 가늘다"""
    gy, gx = np.gradient(f, 1.0 / n)
    return np.abs(f) / (np.hypot(gx, gy) + 0.6)


def classic(s):
    c = mix(hexc("#e9e5dc"), hexc("#f2efe8"), step(-0.5, 0.5, fbm(s.p * 2.2, 3)))
    return inlay(s, base(s, c, 0.24 + smudge(s)), "#101114", 0.12)


def marquetry(s, c, light, dark, metal, vine=False):
    """3단계 나무: 2단계의 금속 테가 두 줄로 갈라지고 그 사이를 다른 나무로 짜 맞춘다. 호두나무는 마름모, 참나무는 덩굴"""
    inside, wire, run, off, corner = border(s)
    if vine:
        P = 0.118
        y = off - 0.011 * np.sin(run / P * 2 * np.pi)
        fig = step(0.0062, 0.0036, np.abs(y))
        for k in range(4):
            side = 1 if k % 2 else -1
            for turn in (0.75, ):
                m, r = leaflet(run - 0.012 - k * P / 2 * 1.05, off * side + 0.004, 0.058, 0.0155, turn)
                fig = np.maximum(fig, m)
        nut = step(0.031, 0.028, corner)
        fig = np.maximum(fig * step(0.036, 0.042, corner), nut)
    else:
        P = 0.0645
        x = np.abs(run / P - np.round(run / P)) * P
        fig = step(0.0015, -0.0015, x * 1.0 + np.abs(off) * 1.05 - 0.0290)
        fig = np.where(corner < 0.052, step(0.031, 0.028, np.abs(np.abs(s.u) - 0.355) + np.abs(np.abs(s.v) - 0.355)), fig)
    band = mix(hexc(dark) * (0.85 + 0.6 * c.mean(-1, keepdims=True)), hexc(light) * (0.85 + 0.3 * c.mean(-1, keepdims=True)), fig)
    c = mix(c, band, inside)
    return mix(c, hexc(metal), wire), wire


def walnut(s):
    p = s.p + 0.05 * np.stack([fbm(s.p * V(1.3, 0.5, 1.3) + k * 7, 3) for k in range(3)], -1)
    ax = np.hypot(p[..., 0] + 1.5, p[..., 2] - 1.1)  # 나이테: 물체 밖의 축을 중심으로 한 동심원
    w = ax * 17 + 0.7 * fbm(p * V(2.4, 0.7, 2.4), 4)
    ring = w - np.floor(w)
    # 나이테마다 진하기가 다르고, 늦여름 쪽으로 서서히 짙어졌다가 짧게 풀린다
    dark = 0.35 + 0.65 * step(-0.5, 0.6, noise(np.stack([np.floor(w) * 3.7, np.zeros_like(w) + 0.5, np.zeros_like(w) + 0.5], -1)))
    late = step(0.1, 0.9, ring) * (1 - step(0.93, 1.0, ring)) * dark
    fib = fbm(s.p * V(75, 2.6, 75), 3)
    broad = step(-0.6, 0.6, fbm(p * V(1.8, 0.5, 1.8) + 5, 4))
    c = ramp(0.42 * late + 0.48 * broad, [(0, "#9a6c46"), (0.4, "#74492d"), (1, "#3d2316")]) * (1 + 0.24 * fib)[..., None]
    f1, _, idx = worley(s.p * V(66, 4.5, 66))  # 길쭉한 물관
    pore = step(0.34, 0.10, f1) * step(0.35, 0.8, idx)
    c = mix(c, hexc("#24130a"), pore * 0.6)
    au = np.zeros_like(s.u)
    if LV == 3:
        c, au = marquetry(s, c, "#f0cf98", "#2a140a", "#ffc765")
    o = base(s, c, mix(0.36 + 0.12 * fib + 0.2 * pore, 0.22, au), h=(0.0010 * fib - 0.0030 * pore) * (1 - au), metal=au)
    return inlay(s, o, "#f0e2c6", 0.3)


def veins(p, scale, warp, width, seed):
    q = p * scale + seed + warp * np.stack([fbm(p * scale * 0.9 + seed + k * 13, 5) for k in range(3)], -1)
    return step(width, 0.0, np.abs(noise(q)))


def marble_black(s):
    """검은 대리석: 돌이 갈라졌다 아문 자리마다 석회와 금빛 광맥이 찼다. 맥은 비틀린 평면이라 고리로 닫히지 않고 모서리를 넘어 이어진다"""
    p, far = s.p, 0.06 + 0.94 * quiet(s, 0.085)
    slow = np.stack([fbm(p * 1.3 + k * 11, 3) for k in range(3)], -1)
    crisp = np.stack([fbm(p * 5.5 + 40 + k * 7, 4) for k in range(3)], -1)
    v, au, halo = np.zeros_like(s.u), np.zeros_like(s.u), np.zeros_like(s.u)
    for i, (d, o, w, gilt) in enumerate((((0.62, 0.55, 0.56), 0.10, 0.0085, 1.0), ((-0.50, 0.70, 0.51), -0.16, 0.0060, 0.0), ((0.72, -0.28, 0.63), -0.30, 0.0050, 0.0), ((0.30, 0.86, -0.41), 0.22, 0.0055, 1.0),
                                         ((0.88, 0.40, -0.25), 0.33, 0.0030, 0.0), ((-0.20, 0.45, 0.87), 0.34, 0.0032, 0.0), ((0.55, -0.62, -0.56), 0.05, 0.0030, 0.0))):
        e = np.abs((p + 0.20 * slow + 0.045 * crisp) @ V(*d) - o)
        k = 0.35 + 0.65 * step(-0.35, 0.35, noise(p * 3.1 + i * 17))  # 굵어졌다 가늘어졌다 한다
        line = step(w * k, w * k * 0.25, e) * (0.45 + 0.55 * k)
        v, au, halo = np.maximum(v, line), np.maximum(au, line * gilt), np.maximum(halo, np.exp(-e / 0.030) * k * (w > 0.004))
    c = mix(hexc("#0a0a0d"), hexc("#25252c"), step(-0.3, 0.7, fbm(p * 2.2 + 70, 5)))
    c = mix(c, hexc("#77747c"), 0.20 * halo * far)
    c = mix(c, mix(hexc("#b9b4ab"), hexc("#c99a52"), au), np.clip(v, 0, 1) * far * 0.85)
    m = np.zeros_like(v)
    if LV == 3:  # 갈라진 자리를 모두 금으로 메운다
        m = step(0.12, 0.45, v) * far
        c = mix(c, hexc("#ffc765"), m)
    return inlay(s, base(s, c, mix(0.11 + 0.08 * v + smudge(s, 0.6), 0.2, m), metal=m), "#fbf6ea", 0.2)


def gold(s):
    p = s.p
    scr = fbm(np.stack([s.u * 7, s.v * 190, np.full_like(s.u, s.k * 3.0)], -1), 3)
    wear = step(0.10, 0.0, s.edge)
    patina = step(-0.05, 0.7, fbm(p * 4 + 4, 5)) * (1 - wear)
    c = mix(hexc("#ffd169"), hexc("#dba038"), patina * 0.6)
    line = step(0.010, 0.004, np.abs(box(s, 0.125))) * (LV == 1)
    c = mix(c, hexc("#7a4a0c"), line * 0.75)
    o = base(s, c, 0.21 + 0.07 * scr - 0.07 * wear + 0.08 * patina + 0.2 * line, h=0.0007 * scr * (1 - wear) - 0.006 * line, metal=1.0)
    if LV > 1:  # 월계수 잎을 두드려 올린 띠. 3단계는 잎 사이를 붉은 칠보로 채우고 가운데에 햇살을 새긴다
        inside, wire, run, off, corner = border(s)
        leaf, rib = np.zeros_like(s.u), np.zeros_like(s.u)
        for k in range(4):
            for side in (1, -1):
                m, r = leaflet(run - 0.004 - k * 0.080, off * side + 0.001, 0.074, 0.0135, 0.40)
                leaf, rib = np.maximum(leaf, m), np.maximum(rib, r)
        ball = step(0.033, 0.030, corner)
        leaf, rib = np.maximum(leaf * step(0.034, 0.038, corner), ball) * inside, rib * step(0.034, 0.038, corner) * inside
        dome = np.sqrt(np.clip(1 - (corner / 0.032) ** 2, 0, 1)) * ball
        bed = inside * (1 - leaf)
        if LV == 3:
            a = np.arctan2(s.v, s.u)
            ray = step(0.02, -0.02, box(s, 0.185)) * step(PIP + 0.004, PIP + 0.030, s.rho) * (0.5 + 0.5 * np.cos(a * 32))
            o["c"], o["h"] = mix(o["c"], hexc("#a8660f"), 0.70 * ray), o["h"] - 0.004 * ray
        o["c"] = mix(mix(o["c"], hexc("#5c3408" if LV == 2 else "#8c0014"), bed), hexc("#ffdf8c"), leaf * (1 - 0.65 * rib))
        o["m"] = mix(o["m"], 1.0 if LV == 2 else 0.0, bed)
        o["r"] = mix(o["r"], 0.5 if LV == 2 else 0.12, bed)
        o["h"] = o["h"] - 0.010 * bed + 0.006 * leaf - 0.003 * rib + 0.018 * dome
        o["c"], o["h"] = mix(o["c"], hexc("#ffe09a"), wire), o["h"] + 0.004 * wire
    return inlay(s, o, "#0a0a0c", 0.14)


def ruby(s):
    c = np.broadcast_to(hexc("#b3122e"), s.p.shape)
    return inlay(s, base(s, c, 0.05 + 0.3 * step(0.45, 0.7, fbm(s.p * 9, 4)) * 0.2), "#fff4ea", 0.25)


def frost(s):
    """서리: 맑은 얼음 덩이의 가장자리에서 깃털 모양 서리 결정이 안쪽으로 자란다"""
    p = s.p
    rng = np.random.default_rng(70 + s.k)
    fern = np.zeros_like(s.u)
    for i in range((44, 76, 110)[LV - 1]):
        a0 = rng.uniform(-0.5, 0.5)
        x0, y0, a = ((a0, -0.5, np.pi / 2), (0.5, a0, np.pi), (a0, 0.5, -np.pi / 2), (-0.5, a0, 0.0))[i % 4]
        a, L, b = a + rng.uniform(-0.75, 0.75), rng.uniform(0.09, 0.27) * (1, 1.12, 1.25)[LV - 1], rng.uniform(-1.2, 1.2)
        x, y = (s.u - x0) * np.cos(a) + (s.v - y0) * np.sin(a), -(s.u - x0) * np.sin(a) + (s.v - y0) * np.cos(a)
        y = y - b * x * x
        tip = np.clip(1 - x / L, 0, 1) * (x > -0.02)
        stem = step(0.0040, 0.0008, np.abs(y)) * (tip > 0)
        g = (x - np.abs(y) * 0.62) / 0.0125  # 곁가지는 60도로 갈라진다
        twig = step(0.30, 0.12, np.abs(g - np.round(g))) * (np.abs(y) < 0.055 * tip ** 0.8) * (tip > 0)
        fern = np.maximum(fern, np.maximum(stem, twig * 0.8) * (0.55 + 0.45 * tip))
    rim = step(0.055, 0.0, s.edge + 0.03 * fbm(p * 9, 4))
    rime = np.clip(rim * 0.9 + fern * quiet(s, 0.04), 0, 1)
    tone = mix(hexc("#bfe4f7"), hexc("#fbfeff"), rime)
    if LV == 3:  # 두꺼운 얼음은 푸른 보랏빛을 머금는다
        tone = mix(tone, hexc("#7f6cf0"), 0.85 * step(0.30, 0.03, s.edge + 0.06 * fbm(p * 5 + 31, 3)))
        tone = mix(tone, hexc("#f4f0ff"), 0.8 * fern)
        rime = np.maximum(rime, 0.80 * step(0.24, 0.02, s.edge + 0.06 * fbm(p * 5 + 31, 3)))
    if LV == 3:  # 언 가장자리에서 육각 얼음 기둥이 안쪽으로 뻗는다. 왼쪽 위를 보는 면은 희고 반대쪽은 보랏빛
        body, tint, ridge = np.zeros_like(s.u), np.zeros_like(s.p), np.zeros_like(s.u)
        for i in range(34):
            a0 = -0.5 + (i // 4 + rng.uniform(0.1, 0.9)) / 8.5
            x0, y0, a = ((a0, -0.5, np.pi / 2), (0.5, a0, np.pi), (a0, 0.5, -np.pi / 2), (-0.5, a0, 0.0))[i % 4]
            a, L, w = a + rng.uniform(-0.55, 0.55), rng.uniform(0.13, 0.30), rng.uniform(0.020, 0.036)
            x, y = (s.u - x0) * np.cos(a) + (s.v - y0) * np.sin(a), -(s.u - x0) * np.sin(a) + (s.v - y0) * np.cos(a)
            half = np.minimum(w, (L - x) * 0.62)
            m = step(-0.001, 0.0015, half - np.abs(y)) * (x > -0.05) * step(PIP + 0.014, PIP + 0.018, s.rho)
            up = np.where(y > 0, -np.sin(a) * -0.7071 + np.cos(a) * 0.7071, np.sin(a) * -0.7071 - np.cos(a) * 0.7071)
            face = ramp(np.clip(0.5 + 0.5 * up, 0, 1), [(0, "#6a5be0"), (0.45, "#a9b6ff"), (1, "#ffffff")])
            line = np.maximum(step(0.0035, 0.0012, np.abs(y)), step(0.0045, 0.0015, half - np.abs(y)))
            tint, body, ridge = mix(tint, face, m), np.maximum(body, m), mix(ridge, line, m)
        tone = mix(tone, mix(tint, hexc("#ffffff"), 0.75 * ridge), body)
        rime = mix(rime, 0.86 + 0.14 * ridge, body)
    if LV == 2:  # 눈 결정이 얼음 겉에 맺힌다
        for i, (x, y) in enumerate(FREE[s.value]):
            f = snowflake(s, x, y, (0.085 if s.value == 6 else 0.105) * 1, 0.3 + i * 0.5)
            rime, tone = np.maximum(rime, f), mix(tone, hexc("#ffffff"), f)
    o = base(s, tone, 0.07 + 0.45 * rime, h=0.0022 * rime, glow=rime * 0.80)  # g = 서리의 불투명도
    return inlay(s, o, "#0a2c44", 0.2, glow=1.0)


LV = 1  # 강화 단계. 이름에 "-2", "-3"을 붙여 부르면 재질이 자란 모습을 굽는다


FREE = {1: ((0.25, 0.25), (-0.25, -0.25), (0.25, -0.25), (-0.25, 0.25)), 2: ((0.23, 0.23), (-0.23, -0.23)), 3: ((0.23, 0.23), (-0.23, -0.23)), 4: ((0, 0), (0, 0.27), (0, -0.27)),
        5: ((0, 0.27), (0, -0.27), (0.27, 0), (-0.27, 0)), 6: ((0, 0.125), (0, -0.125))}  # 눈이 비켜 있는 자리: 단계가 오를 때 장식이 놓이는 곳


def snowflake(s, x0, y0, R, turn=0.0):
    """여섯 갈래 눈 결정. 가지마다 곁가지 두 쌍이 60도로 벌어진다"""
    x, y = s.u - x0, s.v - y0
    rr, a = np.hypot(x, y), np.arctan2(y, x) + turn
    a = np.abs((a + np.pi / 6) % (np.pi / 3) - np.pi / 6)
    t, w = rr * np.cos(a) / R, rr * np.sin(a) / R
    k = step(0.075, 0.040, w) * step(1.0, 0.94, t)
    for at, L in ((0.38, 0.30), (0.66, 0.24)):
        q = (t - at) * 0.5 + w * 0.866  # 곁가지 방향
        off = np.abs((t - at) * 0.866 - w * 0.5)
        k = np.maximum(k, step(0.060, 0.030, off) * (q > 0) * step(L, L * 0.85, q))
    return np.maximum(k, step(0.17, 0.12, t))


def star5(s, x0, y0, R, turn=0.0):
    x, y = s.u - x0, s.v - y0
    a = np.abs((np.arctan2(x, y) + turn + np.pi / 5) % (2 * np.pi / 5) - np.pi / 5)
    d = np.hypot(x, y) * (np.cos(a) + 1.15 * np.sin(a)) / R
    return step(1.04, 0.94, d), np.sqrt(np.clip(1 - d * d, 0, 1))


def lava(s):
    """1단계는 실금, 2단계는 벌어진 틈, 3단계는 판이 갈라져 용암 위에 뜬다. 용암: 식어 굳은 검은 현무암 판. 틈은 몇 줄뿐이고 눈 둘레는 두꺼운 바위라 빛이 새지 않는다"""
    p, far = s.p, quiet(s, 0.085) if LV < 3 else step(PIP + 0.034, PIP + 0.100, s.rho)  # 3단계는 눈마다 두꺼운 바위를 남긴다
    q = p * 2.0 + 0.22 * np.stack([fbm(p * 2.2 + k * 5, 5) for k in range(3)], -1)
    f1, f2, idx = worley(q)
    e = f2 - f1
    gy, gx = np.gradient(e, 1.0 / e.shape[0])
    e = e * np.clip(3.2 / (np.hypot(gx, gy) + 0.4), 0.8, 6.0)  # 두 판이 거의 나란히 멀어지는 곳에서도 틈이 웅덩이처럼 넓어지지 않는다
    f1b, f2b, _ = worley(p * 7 + 0.3 * fbm(p * 5, 3)[..., None] + 11)
    gap = (0.0, 0.045, 0.115)[LV - 1]  # 판 사이가 벌어진 폭
    wide = gap * far * (0.55 + 0.9 * step(-0.5, 0.5, fbm(p * 1.7 + 9, 3)))
    deep = np.clip((wide - e) / (0.032 if LV == 2 else 0.10), 0, 1)  # 용암의 깊이: 바위 곁은 검붉고 가운데로 갈수록 뜨겁다
    e = np.maximum(e - wide, 0)
    fine = step(0.05, 0.0, f2b - f1b) * step(0.22, 0.05, e)  # 잔금은 큰 틈 곁에만
    rock = fbm(p * 11, 6)
    hot = np.clip(step(0.085, 0.0, e) ** 1.5 + 0.45 * fine, 0, 1) * far
    c = mix(hexc("#141011"), hexc("#4b403d"), step(-0.5, 0.7, rock)) * (0.70 + 0.55 * idx)[..., None]
    c = mix(c, hexc("#2a0a04"), hot)
    lit = (step(0.036, 0.0, e) + 0.45 * fine) * far
    pool = step(0.012, 0.0, e) * far * (LV > 1)
    if LV > 1:  # 넓어진 틈은 흐르는 용암: 식은 껍질 조각이 떠 있고 가운데일수록 밝다
        g1, g2, _ = worley(p * 9 + 0.35 * fbm(p * 6 + 3, 4)[..., None] + 5)
        crust = pool * step(0.10, 0.22, g2 - g1) * step(-0.25, 0.10, fbm(p * 3.3 + 7, 3)) * step(0.10, 0.45, deep) * (0.35 if LV == 2 else 1)
        flow = 0.5 + 0.5 * np.clip(1.6 * fbm(p * np.array([5, 9, 5]) + 21, 5), -1, 1)
        lit = mix(lit, np.clip(0.30 + 0.75 * deep ** 0.7 * (0.45 + 0.75 * flow), 0, 1.1), pool)
        hot = mix(hot, 0.35 + 0.5 * deep, pool)
        c = mix(c, hexc("#1d0905"), crust)
        lit, hot = lit * (1 - 0.82 * crust), hot * (1 - 0.70 * crust)
    o = base(s, c, 0.80 - 0.2 * hot, h=0.018 * step(0.0, 0.16, e) + 0.011 * rock * step(0.02, 0.2, e), glow=np.clip(lit * 0.85 + 0.30 * hot, 0, 1))
    return inlay(s, o, "#fff6ea", 0.3, ring="#1b1413")


def abyss(s):
    """심연: 투명한 수지 속 깊은 바다(해파리와 발광 입자는 실시간 셰이더가 그린다). 여기서는 표면과 눈만"""
    c = hush(s, 0.93, 0.11)
    return inlay(s, base(s, c, 0.05), "#eafffb", 0.2)


def galaxy(s):
    c = hush(s, 0.94, 0.11)
    return inlay(s, base(s, c, 0.05 + smudge(s, 0.3)), "#f6f2ff", 0.2)


def feather_wings(s):
    """면마다 좌우로 펼친 날개 부조. 깃 하나하나가 겹쳐 쌓인다: (높이, 깃 경계선)"""
    h, line = np.zeros_like(s.u), np.zeros_like(s.u)
    x, y = np.abs(s.u) - 0.035, s.v + 0.10
    for row, (n, ln, a0, a1, wd) in enumerate(((8, 0.36, 4, 74, 0.030), (7, 0.25, 12, 82, 0.027), (6, 0.15, 24, 88, 0.024))):
        for i in range(n):
            a = np.radians(a0 + (a1 - a0) * i / (n - 1))
            L = ln * (0.80 + 0.32 * np.sin(np.pi * (0.25 + 0.6 * i / (n - 1))))
            t = x * np.cos(a) + y * np.sin(a)
            w = -x * np.sin(a) + y * np.cos(a) - 0.10 * (t * t) / L  # 살짝 휜 깃대
            tt = np.clip(t / L, 0, 1)
            half = wd * np.sqrt(np.clip(tt * 3, 0, 1)) * np.sqrt(np.clip((1 - tt) * 3.2, 0, 1))
            m = step(0.0, 0.004, half - np.abs(w)) * (t > 0) * (t < L)
            z = 0.35 + 0.25 * row + 0.35 * (1 - np.abs(w) / np.maximum(half, 1e-4)).clip(0, 1) + 0.02 * i
            up = m * (z > h * 0 - 1)
            h = mix(h, z, up)
            line = mix(line, np.maximum(step(0.0065, 0.002, np.abs(half - np.abs(w))), step(0.0028, 0.0, np.abs(w)) * 0.5), up)
    return h, line


def heaven(s):
    p = s.p
    v = veins(p, 1.3, 1.4, 0.045, 5.0) * 0.22 + veins(p, 1.3, 1.4, 0.3, 5.0) * 0.10
    c = mix(mix(hexc("#f6f0e2"), hexc("#fffaf0"), step(-0.5, 0.5, fbm(p * 2.4, 4))), hexc("#a99f8c"), np.clip(v, 0, 1))
    inside = step(0.004, -0.004, box(s, 0.125))
    wing, line = feather_wings(s)
    wing, line = wing * inside, line * inside
    far = quiet(s, 0.05)
    wing, line = wing * far, line * far
    c = mix(c, hexc("#e6c98a"), (0.60 if LV == 1 else 0.42) * np.clip(wing, 0, 1))
    c = mix(c, hexc("#9a6510" if LV == 1 else "#b8811f"), line)
    if LV > 1:  # 날개 뒤로 퍼지는 후광. 3단계는 바탕까지 황금빛으로 물든다
        t, rr = np.arctan2(s.v + 0.10, s.u), np.hypot(s.u, s.v + 0.10)
        saw = np.abs(((t / np.pi * 12) % 1) - 0.5)
        ray = step(0.20, 0.11, saw * (1 + 0.9 * rr)) * step(0.13, 0.17, rr) * (1 - np.clip(wing * 3, 0, 1)) * inside * far
        ring = step(0.0075, 0.0045, np.abs(rr - 0.150)) * (1 - np.clip(wing * 3, 0, 1)) * inside * far
        if LV == 3:
            c = mix(c, hexc("#ffd987"), 0.75 * quiet(s, 0.11) * step(0.55, 0.05, rr) * (1 - np.clip(wing * 3, 0, 1)) * inside)
            c = mix(c, hexc("#ffffff"), 0.75 * np.clip(wing, 0, 1) * (1 - line))
        halo = np.maximum(ray * (0.75 if LV == 2 else 1), ring)
        c, line = mix(c, hexc("#cf9327"), halo), np.maximum(line, halo)
    b1, b2 = np.abs(box(s, 0.105)), np.abs(box(s, 0.132))
    rail = np.clip(step(0.0085, 0.0055, b1) + step(0.0035, 0.0015, b2), 0, 1)
    # 네 귀의 소용돌이 장식
    cx, cy = 0.5 - 0.158 - np.abs(s.u), 0.5 - 0.158 - np.abs(s.v)
    r, th = np.hypot(cx, cy), np.arctan2(cy, cx)
    sp = np.abs(((r / 0.0115 - th / (2 * np.pi) * 1.0) % 1.0) - 0.5)
    scroll = step(0.30, 0.18, sp) * step(0.036, 0.033, r)
    au = np.clip(rail + scroll, 0, 1)
    o = base(s, mix(c, hexc("#e9b84e"), au), mix(0.17 + 0.1 * line, 0.2, au), h=0.012 * wing * (1 - au) + 0.004 * au, metal=np.maximum(au * 0.55, 0.45 * line))
    return inlay(s, o, "#e3ac3c" if LV < 3 else "#c07c12", 0.2, 0.5, ring="#f7dc95" if LV < 3 else "#7a4a0c")


def hell(s):
    p = s.p
    f1, f2, idx = worley(p * 2.1 + 0.25 * np.stack([fbm(p * 2 + k * 4, 3) for k in range(3)], -1))
    chip = f1 * 1.0 + 0.05 * np.sin(f1 * 60 + 3 * noise(p * 4))  # 흑요석의 조개껍질 같은 깨짐면
    q = p * 2.6 + 0.7 * np.stack([fbm(p * 2.8 + 20 + k * 5, 4) for k in range(3)], -1)
    a, b, _ = worley(q)
    gate = step((-0.05, -0.35, -0.8)[LV - 1], (0.4, 0.15, -0.3)[LV - 1], fbm(p * 1.9 + 14, 3))
    e = b - a
    core, halo = step((0.030, 0.045, 0.075)[LV - 1], 0.0, e) * gate, step(0.17, 0.0, e) * gate
    c = mix(hexc("#07060a"), hexc("#1b1420"), step(-0.5, 0.6, fbm(p * 3, 4)))
    c = mix(c, hexc("#350703"), halo * 0.8)
    rail = step(0.0075, 0.0045, np.abs(box(s, 0.108)))
    far = quiet(s, 0.05)
    x, y = np.abs(s.u), s.v  # 좌우로 휘어 솟은 뿔 한 쌍. 마디가 있고 끝으로 갈수록 달아오른다
    a = np.arctan2(y - 0.09, x - 0.045)
    t = np.clip((a + np.pi * 0.62) / (np.pi * 0.98), 0, 1)
    rad, w = 0.232 - 0.030 * t, 0.066 * (1 - t) ** 0.75 + 0.002
    dd = np.hypot(x - 0.045, y - 0.09) - rad
    horn = step(0.0, 0.006, w - np.abs(dd)) * (t > 0) * (t < 1) * far * step(0.004, -0.004, box(s, 0.125)) * step(0.052, 0.058, x)
    ridge = np.abs(np.sin(t * 34 + dd * 22)) * (1 - 0.6 * t)
    swell = np.sqrt(np.clip(1 - (dd / np.maximum(w, 1e-4)) ** 2, 0, 1))
    c = mix(c, mix(hexc("#4a2a22"), hexc("#c0703c"), 0.25 + 0.75 * swell * (0.45 + 0.55 * ridge)), horn)
    if LV == 3:  # 뿔이 속까지 달아오른다
        c = mix(c, mix(hexc("#4a0803"), hexc("#d02a08"), t), 0.85 * horn)
    rim_h = np.clip(step(0.007, 0.0, np.abs(np.abs(dd) - w)) * (t > 0.02) * (t < 0.99) * far * step(0.004, -0.004, box(s, 0.125)) * step(0.052, 0.058, x), 0, 1) * (0.30 + 0.70 * t) + (0.12 * horn * t * (0.5 + 0.5 * ridge) if LV == 3 else 0)
    edge_only = (step(0.20, 0.09, s.edge), step(0.30, 0.14, s.edge), step(0.36, 0.17, s.edge))[LV - 1] * quiet(s, (0.06, 0.08, 0.10)[LV - 1])  # 불씨는 모서리에 모인다
    core, halo = core * edge_only * (1 - horn), halo * edge_only * (1 - horn)
    c = mix(c, hexc("#7c4a2a"), rail)
    o = base(s, c, mix(0.10 + 0.3 * halo, 0.32, rail), h=0.030 * chip * (1 - rail) - 0.008 * step(0.06, 0, e) * gate + 0.004 * rail, metal=np.maximum(rail, 0.4 * horn), glow=np.clip(core + 0.22 * halo ** 2 + 0.75 * rim_h, 0, 1) * (1 - rail))
    o["h"] = o["h"] + 0.016 * horn * swell + 0.003 * horn * ridge
    dark = step(0.040, 0.014, s.rho - PIP) * (1 - s.pip)
    o["c"], o["g"] = mix(o["c"], hexc("#060305"), dark), o["g"] * (1 - dark)
    o = inlay(s, o, "#fff3d2", 0.35, glow=0.30)  # 눈은 균열보다 훨씬 밝은 흰 불씨
    return o


# ------------------------------------------------------------------ 2차 묶음
def cell_noise(s, k, oct=4, off=0):
    return fbm(s.p * k + off, oct)


def glaze(top, body, deep, pip):
    """유약을 두 번 입힌 도자기: 위 유약이 모서리에서 얇아져 흰 밑흙이 비치고, 면 안쪽에는 고르게 고인다. 여섯 면의 농도는 같다"""
    def f(s):
        thin = step(0.12, 0.015, s.edge + 0.035 * cell_noise(s, 5))
        pool = step(-0.5, 0.7, cell_noise(s, 1.7, 3, 9))
        c = mix(mix(hexc(body), hexc(top), 0.42 - 0.14 * pool), hexc(deep), 0.10 * pool + 0.10 * step(0.16, 0.11, s.edge) * (1 - thin))
        c = mix(c, hexc("#fffaf2"), 0.62 * thin)
        return inlay(s, base(s, c, 0.15 + smudge(s, 0.7) + 0.08 * thin, h=0.0010 * cell_noise(s, 9, 2)), pip, 0.18)
    return f


def lacquer(s):
    """먹색: 검은 옻칠. 닳은 모서리로 붉은 밑칠이 비치고, 한쪽 귀에서 금가루가 흩뿌려져 옅어진다(마키에)"""
    thin = step(0.055, 0.0, s.edge + 0.03 * cell_noise(s, 11))
    c = mix(mix(hexc("#0b0b0e"), hexc("#1c1c22"), step(-0.5, 0.6, cell_noise(s, 1.6, 3))), hexc("#7c2016"), 0.8 * thin)
    side = 1 if s.value in (2, 3) else -1  # 2·3은 눈이 놓이지 않은 귀에서 시작한다
    d = (0.62 + (s.u * side + s.v) * 0.72 * -1) + 0.16 * cell_noise(s, 2.6, 4, 8)
    dens = step(0.62, 0.02, d) * quiet(s, 0.05) * (1 - thin)
    f1, _, idx = worley(s.p * 62)
    g1, _, jd = worley(s.p * 27 + 9)
    au = np.clip(step(0.40, 0.25, f1) * (idx < dens * 0.95) + step(0.30, 0.18, g1) * (jd < dens * 0.45), 0, 1)
    c = mix(c, mix(hexc("#c98f35"), hexc("#ffe2a0"), idx), au)
    return inlay(s, base(s, c, 0.08 + smudge(s, 0.5) + 0.14 * au, h=0.0010 * au, metal=au), "#f3efe6", 0.2)


def sunset(s):
    """노을: 층층이 깔린 저녁 구름. 짙은 자줏빛 띠와 주홍 띠가 번갈아 지나가고 구름 아랫면만 금빛으로 탄다"""
    p = s.p + 0.07 * np.stack([fbm(s.p * V(1.3, 2.5, 1.3) + k * 6, 4) for k in range(3)], -1)
    y = p[..., 1] * 0.72 + p[..., 0] * 0.34 + p[..., 2] * 0.28  # 어느 면에서도 띠가 지나가게 비스듬히
    c = ramp(np.clip(y * 0.92 + 0.5, 0, 1), [(0, "#43194d"), (0.25, "#8f2850"), (0.5, "#cf4636"), (0.75, "#e2682c"), (1, "#e98330")])
    w = y * 7.5 + 0.75 * fbm(s.p * V(1.6, 3.2, 1.6) + 30, 5)
    fr = w - np.floor(w)
    wisp = fbm(s.p * V(3, 14, 3) + 12, 5)
    shade = step(0.10, 0.55, fr) * step(1.0, 0.72, fr) * step(-0.35, 0.25, wisp + 0.2)
    burn = np.exp(-(((fr - 0.12) / 0.055) ** 2)) * step(-0.3, 0.3, wisp) * quiet(s, 0.08)
    c = mix(c, c * V(0.52, 0.36, 0.62) + hexc("#2c0f33") * 0.25, 0.75 * shade)
    c = mix(c, hexc("#ffd98c"), 0.85 * burn)
    return inlay(s, base(s, c, 0.16 + 0.06 * shade + smudge(s, 0.6), h=0.0010 * shade), "#fff9ec", 0.2, ring="#5a1b2c")


def royal(s):
    """로열: 짙은 남색 에나멜에 금선 당초무늬를 상감"""
    p = s.p
    deep = step(-0.5, 0.5, cell_noise(s, 2.2, 4))
    guil = 0.5 + 0.5 * np.sin(np.hypot(s.u, s.v) * 210 + 5 * np.cos(np.arctan2(s.v, s.u) * 12))  # 에나멜 아래의 기요셰 새김
    c = mix(mix(hexc("#0e1a5a"), hexc("#1f3aa8"), deep), hexc("#5f86ff"), 0.08 * guil)
    b1, b2 = np.abs(box(s, 0.100)), np.abs(box(s, 0.122))
    au = np.clip(step(0.0090, 0.0060, b1) + step(0.0036, 0.0018, b2), 0, 1)
    ax, ay = np.abs(s.u), np.abs(s.v)
    # 모서리 백합
    cx, cy = (0.5 - ax - 0.150), (0.5 - ay - 0.150)
    r, th = np.hypot(cx, cy), np.arctan2(cy, cx) - np.pi / 4
    au = np.maximum(au, step(0.0, 0.004, 0.040 * np.clip(np.cos(1.5 * th), 0, 1) ** 0.6 * (0.62 + 0.38 * np.abs(np.cos(3 * th))) - r) * (np.abs(th) < 1.0))
    o = base(s, mix(c, hexc("#f0c054"), au), mix(0.10 + 0.04 * guil, 0.2, au), h=0.0045 * au, metal=au)
    return inlay(s, o, "#f6cf6a", 0.18, 1.0, ring="#fff0b8")


def oak(s):
    p = s.p + 0.045 * np.stack([fbm(s.p * V(1.2, 0.5, 1.2) + 40 + k * 7, 3) for k in range(3)], -1)
    ax = np.hypot(p[..., 0] - 1.2, p[..., 2] + 1.5)
    w = ax * 13 + 0.6 * fbm(p * V(2, 0.6, 2), 4)
    ring = w - np.floor(w)
    early = step(0.0, 0.04, ring) * (1 - step(0.10, 0.36, ring))
    fib = fbm(s.p * V(70, 2.2, 70), 3)
    f1, _, idx = worley(s.p * V(52, 3.6, 52) + 3)
    pore = step(0.42, 0.16, f1) * step(0.2, 0.6, idx) * (0.25 + 0.75 * early)
    ray = step(0.34, 0.6, fbm(s.p * V(9, 34, 9) + 70, 2)) * step(0, 0.4, fbm(p * 2.4 + 9, 3))  # 참나무 특유의 은빛 결
    c = ramp(0.55 * early + 0.4 * step(-0.6, 0.6, fbm(p * V(1.6, 0.5, 1.6), 4)), [(0, "#e4bd84"), (0.5, "#cf9d5e"), (1, "#a9733a")]) * (1 + 0.16 * fib)[..., None]
    c = mix(mix(c, hexc("#f4d9a8"), 0.35 * ray), hexc("#5e3717"), pore * 0.62)
    au = np.zeros_like(s.u)
    if LV == 3:
        c, au = marquetry(s, c, "#f6dcae", "#5b2410", "#b5531f", vine=True)
    return inlay(s, base(s, c, mix(0.40 + 0.10 * fib + 0.2 * pore - 0.12 * ray, 0.24, au), h=(0.0010 * fib - 0.0034 * pore) * (1 - au), metal=au), "#2a1608", 0.3)


def marble_white(s):
    p = s.p
    a, b, d = veins(p, 1.2, 1.6, 0.05, 11.0), veins(p, 2.6, 1.3, 0.035, 27.0), veins(p, 6.0, 1.0, 0.035, 47.0)
    soft = veins(p, 1.2, 1.6, 0.42, 11.0)
    g1, g2 = step(-0.35, 0.3, fbm(p * 1.6 + 4, 3)), step(-0.1, 0.5, fbm(p * 2.1 + 14, 3))
    v = np.clip(0.8 * a * g1 + 0.5 * b * g2 + 0.22 * d * g2 + 0.24 * soft * g1, 0, 1)
    c = mix(mix(hexc("#f3f2ee"), hexc("#ffffff"), step(-0.5, 0.5, fbm(p * 2.6 + 8, 4))), mix(hexc("#6d7178"), hexc("#b0894e"), step(0.1, 0.6, fbm(p * 2 + 60, 2)) * 0.8), v * 0.9)
    m = np.zeros_like(v)
    if LV == 3:  # 결을 금으로 메운다: 굵은 맥은 금줄, 곁가지는 가는 금실
        n = s.u.shape[0]
        q = lambda k, warp, seed: p * k + seed + warp * np.stack([fbm(p * k * 0.9 + seed + i * 13, 5) for i in range(3)], -1)
        e1, e2 = crease(noise(q(1.2, 1.6, 11.0)), n), crease(noise(q(2.6, 1.3, 27.0)), n)
        swell = 0.55 + 0.45 * step(-0.4, 0.4, fbm(p * 3 + 21, 3))
        m = np.maximum(step(0.0125, 0.0070, e1 / swell) * step(-0.50, -0.10, fbm(p * 1.6 + 4, 3)), step(0.0055, 0.0030, e2) * g2) * quiet(s, 0.06)
        c = mix(c, hexc("#d9962c"), m)
    return inlay(s, base(s, c, mix(0.13 + 0.08 * v + smudge(s, 0.6), 0.22, m), metal=m), "#1b1b1f", 0.18)


def carbon(s):
    """2/2 능직 탄소섬유. 두 칸씩 넘어가는 실이 사선 계단을 만들고, 가로실과 세로실이 빛을 다르게 받는다"""
    n = 24
    U, W = (s.u + 0.5) * n, (s.v + 0.5) * n
    i, j = np.floor(U), np.floor(W)
    warp = ((i - j) % 4) < 2
    fu, fv = U - i - 0.5, W - j - 0.5
    across = np.where(warp, fu, fv)
    bow = np.sqrt(np.clip(1 - (across * 1.85) ** 2, 0, 1))
    run = np.where(warp, np.where(((i - j) % 4) < 1, fv - 0.5, fv + 0.5), np.where(((i - j) % 4) < 3, fu + 0.5, fu - 0.5))
    crown = np.sqrt(np.clip(1 - (run * 0.92) ** 2, 0, 1))  # 실은 두 칸에 걸쳐 솟았다가 옆 실 밑으로 들어간다
    c = np.where(warp[..., None], hexc("#565c66"), hexc("#1d1f25")) * (0.30 + 0.70 * bow * crown)[..., None]
    line = step(0.0085, 0.0045, np.abs(box(s, 0.110)))
    o = base(s, mix(c, hexc("#c3cad4"), line), mix(0.36, 0.25, line), h=(0.0018 * bow * crown) * (1 - line), metal=np.maximum(0.35, line))
    return inlay(s, o, "#f1f4f8", 0.2, ring="#c5ccd6")


def gem(body, pip="#fff8ee"):
    return lambda s: inlay(s, base(s, hexc(body), 0.05 + 0.05 * step(0.45, 0.7, cell_noise(s, 9))), pip, 0.22)


def brushed(light, dark, line_c, pip, patina=None, axis="ring"):
    """금속: 면 가운데서 돌려 깎은 결, 닳아 밝아진 모서리, 새김선"""
    def f(s):
        r = np.hypot(s.u, s.v)
        t = np.arctan2(s.v, s.u)
        scr = fbm(np.stack([r * 230, np.cos(t) * 1.4, np.sin(t) * 1.4 + s.k * 5], -1), 3) if axis == "ring" else fbm(np.stack([s.u * 7, s.v * 190, np.full_like(s.u, s.k * 3.0)], -1), 3)
        wear = step(0.10, 0.0, s.edge)
        old = step(0.0, 0.7, cell_noise(s, 4, 5, 4)) * (1 - wear)
        c = mix(hexc(light), hexc(dark), 0.65 * old)
        rough = 0.24 + 0.08 * scr - 0.07 * wear + 0.10 * old
        metal = np.ones_like(r)
        if patina:
            g = step(0.30, 0.62, 1.1 * cell_noise(s, 4.5, 5, 22) + 0.42 * step(0.045, 0.0, np.abs(box(s, 0.125)))) * (1 - 0.8 * step(0.0, -0.05, box(s, 0.125))) * (1 - wear)
            c, rough, metal = mix(c, hexc(patina), g * 0.75), rough + 0.35 * g, 1 - 0.8 * g
        line = step(0.010, 0.004, np.abs(box(s, 0.125))) * (LV == 1)
        o = base(s, mix(c, hexc(line_c), 0.75 * line), rough + 0.2 * line, h=0.0008 * scr * (1 - wear) - 0.006 * line, metal=metal)
        if LV > 1:  # 망치로 두드린 은판. 2단계는 흑은 새김, 3단계는 그 홈을 푸른 칠보로 채우고 네 귀에 별을 박는다
            f1, _, _ = worley(s.p * 9.5)
            flat = step(0.0, -0.02, box(s, 0.172))
            o["h"] = o["h"] + 0.022 * f1 ** 2 * flat
            o["c"] = mix(o["c"], hexc("#56627a"), 0.40 * flat * step(0.35, 0.75, f1))
            ink = step(-0.0015, 0.0015, np.abs(box(s, 0.130) * -1) * 0 + 0.0305 - np.abs(box(s, 0.130)))
            inside, wire, run, off, corner = border(s)
            P = 0.071
            saw = np.abs(run / P - np.round(run / P)) * 2  # 뾰족한 산 모양이 바깥을 향해 늘어선다
            peak = step(-0.05, 0.05, (0.032 - off) / 0.064 - saw)
            star = np.abs(np.abs(s.u) - 0.355) ** 0.6 + np.abs(np.abs(s.v) - 0.355) ** 0.6
            peak = np.where(corner < 0.048, step(0.138, 0.128, star), peak)
            bed = inside * (1 - peak) * ink
            o["c"] = mix(o["c"], hexc("#1c212c" if LV == 2 else "#0b3fc4"), bed)
            o["c"] = mix(o["c"], hexc("#f6f9ff"), np.maximum(inside * peak, wire))
            o["m"], o["r"], o["h"] = mix(o["m"], 0.7 if LV == 2 else 0.0, bed), mix(o["r"], 0.4 if LV == 2 else 0.10, bed), o["h"] - 0.008 * bed + 0.003 * wire
        return inlay(s, o, pip, 0.14, ring=light if patina else None)
    return f


def aurora(s):
    c = hush(s, 0.88, 0.10)
    return inlay(s, base(s, c, 0.06 + smudge(s, 0.3)), "#f2fffb", 0.2)


def neon(tube, dark):
    """꺼진 유리관이 아니라 실제로 켜진 관: 가운데는 희고 둘레로 색이 번진다. 몸체는 무광 검은 수지"""
    def f(s):
        c = mix(hexc(dark), hexc("#24222c"), 0.5 * step(-0.4, 0.6, cell_noise(s, 26, 3)))
        d = np.abs(box(s, 0.118))
        # 모서리마다 관이 끊겼다 이어지는 네온 간판의 마디
        gap = step(0.020, 0.030, np.minimum(np.abs(s.u - 0.13), np.abs(s.v + 0.13)))
        core, halo = step(0.0085, 0.0035, d) * gap, np.exp(-((d / 0.030) ** 2)) * gap
        clamp = (1 - gap) * step(0.011, 0.007, d)
        c = mix(c, hexc(tube), np.clip(0.40 * halo + core, 0, 1))
        c = mix(c, hexc("#8d92a0"), clamp)
        o = base(s, c, 0.55 - 0.3 * core, h=0.005 * np.sqrt(np.clip(1 - (d / 0.0095) ** 2, 0, 1)) * gap + 0.0006 * cell_noise(s, 40, 2), metal=clamp, glow=np.clip(0.62 * core + 0.20 * halo, 0, 1))
        if LV > 1:  # 안쪽에 다른 색 관을 한 줄 더 두르고, 3단계는 뒤판까지 켜진다
            sec = dict(zip(("#ff4fcf", "#39ff88", "#27d7ff"), ("#27d7ff", "#ffd23a", "#ff4fcf")))[tube]
            d2 = np.abs(box(s, 0.082))
            c2, h2 = step(0.0075, 0.0030, d2), np.exp(-((d2 / 0.022) ** 2))
            if LV == 3:  # 뒤판의 격자 관까지 켜진다. 눈 둘레에서는 꺼져 있다
                q = np.stack([s.u, s.v], -1) / 0.104 + 0.5
                e = np.min(np.abs(q - np.round(q)), -1) * 0.104
                room = step(0.0, -0.012, box(s, 0.150)) * step(PIP + 0.016, PIP + 0.050, s.rho)
                c2, h2 = np.maximum(c2, 0.50 * step(0.0052, 0.0018, e) * room), np.maximum(h2, 0.75 * np.exp(-((e / 0.020) ** 2)) * room)
            k = np.clip(0.40 * h2 + c2, 0, 1)
            o["c"] = mix(o["c"], hexc(sec), k)
            o["b"] = np.clip(h2 + c2, 0, 1)
            o["g"] = np.maximum(o["g"] * (1 - c2), 0.62 * c2 + 0.20 * h2)
            o["h"] = o["h"] + 0.004 * c2
        r = s.rho / PIP
        o = inlay(s, o, tube, 0.3, glow=1.0)
        o["g"] = np.where(s.pip > 0.5, 1.0 - 0.35 * np.clip(r, 0, 1) ** 3, np.maximum(o["g"], 0.32 * np.exp(-(((s.rho - PIP) / 0.022) ** 2)) * (s.rho > PIP)))
        return o
    return f


def hologram(s):
    """홀로그램: 은박 위에 아주 가는 회절 격자. 조각마다 각도가 조금씩만 달라 무지개가 끊기지 않고 흐른다"""
    f1, f2, idx = worley(s.p * 2.6 + 2)
    a = 0.75 + (idx - 0.5) * 0.7
    g = 0.5 + 0.5 * np.sin((np.cos(a) * s.u + np.sin(a) * s.v) * 520)
    blend = step(0.0, 0.10, f2 - f1)
    c = ramp((idx * 3.7 + 0.3 * f1) % 1, [(0, "#e4e6f2"), (0.35, "#ece4f0"), (0.7, "#e4eeee"), (1, "#eeece6")])
    return inlay(s, base(s, c, 0.17 + 0.07 * g * blend, h=0.0004 * g * blend, metal=0.85), "#22114d", 0.2)


def bolt_field(p, seed, scale=1.0, width=0.030):
    q = p * 1.5 * scale + seed + 0.55 * np.stack([fbm(p * 3.2 * scale + seed + k * 9, 5, 0.62) for k in range(3)], -1)
    return np.abs(noise(q)) / width


def thunder(s):
    """번개: 폭풍 구름을 가르는 굵은 번개 한 줄기와 가는 가지 몇 개"""
    p = s.p
    cl = fbm(p * 2.4 + 0.7 * np.stack([fbm(p * 2 + k * 5, 4) for k in range(3)], -1), 5)
    c = ramp(step(-0.6, 0.6, cl), [(0, "#060817"), (0.5, "#18204a"), (1, "#3f4e88")])
    far = quiet(s, 0.17)  # 번개는 눈 뒤를 지나지 않고, 흰 눈 둘레에는 어두운 하늘이 남는다
    q = p * 1.25 + 3.0 + 0.42 * np.stack([fbm(p * 2.6 + 3 + k * 9, 5, 0.60) for k in range(3)], -1)
    d1 = np.abs(noise(q)) / 0.034
    q2 = p * 2.6 + 17.0 + 0.40 * np.stack([fbm(p * 5 + 17 + k * 9, 4, 0.6) for k in range(3)], -1)
    d2 = np.abs(noise(q2)) / 0.022
    gate = step(-0.75, -0.20, fbm(p * 1.4 + 7, 3)) * far
    if LV > 1:  # 가지가 온 하늘로 뻗는다
        d1, d2, gate = d1 / 1.5, d2 / 1.35, far
    core = np.clip(step(1.0, 0.25, d1) * gate + (0.55 if LV == 1 else 0.9) * step(1.0, 0.2, d2) * gate * step((5.0, 11.0, 40.0)[LV - 1], 1.0, d1), 0, 1)
    clot = step(0.52, 0.26, gaussian_filter(core, core.shape[0] * 0.045))  # 줄기가 뭉쳐 하얀 덩어리(눈만 한 크기)가 되는 자리는 가늘게 식힌다
    core = core * clot
    halo = np.exp(-d1 / 3.0) * gate * (0.4 + 0.6 * clot)
    alt = np.zeros_like(halo)
    if LV == 2:  # 구름 속까지 번쩍여 하늘이 파랗게 밝아진다
        c = mix(c, ramp(step(-0.6, 0.6, cl), [(0, "#0b1c5c"), (0.5, "#1f55b8"), (1, "#5fa8f0")]), 0.85)
    if LV == 3:  # 폭풍이 보랏빛으로 물들고 곁가지가 자줏빛으로 갈라진다
        c = mix(c, ramp(step(-0.6, 0.6, cl), [(0, "#12041f"), (0.5, "#4a1a6e"), (1, "#8f4bb5")]), 0.85)
        alt = np.clip(step(1.0, 0.2, d2) * step(1.0, 3.0, d1) + step(2.0, 9.0, d1), 0, 1)
        halo = np.maximum(halo, 0.55 * np.exp(-d2 / 2.6) * far)
    c = c * (0.42 + 0.58 * far)[..., None]
    c = mix(c, hexc("#8fb4ff"), np.clip(0.55 * halo + core, 0, 1))
    o = base(s, c, 0.16 + 0.12 * step(-0.4, 0.6, cl), h=0.0035 * cl, glow=np.clip(core + 0.24 * halo, 0, 1))
    o["b"] = alt
    return inlay(s, o, "#f4f7ff", 0.2, glow=0.35)


def cookie(s):
    """스프링클 쿠키: 구운 반죽 위에 도톰하게 흘러 굳은 아이싱, 그 위에 색색의 스프링클. 눈은 초콜릿"""
    p = s.p
    f1, f2, _ = worley(p * 3.0 + 0.25 * np.stack([fbm(p * 4 + k * 5, 3) for k in range(3)], -1) + 1)
    crack = step(0.09, 0.0, f2 - f1)
    crumb = fbm(p * 24, 4)
    c = mix(mix(hexc("#efc890"), hexc("#d9a262"), step(-0.5, 0.6, cell_noise(s, 3, 4, 2))), hexc("#a9692f"), 0.62 * step(0.20, 0.0, s.edge + 0.06 * cell_noise(s, 5))) * (1 + 0.16 * crumb)[..., None]
    c = mix(c, hexc("#7a441c"), 0.7 * crack)
    # 아이싱: 가장자리가 물결치는 두꺼운 막. 둘레는 둥글게 부풀고 안은 매끈하다
    q = np.stack([s.u * 5, s.v * 5, np.full_like(s.u, s.k * 7.0)], -1)
    d = box(s, 0.105) + 0.045 * fbm(q, 3)
    ice = step(0.006, -0.006, d)
    dome = np.sqrt(np.clip(-d / 0.05, 0, 1))
    shade = step(0.05, 0.0, d) * (1 - ice)
    c = mix(c, hexc("#6d3d18"), 0.45 * shade)
    c = mix(c, mix(hexc("#ffdfe6"), hexc("#fff6f3"), step(-0.4, 0.6, fbm(q * 0.6 + 4, 3))), ice)
    h = 0.006 * crumb * (1 - ice) - 0.014 * crack * (1 - ice) + 0.022 * dome * ice
    if LV > 1:  # 2단계는 딸기 아이싱, 3단계는 굽을 초콜릿에 담갔다 꺼내고 별 모양 설탕을 뿌린다
        c = mix(c, mix(hexc("#ff7fa8"), hexc("#ff9fbe"), step(-0.4, 0.6, fbm(q * 0.6 + 4, 3))), ice)
    if LV == 3:
        dip = step(0.002, 0.008, d)
        c, h, ice = mix(c, mix(hexc("#3a1608"), hexc("#6b2f14"), step(0.10, 0.03, s.edge)), dip), h * (1 - dip), np.maximum(ice, dip)
    # 스프링클: 서로 겹치지 않고 눈을 피해 놓인 짧은 막대
    rng = np.random.default_rng(40 + s.k)
    spr, col = np.zeros_like(s.u), np.zeros(s.u.shape + (3,), np.float32)
    tones = ["#ff5d8f", "#ffb62e", "#38b6ff", "#43c97a", "#9a6bff", "#ff7a45"]
    put = []
    pips = [(x / 100 - 0.5, 0.5 - y / 100) for x, y in PIPS[s.value]]
    for _ in range(2500):
        x, y = rng.uniform(-0.345, 0.345, 2)
        if len(put) >= 30:
            break
        if min(np.hypot(x - a, y - b) for a, b in pips) < PIP + 0.052 or any(np.hypot(x - a, y - b) < 0.078 for a, b in put):
            continue
        put.append((x, y))
        t = rng.uniform(0, np.pi)
        dx, dy = s.u - x, s.v - y
        al = np.clip(dx * np.cos(t) + dy * np.sin(t), -0.021, 0.021)
        r = np.hypot(dx - al * np.cos(t), dy - al * np.sin(t)) / 0.0115
        m = step(1.06, 0.94, r)
        if LV == 3 and len(put) % 2:  # 절반은 금빛 별
            m, dm = star5(s, x, y, 0.033, t)
            c = mix(c, hexc("#b8456b"), 0.5 * star5(s, x + 0.005, y - 0.006, 0.036, t)[0] * ice)
            col, spr, h = mix(col, mix(hexc("#ffb300"), hexc("#ffe777"), dm), m), np.maximum(spr, m), h + 0.012 * dm * m
            continue
        c = mix(c, hexc("#c98f9b"), 0.45 * step(1.9, 0.9, np.hypot(dx - 0.004 - al * np.cos(t), dy + 0.005 - al * np.sin(t)) / 0.0115) * ice * (1 - m))
        col = mix(col, hexc(tones[rng.integers(len(tones))]), m)
        spr = np.maximum(spr, m)
        h = h + 0.010 * np.sqrt(np.clip(1 - r * r, 0, 1))
    c = mix(c, col, spr)
    o = base(s, c, 0.80 - 0.46 * ice - 0.08 * spr, h=h)
    return inlay(s, o, "#2b0f07", 0.22)


def pebble(s):
    """조약돌: 강물에 닳은 짙은 청회색 돌. 석영 줄 하나가 지나가고 모서리 홈에 이끼가 앉았다"""
    p, far = s.p, quiet(s, 0.12 if LV == 1 else 0.055)
    f1, _, idx = worley(p * 24)
    c = mix(hexc("#3c4146"), hexc("#585e62"), step(-0.5, 0.6, cell_noise(s, 2.4, 5)))
    c = mix(c, ramp(idx, [(0, "#24272a"), (0.5, "#4c5155"), (0.85, "#7f8584"), (1, "#a9aca6")]), 0.45 * step(0.5, 0.2, f1))
    d = np.abs(p[..., 0] * 0.55 + p[..., 1] * 0.7 - p[..., 2] * 0.35 + 0.05 + 0.05 * cell_noise(s, 3, 4))
    wide = (0.046, 0.075, 0.105)[LV - 1]
    band = np.clip(step(wide, wide * 0.6, d) + 0.6 * step(0.008, 0.003, np.abs(d - wide - 0.026)), 0, 1) * far
    c = mix(c, hexc("#a98f62" if LV == 1 else "#cfcdbf"), 0.80 * band)  # 1단계 줄은 흰 눈과 섞이지 않는 누런 돌
    geode = np.zeros_like(s.u)
    if LV > 1:  # 돌이 갈라져 속의 수정이 드러난다: 2단계 물빛 수정, 3단계 자수정
        geode = step(wide, wide - 0.012, d) * step(PIP + 0.014, PIP + 0.020, s.rho)
        g1, g2, gi = worley(p * 15 + 3)
        tone = ramp(np.clip(gi * 0.75 + 0.25 * step(0.6, 0.0, d / wide), 0, 1), [(0, "#0f5a78"), (0.5, "#2fa9c4"), (1, "#a4f0f2")] if LV == 2 else [(0, "#3b1470"), (0.5, "#8b45d6"), (1, "#e3b8ff")])
        c = mix(c, tone * (0.55 + 0.45 * step(0.0, 0.10, g2 - g1))[..., None], geode)
        c = mix(c, hexc("#e8e4d6") if LV == 2 else hexc("#f0c36a"), step(0.012, 0.005, np.abs(d - wide)) * step(PIP + 0.014, PIP + 0.020, s.rho))
    moss = step(0.10, 0.5, cell_noise(s, 3.4, 5, 50) + 0.45 * step(0.13, 0.0, s.edge) - 0.04) * step(PIP + 0.01, PIP + 0.06, s.rho) * (1 - geode)
    tuft = fbm(p * 46, 3)
    c = mix(c, mix(hexc("#3f5a24"), hexc("#8fb04a"), step(-0.5, 0.6, tuft)), moss * 0.92)
    if LV > 1:  # 광맥 위의 눈도 다른 눈과 똑같이 희게 보이도록 둘레는 회색 돌이 아니라 가는 그늘이다
        c = c * (1 - 0.72 * step(PIP + 0.026, PIP + 0.012, s.rho) * step(wide + 0.05, wide + 0.02, d))[..., None]
    o = base(s, c, 0.46 - 0.15 * band + 0.42 * moss, h=0.0018 * cell_noise(s, 14, 4) + moss * (0.008 + 0.006 * tuft))
    if LV > 1:
        o["r"], o["h"] = mix(o["r"], 0.10, geode), o["h"] + geode * (0.030 * gi + 0.012 * (0.5 - g1)) - 0.010 * geode
    return inlay(s, o, "#fffdf6", 0.3)


def pixel_cube(s):
    """픽셀 큐브: 브라운관 화면. 눈은 켜진 화소가 계단처럼 모인 원이고, 테두리 도트는 어둡게 물러난다"""
    n = 32
    U, W = (s.u + 0.5) * n, (s.v + 0.5) * n
    i, j = np.floor(U), np.floor(W)
    fu, fv = U - i, W - j
    cu, cv = (i + 0.5) / n - 0.5, (j + 0.5) / n - 0.5
    ring = np.minimum(np.minimum(i, n - 1 - i), np.minimum(j, n - 1 - j))
    dot = step(0.0, 0.10, np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv)) - 0.05)
    far = np.min([np.hypot(cu - (np.round((x / 100) * n) / n - 0.5), cv - (0.5 - np.round((y / 100) * n) / n)) for x, y in PIPS[s.value]], axis=0)  # 화소 가운데에서 눈까지: 원이 계단으로 잘린다
    eye = np.maximum(((far < 0.105) & (far > 0)).astype(np.float32) * (0.35 + 0.65 * dot), s.pip * (0.72 + 0.28 * dot))
    lit = ((ring == 3) & (((i + j) % 2) == 0)).astype(np.float32) * dot * (1 - eye)
    col = ramp(((i + j + s.k * 3) % 12) / 12, [(0, "#4b6bff"), (0.5, "#ff2e93"), (1, "#ffb03f")])
    sub = np.clip(np.stack([1 - np.abs(fu * 3 - 0.5), 1 - np.abs(fu * 3 - 1.5), 1 - np.abs(fu * 3 - 2.5)], -1), 0.25, 1)
    c = mix(mix(hexc("#070a18") + 0.018 * sub * dot[..., None], col, lit * 0.55), hexc("#c8fbff"), eye)
    o = base(s, c, 0.30 + 0.25 * (1 - dot), h=0.0016 * dot, glow=np.clip(eye + 0.22 * lit, 0, 1))
    o["h"] = o["h"] * (1 - s.pip)
    return o


def _h01(i, j, k):
    x = np.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453
    return x - np.floor(x)


def parchment(s):
    """황동 리벳 양피지: 짐승 가죽 종이의 섬유결과 물 얼룩, 황동 귀싸개를 큰 못 네 개로 눌러 고정"""
    p = s.p
    age = step(0.26, 0.02, s.edge + 0.09 * cell_noise(s, 4, 5))
    fib = fbm(np.stack([s.u * 9 + 0.6 * cell_noise(s, 3, 3), s.v * 70, np.full_like(s.u, s.k * 3.0)], -1), 4)
    blot = cell_noise(s, 2.1, 5, 33)
    tide = np.exp(-(((blot - 0.16) / 0.030) ** 2)) + 0.45 * step(0.10, 0.22, blot)  # 마른 물 얼룩은 가장자리가 진하다
    c = mix(mix(hexc("#e6cf9a"), hexc("#f4e4bd"), step(-0.4, 0.5, cell_noise(s, 2.6, 4))), hexc("#a9763a"), 0.65 * age) * (1 + 0.10 * fib)[..., None]
    c = mix(c, hexc("#b98a4c"), 0.38 * np.clip(tide, 0, 1) * quiet(s, 0.05))
    frame = np.abs(box(s, 0.120))
    c = mix(c, hexc("#6b4218"), 0.75 * np.clip(step(0.0045, 0.002, frame) + step(0.0025, 0.001, np.abs(frame - 0.012)), 0, 1) * quiet(s, 0.03))
    au, av = np.abs(s.u), np.abs(s.v)
    corner = 0.745 - (au + av)  # 세모 귀싸개
    bz = np.minimum(corner, 1)
    band = np.clip(step(0.004, -0.004, bz) + step(0.030, 0.024, s.edge), 0, 1)
    dome = np.sqrt(np.clip(1 - (np.hypot(au - 0.408, av - 0.408) / 0.036) ** 2, 0, 1))
    brass = mix(hexc("#dba94a"), hexc("#8d5f22"), step(0.0, 0.6, cell_noise(s, 6, 4, 13)) * 0.6)
    c = c * (1 - 0.45 * step(0.022, 0.0, np.abs(bz)) * (1 - band))[..., None]
    c = mix(c, mix(brass, hexc("#ffe09a"), dome * 0.7), band)
    c = c * (1 - 0.5 * step(0.012, 0.0, np.abs(np.hypot(au - 0.408, av - 0.408) - 0.038)) * band * (dome <= 0))[..., None]
    o = base(s, c, mix(0.74 + 0.08 * fib, 0.27 + 0.06 * cell_noise(s, 20, 3), band), h=0.0010 * fib * (1 - band) + 0.007 * band + 0.022 * dome * band, metal=band)
    return inlay(s, o, "#3a1f0a", 0.25, ring="#c8933c")


def hanji(s):
    """한지: 닥나무 섬유가 엉긴 종이에 먹이 번진 먼 산. 능선은 눈 아래로 물러나고 아래로 갈수록 안개에 풀린다"""
    f = np.zeros_like(s.u)
    rng = np.random.default_rng(40 + s.k)
    for _ in range(110):
        x0, y0, a, L, b = rng.uniform(-0.55, 0.55), rng.uniform(-0.55, 0.55), rng.uniform(0, np.pi), rng.uniform(0.08, 0.34), rng.uniform(-2.5, 2.5)
        t = (s.u - x0) * np.cos(a) + (s.v - y0) * np.sin(a)
        w = -(s.u - x0) * np.sin(a) + (s.v - y0) * np.cos(a) - b * t * t
        f = np.maximum(f, step(0.0030, 0.0006, np.abs(w)) * step(L, L * 0.6, np.abs(t)) * rng.uniform(0.35, 1))
    c = mix(mix(hexc("#efe6d0"), hexc("#fbf6e8"), step(-0.5, 0.5, cell_noise(s, 5, 5))), hexc("#c7b487"), 0.55 * f)
    ink = np.zeros_like(s.u)
    x = s.u + s.k * 1.7
    bleed = 0.020 * cell_noise(s, 9, 4) + 0.010 * f  # 먹은 섬유를 따라 번진다
    for y0, amp, k, soft in ((-0.12, 0.10, 0.30, 0.060), (-0.23, 0.09, 0.55, 0.036), (-0.34, 0.07, 0.95, 0.020)):
        ridge = y0 + amp * 1.5 * fbm(np.stack([x * 2.1, np.full_like(x, y0 * 9), np.zeros_like(x)], -1), 3)
        d = ridge - s.v + bleed
        ink = np.maximum(ink, k * step(-soft * 0.5, soft, d) * (0.30 + 0.70 * np.exp(-np.maximum(d, 0) / 0.075)))
    ink = ink * (0.85 + 0.30 * cell_noise(s, 5, 4)) * step(0.0, 0.08, s.edge) * quiet(s, 0.06)
    gilt = np.zeros_like(s.u)
    if LV > 1:  # 하늘 끝에서 붉은 노을이 번져 내려오고, 3단계는 능선과 하늘에 금을 올린다
        dusk = step(0.10, 0.46, s.v + 0.10 * cell_noise(s, 3, 4, 12) + 1.2 * bleed) * quiet(s, 0.07)
        c = mix(c, mix(hexc("#e8734a"), hexc("#b3201a"), step(0.25, 0.50, s.v)), 0.88 * dusk)
    c = mix(c, hexc("#22242b"), np.clip(ink, 0, 1))
    if LV == 3:  # 능선을 금니로 긋고, 하늘에는 네모난 금박을 흩뿌린다
        for y0, amp in ((-0.12, 0.10), (-0.23, 0.09), (-0.34, 0.07)):
            ridge = y0 + amp * 1.5 * fbm(np.stack([x * 2.1, np.full_like(x, y0 * 9), np.zeros_like(x)], -1), 3)
            gilt = np.maximum(gilt, step(0.0105, 0.0070, np.abs(ridge - s.v)))
        rng = np.random.default_rng(90 + s.k)
        for _ in range(46):
            px, py, a, R = rng.uniform(-0.44, 0.44), rng.uniform(-0.05, 0.44), rng.uniform(0, 1.57), rng.uniform(0.007, 0.021)
            du, dv = np.abs((s.u - px) * np.cos(a) + (s.v - py) * np.sin(a)), np.abs(-(s.u - px) * np.sin(a) + (s.v - py) * np.cos(a))
            gilt = np.maximum(gilt, step(R, R - 0.003, np.maximum(du, dv)))
        gilt = gilt * step(PIP + 0.014, PIP + 0.020, s.rho) * step(0.02, 0.05, s.edge)
        c = mix(c, mix(hexc("#d9971f"), hexc("#ffd772"), step(-0.4, 0.4, cell_noise(s, 9, 3))), gilt)
    o = base(s, c, mix(0.90 - 0.08 * ink, 0.30, gilt), h=0.0030 * f + 0.0014 * cell_noise(s, 32, 3))
    return inlay(s, o, "#b3261c" if s.value == 1 else "#121114", 0.55)


def gold_ruby(s):
    """황금 루비: 금세공 틀에 깎은 루비를 물렸다. 햇살 새김은 눈 곁에서 비켜 매끈한 금으로 남는다"""
    o = gold(s)
    line = np.clip(step(0.0075, 0.0045, np.abs(box(s, 0.100))), 0, 1)
    mil = 0.5 + 0.5 * np.cos((s.u + s.v) * 150) * np.cos((s.u - s.v) * 150)
    inside = step(0.0, -0.01, box(s, 0.130))
    t, r = np.arctan2(s.v, s.u), np.hypot(s.u, s.v)
    ray = np.abs(np.sin(t * 20))
    leaf = inside * step(PIP + 0.045, PIP + 0.060, s.rho) * step(0.10, 0.16, r)
    o["h"] = o["h"] + 0.0024 * leaf * ray + 0.003 * line * mil
    o["c"] = mix(o["c"], hexc("#a9690f"), 0.38 * leaf * (1 - ray))
    prong = step(PIP + 0.026, PIP + 0.020, s.rho) * step(PIP + 0.001, PIP + 0.005, s.rho)
    o["h"] = o["h"] + 0.007 * prong
    o["c"] = mix(o["c"], hexc("#ffe39a"), prong)
    o = inlay(s, o, "#8c0719", 0.05)
    # 보석의 컷: 가운데 팔각 테이블과 그 둘레의 면이 저마다 다른 밝기
    x0 = [(x / 100 - 0.5, 0.5 - y / 100) for x, y in PIPS[s.value]]
    near = np.argmin([np.hypot(s.u - a, s.v - b) for a, b in x0], axis=0)
    a, b = np.take([x[0] for x in x0], near), np.take([x[1] for x in x0], near)
    an, rr = np.arctan2(s.v - b, s.u - a) / (np.pi / 4), s.rho / PIP
    sec = np.floor(an + 0.5)
    table = rr * np.cos((an - sec) * np.pi / 4) < 0.50
    lum = np.where(table, 0.55 + 0.5 * ((s.v - b) - (s.u - a)) / PIP, 0.35 + 0.65 * (0.5 + 0.5 * np.cos((sec - 3) * np.pi / 4)) * np.where((sec % 2) == 0, 1.0, 0.7))
    o["c"] = mix(o["c"], ramp(np.clip(lum, 0, 1), [(0, "#30000a"), (0.6, "#a00820"), (1, "#f0384c")]), s.pip)
    return o


def pearl(s):
    """바다 진주: 진주층의 얇은 결과 산호 금테"""
    p = s.p
    lay = 0.5 + 0.5 * np.sin(fbm(p * 1.6 + 3, 4) * 26)
    c = mix(ramp(step(-0.6, 0.6, cell_noise(s, 1.5, 3, 5)), [(0, "#f0cfdc"), (0.5, "#e6eeec"), (1, "#a9dfe2")]), hexc("#bfe6e4"), 0.18 * lay)
    line = step(0.0062, 0.0040, np.abs(box(s, 0.108)))
    c = mix(c, hexc("#e8bd62"), line)
    o = base(s, c, mix(0.14 + 0.05 * lay, 0.2, line), h=0.0006 * lay + 0.004 * line, metal=line)
    if LV > 1:  # 금테 안쪽으로 진주를 한 알씩 꿰고, 3단계는 빈자리에 분홍 조개가 붙는다
        L, n = 0.5 - 0.140, 11
        big = np.maximum(np.abs(s.u), np.abs(s.v))
        run = np.where(np.abs(s.u) > np.abs(s.v), s.v, s.u) / (2 * L) * (n - 1)
        q = np.hypot((run - np.round(run)) * 2 * L / (n - 1), big - L) / 0.0290
        q = np.where(np.abs(np.round(run)) <= (n - 1) / 2, q, 9)
        m, dm = step(1.04, 0.92, q) * step(PIP + 0.004, PIP + 0.010, s.rho), np.sqrt(np.clip(1 - q * q, 0, 1))
        o["c"] = mix(o["c"] * (1 - 0.35 * step(1.5, 0.9, q) * (1 - m))[..., None], mix(hexc("#c9b6c2"), hexc("#fffaf4"), dm), m)
        o["h"], o["r"], o["m"] = mix(o["h"], 0.026 * dm, m), mix(o["r"], 0.10, m), o["m"] * (1 - m)
    if LV == 3:  # 진주층에 물결 비늘을 새기고 골마다 산호빛을 채운다
        R, inside = 0.112, step(0.0, -0.010, box(s, 0.178)) * step(PIP + 0.018, PIP + 0.046, s.rho)
        done, line, tint = np.zeros_like(s.u), np.zeros_like(s.u), np.zeros_like(s.u)
        for row in range(-5, 7):  # 아래 줄이 위 줄을 덮는다
            y = s.v + 0.36 - (5 - row) * R * 0.5 + R * 0.0
            x = (s.u / (2 * R) + 0.5 * (row % 2)) % 1 * 2 * R - R
            rr = np.hypot(x, y) / R
            m = (rr < 1) * (y > -R * 0.02 - R)
            line = np.where(m, np.max([step(0.075, 0.045, np.abs(rr - k)) for k in (0.95, 0.62, 0.30)], 0), line)
            tint = np.where(m, rr, tint)
        o["c"] = mix(o["c"], mix(hexc("#ffb3b8"), hexc("#fff3ee"), np.clip(tint, 0, 1)), 0.75 * inside)
        o["c"], o["h"] = mix(o["c"], hexc("#e0566f"), 0.85 * line * inside), o["h"] - 0.004 * line * inside
    return inlay(s, o, "#0f6f86", 0.12, ring="#f3d58a")


def holly(s, x0, y0, R):
    """호랑가시 잎 두 장과 열매 세 알: (잎 가면, 잎맥, 열매 가면, 열매 봉긋함)"""
    leaf, rib, ber, dome = (np.zeros_like(s.u) for _ in range(4))
    for a in (np.radians(28), np.radians(152)):
        x, y = (s.u - x0) * np.cos(a) + (s.v - y0) * np.sin(a), -(s.u - x0) * np.sin(a) + (s.v - y0) * np.cos(a)
        t = np.clip((x - 0.10 * R) / (0.95 * R), 0, 1)
        half = R * 0.34 * np.sqrt(np.sin(np.pi * t)) * (1 - 0.42 * np.abs(np.sin(np.pi * 3 * t)))  # 가시처럼 뾰족한 물결 가장자리
        m = step(0.0, 0.0035, half - np.abs(y)) * (t > 0) * (t < 1)
        leaf = np.maximum(leaf, m)
        rib = np.maximum(rib, m * np.maximum(step(0.0030, 0.0012, np.abs(y)), 0.6 * step(0.0022, 0.0008, np.abs(((x - np.abs(y)) / (0.16 * R)) % 1 - 0.5) * 0.16 * R)))
    for bx, by in ((-0.13, -0.10), (0.14, -0.12), (0.0, 0.12)):
        d = np.hypot(s.u - x0 - bx * R, s.v - y0 - by * R) / (0.155 * R)
        ber, dome = np.maximum(ber, step(1.04, 0.94, d)), np.maximum(dome, np.sqrt(np.clip(1 - d * d, 0, 1)))
    return leaf, rib, ber, dome


def christmas(s):
    """홀리: 짙은 초록 옻칠에 금테를 두르고 호랑가시 잎과 붉은 열매를 도드라지게 올렸다. 눈은 눈송이 같은 상아빛"""
    c = mix(hexc("#0b5a33"), hexc("#137a48"), step(-0.5, 0.5, cell_noise(s, 2.5, 4)))
    au = step(0.0095, 0.0055, np.abs(box(s, 0.092)))
    f1, _, idx = worley(s.p * 30 + 4)
    au = np.maximum(au, step(0.22, 0.10, f1) * (idx > 0.88) * quiet(s, 0.04) * 0.9)
    h, rough = 0.0025 * au, mix(0.16 + smudge(s, 0.6), 0.24, au)
    spots = {1: ((-0.215, 0.225, 0.21), (0.215, -0.205, 0.21)), 2: ((0.215, 0.195, 0.23), (-0.215, -0.235, 0.23)), 3: ((0.215, 0.195, 0.21), (-0.215, -0.235, 0.21)), 4: ((0.0, -0.02, 0.24),), 5: (), 6: ((0.0, -0.01, 0.135),)}[s.value]
    if s.value in (2, 3):  # 두 눈의 대각선과 반대 귀
        spots = tuple((x, y, R) for x, y, R in ((0.215, 0.205, spots[0][2]), (-0.215, -0.225, spots[0][2])))
    c = mix(c, hexc("#f0c65e"), au)
    metal = au
    for x0, y0, R in spots:
        leaf, rib, ber, dome = holly(s, x0, y0, R)
        c = mix(c, mix(hexc("#073d20"), hexc("#efc765"), rib), leaf)
        edge = leaf * (1 - leaf) * 4
        c = mix(c, hexc("#efc765"), np.clip(edge, 0, 1))
        metal = mix(metal, np.maximum(rib, np.clip(edge, 0, 1)), leaf)
        c = mix(c, mix(hexc("#8f0618"), hexc("#f0303f"), dome), ber)
        metal, h = metal * (1 - ber), h + 0.004 * leaf + 0.018 * dome * ber
        rough = mix(rough, 0.12, ber)
    return inlay(s, base(s, c, rough, h=h, metal=metal), "#fff8ea", 0.14, ring="#f5d98c")


MATS2 = dict(
    pastel_pink=glaze("#ffdbe6", "#f7a8c1", "#e2789b", "#7a2346"), pastel_sky=glaze("#dcefff", "#9fcdf6", "#5f9fd8", "#1d3f66"), pastel_lemon=glaze("#fff6cb", "#fbdc72", "#f3c64e", "#5c4a00"),
    pastel_lavender=glaze("#efe5ff", "#c6aef2", "#9474cf", "#3d2470"), pastel_peach=glaze("#ffe6d3", "#fbb68c", "#e4855a", "#6b2c0c"), mint=glaze("#dcf7ec", "#8fdcbf", "#4faf8f", "#123d31"),
    ink=lacquer, sunset=sunset, royal=royal, wood_oak=oak, marble_white=marble_white, carbon=carbon, sapphire=gem("#1740a6"), emerald=gem("#0f7a4f"), glass_blue=gem("#cfe6ff", "#fbfdff"), glass_amber=gem("#ffd9a0", "#fffaf0"),
    silver=brushed("#e6ecf6", "#8391a8", "#2a3140", "#0a0a0c", axis="line"), bronze=brushed("#e09a5c", "#8a4f24", "#3c1f0c", "#0b0a0a", patina="#4f9a86"), aurora=aurora, neon_pink=neon("#ff4fcf", "#120d18"), neon_green=neon("#39ff88", "#0b120e"),
    neon_cyan=neon("#27d7ff", "#0a121a"), hologram=hologram, thunder=thunder, cookie=cookie, pebble=pebble, pixel_cube=pixel_cube, brass_parchment=parchment, ink_hanji=hanji, gold_ruby=gold_ruby, sea_pearl=pearl, christmas=christmas)

MATS = dict(**MATS2, abyss=abyss, classic=classic, wood_walnut=walnut, marble_black=marble_black, gold=gold, ruby=ruby, frost=frost, lava=lava, galaxy=galaxy, heaven_wing=heaven, hell_ember=hell)


def bake(name, n):
    global LV
    kind, _, lv = name.partition("-")
    LV = int(lv or 1)
    cells = [Cell(k, n) for k in range(6)]
    C, S_, A = [], [], []
    for s in cells:
        o = MATS[kind](s)
        # 홈 가장자리와 바닥의 차폐, 모서리 닳음은 모든 주사위에 공통
        ao = 1 - 0.38 * step(PIP + 0.02, PIP - 0.004, s.rho) * (1 - s.pip) - 0.30 * s.pip * step(PIP * 0.35, PIP, s.rho)
        gy, gx = np.gradient(o["h"], 1.0 / n)
        nx, ny = -gx, gy  # v는 위로 증가
        l = np.sqrt(nx * nx + ny * ny + 1)
        c = np.clip(o["c"] * ao[..., None], 0, 1)
        c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-6), 1 / 2.4) - 0.055)
        C.append(c)
        S_.append(np.dstack([nx / l * 0.5 + 0.5, ny / l * 0.5 + 0.5, np.clip(o["r"], 0.03, 1)]))
        A.append(np.dstack([o["m"], o["g"], o.get("b", o["g"])]))
    at = lambda L: (np.clip(np.vstack([np.hstack(L[:3]), np.hstack(L[3:])]), 0, 1) * 255 + 0.5).astype(np.uint8)
    col, sur, aux = at(C), at(S_), at(A)
    sheets = dict(c=col, s=sur)
    if aux[..., 0].any() and aux[..., 0].min() < 255 or aux[..., 1].any():  # 금속·빛 가면이 있는 것만 세 번째 장
        sheets["m"] = aux
    for drop in (0, 8, 16, 24, 32, 40):  # 잔무늬가 촘촘한 것만 표면과 가면부터 품질을 내려 한 종류 220KB 안에 넣는다
        size = []
        for k, im in sheets.items():
            Image.fromarray(im).save(f"{OUT}/{name}.{k}.webp", quality=dict(c=88 - drop // 3, s=88 - drop, m=80 - drop)[k], method=6)
            size.append(os.path.getsize(f"{OUT}/{name}.{k}.webp"))
        if sum(size) < 220 * 1024:
            break
    print(name, size, flush=True)


if __name__ == "__main__":
    names = list(MATS) if sys.argv[1] == "all" else sys.argv[1].split(",")
    from concurrent.futures import ProcessPoolExecutor

    with ProcessPoolExecutor(4) as ex:
        list(ex.map(bake, names, [int(sys.argv[2]) if len(sys.argv) > 2 else 320] * len(names)))
