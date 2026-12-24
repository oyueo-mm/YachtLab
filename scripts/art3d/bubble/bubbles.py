"""말풍선: 테두리와 모서리 장식을 입체로 만들어 아홉 칸 그림(border-image) 한 장으로 굽는다.
사용: python bubbles.py <이름|all> <출력 폴더> <샘플>
그림은 72x56 화면 픽셀 크기의 4배. 높이 56은 한 줄 말풍선(38) + 넘침 9씩이라 세로로는 늘어나지 않는다.
네 모서리 24px은 그대로, 가운데 24px 띠만 글 길이에 맞춰 늘어나거나 되풀이된다. 그래서 가운데 띠에는 결이 없어야 하고(늘임),
되풀이하는 무늬는 주기가 24px을 나누어떨어지게 한다. 모서리 장식은 |x| > 1.2 안에서 끝낸다. 단위: 10px = 1."""
import math, os, random, sys
sys.path[:0] = [os.path.join(os.path.dirname(__file__), p) for p in ("../lib", "../profile")]
import numpy as np
from PIL import Image
from yl3d import *
from medals import shape, spline, puff, ball, rod, ring_pts, bez2, _mat_of

LV = 1  # 강화 단계. 이름에 "-1", "-2", "-3"을 붙여 부른다: 1단계는 틀만, 2단계는 테마 장식 하나, 3단계는 맞은편 귀까지 채운다
B, H, TAU = 2.7, 1.9, 2 * math.pi  # 몸체의 반폭·반높이: 바깥 9px은 그림자와 넘쳐 나온 장식의 자리
P = principled
enamel = lambda n, c, **k: P(n, c, 0.32, coat=1.0, coat_rough=0.04, **k)
metal = lambda n, c, r=0.24: P(n, c, r, 1.0)


def panel(mat, r=1.3, grow=0.0, bev=0.16, depth=0.05, z=0.0):
    """둥근 판. bev만큼 가장자리가 볼록하게 말려 내려간다"""
    return shape(rrect(2 * (B + grow), 2 * (H + grow), r + grow, n=16), mat, depth, bev, z, seg=10)


def rim(mat, r=1.3, inset=0.12, k=0.12, z=0.16):
    return tube([(x, y, z) for x, y in rrect(2 * (B - inset), 2 * (H - inset), max(0.05, r - inset), n=20)], k, mat, True, res=8)


def pf(pts, mat, high, width, pos, s=1.0, turn=0.0):
    """부풀린 장식 하나. pts는 -1..1 안의 윤곽"""
    o = puff(pts, mat, high, width, 0.0, 260)
    o.location, o.scale = V(*pos), (s,) * 3
    o.rotation_euler = (0, turn, 0)
    return o


def leaf(mat, pos, s, turn, fat=0.42, vein=None):
    pf(spline([(0, -0.9, 1), (fat, -0.25), (fat * 0.8, 0.35), (0, 0.95, 1), (-fat * 0.8, 0.35), (-fat, -0.25)]), mat, 0.20, 0.42, pos, s, turn)
    if vein:
        a, (x, y, z) = turn, pos
        up = (math.sin(a), math.cos(a))
        rod((x - up[0] * s * 0.8, y - up[1] * s * 0.8, z + 0.17 * s), (x + up[0] * s * 0.7, y + up[1] * s * 0.7, z + 0.19 * s), 0.035 * s, vein, 0.012 * s)


def light():
    """왼쪽 위의 빛. 해처럼 평행이라 늘어나는 가운데 띠의 밝기가 고르다"""
    for pos, e, size, c in (((-4, 5.5, 7.5), 2.7, 22, "#fff3e0"), ((5, -2, 6), 0.5, 40, "#cfe0ff")):
        d = bpy.data.lights.new("sun", "SUN")
        d.energy, d.angle, d.color = e, math.radians(size), srgb(c)[:3]
        o = bpy.data.objects.new("sun", d)
        S().collection.objects.link(o)
        o.location = V(*pos)
        o.rotation_euler = (V(0, 0, 0) - V(*pos)).to_track_quat("-Z", "Y").to_euler()
    world("#dfe8ff", 0.62)


def ring(pos, r0, k, mat, a0, a1, z=0.0):
    tube([(pos[0] + r0 * math.cos(math.radians(a0 + (a1 - a0) * i / 24)), pos[1] + r0 * math.sin(math.radians(a0 + (a1 - a0) * i / 24)), z) for i in range(25)], k, mat)


def heart(mat, pos, s, turn):
    pf(spline([(0, -0.9, 1), (0.72, -0.12), (0.84, 0.42), (0.46, 0.78), (0, 0.42, 1), (-0.46, 0.78), (-0.84, 0.42), (-0.72, -0.12)]), mat, 0.42, 0.6, pos, s, turn)


# ---------------------------------------------------------------- 말풍선
def mint():
    panel(enamel("rim", "#35b98c")); panel(P("in", "#e4fbf1", 0.6), 1.3, -0.24, 0.05, 0.02, 0.17)
    g, v = P("leaf", "#5fe0a0", 0.4, coat=0.5, sss=0.2, sss_color="#c8ffd8"), P("v", "#0f7a50", 0.5)
    for x, y, s, t in ((2.62, 1.95, 0.72, 0.85), (1.92, 2.08, 0.60, -0.85), (2.72, 1.28, 0.50, 2.35)):
        leaf(g, (x, y, 0.42), s, t, 0.5, v)


def sky():
    panel(enamel("rim", "#5aa9ee"), 1.5); panel(P("in", "#e8f5ff", 0.6), 1.5, -0.24, 0.05, 0.02, 0.17)
    c = P("cloud", "#ffffff", 0.7, sss=0.4)
    for x, y, r in ((-2.90, 1.60, 0.44), (-2.40, 1.92, 0.56), (-1.82, 1.72, 0.42), (-2.45, 1.52, 0.42)):
        ball(r, (x, y, 0.35), c, (1, 1, 0.7), 40)


def lemon():
    panel(enamel("rim", "#f3c52c")); panel(P("in", "#fffbe0", 0.6), 1.3, -0.26, 0.05, 0.02, 0.17)
    x, y = 2.35, 1.6
    for r, z, c in ((0.95, 0.30, "#f6c21a"), (0.84, 0.36, "#fffbe6")):
        o = lathe(round_profile([(0, 0), (r, 0), (r, 0.10), (0, 0.13)], 0.04, 4), (x, y, z), enamel("p" + c, c))
        o.rotation_euler = (math.pi / 2, 0, 0)
    pulp = P("pulp", "#ffc400", 0.12, coat=1, sss=0.3, sss_color="#ffdf4a")
    for i in range(8):
        a = TAU * i / 8 + 0.2
        pf(spline([(0, -0.95, 1), (0.36, 0.35), (0.27, 0.78), (0, 0.88), (-0.27, 0.78), (-0.36, 0.35)]), pulp, 0.16, 0.3, (x + 0.42 * math.sin(a), y + 0.42 * math.cos(a), 0.46), 0.44, a)


def lavender():
    panel(enamel("rim", "#9a7fe0")); panel(P("in", "#f6f0ff", 0.6), 1.3, -0.24, 0.05, 0.02, 0.17)
    st, r = P("st", "#4f9a4e", 0.5), random.Random(5)
    bl = [P(f"b{i}", c, 0.45, sss=0.3, sss_color="#d9b8ff") for i, c in enumerate(("#7d55d6", "#9a74ea", "#b897f7"))]
    for bx, by, tx, ty in ((2.42, 0.45, 1.86, 2.50), (2.50, 0.42, 2.62, 2.62), (2.58, 0.45, 3.24, 2.10)):
        rod((bx, by, 0.36), (tx, ty, 0.42), 0.065, st, 0.05)
        dx, dy = tx - bx, ty - by
        L = math.hypot(dx, dy)
        for i in range(15):
            k = 0.42 + 0.60 * i / 14
            s = (1 if i % 2 else -1) * 0.13 * (1.25 - k)
            ball(0.155 * (1.35 - 0.6 * k), (bx + dx * k - dy / L * s * 1.5, by + dy * k + dx / L * s * 1.5, 0.48 + 0.06 * r.random()), r.choice(bl), (1, 1.1, 0.9), 18)


def peach():
    panel(P("rim", "#ff9f77", 0.55, sheen=0.5, sss=0.2, sss_color="#ff7a5a"), 1.5); panel(P("in", "#fff1e8", 0.7), 1.5, -0.24, 0.05, 0.02, 0.17)
    m, t, b = _mat_of("peach")
    tc, gr = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeValToRGB")
    sx = t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(tc.outputs["Generated"], sx.inputs[0]); t.links.new(sx.outputs["X"], gr.inputs[0]); t.links.new(gr.outputs[0], b.inputs["Base Color"])
    gr.color_ramp.elements[0].color, gr.color_ramp.elements[1].color = srgb("#ffd08a"), srgb("#ff7f6e")
    b.inputs["Roughness"].default_value, b.inputs["Sheen Weight"].default_value = 0.6, 0.6
    pf(spline([(0, -0.78, 1), (0.45, -0.62), (0.82, -0.05), (0.62, 0.55), (0.18, 0.62), (0, 0.48, 1), (-0.18, 0.64), (-0.64, 0.55), (-0.84, -0.05), (-0.45, -0.62)]), m, 0.55, 0.85, (2.38, 1.52, 0.30), 0.94, 0.18)
    tube([(2.36, 2.02, 0.62), (2.40, 1.80, 0.86), (2.46, 1.46, 0.90), (2.44, 1.14, 0.80)], 0.028, P("crease", "#e2605a", 0.7), smooth_curve=True)
    leaf(P("leaf", "#6bb24a", 0.4, coat=0.4), (2.82, 2.18, 0.60), 0.46, 1.15, 0.45, P("v", "#cdeaa6", 0.5))


def cloud():
    """한 덩어리 구름. 위아래 변의 봉우리는 가운데 칸(2.4) 간격으로 되풀이돼, 칸을 이어 깔아도 뭉게뭉게한 윤곽이 끊기지 않는다"""
    if LV > 1:  # 구름 뒤에서 나온 해
        x, y = 2.42, 1.72
        ball(0.62, (x, y, -0.02), P("sun", "#ffc02e", 0.3, coat=0.6, emit="#ff9a1c", emit_strength=0.4), (1, 1, 0.5), 48)
        for i in range(12):
            a = TAU * i / 12
            pf(spline([(-0.26, -0.8), (0.26, -0.8), (0, 0.9, 1)]), P(f"ray{i}", "#ffd75a", 0.3, coat=0.5, emit="#ffb02a", emit_strength=0.3), 0.25, 0.3, (x + 0.86 * math.cos(a), y + 0.86 * math.sin(a), 0.0), 0.22, math.pi / 2 - a)
    if LV > 2:  # 맞은편 귀의 무지개
        for i, c in enumerate(("#ff5d6c", "#ffa63d", "#ffe04a", "#4fd07a", "#4aa8ff", "#9a6bff")):
            ring((-2.32, 1.05), 1.02 - 0.105 * i, 0.063, enamel(f"rb{i}", c), 20, 190, 0.52)
        for x, y, q in ((-2.98, 0.98, 0.34), (-2.62, 0.80, 0.30)):
            ball(q, (x, y, 0.62), P("puffy", "#ffffff", 0.8, sss=0.4), (1.1, 0.85, 0.6), 40)
    m = P("cloud", "#ffffff", 0.8, sss=0.5, sss_color="#d8e8ff")
    parts = [panel(m, 1.5, -0.02, 0.5, 0.05)]
    for x, y, q in ((-2.02, 1.18, 1.10), (-2.45, 0.10, 0.80), (-2.18, -1.10, 0.86), (2.34, 1.12, 0.82), (1.62, 1.50, 0.62), (2.42, -0.30, 0.82), (1.98, -1.22, 0.80)):
        parts.append(ball(q, (x, y, -0.05), m, (1, 1, 0.55), 56))
    for y, up in ((1.52, 1.0), (-1.50, 0.85)):  # 큰 봉우리와 작은 봉우리가 번갈아 온다. 양옆 칸의 이웃까지 그려 경계 높이를 맞춘다
        for x, q in ((-1.8, 0.66), (-0.6, 0.86), (0.6, 0.66), (1.8, 0.86)):
            parts.append(ball(q, (x, y, -0.05), m, (1.0, 0.78 * up, 0.55), 56))
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    o = bpy.context.object
    r = o.modifiers.new("one", "REMESH")  # 뭉치와 몸체를 한 겉면으로 합치고 골을 부드럽게 메운다
    r.mode, r.voxel_size, r.use_smooth_shade = "VOXEL", 0.05, True
    s = o.modifiers.new("soft", "SMOOTH")
    s.factor, s.iterations = 0.5, 14


def cloth(name, a, b, c):
    """깅엄 천: 12px 주기의 흰 바탕에 겹친 띠"""
    m, t, bs = _mat_of(name)
    tc, sp = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(tc.outputs["Object"], sp.inputs[0])
    M = lambda op, x, y=0.0: (lambda n: (setattr(n, "operation", op), [t.links.new(v, n.inputs[i]) if hasattr(v, "links") else setattr(n.inputs[i], "default_value", v) for i, v in enumerate((x, y))], n.outputs[0])[2])(t.nodes.new("ShaderNodeMath"))
    band = lambda ax: M("GREATER_THAN", M("PINGPONG", M("ADD", sp.outputs[ax], 0.3), 0.6), 0.3)
    k = M("MULTIPLY", M("ADD", band("X"), band("Y")), 0.5)
    th = M("MULTIPLY", M("ADD", M("SINE", M("MULTIPLY", sp.outputs["X"], TAU / 0.15)), M("SINE", M("MULTIPLY", sp.outputs["Y"], TAU / 0.15))), 0.25)
    e = t.nodes.new("ShaderNodeValToRGB")
    e.color_ramp.interpolation = "CONSTANT"
    q = e.color_ramp.elements
    q[0].color, q[1].color, q[1].position = srgb(a), srgb(c), 0.75
    x = q.new(0.25); x.color = srgb(b)
    t.links.new(k, e.inputs[0]); t.links.new(e.outputs[0], bs.inputs["Base Color"])
    bp = t.nodes.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = 0.5, 0.03
    t.links.new(th, bp.inputs["Height"]); t.links.new(bp.outputs[0], bs.inputs["Normal"])
    bs.inputs["Roughness"].default_value = 0.85
    return m


def check():
    panel(cloth("gingham", "#fbfaf6", "#9db7dc", "#5a82bd"), 0.85)
    panel(P("in", "#fdfcf8", 0.85), 0.85, -0.46, 0.05, 0.02, 0.17)
    st = P("thread", "#e2574c", 0.6)
    q, h = B - 0.52, H - 0.52
    for s in (-1, 1):  # 바느질 땀은 6px 간격
        for i in range(-3, 4):
            rod((i * 0.6 - 0.17, s * h, 0.30), (i * 0.6 + 0.17, s * h, 0.30), 0.05, st)
        for y in (-0.9, -0.3, 0.3, 0.9):
            rod((s * q, y - 0.17, 0.30), (s * q, y + 0.17, 0.30), 0.05, st)


def dots():
    panel(enamel("rim", "#f47ba0"), 1.6, 0.06, 0.2, 0.1); panel(enamel("in", "#fff4f7"), 1.15, -0.50, 0.08, 0.02, 0.24)
    d = enamel("dot", "#ffffff")
    q, h, r = B - 0.22, H - 0.22, 1.38
    pts = [(x, y * h) for x in (-0.6, 0.6) for y in (-1, 1)] + [(x * q, 0) for x in (-1, 1)]
    for a in (0.42, 1.18):
        pts += [(sx * (q - r + r * math.cos(a)), sy * (h - r + r * math.sin(a))) for sx in (-1, 1) for sy in (-1, 1)]
    for x, y in pts:
        ball(0.185, (x, y, 0.27), d, (1, 1, 0.5), 24)
    if LV > 1:  # 리본
        rb, x, y = P("bow", "#ff3f7d", 0.35, coat=0.8, sheen=0.4), 2.42, 1.70
        for k in (-1, 1):
            pf(spline([(0, 0.0, 1), (0.42, 0.52), (0.92, 0.50), (0.98, -0.1), (0.80, -0.42), (0.34, -0.36)][::1] if k > 0 else [(0, 0.0, 1), (-0.34, -0.36), (-0.80, -0.42), (-0.98, -0.1), (-0.92, 0.50), (-0.42, 0.52)]), rb, 0.42, 0.42, (x, y, 0.42), 0.92, 0.2)
            pf(spline([(0, 0.1), (k * 0.30, -0.35), (k * 0.62, -0.95, 1), (k * 0.36, -0.82), (k * 0.20, -0.98, 1), (0, -0.35)][:: k]), rb, 0.18, 0.25, (x, y, 0.36), 0.95, 0.2)
        ball(0.24, (x, y, 0.72), rb, (0.95, 1.1, 0.7), 32)
    if LV > 2:  # 맞은편 귀의 하트
        for x, y, q, t, c in ((-2.55, -1.42, 0.66, -0.25, "#ff3f7d"), (-1.72, -1.95, 0.40, 0.3, "#ff9ac0"), (-2.98, -0.52, 0.34, -0.1, "#ff9ac0")):
            heart(enamel("h" + c, c), (x, y, 0.42), q, t)


def frost():
    panel(P("ice", "#86c4ea", 0.08, coat=1, sss=0.3, sss_color="#bfe6ff"), 1.1, 0, 0.22, 0.12)
    for i in range(6):  # 가장자리로 갈수록 짙어지는 서리
        panel(P(f"in{i}", ("#a5d6f2", "#b4def5", "#c3e6f8", "#d1edfa", "#def3fc", "#e8f7fd")[i], 0.4, coat=0.3), 1.1, -0.24 - 0.09 * i, 0.03, 0.02, 0.26 + 0.012 * i)
    c = P("cr", "#e9f7ff", 0.08, coat=1, sss=0.3)
    rim(P("lite", "#f4fcff", 0.1, coat=1, emit="#dff6ff", emit_strength=0.5), 1.1, 0.23, 0.028, 0.30)  # 두꺼운 유리 안쪽에서 꺾인 빛
    fern, rr = P("fern", "#ffffff", 0.35, emit="#e8f8ff", emit_strength=0.35), random.Random(4)

    def grow(x, y, a, L, k, depth):  # 귀에서 번지는 성에
        x2, y2 = x + L * math.cos(a), y + L * math.sin(a)
        rod((x, y, 0.36), (x2, y2, 0.36), 0.05 * k, fern, 0.02 * k)
        if depth:
            for q in (0.35, 0.6, 0.85):
                for s in (-1, 1):
                    grow(x + (x2 - x) * q, y + (y2 - y) * q, a + s * 0.95, L * 0.42 * (1.2 - q * 0.6), k * 0.7, depth - 1)
    for sx, sy, base in () if LV < 2 else ((1, 1, math.pi), (1, 1, 1.5 * math.pi), (-1, -1, 0.0), (-1, -1, 0.5 * math.pi)):
        flat = abs(math.cos(base)) > 0.5
        for j in range(2):
            grow(sx * (2.05 if flat else 2.46), sy * (1.68 if flat else 1.25) - (0 if flat else sy * 0.1 * j), base + rr.uniform(-0.12, 0.12) + (j - 0.5) * 0.5, 0.80 if j else 0.62, 1.0, 1)
    if LV > 2:  # 귀에 매달린 고드름과 모서리의 얼음 결정
        ic = P("icicle", "#bfe8ff", 0.05, coat=1, sss=0.3, emit="#8fd4ff", emit_strength=0.12)
        for x, L in ((-2.55, 0.52), (-2.18, 0.98), (-1.78, 0.66), (-1.44, 0.42), (2.46, 0.80), (2.06, 0.50)):
            pf([(-0.30, 0.9), (0.30, 0.9), (0.20, 0.2), (0, -0.95), (-0.20, 0.2)], ic, 0.35, 0.3, (x + 0.12, -1.70 - L * 0.62, 0.02), L)
        for x, y, L, t in ((2.95, 1.35, 0.62, 0.95), (2.62, 1.82, 0.86, 0.55), (2.10, 2.02, 0.60, 0.1)):
            pf([(-0.34, -0.9), (0.34, -0.9), (0.40, 0.35), (0, 0.95), (-0.40, 0.35)], ic, 0.40, 0.34, (x, y, 0.34), L, t)
    for cx, cy, s, turn in ((), ((-2.45, 1.62, 1.16, 0.2),), ((-2.45, 1.62, 1.16, 0.2), (2.72, -0.62, 0.50, 0.0)))[LV - 1]:  # 귀에 내려앉은 눈 결정
        for i in range(6):
            a = turn + TAU * i / 6
            at = lambda q, o=0.0: (cx + s * (q * math.sin(a) + o * math.cos(a)), cy + s * (q * math.cos(a) - o * math.sin(a)), 0.46)
            rod(at(0.0), at(0.95), 0.105 * s, c, 0.06 * s)
            for q, L in ((0.36, 0.24), (0.62, 0.26)):
                for k in (-1, 1):
                    rod(at(q), at(q + L * 0.7, k * L), 0.075 * s, c, 0.04 * s)


def neon():
    panel(P("acr", "#010208", 1.0), 1.0, 0, 0.14, 0.12)
    # 검은 판이 하늘빛을 받아 회색으로 뜨지 않게 반사를 끈다
    bpy.data.materials["acr"].node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
    q = B - 0.42
    h = H - 0.42
    path = rrect(2 * q, 2 * h, 0.8, n=20)
    tube([(x, y, 0.36) for x, y in path], 0.075, emissive("tube", "#5fe0ff", 9), True, res=8)
    tube([(x, y, 0.24) for x, y in path], 0.17, P("glow", "#123a55", 0.3, emit="#1499d8", emit_strength=0.55), True, res=8)
    for x, y in ((-1.75, -h), (1.75, h)):  # 관을 잡는 금속 고리
        o = box((0.22, 0.46, 0.34), (x, y, 0.36), metal("clip", "#aeb8c8"), 0.05)
    pk, pg = emissive("pink", "#ff5fc0", 8), P("pglow", "#55123a", 0.3, emit="#e01490", emit_strength=0.6)
    if LV > 1:  # 바깥을 감싸는 분홍 관
        for s in (-1, 1):
            c = [(s * x, s * y) for x, y in [(1.35, 1.86), (1.70, 1.86)] + [(1.70 + 0.98 * math.sin(math.radians(a)), 0.88 + 0.98 * math.cos(math.radians(a))) for a in range(0, 91, 9)] + [(2.68, 0.25)]]
            tube([(x, y, 0.40) for x, y in c], 0.075, pk, res=8); tube([(x, y, 0.28) for x, y in c], 0.16, pg, res=8)
    if LV > 2:  # 귀에 켠 별 간판
        st = [(-2.50 + px, 1.52 + py) for px, py in ring_pts(5, 0.95, 0.42)]
        shape(st, bpy.data.materials["acr"], 0.05, 0.06, 0.42)
        st = [(-2.50 + px, 1.52 + py) for px, py in ring_pts(5, 0.80, 0.36)]
        tube([(x, y, 0.62) for x, y in st], 0.075, emissive("yel", "#ffe14a", 8), True, res=8); tube([(x, y, 0.52) for x, y in st], 0.15, P("yglow", "#4a3a08", 0.3, emit="#e0a010", emit_strength=0.6), True, res=8)


def ramp_panel(name, stops, axis="Z", rough=0.35, coat=1.0):
    m, t, b = _mat_of(name)
    tc, sp, e = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeSeparateXYZ"), t.nodes.new("ShaderNodeValToRGB")
    mr = t.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = -H, H
    t.links.new(tc.outputs["Object"], sp.inputs[0]); t.links.new(sp.outputs[axis], mr.inputs[0]); t.links.new(mr.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], b.inputs["Base Color"])
    q = e.color_ramp.elements
    q[0].position, q[0].color, q[1].position, q[1].color = stops[0][0], srgb(stops[0][1]), stops[-1][0], srgb(stops[-1][1])
    for p, c in stops[1:-1]:
        x = q.new(p); x.color = srgb(c)
    b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value = rough, coat
    return m


def slab(mat, r, inset, y0, y1, z, depth=0.10, bev=0.05):
    """둥근 판을 가로로 잘라 낸 한 조각. 가로 줄은 길이로 늘여도 그대로라 테두리 무늬로 쓸 수 있다"""
    pts = [(x, min(y1, max(y0, y))) for x, y in rrect(2 * (B - inset), 2 * (H - inset), max(0.05, r - inset), n=24)]
    keep = [p for k, p in enumerate(pts) if math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]) > 1e-4]
    return shape(keep, mat, depth, bev, z, seg=6)


def sunset():
    """노을: 틀이 곧 저녁 하늘. 1단계는 하늘빛 테, 2단계는 오른쪽 아래로 해가 지고, 3단계는 금빛 겉테와 해를 가르는 노을 구름이 붙는다"""
    paper = (((0.0, "#ffe3dc"), (1.0, "#fff6e2")), ((0.0, "#ffd3c6"), (0.6, "#ffe9d0"), (1.0, "#fff6de")), ((0.0, "#ffbfbc"), (0.40, "#ffd7b0"), (0.75, "#ffeab4"), (1.0, "#fff6d4")))[LV - 1]
    if LV == 1:
        panel(ramp_panel("dusk", [(0.0, "#7a2f7c"), (0.45, "#ee5f56"), (1.0, "#ffbf62")], "Y"), 1.2, 0, 0.18, 0.08)
    else:
        if LV > 2:
            panel(gilt("au"), 1.45, 0.30, 0.16, 0.05, -0.10)
        panel(ramp_panel("dusk", [(0.0, "#6a2b86"), (0.35, "#e2456a"), (0.68, "#ff8a4a"), (1.0, "#ffd05e")], "Y", 0.28), 1.2, 0.0, 0.18, 0.08)
        x, y, r = 2.42, -1.28, 0.78 if LV == 2 else 0.92
        ball(r, (x, y, 0.30), P("sun", "#ffb02e", 0.3, coat=0.7, emit="#ff7a1c", emit_strength=0.45), (1, 1, 0.45), 56)
        if LV > 2:
            c = P("streak", "#ff7f9a", 0.55, sss=0.3, sss_color="#ffd0b0")
            for dx, dy, w in ((0.16, -0.22, 0.86), (-0.22, -0.52, 0.80)):  # 해 앞을 지나는 납작한 구름
                ball(1.0, (x + dx, y + dy, 0.66), c, (w * 0.72, 0.13, 0.12), 40)
    panel(ramp_panel("in", paper, "Y", 0.7, 0.0), 1.2, -0.44 if LV > 1 else -0.28, 0.05, 0.02, 0.26 if LV > 1 else 0.2)


def aurora():
    """밤하늘 판. 판 안의 오로라는 굽고 나서 curtain()이 그린다"""
    panel(ramp_panel("night", [(0.0, "#5b3fc0"), (0.5, "#2a78a8"), (1.0, "#3fe6a4")], "Y", 0.2), 1.3, 0, 0.2, 0.1)
    m = P("in", "#0b1238", 1.0)
    m.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
    panel(m, 1.3, -0.24, 0.05, 0.02, 0.26)
    if LV > 2:  # 양쪽 아래 귀의 침엽수 숲
        for x, q, c in ((-3.05, 0.62, "#0f5a52"), (-2.55, 0.92, "#14806a"), (-1.98, 0.66, "#0f5a52"), (2.10, 0.60, "#0f5a52"), (2.62, 0.86, "#14806a"), (3.08, 0.58, "#0f5a52")):
            for j in range(3):
                w = (0.62 - 0.15 * j) * q
                pf([(-w, 0), (w, 0), (0, 0.86 * q)], P("fir" + c, c, 0.6, coat=0.3), 0.20, 0.2, (x, -2.34 + 0.50 * j * q, 0.36 + 0.07 * j))
    for x, y, s in ((2.42, -1.30, 0.26), (-2.30, 1.18, 0.20), (-1.66, -1.30, 0.13), (1.62, 1.26, 0.12)) if LV < 3 else ((2.62, 1.50, 0.62), (1.86, 2.02, 0.34), (-2.72, 1.62, 0.40), (3.05, 0.72, 0.26)):
        shape([(x + px * s / 0.17, y + py * s / 0.17) for px, py in ring_pts(4, 0.17, 0.045)], emissive("star", "#fff4d0", 4), 0.01, 0.004, 0.34)


def curtain(im):
    """판 안에 드리운 빛의 커튼: 아랫단은 또렷한 초록, 위로 갈수록 보라로 옅어진다. 가운데 띠에서는 물결 없이 이어져 늘여도 그대로다"""
    y, x = np.mgrid[0:224, 0:288] / 4.0
    d = np.abs(x - 36) - 11  # 가운데 띠 밖에서만 물결친다
    e = np.where(d > 0, d, 0) * np.sign(x - 36)
    out = np.zeros(im.shape[:2] + (4,), np.float32)
    lum = im[..., :3].sum(-1)
    inside = np.clip((np.minimum(np.minimum(x - 12, 60 - x), np.minimum(y - 12, 44 - y))) / 2.5, 0, 1) * (lum < 330)
    acc = im.copy()
    for hem, h, amp, ph, k, c0, c1 in ((37, 26, 3.0, 0.0, 0.55, (30, 190, 150), (90, 60, 220)), (30, 20, -4.0, 0.9, 0.75, (70, 255, 175), (150, 90, 255)))[:0 if LV < 2 else 1 if LV < 3 else 2]:
        line = hem + amp * np.sin(e * 0.30 + ph * np.sign(e) * (d > 0)) * np.clip(d / 6, 0, 1)
        up = (line - y) / h
        streak = 0.86 + 0.14 * np.sin(e * 2.1) * np.clip(d / 3, 0, 1)
        a = np.clip((line - y) / 2.2, 0, 1) * np.clip(1 - up, 0, 1) ** 1.6 * k * streak * inside
        q = np.clip(up * 1.2, 0, 1)[..., None]
        c = np.array(c0, float) * (1 - q) + np.array(c1, float) * q
        acc[..., :3] = acc[..., :3] * (1 - a[..., None]) + c * a[..., None]
    return acc


def holo():
    m, t, b = _mat_of("foil")
    tc, sp = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeSeparateXYZ")
    ge = t.nodes.new("ShaderNodeNewGeometry"); sn = t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(tc.outputs["Object"], sp.inputs[0]); t.links.new(ge.outputs["Normal"], sn.inputs[0])
    M = lambda op, x, y: (lambda n: (setattr(n, "operation", op), [t.links.new(v, n.inputs[i]) if hasattr(v, "links") else setattr(n.inputs[i], "default_value", v) for i, v in enumerate((x, y))], n.outputs[0])[2])(t.nodes.new("ShaderNodeMath"))
    # 색은 면이 기운 방향을 따라 돈다: 가운데 띠에서는 길이 방향으로 고르다
    # 색은 자리와 면의 기울기를 따라 각지게 바뀐다: 가로 24px마다 한 바퀴라 가운데 띠를 되풀이해도 이어진다
    e = t.nodes.new("ShaderNodeValToRGB")
    q = e.color_ramp.elements
    st = [(0.0, "#ff8fd2"), (0.16, "#ffc6ec"), (0.20, "#8fe9ff"), (0.38, "#5fd0ff"), (0.42, "#fff3a0"), (0.52, "#ffe27a"), (0.56, "#a8ffd8"), (0.72, "#7ff0c8"), (0.76, "#c3a2ff"), (0.94, "#a583ff"), (1.0, "#ff8fd2")]
    q[0].color, q[1].color = srgb(st[0][1]), srgb(st[-1][1])
    for p, c in st[1:-1]:
        q.new(p).color = srgb(c)
    hue = M("FRACT", M("ADD", M("DIVIDE", M("ADD", sp.outputs["X"], M("MULTIPLY", sp.outputs["Y"], 0.9)), 2.4), M("MULTIPLY", sn.outputs["Z"], 0.22)), 0)
    t.links.new(hue, e.inputs[0]); t.links.new(e.outputs[0], b.inputs["Base Color"])
    b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value = 0.1, 0.16, 1
    if LV == 1:
        panel(m, 1.2, 0, 0.30, 0.05)
        panel(P("in", "#fbf8ff", 0.4, coat=0.5), 1.2, -0.46, 0.06, 0.02, 0.36)
        return
    # 2단계부터 귀를 깎아 세공한 은박 판이 된다. 3단계는 짙은 홈을 사이에 두고 은박 테가 두 겹
    cut = lambda mat, g, c, bev, dep, z: shape([(-B - g + c, -H - g), (B + g - c, -H - g), (B + g, -H - g + c), (B + g, H + g - c), (B + g - c, H + g), (-B - g + c, H + g), (-B - g, H + g - c), (-B - g, -H - g + c)], mat, dep, bev, z, seg=1)
    if LV > 2:
        cut(m, 0.42, 1.15, 0.20, 0.05, -0.12)
        cut(P("gap", "#2a1d66", 0.3, coat=0.8), 0.06, 1.0, 0.04, 0.05, 0.16)
    cut(m, 0.0 if LV == 2 else -0.06, 0.98, 0.30, 0.06, 0.05 if LV == 2 else 0.12)
    cut(P("in", "#fbf8ff", 0.4, coat=0.5), -0.48, 0.80, 0.06, 0.02, 0.42 if LV == 2 else 0.50)


def gilt(name, k=1.0):
    """금: 면이 기운 쪽에 따라 짙은 갈색에서 흰 반사까지 띠로 나뉘어, 작은 크기에서도 금으로 읽힌다"""
    m, t, b = _mat_of(name)
    ge, dt, mr, e = (t.nodes.new("ShaderNode" + n) for n in ("NewGeometry", "VectorMath", "MapRange", "ValToRGB"))
    dt.operation, dt.inputs[1].default_value = "DOT_PRODUCT", (-0.5, 0, 0.86)
    mr.inputs["From Min"].default_value = -1
    t.links.new(ge.outputs["Normal"], dt.inputs[0]); t.links.new(dt.outputs["Value"], mr.inputs[0]); t.links.new(mr.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], b.inputs["Base Color"])
    q = e.color_ramp.elements
    st = [(0.0, "#6b3a06"), (0.22, "#b87412"), (0.42, "#f0ae1e"), (0.56, "#ffd34a"), (0.72, "#fff6c4"), (0.82, "#ffd552"), (1.0, "#e09a18")]
    q[0].color, q[1].color = srgb(st[0][1]), srgb(st[-1][1])
    for p, c in st[1:-1]:
        q.new(p).color = srgb(c)
    for x in q:
        x.color = [v * k for v in x.color[:3]] + [1]
    b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value = 0.22, 1
    return m


def gold():
    g, d = gilt("gold"), gilt("deep", 0.8)
    panel(d, 0.7, 0, 0.16, 0.08); rim(g, 0.7, 0.10, 0.13, 0.17); rim(g, 0.7, 0.46, 0.06, 0.24)
    panel(P("in", "#fff6dc", 0.55), 0.7, -0.50, 0.04, 0.02, 0.28)
    if LV > 2:  # 위쪽 귀에 얹은 왕관
        x, y = 2.36, 1.66
        pf([(px * 0.95, py * 0.95) for px, py in ((-0.80, -0.55), (0.80, -0.55), (1.0, 0.62), (0.48, 0.10), (0, 0.86), (-0.48, 0.10), (-1.0, 0.62))], g, 0.30, 0.26, (x, y, 0.62), 0.95, 0.35)
        for px, py, c in ((-0.95, 0.66, "#ff3a52"), (0, 0.90, "#3a8bff"), (0.95, 0.66, "#ff3a52"), (0, -0.22, "#ff3a52")):
            ball(0.14, (x + 0.92 * (px * math.cos(0.35) + py * math.sin(0.35)), y + 0.92 * (-px * math.sin(0.35) + py * math.cos(0.35)), 0.92), P("j" + c, c, 0.05, coat=1), seg=24)
    for sx in (-1, 1) if LV > 1 else ():
        for sy in (-1, 1):  # 귀마다 잎 셋과 보석 하나
            if LV > 2 and sx > 0 and sy > 0:
                continue
            c = (sx * 2.45, sy * 1.65)
            a0 = math.atan2(-sx, -sy)
            for t, s in ((0, 0.52), (0.78, 0.60), (-0.78, 0.60)):
                a = a0 + t
                leaf(g, (c[0] + math.sin(a) * 0.58, c[1] + math.cos(a) * 0.58, 0.42), s, a, 0.40)
            lathe(round_profile([(0, 0), (0.33, 0), (0.33, 0.16), (0.22, 0.2), (0, 0.2)], 0.04, 4), (c[0], c[1], 0.44), g, 40).rotation_euler = (math.pi / 2, 0, 0)
            ball(0.21, (c[0], c[1], 0.64), P("ruby", "#d4152f", 0.05, coat=1, sss=0.3, sss_color="#ff4a5a"), (1, 1, 0.65), 40)


def christmas():
    """사탕 지팡이 테두리: 줄무늬 주기 12px"""
    m, t, b = _mat_of("candy")
    tc, sp = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(tc.outputs["Object"], sp.inputs[0])
    M = lambda op, x, y: (lambda n: (setattr(n, "operation", op), [t.links.new(v, n.inputs[i]) if hasattr(v, "links") else setattr(n.inputs[i], "default_value", v) for i, v in enumerate((x, y))], n.outputs[0])[2])(t.nodes.new("ShaderNodeMath"))
    # 줄무늬가 둘레를 끊기지 않고 돈다: 접선이 x+y와 나란한 두 귀에서는 기울기를 뒤집되, 바뀌는 자리의 위상이 맞게 y에 1.084를 곱한다
    X, Y = sp.outputs["X"], sp.outputs["Y"]
    flip = M("ADD", M("MULTIPLY", M("GREATER_THAN", X, 1.25), M("GREATER_THAN", Y, 0)), M("MULTIPLY", M("LESS_THAN", X, -1.25), M("LESS_THAN", Y, 0)))
    k = M("GREATER_THAN", M("PINGPONG", M("ADD", M("ADD", X, M("MULTIPLY", M("MULTIPLY", Y, 1.084), M("SUBTRACT", 1, M("MULTIPLY", flip, 2)))), sp.outputs["Z"]), 0.6), 0.3)
    mx = t.nodes.new("ShaderNodeValToRGB")
    mx.color_ramp.elements[0].color, mx.color_ramp.elements[1].color = srgb("#fffaf3"), srgb("#d9223a")
    t.links.new(k, mx.inputs[0]); t.links.new(mx.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value = 0.2, 1
    panel(P("in", "#fffaf2", 0.7), 1.3, -0.10, 0.05, 0.05); rim(m, 1.3, 0.24, 0.25, 0.16); rim(P("groove", "#d9b9ae", 0.8), 1.3, 0.52, 0.035, 0.05)
    g, v = P("holly", "#23964a", 0.35, coat=0.8), P("v", "#7cc48e", 0.5)
    def hol(pos, s, a):
        o = [(0, -0.95, 1), (0.26, -0.62), (0.52, -0.55, 1), (0.36, -0.22), (0.60, 0.02, 1), (0.34, 0.28), (0.42, 0.56, 1), (0.16, 0.62), (0, 0.98, 1)]
        pts = spline(o + [(-q[0], *q[1:]) for q in o[-2:0:-1]])
        pf(pts, g, 0.24, 0.40, pos, s, a)
        up = (math.sin(a), math.cos(a))
        rod((pos[0] - up[0] * s * 0.8, pos[1] - up[1] * s * 0.8, pos[2] + 0.16 * s), (pos[0] + up[0] * s * 0.7, pos[1] + up[1] * s * 0.7, pos[2] + 0.2 * s), 0.035 * s, v, 0.012)
    if LV < 2:
        return
    if LV > 2:  # 맞은편 귀의 금종과 리본
        g2, x, y = gilt("bell"), -2.42, -1.30
        for k in (-1, 1):
            pf(spline([(0, -0.95, 1), (0.62, -0.72), (0.52, -0.1), (0.38, 0.45), (0, 0.72), (-0.38, 0.45), (-0.52, -0.1), (-0.62, -0.72)]), g2, 0.6, 0.6, (x + k * 0.42, y - 0.30, 0.46), 0.78, k * -0.42)
            ball(0.15, (x + k * 0.76, y - 1.02, 0.52), P("clap", "#7a3d08", 0.3, 0.6), seg=20)
            pf(spline([(0, 0.0, 1), (0.42, 0.52), (0.92, 0.50), (0.98, -0.1), (0.80, -0.42), (0.34, -0.36)] if k > 0 else [(0, 0.0, 1), (-0.34, -0.36), (-0.80, -0.42), (-0.98, -0.1), (-0.92, 0.50), (-0.42, 0.52)]), P("bow", "#e01f33", 0.35, coat=0.8), 0.40, 0.40, (x, y + 0.36, 0.86), 0.72, 0)
        ball(0.18, (x, y + 0.36, 1.10), P("bow", "#e01f33", 0.35, coat=0.8), seg=24)
    hol((1.95, 1.86, 0.50), 0.86, -1.35); hol((2.74, 1.02, 0.50), 0.82, 2.85)
    r = P("berry", "#e01f33", 0.1, coat=1, sss=0.2, sss_color="#ff5a5a")
    for x, y in ((2.46, 1.98), (2.84, 1.84), (2.54, 1.60)):
        ball(0.24, (x, y, 0.80), r, seg=32)


def even_tiles(a, S=96):
    """반복되는 가운데 칸 밖의 그림자를 줄마다 한 값으로 고른다. 모서리 장식의 그림자가 칸마다 되풀이돼 눈금처럼 보이지 않게."""
    h, w = a.shape[:2]
    def fix(line):
        if np.median(line[:, 3]) < 200 and np.ptp(line[:, 3].astype(int)) > 8:
            line[:] = np.median(line, axis=0)
    for y in [*range(S), *range(h - S, h)]:
        fix(a[y, S:w - S])
    for x in [*range(S), *range(w - S, w)]:
        fix(a[S:h - S, x])
    return a


ALL = dict(mint=mint, sky=sky, lemon=lemon, lavender=lavender, peach=peach, cloud=cloud, check=check, dots=dots, frost=frost, neon=neon, sunset=sunset, aurora=aurora, holo=holo, gold=gold, christmas=christmas)

if __name__ == "__main__":
    what, out, spp = sys.argv[1], sys.argv[2], int(sys.argv[3])
    LEVELLED = ("cloud", "dots", "frost", "neon", "sunset", "gold", "christmas", "aurora", "holo")
    for name in [n for k in ALL for n in ([f"{k}-{i}" for i in (1, 2, 3)] if k in LEVELLED else [k])] if what == "all" else what.split(","):
        kind, _, lv = name.partition("-")
        LV = int(lv or 1)
        reset(spp, (288, 224), transparent=True, bounces=6)
        S().view_settings.view_transform, S().view_settings.look = "Standard", "None"
        light()
        ALL[kind]()
        fl = box((40, 40, 0.02), (0, 0, -0.32), principled("floor", "#ffffff", 1.0), 0)
        fl.is_shadow_catcher = True
        camera((0, 0, 30), (0, 0, 0), 30, 5.6)
        render(f"{out}/{name}.png")
        im = np.asarray(Image.open(f"{out}/{name}.png").convert("RGBA")).astype(np.float32)
        if kind == "aurora":
            im = curtain(im)
        y, x = np.mgrid[0:224, 0:288]
        im[..., 3] *= np.clip((np.minimum(np.minimum(x, 287 - x), np.minimum(y, 223 - y)) + 0.5) / 12, 0, 1)  # 그림자가 그림 끝에서 잘려 보이지 않게
        im = im.astype(np.uint8)
        if kind in ("holo", "check", "dots", "christmas"):  # 화면에서 가운데 칸을 반복해 까는 것 가운데 변이 곧은 네 가지 (src/play/next-looks TILED)
            im = even_tiles(im)
        Image.fromarray(im).save(f"{out}/{name}.webp", quality=90, method=6, exact=True)
        print(name, flush=True)
