"""탁자 크기(한 변 56px)에서 먼저 읽히도록 다시 그린 재질. 장식은 눈이 없는 네 귀와 위아래 가운데에만 크게 놓고, 단계는 잔무늬가 아니라 바탕색과 큰 형태로 가른다."""
from face import *
from levels import TAU, at, leaf, paint

CORNERS = ((-0.355, 0.355), (0.355, 0.355), (0.355, -0.355), (-0.355, -0.355))
MIDS = ((0.0, 0.365), (0.0, -0.365))
white = "#ffffff"


def ground(s, c, rough=0.18, **k):
    """얇아진 유약이 모서리를 밝게 도는 바탕"""
    z = np.zeros(s.rho.shape, np.float32)
    c = np.broadcast_to(hexc(c) if isinstance(c, str) else c, s.p.shape)
    return dict(c=mix(c, hexc("#fffdf8"), 0.45 * step(0.10, 0.01, s.edge)) if k.get("thin", True) else c, r=z + rough, h=z.copy(), m=z.copy(), g=z.copy())


def eyes(s, o, color, rough=0.18, metal=0.0, glow=0.0):
    t = s.pip
    o["c"], o["r"], o["m"], o["g"], o["h"] = mix(o["c"], hexc(color), t), mix(o["r"], rough, t), mix(o["m"], metal, t), mix(o["g"], glow, t), o["h"] * (1 - t)
    return o


def sky(s, *stops):
    """아래에서 위로 바뀌는 바탕. 여섯 면이 같은 그림틀을 갖는다"""
    return ramp(np.clip(s.v + 0.5, 0, 1), list(stops))


def room(s, a=0.012, b=0.026):
    return step(PIP + a, PIP + b, s.rho)


def blossom(s, o, x, y, R, dark, light, heart="#ffc53a", n=5, turn=0.0, cut=0.34):
    a, b = at(s, x, y, turn)
    rr, th = np.hypot(a, b) / R, np.arctan2(b, a)
    edge = (1 - cut) + cut * np.abs(np.cos(n / 2 * th)) ** 0.6
    m = step(0.03, -0.03, rr - edge) * room(s)
    paint(s, o, step(1.25, 0.95, rr / edge) * 0.35 * room(s), "#2a1420")
    paint(s, o, m, mix(hexc(dark), hexc(light), step(0.15, 0.85, rr)) * (0.86 + 0.14 * np.abs(np.cos(n / 2 * th)))[..., None], 0.24, h=0.016 * np.sqrt(np.clip(1 - rr * rr, 0, 1)))
    paint(s, o, step(0.32, 0.26, rr) * room(s), heart, 0.3, h=0.006)


def sprig(s, o, x, y, turn, L, w, dark, light):
    m, v, d = leaf(*at(s, x, y, turn), L, w)
    m = m * room(s)
    paint(s, o, m, mix(hexc(dark), hexc(light), d), 0.2, h=0.010 * d)
    paint(s, o, m * step(0.0050, 0.0025, np.abs(at(s, x, y, turn)[1])) * 0.7, light, 0.2)


# ------------------------------------------------------------------
def flower(lv):
    """꽃밭: 상아 바탕에 핀 장미 → 살구빛 들에 노란 꽃까지 → 해 질 녘 자줏빛 꽃밭"""
    def f(s):
        o = ground(s, ("#fff4e6", "#ffd9a8", "#5a2a78")[lv - 1])
        if lv == 3:
            o["c"] = mix(sky(s, (0, "#3b1a62"), (1, "#7a3a94")), hexc("#b98ad8"), 0.6 * step(0.10, 0.01, s.edge))
        kinds = ((("#e8386a", "#ff9db8"),), (("#e8386a", "#ff9db8"), ("#ff8a1e", "#ffd45a")), (("#ff3f86", "#ffb3cf"), ("#ff9d2a", "#ffe07a"), ("#4a8cff", "#bfe0ff")))[lv - 1]
        spots = (CORNERS[1::2], CORNERS, CORNERS + MIDS)[lv - 1]
        for i, (x, y) in enumerate(spots):
            t0, R = np.arctan2(y, x) + np.pi, (0.120, 0.112, 0.108)[lv - 1] * (0.80 if i > 3 else 1)
            for turn in (-0.85, 0.85):
                sprig(s, o, x, y, t0 + turn, 0.185, 0.034, "#2f7d3a", "#8fd06a")
            blossom(s, o, x, y, R, *kinds[(i + s.k) % len(kinds)], turn=0.3 * i + s.k)
        return eyes(s, o, "#4a1c30" if lv < 3 else "#fffaf0")
    return f


def meadow(lv):
    """초원: 아래에서 풀이 자라 오르는 들. 한낮의 연둣빛 → 들국화가 핀 짙은 풀밭 → 노을 진 들의 양귀비"""
    def f(s):
        top, mid, low = (("#eaf7c4", "#c4e58a", "#86c152"), ("#c9efb0", "#7fce74", "#2f9a4c"), ("#ffd27a", "#ff9d5c", "#5d8a35"))[lv - 1]
        o = ground(s, sky(s, (0, low), (0.55, mid), (1, top)))
        rng = np.random.default_rng(60 + s.k)
        for i in range(26):
            x0, H, bend = -0.47 + 0.94 * i / 25 + rng.uniform(-0.01, 0.01), rng.uniform(0.18, 0.36), rng.uniform(-0.10, 0.10)
            y = np.clip((s.v + 0.48) / H, 0, 1)
            w = 0.017 * (1 - y) ** 0.7
            m = step(0.002, -0.002, np.abs(s.u - x0 - bend * y * y) - w) * (s.v + 0.48 < H) * room(s, 0.006, 0.020)
            paint(s, o, m, mix(hexc(("#4f9a34", "#17703a", "#2e6a24")[lv - 1]), hexc(("#a8d95e", "#5cc05e", "#8fbf48")[lv - 1]), y * rng.uniform(0.5, 1)), 0.35, h=0.006)
        if lv > 1:
            for i, (x, y) in enumerate(((-0.355, -0.33), (0.355, -0.33), (0.0, -0.375))):
                if lv == 2:
                    blossom(s, o, x, y, 0.100 if i < 2 else 0.075, "#f4f1e0", white, n=9, cut=0.30, turn=i)
                else:
                    blossom(s, o, x, y, 0.108 if i < 2 else 0.080, "#8e0f12", "#ff4a2a", heart="#2a0d0a", n=4, cut=0.14, turn=i)
        return eyes(s, o, "#1f3a12" if lv < 3 else "#33180c")
    return f


def lavender(lv):
    """라벤더 들: 면 전체가 지평선으로 모이는 꽃이랑. 옅은 새벽 들 → 한낮의 보랏빛 이랑과 초록 고랑 → 노을 아래 짙은 들"""
    def f(s):
        far = 0.375  # 지평선. 맨 윗줄 눈(가운데 0.22)보다 위라서 눈은 모두 꽃밭 위에 놓인다
        top, low = (("#bfe0fb", "#eaf5ff"), ("#8fc4f2", "#e4f2ff"), ("#4f2470", "#d9604f"))[lv - 1]
        air = [(0, low), (1, top)] if lv < 3 else [(0, "#ff9a56"), (0.30, "#f2607a"), (0.62, "#a53f9c"), (1, "#4a2583")]
        o = ground(s, ramp(np.clip((s.v - far) / (0.5 - far), 0, 1), air), 0.18, thin=False)
        if lv == 3:  # 해가 막 넘어간 자리의 빛. 둥근 해는 눈 하나로 잘못 세게 되어 그리지 않는다
            paint(s, o, np.exp(-(s.u / 0.20) ** 2 - ((s.v - far) / 0.05) ** 2) * 0.85, "#ffc062", 0.2)
        depth = np.clip((far - s.v) / (0.5 + far), 0, 1)
        q = s.u / (0.075 + 0.92 * depth) * (2.4, 2.2, 2.2)[lv - 1] + 0.5  # 소실점에서 퍼지는 이랑
        k = np.floor(q)
        across = np.abs(q - k - 0.5) * 2
        soil, lo, hi = (("#9279d2", "#bda2f4", "#eadfff"), ("#7fb377", "#8f5bea", "#c9a2ff"), ("#2a1b5c", "#5a2cb4", "#b07cf5"))[lv - 1]
        z = np.log(depth + 0.06) * 13  # 멀수록 촘촘한 포기
        wander = fbm(np.dstack([q * 0.9, z * 0.45, np.full_like(q, 3.0 + s.k * 5.0)]), 2)
        tuft = 0.5 + 0.5 * np.cos(z * TAU / 3.4 + k * 2.4 + 3.0 * wander)  # 간격이 고르지 않은 꽃 무더기
        speck = fbm(np.dstack([q * 3.2, z * 1.7, np.full_like(q, s.k * 5.0)]), 3)
        half = 0.56 + 0.26 * np.sqrt(tuft) + 0.16 * (speck - 0.5)
        crop = step(half + 0.05, half - 0.05, across) * (s.v < far)
        dome = np.sqrt(np.clip(1 - (across / half) ** 2, 0, 1))
        paint(s, o, (s.v < far) * 1.0, soil, 0.35)
        c = mix(hexc(lo), hexc(hi), np.clip(dome * 0.50 + 0.42 * tuft + 0.62 * (speck - 0.5) + 0.08 - 0.25 * (q - k - 0.5), 0, 1))
        paint(s, o, crop, c, 0.55, h=0.009 * dome * (0.35 + 0.65 * tuft) * np.clip(depth * 3, 0.15, 1))
        bloom = step(0.62, 0.80, fbm(np.dstack([q * 9.0, z * 5.0, np.full_like(q, 9.0 + s.k)]), 2)) * crop * tuft * step(0.25, 0.60, depth)
        paint(s, o, bloom * 0.75, ("#f0e4ff", "#e3d0ff", "#ffb7d8")[lv - 1], 0.3)  # 앞쪽 꽃송이
        paint(s, o, np.exp(-np.abs(s.v - far) / (0.020 if lv < 3 else 0.010)) * 0.75, ("#f6eeff", "#d9e9c8", "#ffb070")[lv - 1], 0.3)  # 지평선의 빛
        o["c"] = mix(o["c"], hexc("#fffaff"), 0.40 * step(0.05, 0.005, s.edge))
        if lv < 3:
            paint(s, o, step(PIP + 0.060, PIP + 0.010, s.rho) * 0.70, ("#efe6ff", "#ecdfff")[lv - 1], 0.4)  # 어두운 눈 둘레는 밝게 비운다
        return eyes(s, o, "#24104f" if lv < 3 else "#fff4dc")
    return f


def peach(lv):
    """복숭아: 살구 유약 → 귀에 열린 복숭아 두 알 → 붉게 익은 과육 바탕에 흰 복사꽃"""
    def f(s):
        if lv < 3:  # 한 귀에서 번지는 홍조, 2단계는 면 전체가 잘 익은 복숭아 껍질
            blush = np.hypot(s.u + 0.42, s.v + 0.42)
            c = mix(sky(s, (0, "#ffc79a"), (1, "#ffe2c4")), hexc("#ff8d94"), 0.85 * step(0.62, 0.05, blush)) if lv == 1 else mix(mix(hexc("#ffe3c0"), hexc("#ffb79c"), step(1.05, 0.50, blush)), hexc("#ff7f86"), step(0.80, 0.10, blush))
        else:
            c = mix(sky(s, (0, "#ff9a5e"), (1, "#f0476a")), hexc("#ffd9a0"), 0.25 * step(-0.2, 0.6, fbm(s.p * 3, 3)))
        o = ground(s, c)
        if lv == 2:
            seam = s.u - 0.115 * np.cos(s.v * 2.7) + 0.06  # 꼭지에서 내려오는 골
            rm = room(s, 0.012, 0.040) * step(-0.47, -0.30, s.v)
            paint(s, o, np.exp(-np.maximum(seam, 0) / 0.050) * step(-0.012, 0.004, seam) * 0.60 * rm, "#e0566a", 0.3)
            for turn, L in ((0.12, 0.30), (np.pi - 0.12, 0.25)):
                sprig(s, o, 0.06 - 0.06 * np.sign(np.cos(turn)), 0.415, -turn if turn < 1 else turn + 0.24, L, 0.052, "#1f7030", "#86cc58")
        for i, (x, y) in enumerate(CORNERS if lv == 3 else ()):
            x, y = x * 1.13, y * 1.13
            t0 = np.arctan2(y, x) + np.pi
            for turn in (-0.95, 0.95):
                sprig(s, o, x, y, t0 + turn, 0.17, 0.034, "#2a7a34", "#86cc58")
            blossom(s, o, x, y, 0.094, "#ff9fbc", "#fffafa", heart="#e8a01e", turn=0.4 * i)
        return eyes(s, o, "#5a1c10" if lv < 3 else "#4a0f0c")
    return f


def royal(lv):
    """로열: 짙은 남색 에나멜과 금테 → 굵은 금테와 네 귀의 금 백합 → 자줏빛 어의, 겹금테와 네 귀의 사파이어"""
    def f(s):
        c = mix(hexc(("#0d1950", "#0d1950", "#4a0a3c")[lv - 1]), hexc(("#1c348f", "#2145b8", "#8c1558")[lv - 1]), step(0.5, 0.0, np.hypot(s.u, s.v)))
        o = ground(s, c, 0.12, thin=False)
        d = box(s, 0.075)
        paint(s, o, step(0.0020, -0.0020, np.abs(d) - (0.008, 0.013, 0.020)[lv - 1]), "#e8b23e", 0.22, 1.0, h=0.006)
        if lv == 3:
            paint(s, o, step(0.0020, -0.0020, np.abs(d + 0.046) - 0.006) * room(s, 0.006, 0.012), "#e8b23e", 0.22, 1.0, h=0.004)
        for x, y in CORNERS if lv > 1 else ():
            x, y = x * 1.08, y * 1.08
            t0 = np.arctan2(y, x) + np.pi
            if lv == 2:  # 테에서 안쪽으로 핀 백합: 눈보다 어두운 금, 둥글지 않은 모양
                for turn, L, w in ((0.95, 0.150, 0.020), (-0.95, 0.150, 0.020), (0, 0.115, 0.026)):
                    a, b = at(s, x, y, t0 + turn)
                    m, v, dd = leaf(a, b, L, w)
                    paint(s, o, m * room(s, 0.006, 0.014), mix(hexc("#a8701c"), hexc("#e8b23e"), dd), 0.24, 1.0, h=0.010 * dd)
            else:
                q = np.hypot(s.u - x, s.v - y)
                paint(s, o, step(0.002, -0.002, q - 0.072) * room(s, 0.004, 0.010), "#e8b23e", 0.22, 1.0, h=0.006)
                a, b = at(s, x, y, 0)
                k = np.maximum(np.maximum(np.abs(a), np.abs(b)), (np.abs(a) + np.abs(b)) * 0.7071) / 0.052
                paint(s, o, step(1.0, 0.94, k) * room(s, 0.004, 0.010), mix(hexc("#0b35c8"), hexc("#7fc4ff"), np.where(k < 0.55, 0.75, np.clip(0.35 + 0.35 * np.sign(b - a), 0, 1))), 0.05, h=0.012)
        return eyes(s, o, "#ffdf74", 0.34, 0.25)
    return f


def carbon(lv):
    """카본: 굵은 능직 → 구리 테 → 구리실로 짠 능직과 겹테"""
    def f(s):
        n = 16
        U, W = (s.u + 0.5) * n, (s.v + 0.5) * n
        i, j = np.floor(U), np.floor(W)
        warp = ((i - j) % 4) < 2
        across = np.where(warp, U - i - 0.5, W - j - 0.5)
        bow = np.sqrt(np.clip(1 - (across * 1.75) ** 2, 0, 1))
        hi, lo = hexc("#565c66" if lv < 3 else "#3a3d44"), hexc("#1b1c21" if lv < 3 else "#0c0c0f")
        thread = ((i - j) % 8 == 0) & (lv == 3)  # 여덟 올에 하나씩 섞은 구리실
        c = np.where(warp[..., None], hi, lo) * (0.45 + 0.55 * bow)[..., None]
        c = np.where(thread[..., None], hexc("#f07a34") * (0.5 + 0.5 * bow)[..., None], c)
        c = mix(c, hexc("#26282e" if lv < 3 else "#121216"), step(0.055, 0.040, s.edge))
        c = c * (0.40 + 0.60 * quiet(s, 0.07))[..., None]
        o = ground(s, c, 0.32, thin=False)
        o["h"] = o["h"] + 0.003 * bow
        if lv == 3:
            o["m"] = np.where(thread, 0.7, 0.0).astype(np.float32)
        if lv > 1:
            d = box(s, 0.075)
            paint(s, o, step(0.002, -0.002, np.abs(d) - (0.013 if lv == 2 else 0.020)), "#ff9a58", 0.22, 1.0, h=0.006)
            if lv == 3:
                paint(s, o, step(0.002, -0.002, np.abs(d + 0.044) - 0.004) * room(s, 0.004, 0.010), "#ffb880", 0.22, 1.0, h=0.004)
        return eyes(s, o, "#f6f8fb")
    return f


def amber(lv):
    """앰버 글라스: 꿀빛 유리 → 위아래로 꿀이 찬 벌집 두 줄 → 네 변을 두른 벌집 테두리"""
    P = 0.150

    def f(s):
        z = np.zeros_like(s.u)
        o = ground(s, "#ffd9a0", 0.05, thin=False)
        o["c"] = np.broadcast_to(1 - 0.45 * step(0.06, 0.01, s.rho - PIP), z.shape)[..., None] * np.ones(3, np.float32)
        if lv > 1:
            q = np.stack([s.u / P, s.v / P], -1)
            d1, cxy = np.full_like(s.u, 9), np.zeros(s.u.shape + (2,))
            for off in ((0, 0), (0.5, 0.866)):
                cx, cy = np.round(q[..., 0] - off[0]) + off[0], np.round((q[..., 1] - off[1]) / 1.732) * 1.732 + off[1]
                x, y = np.abs(q[..., 0] - cx), np.abs(q[..., 1] - cy)
                h = np.maximum(x, x * 0.5 + y * 0.866)
                cxy, d1 = np.where((h < d1)[..., None], np.stack([cx, cy], -1), cxy), np.minimum(d1, h)
            out = np.maximum(np.abs(cxy[..., 0]), np.abs(cxy[..., 1])) * P
            diag = np.minimum(np.abs(cxy[..., 0]), np.abs(cxy[..., 1])) * P
            wall = (0.5 - d1) * P
            here = room(s, 0.012, 0.018) * ((np.abs(cxy[..., 1]) * P > 0.30) if lv == 2 else (out > 0.30))
            dome = np.sqrt(np.clip(1 - (d1 / 0.5) ** 2, 0, 1))
            paint(s, o, here * step(0.004, 0.009, wall), mix(hexc("#c86400" if lv == 2 else "#8a2c00"), hexc("#ffb42c" if lv == 2 else "#f08a12"), dome), 0.05, glow=0.92, h=0.012 * dome)
            paint(s, o, here * step(0.0110, 0.0080, wall) if lv == 2 else here * step(0.0130, 0.0100, wall), "#ffdc84" if lv == 2 else "#ffc650", 0.3, glow=0.97, h=0.006)
        return eyes(s, o, "#3d1603", glow=1.0)
    return f


def pixel(lv):
    """픽셀 큐브: 파란 벽돌 테두리 안의 검은 화면, 네모난 하늘색 눈, 드문드문 켜진 분홍 화소"""
    def f(s):
        n = 20
        U, W = (s.u + 0.5) * n, (s.v + 0.5) * n
        i, j = np.floor(U), np.floor(W)
        cu, cv = (i + 0.5) / n - 0.5, (j + 0.5) / n - 0.5
        fu, fv = U - i, W - j
        dot = step(0.0, 0.10, np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv)) - 0.03)
        ring = np.minimum(np.minimum(i, n - 1 - i), np.minimum(j, n - 1 - j))
        eye = np.zeros_like(s.u)
        for x, y in PIPS[s.value]:
            a, b = np.abs(s.u - (x / 100 - 0.5)), np.abs(s.v - (0.5 - y / 100))
            eye = np.maximum(eye, step(0.002, -0.002, np.maximum(a, b) - 0.080))
        rng = np.random.default_rng(12 + s.k)
        on = rng.random((n, n))[j.astype(int), i.astype(int)] > 0.97
        spark = on * (ring > 2) * step(PIP + 0.050, PIP + 0.055, s.rho) * dot * (1 - eye)
        wall = (ring < 2) * (1 - eye)
        brick = np.where((i + j) % 2 == 0, 1.0, 0.72) * (0.55 + 0.45 * dot)
        c = np.broadcast_to(hexc("#0a0d1e"), s.p.shape) * (0.7 + 0.5 * dot)[..., None]
        c = mix(c, hexc("#2c55ff") * brick[..., None], wall)
        c = mix(mix(c, hexc("#ff3f9a"), spark), hexc("#5cf0ff"), eye)
        o = ground(s, c, 0.28, thin=False)
        o["g"] = np.clip(eye * 0.95 + 0.30 * spark + 0.26 * wall * brick, 0, 1)
        o["h"] = 0.002 * dot + 0.006 * wall * dot
        return o
    return f


def ridge_line(s, y0, amp, k, seed):
    return y0 + amp * 1.6 * fbm(np.stack([(s.u + s.k * 1.7) * k, np.full_like(s.u, seed), np.zeros_like(s.u)], -1), 4)


def hanji(lv):
    """한지 수묵: 먹빛 산과 낙관 → 먹 가지에 핀 홍매 → 쪽물 들인 감지에 금니로 그린 산과 가지"""
    def f(s):
        fib = fbm(np.stack([s.u * 34, s.v * 34, np.full_like(s.u, s.k * 3.0)], -1), 4)
        c = mix(hexc("#efe5cc" if lv < 3 else "#101d4a"), hexc("#fdf8ea" if lv < 3 else "#24397c"), step(-0.4, 0.5, fib))
        o = ground(s, c, 0.75, thin=False)
        far = room(s, 0.010, 0.045) if lv < 3 else room(s, 0.024, 0.040)
        for y0, amp, k, ink, soft in ((-0.20, 0.09, 3.0, 0.38, 0.05), (-0.31, 0.08, 4.2, 0.92, 0.012)) if lv < 3 else ((-0.30, 0.09, 3.0, 0.38, 0.05), (-0.39, 0.06, 4.2, 0.92, 0.012)):  # 옅은 먼 산, 짙은 앞산
            d = ridge_line(s, y0, amp, k, y0 * 9) - s.v
            paint(s, o, (1 if lv < 3 else 0.22) * ink * step(-soft * 0.3, soft, d) * (0.45 + 0.55 * np.exp(-np.maximum(d, 0) / 0.12)) * far, "#1d2027" if lv < 3 else "#ffcf5e", 0.8 if lv < 3 else 0.4)
            if lv == 3:  # 금니로 그은 능선과 그 아래 준선
                for off, w, k2 in ((0.0, 0.0105, 1.0), (0.045, 0.0045, 0.8), (0.080, 0.0040, 0.6)):
                    paint(s, o, step(0.003, -0.001, np.abs(d - off) - w) * k2 * far, "#e9b544", 0.3)
        if lv > 1:  # 왼쪽 위 귀에서 뻗어 나온 매화 가지
            for turn, x0, y0, L, w in ((-0.04, -0.50, 0.435, 0.95, 0.034), (-1.53, -0.435, 0.46, 0.42, 0.024)):
                a, b = at(s, x0, y0, turn)
                b = b + 0.018 * np.sin(a * 19) + 0.010 * fbm(s.p * 14, 3)
                paint(s, o, step(0.003, -0.001, np.abs(b) - w * np.clip(1 - a / L, 0, 1) ** 0.6) * (a > 0) * (a < L) * room(s, 0.006, 0.014), "#17181c" if lv == 2 else "#f0bc4c", 0.7 if lv == 2 else 0.4)
            for i, (x, y, R) in enumerate(((-0.385, 0.385, 0.100), (0.03, 0.400, 0.076), (0.390, 0.390, 0.092))):
                blossom(s, o, x, y, R, *(("#a80f1c", "#f0454a") if lv == 2 else ("#d8202c", "#ff8a80")), heart="#ffd36a", turn=i, cut=0.26)
        x, y = 0.375, (0.375 if lv == 1 else -0.375)
        q = np.maximum(np.abs(s.u - x), np.abs(s.v - y))
        carve = (np.abs(s.u - x) < 0.007) | (np.abs(np.abs(s.v - y) - 0.022) < 0.006)
        paint(s, o, step(0.055, 0.051, q), "#c8261c", 0.6)
        paint(s, o, step(0.040, 0.037, q) * carve, "#fdf3e0", 0.6)
        return eyes(s, o, "#101114" if lv < 3 else "#fff6dc", 0.45)
    return f


def heaven(lv):
    """천사: 후광에서 빛이 내려오는 구름 위 하늘. 연보랏빛 새벽하늘과 후광 → 파란 하늘에 떠오른 금빛 후광과 빛살 → 금빛으로 물든 하늘, 굵고 환한 후광과 금테"""
    def f(s):
        c = (sky(s, (0, "#d3d3f6"), (0.5, "#cfd8f8"), (1, "#a9b4ea")), sky(s, (0, "#4d92e2"), (1, "#a9d3fb")), sky(s, (0, "#fff0b0"), (0.40, "#ffdc7a"), (0.72, "#f7b73a"), (1, "#d98a12")))[lv - 1]
        o = ground(s, c, 0.20, thin=False)
        hx, hy = s.u, s.v - 0.365
        turn = np.arctan2(hx, -hy)
        beam = 0.5 + 0.5 * np.cos(turn * 11 + 0.8 * np.sin(turn * 5 + s.k))
        if True:  # 후광에서 부챗살로 퍼지는 빛
            paint(s, o, step(0.45, 0.95, beam) * (hy < 0) * step(0.02, 0.10, np.hypot(hx, hy)) * step(0.80, 0.25, -hy) * (0.50, 0.55, 0.70)[lv - 1], "#fffbe8", 0.2)
        glow = np.exp(-(hx * hx + (hy * 1.8) ** 2) / 0.030)
        paint(s, o, glow * (0.35, 0.35, 0.45)[lv - 1], ("#ffffff", "#fff3c4", "#ffdf80")[lv - 1], 0.2)
        rng = np.random.default_rng(70 + s.k)
        lit, dark = (("#ffffff", "#b3b4e4"), ("#ffffff", "#6f9fdc"), ("#fffdf2", "#e08a4a"))[lv - 1]
        for row, (y0, R, n, seat) in enumerate(((-0.285, 0.100, 7, -0.33), (-0.415, 0.115, 6, -0.46))):  # 뒤 구름, 앞 구름: 봉우리 여럿이 한 덩어리로 이어진다
            puffs = [(-0.52 + 1.04 * j / (n - 1) + rng.uniform(-0.035, 0.035), rng.uniform(-0.03, 0.03), R * rng.uniform(0.75, 1.25)) for j in range(n)]
            puffs = [(x, y0 - 0.055 * np.cos(x * TAU) * (1 - 0.4 * row) + dy, r) for x, dy, r in puffs]
            puffs += [(x + rng.uniform(-0.05, 0.05), y - 0.065, r * 1.05) for x, y, r in puffs]
            for x, y, r in puffs[:n]:
                paint(s, o, step(1.35, 0.95, np.hypot(s.u - x, s.v - y) / r) * 0.35, dark, 0.4)
            paint(s, o, (s.v < seat) * 1.0, mix(hexc(dark), hexc(lit), 0.80), 0.42)
            for x, y, r in puffs:
                d = np.hypot(s.u - x, s.v - y) / r
                nx, ny = (s.u - x) / r, (s.v - y) / r
                paint(s, o, step(0.03, -0.05, d - 1), mix(hexc(dark), hexc(lit), np.clip(0.72 + 0.42 * ny - 0.16 * nx, 0, 1)), 0.42, h=0.018 * np.sqrt(np.clip(1 - d * d, 0, 1)))
        w, h, t = ((0.118, 0.046, 0.018), (0.124, 0.050, 0.024), (0.128, 0.054, 0.028))[lv - 1]
        q = np.hypot(hx / w, hy / h)
        ring = np.abs(q - 1) * np.hypot(hx, hy) / np.maximum(q, 1e-3)
        paint(s, o, step(1.0, 0.7, q) * (0.35, 0.60, 0.75)[lv - 1], ("#8088d4", "#2f6fc4", "#a85a06")[lv - 1], 0.2)  # 고리 안쪽은 어두워 고리가 빛나 보인다
        paint(s, o, np.exp(-np.maximum(ring - t, 0) / 0.016) * (0.35, 0.60, 0.75)[lv - 1], ("#fff6d0", "#ffe07a", "#ffd257")[lv - 1], 0.2)
        paint(s, o, step(t + 0.002, t - 0.003, ring), mix(hexc(("#f2c04c", "#e59f1c", "#d98410")[lv - 1]), hexc("#fffbe2"), np.clip(0.62 + (hy * np.sign(q - 1)) / t * 0.5 - 0.35 * (ring / t) ** 2 + 0.25 * (hy < 0), 0, 1)), 0.22, h=0.012 * np.sqrt(np.clip(1 - (ring / t) ** 2, 0, 1)))
        if lv == 3:
            paint(s, o, step(0.002, -0.002, np.abs(box(s, 0.040)) - 0.016), "#f2c14e", 0.2, 1.0, h=0.008)
        return eyes(s, o, ("#33357c", "#123a78", "#5a2606")[lv - 1], 0.2)
    return f


def abyss(lv):
    """심연: 위에서 빛줄기가 내려오는 바다 → 푸른 산호가 빛나는 바닥 → 보랏빛 심해의 분홍 산호 숲"""
    def f(s):
        c = (sky(s, (0, "#01060f"), (0.5, "#04203a"), (1, "#0f6f8e")), sky(s, (0, "#021226"), (0.5, "#06406c"), (1, "#18a0b8")), sky(s, (0, "#1a0636"), (0.5, "#3a1478"), (1, "#2f6fd0")))[lv - 1]
        x = s.u + 0.35 * (s.v - 0.5)
        ray = step(0.15, 0.75, 0.5 + 0.5 * np.sin(x * 15 + s.k * 2 + 1.6 * np.sin(x * 6 + s.k))) * step(-0.25, 0.5, s.v) * quiet(s, 0.08)
        c = mix(c, hexc(("#4fd0d8", "#7ff0ee", "#8fc0ff")[lv - 1]), 0.50 * ray)
        o = ground(s, c * (0.55 + 0.45 * quiet(s, 0.07))[..., None], 0.10, thin=False)
        floor = ridge_line(s, -0.36, 0.05, 4.0, 3.0) - s.v
        paint(s, o, step(-0.004, 0.006, floor) * room(s, 0.010, 0.030), ("#010409", "#031022", "#10021f")[lv - 1], 0.3)
        if lv > 1:
            rng = np.random.default_rng(31 + s.k)
            hues = (("#0fd0c0", "#9ffff0"), ("#1e8cff", "#a8dcff")) if lv == 2 else (("#ff3f9a", "#ffc0e0"), ("#ff8a3a", "#ffe0a0"), ("#a04cff", "#e6c8ff"))
            for i, x0 in enumerate((-0.40, -0.10, 0.12, 0.40) if lv == 2 else (-0.42, -0.30, -0.08, 0.10, 0.31, 0.43)):
                lo, hi = hues[i % len(hues)]
                H = (0.30 if abs(x0) > 0.28 else 0.13) * (1 if lv == 2 else 1.15)
                for k in range(5):  # 부챗살로 갈라진 산호 가지
                    turn = np.pi / 2 + (k - 2) * 0.30 + rng.uniform(-0.06, 0.06)
                    a, b = at(s, x0, -0.46, turn)
                    L = H * (1.0 - 0.10 * abs(k - 2))
                    m = step(0.002, -0.002, np.abs(b + 0.02 * np.sin(a * 22 + k)) - 0.0125 * (1.15 - 0.4 * a / L)) * (a > 0) * (a < L)
                    m = np.maximum(m, step(0.002, -0.002, np.hypot(a - L, b + 0.02 * np.sin(L * 22 + k)) - 0.020)) * room(s, 0.010, 0.022)
                    paint(s, o, m, mix(hexc(lo), hexc(hi), np.clip(a / L, 0, 1)), 0.3, glow=0.35 + 0.35 * np.clip(a / L, 0, 1), h=0.008)
        return eyes(s, o, "#f2fffd")
    return f


def gem(cut, ink, metal):
    """보석: 가운데를 중심으로 대칭인 커팅. 단계마다 면이 늘고 밝아지며, 3단계는 금속 난집에 물린다.
    cut: brilliant(루비, 팔각), star(사파이어, 여섯 갈래), step(에메랄드, 계단)"""
    ink = [hexc(x) for x in ink]

    def make(lv):
        def f(s):
            th, r = np.arctan2(s.v, s.u), np.hypot(s.u, s.v)
            au, av = np.abs(s.u), np.abs(s.v)
            if cut == "step":  # 귀를 자른 네모 계단
                k = np.maximum(np.maximum(au, av), (au + av) * 0.66)
                rings = ((0.34,), (0.17, 0.27, 0.37), (0.18, 0.28, 0.38))[lv - 1]
                ring = sum((k > x).astype(int) for x in rings)
                side = np.where((au + av) * 0.66 >= np.maximum(au, av), 4 + (s.u * s.v > 0), np.where(au > av, np.where(s.u > 0, 0, 1), np.where(s.v > 0, 2, 3)))
                light = np.array([0.30, 0.62, 0.86, 0.16, 0.55, 0.70])[side]
                tone = np.where(ring == 0, 0.50, np.where(ring % 2 == 1, light, 0.25 + 0.55 * (1 - light)))
                if lv > 1:
                    tone = np.where(ring == 0, 0.42 + 0.30 * (s.v > -s.u), tone)
                gap = np.min([np.abs(k - x) for x in rings], 0)
            else:
                n = (8, 8, 16)[lv - 1] if cut == "brilliant" else (6, 12, 12)[lv - 1]
                w = TAU / n
                i = np.floor(th / w + 0.5)
                f_ = np.abs(th / w + 0.5 - i - 0.5) * 2  # 면 가운데 0, 모서리 1
                table = (0.20, 0.17, 0.15)[lv - 1] + (0.0, 0.10, 0.11)[lv - 1] * f_
                crown = 0.36 + (0.06 if lv == 1 else 0.05) * (1 - f_)
                half = np.floor(th / w)
                lit = 0.5 + 0.5 * np.cos(i * w - 2.2)
                lit2 = 0.5 + 0.5 * np.cos((half + 0.5) * w - 2.2)
                alt = (i.astype(int) % 2) * 1.0
                tone = np.where(r < table, 0.28 + 0.44 * alt + 0.16 * lit, np.where(r < crown, 0.12 + 0.76 * (0.45 * lit2 + 0.55 * (half.astype(int) % 2)), 0.20 + 0.45 * lit))
                if lv == 1:
                    tone = np.where(r < table, 0.52, np.where(r < crown, 0.18 + 0.66 * lit, 0.24 + 0.30 * lit2))
                gap = np.minimum(np.abs(r - table), np.abs(r - crown))
                gap = np.minimum(gap, r * np.abs(np.sin((1 - f_) * w / 2)) + 9 * (r > crown)) if lv > 1 else gap
            q = quiet(s, 0.075)
            tone = 0.36 + (tone - 0.36) * (0.30 + 0.70 * q)
            deep = ((1.0, 0.80, 0.62) if cut != "step" else (1.12, 0.62, 0.50))[lv - 1]  # 단계가 오를수록 돌빛이 깊고 불꽃은 그대로
            lo, mid, hi = ink[0] * deep, ink[1] * deep, ink[2]
            tone = np.where(tone > 0.5, 0.5 + (tone - 0.5) * (1.0 - 0.45 * step(0.42, 0.10, r)), tone)  # 가운데는 눈보다 밝지 않게
            c = mix(mix(lo, mid, np.clip(tone * 2, 0, 1)), hi, np.clip(tone * 2 - 1, 0, 1))
            c = mix(c, hi, step(0.006, 0.002, gap) * 0.55 * q)
            o = ground(s, c, 0.06, thin=False)
            o["c"] = mix(o["c"], mix(mid, hi, 0.35), 0.6 * step(0.045, 0.015, s.edge))
            if lv == 3:
                d = box(s, 0.064)
                paint(s, o, step(0.002, -0.002, np.abs(d) - 0.024), metal, 0.24, 1.0, h=0.008)
                for x, y in CORNERS:  # 돌을 무는 발
                    a, b = at(s, x * 1.13, y * 1.13, np.arctan2(y, x) + np.pi)
                    paint(s, o, step(0.002, -0.002, np.hypot(np.maximum(a - 0.055, 0) + np.minimum(a, 0), b) - 0.026) * room(s, 0.004, 0.010), metal, 0.2, 1.0, h=0.016)
            return eyes(s, o, white, 0.12)
        return f
    return make


def thousand(lv):
    """천승 황금: 윤을 낸 통금에 초록 칠보로 상감한 월계관. 1000승 업적의 단 한 가지 모습.
    금 잎을 초록 바탕에 놓으면 탁자 크기에서 희끗한 점으로 부서지므로, 금 바탕에 짙은 잎을 크고 적게 놓는다"""
    def f(s):
        q = np.hypot(s.u, s.v)
        o = ground(s, mix(hexc("#dca032"), hexc("#ffdc80"), step(0.52, 0.0, q)), 0.22, thin=False)
        o["m"] = o["m"] + 1.0
        o["r"] = o["r"] + 0.05 * (0.5 + 0.5 * np.cos(q * 420))  # 선반으로 깎은 동심원 결
        # 네모에 가까운 둥근 길: 귀퉁이로 갈수록 바깥으로 나가 귀퉁이 눈과 닿지 않는다
        path = lambda t: 0.418 / (np.abs(np.cos(t)) ** 4.5 + np.abs(np.sin(t)) ** 4.5) ** (1 / 4.5)
        th = np.abs(np.arctan2(s.u, -s.v))  # 아래 가운데에서 잰 각
        stem = step(0.0105, 0.0065, np.abs(q - path(np.arctan2(s.v, s.u)))) * step(2.02, 1.96, th)
        paint(s, o, stem * room(s, 0.004, 0.012), "#043d27", 0.42, 0.0, h=0.004)
        for side in (1, -1):  # 아래 매듭에서 갈라져 올라가 위에서 열린 두 가지. 잎은 아래가 크고 끝으로 갈수록 작다
            for deg, L, w in ((-69, 0.210, 0.042), (-43, 0.215, 0.050), (-14, 0.190, 0.042), (12, 0.170, 0.038), (33, 0.150, 0.034)):
                t = np.radians(deg)
                x, y = path(t) * np.cos(t), path(t) * np.sin(t)
                x2, y2 = path(t + 0.05) * np.cos(t + 0.05), path(t + 0.05) * np.sin(t + 0.05)
                turn = np.arctan2(y2 - y, x2 - x) - 0.10
                a, b = at(s, side * x, y, turn if side > 0 else np.pi - turn)
                m, v, d = leaf(a + L / 2, b, L, w)
                rim = leaf(a + L / 2 + 0.012, b, L + 0.024, w + 0.012)[0]
                paint(s, o, rim * room(s, 0.004, 0.012), "#ffe39a", 0.20, 1.0, h=0.006)  # 칠보를 가두는 금선
                paint(s, o, m * room(s, 0.008, 0.016), mix(hexc("#01271a"), hexc("#06603c"), d), 0.42, 0.0, h=0.007 * d)
        knot = np.hypot(s.u / 0.040, (s.v + 0.412) / 0.030)
        paint(s, o, step(1.35, 1.25, knot), "#7a4a0c", 0.35, 1.0, h=-0.004)
        paint(s, o, step(1.05, 0.90, knot), "#ffe9a6", 0.18, 1.0, h=0.012 * np.sqrt(np.clip(1 - knot ** 2, 0, 1)))  # 두 가지를 묶은 금 매듭
        return eyes(s, o, "#050302", 0.55)
    return f


SCENES = dict(ruby=gem("brilliant", ("#6e0418", "#d0122f", "#ff5568"), "#f2c14e"), sapphire=gem("star", ("#081a66", "#1c4fd8", "#4f98f5"), "#b9c6da"), emerald=gem("step", ("#03401f", "#0f9150", "#4fd68a"), "#f2c14e"), flower=flower, meadow=meadow, pastel_lavender=lavender, pastel_peach=peach, royal=royal, carbon=carbon, glass_amber=amber, pixel_cube=pixel, ink_hanji=hanji, heaven_wing=heaven, abyss=abyss, ach_gold=thousand)
