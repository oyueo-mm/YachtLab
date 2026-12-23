"""프로필 장식: 이모지 글자 대신 입체 메달. 테두리(금속), 칠보 바닥, 튀어나온 장식 세 겹이 한 빛(왼쪽 위)을 받는다.
사용: python medals.py <이름|all> <출력 폴더> <샘플> <해상도>
이름: star crown planet wave flame snowflake crystal golden_die cat dog panda fox blossom clover moon alien"""
import math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../lib"))
from yl3d import *

FACE = (math.pi / 2, 0, 0)  # 눕혀 만든 도형을 보는 사람 쪽으로 세운다
TAU = 2 * math.pi


def disc(profile, mat, z=0.0, angle=40, steps=128):
    """profile = [(반지름, 앞으로 나온 높이)]"""
    o = lathe(profile, (0, 0, z), mat, steps=steps, angle=angle)
    o.rotation_euler = FACE
    return o


def shape(pts, mat, depth=0.08, bev=0.05, z=0.0, smooth_pts=False, seg=6, holes=(), pos=(0, 0)):
    """닫힌 윤곽을 앞으로 돋운다. bev가 크면 볼록한 쿠션처럼 된다"""
    cu = bpy.data.curves.new("shape", "CURVE")
    cu.dimensions, cu.fill_mode, cu.extrude, cu.bevel_depth, cu.bevel_resolution, cu.offset = "2D", "BOTH", depth, bev, seg, -bev
    cu.resolution_u = 10
    for ring in (pts, *holes):
        if smooth_pts:
            sp = cu.splines.new("BEZIER")
            sp.bezier_points.add(len(ring) - 1)
            for b, p in zip(sp.bezier_points, ring):
                b.co = (p[0], p[1], 0)
                sharp = len(p) > 2
                b.handle_left_type = b.handle_right_type = "VECTOR" if sharp else "AUTO"
        else:
            sp = cu.splines.new("POLY")
            sp.points.add(len(ring) - 1)
            for b, p in zip(sp.points, ring):
                b.co = (p[0], p[1], 0, 1)
        sp.use_cyclic_u = True
    o = link(bpy.data.objects.new("shape", cu), mat)
    o.location, o.rotation_euler = V(pos[0], pos[1], z), FACE
    return o


def spline(pts, n=14):
    """점을 지나는 부드러운 닫힌 곡선(Catmull-Rom). 세 번째 값이 있는 점은 뾰족하게 남긴다"""
    out, N = [], len(pts)
    for i in range(N):
        a, b, c, d = (pts[(i + k) % N] for k in (-1, 0, 1, 2))
        m0 = (0, 0) if len(b) > 2 else ((c[0] - a[0]) / 2, (c[1] - a[1]) / 2)
        m1 = (0, 0) if len(c) > 2 else ((d[0] - b[0]) / 2, (d[1] - b[1]) / 2)
        for j in range(n):
            t = j / n
            h = (2 * t**3 - 3 * t * t + 1, t**3 - 2 * t * t + t, 3 * t * t - 2 * t**3, t**3 - t * t)
            out.append(tuple(h[0] * b[k] + h[1] * m0[k] + h[2] * c[k] + h[3] * m1[k] for k in (0, 1)))
    return out


def puff(pts, mat, high, width, z, res=420):
    """윤곽을 안쪽 거리만큼 부풀린 쿠션. 뾰족한 끝도 매듭 없이 얇아진다"""
    im = Image.new("L", (res * 4, res * 4))
    ImageDraw.Draw(im).polygon([((x + 1) * res * 2, (1 - y) * res * 2) for x, y in pts], fill=255)
    a = np.asarray(im.resize((res, res), Image.BOX), float) / 255
    d = np.clip(distance_transform_edt(a > 0.5) * 2 / res / width, 0, 1)
    h = gaussian_filter(high * np.sqrt(1 - (1 - d) ** 2), 1.6)
    on = a > 0.02
    idx = -np.ones((res, res), int)
    yy, xx = np.nonzero(on)
    idx[yy, xx] = np.arange(len(yy))
    co = [tuple(V(2 * (x + 0.5) / res - 1, 1 - 2 * (y + 0.5) / res, z + h[y, x])) for y, x in zip(yy, xx)]
    q = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new("puff")
    me.from_pydata(co, [], q[(q >= 0).all(1)].tolist())
    o = link(bpy.data.objects.new("puff", me), mat)
    for f in me.polygons:
        f.use_smooth = True
    m = o.modifiers.new("t", "SOLIDIFY")
    m.thickness, m.offset = 0.05, -1
    return o


def ball(r, pos, mat, squash=(1, 1, 1), seg=48):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=seg, ring_count=seg // 2, location=V(*pos))
    o = bpy.context.object
    o.scale = (squash[0], squash[2], squash[1])
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def rod(a, b, r, mat, r2=None):
    a, b = V(*a), V(*b)
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=r, radius2=r if r2 is None else r2, depth=(b - a).length, location=(a + b) / 2)
    o = bpy.context.object
    o.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()
    o.data.materials.append(mat)
    bevel(o, r * 0.25, 2)
    return o


def ring_pts(n, r0, r1, turn=0.0):
    return [((r1 if i % 2 else r0) * math.sin(turn + math.pi * i / n), (r1 if i % 2 else r0) * math.cos(turn + math.pi * i / n)) for i in range(2 * n)]


# ---------------------------------------------------------------- 재질
gold = lambda n="gold", c="#ffbd45", r=0.24: principled(n, c, r, 1.0, wear=0.07)
silver = lambda: principled("silver", "#e6ebf2", 0.22, 1.0, wear=0.07)
enamel = lambda n, c, **k: principled(n, c, 0.35, coat=1.0, coat_rough=0.03, **k)


def grad_enamel(name, inner, outer, r=0.95):
    """가운데가 밝은 칠보. 색은 앞에서 본 반지름을 따른다"""
    m, t, b = _mat_of(name)
    tc, sep, ln = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeVectorMath"), t.nodes.new("ShaderNodeMapRange")
    sep.operation = "LENGTH"
    ln.inputs["From Max"].default_value = r
    t.links.new(tc.outputs["Object"], sep.inputs[0])
    t.links.new(sep.outputs["Value"], ln.inputs[0])
    e = t.nodes.new("ShaderNodeValToRGB")
    e.color_ramp.elements[0].color, e.color_ramp.elements[1].color = srgb(inner), srgb(outer)
    t.links.new(ln.outputs[0], e.inputs[0])
    t.links.new(e.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.55  # 바닥은 반사를 죽여야 앞의 장식이 또렷하다
    b.inputs["Specular IOR Level"].default_value = 0.25
    return m


def _mat_of(name):
    m = principled(name, "#ffffff")
    return m, m.node_tree, m.node_tree.nodes["Principled BSDF"]


# ---------------------------------------------------------------- 테두리
def base(rim, inner, outer, kind="plain", accent=None):
    """바깥 반지름 1.0. 모두 같은 크기라 화면에 나란히 놓아도 줄이 맞는다"""
    disc(round_profile([(0, -0.02), (0.80, 0.0), (0.84, -0.1)], 0.02), grad_enamel("dish", inner, outer))
    disc(round_profile([(0.80, -0.12), (0.80, 0.07), (0.86, 0.12), (0.92, 0.10), (0.99, 0.0), (0.97, -0.14)], 0.03, 6), rim)
    if kind == "bead":
        for i in range(24):
            a = TAU * i / 24
            ball(0.032, (0.885 * math.sin(a), 0.885 * math.cos(a), 0.125), accent or rim, seg=16)
    if kind == "stud":
        for i in range(8):
            a = TAU * (i + 0.5) / 8
            o = ball(0.05, (0.89 * math.sin(a), 0.89 * math.cos(a), 0.12), accent, seg=24)
    if kind == "laurel":
        for s in (-1, 1):
            for i in range(9):
                a = s * (0.35 + 0.29 * i)
                x, y = 0.93 * math.sin(a), -0.93 * math.cos(a)
                tx, ty = s * math.cos(a * s), math.sin(a * s)  # 테두리를 따라 위로 가는 방향
                tx, ty = tx + 0.35 * x, ty + 0.35 * y
                ball(0.125, (x, y, 0.11), rim, (0.46, 1.0, 0.36), 24).rotation_euler = (0, math.atan2(tx, ty), 0)


# ---------------------------------------------------------------- 장식
def star():
    base(silver(), "#3f7cf5", "#0f1f66")
    puff(ring_pts(5, 0.70, 0.36), gold(r=0.24), 0.2, 0.24, 0.12)


def crown():
    base(gold("rim", "#ffa92e"), "#b3224f", "#3a0820", "bead")
    g = gold()
    w, y0 = 0.52, -0.34
    pts = [(-w, y0), (w, y0), (w + 0.09, 0.22), (0.29, -0.02), (0, 0.42), (-0.29, -0.02), (-w - 0.09, 0.22)]
    puff(pts, g, 0.15, 0.12, 0.10)
    box((1.14, 0.17, 0.3), (0, y0 + 0.03, 0.17), g, 0.05)
    for x, y in ((-w - 0.09, 0.27), (0, 0.48), (w + 0.09, 0.27)):
        ball(0.095, (x, y, 0.17), principled("pearl", "#fff1dc", 0.2, coat=1), seg=32)
    for x, c in ((-0.34, "#2f7cf0"), (0, "#ea2540"), (0.34, "#2f7cf0")):
        ball(0.075, (x, y0 + 0.03, 0.32), principled("gem" + c, c, 0.05, coat=1), (1.15, 0.85, 0.6), 24)


def planet():
    base(principled("rim", "#8a78e8", 0.22, 1.0, wear=0.06), "#3a24a0", "#080527")
    m, t, b = _mat_of("gas")
    tc, wv, nz = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeTexWave"), t.nodes.new("ShaderNodeValToRGB")
    wv.bands_direction, wv.inputs["Scale"].default_value, wv.inputs["Distortion"].default_value, wv.inputs["Detail"].default_value = "Z", 1.5, 1.6, 3
    t.links.new(tc.outputs["Object"], wv.inputs["Vector"])
    t.links.new(wv.outputs["Color"], nz.inputs[0])
    e = nz.color_ramp.elements
    e[0].color, e[1].color = srgb("#d8743a"), srgb("#ffe2ae")
    x = e.new(0.5); x.color = srgb("#f2a65a")
    t.links.new(nz.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value = 0.5, 0.5
    p = ball(0.43, (0, 0, 0.42), m, seg=96)
    tilt = (math.radians(24), math.radians(-20), 0)
    p.rotation_euler = tilt
    for r0, r1, c in ((0.54, 0.64, "#f8d9a6"), (0.66, 0.78, "#c99be8")):
        o = lathe(round_profile([(r0, -0.012), (r1, -0.012), (r1, 0.012), (r0, 0.012), (r0, -0.012)], 0.008), (0, 0, 0.42), principled("ring" + c, c, 0.3, 0.35, coat=0.6))
        o.rotation_euler = tilt
    r = random.Random(4)
    for x, y, s in ((-0.5, 0.42, 0.035), (0.5, -0.45, 0.03), (0.28, 0.6, 0.024), (-0.35, -0.58, 0.026), (-0.66, -0.08, 0.02), (0.64, 0.2, 0.02)):
        shape(ring_pts(4, s * 2.4, s * 0.7), emissive("s", "#fff3cf", 4), 0.005, 0.002, 0.03, pos=(x, y))


def wave():
    base(principled("rim", "#3f8fd8", 0.22, 1.0, wear=0.06), "#ffd9a8", "#f08a6a")
    disc(round_profile([(0, 0.05), (0.2, 0.03), (0.22, 0)], 0.02), emissive("sun", "#ffe9b8", 1.6)).location = V(0.3, 0.32, 0.02)
    def sea(y, k, ph):
        a = math.asin(-y / 0.785)
        w = 0.785 * math.cos(a)
        return [(-w + 2 * w * i / 40, y + k * math.sin(i * 0.55 + ph) * math.sin(math.pi * i / 40)) for i in range(41)] + [(0.785 * math.cos(t), -0.785 * math.sin(t)) for t in (a + (math.pi - 2 * a) * i / 30 for i in range(1, 30))]
    puff(sea(-0.12, 0.03, 0), enamel("d1", "#1c4f9c"), 0.05, 0.08, 0.05)
    # 말려드는 큰 물결: 바깥 윤곽이 오른쪽으로 넘어와 안쪽으로 감긴다
    big = [(-0.76, -0.2), (-0.62, 0.18), (-0.36, 0.45), (-0.02, 0.54), (0.26, 0.42), (0.40, 0.18), (0.36, 0.0, 1), (0.24, 0.13), (0.06, 0.2), (-0.12, 0.12), (-0.18, -0.06), (-0.08, -0.26), (0.16, -0.4), (0.5, -0.42), (0.6, -0.5), (0.3, -0.72), (-0.1, -0.78), (-0.5, -0.6)]
    puff(spline(big), enamel("w1", "#1f6fd8"), 0.16, 0.2, 0.12)
    inner = [(-0.62, -0.18), (-0.5, 0.12), (-0.28, 0.33), (0.0, 0.4), (0.2, 0.3), (0.27, 0.19), (0.06, 0.28), (-0.16, 0.2), (-0.28, -0.02), (-0.2, -0.3), (0.06, -0.5), (-0.2, -0.52), (-0.46, -0.42)]
    puff(spline(inner), enamel("w2", "#5fc0f7"), 0.08, 0.12, 0.23)
    foam = principled("foam", "#ffffff", 0.5, sss=0.4, coat=0.3)
    r = random.Random(2)
    for i in range(30):
        a = i / 29
        x, y = bez2(((-0.50, 0.38), (-0.1, 0.72), (0.42, 0.52), (0.39, 0.03)), a)
        ball(0.045 + 0.05 * r.random() + 0.02 * a * (1 - a) * 4, (x + 0.02 * r.random(), y + 0.03 * r.random(), 0.2 + 0.08 * r.random()), foam, seg=24)
    puff(sea(-0.44, 0.06, 2.2), enamel("d2", "#2a8be6"), 0.12, 0.2, 0.27)


def bez2(p, t):
    k = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3)
    return tuple(sum(a * q[i] for a, q in zip(k, p)) for i in (0, 1))


FIRE = [(0.0, 0.70, 1), (0.10, 0.44), (0.32, 0.22), (0.40, 0.02), (0.52, 0.16, 1), (0.56, -0.14), (0.46, -0.44), (0.2, -0.62), (-0.08, -0.64), (-0.38, -0.5), (-0.53, -0.2), (-0.45, 0.08), (-0.34, 0.3, 1), (-0.24, 0.12), (-0.12, 0.3), (-0.06, 0.5)]


def flame():
    base(gold("rim", "#ff9430"), "#3550b8", "#101a4c", "stud", principled("ruby", "#ff4a1c", 0.08, coat=1, emit="#ff3a08", emit_strength=0.5))
    for k, y, z, c, e, s in ((1.0, 0.02, 0.14, "#f0360e", "#ff2a00", 0.55), (0.70, -0.13, 0.26, "#ff8a14", "#ff7a00", 0.9), (0.40, -0.28, 0.36, "#ffe27a", "#ffd24a", 1.6)):
        puff(spline([(p[0] * k, p[1] * k + y, *p[2:]) for p in FIRE]), principled("f" + c, c, 0.2, coat=1, sss=0.3, emit=e, emit_strength=s), 0.16 * k, 0.26 * k, z)


def snowflake():
    base(principled("rim", "#cfe6f6", 0.18, 1.0, wear=0.05), "#4db4ff", "#0f419e")
    ice = principled("ice", "#f3fbff", 0.12, coat=1, sss=0.5, emit="#9fd8ff", emit_strength=0.25)
    for i in range(6):
        a = TAU * i / 6
        at = lambda r, o=0.0, z=0.17: (r * math.sin(a) + o * math.cos(a), r * math.cos(a) - o * math.sin(a), z)
        rod(at(0.0), at(0.66), 0.058, ice, 0.035)
        for r, l in ((0.24, 0.13), (0.40, 0.19), (0.54, 0.11)):
            for s in (-1, 1):
                rod(at(r), at(r + l * 0.72, s * l), 0.038, ice, 0.022)
    shape(ring_pts(6, 0.17, 0.147, math.pi / 12), ice, 0.05, 0.03, 0.2)


def crystal():
    base(silver(), "#4a2fa8", "#100a30", "stud", principled("op", "#c9b8ff", 0.05, coat=1, emit="#a48cff", emit_strength=0.4))
    def gem(x, y, z, r, h, turn, tilt, c, e):
        me = bpy.data.meshes.new("gem")
        bm = bmesh.new()
        lo, hi = -h * 0.28, h * 0.34
        a = [bm.verts.new((r * 0.8 * math.cos(TAU * i / 6), r * 0.8 * math.sin(TAU * i / 6), lo)) for i in range(6)]
        b = [bm.verts.new((r * math.cos(TAU * i / 6), r * math.sin(TAU * i / 6), hi)) for i in range(6)]
        t, d = bm.verts.new((0, 0, h * 0.62)), bm.verts.new((0, 0, -h * 0.5))
        for i in range(6):
            j = (i + 1) % 6
            bm.faces.new((a[i], a[j], b[j], b[i])); bm.faces.new((b[i], b[j], t)); bm.faces.new((a[j], a[i], d))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        m, nt, bs = _mat_of("cr" + c)
        # 보는 방향에 따라 두 색 사이를 오가는 결정
        lw, rp = nt.nodes.new("ShaderNodeLayerWeight"), nt.nodes.new("ShaderNodeValToRGB")
        lw.inputs[0].default_value = 0.6
        rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = srgb(c), srgb(e)
        nt.links.new(lw.outputs["Facing"], rp.inputs[0])
        nt.links.new(rp.outputs[0], bs.inputs["Base Color"]); nt.links.new(rp.outputs[0], bs.inputs["Emission Color"])
        bs.inputs["Emission Strength"].default_value, bs.inputs["Roughness"].default_value, bs.inputs["Coat Weight"].default_value, bs.inputs["Metallic"].default_value = 0.22, 0.08, 1, 0.25
        o = link(bpy.data.objects.new("gem", me), m)
        o.location, o.rotation_euler = V(x, y, z), (math.radians(-8), math.radians(tilt), turn)
        bevel(o, 0.012, 2)
    gem(-0.34, -0.1, 0.18, 0.17, 0.72, 0.3, -26, "#12a8ff", "#5a34ff")
    gem(0.36, -0.12, 0.18, 0.17, 0.66, 0.7, 28, "#ff4ac4", "#6a3cff")
    gem(0.0, 0.05, 0.3, 0.25, 1.12, 0.26, 3, "#58d8ff", "#9a3cff")
    gem(-0.14, -0.36, 0.42, 0.11, 0.42, 0.1, -12, "#ff9ae4", "#3a9cff")
    gem(0.19, -0.38, 0.40, 0.10, 0.36, 0.5, 14, "#7cffe2", "#8a4cff")


def golden_die():
    base(gold("rim", "#ffae33"), "#1a9c86", "#053a3c", "laurel")
    g, d = gold("die", "#ffc447"), principled("pip", "#3a1206", 0.25, coat=1)
    e = bpy.data.objects.new("e", None)
    S().collection.objects.link(e)
    parts = [box((0.74, 0.74, 0.74), (0, 0, 0), g, 0.12, 8)]
    q = 0.19
    five, two, three = [(0, 0), (-q, -q), (q, q), (-q, q), (q, -q)], [(-q, q), (q, -q)], [(0, 0), (-q, q), (q, -q)]
    for u, v in five:
        parts.append(ball(0.074, (u, v, 0.352), d, (1, 1, 0.42), 24))
    for u, v in three:
        parts.append(ball(0.074, (0.352, u, v), d, (0.42, 1, 1), 24))
    for u, v in two:
        parts.append(ball(0.074, (u, 0.352, v), d, (1, 0.42, 1), 24))
    for p in parts:
        p.parent = e
    e.scale = (1.12,) * 3
    e.location, e.rotation_euler = V(0, 0, 0.5), (math.radians(24), 0, math.radians(-32))
    # 앞면은 아래쪽을 비추므로 그쪽에 밝은 벽을 세워야 금이 탁해지지 않는다
    area((-4.2, -5.4, 7.6), (0, 0, 0), (11, 5), 3600, "#ffefcf")


# ---------------------------------------------------------------- 동물: 눈·코 재질과 크기를 함께 써서 한 식구로 보이게 한다
def head(fur, w=0.52, h=0.46, y=-0.06, d=0.36):
    return ball(0.5, (0, y, 0.2), fur, (w * 2, h * 2, d * 2), 96)


def felt(n, c):
    return principled(n, c, 0.62, sss=0.12, sheen=0.35)


def eyes(x=0.2, y=0.0, z=0.52, r=0.072):
    b = principled("eye", "#1a1012", 0.08, coat=1)
    w = emissive("spark", "#ffffff", 1.4)
    for s in (-1, 1):
        ball(r, (s * x, y, z), b, (0.86, 1.1, 0.5), 32)
        ball(r * 0.3, (s * x - r * 0.28, y + r * 0.42, z + r * 0.46), w, seg=12)


def ear(pts, fur, inner, s, z=0.1):
    puff([(s * x, y) for x, y in spline(pts)][:: s], fur, 0.13, 0.13, z)
    cx, cy = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    puff([(s * (cx + (x - cx) * 0.55), cy + (y - cy) * 0.55 - 0.02) for x, y in spline(pts)][:: s], inner, 0.05, 0.06, z + 0.13)


def nose(y, c, z=0.6, r=0.05):
    ball(r, (0, y, z), principled("nose", c, 0.15, coat=1), (1.35, 0.9, 0.7), 24)


def smile(y, z, w=0.09):
    m = principled("mouth", "#3a1c1a", 0.5)
    for s in (-1, 1):
        for i in range(12):
            a = math.pi * i / 11
            ball(0.014, (s * w * (1 - math.cos(a)) / 2, y - w * 0.55 * math.sin(a), z - 0.02 * (i / 11)), m, seg=10)


def muzzle(c, y, w=0.24, h=0.17, z=0.44, d=0.13):
    ball(0.5, (0, y, z), c, (w * 2, h * 2, d * 2), 64)


def blush(c="#ff9a94", x=0.34, y=-0.17, z=0.44):
    m = principled("blush", c, 0.7, alpha=0.75)
    for s in (-1, 1):
        ball(0.07, (s * x, y, z), m, (1.15, 0.7, 0.4), 24).rotation_euler = (0, 0, 0)


def cat():
    base(silver(), "#ffb25e", "#c4571e")
    f, i = principled("fur", "#fff6ea", 0.62, sss=0.12, sheen=0.35, emit="#fff0dc", emit_strength=0.13), felt("in", "#f79a9a")
    for s in (-1, 1):
        ear([(0.12, 0.22), (0.38, 0.62, 1), (0.52, 0.12)], f, i, s)
    head(f)
    o = felt("patch", "#e58b3c")
    for x, w in ((-0.09, 0.03), (0, 0.035), (0.09, 0.03)):
        ball(0.5, (x, 0.29, 0.40), o, (w * 2, 0.22 if x else 0.3, 0.14), 24)
    ball(0.5, (0.215, -0.01, 0.43), o, (0.36, 0.42, 0.14), 48)  # 한쪽 눈가의 얼룩
    for s in (-1, 1):
        ball(0.5, (s * 0.21, -0.02, 0.50), principled("iris", "#7fc24a", 0.1, coat=1), (0.21, 0.25, 0.12), 48)
        ball(0.5, (s * 0.20, -0.02, 0.552), principled("pupil", "#141012", 0.08, coat=1), (0.115, 0.205, 0.05), 32)
        ball(0.024, (s * 0.21 - 0.03, 0.045, 0.578), emissive("spark", "#ffffff", 1.4), seg=12)
    muzzle(f, -0.2, 0.17, 0.11)
    nose(-0.13, "#f07f86", 0.57, 0.036)
    smile(-0.18, 0.575)
    blush()
    wh = principled("wh", "#8a6a58", 0.6)
    for s in (-1, 1):
        for k in (-0.05, 0.03):
            rod((s * 0.3, -0.17 + k, 0.5), (s * 0.62, -0.17 + k * 2.6, 0.42), 0.008, wh, 0.004)


def dog():
    base(silver(), "#7fd0ff", "#1f6fb8")
    f, d, w = felt("fur", "#d99a5b"), felt("dark", "#7a4526"), felt("white", "#fff3e2")
    head(f, 0.48, 0.48)
    for s in (-1, 1):
        puff([(s * x, y) for x, y in spline([(0.2, 0.38), (0.44, 0.36), (0.62, 0.02), (0.58, -0.32), (0.44, -0.3), (0.36, 0.04)])][:: s], d, 0.17, 0.13, 0.36)
    ball(0.5, (0, 0.18, 0.42), w, (0.17, 0.52, 0.27), 48)
    eyes(0.19, 0.03)
    muzzle(w, -0.2, 0.23, 0.17, 0.46, 0.17)
    nose(-0.1, "#2a1614", 0.64, 0.062)
    smile(-0.18, 0.635, 0.1)
    puff(spline([(-0.06, -0.24), (0.06, -0.24), (0.055, -0.37), (0, -0.41), (-0.055, -0.37)]), principled("tongue", "#f2707a", 0.3, coat=0.6), 0.04, 0.05, 0.6)


def panda():
    base(silver(), "#8fdc8a", "#23743f")
    f, b = principled("fur", "#ffffff", 0.62, sss=0.12, sheen=0.35, emit="#fffaf4", emit_strength=0.16), felt("black", "#26232b")
    for s in (-1, 1):
        ball(0.175, (s * 0.40, 0.36, 0.14), b, (1, 1, 0.7), 48)
    head(f, 0.54, 0.47)
    for s in (-1, 1):
        o = ball(0.5, (s * 0.215, -0.02, 0.45), b, (0.25, 0.33, 0.16), 48)
        o.rotation_euler = (0, -s * 0.5, 0)  # 바깥이 처져야 순하다. 반대로 기울면 화난 눈이 된다
    eyes(0.2, 0.0, 0.535, 0.078)
    muzzle(f, -0.21, 0.16, 0.12)
    nose(-0.155, "#26232b", 0.585, 0.05)
    smile(-0.2, 0.575, 0.075)
    blush("#ffb0a8", 0.4, -0.2, 0.40)


def fox():
    base(silver(), "#4fb39a", "#12463f")
    f, w, d = felt("fur", "#ee7426"), felt("white", "#fff4e6"), felt("dark", "#3a2230")
    for s in (-1, 1):
        ear([(0.12, 0.2), (0.42, 0.68, 1), (0.54, 0.08)], f, d, s)
    puff(spline([(0, 0.4), (0.34, 0.32), (0.62, 0.02), (0.52, -0.2), (0.24, -0.4), (0, -0.56), (-0.24, -0.4), (-0.52, -0.2), (-0.62, 0.02), (-0.34, 0.32)]), f, 0.42, 0.5, 0.12)
    for s in (-1, 1):
        puff([(s * x, y) for x, y in spline([(0.04, -0.12), (0.2, -0.04), (0.42, -0.02), (0.6, 0.0, 1), (0.5, -0.2), (0.24, -0.39), (0.03, -0.52)])][:: s], w, 0.17, 0.2, 0.36)
    eyes(0.21, 0.04, 0.53, 0.064)
    ball(0.5, (0, -0.24, 0.50), f, (0.17, 0.42, 0.2), 48)
    nose(-0.42, "#2a1614", 0.58, 0.062)


def blossom():
    base(principled("rim", "#ffb7cf", 0.24, 1.0, wear=0.06), "#8fd3ff", "#3f7fd0")
    for i in range(5):
        a = TAU * i / 5
        c, s = math.cos(a), math.sin(a)
        pts = spline([(0, 0.08), (0.17, 0.2), (0.27, 0.42), (0.2, 0.62), (0.07, 0.66, 1), (0, 0.58, 1), (-0.07, 0.66, 1), (-0.2, 0.62), (-0.27, 0.42), (-0.17, 0.2)])
        m, t, b = _mat_of("petal")
        tc, ln, rp = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeVectorMath"), t.nodes.new("ShaderNodeValToRGB")
        ln.operation = "LENGTH"
        rp.color_ramp.elements[0].position, rp.color_ramp.elements[0].color = 0.12, srgb("#f0578f")
        rp.color_ramp.elements[1].position, rp.color_ramp.elements[1].color = 0.62, srgb("#ffe0ea")
        t.links.new(tc.outputs["Object"], ln.inputs[0]); t.links.new(ln.outputs["Value"], rp.inputs[0]); t.links.new(rp.outputs[0], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value = 0.4, 0.4
        puff([(x * c + y * s, -x * s + y * c) for x, y in pts], m, 0.12, 0.2, 0.12 + 0.012 * i)
    y = principled("sta", "#ffd23c", 0.3, coat=1)
    for i in range(10):
        a = TAU * (i + 0.5) / 10
        r = 0.2 if i % 2 else 0.14
        rod((0, 0, 0.22), (r * math.sin(a), r * math.cos(a), 0.3), 0.009, principled("fil", "#ffe6ef", 0.5), 0.007)
        ball(0.03, (r * math.sin(a), r * math.cos(a), 0.31), y, seg=16)
    ball(0.06, (0, 0, 0.25), y, seg=24)


def clover():
    base(gold("rim", "#ffa92e"), "#fff0b8", "#e6b23c")
    g, l = principled("leaf", "#2fa84a", 0.3, coat=1, sss=0.1), principled("vein", "#9be58a", 0.35, coat=0.6)
    stem = [bez2(((0, -0.02), (0.02, -0.25), (0.06, -0.45), (0.24, -0.66)), i / 24) for i in range(25)]
    for i, (x, y) in enumerate(stem):
        ball(0.04 + 0.012 * i / 24, (x, y, 0.12), g, seg=16)
    for i in range(4):
        a = TAU * i / 4 + math.pi / 4
        c, s = math.cos(a), math.sin(a)
        rot = lambda q: [(x * c + y * s, -x * s + y * c) for x, y in q]
        puff(rot(spline([(0, 0.02, 1), (0.23, 0.2), (0.33, 0.42), (0.2, 0.6), (0, 0.5, 1), (-0.2, 0.6), (-0.33, 0.42), (-0.23, 0.2)])), g, 0.17, 0.19, 0.12)
        for k in (-1, 1):
            puff(rot(spline([(k * 0.02, 0.1), (k * 0.10, 0.2), (k * 0.17, 0.42), (k * 0.09, 0.32)])[::k]), l, 0.03, 0.04, 0.262)


def moon():
    base(silver(), "#2f4ba8", "#0a1034")
    m, t, b = _mat_of("moon")
    nz = t.nodes.new("ShaderNodeTexVoronoi")
    nz.feature, nz.inputs["Scale"].default_value = "SMOOTH_F1", 4.2
    bp = t.nodes.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = 0.5, 0.05
    tc = t.nodes.new("ShaderNodeTexCoord")
    t.links.new(tc.outputs["Object"], nz.inputs["Vector"]); t.links.new(nz.outputs["Distance"], bp.inputs["Height"]); t.links.new(bp.outputs[0], b.inputs["Normal"])
    b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = srgb("#ffc648"), 0.42
    b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = srgb("#ffae2e"), 0.3
    A = [(0.56 * math.cos(a) - 0.06, 0.56 * math.sin(a)) for a in (math.radians(56 + 248 * i / 60) for i in range(61))]
    B = [(0.47 * math.cos(a) + 0.18, 0.47 * math.sin(a)) for a in (math.radians(279 - 198 * i / 50) for i in range(51))]
    puff(A + B, m, 0.2, 0.2, 0.12)
    for x, y, s in ((0.34, 0.24, 0.09), (0.5, -0.12, 0.05), (0.22, -0.12, 0.06)):
        shape([(x + px, y + py) for px, py in ring_pts(5, s * 1.25, s * 0.62)], gold("st", "#ffd873"), 0.02, 0.02, 0.12)


def alien():
    base(principled("rim", "#ff5fd2", 0.2, 1.0, wear=0.05), "#2b2470", "#0b0722", "stud", principled("neon", "#7dfff0", 0.1, emit="#3ff5e0", emit_strength=1.3))
    f = principled("skin", "#8f5bff", 0.28, coat=1, sss=0.2)
    ball(0.5, (0, 0.02, 0.22), f, (0.98, 0.84, 0.72), 96)
    for i, x in enumerate((-0.33, -0.11, 0.11, 0.33)):
        ball(0.5, (x, -0.42 + 0.05 * (i in (0, 3)), 0.24), f, (0.2, 0.4, 0.26), 48)
    for s in (-1, 1):
        rod((s * 0.2, 0.36, 0.24), (s * 0.36, 0.62, 0.28), 0.035, f, 0.028)
        ball(0.075, (s * 0.37, 0.64, 0.29), principled("bulb", "#7dfff0", 0.1, coat=1, emit="#3ff5e0", emit_strength=1.2), seg=32)
        ball(0.5, (s * 0.2, 0.04, 0.52), principled("ew", "#ffffff", 0.12, coat=1), (0.27, 0.33, 0.14), 48)
        ball(0.5, (s * 0.18, 0.02, 0.585), principled("ep", "#1b1030", 0.06, coat=1), (0.14, 0.19, 0.06), 32)
        ball(0.02, (s * 0.18 - 0.025, 0.07, 0.62), emissive("sp", "#ffffff", 1.4), seg=12)
    smile(-0.19, 0.57, 0.1)
    blush("#ff7fd6", 0.37, -0.12, 0.44)


ALL = dict(cat=cat, dog=dog, panda=panda, fox=fox, blossom=blossom, clover=clover, moon=moon, alien=alien, star=star, crown=crown, planet=planet, wave=wave, flame=flame, snowflake=snowflake, crystal=crystal, golden_die=golden_die)


def shoot(name, out, samples, res):
    reset(samples, (res, res), True, look="AgX - Punchy", exposure=0.2)
    world("#d9c9b8", 0.75)
    camera((0, 0, 9), (0, 0, 0), 14.4)
    area((-3.2, 4.4, 5), (0, 0, 0), (2.2, 2.2), 330, "#fff1dc")
    area((4, -1, 4), (0, 0, 0), (3, 3), 70, "#a9c4ff")
    area((0.5, 5, 1), (0, 0, 0), (4, 1), 130, "#ffffff")
    # 앞을 보는 금속이 비출 밝은 천장: 위가 밝고 아래가 어두워 형태가 읽힌다
    area((-2, 5, 11), (0, 0, 0), (12, 9), 2600, "#fff6e8")
    ALL[name]()
    render(f"{out}/{name}.png")


if __name__ == "__main__":
    which, out, samples, res = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    os.makedirs(out, exist_ok=True)
    for n in ALL if which == "all" else which.split(","):
        shoot(n, out, samples, res)
