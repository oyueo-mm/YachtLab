"""주사위 재질 굽기. 여섯 면을 3x2 아틀라스 한 장에 담는다(칸 순서와 방향은 three.js BoxGeometry와 같음).
사용: python bake_dice.py <이름|all> [칸 크기]
결과: src/lab/graphics/assets/dice/<이름>.{c,s}.webp   c = 색, s = 노멀 xy + 거칠기(파랑), m = 금속(빨강)·빛 또는 서리(초록)"""
import os, sys
import numpy as np
from PIL import Image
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
def classic(s):
    c = mix(hexc("#f7f4ee"), hexc("#fdfcf9"), step(-0.5, 0.5, fbm(s.p * 2.2, 3)))
    return inlay(s, base(s, c, 0.24 + smudge(s)), "#101114", 0.12)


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
    o = base(s, c, 0.36 + 0.12 * fib + 0.2 * pore, h=0.0010 * fib - 0.0030 * pore)
    return inlay(s, o, "#f0e2c6", 0.3)


def veins(p, scale, warp, width, seed):
    q = p * scale + seed + warp * np.stack([fbm(p * scale * 0.9 + seed + k * 13, 5) for k in range(3)], -1)
    return step(width, 0.0, np.abs(noise(q)))


def marble_black(s):
    p = s.p
    big = veins(p, 1.5, 1.5, 0.030, 3.0) * step(-0.25, 0.35, fbm(p * 1.7 + 8, 3))
    mid = veins(p, 2.9, 1.2, 0.028, 21.0) * step(-0.1, 0.5, fbm(p * 2.3 + 2, 3)) * 0.65
    fine = veins(p, 6.5, 0.9, 0.035, 40.0) * step(0.0, 0.5, fbm(p * 3 + 30, 3)) * 0.35
    halo = veins(p, 1.5, 1.5, 0.16, 3.0) * 0.16
    v = np.clip(big + mid + fine, 0, 1)
    c = mix(mix(hexc("#0c0c0f"), hexc("#23232a"), step(-0.6, 0.6, fbm(p * 3.2, 5))), hexc("#8a8790"), halo)
    c = mix(c, mix(hexc("#e9e4da"), hexc("#c9a062"), step(0.0, 0.6, fbm(p * 2 + 50, 2))), v * 0.92)
    return inlay(s, base(s, c, 0.13 + 0.1 * v + smudge(s, 0.6)), "#f4efe4", 0.2)


def gold(s):
    p = s.p
    scr = fbm(np.stack([s.u * 7, s.v * 190, np.full_like(s.u, s.k * 3.0)], -1), 3)
    wear = step(0.10, 0.0, s.edge)
    patina = step(-0.05, 0.7, fbm(p * 4 + 4, 5)) * (1 - wear)
    c = mix(hexc("#ffd169"), hexc("#dba038"), patina * 0.6)
    line = step(0.010, 0.004, np.abs(box(s, 0.125)))
    c = mix(c, hexc("#7a4a0c"), line * 0.75)
    o = base(s, c, 0.21 + 0.07 * scr - 0.07 * wear + 0.08 * patina + 0.2 * line, h=0.0007 * scr * (1 - wear) - 0.006 * line, metal=1.0)
    return inlay(s, o, "#0a0a0c", 0.14)


def ruby(s):
    c = np.broadcast_to(hexc("#b3122e"), s.p.shape)
    return inlay(s, base(s, c, 0.05 + 0.3 * step(0.45, 0.7, fbm(s.p * 9, 4)) * 0.2), "#fff4ea", 0.25)


def frost(s):
    p = s.p
    f1, f2, _ = worley(p * 1.7 + 0.35 * np.stack([fbm(p * 3 + k * 5, 3) for k in range(3)], -1))
    crack = step(0.022, 0.0, f2 - f1) * step(-0.2, 0.3, fbm(p * 2 + 40, 3))
    rime = np.clip(step(0.17, 0.02, s.edge + 0.07 * fbm(p * 7, 4)) + 0.35 * step(0.15, 0.7, fbm(p * 5 + 9, 5)), 0, 1)
    nd = ridged(p * V(26, 26, 26), 3)
    c = mix(hexc("#a9d8f2"), hexc("#f6fcff"), np.clip(rime * 0.85 + crack * 0.6, 0, 1))
    o = base(s, c, 0.10 + 0.5 * rime + 0.1 * crack, h=0.0035 * rime * nd - 0.003 * crack, glow=rime * 0.82 + crack * 0.35)  # g = 서리의 불투명도
    return inlay(s, o, "#0e3954", 0.2, glow=1.0)


def lava(s):
    p = s.p
    q = p * 3.1 + 0.55 * np.stack([fbm(p * 2.4 + k * 5, 4) for k in range(3)], -1)
    f1, f2, idx = worley(q)
    e = f2 - f1
    f1b, f2b, _ = worley(q * 2.3 + 11)
    fine = step(0.07, 0.0, f2b - f1b) * step(-0.1, 0.5, fbm(p * 2 + 3, 3))
    hot = np.clip(step(0.20, 0.0, e) ** 1.6 + 0.55 * fine, 0, 1)
    rock = fbm(p * 11, 6)
    c = mix(hexc("#1a1210"), hexc("#4a3a34"), step(-0.5, 0.7, rock)) * (0.75 + 0.5 * idx)[..., None]
    c = mix(c, hexc("#2a0a04"), hot)
    lit = step(0.085, 0.0, e) + 0.6 * step(0.035, 0.0, f2b - f1b) * step(0.0, 0.5, fbm(p * 2 + 3, 3))
    o = base(s, c, 0.82 - 0.2 * hot, h=0.016 * step(0.0, 0.22, e) + 0.010 * rock * step(0.02, 0.2, e), glow=np.clip(lit * 0.9 + 0.32 * hot, 0, 1))
    return inlay(s, o, "#ffe9d6", 0.3)


def galaxy(s):
    c = np.broadcast_to(hexc("#0c0a24"), s.p.shape)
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
            line = mix(line, np.maximum(step(0.005, 0.0, np.abs(half - np.abs(w))), step(0.0025, 0.0, np.abs(w)) * 0.7), up)
    return h, line


def heaven(s):
    p = s.p
    v = veins(p, 1.3, 1.4, 0.045, 5.0) * 0.55 + veins(p, 3.1, 1.1, 0.04, 31.0) * 0.28 + veins(p, 1.3, 1.4, 0.3, 5.0) * 0.12
    c = mix(mix(hexc("#f6f0e2"), hexc("#fffaf0"), step(-0.5, 0.5, fbm(p * 2.4, 4))), hexc("#a99f8c"), np.clip(v, 0, 1))
    inside = step(0.004, -0.004, box(s, 0.125))
    wing, line = feather_wings(s)
    wing, line = wing * inside, line * inside
    c = c * (1 - 0.20 * line)[..., None]
    b1, b2 = np.abs(box(s, 0.105)), np.abs(box(s, 0.132))
    rail = np.clip(step(0.0085, 0.0055, b1) + step(0.0035, 0.0015, b2), 0, 1)
    # 네 귀의 소용돌이 장식
    cx, cy = 0.5 - 0.158 - np.abs(s.u), 0.5 - 0.158 - np.abs(s.v)
    r, th = np.hypot(cx, cy), np.arctan2(cy, cx)
    sp = np.abs(((r / 0.0115 - th / (2 * np.pi) * 1.0) % 1.0) - 0.5)
    scroll = step(0.30, 0.18, sp) * step(0.036, 0.033, r)
    au = np.clip(rail + scroll, 0, 1)
    o = base(s, mix(c, hexc("#e9b84e"), au), mix(0.17 + 0.1 * line, 0.2, au), h=0.010 * wing * (1 - au) + 0.004 * au, metal=au * 0.55)
    return inlay(s, o, "#e3ac3c", 0.2, 0.5, ring="#f7dc95")


def hell(s):
    p = s.p
    f1, f2, idx = worley(p * 2.1 + 0.25 * np.stack([fbm(p * 2 + k * 4, 3) for k in range(3)], -1))
    chip = f1 * 1.0 + 0.05 * np.sin(f1 * 60 + 3 * noise(p * 4))  # 흑요석의 조개껍질 같은 깨짐면
    q = p * 2.6 + 0.7 * np.stack([fbm(p * 2.8 + 20 + k * 5, 4) for k in range(3)], -1)
    a, b, _ = worley(q)
    gate = step(-0.05, 0.4, fbm(p * 1.9 + 14, 3))
    e = b - a
    core, halo = step(0.030, 0.0, e) * gate, step(0.17, 0.0, e) * gate
    c = mix(hexc("#07060a"), hexc("#1b1420"), step(-0.5, 0.6, fbm(p * 3, 4)))
    c = mix(c, hexc("#350703"), halo * 0.8)
    rail = step(0.0075, 0.0045, np.abs(box(s, 0.108)))
    c = mix(c, hexc("#7c4a2a"), rail)
    o = base(s, c, mix(0.10 + 0.3 * halo, 0.32, rail), h=0.030 * chip * (1 - rail) - 0.008 * step(0.06, 0, e) * gate + 0.004 * rail, metal=rail, glow=np.clip(core + 0.22 * halo ** 2, 0, 1) * (1 - rail))
    d = np.clip(s.rho / PIP, 0, 1)
    o = inlay(s, o, "#ff9a3a", 0.35, glow=1.0, ring="#8a5232")
    o["g"] = np.where(s.pip > 0.5, 1.0 - 0.45 * d ** 2, o["g"])
    return o


MATS = dict(classic=classic, wood_walnut=walnut, marble_black=marble_black, gold=gold, ruby=ruby, frost=frost, lava=lava, galaxy=galaxy, heaven_wing=heaven, hell_ember=hell)


def bake(name, n):
    cells = [Cell(k, n) for k in range(6)]
    C, S_, A = [], [], []
    for s in cells:
        o = MATS[name](s)
        # 홈 가장자리와 바닥의 차폐, 모서리 닳음은 모든 주사위에 공통
        ao = 1 - 0.38 * step(PIP + 0.02, PIP - 0.004, s.rho) * (1 - s.pip) - 0.30 * s.pip * step(PIP * 0.35, PIP, s.rho)
        gy, gx = np.gradient(o["h"], 1.0 / n)
        nx, ny = -gx, gy  # v는 위로 증가
        l = np.sqrt(nx * nx + ny * ny + 1)
        c = np.clip(o["c"] * ao[..., None], 0, 1)
        c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-6), 1 / 2.4) - 0.055)
        C.append(c)
        S_.append(np.dstack([nx / l * 0.5 + 0.5, ny / l * 0.5 + 0.5, np.clip(o["r"], 0.03, 1)]))
        A.append(np.dstack([o["m"], o["g"], o["g"]]))
    at = lambda L: (np.clip(np.vstack([np.hstack(L[:3]), np.hstack(L[3:])]), 0, 1) * 255 + 0.5).astype(np.uint8)
    col, sur, aux = at(C), at(S_), at(A)
    Image.fromarray(col).save(f"{OUT}/{name}.c.webp", quality=88, method=6)
    Image.fromarray(sur).save(f"{OUT}/{name}.s.webp", quality=88, method=6)
    size = [os.path.getsize(f"{OUT}/{name}.{k}.webp") for k in "cs"]
    if aux[..., 0].any() and aux[..., 0].min() < 255 or aux[..., 1].any():  # 금속·빛 가면이 있는 것만 세 번째 장
        Image.fromarray(aux).save(f"{OUT}/{name}.m.webp", quality=80, method=6)
        size.append(os.path.getsize(f"{OUT}/{name}.m.webp"))
    print(name, size, flush=True)


if __name__ == "__main__":
    names = list(MATS) if sys.argv[1] == "all" else sys.argv[1].split(",")
    from concurrent.futures import ProcessPoolExecutor

    with ProcessPoolExecutor(4) as ex:
        list(ex.map(bake, names, [int(sys.argv[2]) if len(sys.argv) > 2 else 320] * len(names)))
