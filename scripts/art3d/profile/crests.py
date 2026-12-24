"""강화 단계의 메달 둘레 장식. 메달 뒤에 깔리는 그림 한 장이라 메달은 그대로 두고 단계만 바뀐다.
2단계는 네 곳, 3단계는 한 바퀴를 두르고 위에 큰 장식이 선다. 모양은 메달의 소재를 따른다(불꽃 메달에는 불길, 눈꽃에는 고드름).
사용: python crests.py <이름|all> <출력 폴더> <샘플> <해상도>"""
from medals import *

_puff, K = puff, 1.5


def puff(pts, mat, high, width, z):
    """메달 안쪽용 puff는 반지름 1까지만 그린다. 줄여서 만들고 다시 키운다"""
    o = _puff([(p[0] / K, p[1] / K) for p in pts], mat, high / K, width / K, z / K, 520)
    o.scale = (K, K, K)
    return o


SPAN = 1.42  # 그림 반폭(메달 반지름 = 1). 연구실 CSS의 배율과 같은 값


def at(pts, a, r, s, flip=1):
    """장식 하나의 좌표(x 옆, y 바깥)를 테두리의 각도 a로 옮긴다"""
    return [(s * flip * x * math.cos(a) + (r + s * y) * math.sin(a), -s * flip * x * math.sin(a) + (r + s * y) * math.cos(a), *rest) for x, y, *rest in pts]


def leaf(a, s, mat, flip=1, r=0.93):
    puff(spline(at([(0, 0, 1), (0.13, 0.12), (0.10, 0.30), (-0.06, 0.46, 1), (-0.10, 0.22)], a, r, s, flip)), mat, 0.09 * s, 0.10, -0.06)


def tongue(a, s, mat, flip=1, r=0.93, z=-0.06):
    puff(spline(at([(-0.15, 0), (-0.13, 0.14), (0.0, 0.26), (0.02, 0.50, 1), (0.13, 0.30), (0.11, 0.18), (0.18, 0.0)], a, r, s, flip)), mat, 0.10 * s, 0.12, z)


def spike(a, s, mat, w=0.075, r=0.90, tip=0.46):
    p, q = at([(0, 0), (0, tip)], a, r, s)
    m = at([(0, tip * 0.45)], a, r, s)[0]
    rod((*p, -0.05), (*m, -0.02), w * s * 0.8, mat, w * s)
    rod((*m, -0.02), (*q, -0.04), w * s, mat, 0.004)


def curl(a, s, mat, flip=1):
    """물마루: 넘어가는 물결 한 자락"""
    puff(spline(at([(-0.22, 0), (-0.12, 0.20), (0.06, 0.32), (0.22, 0.24), (0.20, 0.12, 1), (0.08, 0.17), (0.05, 0.06), (0.16, 0)], a, 0.95, s, flip)), mat, 0.10 * s, 0.10, -0.06)


def spark(a, s, mat, r=1.12):
    """네 갈래 별"""
    n = [((0.040 if i % 2 else 0.15) * math.sin(math.pi * i / 4), (0.040 if i % 2 else (0.25 if i % 4 == 0 else 0.15)) * math.cos(math.pi * i / 4)) for i in range(8)]
    shape(at(n, a, r, s), mat, 0.03 * s, 0.022 * s, 0.02, seg=3)


def arc(a0, a1, r0, r1, mat, z=-0.06, depth=0.05):
    k = [a0 + (a1 - a0) * i / 24 for i in range(25)]
    shape([(r1 * math.sin(a), r1 * math.cos(a)) for a in k] + [(r0 * math.sin(a), r0 * math.cos(a)) for a in reversed(k)], mat, depth, 0.025, z, seg=4)


def pearl(a, rr, r, mat, z=-0.02):
    ball(rr, (r * math.sin(a), r * math.cos(a), z), mat, seg=24)


def around(n, lv, first=0.0):
    """2단계는 대각선 네 곳, 3단계는 위쪽 장식 자리를 비운 한 바퀴"""
    if lv == 2:
        return [math.pi / 4 + i * math.pi / 2 for i in range(4)]
    return [a for a in (TAU * (i + first) / n for i in range(n)) if min(a, TAU - a) > 0.24]


def planet(lv):
    g, m = gold("g", "#ffd27a"), principled("moon", "#b79bff", 0.25, coat=1)
    ring = lambda r, w: disc([(r - w, 0.0), (r, w), (r + w, 0.0), (r, -w)], g, -0.05)
    if lv == 2:
        for a in around(4, 2):
            spark(a, 1.15, g, 1.10)
        return
    ring(1.17, 0.018)  # 궤도 하나를 두르고 달과 별이 그 위를 돈다
    for i in range(1, 16):
        a = TAU * i / 16
        spark(a, 1.0, g, 1.17) if i % 2 == 0 else pearl(a, 0.062 if i % 4 == 1 else 0.042, 1.17, m, 0.0)
    spark(0, 1.75, g, 1.13)


def surf(a, s, mat, z, r=0.92):
    """한쪽으로 넘어가는 물마루. 밑이 넓고 끝만 말려 촉수가 아니라 파도로 읽힌다"""
    puff(spline(at([(-0.42, 0), (-0.26, 0.15), (-0.05, 0.31), (0.16, 0.36), (0.31, 0.25), (0.33, 0.11, 1), (0.22, 0.19), (0.13, 0.13), (0.20, 0.0)], a, r, s)), mat, 0.10 * s, 0.12, z)


def scallop(a, s, shell, rib):
    """부챗살 조개: 골마다 결이 도드라진다"""
    puff(spline(at([(-0.07, 0.0, 1), (0.07, 0.0, 1), (0.21, 0.17), (0.16, 0.31), (0, 0.36), (-0.16, 0.31), (-0.21, 0.17)], a, 0.90, s)), shell, 0.11 * s, 0.10, 0.0)
    for f in (-0.62, -0.31, 0, 0.31, 0.62):
        p, q = at([(f * 0.07, 0.05), (math.sin(f) * 0.29, 0.03 + math.cos(f) * 0.29)], a, 0.90, s)
        rod((*p, 0.17 * s), (*q, 0.135 * s), 0.020 * s, rib, 0.036 * s)


def coral(a, s, mat):
    for (x0, y0), (x1, y1), r in (((0, 0), (0, 0.20), 0.046), ((0, 0.10), (-0.13, 0.26), 0.036), ((0, 0.16), (0.12, 0.30), 0.036), ((0, 0.20), (-0.01, 0.36), 0.034), ((-0.07, 0.19), (-0.17, 0.20), 0.026)):
        p, q = at([(x0, y0), (x1, y1)], a, 0.92, s)
        rod((*p, -0.03), (*q, -0.01), r * s, mat, r * 0.85 * s)
        ball(r * s, (*q, -0.01), mat, seg=16)


def wave(lv):
    """파도가 밀어 올린 것: 조개, 산호, 진주"""
    sh, rb = principled("sh", "#ffab5c", 0.35, sss=0.1, coat=0.6), principled("rb", "#fff0d6", 0.4)
    co, pe = principled("co", "#ff5f6d", 0.42, sss=0.25), principled("pe", "#fff6ee", 0.12, coat=1, sss=0.2)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        scallop(a, 0.95 if lv == 2 else 1.0, sh, rb)
        for f in (-1, 1):
            pearl(a + f * 0.27, 0.055, 1.02, pe)
    if lv == 3:
        for i in range(4):
            for f in (-1, 1):
                coral(i * math.pi / 2 + f * 0.17, 1.0 if i != 2 else 0.8, co)
            pearl(i * math.pi / 2, 0.085, 1.05, pe, 0.02)


def flame(lv):
    a_, c_, b_ = enamel("f1", "#f0400f"), enamel("f3", "#ff7a1f"), enamel("f2", "#ffc83f")
    if lv == 2:
        for a in around(4, 2):
            for d, k in ((-0.16, 0.62), (0.16, 0.62), (0, 1.0)):
                tongue(a + d, k, a_ if k < 1 else c_, 1 if a < math.pi else -1, z=-0.09 if k < 1 else -0.04)
        return
    N = 30  # 겹친 불길이 끊김 없이 한 바퀴를 두르고 위로 갈수록 커진다
    for i in range(N):
        a = TAU * i / N
        up, s = 0.5 + 0.5 * math.cos(a), 1 if a < math.pi else -1
        k = (0.62 + 0.42 * up) * (1.0 if i % 3 == 0 else 0.72 if i % 3 == 1 else 0.86)
        tongue(a, k, a_ if i % 2 else c_, s, z=-0.10 if i % 2 else -0.06)
        if i % 3 == 0:
            tongue(a, k * 0.52, b_, s, z=-0.01)


def snowflake(lv):
    ice, s_ = principled("ice", "#a9ddff", 0.12, coat=1), silver()
    for i in range(6):  # 눈 결정의 여섯 가지가 테두리 밖으로 자란다
        a = TAU * i / 6
        L = 0.26 if lv == 2 else 0.42
        p, q = at([(0, 0), (0, L)], a, 0.94, 1)
        rod((*p, -0.03), (*q, -0.03), 0.042, ice, 0.028)
        for h, w in (((0.15, 0.10),) if lv == 2 else ((0.13, 0.13), (0.27, 0.09))):
            for f in (-1, 1):
                p, q = at([(0, h - 0.02), (f * w, h + w * 0.8)], a, 0.94, 1)
                rod((*p, -0.03), (*q, -0.03), 0.032, ice, 0.022)
        if lv == 3:
            for d, k in ((-0.30, 0.55), (-0.15, 0.40), (0.15, 0.40), (0.30, 0.55)):
                spike(a + TAU / 12 + d * 0.62, k + 0.12 * (abs(d) < 0.2), ice, 0.10)
    if lv == 3:
        for i in range(24):
            pearl(TAU * (i + 0.5) / 24, 0.03, 1.025, s_)


def saucer(a, s, hull, dome, lights):
    """작은 비행접시: 접시, 유리 돔, 배의 불빛"""
    puff(at([(0.27 * math.cos(t), 0.13 + 0.085 * math.sin(t)) for t in (TAU * i / 28 for i in range(28))], a, 0.94, s), hull, 0.10 * s, 0.09, 0.0)
    puff(at([(0.125 * math.cos(t), 0.19 + 0.15 * max(math.sin(t), -0.25)) for t in (TAU * i / 24 for i in range(24))], a, 0.94, s), dome, 0.10 * s, 0.08, -0.02)
    for k, x in enumerate((-0.16, 0, 0.16)):
        (u, v), = at([(x, 0.105 if k == 1 else 0.12)], a, 0.94, s)
        ball(0.030 * s, (u, v, 0.10 * s), lights[k % 2], seg=16)


def alien(lv):
    """메달 둘레를 도는 비행접시들. 3단계는 별과 큰 모선이 더해진다"""
    hull, dome = principled("hull", "#c9c4ee", 0.24, 0.85, wear=0.04), principled("dome", "#4ff0dc", 0.08, coat=1, emit="#35e8d0", emit_strength=0.35)
    li = [principled("l%d" % k, c, 0.1, coat=1, emit=c, emit_strength=0.9) for k, c in enumerate(("#ffe24a", "#ff5fd0"))]
    st = gold("st", "#ffd45e")
    if lv == 2:
        for i in range(4):
            saucer(math.pi / 4 + i * math.pi / 2, 0.92, hull, dome, li)
        return
    saucer(0, 1.35, hull, dome, li)
    for i in range(1, 6):
        saucer(TAU * i / 6, 0.92, hull, dome, li)
    for i in range(6):
        a = TAU * (i + 0.5) / 6
        spark(a, 0.80, st, 1.08)


def golden_die(lv):
    g = gold("g", "#ffbd45")
    for a in (around(20, lv, 0.5) if lv == 3 else [k * math.pi / 2 + math.pi / 4 + d for k in range(4) for d in (-0.13, 0.13)]):
        up = (1 if a < math.pi else -1)
        leaf(a, 0.86, g, -up)
    if lv == 3:
        c = at([(-0.27, 0), (0.27, 0), (0.34, 0.30), (0.14, 0.16), (0, 0.40), (-0.14, 0.16), (-0.34, 0.30)], 0, 0.98, 0.92)
        puff(c, g, 0.12, 0.08, -0.03)
        for x, y in ((-0.34, 0.33), (0, 0.42), (0.34, 0.33)):
            ball(0.05, (x * 0.92, 0.98 + y * 0.92, 0.03), principled("ruby", "#ea2540", 0.08, coat=1), seg=24)


def crystal(lv):
    cs = [principled("c%d" % k, c, 0.08, coat=1) for k, c in enumerate(("#8fe6ff", "#c79bff", "#ff9fe0"))]
    if lv == 2:
        for a in around(4, 2):
            for d, k in ((-0.17, 0.62), (0.17, 0.62), (0, 0.95)):
                spike(a + d, k, cs[int(abs(d) * 10) % 3], 0.13, tip=0.42)
        return
    rnd = random.Random(4)
    for i in range(34):  # 원석을 깬 자리처럼 크기가 다른 결정이 빈틈없이 돋는다
        a = TAU * i / 34 + rnd.uniform(-0.03, 0.03)
        up = 0.5 + 0.5 * math.cos(a)
        spike(a, (0.60 + 0.45 * up) * (1.0 if i % 3 == 0 else rnd.uniform(0.55, 0.78)), cs[rnd.randrange(3)], 0.15, tip=0.42)


ALL = dict(planet=planet, wave=wave, flame=flame, snowflake=snowflake, alien=alien, golden_die=golden_die, crystal=crystal)
if __name__ == "__main__":
    which, out, samples, res = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    os.makedirs(out, exist_ok=True)
    for n in ALL if which == "all" else which.split(","):
        for lv in (2, 3):
            reset(samples, (res, res), True, look="AgX - Punchy", exposure=0.2)
            world("#d9c9b8", 0.75)
            camera((0, 0, 9), (0, 0, 0), 2 * math.degrees(math.atan(SPAN / 9)))
            area((-3.2, 4.4, 5), (0, 0, 0), (2.2, 2.2), 330, "#fff1dc")
            area((4, -1, 4), (0, 0, 0), (3, 3), 70, "#a9c4ff")
            area((0.5, 5, 1), (0, 0, 0), (4, 1), 130, "#ffffff")
            area((-2, 5, 11), (0, 0, 0), (12, 9), 2600, "#fff6e8")
            ALL[n](lv)
            render(f"{out}/{n}-{lv}.png")
