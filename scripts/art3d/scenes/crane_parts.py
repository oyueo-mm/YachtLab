"""뽑기 기계의 움직이는 부품: 캡슐, 집게, 갠트리, 조이스틱, 버튼. 각 부품은 자기 회전축을 원점으로 모델링한다(parts.ts의 기구학과 같은 좌표)."""
import math, random, sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
import bpy, bmesh
from mathutils import Vector, Matrix, noise
from yl3d import *

R = 0.5


def join(objs, name):
    """같은 부품을 하나의 메시(재질별 슬롯)로 합친다. 자기 좌표계 = 게임 원점"""
    dg = bpy.context.evaluated_depsgraph_get()
    bpy.context.view_layer.update()
    for o in objs:
        if o.modifiers:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
            o.modifiers.clear()
            o.data = me
        elif o.data.users > 1:
            o.data = o.data.copy()
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix()
    with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, object=objs[0], selected_objects=objs):
        if len(objs) > 1:
            bpy.ops.object.join()
    o = objs[0]
    o.name = o.data.name = name
    return o


def arc(r, a0, a1, n):
    return [(math.sin(a0 + (a1 - a0) * i / n) * r, math.cos(a0 + (a1 - a0) * i / n) * r) for i in range(n + 1)]


def capsule_top(mat, seam, steps=40):
    """투명 윗덮개: 두께가 있는 껍질 + 아래로 겹치는 테 + 꼭대기의 작은 사출 자국"""
    t = 0.022
    h = math.pi / 2
    o = lathe(arc(R, 0.001, h, qn(14, 8)) + [(R, -0.05)], (0, 0, 0), mat, steps, "cap_top", 60)
    rim = lathe(round_profile([(R - t, 0.035), (R + 0.022, 0.035), (R + 0.03, 0.0), (R + 0.022, -0.045), (R - t, -0.045), (R - t, 0.035)], 0.014, qn(3)), (0, 0, 0), seam, steps, "rim", 50)
    return o, rim


def capsule_bottom(mat, steps=40, lean=False):
    h = math.pi / 2
    a = arc(R * 0.99, h, math.pi - 0.28, qn(12, 6))
    foot = [(R * 0.99 * math.sin(math.pi - 0.28), R * 0.99 * math.cos(math.pi - 0.28)), (0.125, -R * 0.965), (0.1, -R * 0.935), (0.0, -R * 0.93)]
    inner = list(reversed(arc(R * 0.95, h, math.pi - 0.001, qn(8, 4))))
    if lean:  # 더미용: 다듬기 없이 같은 윤곽
        return lathe(inner + arc(R * 0.99, h, math.pi - 0.28, 7) + foot[1:], (0, 0, 0), mat, steps, "cap_bottom", 45)
    o = lathe(round_profile(inner[:1] + inner[1:] + a[:-1] + foot, 0.012, 2), (0, 0, 0), mat, steps, "cap_bottom", 45)
    return o


def gift(box_mat, ribbon):
    """캡슐 안의 작은 선물 상자: 볼록한 상자 + 리본 + 매듭. 내용물과 무관한 장식이라 등급을 암시하지 않는다"""
    w, h = 0.44, 0.34
    y0 = -0.13
    parts = [box((w, h, w), (0, y0, 0), box_mat, 0.06, 5), box((w + 0.035, 0.09, w + 0.035), (0, y0 + h / 2 - 0.03, 0), box_mat, 0.035, 4)]
    for d in ((0.09, h + 0.02, w + 0.02), (w + 0.02, h + 0.02, 0.09)):
        parts.append(box(d, (0, y0, 0), ribbon, 0.02, 2))
    for d in ((0.092, 0.1, w + 0.055), (w + 0.055, 0.1, 0.092)):
        parts.append(box(d, (0, y0 + h / 2 - 0.03, 0), ribbon, 0.02, 2))
    top = y0 + h / 2 + 0.03
    for sx in (-1, 1):  # 리본 고리: 안쪽이 빈 납작한 띠
        bm = bmesh.new()
        rows = []
        for i in range(17):
            a = 2 * math.pi * i / 16
            r = 0.5 - 0.5 * math.cos(a)
            cx, cy = sx * (0.02 + 0.17 * r), 0.075 * math.sin(a) * (0.35 + 0.65 * r) + 0.05 * r
            wd = 0.028 + 0.045 * r
            rows.append([bm.verts.new((cx, z * wd, top + cy)) for z in (-1, 1)])
        for p, q in zip(rows, rows[1:]):
            bm.faces.new((p[0], p[1], q[1], q[0]))
        me = bpy.data.meshes.new("loop")
        bm.to_mesh(me)
        bm.free()
        o = link(bpy.data.objects.new("loop", me), ribbon)
        so = o.modifiers.new("s", "SOLIDIFY")
        so.thickness = 0.014
        parts.append(smooth(o, 60))
    parts.append(box((0.075, 0.06, 0.085), (0, top + 0.02, 0), ribbon, 0.026, 4))
    return join(parts, "gift")


CAPS = ["#ff5d5d", "#ffae35", "#33c79a", "#3b9bf2", "#8b64f5", "#f56fa6", "#97d63c", "#f2f2ee"]


def cap_mats():
    return dict(
        top=clear_plastic("cap_clear"),
        rim=principled("cap_rim", "#f4f2ec", 0.22, coat=0.5, sss=0.2),
        gift=principled("cap_gift", "#fbf1dc", 0.5, coat=0.3),
        ribbon=principled("cap_ribbon", "#d9a441", 0.28, 0.6, coat=0.4),
        **{f"b{i}": principled(f"cap_b{i}", c, 0.16, coat=1, coat_rough=0.04, sss=0.25, sss_color=c) for i, c in enumerate(CAPS)},
    )


def claw_finger(alu, rubber, chrome):
    """주물처럼 매끈한 갈고리: 단면이 점점 가늘어지는 한 덩어리"""
    pts = [(0.0, 0.05), (0.02, -0.02), (0.14, -0.3), (0.26, -0.62), (0.245, -0.9), (0.13, -1.1), (0.075, -1.15)]
    bm = bmesh.new()
    # Catmull-Rom 표본
    P = [Vector(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    path = []
    for i in range(1, len(P) - 2):
        for k in range(7):
            t = k / 7
            a, b, c, d = P[i - 1], P[i], P[i + 1], P[i + 2]
            path.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    path.append(P[-2])
    rings = []
    n = len(path)
    for i, p in enumerate(path):
        tg = (path[min(n - 1, i + 1)] - path[max(0, i - 1)]).normalized()
        nn = Vector((-tg.y, tg.x))
        u = i / (n - 1)
        w = 0.098 * (1 - 0.52 * u) * (0.75 if i == 0 else 1) + 0.02 * math.exp(-((u - 0.09) / 0.07) ** 2)
        d = 0.075 * (1 - 0.3 * u) + 0.025 * math.exp(-((u - 0.09) / 0.07) ** 2)
        ring = []
        for j in range(16):
            a = 2 * math.pi * j / 16
            ca, sa = math.cos(a), math.sin(a)
            q = 0.62  # 둥근 사각 단면
            ox, oz = math.copysign(abs(ca) ** q, ca) * w, math.copysign(abs(sa) ** q, sa) * d
            ring.append(bm.verts.new((p.x + nn.x * ox, -oz, p.y + nn.y * ox)))
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(16):
            bm.faces.new((r0[j], r0[(j + 1) % 16], r1[(j + 1) % 16], r1[j]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("finger")
    bm.to_mesh(me)
    bm.free()
    f = smooth(link(bpy.data.objects.new("finger", me), alu), 50)
    def disc(r, w, x, y, mt):
        c = lathe(round_profile([(0, w), (r, w), (r, -w), (0, -w)], 0.02, 4), (0, 0, 0), mt, 32)
        c.matrix_world = Matrix.Translation(V(x, y, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X")
        return c
    parts = [f, disc(0.095, 0.1, 0, 0, chrome), disc(0.045, 0.118, 0, 0, alu), disc(0.045, 0.1, 0.14, -0.3, chrome)]
    # 고무 덧신
    pad = bpy.data.meshes.new("pad")
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=0.085)
    for v in bm.verts:
        v.co = Vector((v.co.x * 0.95, v.co.y * 1.05, v.co.z * 1.35))
    bm.to_mesh(pad)
    bm.free()
    po = smooth(link(bpy.data.objects.new("pad", pad), rubber), 80)
    po.matrix_world = Matrix.Translation(V(0.1, -1.12, 0)) @ Matrix.Rotation(math.radians(-35), 4, "Y")
    return join(parts + [po], "claw_finger")


def claw_head(m):
    prof = [(0, 0.42), (0.1, 0.42), (0.11, 0.3), (0.16, 0.27), (0.2, 0.2), (0.36, 0.13), (0.43, 0.02), (0.43, -0.12), (0.37, -0.2), (0.22, -0.26), (0, -0.26)]
    h = lathe(round_profile(prof, 0.05, 5), (0, -0.34, 0), m["paint"], 64, "head", 50)
    b1 = lathe(round_profile([(0.42, 0.045), (0.462, 0.03), (0.462, -0.03), (0.42, -0.045)], 0.018, 3), (0, -0.39, 0), m["brass"], 64)
    b2 = lathe(round_profile([(0.09, 0.05), (0.135, 0.04), (0.135, -0.02), (0.1, -0.05)], 0.015, 3), (0, -0.02, 0), m["chrome"], 40)
    parts = [h, b1, b2, lathe(round_profile([(0, 0.0), (0.055, 0), (0.055, -0.36), (0, -0.36)], 0.015), (0, -0.55, 0), m["chrome"], 24)]
    # 고리
    parts.append(tube([(0.075 * math.cos(a), 0.05 + 0.075 * math.sin(a), 0) for a in [i * math.pi / 12 for i in range(24)]], 0.022, m["chrome"], True))
    for i in range(3):  # 손가락 축을 받치는 귀
        a = i * 2 * math.pi / 3
        for s in (-1, 1):
            e = box((0.2, 0.2, 0.035), (0, 0, 0), m["chrome"], 0.016, 3)
            e.matrix_world = Matrix.Rotation(a, 4, "Z") @ Matrix.Translation(V(0.33, -0.4, s * 0.125))
            parts.append(e)
    return join(parts, "claw_head")


def claw_collar(m):
    c = lathe(round_profile([(0.055, 0.07), (0.12, 0.07), (0.135, 0.02), (0.135, -0.03), (0.1, -0.07), (0.055, -0.07)], 0.02, 4), (0, 0, 0), m["brass"], 40)
    return join([c], "claw_collar")


def claw_link(m):
    return join([lathe(round_profile([(0, 0.5), (0.026, 0.5), (0.02, 0.36), (0.02, -0.36), (0.026, -0.5), (0, -0.5)], 0.01, 2), (0, 0, 0), m["chrome"], 14)], "claw_link")


def bridge(m):
    prof = fillet([(-0.17, -0.18), (0.17, -0.18), (0.17, -0.1), (0.05, -0.05), (0.05, 0.05), (0.17, 0.1), (0.17, 0.18), (-0.17, 0.18), (-0.17, 0.1), (-0.05, 0.05), (-0.05, -0.05), (-0.17, -0.1)], 0.025, 3)
    b = face_side(plate(prof, [], 6.3, m["alu"], 0.008, 1, "beam"), 0)
    parts = [b]
    for sx in (-1, 1):
        parts += [box((0.42, 0.46, 0.86), (sx * 3.12, 0.04, 0), m["paint"], 0.12, 6), box((0.3, 0.05, 0.6), (sx * 3.12, 0.29, 0), m["brass"], 0.024, 3)]
        for z in (-0.26, 0.26):
            w = lathe(round_profile([(0, 0.07), (0.1, 0.07), (0.13, 0.03), (0.13, -0.03), (0.1, -0.07), (0, -0.07)], 0.02, 3), (0, 0, 0), m["chrome"], 28)
            w.matrix_world = Matrix.Translation(V(sx * 3.12, -0.22, z)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
            parts.append(w)
    return join(parts, "bridge")


def carriage(m):
    parts = [
        box((0.92, 0.5, 0.86), (0, -0.33, 0), m["paint"], 0.16, 7),
        box((0.98, 0.06, 0.92), (0, -0.33, 0), m["brass"], 0.028, 4),
        lathe(round_profile([(0, 0.0), (0.2, 0.0), (0.24, -0.05), (0.16, -0.12), (0.11, -0.13), (0, -0.13)], 0.02), (0, -0.56, 0), m["chrome"], 40),
    ]
    for sx in (-1, 1):
        for sz in (-1, 1):
            w = lathe(round_profile([(0, 0.04), (0.085, 0.04), (0.105, 0.0), (0.085, -0.04), (0, -0.04)], 0.015, 3), (0, 0, 0), m["chrome"], 24)
            w.matrix_world = Matrix.Translation(V(sx * 0.27, 0.02, sz * 0.24)) @ Matrix.Rotation(math.pi / 2, 4, "X")
            parts.append(w)
    bz = plate(rrect(0.5, 0.2, 0.08), [], 0.05, m["dark"], 0.015, 3)
    parts.append(face_front(bz, (0.0, -0.22, 0.44)))
    return join(parts, "carriage")


def rails(m):
    parts = []
    for sx in (-1, 1):
        parts += [box((0.2, 0.2, 4.7), (sx * 3.12, 5.55, 0), m["alu"], 0.05, 4), tube([(sx * 3.12, 5.655, -2.3), (sx * 3.12, 5.655, 2.3)], 0.035, m["chrome"])]
    return join(parts, "rails")


def joystick(m):
    base = [lathe(round_profile([(0.0, 0.03), (0.42, 0.03), (0.44, 0.09), (0.53, 0.075), (0.58, 0.0), (0, 0)], 0.025, 4), (0, 0.02, 0), m["chrome"], 72)]
    pr = []
    for i in range(6):
        r = 0.4 - i * 0.052
        pr += [(r, 0.1 + i * 0.045), (r - 0.05, 0.12 + i * 0.045)]
    base.append(lathe(round_profile(pr + [(0.08, 0.38), (0.0, 0.38)], 0.02, 3), (0, 0, 0), m["rubber"], 56, "boot", 60))
    stick = [
        lathe(round_profile([(0, 0.0), (0.058, 0.0), (0.05, 0.75), (0, 0.75)], 0.01), (0, 0, 0), m["chrome"], 32),
        lathe(round_profile([(0.045, 0.6), (0.1, 0.58), (0.13, 0.66), (0.09, 0.76), (0.045, 0.76)], 0.02, 4), (0, 0, 0), m["brass"], 40),
    ]
    prof = [(0.27 * math.sin(a) * (1 - 0.1 * math.cos(a)) , 0.98 + 0.27 * math.cos(a) * 0.98) for a in [i * math.pi / 22 for i in range(23)]]
    stick.append(lathe(prof, (0, 0, 0), m["ball"], 56, "ball", 80))
    return join(base, "stick_base"), join(stick, "stick")


def button(m):
    base = lathe(round_profile([(0.48, -0.02), (0.68, -0.02), (0.7, 0.03), (0.66, 0.13), (0.57, 0.17), (0.51, 0.14), (0.5, 0.02), (0.48, -0.02)], 0.03, 4), (0, 0, 0), m["chrome"], 88)
    ring = lathe(round_profile([(0.0, 0.03), (0.52, 0.03)], 0.01), (0, 0, 0), m["dark"], 48)
    prof = [(0, 0.36), (0.12, 0.355), (0.24, 0.335), (0.34, 0.295), (0.42, 0.23), (0.465, 0.15), (0.475, 0.05), (0.475, -0.1)]
    cap = lathe(prof, (0, 0.02, 0), m["button"], 80, "cap", 80)
    return join([base, ring], "button_base"), join([cap], "button_cap")


def part_mats(m):
    m = dict(m)
    m["ball"] = principled("ball", "#c5101c", 0.1, coat=1, coat_rough=0.02, sss=0.15, sss_color="#ff3020")
    m["button"] = principled("button", "#d8132a", 0.16, coat=1, coat_rough=0.03, sss=0.4, sss_color="#ff4030", emit="#ff2030", emit_strength=0.25)
    return m
