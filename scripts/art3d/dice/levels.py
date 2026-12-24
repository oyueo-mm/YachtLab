"""강화 2·3단계에서 재질이 자란 모습. 각 함수는 1단계 결과(o) 위에 더 그린다.
규칙: 눈 위에는 그리지 않고 눈 둘레에서 사라진다, 앞 단계의 주인공이 커진다, 모서리를 감싸는 덮개를 만들지 않는다."""
from face import *

TAU = 2 * np.pi


def paint(s, o, m, color=None, rough=None, metal=0.0, glow=None, h=0.0):
    """눈을 비켜 색·질감을 덧입힌다. h는 도드라지는 높이(음수면 새김)"""
    m = np.clip(m, 0, 1) * (1 - s.pip)
    if color is not None:
        o["c"] = mix(o["c"], hexc(color) if isinstance(color, str) else color, m)
    if rough is not None:
        o["r"] = mix(o["r"], rough, m)
    o["m"] = mix(o["m"], metal, m)
    if glow is not None:
        o["g"] = mix(o["g"], glow, m)
    o["h"] = o["h"] + np.asarray(h) * m
    return m


def clear(s, a=0.010, b=0.030):
    """또렷한 무늬가 눈 앞에서 멈추는 자리"""
    return step(PIP + a, PIP + b, s.rho)


def pack(s, seed, n, rmax, rmin=0.03, half=0.43, gap=0.012):
    """눈을 피해 원을 큰 것부터 채운다: [(x, y, r)]"""
    rng = np.random.default_rng(seed * 10 + s.k)
    pips = [(x / 100 - 0.5, 0.5 - y / 100) for x, y in PIPS[s.value]]
    put = []
    for _ in range(n):
        best = None
        for x, y in rng.uniform(-half + rmin, half - rmin, (900, 2)):
            r = min([rmax, half - max(abs(x), abs(y))] + [np.hypot(x - a, y - b) - PIP - gap for a, b in pips] + [np.hypot(x - a, y - b) - q - gap for a, b, q in put])
            if best is None or r > best[2]:
                best = (x, y, r)
        if best[2] < rmin:
            break
        put.append(best)
    return put, rng


def at(s, x, y, turn=0.0):
    """(x, y)를 원점으로, turn만큼 돌린 좌표"""
    dx, dy = s.u - x, s.v - y
    return dx * np.cos(turn) + dy * np.sin(turn), -dx * np.sin(turn) + dy * np.cos(turn)


def leaf(a, b, L, w, teeth=0.0):
    """원점에서 +a로 뻗은 잎: (가면, 잎맥, 봉긋함)"""
    t = np.clip(a / L, 0, 1)
    half = w * np.sin(np.pi * t ** 0.75) * (1 - teeth * np.abs(np.sin(np.pi * 7 * t)))
    m = step(-0.0006, 0.0024, half - np.abs(b)) * (a > 0) * (a < L)
    vein = m * np.maximum(step(0.0030, 0.0010, np.abs(b)), 0.6 * step(0.30, 0.12, np.abs(((a - np.abs(b) * 0.9) / (L * 0.17)) % 1 - 0.5)) * (np.abs(b) > 0.003))
    return m, vein, np.sqrt(np.clip(1 - (b / np.maximum(half, 1e-4)) ** 2, 0, 1)) * m


# ------------------------------------------------------------------ 유약을 입힌 도자기 여섯 빛깔: 빛깔마다 다른 도예 기법
def mint(s, o, lv):
    """박하 잎 부조: 큰 잎이 한 장씩 돋았다가, 3단계는 잎이 짙고 커지며 흰 꽃이 핀다. 탁자 크기에서 잎으로 읽히도록 겹치지 않고 크게 그린다"""
    put, rng = pack(s, 11, (3, 4)[lv - 2] if s.value < 5 else 2, 0.170, 0.055)
    for i, (x, y, r) in enumerate(put):
        t0 = np.arctan2(y, x) + rng.uniform(-0.5, 0.5)
        if lv == 3 and i % 2 == 1 and s.value < 5:
            a, b = at(s, x, y)
            rr, th = np.hypot(a, b), np.arctan2(b, a)
            paint(s, o, step(0.004, -0.004, rr - min(r, 0.085) * (0.72 + 0.28 * np.abs(np.cos(2.5 * th)))), "#ffffff", 0.2, h=0.008)
            paint(s, o, step(0.004, -0.004, rr - min(r, 0.085) * 0.30), "#ffc02e", 0.2, h=0.006)
            continue
        a, b = at(s, x - r * np.cos(t0), y - r * np.sin(t0), t0)
        m, v, d = leaf(a, b, r * 2.0, r * 0.62, 0.05)
        paint(s, o, m, mix(hexc("#2f9f78" if lv == 2 else "#12805a"), hexc("#55c79f" if lv == 2 else "#2fae80"), d), 0.14, h=0.014 * d)
        paint(s, o, m * step(0.0060, 0.0030, np.abs(b)), "#c9f5e2", 0.14)


def quilt(s, o, lv):
    """누빔: 폭신한 마름모로 부풀고, 3단계는 땀마다 진주를 꿰매고 실이 금빛이 된다"""
    P = 0.148
    a, b = (s.u + s.v) / 1.4142 / P + 0.5, (s.u - s.v) / 1.4142 / P + 0.5
    fa, fb = np.abs(a - np.round(a)), np.abs(b - np.round(b))
    e = np.minimum(fa, fb) * P
    puff = np.sqrt(np.clip(np.minimum(fa, 0.5) * 2, 0, 1) * np.clip(np.minimum(fb, 0.5) * 2, 0, 1))
    far = quiet(s, 0.06) * step(0.03, 0.10, s.edge)
    paint(s, o, far, None, h=0.020 * puff)
    paint(s, o, step(0.022, 0.0, e) * far * 0.75, "#d9527f")
    if lv == 3:
        paint(s, o, step(0.0055, 0.0032, e) * far, "#ffd27a", 0.22, 1.0, h=0.002)
        q = np.hypot(fa, fb) * P / 0.0235
        dm = np.sqrt(np.clip(1 - q * q, 0, 1))
        paint(s, o, step(1.6, 0.9, q) * 0.5 * far, "#a83560")
        paint(s, o, step(1.04, 0.94, q) * (far > 0.75), mix(hexc("#e3c3cf"), hexc("#ffffff"), dm), 0.08, h=0.026 * dm)


def clouds(s, o, lv):
    """하늘: 뭉게구름이 돋을새김으로 떠오르고, 3단계는 저녁빛이 물들고 무지개가 선다"""
    rng = np.random.default_rng(300 + s.k)
    if lv == 3:
        o["c"] = mix(o["c"], ramp(np.clip(0.5 + s.p[..., 1] * 0.9 + s.p[..., 0] * 0.3, 0, 1), [(0, "#ffb7a8"), (0.45, "#b9b4f2"), (1, "#5fa4ea")]), 0.85 * (1 - s.pip))
        side = 1 if s.k % 2 else -1
        rr = np.hypot(s.u - 0.40 * side, s.v + 0.44)
        t = (rr - 0.50) / 0.115
        bow = ramp(np.clip(t, 0, 1), [(0, "#a56bff"), (0.25, "#3f8dff"), (0.45, "#35d07f"), (0.65, "#ffe14d"), (0.82, "#ff9a3c"), (1, "#ff4f6d")])
        paint(s, o, step(-0.05, 0.05, t) * step(1.05, 0.95, t) * clear(s) * step(0.0, 0.04, s.edge) * 0.92, bow, 0.12, h=0.003)
    spots = [(-0.30, -0.33, 0.15), (0.31, 0.32, 0.14)] if lv == 2 else [(-0.12 * side, -0.36, 0.17), (0.35 * side, 0.12, 0.15), (-0.31 * side, 0.34, 0.13)]  # 두 송이가 무지개의 양 끝을 품는다
    for x, y, r in spots:
        x, y = x + rng.uniform(-0.03, 0.03), y + rng.uniform(-0.02, 0.02)
        z = np.zeros_like(s.u)
        for k in range(8):  # 둥근 송이를 겹쳐 쌓고 밑은 평평하게 자른다
            cx, cy, q = x + r * (-0.95 + 0.27 * k), y + r * 0.30 * np.sin(k * 2.1 + s.k), r * (0.34 + 0.24 * np.sin(np.pi * (k + 0.5) / 8))
            z = np.maximum(z, np.sqrt(np.clip(1 - ((s.u - cx) ** 2 + (s.v - cy - q * 0.4) ** 2) / q ** 2, 0, 1)) * q / r)
        m = step(0.02, 0.10, z) * step(y - r * 0.30, y - r * 0.24, s.v) * clear(s, 0.006, 0.020)
        low = np.clip((s.v - y + r * 0.3) / r, 0, 1)
        paint(s, o, m, mix(hexc("#7fb0ea" if lv == 2 else "#f39db0"), hexc("#ffffff"), step(0.0, 0.55, low + z * 0.4)), 0.16, h=0.055 * z)


def lemon(s, o, lv):
    """레몬 조각: 두 조각이 나타났다가 상큼하게 가득 찬다"""
    put, rng = pack(s, 23, (3, 4)[lv - 2], (0.115, 0.145)[lv - 2], 0.055, 0.44, 0.034)
    if lv == 3:
        o["c"] = mix(o["c"], hexc("#ffc400"), 0.75 * (1 - s.pip) * step(0.02, 0.10, s.edge))
        for i in range(10):  # 조각 뒤로 잎이 비어져 나온다
            x, y, r = put[i % len(put)]
            t = rng.uniform(0, TAU)
            m, v, d = leaf(*at(s, x, y, t), r * 1.62, r * 0.40, 0.05)
            paint(s, o, m * clear(s), mix(hexc("#1f7a34"), hexc("#6cc24a"), d), 0.2, h=0.006 * d)
    for x, y, r in put:
        a, b = at(s, x, y, rng.uniform(0, 1))
        rr, th = np.hypot(a, b) / r, np.arctan2(b, a) / TAU * 9
        seg = np.abs(th - np.round(th)) / 9 * TAU * rr * r  # 갈피까지 거리
        disc = step(1.02, 0.98, rr)
        flesh = step(0.004, 0.010, seg) * step(0.80, 0.76, rr) * step(0.10, 0.16, rr)
        paint(s, o, step(1.18, 0.95, rr) * 0.35, "#b87a00")
        paint(s, o, disc, mix(hexc("#fffbe2"), hexc("#f5b400"), step(0.88, 0.92, rr)), 0.2, h=0.010)
        pulp = 0.5 + 0.5 * np.sin(th * TAU * 2.0) * np.sin(rr * 26 + np.round(th) * 2)
        paint(s, o, flesh, mix(hexc("#ffd21c"), hexc("#fff08a"), pulp), 0.06, h=0.004)


def lavender(s, o, lv):
    """라벤더 꽃대가 아래에서 자라 오르고, 3단계는 보랏빛 들판이 된다"""
    rng = np.random.default_rng(500 + s.k)
    if lv == 3:
        o["c"] = mix(o["c"], ramp(np.clip(s.v + 0.5, 0, 1), [(0, "#a98ae8"), (0.5, "#cdb4f8"), (1, "#fbdcf2")]), 0.85 * (1 - s.pip))
    n = (5, 7)[lv - 2]
    for i in range(n):
        x0 = (-0.415, -0.365, -0.320, 0.345, 0.400)[i] if lv == 2 else -0.40 + 0.80 * i / (n - 1)
        x0 += rng.uniform(-0.02, 0.02) * (lv == 3)
        H, bend = ((0.60, 0.80, 0.52, 0.56, 0.74)[i] if lv == 2 else rng.uniform(0.46, 0.66)) + (0.12 if lv == 3 and i % 2 else 0), rng.uniform(-0.10, 0.10) * (0.25 if lv == 2 else 1)
        y = (s.v + 0.45) / H
        cx = x0 + bend * np.clip(y, 0, 1) ** 2
        room = clear(s, 0.022, 0.050)
        paint(s, o, step(0.0065, 0.0035, np.abs(s.u - cx)) * (y > 0) * (y < 0.95) * room, "#3f8a4d", 0.2, h=0.003)
        for k in range(17):
            t = 0.42 + 0.58 * k / 16
            r = (0.021 if lv == 2 else 0.028) * (1.15 - 0.62 * (k / 16) ** 2)
            fx, fy = x0 + bend * t * t + (0.017 if k % 2 else -0.017) * (1.1 - 0.7 * k / 16), -0.45 + H * t
            q = np.hypot((s.u - fx) * 1.0, (s.v - fy) * 0.82) / r
            dm = np.sqrt(np.clip(1 - q * q, 0, 1))
            tone = (("#6a35c9", "#b78bff"), ("#8a3fd0", "#e2a6ff")) if lv == 2 else (("#4a1fa8", "#9a62f5"), ("#6f28b8", "#cf80f5"))
            tone = tone[(i + k) % 2]
            paint(s, o, step(1.05, 0.92, q) * room, mix(hexc(tone[0]), hexc(tone[1]), dm), 0.16, h=0.014 * dm)


def peach(s, o, lv):
    """복숭아: 햇볕을 받은 쪽이 붉게 물들고, 잎 달린 복숭아가 도드라지게 열린다. 3단계는 더 붉게 익고 꽃까지 핀다"""
    ripe = step(-0.35, 0.75, s.u * 0.5 + s.v * 0.75 + 0.35 * fbm(s.p * 3, 3) + (0.05 if lv == 2 else 0.30))
    o["c"] = mix(o["c"], ramp(np.clip(ripe, 0, 1), [(0, "#ffdcc4"), (0.5, "#ffb39a"), (1, "#ff8585")]), 0.85 * (1 - s.pip) * step(0.0, 0.09, s.edge))
    put, rng = pack(s, 45, (2, 4)[lv - 2], 0.165, 0.055, 0.43, 0.018)
    for x, y, r in put:
        t0 = rng.uniform(-0.35, 0.35)
        a, b = at(s, x, y - 0.10 * r, t0)
        for turn, L in ((0.55, 0.95), (2.5, 0.85)):
            m, v, d = leaf(*at(s, x - 0.62 * r * np.sin(t0), y + 0.50 * r * np.cos(t0), t0 + turn), r * L, r * 0.24)
            paint(s, o, m, mix(hexc("#2a7a34"), hexc("#7cc455"), d), 0.2, h=0.010 * d)
            paint(s, o, v * 0.6, "#c9ec9a", 0.2)
        ax = np.abs(a)
        rr = np.hypot(a, b * (1.0 + 0.10 * (b < 0)) + 0.16 * ax * (b > 0)) / (0.80 * r)  # 꼭지 쪽이 살짝 파인 둥근 열매
        dm = np.sqrt(np.clip(1 - rr * rr, 0, 1))
        blush = step(-0.5, 0.8, (a * 0.8 - b * 0.1) / r + 0.3 * fbm(s.p * 6, 3))
        paint(s, o, step(1.22, 0.95, rr) * 0.35, "#b8402e")
        paint(s, o, step(1.02, 0.97, rr), mix(hexc("#ffd3a0"), hexc("#ee3a68"), blush) * (0.62 + 0.42 * dm)[..., None], 0.30, h=0.045 * dm * r / 0.15)
        cleft = np.abs(a - 0.22 * r * np.cos(np.clip(b / (0.8 * r), -1, 1) * 1.4)) * 1.0
        paint(s, o, step(0.0060, 0.0015, cleft) * step(0.96, 0.90, rr) * (b > -0.5 * r) * 0.6, "#a81f3c", h=-0.004)
        paint(s, o, step(0.55, 0.1, np.hypot(a + 0.32 * r, b - 0.28 * r) / (0.42 * r)) * step(1, 0.9, rr) * 0.55, "#fff0d8", 0.25)
    if lv == 3:
        for x, y, r in put[:3]:
            fx, fy = x - 0.74 * r, y - 0.62 * r
            a, b = at(s, fx, fy)
            rr, th = np.hypot(a, b), np.arctan2(b, a)
            R = min(0.050, 0.42 * r)
            m = step(0.002, -0.002, rr - R * (0.62 + 0.38 * np.abs(np.cos(2.5 * th)) ** 0.7)) * clear(s, 0.006, 0.012)
            paint(s, o, m, mix(hexc("#ff7fa6"), hexc("#fff2f4"), step(0.1, 0.9, rr / R)), 0.25, h=0.010)
            paint(s, o, step(0.24, 0.16, rr / R) * m, "#ffd24a", 0.25, h=0.004)


# ------------------------------------------------------------------ 옻칠, 하늘, 에나멜, 직물, 청동
def reeds(s, o, lv):
    """마키에: 금가루 사이로 억새가 휘어 오르고, 3단계는 자개 잎과 자개 달무리가 빛난다"""
    side = 1 if s.value in (2, 3) else -1
    rng = np.random.default_rng(700 + s.k)
    room = clear(s, 0.034, 0.070) * step(0.035, 0.06, s.edge)
    for i in range((8, 13)[lv - 2] if s.value < 5 else (5, 8)[lv - 2]):
        x0, a0, L = rng.uniform(-0.44, -0.22) if i % 3 else rng.uniform(-0.2, 0.3), rng.uniform(0.95, 1.55), rng.uniform(0.45, 0.88)
        t = np.linspace(0, 1, 26)
        bx, by = x0 + L * (np.cos(a0) * t + 0.62 * t ** 2.6), -0.46 + L * (np.sin(a0) * t - 0.42 * t ** 2.8)
        x = s.u * side * -1
        d, w = np.full_like(s.u, 9), np.zeros_like(s.u)
        for k in range(25):
            ex, ey = bx[k + 1] - bx[k], by[k + 1] - by[k]
            h = np.clip(((x - bx[k]) * ex + (s.v - by[k]) * ey) / (ex * ex + ey * ey), 0, 1)
            dd = np.hypot(x - bx[k] - ex * h, s.v - by[k] - ey * h)
            w = np.where(dd < d, (t[k] + h / 25), w)
            d = np.minimum(d, dd)
        half = 0.0115 * np.sin(np.pi * np.clip(w * 0.92 + 0.08, 0, 1)) ** 0.7 + 0.0015
        m = step(0.0012, -0.0012, d - half) * room
        shell = lv == 3 and i % 3 == 0
        tint = ramp((w * 1.6 + 0.4 * noise(s.p * 7) + i * 0.37) % 1, [(0, "#4fe0c8"), (0.3, "#6aa8ff"), (0.6, "#e58bff"), (0.8, "#ffd0e4"), (1, "#4fe0c8")]) * 0.62 if shell else mix(hexc("#8f5a14"), hexc("#dba94e"), step(0, 0.9, w))
        paint(s, o, m, tint, 0.14 if shell else 0.24, 0.45 if shell else 1.0, h=0.003)
    if lv == 3:  # 자개 조각을 하늘에 흩는다
        f1, _, idx = worley(s.p * 15 + 5)
        g = np.stack([np.sin(idx * 40), np.cos(idx * 71)], -1)
        chip = step(0.36, 0.30, f1) * (idx > 0.82) * room * step(-0.10, 0.18, s.v + side * -0.2 * s.u)
        paint(s, o, chip, ramp(idx * 7 % 1, [(0, "#4fe0c8"), (0.35, "#79b4ff"), (0.7, "#ee9cff"), (1, "#ffe0ee")]) * (0.45 + 0.20 * g[..., :1]), 0.12, 0.45, h=0.002)


def dusk(s, o, lv):
    """노을: 해가 기울수록 먼 산이 드러나고, 3단계는 밤이 내려와 별이 뜬다"""
    q = s.p * (1 - np.abs(FACES[s.k][3]))  # 높이를 뺀 자리로 능선을 정해 옆면으로 이어진다
    if lv == 3:
        night = step(-0.12, 0.42, s.v + 0.07 * fbm(s.p * 4, 4))
        paint(s, o, night * 0.96, ramp(np.clip(s.v + 0.5, 0, 1), [(0.4, "#a02a6c"), (0.65, "#3c1f78"), (1, "#0b1140")]))
        rng = np.random.default_rng(900 + s.k)
        for _ in range(46):
            x, y, r = rng.uniform(-0.45, 0.45), rng.uniform(0.02, 0.46), rng.uniform(0.0035, 0.0075) * (1.7 if rng.random() < 0.2 else 1)
            a, b = np.abs(s.u - x), np.abs(s.v - y)
            paint(s, o, np.maximum(step(r, r * 0.4, np.hypot(a, b)), step(1, 0.2, (np.sqrt(a) + np.sqrt(b)) ** 2 / (r * 4.2))) * clear(s, 0.006, 0.02), "#fff3cf", 0.2)
    glow = np.exp(-np.maximum(s.v + 0.12, 0) / 0.16) * step(-0.40, -0.10, s.v)
    paint(s, o, glow * (0.55 if lv == 2 else 0.85), "#ffb63d")
    for i, (y0, amp, tone, rim) in enumerate(((-0.13, 0.13, "#a83358", "#ffce6a"), (-0.24, 0.12, "#5e1d55", "#ff8a4c"), (-0.35, 0.09, "#240c33", "#c2417a"))[(1 if lv == 2 else 0):]):
        r = y0 + amp * 1.5 * fbm(q * 2.3 + y0 * 9, 4)
        m = step(-0.002, 0.003, r - s.v)
        paint(s, o, m, mix(hexc(tone), hexc("#ff9d5c"), 0.35 * step(0.16, 0.0, s.v - y0 + 0.16) * 0), 0.3, h=0.004)
        paint(s, o, step(0.0055, 0.0020, np.abs(r - s.v)), rim, 0.3)


def damask(s, o, lv):
    """백합 비단: 푸른 결로 짜인 무늬가 떠오르고, 3단계는 그 결을 모두 금실로 바꾼다"""
    P = 0.196
    a, b = (s.u + s.v) / 1.4142 / P + 0.5, (s.u - s.v) / 1.4142 / P + 0.5
    ia, ib = np.floor(a), np.floor(b)
    fa, fb = a - ia - 0.5, b - ib - 0.5
    e = (0.5 - np.maximum(np.abs(fa), np.abs(fb))) * P
    x, y = (fa + fb) * P / 1.4142, (fa - fb) * P / 1.4142
    zone = clear(s, 0.022, 0.030) * step(0.002, -0.002, box(s, 0.128))
    paint(s, o, zone * ((ia + ib) % 2 == 0) * step(0.004, 0.009, e), "#3a62e0" if lv == 2 else "#0d1c66", 0.08)
    lily = np.zeros_like(s.u)
    y = y + 0.030
    for x0, y0, turn, L, w in ((0.0, 0.0, 1.571, 0.082, 0.017), (0.006, 0.0, 0.95, 0.062, 0.012)):  # 가운데 잎과 바깥으로 휘는 곁잎 한 쌍
        px, py = np.abs(x) - x0, y - y0
        c, d = px * np.cos(turn) + py * np.sin(turn), -px * np.sin(turn) + py * np.cos(turn)
        d = d + (0 if turn > 1.5 else 7.0) * np.clip(c, 0, 1) ** 2
        q = np.clip(c / L, 0, 1)
        lily = np.maximum(lily, step(-0.0005, 0.0022, w * np.sin(np.pi * q ** 0.8) - np.abs(d)) * (c > 0) * (c < L))
    lily = np.maximum(lily, step(0.0062, 0.0035, np.abs(y - 0.004)) * (np.abs(x) < 0.026))
    lily = np.maximum(lily, step(0.0, 0.003, (0.012 + 0.45 * (0.004 - y)) - np.abs(x)) * (y < 0.0) * (y > -0.018))
    paint(s, o, np.maximum(step(*((0.0052, 0.0030) if lv == 2 else (0.0050, 0.0028)), e), lily) * zone, "#86a8ff" if lv == 2 else "#ffd062", 0.36, 0.0 if lv == 2 else 1.0, h=0.004)


def weave(s, o, lv):
    """구리실: 검은 탄소에 가는 구리선이 테두리로 엮이다가, 3단계는 면을 가로지르는 격자가 되고 새김선도 구리가 된다"""
    n = 24
    U, W = (s.u + 0.5) * n, (s.v + 0.5) * n
    i, j = np.floor(U), np.floor(W)
    warp = ((i - j) % 4) < 2
    rows = (4, 19) if lv == 2 else (4, 9, 14, 19)
    for f, cell, over in ((U, j, warp), (W, i, ~warp)):  # 가는 구리선이 직물 결을 넘고 숨으며 가로세로로 지난다. 천은 검은 탄소 그대로다
        for c in rows:
            d = np.abs(f - c - 0.5)
            paint(s, o, step(0.19, 0.11, d) * clear(s, 0.012, 0.022) * np.where(over, 1.0, 0.45), "#ffa468", 0.24, 1.0, h=0.0016 * np.sqrt(np.clip(1 - (d / 0.2) ** 2, 0, 1)))
    if lv == 3:
        paint(s, o, step(0.0105, 0.0070, np.abs(box(s, 0.110))), "#ffc08a", 0.18, 1.0, h=0.003)


FRET = np.array([[int(c) for c in r] for r in ("11111111", "10000001", "10111101", "10100101", "10101101", "10100001", "10111111", "10000000")])
KEY = np.array([[int(c) for c in r] for r in ("111110", "100010", "101110", "101000", "101111")])  # 띠를 따라 이어지는 번개무늬 한 마디


def fret(s, o, lv):
    """뇌문 청동: 고인 푸른 녹이 짙어지며 소용돌이 문양이 떠오르고, 3단계는 면 전체가 문양이 되고 홈은 터키석으로 찬다"""
    P = 0.216
    x, y = s.u / P + 0.5, s.v / P + 0.5
    flip = (np.floor(x) + np.floor(y)) % 2 == 1
    fx, fy = x % 1, y % 1
    fx = np.where(flip, 1 - fx, fx)
    m = sum(FRET[np.clip(((fy + dy / 90) % 1 * 8).astype(int), 0, 7), np.clip(((fx + dx / 90) % 1 * 8).astype(int), 0, 7)] for dx in (-1, 1) for dy in (-1, 1)) / 4.0
    zone = step(0.002, -0.002, box(s, 0.118)) * clear(s, 0.016, 0.026)
    if lv == 2:  # 테두리 띠에만 이어지는 번개무늬
        inside, _, run, off, _ = border(s)
        U = 0.196
        q = lambda e, f: KEY[np.clip(((0.046 - off - f) / 0.092 * 5).astype(int), 0, 4), np.clip((((run + e) / U) % 1 * 6).astype(int), 0, 5)]
        m, zone = sum(q(e, f) for e in (-0.0014, 0.0014) for f in (-0.0014, 0.0014)) / 4.0, step(0.001, -0.001, np.abs(off) - 0.046) * clear(s, 0.012, 0.018)
    deep = mix(hexc("#1f5f55"), hexc("#49b8a0"), step(-0.4, 0.5, fbm(s.p * 9, 4))) if lv == 2 else mix(hexc("#046a80"), hexc("#12b8b0"), step(-0.4, 0.5, fbm(s.p * 6, 4)))
    paint(s, o, zone * (1 - m), deep, 0.55 if lv == 2 else 0.38, 0.0, h=-0.0035)
    paint(s, o, zone * m, "#ffb066" if lv == 2 else "#ffc987", 0.36, 1.0)
    if lv == 3:  # 눈 둘레의 테가 끊긴 획을 받아 마무리한다
        paint(s, o, step(0.0060, 0.0035, np.abs(s.rho - PIP - 0.020)) * (box(s, 0.112) < 0), "#ffc98c", 0.3, 1.0, h=0.002)
    rail = step(0.0055, 0.0030, np.abs(box(s, 0.112)))
    paint(s, o, rail, "#ffc98c", 0.3, 1.0 if lv == 3 else 0.9)


# ------------------------------------------------------------------ 속이 비치는 돌: 단계는 대부분 속빛이 올린다(src/dice3d/next/material.ts의 fire·swirl). 호박만 겉에 벌집을 얹는다. g = 불투명한 정도(1이면 속을 가린다)
def honey(s, o, lv):
    """벌집: 호박 속 꿀이 육각 칸을 채운다. 3단계는 벌집이 면을 채우고 칸마다 꿀의 깊이가 다르다"""
    P = 0.104
    q = np.stack([s.u / P, s.v / P], -1)
    idx, out, d1 = np.zeros_like(s.u), np.zeros_like(s.u), np.full_like(s.u, 9)
    for off in ((0, 0), (0.5, 0.866)):
        cx, cy = np.round(q[..., 0] - off[0]) + off[0], np.round((q[..., 1] - off[1]) / 1.732) * 1.732 + off[1]
        x, y = np.abs(q[..., 0] - cx), np.abs(q[..., 1] - cy)
        h = np.maximum(x, x * 0.5 + y * 0.866)
        idx = np.where(h < d1, np.abs(np.sin(cx * 12.9 + cy * 78.2 + s.k * 3)) * 97 % 1, idx)
        out = np.where(h < d1, np.maximum(np.abs(cx), np.abs(cy)), out)
        d1 = np.minimum(d1, h)
    wall = (0.5 - d1) * P
    zone = clear(s, 0.010, 0.022) * step(0.003, -0.003, box(s, 0.100))
    here = zone * ((out * P > 0.262) if lv == 2 else 1)  # 2단계는 온전한 칸으로만 테두리를 두른다
    full = here * step(0.006, 0.011, wall)
    paint(s, o, full * (idx > (0.55 if lv == 2 else 0.30)), mix(hexc("#ff9d0a"), hexc("#ffd75a"), step(0.10, 0.45, d1)) if lv == 2 else mix(hexc("#f07a00"), hexc("#ffe88a"), step(0.44, 0.05, np.hypot(d1, 0.22 * (1 - idx)))), 0.05, 0.0, glow=0.80 if lv == 2 else 0.45 + 0.4 * idx, h=0.012 * np.sqrt(np.clip(1 - (d1 / 0.5) ** 2, 0, 1)))
    line = step(0.0075, 0.0048, wall) * here
    if lv == 2:
        paint(s, o, line, "#fff0c0", 0.35, glow=0.92, h=0.004)
    else:
        paint(s, o, line, "#fff0c0", 0.30, glow=0.95, h=0.006)


# ------------------------------------------------------------------ 홀로그램, 루비 골드, 홀리
def prism(s, o, lv):
    """은박에 찍은 결정면: 조각마다 다른 쪽을 보아 색이 갈라진다. 3단계는 잘게 부서진 별빛 조각"""
    k = (3.0, 3.0)[lv - 2]
    f1, f2, idx = worley(s.p * k + 2)
    a = idx * 43.7 % TAU
    far = clear(s, 0.012, 0.050)
    tilt = (0.20, 0.24)[lv - 2]
    o["r"] = mix(o["r"], 0.44, 1 - s.pip)
    o["c"] = o["c"] * (1 - 0.30 * (1 - s.pip))[..., None]  # 거친 은박이라야 등이 조각마다 하얗게 부서지지 않는다
    o["tilt"] = np.stack([np.cos(a), np.sin(a)], -1) * tilt * (far * step(0.0, 0.03, f2 - f1) * (1 - s.pip))[..., None]
    paint(s, o, step(0.055, 0.015, f2 - f1) * far * 0.8, "#c9c4ea", 0.30, 0.9)
    if lv == 3:
        put, rng = pack(s, 77, 2, 0.140, 0.06, 0.43, 0.020)
        for x, y, r in put:
            u, v = at(s, x, y, 0.78 * (rng.random() < 0.4))
            t = (np.sqrt(np.abs(u)) + np.sqrt(np.abs(v))) ** 2 / (r * 1.25)
            paint(s, o, step(1.0, 0.86, t), "#8a4fe0", 0.20, 0.3)
            paint(s, o, step(0.80, 0.62, t), "#fffbe0", 0.30, 0.0)


def pave(s, o, lv):
    """루비 골드: 테두리 홈에 루비를 줄지어 물리고, 3단계는 다이아몬드를 섞어 물리고 금 알갱이를 두른다"""
    inside, wire, run, off, corner = border(s)
    P = 0.0715
    x = run / P - np.round(run / P)
    q = np.hypot(x * P, off) / 0.0275
    dm = np.sqrt(np.clip(1 - q * q, 0, 1))
    paint(s, o, inside, "#4a2204", 0.4, 0.8, h=-0.008)
    cutf = 0.5 + 0.5 * np.cos(np.arctan2(off, x * P) * 6 + 0.6)
    paint(s, o, step(1.05, 0.94, q) * inside, mix(mix(hexc("#5c0010"), hexc("#ff3350"), 0.35 * dm + 0.65 * cutf * step(0.3, 0.6, q)), hexc("#ffb3bd"), step(0.42, 0.30, np.hypot(q * 0 + (x * P + 0.008) / 0.0275, (off - 0.008) / 0.0275)) * 0.8), 0.05, 0.0, h=0.018 * dm)
    if lv == 3:  # 한 알 걸러 다이아몬드, 안쪽에는 금 알갱이 줄
        ice = np.round(run / P) % 2 == 1
        paint(s, o, step(1.05, 0.94, q) * inside * ice, mix(hexc("#ffcf5e"), hexc("#fff1b8"), np.clip(0.25 + 0.75 * cutf * step(0.2, 0.6, q) + 0.8 * step(0.42, 0.30, q), 0, 1)), 0.05, 0.0)
        d2 = np.abs(box(s, 0.184))
        bead = np.hypot((run / 0.026 - np.round(run / 0.026)) * 0.026, d2) / 0.0125
        paint(s, o, step(1.05, 0.9, bead) * clear(s, 0.022, 0.030), "#ffe9b0", 0.16, 1.0, h=0.014 * np.sqrt(np.clip(1 - bead ** 2, 0, 1)))
    paint(s, o, wire, "#ffe09a", 0.2, 1.0, h=0.004)


def wreath(s, o, lv):
    """홀리: 가지가 테두리를 따라 화환으로 자라고 금방울이 달린다. 3단계는 눈이 쌓이고 금별이 뜬다"""
    rng = np.random.default_rng(1200 + s.k)
    room = clear(s, 0.008, 0.018)
    band = step(0.001, -0.001, np.abs(box(s, 0.128)) - 0.052)
    paint(s, o, band * room, "#06361d", 0.4)
    n = 60
    per = [(-0.372 + 0.744 * ((i + 0.5) / (n / 4) % 1), i * 4 // n) for i in range(n)]
    for i, (t, side) in enumerate(per):
        x, y, a = ((t, -0.372, 0.0), (0.372, t, np.pi / 2), (-t, 0.372, np.pi), (-0.372, -t, -np.pi / 2))[side]
        for w in (rng.uniform(0.2, 1.5), -rng.uniform(0.2, 1.5)):
            m, v, d = leaf(*at(s, x + rng.uniform(-0.016, 0.016), y + rng.uniform(-0.016, 0.016), a + w), rng.uniform(0.060, 0.092), 0.021, 0.30)
            paint(s, o, m * room, mix(hexc("#0a5a2c"), hexc("#3fae5a"), d * rng.uniform(0.6, 1)), 0.22, h=0.008 * d)
            paint(s, o, v * room * 0.7, "#e9c25e", 0.25, 0.8)
    for i, (t, side) in enumerate(per[1::6]):
        x, y = ((t, -0.372), (0.372, t), (-t, 0.372), (-0.372, -t))[side]
        q = np.hypot(s.u - x, s.v - y) / 0.0245
        dm = np.sqrt(np.clip(1 - q * q, 0, 1))
        tone = (("#8f0618", "#ff4353"), ("#a8640e", "#ffe08a"))[i % 2] if lv == 2 else (("#b00a20", "#ff6a70"), ("#b87510", "#ffeaa0"), ("#0f5fc0", "#9fe0ff"))[i % 3]
        paint(s, o, step(1.05, 0.94, q) * room, mix(hexc(tone[0]), hexc(tone[1]), dm), 0.10, 0.0 if i % 2 == 0 else 0.6, h=0.026 * dm)
        paint(s, o, step(0.36, 0.22, np.hypot((s.u - x) / 0.0245 + 0.32, (s.v - y) / 0.0245 - 0.32)), "#ffffff", 0.1)
    if lv == 3:  # 눈이 화환 위쪽에만 소복이 쌓인다
        lump = 0.030 * np.abs(np.sin((s.u + s.k) * 21)) + 0.020 * fbm(s.p * 9, 3)
        drift = step(0.0, 0.010, s.v - 0.385 + lump * 1.3)
        paint(s, o, drift * room, mix(hexc("#b9d6f2"), hexc("#ffffff"), step(-0.3, 0.5, fbm(s.p * 14, 3))), 0.55, h=0.016)
        star, dm = star5(s, 0.0 if s.value != 1 else 0.25, 0.372, 0.074)  # 화환 꼭대기의 금별
        paint(s, o, star5(s, 0.004 if s.value != 1 else 0.254, 0.366, 0.082)[0] * 0.5 * room, "#04240f")
        paint(s, o, star * room, mix(hexc("#d98a12"), hexc("#fff0a8"), dm), 0.16, 0.7, h=0.030 * dm)


GROW = dict(mint=mint, pastel_pink=quilt, pastel_sky=clouds, pastel_lemon=lemon, pastel_lavender=lavender, pastel_peach=peach, ink=reeds, sunset=dusk, royal=damask, carbon=weave, bronze=fret,
            glass_amber=honey, hologram=prism, gold_ruby=pave, christmas=wreath)
