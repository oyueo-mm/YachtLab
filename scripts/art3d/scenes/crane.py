"""뽑기 기계(정적인 몸체). 치수는 src/lab/crane/parts.ts의 DIM과 같다: 물리·카메라·조작은 그대로 두고 겉모습만 새로 만든다."""
import math, sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
import bpy, bmesh
from mathutils import Vector, Matrix
from yl3d import *

halfW, halfD, topY = 3.1, 2.3, 6.7
chX, chZ, chH = 2.15, 1.5, 0.8


def mats():
    return dict(
        paint=principled("paint", "#14255c", 0.32, 0.25, coat=1, coat_rough=0.06, wear=0.06, peel=0.03),
        cream=principled("cream", "#efe3cb", 0.38, coat=0.6, coat_rough=0.12, wear=0.06),
        brass=principled("brass", "#d9a441", 0.2, 1, wear=0.08),
        chrome=principled("chrome", "#eef1f6", 0.07, 1, wear=0.03),
        alu=brushed("alu", "#aeb6c4", 0.3, "x"),
        dark=principled("dark", "#0b1020", 0.45, 0.1, coat=0.4, wear=0.08),
        void=principled("void", "#020204", 0.9),
        rubber=principled("rubber", "#0d0e11", 0.7, wear=0.1),
        velvet=velvet("velvet", "#0c5a63"),
        felt=velvet("felt", "#0f6a70", fine=True),
        glass=glass("glass", "#f4fbff"),
        led=emissive("led", "#ffcf8e", 3.6),
        bulb=emissive("bulb", "#ffdf9e", 14),
        sign=sign_mat(),
    )


def velvet(name, color, fine=False):
    m = principled(name, color, 0.85, sheen=0.7)
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    b.inputs["Sheen Tint"].default_value = srgb("#9fe8e6")
    b.inputs["Sheen Roughness"].default_value = 0.4
    nz = t.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 90 if fine else 60
    nz.inputs["Detail"].default_value = 3
    bp = t.nodes.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = 0.35
    bp.inputs["Distance"].default_value = 0.01
    t.links.new(nz.outputs[0], bp.inputs["Height"])
    t.links.new(bp.outputs[0], b.inputs["Normal"])
    return m


def sign_mat():
    """간판 라이트박스: 가운데가 밝은 따뜻한 유백색"""
    m = emissive("sign", "#ffe6b8", 0.95)
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    tc, gr, mp = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeTexGradient"), t.nodes.new("ShaderNodeMapping")
    gr.gradient_type = "SPHERICAL"
    mp.inputs["Location"].default_value = (-0.5, -0.5, -0.5)
    mp.inputs["Scale"].default_value = (1, 1, 0.8)
    t.links.new(tc.outputs["Generated"], mp.inputs[0])
    t.links.new(mp.outputs[0], gr.inputs[0])
    r = t.nodes.new("ShaderNodeValToRGB")
    r.color_ramp.elements[0].color = srgb("#c2500c")
    r.color_ramp.elements[1].color = srgb("#ffc56a")
    r.color_ramp.elements[1].position = 0.75
    t.links.new(gr.outputs[0], r.inputs[0])
    t.links.new(r.outputs[0], b.inputs["Emission Color"])
    return m


def tufted(w, h, mat, cell=0.92, depth=0.13):
    """다이아몬드 누빔 패드: 단추 자리로 부드럽게 꺼지는 한 장의 면"""
    nx = qn(220, 60); ny = int(nx * h / w)
    me = bpy.data.meshes.new("tuft")
    vs, fs = [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = (i / nx - 0.5) * w, (j / ny - 0.5) * h
            u, v = (x + y) / cell, (x - y) / cell
            a, b = abs(math.sin(math.pi * u)), abs(math.sin(math.pi * v))
            z = depth * (max(a * b, 0) ** 0.42)
            edge = min(1, min(w / 2 - abs(x), h / 2 - abs(y)) / 0.18)
            vs.append((x, y, z * (edge ** 0.5 if edge > 0 else 0)))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            fs.append((a, a + 1, a + nx + 2, a + nx + 1))
    me.from_pydata(vs, [], fs)
    o = link(bpy.data.objects.new("tuft", me), mat)
    for p in me.polygons:
        p.use_smooth = True
    buttons = []
    k = int(w / cell) + 2
    for i in range(-k * 2, k * 2):
        for j in range(-k * 2, k * 2):
            x, y = (i + j) * cell / 2, (i - j) * cell / 2
            if abs(x) < w / 2 - 0.2 and abs(y) < h / 2 - 0.2:
                buttons.append((x, y))
    return o, buttons


def build(m):
    objs = []
    add = lambda o: (objs.append(o), o)[1]
    X = 3.52  # 옆판 중심
    # ---- 옆판: 바닥에서 머리까지 한 장으로 이어지는 곡선 윤곽(가로=z, 세로=y)
    out = [(-3.0, -2.85), (3.95, -2.85), (3.95, -2.45), (4.12, -2.1), (4.12, -0.62), (3.98, -0.42), (2.98, 0.12), (2.92, 0.7), (2.92, 5.9), (3.42, 6.75), (3.42, 8.15), (2.7, 8.55), (-2.4, 8.55), (-3.0, 8.0)]
    rad = [0.12, 0.12, 0.2, 0.5, 0.22, 0.3, 0.5, 0.6, 1.0, 0.6, 0.45, 0.6, 0.5, 0.5]
    prof = fillet(out, rad, 14)
    hole = rrect(4.35, 5.75, 0.55, 0.1, 3.42, 12)
    for sx in (-1, 1):
        p = add(face_side(plate(prof, [hole], 0.36, m["paint"], 0.09, 5, "side"), sx * X))
        # 크롬 테두리 몰딩: 옆판 바깥 모서리 전체를 두른다
        add(tube([(sx * (X + 0.19), y, z) for z, y in prof], 0.052, m["chrome"], True, "tmold"))
        add(tube([(sx * (X + 0.17), y, z) for z, y in rrect(4.35 + 0.1, 5.75 + 0.1, 0.6, 0.1, 3.42, 12)], 0.04, m["brass"], True, "sidewin"))
        g = add(face_side(plate(rrect(4.4, 5.8, 0.55, 0.1, 3.42), [], 0.03, m["glass"], 0.005, 1, "sideglass"), sx * (X - 0.05)))
        # 옆판 아래의 돋을새김 장식(파인 홈 + 놋쇠 선)
        add(tube([(sx * (X + 0.185), y, z) for z, y in rrect(5.7, 1.62, 0.3, 0.45, -1.72)], 0.028, m["brass"], True, "sideline"))
    W = 2 * X - 0.3
    # ---- 뒤판과 누빔 벽
    add(box((W, 11.2, 0.25), (0, 2.8, -2.78), m["paint"], 0.05))
    tuft, btn = tufted(6.6, 6.3, m["velvet"])
    add(face_front(tuft, (0, 3.25, -2.42)))
    for x, y in btn:
        b = lathe(round_profile([(0, 0.05), (0.05, 0.045), (0.075, 0.015), (0.075, 0.0)], 0.02), (0, 0, 0), m["brass"], 24, "button")
        b.matrix_world = Matrix.Translation(V(x, 3.25 + y, -2.415)) @ Matrix.Rotation(math.pi / 2, 4, "X")
        add(b)
    # ---- 바닥(펠트) + 출구
    fl = plate(rrect(6.75, 5.15, 0.2, 0, 0), [rrect(2 * chH, 2 * chH, 0.4, chX, -chZ - 0.0)], 0.2, m["felt"], 0.02, 2, "floor")
    fl.matrix_world = Matrix.Translation(V(0, -0.1, 0))
    add(fl)
    bz = plate(rrect(2 * chH + 0.36, 2 * chH + 0.36, 0.52, chX, -chZ), [rrect(2 * chH, 2 * chH, 0.4, chX, -chZ)], 0.14, m["chrome"], 0.05, 5, "bezel")
    bz.matrix_world = Matrix.Translation(V(0, 0.05, 0))
    add(bz)
    th = plate(rrect(2 * chH + 0.12, 2 * chH + 0.12, 0.44, chX, -chZ), [rrect(2 * chH, 2 * chH, 0.4, chX, -chZ)], 1.9, m["dark"], 0.005, 1, "throat")
    th.matrix_world = Matrix.Translation(V(0, -1.0, 0))
    add(th)
    # 출구를 둘러싼 투명 가드(물리의 GUARD와 같은 자리: 더미의 캡슐이 저절로 떨어지지 않게 한다)
    gx, gz, gh = chX - chH - 0.08, chZ - chH - 0.08, 2.6
    add(box((0.05, gh, halfD - gz), (gx, gh / 2, (halfD + gz) / 2), m["glass"], 0.01, 2, "guard"))
    add(box((halfW + 0.2 - gx, gh, 0.05), ((halfW + 0.2 + gx) / 2, gh / 2, gz), m["glass"], 0.01, 2, "guard"))
    corner = [(gx, gh, halfD), (gx, gh, gz + 0.16)] + [(gx + 0.16 - 0.16 * math.cos(i * math.pi / 12), gh, gz + 0.16 - 0.16 * math.sin(i * math.pi / 12)) for i in range(1, 6)] + [(gx + 0.16, gh, gz), (halfW + 0.25, gh, gz)]
    add(tube(corner, 0.045, m["chrome"], False, "guardrail"))
    add(tube([(gx, 0, gz), (gx, gh, gz)], 0.04, m["chrome"], False, "guardpost"))
    # ---- 앞면 아래쪽: 경품 입구가 뚫린 볼록한 한 장
    hx, hy, hw, hh = 2.15, -1.6, 1.85, 1.4
    front = plate(rrect(W + 0.02, 2.1, 0.12, 0, -1.62), [rrect(hw, hh, 0.2, hx, hy)], 0.22, m["paint"], 0.06, 4, "front")
    add(face_front(front, (0, 0, 3.86)))
    fr = plate(rrect(hw + 0.36, hh + 0.36, 0.36, hx, hy), [rrect(hw, hh, 0.2, hx, hy)], 0.2, m["chrome"], 0.08, 6, "frame")
    add(face_front(fr, (0, 0, 4.0)))
    # 받침 접시와 안쪽 통로
    inner = plate(rrect(hw + 0.1, hh + 0.1, 0.24, hx, hy), [rrect(hw, hh, 0.2, hx, hy)], 2.4, m["dark"], 0.005, 1, "tunnel")
    add(face_front(inner, (0, 0, 2.7)))
    rp = box((1.75, 0.1, 3.1), (hx, -1.62, 2.4), m["dark"], 0.03, rot=(math.radians(22), 0, 0))
    add(rp)
    tray = plate(rrect(hw + 0.3, 1.35, 0.42, hx, 0), [], 0.12, m["alu"], 0.05, 5, "tray")
    tray.matrix_world = Matrix.Translation(V(0, -2.17, 4.55))
    add(tray)
    lip = [(hx + a, -2.06, 4.55 + b) for a, b in rrect(hw + 0.24, 1.29, 0.4, 0, 0)]
    add(tube([p for p in lip if p[2] > 4.1], 0.05, m["chrome"], False, "traylip"))
    # 스피커 그릴: 둥근 구멍을 뚫은 놋쇠 원판
    holes = []
    for r, n in ((0, 1), (0.12, 6), (0.24, 12), (0.36, 18)):
        for i in range(n):
            a = 2 * math.pi * i / n
            holes.append([(r * math.cos(a) + 0.038 * math.cos(b * math.pi / 4), r * math.sin(a) + 0.038 * math.sin(b * math.pi / 4)) for b in range(8)])
    for cx in (-2.55, -0.35):
        gr = plate([(0.5 * math.cos(i * math.pi / 32), 0.5 * math.sin(i * math.pi / 32)) for i in range(64)], holes, 0.07, m["brass"], 0.012, 2, "grille")
        add(face_front(gr, (cx, -1.6, 4.0)))
        bk = lathe([(0, 0), (0.47, 0)], (0, 0, 0), m["void"], 32)
        bk.matrix_world = Matrix.Translation(V(cx, -1.6, 3.985)) @ Matrix.Rotation(math.pi / 2, 4, "X")
        add(bk)
    # 가운데 주사위 돋을새김 메달
    die = plate(rrect(1.0, 1.0, 0.22), [], 0.16, m["cream"], 0.07, 6, "emblem")
    die.matrix_world = Matrix.Translation(V(-1.45, -1.6, 4.0)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Rotation(math.radians(12), 4, "Z")
    add(die)
    for a, b in ((-1, -1), (1, -1), (0, 0), (-1, 1), (1, 1)):
        p = lathe(round_profile([(0, 0.02), (0.075, 0.02), (0.1, 0.0)], 0.02), (0, 0, 0), m["paint"], 28)
        p.matrix_world = die.matrix_world @ Matrix.Translation((a * 0.25, b * 0.25, 0.08))
        add(p)
    add(face_front(plate(rrect(3.9, 1.5, 0.34, -1.45, -1.6), [rrect(3.78, 1.38, 0.3, -1.45, -1.6)], 0.06, m["brass"], 0.02, 3, "fline"), (0, 0, 3.98)))
    # ---- 조작대: 앞으로 둥글게 말리는 한 장의 경사면
    dk = plate(fillet([(2.6, 0.02), (3.96, -0.62), (4.1, -0.78), (4.02, -0.98), (2.6, -0.98)], [0.05, 0.25, 0.12, 0.1, 0.02], 8), [], W, m["paint"], 0.03, 3, "deck")
    add(face_side(dk, 0))
    ln = 1.3
    ang = math.atan2(0.55, 1.15)
    pl = plate(rrect(5.3, 1.02, 0.3), [], 0.07, m["alu"], 0.03, 4, "deckplate")
    base = Matrix.Translation(V(0, -0.27 + 0.02, 3.3)) @ Matrix.Rotation(ang, 4, "X")
    pl.matrix_world = base
    add(pl)
    ed = plate(rrect(5.46, 1.18, 0.36), [rrect(5.3, 1.02, 0.3)], 0.1, m["brass"], 0.035, 4, "deckedge")
    ed.matrix_world = base
    add(ed)
    for sx in (-1, 1):
        for sz in (-1, 1):
            sc = lathe(round_profile([(0, 0.03), (0.035, 0.028), (0.055, 0.0)], 0.01), (0, 0, 0), m["chrome"], 20)
            sc.matrix_world = base @ Matrix.Translation((sx * 2.48, sz * 0.36, 0.035))
            add(sc)
    # ---- 앞창: 둥근 틀 하나 + 유리
    wf = plate(rrect(W + 0.02, 6.62, 0.2, 0, 3.3), [rrect(W - 0.62, 6.1, 0.62, 0, 3.22)], 0.3, m["paint"], 0.09, 5, "winframe")
    add(face_front(wf, (0, 0, 2.66)))
    add(face_front(plate(rrect(W - 0.5, 6.22, 0.68, 0, 3.22), [rrect(W - 0.62, 6.1, 0.62, 0, 3.22)], 0.08, m["brass"], 0.03, 4, "wintrim"), (0, 0, 2.83)))
    fg = add(face_front(plate(rrect(W - 0.6, 6.12, 0.62, 0, 3.22), [], 0.03, m["glass"], 0.005, 1, "frontglass"), (0, 0, 2.7)))
    # ---- 머리: 앞으로 볼록한 라이트박스 간판
    def bow(o, amt, half):
        for v in o.data.vertices:
            v.co.z += amt * (1 - (v.co.x / half) ** 2)
        return o
    def dense(o, n=qn(40, 14)):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        xs = [v.co.x for v in bm.verts]
        lo, hi = min(xs), max(xs)
        for i in range(1, n):
            x = lo + (hi - lo) * i / n
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(x, 0, 0), plane_no=(1, 0, 0))
        bm.to_mesh(o.data)
        bm.free()
        return smooth(o, 32)
    hd = dense(plate(rrect(W + 0.02, 1.85, 0.42, 0, 7.55), [], 0.5, m["paint"], 0.16, 6, "head"))
    add(face_front(bow(hd, 0.35, W / 2), (0, 0, 3.0)))
    add(box((W, 1.8, 5.5), (0, 7.55, 0.1), m["paint"], 0.1))
    tr = dense(plate(rrect(W - 0.75, 1.36, 0.46, 0, 7.55), [rrect(W - 0.95, 1.16, 0.38, 0, 7.55)], 0.16, m["brass"], 0.06, 5, "signtrim"))
    add(face_front(bow(tr, 0.33, W / 2), (0, 0, 3.28)))
    sg = dense(plate(rrect(W - 0.94, 1.17, 0.38, 0, 7.55), [], 0.1, m["sign"], 0.03, 3, "sign"))
    add(face_front(bow(sg, 0.32, W / 2), (0, 0, 3.24)))
    bz = lambda x: 0.33 * (1 - (x / (W / 2)) ** 2)
    # 전구 줄: 간판 테두리를 따라 도는 작은 유백 전구(놋쇠 소켓)
    ring = rrect(W - 0.42, 1.62, 0.55, 0, 7.55, 8)
    L = [0]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        L.append(L[-1] + math.dist(a, b))
    N = 46
    for i in range(N):
        d = L[-1] * i / N
        k = max(j for j in range(len(L) - 1) if L[j] <= d)
        a, b = ring[k], ring[(k + 1) % len(ring)]
        t = (d - L[k]) / max(1e-6, L[k + 1] - L[k])
        x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        mt = Matrix.Translation(V(x, y, 3.25 + bz(x))) @ Matrix.Rotation(math.pi / 2, 4, "X")
        s = lathe(round_profile([(0.085, 0.0), (0.085, 0.03), (0.06, 0.04)], 0.01, 2), (0, 0, 0), m["brass"], 20, "socket")
        s.matrix_world = mt
        u = lathe([(0.055 * math.sin(q * math.pi / 16), 0.035 + 0.06 * math.cos(q * math.pi / 16)) for q in range(9)], (0, 0, 0), m["bulb"], 20, "bulb")
        u.matrix_world = mt
        add(s), add(u)
    # 간판 속 주사위 다섯 눈 엠블럼
    em = plate(rrect(0.92, 0.92, 0.2), [], 0.14, m["cream"], 0.06, 6, "signdie")
    for dx, rot, sc in ((0, 0, 1.0), (-1.35, 14, 0.72), (1.35, -14, 0.72)):
        d = em if dx == 0 else link(em.copy())
        mt = Matrix.Translation(V(dx, 7.55, 3.36 + bz(dx))) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Rotation(math.radians(rot), 4, "Z") @ Matrix.Scale(sc, 4)
        d.matrix_world = mt
        add(d)
        pat = ((-1, -1), (1, -1), (0, 0), (-1, 1), (1, 1)) if dx == 0 else (((-1, -1), (0, 0), (1, 1)) if dx < 0 else ((-1, -1), (1, -1), (-1, 1), (1, 1), (-1, 0), (1, 0)))
        for a, b in pat:
            p = lathe(round_profile([(0, 0.02), (0.07, 0.02), (0.09, 0.0)], 0.02), (0, 0, 0), m["paint"], 24)
            p.matrix_world = mt @ Matrix.Translation((a * 0.23, b * 0.23, 0.07))
            add(p)
    # 천장과 안쪽 LED 띠
    add(box((W, 0.2, 5.2), (0, 6.72, 0), m["dark"], 0.03))
    add(box((5.9, 0.07, 0.09), (0, 6.58, 2.3), m["led"], 0.02))
    for sx in (-1, 1):
        add(box((0.07, 5.2, 0.09), (sx * 3.22, 3.2, 2.38), m["led"], 0.02))
        add(box((0.09, 0.07, 4.2), (sx * 3.2, 6.56, 0), m["led"], 0.02))
    # 받침과 고무발
    add(box((W + 0.2, 0.22, 6.7), (0, -2.8, 0.45), m["dark"], 0.06))
    for sx in (-1, 1):
        for z in (-2.3, 3.4):
            add(lathe(round_profile([(0, 0), (0.32, 0), (0.36, 0.2), (0, 0.2)], 0.04), (sx * 3.1, -3.08, z), m["rubber"], 32))
    return objs


def room(m=None):
    """따뜻한 실내: 금속에 비칠 밝고 어두운 면을 갖춘 방"""
    fl = principled("roomfloor", "#141a30", 0.3, coat=0.3, wear=0.1)
    box((90, 0.1, 90), (0, -3.13, 0), fl, 0)
    w = S().world.node_tree
    bg = w.nodes["Background"]
    tc, sep, rp = w.nodes.new("ShaderNodeTexCoord"), w.nodes.new("ShaderNodeSeparateXYZ"), w.nodes.new("ShaderNodeValToRGB")
    w.links.new(tc.outputs["Generated"], sep.inputs[0])
    w.links.new(sep.outputs["Z"], rp.inputs[0])
    e = rp.color_ramp.elements
    e[0].color, e[1].color = srgb("#1a2146"), srgb("#070b1c")
    e[1].position = 0.9
    m = e.new(0.18)
    m.color = srgb("#3a4a80")
    w.links.new(rp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.0
    area((-9, 13, 14), (0, 2, 2), (8, 5), 2600, "#ffe9d2")
    area((10, 7, 11), (0, 3, 0), (2.5, 10), 900, "#c4d6ff")
    area((0, 15, -4), (0, 6, 0), (12, 3), 340, "#9db8ff")
    # 금속 테두리에 길게 흐르는 반사를 만드는 세로 띠와 아래쪽 따뜻한 채움
    area((-15, 4, 5), (0, 3, 2), (1.6, 12), 520, "#ffc58a")
    area((13, 5, -1), (0, 3, 2), (1.2, 12), 360, "#8fb0ff")
    area((0, -1.6, 16), (0, 1, 3), (18, 1.6), 420, "#ffcf9c")
    area((0, 6.4, 0.6), (0, 0, 0.1), (4.6, 2.6), 620, "#ffeccf")


if __name__ == "__main__":
    a = sys.argv
    reset(int(a[2]), (int(a[3]),) * 2)
    build(mats())
    room()
    camera((0, 8.6, 21.5), (0, 2.75, 0.9), 36)
    render(a[1])
