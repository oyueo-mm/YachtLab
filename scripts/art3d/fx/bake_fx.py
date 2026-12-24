"""착지 효과를 유체로 계산해 연속 그림(플립북) 한 장으로 굽는다. 기기에서는 그림 한 칸을 보여 줄 뿐이라 비용이 사각형 하나다.
위에서 내려다본 판 위로 주사위가 떨어져 공기를 밀어낼 때를 푼다: 비압축 유체(FFT 투영) + 소용돌이 보강 + 온도. 불티·얼음 조각은 같은 바람에 실려 간다.
빛은 왼쪽 위(공통 기준). 사용: python bake_fx.py <이름|all>
결과: src/lab/graphics/assets/fx/<이름>.webp, 32칸(8x4), 색은 알파를 곱해 둔 값(밝은 빛은 알파가 작다)."""
import os, sys
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
from PIL import Image

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../src/lab/graphics/assets/fx"))
os.makedirs(OUT, exist_ok=True)
N, TILE, COLS, ROWS, SUB = 320, 176, 8, 4, 4
ax = (np.arange(N, dtype=np.float32) + 0.5) / N * 2 - 1
X, Y = np.meshgrid(ax, ax)  # y는 아래로
RR, TH = np.hypot(X, Y), np.arctan2(Y, X)
KX, KY = np.meshgrid(np.fft.rfftfreq(N, 1 / N), np.fft.fftfreq(N, 1 / N))
K2 = KX**2 + KY**2
K2[0, 0] = 1
I0 = np.stack(np.meshgrid(np.arange(N), np.arange(N), indexing="ij")).astype(np.float32)
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def ang(rng, lo, hi, p=1.0):
    """각도만의 매끄러운 잡음 -1..1: 고리가 완벽한 원이 되지 않게 한다"""
    r = sum(rng.normal() * np.cos(k * TH + rng.uniform(0, 6.28)) / k**p for k in range(lo, hi))
    return r / np.abs(r).max()


def solve(rng, push, curl, drag, spin=0.0):
    """시간 단계마다 (속도, 발산원)을 내놓는 풀이기. 단위: 화면 반폭 = 1, 시간 = 초"""
    u = np.zeros((2, N, N), np.float32)
    dt = 1 / 30 / SUB
    t = 0.0

    def adv(f, order=1):
        c = I0 - np.stack([u[1], u[0]]) * dt * N / 2
        return map_coordinates(f, c, order=order, mode="constant", prefilter=order > 1)

    def force(fx, fy):
        u[0] += fx * dt
        u[1] += fy * dt

    kick = push * (1 + 0.42 * ang(rng, 5, 30, 0.35)) * step(0.02, 0.16, RR) * np.exp(-((RR / 0.34) ** 2))
    u[0], u[1] = kick * np.cos(TH) - spin * kick * np.sin(TH), kick * np.sin(TH) + spin * kick * np.cos(TH)
    jitter = gaussian_filter(rng.normal(size=(2, N, N)), (0, 4, 4)).astype(np.float32)
    u += jitter / jitter.std() * push * 0.10 * np.exp(-((RR / 0.4) ** 2))

    stir = [np.stack([np.gradient(p, axis=0), -np.gradient(p, axis=1)]) for p in (octaves(rng, 6, 26, 0.8), octaves(rng, 6, 26, 0.8))]
    stir = [q / q.std() for q in stir]

    def advance(src):
        nonlocal u, t
        m = np.exp(-(((RR - 0.42) / 0.3) ** 2)) * push * 2.4 * np.exp(-2.2 * t)
        q = stir[0] * np.cos(t * 5) + stir[1] * np.sin(t * 5)
        force(q[0] * m, q[1] * m)
        w = np.gradient(u[1], axis=1) - np.gradient(u[0], axis=0)
        gy, gx = np.gradient(np.abs(w))
        l = np.hypot(gx, gy) + 1e-5
        force(curl * gy / l * w * 60, -curl * gx / l * w * 60)
        u = np.stack([adv(u[0]), adv(u[1])])
        U, V = np.fft.rfft2(u[0]), np.fft.rfft2(u[1])
        D = (KX * U + KY * V) / K2
        # 발산원 src: 뜨거운 공기가 부풀며 바깥으로 민다
        P = np.fft.rfft2(src) / K2 / (1j * np.pi)
        D[0, 0] = P[0, 0] = 0
        u = np.stack([np.fft.irfft2(U - KX * D + KX * P, s=(N, N)), np.fft.irfft2(V - KY * D + KY * P, s=(N, N))]).astype(np.float32)
        u *= np.exp(-drag * dt)
        t += dt
        return t

    return adv, advance, dt, lambda: u


def octaves(rng, lo=5, hi=60, slope=1.0):
    """이어 붙는 2차원 잡음판, 표준편차 1"""
    f = np.fft.rfft2(rng.normal(size=(N, N)))
    k = np.sqrt(K2)
    f *= np.where((k >= lo) & (k <= hi), k ** -(1 + slope), 0)
    r = np.fft.irfft2(f, s=(N, N)).astype(np.float32)
    return r / r.std()


class Grain:
    """세밀한 결: 잡음판의 좌표를 바람에 실어 나른다. 격자가 못 푸는 작은 소용돌이 무늬가 흐름을 따라 늘어나고 감긴다"""

    def __init__(s, rng, **k):
        s.tex, s.c = octaves(rng, **k), np.stack([Y, X]).astype(np.float32)

    def move(s, adv):
        s.c = np.stack([adv(s.c[0]), adv(s.c[1])])

    def __call__(s):
        return map_coordinates(s.tex, (s.c + 1) * N / 2, order=1, mode="wrap")


class Specks:
    """바람에 실려 가는 알갱이"""

    def __init__(s, rng, n, speed, life, size, r0=0.16):
        a = rng.uniform(0, 2 * np.pi, n)
        s.p = np.stack([np.cos(a), np.sin(a)]) * rng.uniform(r0 * 0.6, r0, n)
        s.v = np.stack([np.cos(a), np.sin(a)]) * rng.uniform(*speed, n) * rng.uniform(0.3, 1, n)
        s.life, s.size, s.age, s.seed = rng.uniform(*life, n), rng.uniform(*size, n) * rng.uniform(0.5, 1, n), 0.0, rng.uniform(0, 1, n)

    def move(s, u, dt, drag=3.0, follow=5.0):
        c = np.clip((s.p[::-1] + 1) * N / 2, 0, N - 1)
        w = np.stack([map_coordinates(u[k], c, order=1) for k in (0, 1)])
        s.v += (w - s.v) * min(1, follow * dt) - s.v * drag * dt * 0.3
        s.p += s.v * dt
        s.age += dt

    def draw(s, shutter=0.02):
        """작은 빛줄기로 쌓은 밝기"""
        im = np.zeros((N, N), np.float32)
        k = np.clip(1 - s.age / s.life, 0, 1)
        for q in np.linspace(-0.5, 0.5, 7):
            x, y = (s.p - s.v * shutter * q + 1) * N / 2
            for i in range(len(k)):
                if k[i] <= 0:
                    continue
                r = max(1, int(s.size[i] * 3))
                xi, yi = int(x[i]), int(y[i])
                if not (r < xi < N - r - 1 and r < yi < N - r - 1):
                    continue
                gx, gy = np.arange(xi - r, xi + r + 1) - x[i], np.arange(yi - r, yi + r + 1) - y[i]
                im[yi - r : yi + r + 1, xi - r : xi + r + 1] += np.exp(-(gx[None] ** 2 + gy[:, None] ** 2) / s.size[i] ** 2) * k[i] / 7 * 2.2
        return im


def lin(h):
    return np.array([(int(h[k : k + 2], 16) / 255) ** 2.2 for k in (1, 3, 5)], np.float32)


def ramp(x, stops):
    p = [s[0] for s in stops]
    c = np.array([s[1] if not isinstance(s[1], str) else lin(s[1]) for s in stops])
    return np.stack([np.interp(x, p, c[:, k]) for k in range(3)], -1).astype(np.float32)


def shade(d, k=9.0):
    """연기 덩어리의 입체감: 두께를 높이로 보고 왼쪽 위 빛을 비춘다"""
    h = gaussian_filter(np.sqrt(np.maximum(d, 0)), 2.2)
    gy, gx = np.gradient(h)
    n = np.stack([-gx * k, -gy * k, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=0)
    return np.clip(n[0] * -0.42 + n[1] * -0.55 + n[2] * 0.72, 0, 1)


def pack(name, frames):
    s = np.zeros((TILE * ROWS, TILE * COLS, 4), np.uint8)
    for i, (rgb, a) in enumerate(frames):
        edge = step(1.0, 0.86, np.maximum(np.abs(X), np.abs(Y)))[..., None]
        rgb = np.clip(1 - np.exp(-rgb * edge), 0, 1) ** (1 / 2.2)
        im = np.dstack([rgb, np.clip(a[..., None] * edge, 0, 1)])
        im = np.stack([np.asarray(Image.fromarray(im[..., k].astype(np.float32)).resize((TILE - 2, TILE - 2), Image.LANCZOS)) for k in range(4)], -1)
        y, x = i // COLS * TILE + 1, i % COLS * TILE + 1
        s[y : y + TILE - 2, x : x + TILE - 2] = (np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(s).save(f"{OUT}/{name}.webp", quality=80, alpha_quality=80, method=6, exact=True)
    print(name, os.path.getsize(f"{OUT}/{name}.webp"), flush=True)


FR = COLS * ROWS


def fire():
    rng = np.random.default_rng(5)
    adv, advance, dt, vel = solve(rng, 4.6, 0.34, 1.7)
    edge = RR - 0.045 * ang(rng, 3, 20, 0.7)
    g = Grain(rng, lo=5, hi=70, slope=0.55)
    T = 2.1 * step(0.29, 0.17, edge) * (0.35 + 0.65 * step(0.06, 0.20, RR)) * np.clip(1 + 0.35 * g.tex, 0.2, 2)
    D = T * 0.35
    sp = Specks(rng, 70, (0.8, 3.2), (0.35, 0.95), (0.7, 1.35))
    out = []
    for f in range(FR):
        for _ in range(SUB):
            t = advance(T * 7.0 * np.exp(-3.2 * f / FR))
            T, D = adv(T), adv(D)
            g.move(adv)
            T = T * np.exp(-dt * 7 * np.exp(-((RR / 0.24) ** 2)))
            T *= np.exp(-dt * (1.9 + 1.7 * (T < 0.8)))
            D = D + T * dt * 0.7
            D *= np.exp(-dt * 1.7)
            sp.move(vel(), dt)
        n = g()
        k = np.maximum(T, 0) * np.clip(1.0 + 0.50 * n, 0.08, 2.4)
        D_ = D * np.clip(1 + 0.42 * n, 0.1, 2)
        glow = gaussian_filter(k, 12) * 0.35
        rgb = ramp(k + 0.0 * glow, [(0, (0, 0, 0)), (0.18, (0.10, 0.004, 0)), (0.45, (0.85, 0.09, 0.006)), (0.8, (2.4, 0.62, 0.05)), (1.25, (4.2, 2.0, 0.45)), (2.2, (6, 4.6, 2.2))])
        rgb += glow[..., None] * np.array([0.9, 0.16, 0.02])
        smoke = np.clip(D_ * 0.62, 0, 0.6)
        lit = shade(D_)
        a = np.clip(smoke + step(0.15, 0.9, k) * 0.45, 0, 0.9)
        rgb += (smoke * (0.05 + 0.12 * lit))[..., None] * np.array([1.0, 0.72, 0.62]) * (1 - step(0.1, 0.6, k))[..., None]
        e = sp.draw()
        rgb += e[..., None] * np.array([5.0, 1.7, 0.30])
        fade = step(1.0, 0.8, f / FR)
        out.append((rgb * fade, a * fade))
    pack("fire", out)


def frost():
    rng = np.random.default_rng(9)
    adv, advance, dt, vel = solve(rng, 4.4, 0.28, 2.1)
    D = 1.6 * step(0.29, 0.15, RR - 0.05 * ang(rng, 3, 22, 0.6)) * (0.3 + 0.7 * step(0.05, 0.2, RR))
    g = Grain(rng, lo=5, hi=60, slope=0.8)
    chips = Specks(rng, 46, (1.6, 4.6), (0.4, 0.95), (0.9, 1.7))
    # 판 위로 자라는 성에: 여섯 갈래에 가까운 바늘 가지
    reach = 0.40 + 0.20 * ang(rng, 5, 26, 0.35)
    fern = np.zeros_like(X)
    for i in range(15):
        a0 = i / 15 * 2 * np.pi + rng.normal() * 0.13
        L = 0.42 + 0.26 * rng.random()
        for (o, a, l, w) in [(0, a0, L, 0.0058)] + [(L * q, a0 + s * 1.02, L * (1 - q) * 0.52, 0.0040) for q in np.arange(0.28, 0.95, 0.085) for s in (-1, 1)]:
            sx, sy = np.cos(a0) * o, np.sin(a0) * o
            px, py = X - sx, Y - sy
            tt = np.clip((px * np.cos(a) + py * np.sin(a)) / l, 0, 1)
            d = np.hypot(px - np.cos(a) * l * tt, py - np.sin(a) * l * tt)
            fern = np.maximum(fern, step(w * (1.25 - tt), w * 0.25 * (1.25 - tt), d) * (0.55 + 0.45 * (o == 0)))
    out = []
    for f in range(FR):
        for _ in range(SUB):
            t = advance(D * 1.6 * np.exp(-5 * f / FR))
            D = adv(D) * np.exp(-dt * 1.55)
            g.move(adv)
            chips.move(vel(), dt, 3.5, 1.5)
        q = f / FR
        D_ = D * np.clip(1 + 0.5 * g(), 0.05, 2.2)
        lit = shade(D_, 11)
        a = np.clip(D_ * 0.62, 0, 0.66)
        rgb = a[..., None] * (np.array([0.20, 0.42, 0.62]) + lit[..., None] * np.array([0.62, 0.72, 0.74]))
        grow = step(0.0, 0.10, reach * 1.55 * step(0, 0.32, q) + 0.05 - RR) * step(1.0, 0.55, q)
        r = fern * grow
        rgb = rgb + r[..., None] * np.array([0.52, 0.95, 1.25]) * (0.65 + 0.6 * np.exp(-6 * q))
        rgb += chips.draw(0.014)[..., None] * np.array([1.6, 2.3, 2.7])
        fade = step(1.0, 0.75, q)
        out.append((rgb * fade, np.maximum(a, r * 0.55) * fade))
    pack("frost", out)


def light():
    """천국·황금: 안에서 피어나는 빛과 금빛 가루의 소용돌이"""
    rng = np.random.default_rng(21)
    adv, advance, dt, vel = solve(rng, 3.7, 0.30, 1.3, spin=0.55)
    D = 1.35 * step(0.30, 0.14, RR - 0.05 * ang(rng, 3, 16, 0.7)) * (0.3 + 0.7 * step(0.05, 0.2, RR))
    g = Grain(rng, lo=4, hi=40, slope=0.8)
    dust = Specks(rng, 230, (0.5, 3.0), (0.55, 1.35), (0.55, 1.15), 0.24)
    rays = np.clip(0.5 + 0.5 * ang(rng, 7, 34, 0.15), 0, 1) ** 2.4
    reachr = step(0, 1, 1 - RR / (0.62 + 0.26 * ang(rng, 4, 15, 0.3)))  # 빛살마다 길이가 다르다
    out = []
    for f in range(FR):
        q = f / FR
        for _ in range(SUB):
            advance(D * 2.0 * np.exp(-4 * q))
            D = adv(D) * np.exp(-dt * 1.5)
            g.move(adv)
            dust.move(vel(), dt, 1.5, 6.0)
        ridge = np.clip(1 - np.abs(g()) * 1.5, 0, 1) ** 2  # 실처럼 가는 빛의 결
        wisp = np.maximum(D, 0) * (0.18 + 1.25 * ridge)
        ray = rays * np.exp(-RR * (2.2 + 3 * q)) * step(0.0, 0.12, q) * step(0.85, 0.2, q) * step(0.10, 0.24, RR)
        rgb = ramp(wisp, [(0, (0, 0, 0)), (0.35, (0.55, 0.20, 0.025)), (0.9, (2.0, 0.98, 0.22)), (1.8, (4.0, 2.9, 1.5))]) + ray[..., None] * np.array([1.5, 0.66, 0.12]) * 0.8 * reachr[..., None]
        s = dust.draw(0.012)
        rgb += s[..., None] * np.array([3.6, 2.3, 0.85])
        fade = step(1.0, 0.72, q)
        out.append((rgb * fade, np.clip(wisp * 0.45 + ray * 0.30 * reachr, 0, 0.55) * fade))
    pack("light", out)


def nova():
    """은하: 두 빛깔 성운 고리"""
    rng = np.random.default_rng(33)
    adv, advance, dt, vel = solve(rng, 4.6, 0.33, 1.5, spin=0.4)
    A = 1.5 * step(0.25, 0.12, RR - 0.05 * ang(rng, 3, 18, 0.7)) * (0.5 + 0.5 * ang(rng, 2, 7))
    B = 1.5 * step(0.27, 0.13, RR - 0.05 * ang(rng, 3, 18, 0.7)) - A
    B = np.maximum(B, 0)
    g = Grain(rng, lo=5, hi=60, slope=0.7)
    A, B = A * (0.3 + 0.7 * step(0.05, 0.2, RR)), B * (0.3 + 0.7 * step(0.05, 0.2, RR))
    st = Specks(rng, 90, (0.7, 3.4), (0.5, 1.3), (0.6, 1.3))
    out = []
    for f in range(FR):
        q = f / FR
        for _ in range(SUB):
            advance((A + B) * 3.0 * np.exp(-4 * q))
            A, B = adv(A) * np.exp(-dt * 1.45), adv(B) * np.exp(-dt * 1.45)
            g.move(adv)
            st.move(vel(), dt, 2.0, 4.0)
        n = g()
        w = np.clip(1 + 0.6 * n, 0.03, 2.4)
        S = (A + B) * w
        lit = 0.45 + 0.9 * shade(S, 10)
        fil = (A + B) * np.clip(1 - np.abs(n - 0.4) * 2.2, 0, 1) ** 2 * 0.7
        rgb = (A * w * lit * 0.8)[..., None] * np.array([1.55, 0.26, 0.92]) + (B * w * lit * 0.8)[..., None] * np.array([0.26, 0.36, 1.75]) + (fil**1.4)[..., None] * np.array([1.6, 1.25, 1.9])
        rgb += (np.exp(-((RR / 0.2) ** 2)) * np.exp(-14 * q) * 1.6)[..., None] + st.draw(0.012)[..., None] * np.array([2.8, 2.6, 3.2])
        fade = step(1.0, 0.72, q)
        out.append((rgb * fade, np.clip(S * 0.38, 0, 0.55) * fade))
    pack("nova", out)


def relief(h, k):
    """높이판에 왼쪽 위 빛: (밝기, 반짝임)"""
    gy, gx = np.gradient(h)
    n = np.stack([-gx * k, -gy * k, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=0)
    d = n[0] * -0.42 + n[1] * -0.55 + n[2] * 0.72
    return np.clip(d, 0, 1), np.clip(n[0] * -0.25 + n[1] * -0.33 + n[2] * 0.91, 0, 1) ** 60


def water():
    """심해·바다: 물이 바깥으로 밀려가며 레이스 같은 거품을 남기고, 길쭉한 물방울이 튄다"""
    rng = np.random.default_rng(12)
    adv, advance, dt, vel = solve(rng, 5.0, 0.10, 1.9)
    D = 1.9 * step(0.30, 0.16, RR - 0.05 * ang(rng, 3, 18, 0.6)) * (0.25 + 0.75 * step(0.05, 0.2, RR))
    g, cell = Grain(rng, lo=9, hi=34, slope=0.3), Grain(rng, lo=4, hi=16, slope=0.4)
    big, small = Specks(rng, 34, (2.2, 5.6), (0.45, 0.95), (1.6, 3.2)), Specks(rng, 120, (1.6, 5.0), (0.3, 0.8), (0.6, 1.1))
    out = []
    for f in range(FR):
        q = f / FR
        for _ in range(SUB):
            advance(D * 1.8 * np.exp(-4 * q))
            D = adv(D) * np.exp(-dt * 1.25)
            g.move(adv), cell.move(adv)
            big.move(vel(), dt, 4.0, 1.0), small.move(vel(), dt, 4.0, 1.5)
        film = 1 - np.exp(-np.maximum(D, 0) * 1.5)
        # 거품: 잡음이 0을 지나는 자리의 가는 그물. 물이 얇아질수록 끊어진다
        lace = np.maximum(np.exp(-((g() / 0.09) ** 2)), np.exp(-((cell() / 0.07) ** 2)) * 0.8) * step(0.10, 0.45, film)
        front = np.clip(np.hypot(*np.gradient(gaussian_filter(film, 1.5))) * 6, 0, 1) ** 1.6
        foam = np.clip(lace * (0.75 - 0.5 * q) + front * (0.55 - 0.4 * q), 0, 1)
        lit, spec = relief(gaussian_filter(film * 5 + foam * 1.2, 1.0), 0.7)
        d = big.draw(0.022) * 0.75 + small.draw(0.012) * 0.8
        a = np.clip(film * 0.46 + foam * 0.45 + d * 0.8, 0, 0.92)
        rgb = film[..., None] * (np.array([0.002, 0.07, 0.17]) + (lit**2 * 0.5)[..., None] * np.array([0.02, 0.34, 0.62])) + (foam * (0.35 + 0.9 * lit))[..., None] * np.array([0.75, 1.15, 1.2]) + (spec * film * 0.5)[..., None] + d[..., None] * np.array([0.9, 1.6, 1.8])
        fade = step(1.0, 0.70, q)
        out.append((rgb * fade, a * fade))
    pack("water", out)


def petal():
    """벚꽃·꽃밭: 바람에 밀려 도는 꽃잎. 그림자가 판에서 떨어졌다 붙어 높이가 읽힌다"""
    rng = np.random.default_rng(8)
    src = Image.open(os.path.join(OUT, "../../../../play/next-fx/bits/petal.webp")).convert("RGBA")
    c = 96
    poses = [src.crop((x, y, x + c, y + c)) for y in range(0, src.height, c) for x in range(0, src.width, c)]
    n = 34
    a, far = np.arange(n) * 2.39996 + rng.normal(size=n) * 0.2, rng.uniform(0.34, 0.86, n)
    size, turn, start, lift, first = rng.uniform(0.075, 0.135, n), rng.uniform(-260, 260, n), rng.uniform(0, 360, n), rng.uniform(0.05, 0.15, n), rng.integers(0, len(poses), n)
    near = rng.uniform(0.04, 0.24, n)
    out = []
    for f in range(FR):
        t = f / FR
        col, al, sh = np.zeros((N, N, 3), np.float32), np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
        e = 1 - np.exp(-4.2 * t)
        for i in range(n):
            z = lift[i] * np.sin(np.pi * min(1, t / 0.85)) ** 0.8
            an = a[i] + 0.75 * e * (0.6 + far[i])  # 소용돌이를 그리며 흩어진다
            d = near[i] + (far[i] - near[i]) * e
            x, y = np.cos(an) * d, np.sin(an) * d
            k = poses[first[i] // 12 * 12 + (first[i] + int(t * 9)) % 12]  # 앞뒤로 뒤집히며 돈다
            s = int(size[i] * (1 + 2.2 * z) * N)
            im = np.asarray(k.resize((s, s), Image.LANCZOS).rotate(start[i] + turn[i] * e, Image.BICUBIC), np.float32) / 255
            for dx, dy, shadow in ((z * 0.7 + 0.012, z * 0.9 + 0.016, True), (0, 0, False)):
                px, py = int((x + dx + 1) * N / 2) - s // 2, int((y + dy + 1) * N / 2) - s // 2
                if px < 0 or py < 0 or px + s > N or py + s > N:
                    continue
                w = (slice(py, py + s), slice(px, px + s))
                if shadow:
                    sh[w] = np.maximum(sh[w], im[..., 3] * 0.34)
                else:
                    m = im[..., 3]
                    col[w] = col[w] * (1 - m[..., None]) + im[..., :3] ** 2.2 * m[..., None]
                    al[w] = al[w] * (1 - m) + m
        sh = gaussian_filter(sh, 2.0)
        fade = step(1.0, 0.70, t) * step(-0.02, 0.05, t)
        # pack의 톤 곡선을 되돌려 꽃잎 색을 그대로 둔다
        out.append((-np.log(1 - np.clip(col, 0, 0.97)) * fade, (al + sh * (1 - al)) * fade))
    pack("petal", out)


def bolt(rng, a, b, rough=0.16, depth=6):
    """가운데를 반복해서 어긋나게 하는 번개 줄기"""
    p = [np.array(a), np.array(b)]
    for k in range(depth):
        q = [p[0]]
        for u, v in zip(p, p[1:]):
            d = v - u
            q += [(u + v) / 2 + np.array([-d[1], d[0]]) * rng.normal() * rough, v]
        p = q
    return np.array(p)


def stroke(p, w0, w1):
    im = np.zeros((N, N), np.float32)
    q = np.concatenate([np.linspace(u, v, 5)[:-1] for u, v in zip(p, p[1:])])
    for i, (x, y) in enumerate(q):
        w = w0 + (w1 - w0) * i / len(q)
        cx, cy = (x + 1) * N / 2, (y + 1) * N / 2
        x0, y0 = int(cx) - 5, int(cy) - 5
        if x0 < 0 or y0 < 0 or x0 + 11 > N or y0 + 11 > N:
            continue
        gx, gy = np.arange(x0, x0 + 11) - cx, np.arange(y0, y0 + 11) - cy
        s = im[y0 : y0 + 11, x0 : x0 + 11]
        np.maximum(s, np.exp(-(gx[None] ** 2 + gy[:, None] ** 2) / (w * 1.5) ** 2) * min(1, w), out=s)
    return im


def volt():
    """번개: 판을 따라 뻗은 전류가 자리를 옮겨 가며 잦아들고, 지나간 길은 잠깐 보랏빛으로 남는다"""
    rng = np.random.default_rng(17)
    sp = Specks(rng, 60, (1.2, 4.2), (0.3, 0.8), (0.6, 1.1))
    trail, out, arcs = np.zeros((N, N), np.float32), [], []
    zero = np.zeros((2, N, N), np.float32)
    for f in range(FR):
        t = f / FR
        for i in range(7 if f == 0 else (2 if f % 3 == 0 and t < 0.55 else 0)):
            an = i * 0.8976 + rng.normal() * 0.2 if f == 0 else rng.uniform(0, 6.28)
            L = rng.uniform(0.55, 0.86) * (1 - 0.35 * t)
            p = bolt(rng, (np.cos(an) * 0.12, np.sin(an) * 0.12), (np.cos(an) * L, np.sin(an) * L))
            im = stroke(p, 1.5, 0.45)
            for _ in range(4):
                j = rng.integers(10, 48)
                b = an + rng.choice([-1, 1]) * rng.uniform(0.5, 1.0)
                l = rng.uniform(0.12, 0.30)
                im = np.maximum(im, stroke(bolt(rng, p[j], p[j] + l * np.array([np.cos(b), np.sin(b)]), depth=4), 0.75, 0.3))
            arcs.append([im, 1.0])
        hot = np.zeros_like(X)
        for q in arcs:
            hot = np.maximum(hot, q[0] * q[1])
            q[1] *= 0.70  # 깜빡이지 않고 식는다
        arcs = [q for q in arcs if q[1] > 0.03]
        trail = np.maximum(trail * 0.90, hot)
        for _ in range(SUB):
            sp.move(zero, 1 / 30 / SUB, 3.0, 1.2)
        wide = gaussian_filter(hot, 5) * 2.2 + gaussian_filter(hot, 16) * 2.6
        rgb = hot[..., None] * np.array([3.4, 4.0, 5.0]) + trail[..., None] * np.array([0.42, 0.20, 1.25]) + wide[..., None] * np.array([0.22, 0.36, 1.35]) + sp.draw(0.014)[..., None] * np.array([2.2, 2.8, 4.2])
        fade = step(1.0, 0.7, t)
        out.append((rgb * fade, np.clip(hot * 0.9 + trail * 0.35 + wide * 0.18, 0, 0.9) * fade))
    pack("volt", out)


ALL = dict(fire=fire, frost=frost, light=light, nova=nova, water=water, petal=petal, volt=volt)
if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor

    names = list(ALL) if sys.argv[1] == "all" else sys.argv[1].split(",")
    with ProcessPoolExecutor(4) as ex:
        for r in [ex.submit(ALL[n]) for n in names]:
            r.result()
