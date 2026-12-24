"""시너지 연출의 소품: 주사위가 지나간 자리에 실제로 놓이는 물건(꽃, 조개, 사탕, 깃털 …)을 입체로 만들어 굽는다.
한 장 = 가로 6칸(판 위에서 돌려 놓은 방향, 빛은 늘 왼쪽 위) x 세로 갈래. 사용: python props.py <이름,이름|all> <출력 폴더> [샘플] [칸]"""
import math, os, sys
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__))]
from sprites import *
from sprites import gild, vivid
from medals import bez2, _mat_of

YAWS = 6
P = principled


def turned(pts, a, k=1.0, at=(0, 0)):
    c, s = math.cos(a), math.sin(a)
    return [((x * c + y * s) * k + at[0], (-x * s + y * c) * k + at[1], *r) for x, y, *r in pts]


def shaded(name, inner, outer, r0=0.1, r1=0.8, rough=0.42):
    """가운데에서 끝으로 색이 옮아가는 꽃잎"""
    m, t, b = _mat_of(name)
    tc, ln, rp = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeVectorMath"), t.nodes.new("ShaderNodeValToRGB")
    ln.operation = "LENGTH"
    e = rp.color_ramp.elements
    e[0].position, e[0].color, e[1].position, e[1].color = r0, srgb(inner), r1, srgb(outer)
    t.links.new(tc.outputs["Object"], ln.inputs[0]); t.links.new(ln.outputs["Value"], rp.inputs[0]); t.links.new(rp.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value = rough, 0.3
    return m


PETAL = spline([(0, 0.08), (0.26, 0.30), (0.40, 0.62), (0.28, 0.90), (0, 0.94), (-0.28, 0.90), (-0.40, 0.62), (-0.26, 0.30)])
NOTCH = spline([(0, 0.08), (0.26, 0.30), (0.38, 0.62), (0.28, 0.90), (0.10, 0.95, 1), (0, 0.82, 1), (-0.10, 0.95, 1), (-0.28, 0.90), (-0.38, 0.62), (-0.26, 0.30)])
RAY = spline([(0, 0.10), (0.10, 0.35), (0.14, 0.70), (0.06, 0.94), (-0.06, 0.94), (-0.14, 0.70), (-0.10, 0.35)])


def flower(n, pts, inner, outer, heart, core=0.15, rings=1, high=0.13):
    for q in range(rings):
        m = shaded(f"p{q}", inner, outer)
        for i in range(n):
            puff(turned(pts, TAU * (i + 0.5 * q) / n, 1 - 0.30 * q), m, high, 0.22, 0.10 * q + 0.012 * (i % 2))
    ball(core, (0, 0, 0.12 + 0.10 * (rings - 1)), P("core", heart, 0.45, coat=0.3), (1, 1, 0.7))
    dot = P("dot", "#fff0b0" if heart != "#ffd23c" else "#e08a10", 0.4)
    for i in range(9):
        a = TAU * i / 9
        ball(0.028, (core * 0.72 * math.sin(a), core * 0.72 * math.cos(a), 0.12 + 0.10 * (rings - 1) + core * 0.52), dot, seg=10)


def leafy(c, vein, pts=((0, -0.86, 1), (0.30, -0.44), (0.40, 0.06), (0.20, 0.58), (0, 0.92, 1), (-0.20, 0.58), (-0.40, 0.06), (-0.30, -0.44)), at=(0, 0), a=0.0, k=1.0, z=0.0):
    pts = turned(list(pts), a, k, at)
    puff(spline(pts), P("lf" + c, c, 0.42, coat=0.4, sss=0.08), 0.16 * k, 0.34 * k, z)
    q = turned([(0, -0.80), (0, 0.70)], a, k, at)
    v, h = P("vn" + c, vein, 0.5), z + 0.17 * k
    rod((*q[0], z + 0.05), (*q[1], h), 0.030 * k, v, 0.012 * k)
    for y in (-0.42, -0.08, 0.28):
        for s in (1, -1):
            b = turned([(0, y), (s * 0.30, y + 0.22)], a, k, at)
            rod((*b[0], h), (*b[1], z + 0.12 * k), 0.018 * k, v, 0.006 * k)


_oak = [(0, -0.90, 1), (0.10, -0.62), (0.34, -0.58), (0.26, -0.36), (0.52, -0.22), (0.32, -0.02), (0.56, 0.22), (0.30, 0.36), (0.36, 0.66), (0.12, 0.70), (0, 0.94)]
OAK = _oak + [(-x, y) for x, y, *r in _oak[-2:0:-1]]


def tuft(c):
    for i, (a, l) in enumerate(((-0.95, 0.62), (-0.55, 0.86), (-0.18, 0.98), (0.22, 0.92), (0.60, 0.80), (1.0, 0.58))):
        x, y = math.sin(a) * l, math.cos(a) * l
        g = ("#3f9a35", "#6cc247", "#8fd655")[i % 3]
        n = (math.cos(a) * 0.10, -math.sin(a) * 0.10)
        puff(spline([(-n[0], -0.55 - n[1], 1), (x * 0.45 - n[0], y * 0.45 - 0.45 - n[1]), (x * 0.95, y * 1.25 - 0.45, 1), (x * 0.45 + n[0], y * 0.45 - 0.45 + n[1]), (n[0], -0.55 + n[1], 1)]), P("g" + g, g, 0.45, coat=0.3), 0.10, 0.10, 0.03 * i)


def clover4(c):
    g = shaded("cl", "#1e7a34", "#58c25a", 0.1, 0.8)
    for i in range(4):
        puff(turned(spline([(0, 0.02, 1), (0.34, 0.26), (0.46, 0.60), (0.24, 0.86), (0, 0.70, 1), (-0.24, 0.86), (-0.46, 0.60), (-0.34, 0.26)]), TAU * i / 4 + 0.4), g, 0.15, 0.24, 0.01 * i)


def acorn(c):
    lathe([(0, -0.86), (0.10, -0.78), (0.30, -0.58), (0.44, -0.20), (0.46, 0.14), (0, 0.16)], (0, 0, 0), P("nut", "#c07a2a", 0.22, coat=0.9))
    lathe([(0, 0.62), (0.26, 0.55), (0.50, 0.34), (0.57, 0.12), (0.50, 0.04), (0, 0.06)], (0, 0, 0), P("cap", "#6a4422", 0.7))
    m = P("sc", "#8a5c30", 0.6)
    for r, y, n in ((0.52, 0.18, 9), (0.42, 0.36, 7), (0.24, 0.50, 5)):
        for i in range(n):
            a = math.pi * (i / (n - 1) - 0.5)
            ball(0.085, (r * math.sin(a), y, r * math.cos(a)), m, (1, 0.8, 0.6), 12)
    rod((0, 0.58, 0), (0.08, 0.84, 0.02), 0.06, P("stem", "#6a4422", 0.7), 0.04)


def mushroom(c):
    ball(0.80, (0, 0, 0), P("m", "#d93a24", 0.24, coat=1, sss=0.1), (1, 1, 0.55))
    w = P("w", "#fff6e6", 0.5)
    for x, y, r in ((0.05, 0.10, 0.17), (-0.42, 0.22, 0.12), (0.42, 0.34, 0.11), (0.30, -0.36, 0.13), (-0.26, -0.40, 0.10), (-0.10, 0.58, 0.10), (0.62, -0.06, 0.07)):
        ball(r, (x, y, 0.55 * math.sqrt(max(0, 0.64 - x * x - y * y))), w, (1, 1, 0.5), 20)


def scallop(c):
    m = shaded("sh", "#ffe9d6", c, 0.2, 1.3, 0.3)
    n = 9
    for i in range(n):
        a = (i / (n - 1) - 0.5) * 2.1
        l = 1.45 - 0.16 * abs(i - 4) / 4
        ex, ey = math.sin(a) * l, -0.66 + math.cos(a) * l
        nx, ny = math.cos(a) * 0.15, -math.sin(a) * 0.15
        puff(spline([(0, -0.70, 1), (ex * 0.6 + nx, -0.66 + (ey + 0.66) * 0.6 + ny), (ex + nx, ey + ny), (ex * 1.03, -0.66 + (ey + 0.66) * 1.04), (ex - nx, ey - ny), (ex * 0.6 - nx, -0.66 + (ey + 0.66) * 0.6 - ny)]), m, 0.20 - 0.018 * abs(i - 4), 0.16, 0.0)
    puff(spline([(-0.34, -0.86), (0.34, -0.86), (0.22, -0.56), (-0.22, -0.56)]), P("hinge", c, 0.35, coat=0.5), 0.12, 0.14, 0.02)


def starfish(c):
    both(spline([(x, y) for x, y in ring_pts(5, 0.96, 0.40)], 10), P("sf", c, 0.5, coat=0.3, sss=0.1), 0.26, 0.36)
    d = P("sd", "#ffe2b8", 0.5)
    for i in range(5):
        a = TAU * i / 5
        for r, s in ((0.18, 0.050), (0.36, 0.045), (0.52, 0.038), (0.66, 0.030)):
            ball(s, (r * math.sin(a), r * math.cos(a), 0.24 - 0.20 * r), d, seg=10)


def nacre(tile, tint=(1, 1, 1)):
    """진주는 그려서 만든다: 위에서 보면 렌더한 구슬은 회색 하늘만 비친다. 크림빛 살에 분홍과 연두가 가장자리로 돈다"""
    n = tile * 4
    a = (np.arange(n) + 0.5) / n * 2 - 1
    x, y = np.meshgrid(a, a)
    r = np.hypot(x, y) / 0.70
    z = np.sqrt(np.clip(1 - r * r, 0, 1))
    lit = np.clip(0.30 + 0.78 * (-0.42 * x - 0.50 * y + 0.76 * z), 0, 1)
    hue = np.dstack([1 - 0.02 * z, 0.86 + 0.12 * z + 0.05 * np.cos(5 * r + x * 3), 0.86 + 0.08 * z + 0.08 * np.sin(4 * r - y * 3)])
    c = hue * (0.52 + 0.52 * lit)[..., None] + (0.16 * np.exp(-(((r - 0.80) / 0.10) ** 2)) * np.clip(x + y, 0, 1))[..., None]
    hi = np.exp(-(((x + 0.24) / 0.13) ** 2 + ((y + 0.28) / 0.10) ** 2))
    c = c * np.array(tint)
    c = c * (1 - 0.9 * hi[..., None]) + 0.9 * hi[..., None]
    im = Image.fromarray((np.dstack([c, np.clip((1 - r) * n * 0.4, 0, 1)]).clip(0, 1) * 255).astype(np.uint8), "RGBA")
    return im.resize((tile, tile), Image.LANCZOS)


def deep_nacre(tile):
    return nacre(tile, (0.42, 0.92, 0.94))


def pebble(c):
    import random as R
    rg = R.Random(c)
    m = P("pb", c, 0.42, coat=0.35, peel=0.2)
    ball(0.70, (0, 0, 0), m, (1.1, 0.80 + 0.12 * rg.random(), 0.42))


def cairn(c):
    for i, (r, q) in enumerate(((0.80, "#5d625f"), (0.56, "#8d918a"), (0.34, "#c9c6b8"))):
        ball(r, (0.03 * i, 0.04 * i, 0.26 * i), P(f"c{i}", q, 0.42, coat=0.35), (1.08, 0.88, 0.40))


def donut(c):
    ring = lambda R, n=48: [(R * math.sin(TAU * i / n), R * math.cos(TAU * i / n), 0) for i in range(n)]
    tube(ring(0.54), 0.36, P("dg", "#d99a4e", 0.55), cyclic=True, res=10)
    pts = [((0.54 + 0.02 * math.sin(5 * a)) * math.sin(a), (0.54 + 0.02 * math.sin(5 * a)) * math.cos(a), 0.06) for a in np.linspace(0, TAU, 60, endpoint=False)]
    tube(pts, 0.335, P("ic", c, 0.14, coat=1, sss=0.1), cyclic=True, res=10)
    import random as R
    rg = R.Random(c)
    for i in range(16):
        a, r, q = TAU * i / 16 + rg.random() * 0.2, 0.54 + 0.17 * (rg.random() * 2 - 1), rg.random() * 3
        x, y, z = r * math.sin(a), r * math.cos(a), 0.06 + 0.34 * math.sqrt(1 - ((r - 0.54) / 0.34) ** 2)
        rod((x - 0.06 * math.sin(q), y - 0.06 * math.cos(q), z), (x + 0.06 * math.sin(q), y + 0.06 * math.cos(q), z), 0.026, P(f"sp{i % 4}", ("#ffffff", "#ffd23c", "#38b8ff", "#ff4f6a")[i % 4], 0.3, coat=0.5))


def berry(c):
    lathe([(0, -0.92), (0.20, -0.80), (0.48, -0.34), (0.60, 0.10), (0.48, 0.42), (0.20, 0.54), (0, 0.55)], (0, 0, 0), P("sb", "#e8203a", 0.18, coat=1, sss=0.15))
    s = P("seed", "#ffe28a", 0.4)
    for y, r, n in ((-0.60, 0.34, 3), (-0.32, 0.50, 4), (-0.02, 0.59, 5), (0.26, 0.55, 4)):
        for i in range(n):
            a = ((i + 0.5) / n - 0.5) * 2.5
            ball(0.036, (r * math.sin(a), y, r * math.cos(a)), s, (0.8, 1.3, 0.6), 8)
    for i in range(6):
        a = TAU * i / 6
        leafy("#49b04a", "#a8e88a", at=(0.24 * math.sin(a), 0.58 + 0.16 * math.cos(a)), a=a, k=0.30, z=0.30)


def candy(c):
    ball(0.52, (0, 0, 0), P("cd", c, 0.12, coat=1, sss=0.2))
    w = P("cw", "#ffffff", 0.14, coat=1)
    for i in range(6):
        a = TAU * i / 6
        tube([(0.5 * t * math.sin(a + t * 1.3), 0.5 * t * math.cos(a + t * 1.3), 0.525 * math.sqrt(max(0, 1 - (0.96 * t) ** 2))) for t in np.linspace(0.04, 1, 12)], 0.045, w)
    for s in (1, -1):
        for i in range(5):
            a = (i - 2) * 0.24
            puff([(s * x, y) for x, y in spline([(0.46, 0, 1), (0.46 + 0.42 * math.cos(a) , 0.55 * math.sin(a) + 0.11), (0.98, 0.72 * math.sin(a)), (0.46 + 0.42 * math.cos(a), 0.55 * math.sin(a) - 0.11)])], P("wr", c, 0.2, coat=1), 0.06, 0.09, 0.02 * (i % 2))


def compass(c):
    g = gold("cg", "#ffc12e")
    disc_ = lathe([(0, 0.0), (0.80, 0.0), (0.84, 0.12), (0.94, 0.12), (0.94, -0.05), (0, -0.05)], (0, 0, 0), g, steps=72)
    disc_.rotation_euler = (math.pi / 2, 0, 0)
    d2 = lathe([(0, 0.02), (0.78, 0.02), (0.78, 0.0), (0, 0.0)], (0, 0, 0), P("face", "#fff1cf", 0.5), steps=72)
    d2.rotation_euler = (math.pi / 2, 0, 0)
    puff(ring_pts(4, 0.70, 0.16), P("rose", "#1f5f78", 0.3, coat=0.6), 0.10, 0.14, 0.03)
    puff(ring_pts(2, 0.62, 0.10, 0.5), P("needle", "#c9362a", 0.25, coat=0.8), 0.10, 0.10, 0.12)
    ball(0.08, (0, 0, 0.20), g, seg=20)


def boat(c):
    w, s = P("pw", "#fffaf0", 0.6), P("ps", "#cfdbe4", 0.6)
    puff([(-0.94, 0.06), (0.94, 0.06), (0.52, -0.56), (-0.52, -0.56)], w, 0.16, 0.5, 0.06)
    puff([(-0.40, 0.04), (0, 0.84), (0.02, 0.04)], w, 0.12, 0.4, 0.02)
    puff([(0.02, 0.04), (0, 0.84), (0.42, 0.04)], s, 0.10, 0.4, 0.0)
    puff([(-0.86, -0.02), (0.86, -0.02), (0.76, -0.16), (-0.76, -0.16)], P("st", "#d8432f", 0.5), 0.05, 0.1, 0.24)


def bulb(c):
    lathe([(0, -0.90), (0.14, -0.82), (0.36, -0.46), (0.42, -0.10), (0.30, 0.22), (0.18, 0.32), (0, 0.32)], (0, 0, 0), P("bl", c, 0.08, coat=1, emit=c, emit_strength=0.12))
    lathe([(0, 0.70), (0.18, 0.68), (0.21, 0.60), (0.18, 0.54), (0.21, 0.46), (0.18, 0.40), (0.21, 0.32), (0.18, 0.26), (0, 0.26)], (0, 0, 0), P("so", "#2f6b3c", 0.4, coat=0.5))


def holly(c):
    pts = [(0, -0.86, 1), (0.16, -0.62), (0.40, -0.56, 1), (0.24, -0.30), (0.48, -0.08, 1), (0.26, 0.14), (0.40, 0.44, 1), (0.16, 0.56), (0, 0.92, 1)]
    pts = pts + [(-x, y, *r) for x, y, *r in pts[-2:0:-1]]
    for a, x in ((0.95, 0.38), (-0.95, -0.38)):
        leafy("#1f8a3c", "#a8e6a0", pts, at=(x, 0.16), a=a, k=0.72)
    r = P("br", "#e01f2f", 0.12, coat=1, sss=0.1)
    for x, y in ((0, 0.02), (0.17, -0.24), (-0.17, -0.24)):
        ball(0.17, (x, y, 0.18), r, seg=24)


def feather(c):
    edge = {"#ffffff": "#dfe8f8", "#ffd873": "#f0a92a"}[c]
    bend_ = lambda t: 0.16 * math.sin(t * 2.4)
    m, e = P("fe", c, 0.55, sss=0.15, sheen=0.4), P("fg", edge, 0.55, sheen=0.4)
    for s in (1, -1):
        for i in range(15):
            t = i / 14
            y, w = -0.52 + 1.22 * t, 0.36 * math.sin(math.pi * (0.16 + 0.80 * t)) ** 0.8
            if i in (5, 9) and s == 1:
                continue  # 깃 사이가 벌어진 틈
            x0 = bend_(t)
            puff(spline([(x0, y - 0.03, 1), (x0 + s * w * 0.6, y + 0.12), (x0 + s * w, y + 0.34, 1), (x0 + s * w * 0.5, y + 0.24), (x0, y + 0.10, 1)][::s]), m if i % 2 else e, 0.05, 0.07, 0.004 * i)
    tube([(bend_(t) if t > 0 else 0.1 * t, -0.52 + 1.30 * t, 0.07) for t in np.linspace(-0.30, 1, 16)], 0.024, P("q", "#fff3d6", 0.35, coat=0.6))


def gear(c):
    pts = []
    for i in range(10):
        for da, r in ((-0.22, 0.70), (-0.15, 0.94), (0.15, 0.94), (0.22, 0.70)):
            a = TAU * i / 10 + da
            pts.append((r * math.sin(a), r * math.cos(a)))
    m = P("ge", c, 0.42, 1.0, wear=0.2)
    shape(pts, m, 0.10, 0.03, 0.0, seg=3, holes=([(0.22 * math.sin(TAU * i / 24), 0.22 * math.cos(TAU * i / 24)) for i in range(24)],))
    tube([(0.50 * math.sin(TAU * i / 40), 0.50 * math.cos(TAU * i / 40), 0.13) for i in range(40)], 0.045, m, cyclic=True)
    v = P("vg", "#3fa58a", 0.8)
    for a, r in ((0.6, 0.62), (2.3, 0.60), (4.4, 0.63), (5.3, 0.40)):
        ball(0.10, (r * math.sin(a), r * math.cos(a), 0.11), v, (1.3, 0.9, 0.25), 14)


def nut(c):
    m = P("nt", c, 0.30, 1.0, wear=0.12)
    shape([(0.86 * math.sin(TAU * i / 6), 0.86 * math.cos(TAU * i / 6)) for i in range(6)], m, 0.20, 0.08, 0.0, seg=4, holes=([(0.42 * math.sin(TAU * i / 32), 0.42 * math.cos(TAU * i / 32)) for i in range(32)],))
    tube([(0.52 * math.sin(TAU * i / 40), 0.52 * math.cos(TAU * i / 40), 0.25) for i in range(40)], 0.05, m, cyclic=True)


def ingot(c):
    g = gold("ig", c)
    puff([(-0.88, -0.44), (0.88, -0.44), (0.88, 0.44), (-0.88, 0.44)], g, 0.40, 0.24, -0.10)
    shape([(-0.58, -0.20), (0.58, -0.20), (0.58, 0.20), (-0.58, 0.20)], gold("ig2", "#e08a10"), 0.03, 0.02, 0.30)
    puff(ring_pts(5, 0.17, 0.08), g, 0.05, 0.08, 0.33)


def flat_coin(c):
    coin(c)


def silver_leaf(c):
    """은: 은판에 새겨진 덩굴과 같은 월계 잎 두 장"""
    m, v = P("sl", "#eef3f8", 0.20, 1.0, wear=0.05), P("sv", "#8f9cab", 0.4, 1.0)
    for a, at_, k in ((0.62, (0.34, 0.10), 0.80), (-0.62, (-0.34, 0.10), 0.80)):
        pts = turned([(0, -0.86, 1), (0.30, -0.40), (0.38, 0.08), (0.18, 0.60), (0, 0.94, 1), (-0.18, 0.60), (-0.38, 0.08), (-0.30, -0.40)], a, k, at_)
        puff(spline(pts), m, 0.18, 0.30, 0.0)
        q = turned([(0, -0.80), (0, 0.66)], a, k, at_)
        rod((*q[0], 0.08), (*q[1], 0.19), 0.030, v, 0.012)
    ball(0.13, (0, -0.52, 0.10), m, seg=24)


def silver_sprig(c):
    """은: 떨어진 월계 잎 한 장"""
    m, v = P("sl", "#eef3f8", 0.20, 1.0, wear=0.05), P("sv", "#8f9cab", 0.4, 1.0)
    a = 0.9
    puff(spline(turned([(0, -0.80, 1), (0.30, -0.42), (0.40, 0.04), (0.24, 0.54), (0.06, 0.92, 1), (-0.16, 0.58), (-0.34, 0.08), (-0.28, -0.40)], a, 0.92)), m, 0.18, 0.30, 0.0)
    q = turned([(0, -1.0), (0.02, 0.62)], a, 0.92)
    rod((*q[0], 0.06), (*q[1], 0.20), 0.034, v, 0.012)


def chip(c):
    m, t, b = _mat_of("mb")
    n, r = t.nodes.new("ShaderNodeTexNoise"), t.nodes.new("ShaderNodeValToRGB")
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Distortion"].default_value = 1.3, 3, 0.5
    vein = {"#f4f2ee": "#7d838e", "#23252b": "#e4dccb"}[c]
    e = r.color_ramp.elements
    e[0].position, e[0].color, e[1].position, e[1].color = 0.47, srgb(c), 0.56, srgb(c)
    q = r.color_ramp.elements.new(0.515); q.color = srgb(vein)
    t.links.new(n.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value = 0.16, 1
    # 얇게 떨어져 나온 판: 패인 자리가 있는 깨진 가장자리, 대리석 주사위와 같은 금 이음 자국
    if c == "#f4f2ee":
        edge = [(-0.86, -0.22), (-0.62, -0.44), (-0.40, -0.40), (-0.14, -0.66), (0.22, -0.58), (0.36, -0.36), (0.70, -0.30), (0.92, 0.10), (0.62, 0.26), (0.56, 0.52), (0.18, 0.46), (-0.06, 0.70), (-0.38, 0.40), (-0.70, 0.34), (-0.66, 0.06)]
        seam = [(-0.70, -0.04), (-0.34, 0.06), (-0.12, -0.14), (0.24, 0.04), (0.44, -0.06), (0.78, 0.10)]
    else:
        edge = [(-0.40, -0.84), (-0.06, -0.62), (0.26, -0.70), (0.44, -0.30), (0.34, -0.06), (0.56, 0.24), (0.28, 0.44), (0.22, 0.86), (-0.12, 0.66), (-0.22, 0.34), (-0.50, 0.18), (-0.36, -0.16), (-0.58, -0.46)]
        seam = [(-0.20, -0.66), (-0.04, -0.28), (-0.18, 0.02), (0.10, 0.30), (0.08, 0.68)]
    shape(edge, m, 0.10, 0.025, 0.0, seg=1)
    au = P("mbg", "#e0a52e", 0.22, 1.0)
    for p, q in zip(seam, seam[1:]):
        rod((*p, 0.13), (*q, 0.13), 0.032, au, 0.01)


def ice(c):
    from medals import _mat_of as mo
    ball(0.46, (0, 0, -0.16), P("sn", "#eaf6ff", 0.7), (1.25, 1.0, 0.4))
    for i, (r, h, a) in enumerate(((0.17, 0.98, 0.2), (0.14, 0.82, 1.35), (0.16, 0.90, 2.5), (0.13, 0.74, 3.6), (0.16, 0.88, 4.5), (0.12, 0.70, 5.5), (0.20, 0.66, 0.8))):
        x, y = (0.44 * math.sin(a), 0.44 * math.cos(a)) if i < 6 else (0.0, 0.0)
        me = bpy.data.meshes.new("ic")
        bm = bmesh.new()
        ring = lambda yy, k: [bm.verts.new((r * k * math.cos(TAU * j / 6), yy, r * k * math.sin(TAU * j / 6))) for j in range(6)]
        A, B = ring(-h * 0.38, 0.72), ring(h * 0.24, 1.0)
        t_, d_ = bm.verts.new((0, h * 0.56, 0)), bm.verts.new((0, -h * 0.48, 0))
        for j in range(6):
            k = (j + 1) % 6
            bm.faces.new((A[j], A[k], B[k], B[j])); bm.faces.new((B[j], B[k], t_)); bm.faces.new((A[k], A[j], d_))
        for v in bm.verts:
            X, Y, Z = v.co
            v.co = V(X * math.cos(a) + Y * math.sin(a) + x, -X * math.sin(a) + Y * math.cos(a) + y, Z + (0.34 if i == 6 else 0.05) + 0.34 * (Y / h + 0.4))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        m, nt, bs = mo(f"ice{i}")
        lw, rp = nt.nodes.new("ShaderNodeLayerWeight"), nt.nodes.new("ShaderNodeValToRGB")
        lw.inputs[0].default_value = 0.5
        rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = srgb("#7fd0ff"), srgb("#0a4cc0")
        nt.links.new(lw.outputs["Facing"], rp.inputs[0]); nt.links.new(rp.outputs[0], bs.inputs["Base Color"])
        bs.inputs["Roughness"].default_value, bs.inputs["Coat Weight"].default_value = 0.08, 1
        bevel(link(bpy.data.objects.new("ic", me), m), 0.014, 2)


VOX = {"coin": (".####.", "##oo##", "#o##o#", "#o##o#", "##oo##", ".####."), "heart": ("##..##", "######", "######", ".####.", "..##..", "......"), "gem": ("..##..", ".#oo#.", "#oooo#", "#oooo#", ".#oo#.", "..##..")}


def voxel(c):
    kind, a, b = {"#ffcf2e": ("coin", "#ffb400", "#d05a00"), "#ff2e93": ("heart", "#ff1580", "#ff6ab4"), "#35f0ff": ("gem", "#0a7cff", "#4aeaff")}[c]
    A, B = P("va", a, 0.22, coat=1, emit=a, emit_strength=0.06), P("vb", b, 0.22, coat=1, emit=b, emit_strength=0.06)
    for j, line in enumerate(VOX[kind]):
        for i, q in enumerate(line):
            if q != ".":
                box((0.285, 0.285, 0.34), ((i - 2.5) * 0.30, (2.5 - j) * 0.30 - (0.15 if kind == "heart" else 0), 0), A if q == "#" else B, 0.03, 2)


PROPS = dict(
    daisy=[lambda c: flower(13, RAY, "#fff6d8", "#ffffff", "#ffd23c", 0.21, 1, 0.07), clover4, tuft],
    bloom=[lambda c: flower(5, PETAL, "#7a0f1c", "#ff4a3a", "#2c1a14", 0.17, 2), lambda c: flower(9, RAY, "#3f2bd0", "#6ea2ff", "#f0e6ff", 0.17, 2, 0.08), lambda c: flower(5, PETAL, "#f08a10", "#ffe04a", "#ffd23c", 0.15)],
    sakura=[lambda c: flower(5, NOTCH, "#f0578f", "#ffd9e6", "#ffd23c", 0.12), lambda c: flower(5, NOTCH, "#ff9abc", "#fff4f7", "#ffd23c", 0.12)],
    forest=[lambda c: leafy("#c8641a", "#ffd79a", OAK), lambda c: leafy("#4f8f2e", "#cfeea0", OAK), acorn, mushroom],
    shell=[lambda c: scallop("#ff9a7a"), lambda c: scallop("#b08ae8"), lambda c: starfish("#ff8a3a"), nacre, deep_nacre],
    pebble=[lambda c: pebble("#4d5355"), lambda c: pebble("#a9a596"), lambda c: pebble("#e4dfd0"), cairn],
    sweet=[lambda c: donut("#ff5f9a"), lambda c: donut("#6a3a22"), berry, lambda c: candy("#5fb8ff")],
    voyage=[compass, boat],
    xmas=[lambda c: bulb("#ff3a30"), lambda c: bulb("#ffc22e"), lambda c: bulb("#2fb8ff"), holly],
    feather=[lambda c: feather("#ffffff"), lambda c: feather("#ffd873")],
    gear=[lambda c: gear("#a8622c"), lambda c: nut("#94501f")],
    gold=[lambda c: ingot("#ffc83a"), lambda c: flat_coin("#ffc83a")],
    silver=[silver_leaf, silver_sprig],
    marble=[lambda c: chip("#f4f2ee"), lambda c: chip("#23252b")],
    ice=[ice],
    voxel=[lambda c: voxel("#ffcf2e"), lambda c: voxel("#ff2e93"), lambda c: voxel("#35f0ff")],
)
SILVERN = ("#39434f", "#8e9cab", "#dbe5ee", "#ffffff")
GOLDEN = {"gold": {0, 1}}


def lay(name, out, samples, tile):
    im = Image.new("RGBA", (YAWS * tile, len(PROPS[name]) * tile))
    for row, make in enumerate(PROPS[name]):
        if make in (nacre, deep_nacre):
            for k in range(YAWS):
                im.paste(make(tile), (k * tile, row * tile))
            continue
        reset(samples, (tile * 2, tile * 2), True, look="AgX - Punchy", exposure=0.02)
        world("#dfe6f4", 0.75)
        camera((0, 0, 9), (0, 0, 0), 14.0)
        area((-3.6, 4.6, 4.4), (0, 0, 0), (1.6, 1.6), 520, "#fff1dc")
        area((4, -2, 4), (0, 0, 0), (3, 3), 70, "#a9c4ff")
        area((-2, 5, 11), (0, 0, 0), (12, 9), 1700, "#fff6e8")
        make(None)
        root = bpy.data.objects.new("root", None)
        S().collection.objects.link(root)
        for o in list(S().collection.objects):
            if o.type in ("MESH", "CURVE") and o.parent is None:
                o.parent = root
        for k in range(YAWS):
            root.rotation_euler = (0, TAU * k / YAWS, 0)
            p = f"{out}/_{name}-{row}-{k}.png"
            render(p)
            c = Image.open(p).convert("RGBA").resize((tile, tile), Image.LANCZOS)
            os.remove(p)
            im.paste(gild(c, SILVERN) if name == "silver" else gild(c, GILD["#ffc83a"]) if row in GOLDEN.get(name, ()) else vivid(c, 1.55, 0.86), (k * tile, row * tile))
    im.save(f"{out}/{name}.png")
    im.save(f"{out}/{name}.webp", quality=82, method=6, alpha_quality=88)
    print(name, os.path.getsize(f"{out}/{name}.webp") // 1024, "KB", flush=True)


if __name__ == "__main__":
    out = sys.argv[2]
    os.makedirs(out, exist_ok=True)
    samples, tile = int(sys.argv[3]) if len(sys.argv) > 3 else 24, int(sys.argv[4]) if len(sys.argv) > 4 else 72
    for n in PROPS if sys.argv[1] == "all" else sys.argv[1].split(","):
        lay(n, out, samples, tile)
