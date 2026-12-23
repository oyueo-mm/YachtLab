"""칭호: 등급별 입체 명패(아홉 칸 그림)와 칭호마다 다른 작은 입체 상징. 닉네임 효과 곁에 붙는 조각(새싹·해·별)도 여기서 만든다.
사용: python titles.py emblem|plate <이름,…|all> <출력 폴더> <샘플>
상징은 화면에서 18~22px라 덩어리 두셋, 색 두셋으로만 말한다. 단위: 상징은 -1..1, 명패는 10px = 1."""
import math, os, sys
sys.path[:0] = [os.path.join(os.path.dirname(__file__), p) for p in ("../lib", "../profile", "../bubble")]
import numpy as np
from yl3d import *
from medals import shape, spline, puff, ball, rod, ring_pts, _mat_of, FIRE
from bubbles import gilt

P, TAU = principled, 2 * math.pi
en = lambda c, r=0.3, **k: P("e" + c, c, r, coat=1.0, coat_rough=0.05, **k)
soft = lambda c, **k: P("s" + c, c, 0.55, sss=0.1, **k)
gold = lambda: gilt("gold")
silver = lambda: P("silver", "#e3e9f2", 0.24, 1.0)
arc = lambda r, a0, a1, n=30, x=0.0, y=0.0: [(x + r * math.sin(math.radians(a0 + (a1 - a0) * i / n)), y + r * math.cos(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def die(size, pos, face, pip, turn=(26, -34), faces=((0, 0),)):
    """앞·위·오른쪽이 보이는 주사위"""
    e = bpy.data.objects.new("e", None)
    S().collection.objects.link(e)
    ps, q, k = [box((1, 1, 1), (0, 0, 0), face, 0.16, 8)], 0.26, 0.485
    five, two, three = [(0, 0), (-q, -q), (q, q), (-q, q), (q, -q)], [(-q, q), (q, -q)], [(0, 0), (-q, q), (q, -q)]
    ps += [ball(0.11, (u, v, k), pip, (1, 1, 0.4), 20) for u, v in five] + [ball(0.11, (k, u, v), pip, (0.4, 1, 1), 20) for u, v in three] + [ball(0.11, (u, k, v), pip, (1, 0.4, 1), 20) for u, v in two]
    for p in ps:
        p.parent = e
    e.scale = (size,) * 3
    e.location, e.rotation_euler = V(*pos), (math.radians(turn[0]), 0, math.radians(turn[1]))


def arrow_ring(mat, r=0.62, a0=40, a1=330, k=0.15):
    """둥글게 도는 화살표. a1 끝에 촉"""
    tube([(x, y, 0.2) for x, y in arc(r, a0, a1)], k, mat)
    a = math.radians(a1)
    c, t = (r * math.sin(a), r * math.cos(a)), (math.cos(a), -math.sin(a))
    n = (math.sin(a), math.cos(a))
    puff([(c[0] + t[0] * u + n[0] * v, c[1] + t[1] * u + n[1] * v) for u, v in ((0.52, 0), (-0.08, 0.40), (-0.08, -0.40))], mat, 0.24, 0.26, 0.12)


def up_arrow(mat, x, y, w, h, z=0.1):
    puff([(x, y + h), (x + w, y + h * 0.42), (x + w * 0.46, y + h * 0.42), (x + w * 0.46, y), (x - w * 0.46, y), (x - w * 0.46, y + h * 0.42), (x - w, y + h * 0.42)], mat, 0.2, 0.16, z)


def leafs(mat, s=1.0):
    for k, a, l in ((1, 48, 0.95), (-1, -48, 0.80)):
        a = math.radians(a)
        pts = spline([(0, 0, 1), (0.30, 0.25), (0.27, 0.62), (0, 1.0, 1), (-0.27, 0.62), (-0.30, 0.25)])
        puff([((x * math.cos(a) + y * math.sin(a)) * l * s, (-x * math.sin(a) + y * math.cos(a)) * l * s + 0.05) for x, y in pts], mat, 0.22, 0.26, 0.15)


def beginner():
    die(1.05, (0, 0, 0), en("#fbf7ee"), en("#2b3a55"))


def one_more():
    """다시 도는 화살표 안에 주사위: 화살표만으로는 새로고침 단추다"""
    arrow_ring(en("#2f9bff"), 0.74, k=0.12)
    die(0.62, (0, 0, 0.3), en("#fbf7ee"), en("#d8323c"))


def sprout():
    rod((0, -0.9, 0.1), (0, 0.1, 0.15), 0.10, en("#4fae3a"), 0.08)
    leafs(en("#6fd043"))


def tea():
    c = en("#fff4e2")
    lathe(round_profile([(0, -0.55), (0.42, -0.52), (0.66, -0.1), (0.70, 0.22), (0.62, 0.22), (0.56, -0.05), (0, -0.2)], 0.04, 4), (0, 0, 0), c).rotation_euler = (math.radians(24), 0, 0)
    tube([(x + 0.66, y - 0.1, 0) for x, y in arc(0.26, -10, 190)], 0.08, c)
    lathe([(0, 0.10), (0.60, 0.10)], (0, 0, 0), en("#b5652a")).rotation_euler = (math.radians(24), 0, 0)
    lathe(round_profile([(0, -0.68), (0.85, -0.60), (0.85, -0.54), (0, -0.6)], 0.02, 3), (0, 0, 0), en("#5fb0a8")).rotation_euler = (math.radians(24), 0, 0)
    for x in (-0.2, 0.18):
        tube([(x + 0.09 * math.sin(i * 0.9), 0.48 + i * 0.09, 0.2) for i in range(6)], 0.05, P("steam", "#ffffff", 0.8), smooth_curve=True)


def target():
    for r, c, z in ((0.88, "#e5383b", 0.0), (0.62, "#ffffff", 0.08), (0.38, "#e5383b", 0.16), (0.15, "#ffd23c", 0.24)):
        lathe(round_profile([(0, 0), (r, 0), (r, 0.12), (0, 0.14)], 0.04, 4), (0, 0, z), en(c)).rotation_euler = (math.pi / 2, 0, 0)
    rod((0.88, 0.92, 0.75), (0.02, 0.02, 0.42), 0.055, en("#7a4a20"), 0.05)
    for a in (0.0, 0.16):
        puff([(0.62 + a, 0.64 + a), (0.66 + a, 0.98 + a * 0.4), (0.80 + a, 0.80 + a), (0.98 + a * 0.4, 0.66 + a)], en("#2f9bff"), 0.05, 0.08, 0.62)


def stairs():
    """1 다음 2: 이어지는 눈의 큰 주사위 둘"""
    d = en("#1d3f7a")
    for x, y, z, c, dots in ((-0.32, -0.32, 0.2, "#fbf7ee", ((0, 0),)), (0.36, 0.36, -0.3, "#ffd35a", ((-0.22, 0.22), (0.22, -0.22)))):
        box((1.20, 1.20, 0.5), (x, y, z), en(c), 0.2, 6)
        for u, v in dots:
            ball(0.17 if len(dots) == 1 else 0.14, (x + u + (0.12 if len(dots) > 1 else 0), y + v + (0.12 if len(dots) > 1 else 0), z + 0.25), en("#e5383b") if len(dots) == 1 else d, (1, 1, 0.4), 20)


def comeback():
    """바닥까지 떨어졌다가 되튀어 솟는 길: 파랗게 식은 내리막이 바닥에서 불꽃색 화살로 바뀐다"""
    blue, fire = en("#4f86e8"), en("#ff6a1a")
    def way(t):  # 내리막 반쪽과 오르막 반쪽을 둥근 바닥으로 잇는다
        s = 2 * t - 1
        return -0.27 + 0.65 * s, -0.70 + 1.02 * (math.sqrt(s * s + 0.045) - 0.212) * 1.28
    tube([(*way(0.02 + 0.44 * k / 16), 0.10) for k in range(17)], 0.155, blue, res=10)
    ball(0.155, (*way(0.02), 0.10), blue, seg=24)
    tube([(*way(0.40 + 0.58 * k / 24), 0.16) for k in range(25)], 0.20, fire, res=10)
    ball(0.20, (*way(0.40), 0.16), fire, seg=24)
    a = math.radians(-32)
    puff([(0.40 + x * math.cos(a) - y * math.sin(a), 0.40 + x * math.sin(a) + y * math.cos(a)) for x, y in ((0, 0.72), (0.56, -0.10), (-0.56, -0.10))], fire, 0.24, 0.20, 0.10)
    for x, y, q in ((-0.62, -0.92, 0.10), (-0.16, -1.00, 0.12), (0.26, -0.84, 0.09)):  # 바닥을 친 자리의 불티
        ball(q, (x, y, 0.16), en("#ffc83a"), seg=20)


def ice():
    m = P("ice", "#7fd4ff", 0.08, coat=1, sss=0.4, sss_color="#e8fbff", emit="#3fb0ff", emit_strength=0.15)
    o = box((1.22, 1.22, 1.22), (0, -0.05, 0), m, 0.15, 6)
    o.rotation_euler = (math.radians(26), 0, math.radians(-36))
    shape([(-0.52, 0.12), (-0.40, 0.08), (-0.40, -0.40), (-0.52, -0.34)], emissive("hl", "#ffffff", 1.2), 0.01, 0.01, 1.2)


def chest():
    w, g = P("wood", "#a4602c", 0.5, coat=0.4), gold()
    box((1.6, 0.72, 0.9), (0, -0.42, 0), w, 0.07, 4)
    lathe(round_profile([(0, -0.8), (0.46, -0.8), (0.46, 0.8), (0, 0.8)], 0.05, 4), (0, 0.02, -0.02), w).rotation_euler = (0, math.pi / 2, 0)
    for x in (-0.6, 0.6):
        box((0.18, 0.78, 0.98), (x, -0.42, 0), g, 0.04, 3)
        lathe(round_profile([(0.44, -0.09), (0.51, -0.09), (0.51, 0.09), (0.44, 0.09)], 0.02, 3), (x, 0.02, -0.02), g).rotation_euler = (0, math.pi / 2, 0)
    box((1.68, 0.11, 1.0), (0, -0.05, 0), g, 0.03, 3)
    box((0.34, 0.38, 0.16), (0, -0.14, 0.5), g, 0.06, 4)
    ball(0.07, (0, -0.12, 0.6), en("#3a1c10"), (1, 1.4, 0.5), 16)


def hat():
    m = en("#6a3fe0", 0.45)
    lathe(round_profile([(0, 0.95), (0.05, 0.92), (0.22, 0.45), (0.42, -0.15), (0.54, -0.55), (0, -0.55)], 0.03, 3), (0.06, 0, 0), m).rotation_euler = (math.radians(16), math.radians(12), 0)
    lathe(round_profile([(0, -0.66), (0.98, -0.62), (0.98, -0.55), (0.5, -0.50), (0, -0.45)], 0.03, 3), (0, 0, 0), m).rotation_euler = (math.radians(22), 0, 0)
    lathe(round_profile([(0.50, -0.50), (0.58, -0.50), (0.54, -0.28), (0.46, -0.28)], 0.02, 3), (0, 0, 0), gold()).rotation_euler = (math.radians(20), math.radians(4), 0)
    shape([(0.08 + x, 0.12 + y) for x, y in ring_pts(5, 0.26, 0.12)], en("#ffd84a"), 0.03, 0.03, 0.42)


def crown():
    g = gold()
    puff([(-0.72, -0.5), (0.72, -0.5), (0.90, 0.36), (0.42, 0.0), (0, 0.64), (-0.42, 0.0), (-0.90, 0.36)], g, 0.24, 0.2, 0.0)
    box((1.5, 0.26, 0.4), (0, -0.52, 0.1), g, 0.08)
    for x, y in ((-0.90, 0.42), (0, 0.72), (0.90, 0.42)):
        ball(0.14, (x, y, 0.12), en("#fff1dc"), seg=24)
    for x, c in ((-0.45, "#2f7cf0"), (0, "#ea2540"), (0.45, "#2f7cf0")):
        ball(0.12, (x, -0.5, 0.31), en(c, 0.08), (1.1, 0.9, 0.6), 24)


def fire_die():
    for k, y, z, c, e in ((1.32, 0.16, -0.5, "#f0360e", 0.7), (0.92, 0.02, -0.36, "#ffb02a", 1.2)):
        puff(spline([(p[0] * k, p[1] * k + y, *p[2:]) for p in FIRE]), P("f" + c, c, 0.2, coat=1, emit=c, emit_strength=e), 0.16, 0.26, z)
    die(0.78, (0, -0.30, 0.3), en("#fff7ea"), en("#8a1408"))


def hand():
    """활짝 편 황금 손"""
    g = gold()
    puff(spline([(-0.44, 0.10), (0.44, 0.16), (0.50, -0.30), (0.26, -0.92), (-0.26, -0.92), (-0.50, -0.36)]), g, 0.30, 0.34, 0.0)
    for x, a, l in ((-0.40, -13, 0.62), (-0.13, -4, 0.80), (0.15, 4, 0.76), (0.41, 13, 0.56)):
        q = math.radians(a)
        p, e = (x, 0.06, 0.14), (x + l * math.sin(q), 0.06 + l * math.cos(q), 0.14)
        rod(p, e, 0.155, g, 0.14); ball(0.14, e, g, seg=24)
    rod((0.36, -0.42, 0.16), (0.82, -0.02, 0.18), 0.17, g, 0.145); ball(0.145, (0.82, -0.02, 0.18), g, seg=24)


def boat():
    """종이배"""
    m, d = en("#ffffff", 0.5), en("#ff6a5a", 0.45)
    shape([(0, 0.86), (0.52, -0.22), (0, -0.30)], d, 0.03, 0.02, 0.0); shape([(0, 0.86), (0, -0.30), (-0.52, -0.22)], m, 0.03, 0.02, 0.0)
    puff([(-0.98, -0.02), (-0.4, -0.26), (0, -0.16), (0.4, -0.26), (0.98, -0.02), (0.56, -0.66), (-0.56, -0.66)], en("#2f6fd0", 0.45), 0.12, 0.3, 0.1)
    tube([(-0.95 + 0.19 * i, -0.72 + 0.07 * math.sin(i * 1.26), 0.2) for i in range(11)], 0.09, en("#2f9bff"), smooth_curve=True)


def hammer(head="#dfe6ef", spark=True):
    rod((-0.62, -0.88, 0.0), (0.22, 0.34, 0.0), 0.12, P("wood", "#b06a32", 0.5, coat=0.5), 0.10)
    o = box((1.05, 0.50, 0.5), (0.30, 0.42, 0.05), P("steel" + head, head, 0.26, 1.0), 0.09, 5)
    o.rotation_euler = (0, math.radians(35), 0)
    if spark:
        shape([(-0.52 + x, 0.62 + y) for x, y in ring_pts(4, 0.36, 0.11)], P("sp", "#ffd84a", 0.3, emit="#ffd23c", emit_strength=0.8), 0.03, 0.03, 0.2)


def dicer():
    die(0.98, (-0.18, -0.24, -0.1), en("#fbf7ee"), en("#c22f2f"))
    rod((0.92, 0.95, 0.7), (0.38, 0.32, 0.66), 0.13, en("#b5442a"), 0.10)
    rod((0.40, 0.34, 0.66), (0.10, 0.00, 0.62), 0.07, silver(), 0.045)


def star(c=None):
    puff([(x, y - 0.04) for x, y in ring_pts(5, 0.98, 0.46)], c or gold(), 0.34, 0.42, 0.0)


def lucky():
    """꼬리를 끄는 행운의 별"""
    for k, c in ((-0.26, "#ff6b8a"), (0.0, "#ffd23c"), (0.26, "#4fc3ff")):
        rod((-0.92 + 0.6 * k, -0.92 - 0.6 * k, -0.1), (0.10 + 0.7 * k, 0.10 - 0.7 * k, 0), 0.05, en(c), 0.14)
    puff([(x * 0.76 + 0.24, y * 0.76 + 0.22) for x, y in ring_pts(5, 0.98, 0.50, 0.2)], gold(), 0.30, 0.34, 0.1)


def anchor():
    m = gold()
    tube([(x, y + 0.72, 0.1) for x, y in arc(0.19, 0, 360)], 0.08, m)
    rod((0, 0.54, 0.1), (0, -0.78, 0.1), 0.12, m)
    rod((-0.42, 0.30, 0.1), (0.42, 0.30, 0.1), 0.10, m)
    tube([(x, y - 0.05, 0.1) for x, y in arc(0.74, 105, 255)], 0.12, m)
    for s in (-1, 1):
        puff([(s * 0.96, 0.05), (s * 0.94, -0.42), (s * 0.48, -0.26)][::-s], m, 0.18, 0.2, 0.0)


def wheel():
    w, g = P("wood", "#a4602c", 0.4, coat=0.8), gold()
    tube([(x, y, 0.1) for x, y in arc(0.56, 0, 360, 48)], 0.13, w)
    for i in range(8):
        a = TAU * i / 8
        rod((0, 0, 0.1), (0.94 * math.sin(a), 0.94 * math.cos(a), 0.1), 0.065, w, 0.085)
    ball(0.22, (0, 0, 0.2), g, (1, 1, 0.6), 32)


def seasons():
    """제독의 모자"""
    n, g = en("#c4283a", 0.5), gold()
    pts = spline([(-0.98, -0.40, 1), (-0.70, 0.18), (-0.28, 0.40), (0, 0.66), (0.28, 0.40), (0.70, 0.18), (0.98, -0.40, 1), (0.5, -0.30), (0, -0.24), (-0.5, -0.30)])
    puff(pts, n, 0.34, 0.4, 0.0)
    tube([(x, y, 0.10) for x, y in pts[: 14 * 6 + 1]], 0.075, g)
    tube([(x, y, 0.16) for x, y in pts[14 * 6:]], 0.075, g)
    ball(0.21, (0, 0.10, 0.36), en("#ffffff"), (1, 1, 0.5), 32)
    shape([(x, y + 0.10) for x, y in ring_pts(5, 0.20, 0.09)], g, 0.03, 0.03, 0.50)


def club300():
    """리본에 매단 큰 금메달"""
    for s, c in ((-1, "#e5383b"), (1, "#2f6fe0")):
        puff([(s * 0.05, 0.10), (s * 0.44, 0.98), (s * 0.90, 0.98), (s * 0.44, 0.02)][::-s], en(c), 0.10, 0.12, -0.1)
    lathe(round_profile([(0, 0), (0.70, 0), (0.70, 0.18), (0.54, 0.22), (0.50, 0.12), (0, 0.12)], 0.04, 4), (0, -0.28, 0), gold()).rotation_euler = (math.pi / 2, 0, 0)
    puff([(x, y - 0.28) for x, y in ring_pts(5, 0.44, 0.21)], en("#ff3b5c"), 0.16, 0.2, 0.12)


def club310():
    """왕관을 얹은 푸른 방패"""
    out = [(-0.72, 0.36), (0, 0.50), (0.72, 0.36), (0.66, -0.30), (0.36, -0.72), (0, -0.96, 1), (-0.36, -0.72), (-0.66, -0.30)]
    puff(spline(out), gold(), 0.20, 0.18, -0.1); puff(spline([(x * 0.76, y * 0.76 - 0.06, *r) for x, y, *r in out]), en("#1f66e0"), 0.16, 0.24, 0.06)
    shape([(x, y - 0.20) for x, y in ring_pts(5, 0.36, 0.17)], en("#ffffff"), 0.04, 0.04, 0.26)
    puff([(-0.44, 0.44), (0.44, 0.44), (0.56, 0.92), (0.24, 0.70), (0, 1.0), (-0.24, 0.70), (-0.56, 0.92)], gold(), 0.18, 0.14, 0.12)


def gems():
    """부채처럼 편 수집 카드 석 장"""
    for a, x, y, z, c, f in ((24, -0.42, -0.02, -0.25, "#3fae6a", "#d8f5e0"), (0, 0.0, 0.10, -0.05, "#2f86ea", "#dcecff"), (-24, 0.42, -0.06, 0.15, "#d92f4a", "#fff3df")):
        t = math.radians(-a)
        rot = lambda q: [(x + px * math.cos(t) + py * math.sin(t), y - px * math.sin(t) + py * math.cos(t)) for px, py in q]
        shape(rot(rrect(0.92, 1.34, 0.14, n=6)), en(c), 0.04, 0.03, z)
        shape(rot(rrect(0.70, 1.12, 0.08, n=6)), en(f, 0.5), 0.02, 0.01, z + 0.08)
    puff([(0.42 + px * math.cos(-t) - py * math.sin(-t), -0.06 + px * math.sin(-t) + py * math.cos(-t)) for px, py in ring_pts(5, 0.36, 0.17)], gold(), 0.12, 0.12, 0.27)


def gem(c, r=0.9, y=0.0, x=0.0):
    """위가 평평한 보석: 각진 면마다 다른 빛"""
    me, bm = bpy.data.meshes.new("gem"), bmesh.new()
    n, up = 8, lambda rr, a, yy, zz=1.0: bm.verts.new(V(rr * math.sin(a), yy, rr * math.cos(a) * zz))
    t = [up(r * 0.60, TAU * (i + 0.5) / n, y + r * 0.62) for i in range(n)]
    g = [up(r * 1.02, TAU * i / n, y + r * 0.22) for i in range(n)]
    b = bm.verts.new(V(0, y - r * 0.92, 0))
    bm.faces.new(t)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((g[i], t[i], g[j])); bm.faces.new((t[i], t[j], g[j])); bm.faces.new((g[i], g[j], b))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    m, nt, bs = _mat_of("gem" + c)
    lw, rp = nt.nodes.new("ShaderNodeLayerWeight"), nt.nodes.new("ShaderNodeValToRGB")
    lw.inputs[0].default_value = 0.55
    rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = srgb("#ffffff"), srgb(c)
    nt.links.new(lw.outputs["Facing"], rp.inputs[0]); nt.links.new(rp.outputs[0], bs.inputs["Base Color"]); nt.links.new(rp.outputs[0], bs.inputs["Emission Color"])
    bs.inputs["Emission Strength"].default_value, bs.inputs["Roughness"].default_value, bs.inputs["Coat Weight"].default_value, bs.inputs["Metallic"].default_value = 0.25, 0.08, 1, 0.3
    o = link(bpy.data.objects.new("gem", me), m)
    o.location, o.rotation_euler = V(x, 0, 0), (math.radians(20), 0, 0.2)
    bevel(o, 0.014, 2)


def check(ring=True):
    if ring:
        puff(ring_pts(12, 0.96, 0.82), en("#25b36a"), 0.14, 0.16, 0.0)
    tube([(-0.42, 0.0, 0.32), (-0.10, -0.34, 0.32), (0.46, 0.36, 0.32)], 0.13, en("#ffffff"), res=8)


def swords():
    for s in (-1, 1):
        a, b = (s * -0.80, -0.80), (s * 0.80, 0.86)
        d = (s * 0.694, 0.72)
        at = lambda k: (a[0] + d[0] * k, a[1] + d[1] * k)
        n = (-d[1], d[0])
        z = 0.16 if s > 0 else 0.0
        q, r, t = at(0.55), at(1.9), at(2.24)
        puff([(q[0] + n[0] * 0.13, q[1] + n[1] * 0.13), (r[0] + n[0] * 0.13, r[1] + n[1] * 0.13), t, (r[0] - n[0] * 0.13, r[1] - n[1] * 0.13), (q[0] - n[0] * 0.13, q[1] - n[1] * 0.13)], silver(), 0.12, 0.12, z)
        rod((*at(0.0), z + 0.05), (*at(0.5), z + 0.05), 0.09, en("#8a2b2b"))
        g = at(0.52)
        rod((g[0] + n[0] * 0.32, g[1] + n[1] * 0.32, z + 0.08), (g[0] - n[0] * 0.32, g[1] - n[1] * 0.32, z + 0.08), 0.085, gold())
        ball(0.12, (*at(-0.04), z + 0.05), gold(), seg=20)


def robot():
    m, d = P("body", "#c9d6e6", 0.3, 0.5, coat=1), en("#18263c")
    box((1.35, 1.05, 0.8), (0, -0.12, 0), m, 0.24, 8)
    box((1.05, 0.56, 0.1), (0, -0.05, 0.42), d, 0.05, 6)
    for s in (-1, 1):
        ball(0.15, (s * 0.27, -0.03, 0.47), P("eye", "#5ff2ff", 0.2, emit="#35e4ff", emit_strength=1.4), (1, 1.15, 0.4), 24)
        ball(0.17, (s * 0.74, -0.12, 0), en("#ff6a4d"), (0.7, 1.2, 1.2), 24)
    rod((0, 0.38, 0), (0, 0.72, 0), 0.06, m)
    ball(0.15, (0, 0.80, 0), en("#ff6a4d"), seg=24)


def podium():
    """달인의 우승컵"""
    g = gold()
    lathe(round_profile([(0, 0.02), (0.16, 0.02), (0.44, 0.24), (0.60, 0.92), (0.50, 0.92), (0.40, 0.5), (0, 0.4)], 0.03, 4), (0, 0, 0), g).rotation_euler = (math.radians(12), 0, 0)
    lathe(round_profile([(0, -0.62), (0.40, -0.62), (0.34, -0.48), (0.10, -0.36), (0.12, 0.04), (0, 0.04)], 0.03, 4), (0, 0, 0), g).rotation_euler = (math.radians(12), 0, 0)
    for s in (-1, 1):
        tube([(s * (0.50 + x), 0.50 + y, 0) for x, y in arc(0.27, 0, 180, 16)], 0.075, g)
    box((0.96, 0.32, 0.6), (0, -0.78, 0), en("#8a3b2b"), 0.08, 5)
    shape([(x, 0.52 + y) for x, y in ring_pts(5, 0.25, 0.12)], en("#ff4b5c"), 0.03, 0.04, 0.56)


def bolt(c="#ffcf2e"):
    puff([(0.26, 0.96), (-0.62, -0.10), (-0.06, -0.10), (-0.30, -0.96), (0.64, 0.22), (0.10, 0.22)], en(c), 0.26, 0.24, 0.0)


def quick():
    bolt()
    for y, x in ((0.42, -0.5), (-0.52, -0.62)):
        rod((x - 0.38, y, 0.1), (x + 0.02, y, 0.1), 0.07, en("#5fc0f7"), 0.03)


def calendar():
    box((1.5, 1.45, 0.3), (0, -0.10, 0), en("#ffffff"), 0.12, 6)
    box((1.5, 0.42, 0.34), (0, 0.45, 0.01), en("#ff5a5f"), 0.10, 6)
    for x in (-0.38, 0.38):
        rod((x, 0.52, 0.2), (x, 0.92, 0.2), 0.08, silver())
    tube([(-0.38, -0.22, 0.26), (-0.10, -0.50, 0.26), (0.42, 0.06, 0.26)], 0.12, en("#25b36a"), res=8)


def tornado():
    for i, (r, x, y) in enumerate(((0.92, 0.0, 0.70), (0.72, 0.10, 0.34), (0.52, -0.04, 0.0), (0.34, 0.08, -0.34), (0.18, -0.02, -0.68))):
        o = ball(1, (x, y, 0), en(("#7fd4ff", "#4fb4f5", "#2f90e6", "#2a6fd6", "#2550b8")[i]), (r, 0.20, r * 0.6), 40)
        o.rotation_euler = (math.radians(18), math.radians(-6 + 5 * (i % 2)), 0)


def mountain():
    """꼭대기에 깃발을 꽂은 봉우리"""
    puff([(-0.95, -0.86), (-0.14, 0.52), (0.95, -0.86)], en("#5f7fae", 0.5), 0.40, 0.55, 0.0)
    puff([(-0.14, 0.52), (0.18, 0.11), (0.02, 0.17), (-0.10, -0.06), (-0.22, 0.15), (-0.39, 0.09)], en("#ffffff", 0.5), 0.26, 0.3, 0.12)
    rod((-0.14, 0.45, 0.3), (-0.14, 1.0, 0.3), 0.045, gold())
    puff([(-0.12, 1.0), (0.62, 0.78), (-0.12, 0.54)], en("#ff3b46"), 0.10, 0.14, 0.3)


def compass():
    lathe(round_profile([(0, 0), (0.92, 0), (0.92, 0.18), (0.74, 0.20), (0.70, 0.1), (0, 0.1)], 0.04, 4), (0, 0, -0.1), gold()).rotation_euler = (math.pi / 2, 0, 0)
    lathe(round_profile([(0, 0), (0.70, 0), (0.70, 0.02), (0, 0.02)], 0.01, 2), (0, 0, 0.01), en("#f5efe0")).rotation_euler = (math.pi / 2, 0, 0)
    a = math.radians(40)
    rt = lambda q: [(x * math.cos(a) + y * math.sin(a), -x * math.sin(a) + y * math.cos(a)) for x, y in q]
    puff(rt([(0, 0.62), (0.18, 0), (-0.18, 0)]), en("#e5383b"), 0.12, 0.14, 0.08); puff(rt([(0, -0.62), (-0.18, 0), (0.18, 0)]), en("#33507e"), 0.12, 0.14, 0.08)
    ball(0.09, (0, 0, 0.24), gold(), seg=20)


def chick():
    y = soft("#ffd23c", sheen=0.3)
    ball(0.5, (0, -0.14, 0), y, (1.62, 1.50, 1.3), 64)
    for s in (-1, 1):
        ball(0.095, (s * 0.30, 0.05, 0.62), en("#1a1012", 0.1), (0.9, 1.15, 0.5), 24)
        ball(0.5, (s * 0.76, -0.28, 0.1), y, (0.36, 0.62, 0.5), 32)
    ball(0.13, (0, -0.12, 0.70), en("#ff8a1e"), (1.25, 0.8, 0.9), 24)
    puff([(-0.34, 0.50), (0.34, 0.50), (0.42, 0.92), (0.19, 0.70), (0, 1.0), (-0.19, 0.70), (-0.42, 0.92)], gold(), 0.14, 0.12, 0.10)


def myth():
    """금관을 쓴 보랏빛 보석"""
    gem("#a52cff", 0.80, -0.30)
    puff([(-0.52, 0.30), (0.52, 0.30), (0.68, 0.96), (0.28, 0.64), (0, 1.0), (-0.28, 0.64), (-0.68, 0.96)], gold(), 0.22, 0.18, 0.35)
    for x, y in ((-0.66, 0.92), (0, 0.97), (0.66, 0.92)):
        ball(0.08, (x * 0.96, y * 0.96, 0.62), en("#ff4f8a"), seg=16)


def snow():
    ice_ = P("ice", "#3fa4f5", 0.2, coat=1)
    for i in range(6):
        a = TAU * i / 6
        at = lambda r, o=0.0, z=0.1: (r * math.sin(a) + o * math.cos(a), r * math.cos(a) - o * math.sin(a), z)
        rod(at(0), at(0.94), 0.10, ice_, 0.07)
        for s in (-1, 1):
            rod(at(0.50), at(0.72, s * 0.28), 0.07, ice_, 0.045)


# 닉네임 효과 곁의 조각
def sprig():
    leafs(en("#7ddc4a", 0.35), 0.96)
    rod((0, -0.45, 0.1), (0, 0.12, 0.12), 0.07, en("#4fae3a"), 0.06)


def leaf():
    puff([(x * math.cos(0.7) + y * math.sin(0.7), -x * math.sin(0.7) + y * math.cos(0.7)) for x, y in spline([(0, -0.95, 1), (0.44, -0.3), (0.40, 0.35), (0, 0.95, 1), (-0.40, 0.35), (-0.44, -0.3)])], en("#8fdc4d", 0.35), 0.24, 0.4, 0.0)
    rod((-0.62, -0.72, 0.24), (0.52, 0.60, 0.26), 0.045, en("#e6ff9a"), 0.02)


def sun():
    puff(ring_pts(12, 0.99, 0.72), P("ray", "#ff9a1e", 0.35, coat=0.6, emit="#ff7a10", emit_strength=0.5), 0.14, 0.2, -0.1)
    ball(0.60, (0, 0, 0.0), P("sun", "#ffd23c", 0.3, coat=1, emit="#ffb52e", emit_strength=0.5), (1, 1, 0.6), 48)


def cloud():
    m = P("cloud", "#ffffff", 0.8, sss=0.4, sss_color="#d8e8ff")
    for x, y, q in ((-0.52, -0.20, 0.42), (-0.12, 0.14, 0.56), (0.40, 0.02, 0.46), (0.68, -0.28, 0.30), (0.10, -0.30, 0.46)):
        ball(q, (x, y, 0), m, (1, 0.92, 0.7), 40)


EMBLEM = {"beginner": beginner, "one_more": one_more, "yacht_sprout": sprout, "easygoing": tea, "bonus_hunter": target, "straight_master": stairs, "comeback": comeback, "cool_head": ice, "collector": chest, "odds_wizard": hat, "table_master": crown, "legend_roll": fire_die, "golden_hand": hand,
          "rookie": boat, "dicer": dicer, "lucky_star": lucky, "streak30": anchor, "streak100": wheel, "streak365": seasons, "300": club300, "310": club310, "perfect": check, "ach.veteran": swords, "ach.ai_hunter": robot, "ach.upper": podium, "ach.quick": quick,
          "ach.collector": gems, "ach.upgrader": hammer, "ach.diligent": calendar, "ach.storm": tornado, "ach.upper80": mountain, "ach.straight": compass, "ach.flawless": lambda: gem("#8fdcff"), "ach.underdog": chick, "ach.mythic": myth, "christmas": snow,
          "_sprig": sprig, "_leaf": leaf, "_sun": sun, "_star": star, "_cloud": cloud}

# ---------------------------------------------------------------- 명패
BW, BH = 2.7, 1.0  # 몸체 54x20px
panel = lambda mat, r, grow=0.0, bev=0.1, depth=0.05, z=0.0: shape(rrect(2 * (BW + grow), 2 * (BH + grow), max(0.02, r + grow), n=14), mat, depth, bev, z, seg=8)


def cut(c, grow=0.0):
    """귀를 비스듬히 깎은 윤곽"""
    w, h = BW + grow, BH + grow
    return [(-w + c, -h), (w - c, -h), (w, -h + c), (w, h - c), (w - c, h), (-w + c, h), (-w, h - c), (-w, -h + c)]


def field(top, low):
    """명패 바닥: 하늘빛 반사로 색이 바래지 않게 반사를 끄고, 위가 밝은 색으로 깊이를 준다"""
    m, t, b = _mat_of("field" + top)
    tc, sp, e = (t.nodes.new("ShaderNode" + n) for n in ("TexCoord", "SeparateXYZ", "ValToRGB"))
    t.links.new(tc.outputs["Generated"], sp.inputs[0]); t.links.new(sp.outputs["Y"], e.inputs[0]); t.links.new(e.outputs[0], b.inputs["Base Color"])
    e.color_ramp.elements[0].color, e.color_ramp.elements[1].color = srgb(low), srgb(top)
    b.inputs["Roughness"].default_value, b.inputs["Specular IOR Level"].default_value = 1.0, 0.0
    return m


def common():
    panel(P("wood", "#b98350", 0.5, coat=0.5), 0.45, 0, 0.12); panel(P("in", "#f6e6cb", 0.75), 0.45, -0.17, 0.05, 0.02, 0.14)


def rare():
    panel(silver(), 0.98, 0, 0.14); panel(field("#2f86ea", "#0f3f96"), 0.98, -0.18, 0.07, 0.03, 0.12)


def epic():
    shape(cut(0.55), P("g", "#c9a4ff", 0.22, 1.0), 0.05, 0.13, 0, seg=8); shape(cut(0.48, -0.19), field("#7a45ea", "#34107f"), 0.03, 0.08, 0.12, seg=8)


def legendary():
    """두꺼운 금테와 귀마다 박힌 루비"""
    shape(cut(0.36, 0.14), gold(), 0.07, 0.24, 0, seg=8); panel(field("#d42a42", "#7a0c20"), 0.16, -0.20, 0.07, 0.03, 0.27)
    for sx in (-1, 1):
        o = lathe(round_profile([(0, 0), (0.40, 0), (0.40, 0.16), (0.26, 0.22), (0, 0.22)], 0.04, 4), (sx * (BW + 0.02), 0, 0.22), gold())
        o.rotation_euler = (math.pi / 2, 0, 0)
        ball(0.26, (sx * (BW + 0.02), 0, 0.46), P("ruby", "#ff2f4a", 0.05, coat=1, emit="#d4152f", emit_strength=0.4), (1, 1, 0.6), 32)
        for sy in (-1, 1):
            ball(0.24, (sx * (BW - 0.02), sy * (BH - 0.02), 0.2), gold(), seg=32)


def special():
    """업적으로만 얻는 칭호: 청동 테에 밧줄, 짙은 남색 바닥"""
    m = P("bronze", "#eda866", 0.3, 0.85, coat=0.5)
    panel(m, 0.4, 0, 0.12); panel(field("#38699f", "#173558"), 0.3, -0.22, 0.06, 0.03, 0.12)


def hidden():
    """숨은 업적의 칭호: 금테와 밤하늘색 바닥, 아래위 가운데의 금 장식"""
    g = gold()
    shape(cut(0.42, 0.06), g, 0.06, 0.18, 0, seg=8); shape(cut(0.36, -0.17), field("#3a2f63", "#120c2a"), 0.03, 0.08, 0.2, seg=8)
    for sy in (-1, 1):
        for sx in (-1, 1):
            ball(0.17, (sx * (BW - 0.30), sy * (BH - 0.16), 0.22), g, seg=24)


def frost():
    m = P("ice", "#cfefff", 0.12, coat=1, sss=0.5, emit="#8fd4ff", emit_strength=0.2)
    panel(m, 0.6, 0, 0.12); panel(field("#ffffff", "#d3ecfb"), 0.6, -0.19, 0.06, 0.03, 0.12)


PLATE = dict(common=common, rare=rare, epic=epic, legendary=legendary, special=special, hidden=hidden, frost=frost)


def light():
    for pos, e, size, c in (((-4, 5.5, 7.5), 2.7, 22, "#fff3e0"), ((5, -2, 6), 0.5, 40, "#cfe0ff")):
        d = bpy.data.lights.new("sun", "SUN")
        d.energy, d.angle, d.color = e, math.radians(size), srgb(c)[:3]
        o = bpy.data.objects.new("sun", d)
        S().collection.objects.link(o)
        o.location = V(*pos)
        o.rotation_euler = (V(0, 0, 0) - V(*pos)).to_track_quat("-Z", "Y").to_euler()
    world("#dfe8ff", 0.62)


if __name__ == "__main__":
    kind, what, out, spp = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]) if sys.argv[4].isdigit() else 0
    if kind == "pack":  # titles.py pack <상징 폴더> <명패 폴더> <자산 폴더>
        from PIL import Image
        import json
        names, C, N = list(EMBLEM), 72, 7
        dst = sys.argv[4]
        old = f"{dst}/emblems.webp"
        sheet = Image.open(old).convert("RGBA") if os.path.exists(old) else Image.new("RGBA", (N * C, -(-len(names) // N) * C))
        for i, n in enumerate(names):
            if not os.path.exists(f"{what}/{n}.png"):
                continue
            sheet.paste(Image.open(f"{what}/{n}.png").convert("RGBa").resize((C, C), Image.LANCZOS).convert("RGBA"), (i % N * C, i // N * C))
        os.makedirs(dst, exist_ok=True)
        sheet.save(f"{dst}/emblems.webp", quality=88, method=6)
        json.dump(names, open(f"{dst}/emblems.json", "w"))
        for n in PLATE:
            if not os.path.exists(f"{out}/{n}.png"):
                continue  # 다시 구운 것만 바꾼다
            im = np.asarray(Image.open(f"{out}/{n}.png").convert("RGBA")).astype(np.float32)
            h, w = im.shape[:2]
            # 양 끝은 그대로, 결이 없는 가운데는 미리 길게 늘여 둔다. 화면에서는 왼쪽 절반과 오른쪽 절반을 겹쳐 보여 이음매가 없다. 그림자는 겹치면 짙어지므로 굽지 않고 화면에서 준다
            im = np.concatenate([im[:, :w // 2], np.repeat(im[:, w // 2:w // 2 + 1], 960 - w, 1), im[:, w // 2:]], 1)
            Image.fromarray(im.astype(np.uint8)).resize((720, 84), Image.LANCZOS).save(f"{dst}/plate-{n}.webp", quality=88, method=6, exact=True)
        sys.exit()
    table, size = (EMBLEM, (96, 96)) if kind == "emblem" else (PLATE, (256, 112))
    os.makedirs(out, exist_ok=True)
    for name in table if what == "all" else what.split(","):
        reset(spp, size, transparent=True, bounces=6)
        S().view_settings.view_transform, S().view_settings.look = "Standard", "None"
        light()
        table[name]()
        if kind == "emblem":
            camera((0, 0, 20), (0, 0, 0), 30, 2.16)
            area((-2, 4, 6), (0, 0, 0), (5, 4), 220, "#fff6e8")
        else:
            camera((0, 0, 30), (0, 0, 0), 30, 2.8)
        render(f"{out}/{name}.png")
        print(name, flush=True)
