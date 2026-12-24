"""수지 주사위: 투명 수지 안에 진짜 식물과 산호를 심는다. 면마다 Blender에서 바로 위에서 찍어 색과 깊이를 얻고, 기기에서는 깊이만큼 시선을 따라 밀어 그린다.
사용: python bake_botanical.py <meadow|flower|sakura|all> [칸 크기] [샘플]"""
import math, os, random, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../lib"))
import bpy
from yl3d import *
from mathutils import Euler
from face import FREE
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "../../../src/dice3d/next/sheets")
DEEP = 0.34  # 수지 표면에서 바닥까지. src/dice3d/next/material.ts의 BED와 같은 값


def leaf_mesh(name, L, W, bend=0.25, cup=0.15, tip=0.5, notch=0.0, n=7, base=0.12, roll=0.0):
    """한 장의 잎이나 꽃잎. +x로 뻗고 위(+z)를 본다. bend = 끝이 아래로 휨, cup = 가장자리가 위로 말림, roll = 한쪽 가장자리가 옆 꽃잎 위로 올라감"""
    vs, fs = [], []
    for i in range(n + 1):
        t = i / n
        w = W * ((base + (1 - base) * math.sin(math.pi * min(1, t ** 0.8 * (1 - tip * 0.3)) * 0.98 + 0.02)) if t < 1 else 0.10)
        for j in (-1, -0.5, 0, 0.5, 1):
            x = L * (t - (notch * (1 - abs(j)) if i == n else 0))
            vs.append((x, w * j * 0.5, cup * W * j * j - bend * L * t * t + 0.06 * L * math.sin(math.pi * t) + roll * w * j * 0.5))
    for i in range(n):
        for j in range(4):
            a = i * 5 + j
            fs.append((a, a + 1, a + 6, a + 5))
    return vs, fs


def merge(name, parts, mats):
    """parts = [(정점, 면, 회전(z, 기울기), 위치, 재질 번호)]"""
    V_, F_, M_ = [], [], []
    for vs, fs, (rz, ry), (px, py, pz), m in parts:
        o = len(V_)
        cz, sz, cy, sy = math.cos(rz), math.sin(rz), math.cos(ry), math.sin(ry)
        for x, y, z in vs:
            x, z = x * cy + z * sy, -x * sy + z * cy
            V_.append((x * cz - y * sz + px, x * sz + y * cz + py, z + pz))
        F_ += [tuple(i + o for i in f) for f in fs]
        M_ += [m] * len(fs)
    me = bpy.data.meshes.new(name)
    me.from_pydata(V_, [], F_)
    for m in mats:
        me.materials.append(m)
    for p, m in zip(me.polygons, M_):
        p.material_index, p.use_smooth = m, True
    return me


def dome(r, h, n=12, rings=4, bumps=0.0, rnd=None):
    vs, fs = [], []
    for i in range(rings + 1):
        a = math.pi / 2 * i / rings
        for j in range(n):
            k = 1 + (rnd.uniform(-bumps, bumps) if rnd else 0)
            t = 2 * math.pi * j / n
            vs.append((r * math.cos(a) * math.cos(t) * k, r * math.cos(a) * math.sin(t) * k, h * math.sin(a)))
    for i in range(rings):
        for j in range(n):
            fs.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    return vs, fs


def tissue(name, a, b, rough=0.45, sss=0.35, k=0.0, emit=0.0):
    """꽃잎·잎: 뿌리에서 끝으로 색이 변하고 빛이 비쳐 나온다. 물체마다 밝기가 조금씩 다르다"""
    m = principled(name, a, rough, sss=sss)
    t = m.node_tree
    b_ = t.nodes["Principled BSDF"]
    tc, ln, rp, oi, hs = (t.nodes.new("ShaderNode" + n) for n in ("TexCoord", "VectorMath", "ValToRGB", "ObjectInfo", "HueSaturation"))
    ln.operation = "LENGTH"
    mr = t.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Max"].default_value = k or 0.1
    rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = srgb(a), srgb(b)
    mv = t.nodes.new("ShaderNodeMapRange")
    mv.inputs["To Min"].default_value, mv.inputs["To Max"].default_value = 0.72, 1.18
    t.links.new(tc.outputs["Object"], ln.inputs[0]); t.links.new(ln.outputs["Value"], mr.inputs[0]); t.links.new(mr.outputs[0], rp.inputs[0])
    t.links.new(rp.outputs[0], hs.inputs["Color"]); t.links.new(oi.outputs["Random"], mv.inputs[0]); t.links.new(mv.outputs[0], hs.inputs["Value"]); t.links.new(hs.outputs[0], b_.inputs["Base Color"])
    if emit:
        t.links.new(hs.outputs[0], b_.inputs["Emission Color"])
        b_.inputs["Emission Strength"].default_value = emit
    return m


def put(me, x, y, z, s=1.0, rz=0.0, tilt=0.0, dirn=0.0):
    o = bpy.data.objects.new(me.name, me)
    S().collection.objects.link(o)
    o.location, o.scale = (x, y, z), (s, s, s)
    o.rotation_euler = (Euler((tilt * math.cos(dirn), tilt * math.sin(dirn), 0)).to_matrix() @ Euler((0, 0, rz)).to_matrix()).to_euler()
    return o


def flower(name, n, L, W, a, b, core, cr=0.3, layers=1, lift=0.25, notch=0.0, bend=0.1, cup=0.2, tip=0.5, seed=0, bed=None):
    r = random.Random(seed)
    parts = []
    for k in range(layers):
        for i in range(n):
            q = 1 - 0.22 * k
            vs, fs = leaf_mesh("p", L * q * r.uniform(0.92, 1.06), W * q, bend, cup, tip, notch, roll=0.22)
            parts.append((vs, fs, (2 * math.pi * (i + 0.5 * k) / n + r.uniform(-0.07, 0.07), -lift - 0.28 * k + r.uniform(-0.06, 0.06)), (0, 0, 0.002 * k), 0))
    vs, fs = dome(L * cr, L * cr * 0.7, 14, 4, 0.10, r)
    parts.append((vs, fs, (0, 0), (0, 0, L * 0.03), 1))
    for i in range(16):
        t = 2.4 * i
        vs, fs = dome(L * cr * 0.16, L * cr * 0.22, 5, 2)
        q = L * cr * 0.95 * math.sqrt((i + 0.5) / 16)
        parts.append((vs, fs, (0, 0), (q * math.cos(t), q * math.sin(t), L * (0.03 + cr * 0.7 * math.sqrt(max(0, 1 - (q / (L * cr)) ** 2)))), 1))
    return merge(name, parts, [tissue(name + "p", a, b, k=L), principled(name + "c", core, 0.55, sss=0.2)])


def blades(name, a, b, n=9, L=0.16, seed=0, W=0.014):
    r = random.Random(seed)
    parts = []
    for i in range(n):
        vs, fs = leaf_mesh("b", L * r.uniform(0.6, 1.1), W, r.uniform(0.15, 0.6), 0.5, 0.9, n=6, base=0.7)
        parts.append((vs, fs, (r.uniform(0, 6.28), -r.uniform(0.35, 1.25)), (r.uniform(-0.01, 0.01), r.uniform(-0.01, 0.01), 0), 0))
    return merge(name, parts, [tissue(name, a, b, 0.5, 0.25, L)])


def clover(name, a, b, L=0.034, leaves=3, seed=0):
    parts = []
    for i in range(leaves):
        vs, fs = leaf_mesh("c", L, L * 1.02, 0.12, 0.25, 0.15, 0.16)
        parts.append((vs, fs, (2 * math.pi * i / leaves, -0.15), (0, 0, 0), 0))
        vs, fs = leaf_mesh("c", L * 0.62, L * 0.5, 0.1, 0.2, 0.2, 0.2)
        parts.append((vs, fs, (2 * math.pi * i / leaves, -0.17), (L * 0.16 * math.cos(2 * math.pi * i / leaves), L * 0.16 * math.sin(2 * math.pi * i / leaves), 0.0012), 1))
    return merge(name, parts, [tissue(name, a, b, 0.5, 0.25, L), tissue(name + "v", b, "#c9e6a0", 0.5, 0.25, L)])


def spread(r, n, gap, half=0.53):
    """서로 너무 붙지 않는 자리들"""
    out = []
    for _ in range(n * 30):
        p = (r.uniform(-half, half), r.uniform(-half, half))
        if all((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 > gap * gap for q in out):
            out.append(p)
            if len(out) == n:
                break
    return out


LV = 1  # 강화 단계. 이름에 "-2", "-3"을 붙이면 더 자란 모습
HOLES_OF = 1  # 지금 찍는 면의 눈금
HOLES = []  # 지금 찍는 면의 눈 자리(장면 좌표). 눈 가까이에는 꽃을 두지 않는다


def clear(x, y, gap):
    return all((x - a) ** 2 + (y - b) ** 2 > gap * gap for a, b in HOLES)


def ground(color, color2, rough=0.9):
    m = principled("ground", color, rough)
    t = m.node_tree
    nz = t.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = 9, 6
    rp = t.nodes.new("ShaderNodeValToRGB")
    rp.color_ramp.elements[0].position, rp.color_ramp.elements[1].position = 0.35, 0.65
    rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = srgb(color), srgb(color2)
    t.links.new(nz.outputs[0], rp.inputs[0]); t.links.new(rp.outputs[0], t.nodes["Principled BSDF"].inputs["Base Color"])
    bpy.ops.mesh.primitive_plane_add(size=1.6, location=(0, 0, -DEEP))
    bpy.context.object.data.materials.append(m)


# ---------------------------------------------------------------- 네 가지 세계 (z = 0이 수지 표면)
def meadow(r):
    ground("#16240c", "#2c4416")
    g = [blades(f"g{i}", a, b, 10, 0.17, i) for i, (a, b) in enumerate((("#2f5a18", "#8fc046"), ("#3f6d1c", "#b4d860"), ("#24501c", "#6da83c")))]
    c = [clover("cl3", "#2f7a2c", "#5fae48"), clover("cl4", "#358530", "#74bd52", 0.032, 4)]
    daisy = flower("daisy", 15, 0.050, 0.013, "#e0609c", "#ffa6cd", "#f3b61f", 0.34, 1, 0.12)
    butter = flower("butter", 5, 0.036, 0.034, "#e0a400", "#ffd92e", "#c88a00", 0.26, 1, 0.45, cup=0.35)
    blue = flower("speed", 4, 0.026, 0.024, "#e8f0ff", "#5a86f0", "#ffffff", 0.18, 1, 0.2)
    for i, (x, y) in enumerate(spread(r, 210, 0.052)):
        put(r.choice(g), x, y, -DEEP + r.uniform(0, 0.05), r.uniform(0.8, 1.25), r.uniform(0, 6.28))
    for x, y in spread(r, 46, 0.075):
        put(r.choice(c), x, y, -r.uniform(0.13, 0.22), r.uniform(0.85, 1.35), r.uniform(0, 6.28), r.uniform(0, 0.35), r.uniform(0, 6.28))
    for x, y in spread(r, 26, 0.12):
        if not clear(x, y, 0.125):
            continue
        # 데이지는 흰 눈과 헷갈리지 않게 분홍으로, 가장자리에만 작게 핀다
        rim = max(abs(x), abs(y)) > 0.27
        put(r.choice((daisy, butter, butter, blue) if rim else (butter, blue)), x, y, -r.uniform(0.07, 0.14), r.uniform(0.75, 1.0), r.uniform(0, 6.28), r.uniform(0, 0.4), r.uniform(0, 6.28))
    if LV > 1:  # 양귀비와 해바라기가 풀밭을 뒤덮는다
        big = [flower("poppy", 5, 0.075, 0.085, "#b01818", "#ff4a30", "#1c1410", 0.22, 1, 0.35, cup=0.4, bend=0.05), flower("sunf", 16, 0.078, 0.022, "#f08a00", "#ffd21e", "#5a2c0c", 0.42, 2, 0.12)]
        for i, (x, y) in enumerate(spread(r, 26, 0.125, 0.42)):
            if max(abs(x), abs(y)) > 0.235 and clear(x, y, 0.135):
                put(big[i % 3 == 0], x, y, -r.uniform(0.05, 0.09), r.uniform(0.85, 1.1), r.uniform(0, 6.28), r.uniform(0, 0.3), r.uniform(0, 6.28))
    if LV > 2:  # 해바라기와 푸른 수레국화가 풀밭을 빙 둘러 활짝 핀다. 가운데는 풀로 비워 눈이 쉰다
        rich = [flower("sunb", 18, 0.112, 0.028, "#f28c00", "#ffdc2a", "#4a220a", 0.42, 2, 0.12), flower("corn", 14, 0.074, 0.028, "#1f49e0", "#6fb0ff", "#1a1a5a", 0.24, 2, 0.30, notch=0.25)]
        for i, (x, y) in enumerate(spread(r, 60, 0.105, 0.42)):
            if max(abs(x), abs(y)) > 0.262 and clear(x, y, 0.135):
                put(rich[i % 2], x, y, -r.uniform(0.02, 0.05), r.uniform(0.95, 1.1), r.uniform(0, 6.28), r.uniform(0, 0.2), r.uniform(0, 6.28))


def bloom(r):
    """꽃 화환: 가장자리는 꽃이 두르고 가운데는 그늘진 잎으로 비워 눈이 쉰다. 색은 분홍·다홍·노랑 세 가지에 보라 잔꽃"""
    ground("#0d1a0a", "#1a3012")
    g = [blades("g", "#1c3f14", "#4f7f30", 8, 0.14, 3), clover("cl", "#1b4a1e", "#3c7d38"), clover("cl2", "#24582a", "#4f9146", 0.040, 4)]
    big = [flower("cosmos", 8, 0.074, 0.038, "#e0559a", "#ffb6d6", "#f0b31e", 0.2, 1, 0.12, notch=0.12), flower("poppy", 5, 0.075, 0.085, "#a3161a", "#f8523a", "#1c1410", 0.22, 1, 0.35, cup=0.4, bend=0.05), flower("mari", 13, 0.050, 0.025, "#e58a10", "#ffd24a", "#b86a08", 0.24, 3, 0.25)]
    pool = [big[0], big[0], big[0], big[1], big[1], big[2]]
    if LV > 1:  # 2단계는 금빛 백합이 화환의 주인공이 된다. 흰 꽃은 흰 눈과 헷갈려 쓰지 않는다
        lily = flower("lily", 6, 0.112, 0.056, "#ff6a00", "#ffc81e", "#8a2a04", 0.12, 1, 0.30, cup=0.25, tip=0.8)
        pool = [lily, lily, lily, big[2], big[0]]
    if LV > 2:  # 3단계는 보랏빛 겹작약
        peony = [flower(f"peo{i}", 11, 0.100, 0.064, a, b, "#ffd24a", 0.16, 4, 0.55, notch=0.15, cup=0.5) for i, (a, b) in enumerate((("#7a1fe0", "#cf90ff"), ("#5226c8", "#a99bff"), ("#d01668", "#ff7fb8")))]
        pool = [peony[0], peony[0], peony[1], peony[2], lily]
    lila = flower("lila", 6, 0.030, 0.020, "#8a5bd6", "#c9a6ff", "#ffe48a", 0.18, 1, 0.3)
    for x, y in spread(r, 130, 0.07):
        put(g[0], x, y, -DEEP + r.uniform(0, 0.06), r.uniform(0.8, 1.2), r.uniform(0, 6.28))
    for x, y in spread(r, 110, 0.062):
        put(r.choice(g[1:]), x, y, -r.uniform(0.17, 0.26), r.uniform(0.9, 1.4), r.uniform(0, 6.28), r.uniform(0, 0.4), r.uniform(0, 6.28))
    for x, y in spread(r, 240, (0.080, 0.104, 0.122)[LV - 1], 0.46):
        grow = (1.0, 1.32, 1.55)[LV - 1]  # 단계마다 꽃송이가 커진다
        if max(abs(x), abs(y)) > 0.262 + r.uniform(-0.02, 0.03) and clear(x, y, 0.110 + 0.045 * (grow - 1)):
            put(r.choice(pool), x, y, -r.uniform(0.05, 0.13) / grow, grow * r.uniform(0.85, 1.15), r.uniform(0, 6.28), r.uniform(0, 0.45 / grow), r.uniform(0, 6.28))
    for x, y in spread(r, 34, 0.10, 0.34):
        if clear(x, y, 0.115):
            put(lila, x, y, -r.uniform(0.12, 0.18), r.uniform(0.75, 1.1), r.uniform(0, 6.28), r.uniform(0, 0.4), r.uniform(0, 6.28))
    if LV == 3:  # 푸른 나비가 빈자리에 내려앉는다
        wing = butterfly("morpho", 0.092)
        for i, (x, y) in enumerate(FREE[HOLES_OF]):
            put(wing, x * ZOOM["flower"], y * ZOOM["flower"], 0.0, 0.75 if HOLES_OF == 6 else 1.25, 0.5 + 1.9 * i + r.uniform(-0.3, 0.3), 0.12, r.uniform(0, 6.28))


def butterfly(name, L):
    """모르포나비: 앞날개와 뒷날개 두 쌍, 검은 테두리는 조금 큰 날개를 밑에 깔아 만든다"""
    parts = []
    for side in (1, -1):
        for turn, q, w in ((0.62, 1.0, 0.74), (-0.72, 0.74, 0.70)):
            for k, grow in enumerate((1.0, 0.80)):
                vs, fs = leaf_mesh("w", L * q * grow, L * w * grow, 0.05, 0.10, 0.25, n=8, base=0.25)
                a = turn if side > 0 else math.pi - turn
                parts.append((vs, fs, (a, -0.22), (0.004 * side, 0, 0.006 + 0.003 * k), k))
    vs, fs = dome(L * 0.10, L * 0.10, 8, 3)
    parts.append(([(x, y * 3.4, z) for x, y, z in vs], fs, (0, 0), (0, 0, 0.008), 0))
    return merge(name, parts, [principled(name + "k", "#0a0f24", 0.4), tissue(name + "b", "#1236d8", "#35d3ff", 0.3, 0.1, L)])


def sakura(r):
    """벚꽃: 짙은 분홍 물 위로 가지 하나가 뻗고 흰 꽃송이가 가지를 따라 핀다. 송이는 작은 크기에서도 다섯 꽃잎이 보이게 크다.
    1단계는 한 귀에 핀 송이, 2단계는 가지가 두 변으로 뻗고, 3단계는 맞은편에서도 가지가 자란다"""
    ground("#ea6f9a", "#f79ab8", 0.7)
    bl = [flower(f"sk{i}", 5, 0.092, 0.084, a, b, "#d8386c", 0.15, 1, 0.20, notch=0.20, cup=0.18, tip=0.25, seed=i) for i, (a, b) in enumerate((("#ffa3c0", "#fff6f8"), ("#ffb7cd", "#ffffff"), ("#ff93b5", "#ffeef3")))]
    st = principled("st", "#fff1c4", 0.4)
    petal = merge("petal", [(*leaf_mesh("p", 0.075, 0.062, 0.2, 0.3, 0.2, 0.18), (0, 0), (0, 0, 0), 0)], [tissue("pt", "#ffc4d5", "#fff4f7", k=0.08)])
    leaf = merge("leaf", [(*leaf_mesh("p", 0.10, 0.040, 0.2, 0.3, 0.8), (0, 0), (0, 0, 0), 0)], [tissue("lf", "#7c9a3a", "#c9dc74", k=0.1)])
    bark = principled("bark", "#4a231d", 0.7, wear=0.1)
    # 가지: 빈 모서리(눈이 가장 먼 곳)를 끼고 돈다
    sx, sy = max(((i, j) for i in (-1, 1) for j in (-1, 1)), key=lambda q: min(((q[0] * 0.3 - a) ** 2 + (q[1] * 0.3 - b) ** 2 for a, b in HOLES), default=1) + r.uniform(0, 0.01))
    def branch(way, w):
        cu = bpy.data.curves.new("br", "CURVE")
        cu.dimensions, cu.bevel_depth, cu.bevel_resolution = "3D", w, 4
        sp = cu.splines.new("POLY")
        sp.points.add(len(way) - 1)
        for i, (x, y) in enumerate(way):
            sp.points[i].co, sp.points[i].radius = (x, y, -0.15, 1), (1.3 - 0.85 * i / (len(way) - 1)) * r.uniform(0.9, 1.1)
        link(bpy.data.objects.new("br", cu), bark)
    spots = []
    for k, (sx, sy) in enumerate([(sx, sy), (-sx, -sy)][: 2 if LV == 3 else 1]):
        far = 0.10 if LV == 1 else 0.80  # 귀에서 변을 따라 뻗는 길이
        for ax in (0, 1):
            way = []
            for i in range(24):
                t = i / 23
                a, b = 0.40 - (0.20 + far * 0.72) * t, 0.318 + 0.020 * math.sin(t * 7 + ax * 2 + k)
                way.append((sx * a, sy * b) if ax == 0 else (sx * b, sy * a))
            branch(way, 0.017)
            for t in ((0.72,) if LV == 1 else (0.42, 0.66, 0.92)):
                x, y = way[int(t * 23)]
                spots.append((x, y, (0.95 if LV == 1 else 1.15 - 0.30 * t) * (0.86 if k else 1), t))
        spots.insert(0, (sx * 0.268, sy * 0.268, 1.45, 0))
    for x, y in spread(r, 9 + 3 * LV, 0.15):
        if clear(x, y, 0.12):
            put(petal, x, y, -r.uniform(0.2, 0.31), r.uniform(0.6, 0.95), r.uniform(0, 6.28), r.uniform(0, 0.8), r.uniform(0, 6.28))
    done = []
    for x, y, s, t in spots:
        near = min(HOLES, key=lambda h: (x - h[0]) ** 2 + (y - h[1]) ** 2)
        gap = math.hypot(x - near[0], y - near[1])
        s = min(s, (gap - 0.082) / 0.092)  # 꽃잎 끝이 눈에 닿지 않는 크기
        if s < 0.5 or any((x - a) ** 2 + (y - b) ** 2 < (0.075 * (s + q)) ** 2 for a, b, q in done):
            continue
        done.append((x, y, s))
        z, rz, tl, d = -0.09, r.uniform(0, 6.28), r.uniform(0, 0.30), r.uniform(0, 6.28)
        put(r.choice(bl), x, y, z, s, rz, tl, d)
        put(leaf, x + 0.075 * s * math.cos(rz), y + 0.075 * s * math.sin(rz), -0.17, 0.95, rz, 0.2, d)
        for i in range(9):
            a = 2 * math.pi * i / 9 + rz
            L = 0.028 * s * (1 if i % 2 else 0.7)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=5, radius=0.0046 * s, location=(x + L * math.cos(a), y + L * math.sin(a), z + 0.028 * s))
            bpy.context.object.data.materials.append(st)


WORLDS = dict(meadow=meadow, flower=bloom, sakura=sakura)
SKY = dict(meadow=("#e6eeff", 1.25, 46), flower=("#f2f4ff", 1.75, 58), sakura=("#fff4f0", 2.3, 34))
ZOOM = dict(meadow=0.72, flower=0.80, sakura=0.80)  # 손톱만 한 주사위에서도 꽃 하나하나가 읽히는 크기


def shoot(name, k, n, samples, tmp):
    reset(samples, (n * 2, n * 2), False, look="AgX - Punchy", exposure=0.35, bounces=5, seed=k + 1)
    kind = name.partition("-")[0]
    c, e, p = SKY[kind]
    world(c, e)
    from face import FACES, PIPS
    global HOLES_OF
    HOLES_OF = FACES[k][0]
    HOLES[:] = [((px / 100 - 0.5) * ZOOM[kind], (0.5 - py / 100) * ZOOM[kind]) for px, py in PIPS[FACES[k][0]]]
    WORLDS[kind](random.Random(f"{kind}{k}"))
    d = bpy.data.cameras.new("cam")
    d.type, d.ortho_scale, d.clip_start, d.clip_end = "ORTHO", ZOOM[kind], 0.1, 5
    cam = bpy.data.objects.new("cam", d)
    S().collection.objects.link(cam)
    cam.location = (0, 0, 2)
    S().camera = cam
    sun = bpy.data.lights.new("sun", "AREA")
    sun.size, sun.energy, sun.color = 0.5, p, srgb("#fff1d8")[:3]
    o = bpy.data.objects.new("sun", sun)
    S().collection.objects.link(o)
    o.location = (-1.1, 1.3, 1.5)
    o.rotation_euler = (Vector((0, 0, -0.2)) - o.location).to_track_quat("-Z", "Y").to_euler()
    render(f"{tmp}/{k}.png")
    # 깊이: 같은 장면을 높이만 내보내는 재질로 다시 찍는다
    m = bpy.data.materials.new("z")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    ge, sx, mr, em, out = (t.nodes.new("ShaderNode" + q) for q in ("NewGeometry", "SeparateXYZ", "MapRange", "Emission", "OutputMaterial"))
    mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = -DEEP, 0
    t.links.new(ge.outputs["Position"], sx.inputs[0]); t.links.new(sx.outputs[2], mr.inputs[0]); t.links.new(mr.outputs[0], em.inputs["Color"]); t.links.new(em.outputs[0], out.inputs[0])
    S().view_layers[0].material_override = m
    S().view_settings.view_transform, S().view_settings.look, S().view_settings.exposure = "Raw", "None", 0
    S().cycles.samples, S().cycles.use_denoising = 8, False
    render(f"{tmp}/{k}z.png")


def blush(a):
    """벚꽃 색 보정: 톤 매핑이 씻어 낸 분홍 물은 짙게, 꽃잎은 희게 갈라 작은 크기에서도 꽃이 먼저 보이게 한다"""
    mx, mn = a.max(-1), a.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    ramp01 = lambda x, lo, hi: np.clip((x - lo) / (hi - lo), 0, 1)
    pink = (ramp01(sat, 0.08, 0.20) * ramp01(a[..., 0] - a[..., 1], 0, 0.20) * ramp01(mx, 0.45, 0.65) * (a[..., 2] > a[..., 1] - 0.02) * 0.85)[..., None]
    pale = (ramp01(-sat, -0.14, -0.04) * ramp01(mx, 0.50, 0.65))[..., None]
    a = a * (1 - pink) + np.stack([a[..., 0] ** 1.2, a[..., 1] ** 2.4, a[..., 2] ** 1.8], -1) * pink
    return a * (1 - pale) + np.clip(a * 1.22 - 0.02, 0, 1) * pale


def pack(name, n, tmp):
    from face import Cell, PIP as PR, step
    C, Sf, A = [], [], []
    lin = lambda a: np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    for k in range(6):
        s = Cell(k, n)
        im = Image.open(f"{tmp}/{k}.png").convert("RGB").resize((n, n), Image.LANCZOS)
        c = np.asarray(im, np.float32) / 255
        c = lin(blush(c) if name.startswith("sakura") else c)
        z = np.asarray(Image.open(f"{tmp}/{k}z.png").convert("L").resize((n, n), Image.BOX), np.float32) / 255
        # 눈: 수지 표면에 얹은 테와 흰(또는 진홍) 법랑. 둘레를 어둡게 눌러 어떤 꽃 위에서도 읽힌다
        if name.startswith("sakura"):
            c = c * (1 + 0.35 * np.exp(-(((s.rho - PR) / 0.030) ** 2)) * (s.rho > PR))[..., None]
        else:
            c = c * (1 - 0.86 * step(0.075, 0.014, s.rho - PR) * (s.rho > PR - 0.02))[..., None]
        C.append(np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055))
        Sf.append(np.dstack([z, z * 0, z * 0]))
    at = lambda L: (np.clip(np.vstack([np.hstack(L[:3]), np.hstack(L[3:])]), 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(at(C)).save(f"{OUT}/{name}.c.webp", quality=82, method=6)
    Image.fromarray(at(Sf)).save(f"{OUT}/{name}.s.webp", quality=70, method=6)
    print(name, [os.path.getsize(f"{OUT}/{name}.{q}.webp") // 1024 for q in "cs"], flush=True)


if __name__ == "__main__":
    n, samples = int(sys.argv[2]) if len(sys.argv) > 2 else 320, int(sys.argv[3]) if len(sys.argv) > 3 else 48
    for name in WORLDS if sys.argv[1] == "all" else sys.argv[1].split(","):
        LV = int(name.partition("-")[2] or 1)
        tmp = os.environ.get("KEEP") or tempfile.mkdtemp()
        os.makedirs(tmp + "/" + name, exist_ok=True)
        for k in range(6):
            if not os.environ.get("PACK_ONLY"):  # KEEP에 남은 장면으로 다시 묶기만 한다
                shoot(name, k, n, samples, tmp + "/" + name)
        pack(name, n, tmp + "/" + name)
