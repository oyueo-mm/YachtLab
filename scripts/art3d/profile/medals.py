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


def penguin(santa=False):
    if santa:
        base(gold("rim", "#ffae33"), "#d8323c", "#5c0a18", "laurel")
    else:
        base(silver(), "#8fdcff", "#1a6fb0")
    n, w, o = felt("navy", "#1d2a52"), principled("belly", "#ffffff", 0.62, sss=0.12, sheen=0.35, emit="#fffaf4", emit_strength=0.14), principled("beak", "#ff9a1f", 0.3, coat=0.8)
    dy = -0.10 if santa else 0.0
    ball(0.5, (0, dy, 0.18), n, (1.06, 1.08, 0.72), 96)
    for s in (-1, 1):  # 얼굴은 하트 모양으로 하얗다
        ball(0.5, (s * 0.165, dy + 0.02, 0.40), w, (0.46, 0.52, 0.30), 64)
    ball(0.5, (0, dy - 0.21, 0.40), w, (0.72, 0.52, 0.32), 64)
    eyes(0.19, dy + 0.05, 0.545, 0.07)
    puff(spline([(-0.15, dy - 0.07), (0, dy - 0.01), (0.15, dy - 0.07), (0, dy - 0.23, 1)]), o, 0.16, 0.10, 0.50)
    blush("#ff9a94", 0.345, dy - 0.12, 0.50)
    if santa:
        r, f = felt("hat", "#e02a36"), principled("fluff", "#ffffff", 0.8, sheen=0.5, emit="#ffffff", emit_strength=0.12)
        puff(spline([(-0.42, 0.26), (-0.34, 0.52), (-0.10, 0.74), (0.20, 0.76), (0.46, 0.60), (0.64, 0.32), (0.60, 0.14), (0.50, 0.16), (0.44, 0.36), (0.40, 0.28)]), r, 0.26, 0.17, 0.32)
        for k in range(9):  # 털 테두리는 머리 폭만큼만
            a = -1 + k / 4
            ball(0.095, (0.41 * a, 0.27 + 0.10 * (1 - a * a), 0.52 - 0.12 * a * a), f, seg=32)
        ball(0.120, (0.57, 0.08, 0.46), f, seg=32)  # 접혀 처진 끝의 방울


def santa_penguin():
    penguin(True)


def dyed(name, c, ink, polys):
    """털에 물든 무늬: 앞에서 비춘 그림을 색으로만 입힌다. 조각을 얹지 않으므로 얼굴 윤곽 밖으로 나오지 않는다"""
    from PIL import Image, ImageDraw, ImageFilter
    n, m = 1024, Image.new("L", (1024, 1024))
    d = ImageDraw.Draw(m)
    for p in polys:
        d.polygon([((x + 1) / 2 * n, (1 - y) / 2 * n) for x, y in p], fill=255)
    k = np.asarray(m.filter(ImageFilter.GaussianBlur(7)).point(lambda v: max(0, min(255, (v - 96) * 4))).filter(ImageFilter.GaussianBlur(2)), np.float32)[::-1, :, None] / 255
    im = bpy.data.images.new(name, n, n, float_buffer=True)
    im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.concatenate([np.repeat(k, 3, 2), np.ones_like(k)], 2).ravel())
    mat = felt(name, c)
    t = mat.node_tree
    b = t.nodes["Principled BSDF"]
    geo, sep, com, tex, mix = (t.nodes.new("ShaderNode" + q) for q in ("NewGeometry", "SeparateXYZ", "CombineXYZ", "TexImage", "MixRGB"))
    tex.image, tex.extension = im, "CLIP"
    up = "XYZ"[max(range(3), key=lambda a: abs(V(0, 1, 0)[a]))]
    t.links.new(geo.outputs["Position"], sep.inputs[0])
    for a, q in ((0, "X"), (1, up)):
        h = t.nodes.new("ShaderNodeMath")
        h.operation, h.inputs[1].default_value, h.inputs[2].default_value = "MULTIPLY_ADD", 0.5, 0.5
        t.links.new(sep.outputs[q], h.inputs[0]); t.links.new(h.outputs[0], com.inputs[a])
    t.links.new(com.outputs[0], tex.inputs[0]); t.links.new(tex.outputs[0], mix.inputs[0])
    mix.inputs[1].default_value, mix.inputs[2].default_value = srgb(c), srgb(ink)
    t.links.new(mix.outputs[0], b.inputs["Base Color"])
    return mat


def tiger():
    base(gold("rim", "#ffb040"), "#3f8f5a", "#0f3a2a")
    f, w, k = felt("fur", "#f58a1f"), felt("white", "#fff4e4"), felt("stripe", "#3a1a12")
    for s in (-1, 1):
        ball(0.17, (s * 0.40, 0.37, 0.14), f, (1, 1, 0.7), 48)
        ball(0.10, (s * 0.40, 0.37, 0.25), felt("in", "#ffd9b8"), (1, 1, 0.5), 32)
    side = [[(x, y + h), (0.31 + 0.02 * n, y - 0.03 - 0.02 * n), (x, y - h)] for n, (x, y, h) in enumerate(((0.60, 0.13, 0.055), (0.62, -0.06, 0.06), (0.60, -0.25, 0.055)))]
    brow = [[(-l, y + 0.05), (-l * 0.5, y + 0.03), (0, y + 0.055), (l * 0.5, y + 0.03), (l, y + 0.05), (l * 0.5, y - 0.03), (0, y - 0.05), (-l * 0.5, y - 0.03)] for y, l in ((0.33, 0.20), (0.215, 0.15))]
    head(dyed("fur2", "#f58a1f", "#3a1a12", [[(s * x, y) for x, y in p] for p in side for s in (-1, 1)] + brow + [[(-0.045, 0.45), (0.045, 0.45), (0.03, 0.16), (0, 0.09), (-0.03, 0.16)]]), 0.55, 0.47)
    for s in (-1, 1):
        ball(0.5, (s * 0.20, 0.10, 0.44), w, (0.24, 0.17, 0.12), 32)  # 눈 위의 흰 털
    eyes(0.205, -0.01, 0.53, 0.074)
    muzzle(w, -0.22, 0.24, 0.15, 0.46, 0.15)
    nose(-0.13, "#e8606a", 0.62, 0.055)
    smile(-0.2, 0.615, 0.1)


def dragon():
    base(gold("rim", "#ffae33"), "#8a1f3a", "#2c0614", "stud", principled("ruby", "#ff4a1c", 0.08, coat=1, emit="#ff3a08", emit_strength=0.4))
    f, b, h = principled("scale", "#2fae62", 0.34, coat=0.7, sss=0.1), principled("bel", "#d8f08a", 0.45, coat=0.4), gold("horn", "#ffcf6a")
    for s in (-1, 1):
        puff([(s * x, y) for x, y in spline([(0.12, 0.30), (0.16, 0.52), (0.36, 0.72, 1), (0.34, 0.50), (0.30, 0.26)])][:: s], h, 0.17, 0.1, 0.22)  # 뿔
        puff([(s * x, y) for x, y in spline([(0.40, 0.14), (0.72, 0.30, 1), (0.60, 0.08), (0.70, -0.06, 1), (0.46, -0.10)])][:: s], principled("fin", "#ff8a2a", 0.4, coat=0.5), 0.12, 0.1, 0.18)  # 귀 지느러미
    head(f, 0.48, 0.43, 0.02)
    for y, q in ((0.38, 0.10), (0.27, 0.085), (0.17, 0.07)):  # 이마의 볏
        puff(spline([(-q * 0.8, y - q, 1), (0, y + q * 1.1, 1), (q * 0.8, y - q, 1)]), h, 0.11, 0.06, 0.48 - (0.38 - y) * -0.1)
    ball(0.5, (0, -0.24, 0.40), f, (0.62, 0.44, 0.46), 64)  # 넓은 주둥이
    ball(0.5, (0, -0.35, 0.42), b, (0.50, 0.26, 0.38), 64)
    for s in (-1, 1):
        ball(0.035, (s * 0.11, -0.15, 0.625), principled("nos", "#0f4a28", 0.4), (1, 0.8, 0.5), 16)
        ball(0.5, (s * 0.215, 0.06, 0.47), principled("ew", "#fff3b0", 0.12, coat=1), (0.23, 0.26, 0.14), 48)
        ball(0.5, (s * 0.20, 0.055, 0.53), principled("ep", "#2a0f08", 0.06, coat=1), (0.10, 0.20, 0.06), 32)
        ball(0.022, (s * 0.20 - 0.025, 0.11, 0.565), emissive("sp", "#ffffff", 1.4), seg=12)
        puff(spline([(s * 0.13 - 0.035, -0.31, 1), (s * 0.13 + 0.035, -0.31, 1), (s * 0.13, -0.40, 1)][:: s]), principled("fang", "#ffffff", 0.2, coat=1), 0.05, 0.03, 0.58)


def lock(p, w, mat, z):
    """털 다발 하나: 곡선을 따라가며 가운데가 굵고 끝이 뾰족하다. 결 두 줄이 털로 읽히게 한다"""
    n, L, Q = 22, [], []
    for i in range(n + 1):
        k = i / n
        (x, y), (u, v) = bez2(p, k), bez2(p, min(1, k + 0.01)) if k < 1 else bez2(p, 1)
        if k == 1:
            u, v = 2 * x - bez2(p, 0.99)[0], 2 * y - bez2(p, 0.99)[1]
        d = math.hypot(u - x, v - y) or 1
        q = w * (math.sin(math.pi * (0.16 + 0.84 * k)) ** 0.75 if k < 1 else 0)
        L.append((x - (v - y) / d * q, y + (u - x) / d * q)); Q.append((x + (v - y) / d * q, y - (u - x) / d * q))
    puff(L + Q[::-1][1:], mat, w * 1.15, w * 0.9, z)


def unicorn():
    base(principled("rim", "#ffc2de", 0.2, 1.0, wear=0.04), "#a98bff", "#3c2a9a", "bead", principled("pearl", "#ffffff", 0.2, coat=1))
    f = principled("coat", "#ffffff", 0.55, sss=0.15, sheen=0.3, emit="#fff4fb", emit_strength=0.14)
    mane = [principled("m" + c, c, 0.4, coat=0.7, sss=0.1) for c in ("#ff7fb8", "#ffc65c", "#5fd6c8", "#7fa8ff")]
    # 정수리에서 한쪽 어깨로 넘어가는 털 다발. 뒤쪽 다발부터 겹쳐 쌓는다
    for p, w, c, z in ((((0.10, 0.44), (0.62, 0.62), (0.78, 0.10), (0.62, -0.16)), 0.135, 0, 0.12), (((0.16, 0.36), (0.66, 0.42), (0.70, -0.12), (0.60, -0.40)), 0.135, 3, 0.17),
                       (((0.22, 0.30), (0.58, 0.26), (0.56, -0.26), (0.46, -0.58)), 0.125, 2, 0.22), (((0.24, 0.32), (0.48, 0.20), (0.46, -0.16), (0.38, -0.40)), 0.085, 1, 0.28)):
        lock(p, w, mane[c], z)
    for s in (-1, 1):
        ear([(0.16, 0.26), (0.36, 0.64, 1), (0.44, 0.20)], f, principled("in", "#ffb3d0", 0.6), s)
    ball(0.5, (0, 0.04, 0.2), f, (0.88, 0.84, 0.70), 96)
    ball(0.5, (0, -0.26, 0.36), f, (0.62, 0.50, 0.54), 64)
    ball(0.5, (0, -0.33, 0.44), principled("snout", "#ffd3e2", 0.55, sss=0.15), (0.50, 0.32, 0.42), 64)
    for s in (-1, 1):
        ball(0.026, (s * 0.10, -0.29, 0.645), principled("nos", "#c4688e", 0.5), (0.8, 1.1, 0.5), 16)
    eyes(0.23, 0.02, 0.50, 0.074)
    blush("#ff9ac0", 0.35, -0.13, 0.44)
    for p, w, c, z in ((((0.06, 0.42), (-0.12, 0.44), (-0.30, 0.30), (-0.30, 0.10)), 0.085, 3, 0.40), (((0.04, 0.42), (0.10, 0.38), (0.02, 0.24), (-0.12, 0.20)), 0.085, 0, 0.45), (((0.06, 0.42), (0.26, 0.42), (0.34, 0.28), (0.26, 0.16)), 0.080, 1, 0.43)):
        lock(p, w, mane[c], z)  # 앞머리
    g = gold("horn", "#ffd45c")
    rod((0.02, 0.36, 0.52), (0.02, 0.86, 0.50), 0.092, g, 0.006)
    n = 90  # 곧은 뿔에 가는 홈이 나선으로 감긴다
    for i in range(n):
        k = i / (n - 1) * 0.90
        a, q = TAU * 4.5 * k, 0.092 * (1 - k) + 0.006 * k
        ball(0.020 * (1 - 0.6 * k), (0.02 + q * math.cos(a), 0.38 + 0.48 * k + 0.03 * math.cos(a), 0.52 - 0.02 * k + q * math.sin(a)), g, seg=12)


def tophat():
    """신사: 살짝 기울인 실크해트, 외알 안경, 말아 올린 콧수염. 얼굴은 비워 두어도 사람이 보인다"""
    base(gold("rim", "#ffae33"), "#8fe6cc", "#2a8a7a", "bead")
    k, r, g = principled("silk", "#2b2540", 0.28, coat=0.8, sheen=0.5), principled("band", "#e8304e", 0.35, coat=0.6), gold("frame", "#ffcf55")
    e = bpy.data.objects.new("e", None)
    S().collection.objects.link(e)
    prof = round_profile([(0.0, 0.0), (0.60, 0.02), (0.66, 0.09), (0.63, 0.11), (0.42, 0.075), (0.375, 0.10), (0.36, 0.34), (0.42, 0.62), (0.40, 0.655), (0.0, 0.665)], 0.018, 5)
    for o in (lathe(prof, (0, 0, 0), k), lathe(round_profile([(0.36, 0.10), (0.395, 0.10), (0.388, 0.25), (0.36, 0.25), (0.36, 0.10)], 0.008), (0, 0, 0), r)):
        o.parent = e
    e.location, e.rotation_euler = V(-0.02, 0.02, 0.42), (math.radians(9), math.radians(-7), 0)
    # 외알 안경과 사슬
    mx, my = 0.23, -0.17
    ring = [(mx + 0.165 * math.sin(a), my + 0.165 * math.cos(a)) for a in (TAU * i / 40 for i in range(40))]
    for p, q in zip(ring, ring[1:] + ring[:1]):
        rod((*p, 0.36), (*q, 0.36), 0.026, g)
    ball(0.5, (mx, my, 0.33), principled("lens", "#c9fbff", 0.03, coat=1, emit="#8fe8f0", emit_strength=0.25), (0.31, 0.31, 0.05), 48)
    puff([(mx - 0.09, my + 0.02), (mx - 0.02, my + 0.10), (mx + 0.01, my + 0.08), (mx - 0.06, my - 0.01)], emissive("shine", "#ffffff", 0.9), 0.01, 0.02, 0.36)
    for i in range(13):
        a = i / 12
        ball(0.018, (mx + 0.165 + 0.13 * math.sin(a * 2.4), my - 0.02 - 0.40 * a, 0.33), g, seg=12)
    ball(0.088, (-0.23, -0.16, 0.36), principled("eye", "#1a1012", 0.08, coat=1), (0.9, 1.1, 0.5), 32)
    ball(0.024, (-0.25, -0.13, 0.40), emissive("spark", "#ffffff", 1.4), seg=12)
    ball(0.055, (mx, my, 0.37), principled("eye2", "#1a1012", 0.08, coat=1), (0.9, 1.1, 0.4), 32)
    for s in (-1, 1):  # 콧수염
        lock(tuple((s * x, y) for x, y in ((0.0, -0.40), (0.24, -0.34), (0.36, -0.62), (0.54, -0.36))), 0.10, principled("must", "#5a3320", 0.4, coat=0.6), 0.36)


def puzzle():
    base(silver(), "#4a5ac8", "#161c56")
    def piece(tabs, c, x, y, turn, z, s=0.250):
        """네 변의 돌기(+1)·홈(-1)·없음(0)"""
        out = []
        for i, t in enumerate(tabs):
            a = math.pi / 2 * i
            side = [(-1, 1)]
            if t:
                side += [(-0.22, 1)] + [((0.33 if t > 0 else 0.375) * math.cos(q), 1 + t * (0.30 + (0.33 if t > 0 else 0.375) * math.sin(q))) for q in (math.radians(d) for d in range(215, -40, -12))] + [(0.22, 1)]
            out += [(px * math.cos(a) + py * math.sin(a), -px * math.sin(a) + py * math.cos(a)) for px, py in side]
        shape([(px * s, py * s) for px, py in out], principled("pz" + c, c, 0.28, coat=0.8), 0.10, 0.022, z, seg=4, pos=(x, y)).rotation_euler.rotate_axis("Z", turn)
    # 세 조각은 맞물려 있고 마지막 한 조각이 막 들어간다
    q = 0.258
    piece((0, 1, -1, 0), "#ff5f6d", -q - 0.08, q - 0.13, 0, 0.12)
    piece((1, -1, 0, 0), "#ffc23a", -q - 0.08, -q - 0.13, 0, 0.12)
    piece((-1, 0, 0, 1), "#38b6ff", q - 0.08, -q - 0.13, 0, 0.12)
    piece((0, 0, 1, -1), "#8ee05a", q + 0.08, q + 0.07, math.radians(-14), 0.34)


def gamepad():
    base(principled("rim", "#7fd0ff", 0.2, 1.0, wear=0.05), "#5a3fd8", "#150a48", "stud", principled("neon", "#ff7fd6", 0.1, emit="#ff4ac4", emit_strength=1.0))
    b, d = principled("body", "#f4f6ff", 0.3, coat=0.9), principled("dark", "#2a2f4a", 0.35, coat=0.6)
    half = [(0, 0.30), (0.26, 0.30), (0.42, 0.34), (0.60, 0.22), (0.70, -0.10), (0.66, -0.40), (0.52, -0.46), (0.36, -0.26), (0.22, -0.16), (0, -0.16)]
    puff(spline(half + [(-x, y) for x, y in reversed(half[1:-1])]), b, 0.30, 0.20, 0.14)
    for s in (-1, 1):
        puff([(s * x, y) for x, y in spline([(0.24, 0.30), (0.42, 0.36), (0.55, 0.27), (0.54, 0.38), (0.42, 0.46), (0.26, 0.42)])][:: s], d, 0.14, 0.08, 0.12)
    for w, h in ((0.25, 0.09), (0.09, 0.25)):
        box((w, h, 0.10), (-0.36, 0.08, 0.45), d, 0.025)
    for x, y, c in ((0.36, 0.18, "#ffc83a"), (0.46, 0.08, "#ff4f6a"), (0.26, 0.08, "#3fa8ff"), (0.36, -0.02, "#3fd88a")):
        ball(0.056, (x, y, 0.455), principled("btn" + c, c, 0.12, coat=1, emit=c, emit_strength=0.35), (1, 1, 0.7), 32)
    for s in (-1, 1):
        ball(0.10, (s * 0.15, -0.07, 0.42), d, (1, 1, 0.6), 48)
        ball(0.068, (s * 0.15, -0.07, 0.485), principled("cap", "#565e86", 0.4, coat=0.5), (1, 1, 0.45), 32)
    ball(0.045, (0, 0.17, 0.45), principled("home", "#7dfff0", 0.1, coat=1, emit="#3ff5e0", emit_strength=1.0), (1, 1, 0.5), 32)


def whale():
    base(silver(), "#ffe08e", "#f08a3c")
    rim = set(S().collection.objects)
    b, w = principled("skin", "#2f74d8", 0.3, coat=0.9, sss=0.1), principled("belly", "#f2faff", 0.4, coat=0.5, sss=0.1)
    puff(spline([(-0.62, -0.10), (-0.52, 0.14), (-0.22, 0.27), (0.10, 0.20), (0.34, 0.00), (0.48, 0.12), (0.54, 0.26), (0.62, 0.14), (0.58, -0.10), (0.42, -0.34), (0.10, -0.48), (-0.28, -0.48), (-0.54, -0.34)]), b, 0.40, 0.34, 0.12)
    for p in ([(0.52, 0.18), (0.36, 0.30), (0.32, 0.46), (0.50, 0.42), (0.58, 0.28)], [(0.54, 0.18), (0.58, 0.40), (0.72, 0.46), (0.78, 0.30), (0.66, 0.18)]):  # 꼬리
        puff(spline(p), b, 0.15, 0.10, 0.24)
    puff(spline([(-0.58, -0.22), (-0.30, -0.17), (0.02, -0.22), (0.30, -0.34), (0.08, -0.455), (-0.28, -0.455), (-0.50, -0.34)]), w, 0.20, 0.16, 0.36)
    for i in range(4):  # 배의 주름
        rod((-0.46 + 0.11 * i, -0.27 - 0.012 * i, 0.545), (-0.38 + 0.13 * i, -0.41, 0.52), 0.010, principled("fold", "#9cc4e8", 0.5), 0.007)
    puff(spline([(-0.04, -0.14), (0.14, -0.20), (0.10, -0.40), (0.00, -0.46), (-0.06, -0.30)]), enamel("fin", "#1f55b0"), 0.13, 0.09, 0.50)
    ball(0.066, (-0.36, -0.03, 0.50), principled("eye", "#1a1012", 0.08, coat=1), (0.9, 1.1, 0.5), 32)
    ball(0.021, (-0.38, 0.0, 0.535), emissive("spark", "#ffffff", 1.4), seg=12)
    ball(0.055, (-0.25, -0.13, 0.50), principled("blush", "#ff9ab8", 0.7, alpha=0.8), (1.2, 0.7, 0.4), 24)
    s_ = principled("spout", "#e8fbff", 0.08, coat=1, sss=0.4, emit="#a8ecff", emit_strength=0.35)
    for s in (-1, 1):  # 양쪽으로 갈라지는 물줄기
        for i in range(12):
            k = i / 11
            ball(0.036 + 0.050 * k, (-0.20 + s * (0.02 + 0.21 * k), 0.28 + 0.62 * k - 0.42 * k * k, 0.32), s_, seg=24)
    for o in S().collection.objects:  # 꼬리가 테두리에 걸리지 않게 조금 왼쪽으로
        if o not in rim:
            o.location.x -= 0.05


def rudolph():
    base(gold("rim", "#ffae33"), "#2f8f5a", "#0a3a24", "bead", principled("berry", "#ff3a3a", 0.12, coat=1, emit="#ff1a1a", emit_strength=0.3))
    f, w, h = felt("fur", "#a8683a"), felt("cream", "#ffe6c8"), principled("antler", "#f0cf9a", 0.45, coat=0.4, sss=0.1)
    for s in (-1, 1):
        for a, b, r0, r1 in (((0.17, 0.26), (0.32, 0.50), 0.080, 0.070), ((0.32, 0.50), (0.27, 0.72), 0.070, 0.048), ((0.27, 0.42), (0.54, 0.46), 0.064, 0.056), ((0.54, 0.46), (0.60, 0.62), 0.056, 0.042)):
            rod((s * a[0], a[1], 0.24), (s * b[0], b[1], 0.28), r0, h, r1)
            ball(r1, (s * b[0], b[1], 0.28), h, seg=20)
        puff([(s * x, y) for x, y in spline([(0.32, 0.16), (0.50, 0.26), (0.68, 0.18), (0.56, 0.04), (0.36, 0.02)])][:: s], f, 0.13, 0.1, 0.16)
    ball(0.5, (0, 0.02, 0.2), f, (0.88, 0.78, 0.70), 96)
    ball(0.5, (0, -0.25, 0.36), w, (0.68, 0.48, 0.52), 64)
    for s in (-1, 1):
        ball(0.5, (s * 0.19, 0.06, 0.45), w, (0.23, 0.28, 0.14), 32)
    eyes(0.185, 0.04, 0.53, 0.07)
    ball(0.135, (0, -0.17, 0.66), principled("red", "#ff1f2a", 0.06, coat=1, emit="#ff1020", emit_strength=0.55), seg=64)
    ball(0.030, (-0.045, -0.115, 0.78), emissive("spark", "#ffffff", 1.4), (1.3, 0.8, 0.4), 16)
    smile(-0.35, 0.615, 0.09)
    blush("#ff8a78", 0.345, -0.10, 0.44)


def snowman():
    base(principled("rim", "#cfe6f6", 0.18, 1.0, wear=0.05), "#4f8fe8", "#12306e")
    w = principled("snow", "#ffffff", 0.7, sss=0.3, emit="#eef6ff", emit_strength=0.16)
    k, r, o = principled("coal", "#1c1a22", 0.35, coat=0.6), felt("scarf", "#e23440"), principled("carrot", "#ff8a1f", 0.45, coat=0.4)
    ball(0.5, (0, -0.44, 0.10), w, (0.98, 0.62, 0.62), 64)
    ball(0.5, (0, 0.03, 0.22), w, (0.80, 0.74, 0.68), 96)
    for i in range(13):  # 목도리
        a = -1 + i / 6
        ball(0.095, (0.37 * a, -0.30 - 0.07 * (1 - a * a), 0.50 - 0.18 * a * a), r, (1, 0.95, 0.9), 32)
    puff(spline([(0.14, -0.34), (0.32, -0.34), (0.36, -0.62), (0.18, -0.64)]), r, 0.12, 0.08, 0.50)
    for i in range(3):
        rod((0.21 + 0.055 * i, -0.60, 0.585), (0.215 + 0.055 * i, -0.68, 0.56), 0.017, felt("fringe", "#ffd9d2"), 0.014)
    for s in (-1, 1):
        ball(0.062, (s * 0.165, 0.09, 0.53), k, (1, 1.1, 0.5), 32)
        ball(0.019, (s * 0.165 - 0.018, 0.115, 0.56), emissive("spark", "#ffffff", 1.4), seg=12)
    rod((0, 0.0, 0.52), (0.07, -0.05, 0.86), 0.062, o, 0.010)
    for i in range(5):
        a = math.radians(-150 + 30 * i)
        ball(0.022, (0.17 * math.cos(a), -0.05 + 0.13 * math.sin(a), 0.545), k, seg=16)
    blush("#ffb0b8", 0.27, -0.04, 0.47)
    # 비스듬히 쓴 모자
    t = math.radians(-12)
    rot = lambda p: [(x * math.cos(t) - (y - 0.4) * math.sin(t), 0.4 + x * math.sin(t) + (y - 0.4) * math.cos(t)) for x, y in p]
    shape(rot(rrect_at(0.0, 0.56, 0.52, 0.36)), k, 0.16, 0.04, 0.30)
    shape(rot(rrect_at(0.0, 0.455, 0.545, 0.09)), r, 0.17, 0.03, 0.32)
    shape(rot(rrect_at(0.0, 0.37, 0.84, 0.085)), k, 0.20, 0.035, 0.32)


def rrect_at(cx, cy, w, h):
    return [(cx - w / 2, cy - h / 2), (cx + w / 2, cy - h / 2), (cx + w / 2, cy + h / 2), (cx - w / 2, cy + h / 2)]


ALL = dict(cat=cat, dog=dog, panda=panda, fox=fox, blossom=blossom, clover=clover, moon=moon, alien=alien, star=star, crown=crown, planet=planet, wave=wave, flame=flame, snowflake=snowflake, crystal=crystal, golden_die=golden_die, penguin=penguin, tiger=tiger, dragon=dragon, unicorn=unicorn,
           tophat=tophat, puzzle=puzzle, gamepad=gamepad, whale=whale, santa_penguin=santa_penguin, rudolph=rudolph, snowman=snowman)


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
