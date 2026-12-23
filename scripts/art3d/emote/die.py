"""다이 캐릭터: 현재 그림(C 원안)의 색·비율·연기를 그대로 두고 입체로 만든 비교 후보.
몸과 얼굴을 평평한 기준 자세에서 만든 뒤 같은 변형 함수로 함께 구부리므로, 찌그러지고 늘어나도 얼굴이 몸에서 뜨지 않는다.
사용: python die.py <banzai|teary|jaw_drop> <출력 폴더> <샘플> <해상도> [시작:끝:간격]"""
import math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../lib"))
import numpy as np
from scipy.interpolate import PchipInterpolator
from yl3d import *
from mathutils import Euler

FPS, FRAMES = 15, 36
W, H, D, R = 1.0, 0.98, 0.92, 0.24  # 반폭·반높이·반깊이·모서리


# ---------------------------------------------------------------- 모양
class Shape:
    """기준 자세의 점들과 면. pose()가 매 칸 점을 옮긴다"""

    def __init__(s, name, pts, faces, mat, solid=0.0, sub=0):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(V(*p)) for p in pts], [], faces)
        s.o = link(bpy.data.objects.new(name, me), mat)
        s.p = np.array(pts, float)
        for f in me.polygons:
            f.use_smooth = True
        if solid:
            m = s.o.modifiers.new("t", "SOLIDIFY")
            m.thickness, m.offset = solid, 0
            b = s.o.modifiers.new("b", "BEVEL")
            b.width, b.segments, b.limit_method, b.angle_limit = solid * 0.45, 3, "ANGLE", math.radians(50)
        if sub:
            m = s.o.modifiers.new("s", "SUBSURF")
            m.levels = m.render_levels = sub

    def set(s, q):
        w = np.empty((len(q), 3))
        w[:, 0], w[:, 1], w[:, 2] = q[:, 0], -q[:, 2], q[:, 1]
        s.o.data.vertices.foreach_set("co", w.ravel())
        s.o.data.update()


def body_pts(n=30):
    """모서리가 두툼하게 둥근 상자. 면 가운데도 아주 살짝 부풀어 말랑해 보인다"""
    pts, faces, key = [], [], {}
    g = np.linspace(-1, 1, n + 1)
    for ax in range(3):
        for sg in (-1, 1):
            idx = np.empty((n + 1, n + 1), int)
            for i, a in enumerate(g):
                for j, b in enumerate(g):
                    c = [0, 0, 0]
                    c[ax], c[(ax + 1) % 3], c[(ax + 2) % 3] = sg, a, b
                    k = tuple(round(x, 5) for x in c)
                    if k not in key:
                        h = np.array((W, H, D))
                        q = np.array(c) * h
                        inn = np.clip(q, -(h - R), h - R)
                        d = q - inn
                        p = inn + R * d / max(1e-9, np.linalg.norm(d))
                        puff = 1 + 0.035 * (1 - a * a) * (1 - b * b)
                        key[k] = len(pts)
                        pts.append(tuple(p * puff))
                    idx[i, j] = key[k]
            for i in range(n):
                for j in range(n):
                    f = (idx[i, j], idx[i + 1, j], idx[i + 1, j + 1], idx[i, j + 1])
                    faces.append(f if sg > 0 else f[::-1])
    return pts, faces


FRONT = lambda x, y: D * (1 + 0.035 * max(0, 1 - (x / W) ** 2) * max(0, 1 - (y / H) ** 2))


def disc(cx, cy, rx, ry, n=36, lift=0.012, face="z", dome=0.02, power=2.0):
    """얼굴 면에 얹히는 살짝 볼록한 원(초타원). face: z 앞, x 옆, y 위"""
    pts, faces, rows = [], [], []
    for k in range(5):
        r = k / 4
        row = []
        for i in range(n if k else 1):
            t = 2 * math.pi * i / n
            c, s = math.cos(t), math.sin(t)
            e = 2 / power
            x, y = cx + rx * r * math.copysign(abs(c) ** e, c), cy + ry * r * math.copysign(abs(s) ** e, s)
            z = lift + dome * (1 - r * r) - (0.03 if k == 4 else 0)
            row.append(len(pts))
            pts.append((x, y, FRONT(x, y) + z) if face == "z" else ((W + z + 0.03, y, x) if face == "x" else (x, H + z + 0.03, y)))
        rows.append(row)
    for i in range(n):
        faces.append((rows[0][0], rows[1][i], rows[1][(i + 1) % n]))
    for a, b in zip(rows[1:], rows[2:]):
        for i in range(n):
            j = (i + 1) % n
            faces.append((a[i], b[i], b[j], a[j]))
    return pts, faces


def cord(path, r, n=10, taper=0.35):
    """얼굴에 붙는 굵은 선(눈썹·웃는 눈·입): 끝이 둥글게 가늘어진다"""
    P = [np.array((x, y, FRONT(x, y) + 0.012)) for x, y in path]
    return sweep(P, [r * (taper + (1 - taper) * math.sin(math.pi * min(1, max(0, 0.5 + (i / (len(P) - 1) - 0.5) * 0.86)))) for i in range(len(P))], n)


def sweep(P, rad, n=12):
    pts, faces, rows = [], [], []
    up = np.array((0.0, 0.0, 1.0))
    for i, p in enumerate(P):
        t = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
        t = t / max(1e-9, np.linalg.norm(t))
        a = np.cross(t, up)
        a = a / max(1e-6, np.linalg.norm(a)) if np.linalg.norm(a) > 1e-4 else np.array((1.0, 0, 0))
        b = np.cross(a, t)
        rows.append([len(pts) + k for k in range(n)])
        for k in range(n):
            q = 2 * math.pi * k / n
            pts.append(tuple(p + rad[i] * (a * math.cos(q) + b * math.sin(q))))
    for u, v in zip(rows, rows[1:]):
        for k in range(n):
            j = (k + 1) % n
            faces.append((u[k], v[k], v[j], u[j]))
    for row, p, s in ((rows[0], P[0], 1), (rows[-1], P[-1], -1)):
        c = len(pts)
        pts.append(tuple(p))
        for k in range(n):
            j = (k + 1) % n
            faces.append((c, row[k], row[j]) if s > 0 else (c, row[j], row[k]))
    return pts, faces


def arc_path(cx, cy, w, h, n=22, a0=0.0, a1=math.pi):
    return [(cx + w * math.cos(a), cy + h * math.sin(a)) for a in np.linspace(a1, a0, n)]


def blob(name, balls, mat, voxel=0.028):
    """캡슐 몇 개를 한 덩어리로 녹여 붙인다(장갑·신발): 이음새 없는 하나의 형태"""
    objs = []
    for a, b, r0, r1 in balls:
        a, b = np.array(a, float), np.array(b, float)
        for t in np.linspace(0, 1, 7 if np.linalg.norm(b - a) > 1e-6 else 1):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=r0 + (r1 - r0) * t, location=V(*(a + (b - a) * t)))
            objs.append(bpy.context.object)
    select_all(objs)
    bpy.ops.object.join()
    o = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    m = o.modifiers.new("r", "REMESH")
    m.mode, m.voxel_size, m.use_smooth_shade = "VOXEL", voxel, True
    m = o.modifiers.new("s", "SMOOTH")
    m.factor, m.iterations = 0.5, 9
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.object
    o.data.materials.clear()
    o.data.materials.append(mat)
    for f in o.data.polygons:
        f.use_smooth = True
    m = o.modifiers.new("ss", "SUBSURF")
    m.levels = m.render_levels = 1
    o.name = name
    return o


def select_all(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


# ---------------------------------------------------------------- 자세
REST = dict(y=0, sy=1, bend=0, tilt=0, yaw=-0.42, twist=0, puff=0, lx=-1.55, ly=-0.15, lz=0.35, rx=1.55, ry=-0.15, rz=0.35, la=0, ra=0, fl=0, fr=0, flx=0, frx=0, open=0, blink=0, brow=0, tear=0, shake=0, sweat=0)


def track(keys):
    """{이름: [(초, 값), ...]} → 시간 함수. 단조 보간이라 멈춘 자세에서 출렁이지 않는다"""
    f = {}
    for k, v in keys.items():
        t, y = zip(*v)
        f[k] = PchipInterpolator(t, y) if len(t) > 1 else (lambda _, c=y[0]: c)
    lo = {k: (v[0][0], v[-1][0]) for k, v in keys.items()}
    return lambda t: {**REST, **{k: float(g(min(max(t, lo[k][0]), lo[k][1]))) for k, g in f.items()}}


def bump(times, a, b):
    out = []
    for i, t in enumerate(times):
        out.append((t, a if i % 2 == 0 else b))
    return out


ACTS = {
    # 만세: 웅크림 → 뛰어오름 → 착지 찌그러짐 → 두 번 작게 폴짝
    "banzai": track(dict(
        y=[(0, 0), (0.20, 0), (0.42, 1.0), (0.52, 1.08), (0.76, 0), (0.92, 0), (1.10, 0.42), (1.28, 0), (1.40, 0), (1.56, 0.26), (1.72, 0), (2.4, 0)],
        sy=[(0, 1), (0.17, 0.72), (0.27, 1.24), (0.50, 1.0), (0.70, 1.12), (0.80, 0.70), (0.94, 1.08), (1.10, 1.0), (1.24, 1.05), (1.32, 0.84), (1.46, 1.05), (1.58, 1.0), (1.76, 0.90), (1.92, 1.02), (2.05, 1.0), (2.4, 1)],
        ly=[(0, -0.15), (0.17, -0.62), (0.34, 1.35), (0.55, 1.62), (0.80, 0.95), (1.0, 1.55), (1.3, 1.2), (1.5, 1.55), (1.8, 1.32), (2.4, 1.40)], ry=[(0, -0.15), (0.17, -0.62), (0.36, 1.35), (0.57, 1.62), (0.83, 0.95), (1.03, 1.55), (1.33, 1.2), (1.53, 1.55), (1.8, 1.32), (2.4, 1.40)],
        lx=[(0, -1.55), (0.17, -1.6), (0.36, -1.30), (0.8, -1.62), (1.05, -1.36), (1.32, -1.55), (2.4, -1.42)], rx=[(0, 1.55), (0.17, 1.6), (0.36, 1.30), (0.8, 1.62), (1.05, 1.36), (1.32, 1.55), (2.4, 1.42)],
        la=[(0, 0), (0.17, -0.3), (0.36, 2.7), (2.4, 2.75)], ra=[(0, 0), (0.17, -0.3), (0.36, 2.7), (2.4, 2.75)],
        tilt=[(0, 0), (0.3, 0.04), (0.55, -0.16), (0.8, 0), (1.1, 0.14), (1.3, 0), (1.56, -0.10), (1.8, 0), (2.4, 0)],
        yaw=[(0, -0.42), (0.3, -0.34), (0.55, -0.10), (0.85, -0.36), (1.1, -0.52), (1.5, -0.30), (2.0, -0.42), (2.4, -0.42)],
        fl=[(0, 0), (0.3, 0.02), (0.5, 0.30), (0.74, 0), (1.1, 0.16), (1.28, 0), (2.4, 0)], fr=[(0, 0), (0.3, 0.02), (0.5, 0.16), (0.74, 0), (1.1, 0.24), (1.28, 0), (2.4, 0)],
        open=[(0, 0.35), (0.17, 0.2), (0.4, 1), (1.7, 0.95), (2.4, 0.75)])),
    # 눈물: 울먹임 → 크게 울음(어깨 들썩) → 훌쩍
    "teary": track(dict(
        sy=[(0, 1), (0.25, 0.97), (0.5, 0.90), (0.66, 0.90), (0.80, 1.07)] + [(0.80 + 0.14 * k, 1.07 if k % 2 == 0 else 0.97) for k in range(1, 8)] + [(2.0, 0.93), (2.2, 0.96), (2.4, 0.95)],
        ly=[(0, -0.2), (0.4, -0.22), (0.8, -0.02), (1.8, 0.0), (2.1, 0.12), (2.4, 0.12)], ry=[(0, -0.2), (0.4, -0.22), (0.8, -0.02), (1.8, 0.0), (2.1, -0.25), (2.4, -0.25)],
        lx=[(0, -1.35), (0.5, -1.30), (0.8, -1.50), (1.8, -1.50), (2.1, -0.92), (2.4, -0.90)], rx=[(0, 1.35), (0.5, 1.30), (0.8, 1.50), (2.4, 1.40)],
        lz=[(0, 0.6), (0.8, 0.75), (1.8, 0.75), (2.1, 1.22), (2.4, 1.22)], rz=[(0, 0.6), (0.8, 0.75), (2.4, 0.6)],
        la=[(0, 0.2), (0.8, 1.6), (1.9, 1.6), (2.1, 2.3), (2.4, 2.3)], ra=[(0, 0.2), (0.8, 1.6), (1.9, 1.5), (2.4, 0.2)],
        tilt=[(0, 0), (0.6, 0.05), (0.8, -0.04), (1.8, 0.03), (2.1, 0.09), (2.4, 0.09)], bend=[(0, 0), (0.6, 0.05), (0.85, -0.04), (1.8, -0.03), (2.4, 0.05)],
        shake=[(0, 0), (0.3, 0.4), (0.7, 0.8), (0.85, 1), (1.7, 1), (2.0, 0.2), (2.4, 0.1)], open=[(0, 0), (0.66, 0), (0.82, 1), (1.75, 0.9), (1.95, 0), (2.4, 0)],
        blink=[(0, 0), (0.62, 0), (0.78, 1), (1.8, 1), (1.98, 0), (2.4, 0)], tear=[(0, 0.2), (0.5, 0.5), (0.85, 1), (1.8, 1), (2.1, 0.35), (2.4, 0.3)], brow=[(0, 0.8), (2.4, 1)])),
    # 깜짝: 길게 늘어나며 놀람 → 굳음
    "jaw_drop": track(dict(
        y=[(0, 0), (0.22, 0), (0.36, 0.34), (0.52, 0), (2.4, 0)],
        sy=[(0, 1), (0.20, 0.76), (0.34, 1.42), (0.52, 1.20), (0.64, 1.36), (0.82, 1.27), (1.6, 1.25), (1.9, 1.10), (2.1, 1.12), (2.4, 1.10)],
        ly=[(0, -0.15), (0.20, -0.5), (0.36, 0.9), (0.6, 0.7), (1.2, 0.72), (1.55, 0.18), (2.4, 0.16)], ry=[(0, -0.15), (0.20, -0.5), (0.38, 0.9), (0.62, 0.7), (1.2, 0.72), (1.6, 0.18), (2.4, 0.16)],
        lx=[(0, -1.55), (0.36, -1.75), (1.2, -1.68), (1.55, -1.30), (2.4, -1.28)], rx=[(0, 1.55), (0.36, 1.75), (1.2, 1.68), (1.6, 1.30), (2.4, 1.28)],
        lz=[(0, 0.35), (1.2, 0.4), (1.55, 0.92), (2.4, 0.94)], rz=[(0, 0.35), (1.2, 0.4), (1.6, 0.92), (2.4, 0.94)],
        la=[(0, 0), (0.36, 2.2), (1.3, 2.2), (1.55, 2.9), (2.4, 2.9)], ra=[(0, 0), (0.36, 2.2), (1.3, 2.2), (1.6, 2.9), (2.4, 2.9)],
        open=[(0, 0), (0.2, 0.05), (0.36, 1), (0.6, 0.85), (1.6, 0.95), (2.4, 0.8)], brow=[(0, 0), (0.34, 1), (2.4, 1)], shake=[(0, 0), (0.55, 0), (0.7, 0.5), (1.3, 0.35), (1.7, 0.5), (2.4, 0.35)], sweat=[(0, 0), (1.0, 0), (1.3, 0.3), (2.4, 1)],
        yaw=[(0, -0.42), (0.36, -0.22), (2.4, -0.30)])),
}


# ---------------------------------------------------------------- 인물
act, out, spp, res = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
sel = slice(*[int(x) if x else None for x in (sys.argv[5] if len(sys.argv) > 5 else "0:36:1").split(":")])
reset(spp, (res, res), transparent=True, look="AgX - Base Contrast", exposure=0.35, bounces=6)
S().view_settings.view_transform = "Standard"
S().view_settings.look = "None"
S().view_settings.exposure = 0
world("#dfe8ff", 0.55)
area((-4.5, 5.0, 7.5), (0, 0.8, 0), (3.6, 3.6), 560, "#fff1dc")
area((5, 2.5, 4), (0, 0.8, 0), (3, 4), 110, "#cfe0ff")
area((2.5, 5, -5), (0, 1, 0), (4, 2), 60, "#ffffff")
INK = principled("ink", "#1d2947", 0.32, coat=0.5)
M = dict(
    body=principled("body", "#ffc83a", 0.34, coat=0.35, coat_rough=0.18, sss=0.22, sss_color="#ff9a2a"), ink=INK, limb=principled("limb", "#26345c", 0.45, coat=0.2),
    glove=principled("glove", "#fff4d8", 0.5, sss=0.3, sss_color="#ffd9a8"), cheek=principled("cheek", "#f2553f", 0.5, sss=0.2, sss_color="#ff6a50"), mouth=principled("mouth", "#7d1c33", 0.4),
    tongue=principled("tongue", "#ff7a9a", 0.35, coat=0.4), white=principled("white", "#ffffff", 0.16, coat=0.8), tear=principled("tear", "#58b7ff", 0.06, coat=1, trans=0.35, ior=1.33), sole=principled("sole", "#e9b13c", 0.5), red=principled("red", "#e5392e", 0.3, coat=0.6),
)
face = []
add = lambda name, g, mat, **k: face.append(Shape(name, *g, M[mat], **k)) or face[-1]
body = add("body", body_pts(), "body")
for x in (-0.62, 0.62):
    add("cheek", disc(x, -0.30, 0.17, 0.145, lift=0.004, dome=0.022), "cheek")
for u, v in ((-0.42, 0.42), (0, 0), (0.42, -0.42)):  # 옆면의 눈 셋, 윗면의 눈 둘
    add("pip", disc(u, v, 0.15, 0.15, lift=-0.022, face="x", dome=0.006), "ink")
for u, v in ((-0.42, -0.36), (0.42, 0.36)):
    add("pip", disc(u, v, 0.15, 0.15, lift=-0.022, face="y", dome=0.006), "ink")
EX, EY = 0.36, 0.16
eyes_shut, eyes_open, lids, brows, mouth_a, mouth_b = [], [], [], [], [], []
if act == "banzai":
    for sx in (-1, 1):
        eyes_shut.append(add("eye", cord(arc_path(sx * EX, EY - 0.05, 0.19, 0.21), 0.052), "ink"))
        brows.append(add("brow", cord(arc_path(sx * (EX + 0.03), EY + 0.33, 0.13, 0.07, 14), 0.036), "ink"))
elif act == "teary":
    for sx in (-1, 1):
        g = add("eye", disc(sx * EX, EY - 0.02, 0.20, 0.23, lift=0.010, dome=0.05), "ink")
        eyes_open += [g, add("glint", disc(sx * EX - 0.065, EY + 0.075, 0.062, 0.072, 20, lift=0.066, dome=0.012), "white"), add("glint", disc(sx * EX + 0.07, EY - 0.10, 0.032, 0.036, 16, lift=0.062, dome=0.008), "white"),
                      add("welling", disc(sx * EX, EY - 0.19, 0.17, 0.062, 28, lift=0.050, dome=0.03), "tear")]
        eyes_shut.append(add("shut", cord([(sx * (EX - 0.2 + 0.4 * t), EY - 0.02 - 0.075 * math.sin(math.pi * t) + 0.05 * (0.5 - t)) for t in np.linspace(0, 1, 18)], 0.052), "ink"))
        brows.append(add("brow", cord([(sx * (EX - 0.17 + 0.36 * t), EY + 0.44 - 0.17 * t - 0.02 * math.sin(math.pi * t)) for t in np.linspace(0, 1, 14)], 0.042), "ink"))
else:
    for sx in (-1, 1):
        eyes_open += [add("eyeline", disc(sx * EX, EY + 0.06, 0.255, 0.285, lift=0.004, dome=0.02), "ink"), add("eye", disc(sx * EX, EY + 0.06, 0.215, 0.245, lift=0.026, dome=0.05), "white"), add("pupil", disc(sx * (EX - 0.02), EY + 0.05, 0.062, 0.070, 20, lift=0.078, dome=0.012), "ink")]
        brows.append(add("brow", cord(arc_path(sx * (EX + 0.02), EY + 0.42, 0.17, 0.09, 16), 0.042), "ink"))
MY = -0.36
if act == "banzai":  # 활짝 웃는 입: 윗변이 곧은 반달
    def smile(k, lift, dome, w=0.33, h=0.36, dy=0.0):
        p, f = disc(0, 0, 1, 1, 40, lift, "z", dome)
        q = []
        for x, y, z in p:
            yy = y * h * k if y < 0 else y * 0.055
            q.append((x * w, MY + 0.10 + dy + yy, FRONT(x * w, MY + yy) + (z - FRONT(x, y))))
        return q, f
    mouth_a = [add("lip", smile(1.12, 0.004, 0.012, 0.375), "ink"), add("mouth", smile(1, 0.018, 0.004), "mouth"), add("tongue", disc(0.02, MY - 0.135, 0.17, 0.085, 28, 0.026, "z", 0.035), "tongue")]
elif act == "teary":
    mouth_a = [add("lip", disc(0, MY - 0.03, 0.205, 0.235, 36, 0.004, "z", 0.012), "ink"), add("mouth", disc(0, MY - 0.03, 0.165, 0.195, 36, 0.018, "z", 0.004), "mouth"), add("tongue", disc(0, MY - 0.13, 0.105, 0.07, 28, 0.026, "z", 0.03), "tongue")]
    mouth_b = [add("wob", cord([(x, MY + 0.05 * math.cos(x * 24) * (1 - (x / 0.24) ** 2 * 0.5), ) for x in np.linspace(-0.2, 0.2, 30)], 0.04), "ink")]
else:
    mouth_a = [add("lip", disc(0, MY - 0.06, 0.20, 0.30, 40, 0.004, "z", 0.012), "ink"), add("mouth", disc(0, MY - 0.06, 0.158, 0.255, 40, 0.018, "z", 0.004), "mouth"), add("tongue", disc(0, MY - 0.20, 0.10, 0.08, 28, 0.026, "z", 0.03), "tongue")]
OPEN = [((0, 0, 0), (0, 0.10, 0), 0.20, 0.21)] + [((x * 0.55, 0.12, 0), (x, 0.36 - abs(x) * 0.28, 0.02), 0.088, 0.074) for x in (-0.155, 0.0, 0.155)] + [((0.12, 0.0, 0.05), (0.27, 0.10, 0.10), 0.088, 0.072)]
FIST = [((0, 0, 0), (0, 0.08, 0), 0.215, 0.21)] + [((x, 0.17, 0.10), (x, 0.06, 0.18), 0.082, 0.078) for x in (-0.13, 0.0, 0.13)] + [((0.16, 0.02, 0.06), (0.05, 0.03, 0.22), 0.078, 0.07)]
hand0 = blob("hand", FIST if act == "teary" else OPEN, M["glove"], 0.024)
cuff = lambda: lathe(round_profile([(0.10, -0.23), (0.165, -0.23), (0.165, -0.145), (0.10, -0.145)], 0.03, 3), (0, 0, 0), M["glove"], 28, "cuff")
hands = []
for sx in (-1, 1):
    h = hand0 if sx < 0 else link(hand0.copy())
    hands.append((h, cuff(), sx))
shoe0 = blob("shoe", [((0, 0, -0.06), (0, -0.02, 0.24), 0.17, 0.205), ((0, 0.10, -0.08), (0, 0.10, -0.08), 0.15, 0.15)], M["glove"], 0.024)
shoes = [(shoe0, -1), (link(shoe0.copy()), 1)]
TN = 26
limbs = {k: Shape(k, *sweep([np.array((0.0, i * 0.05, 0.0)) for i in range(TN)], [0.074] * TN, 14), M["limb"]) for k in ("al", "ar", "ll", "lr")}
fl = box((40, 0.02, 40), (0, -0.01, 0), principled("fl", "#ffffff", 1), 0)
fl.is_shadow_catcher = True
rng = np.random.default_rng(3)
drops = []
if act != "banzai":
    prof = [(0.0001, 0.17), (0.022, 0.115), (0.05, 0.045), (0.074, -0.03), (0.066, -0.09), (0.036, -0.125), (0.0001, -0.135)]
    d0 = lathe(prof, (0, 0, 0), M["tear"], 24, "drop", 80)
    drops = [d0] + [link(d0.copy()) for _ in range(17 if act == "teary" else 1)]
conf = []
if act == "banzai":
    cols = [principled(f"cf{i}", c, 0.35, coat=0.4) for i, c in enumerate(("#ff5c6c", "#4fb4ff", "#5fd38a", "#ffb02e", "#a97bff"))]
    for i in range(30):
        o = box((0.19, 0.02, 0.12), (0, 0, 0), cols[i % 5], 0.006)
        a = rng.uniform(0, 2 * math.pi)
        conf.append((o, np.array((math.cos(a) * rng.uniform(1.4, 4.4), rng.uniform(2.0, 4.6), math.sin(a) * 0.8 + 0.4)), rng.uniform(0, 6, 3), rng.uniform(-9, 9, 3), rng.uniform(0, 0.12)))
A3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))  # 게임 축 → Blender 축


def rot(rx, ry, rz):
    return np.array(Euler((rx, ry, rz)).to_matrix())


def place(o, pos, m3, sc=(1, 1, 1)):
    B = A3 @ Matrix(m3.tolist()) @ Matrix.Diagonal(sc) @ A3.transposed()
    o.matrix_world = Matrix.Translation(V(*pos)) @ B.to_4x4()


def hide(objs, h):
    for s in objs:
        (s.o if isinstance(s, Shape) else s).hide_render = h


def bez(a, b, c, d, n):
    t = np.linspace(0, 1, n)[:, None]
    return a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + d * t**3


def scale_about(q, cx, cy, kx, ky):
    q = q.copy()
    q[:, 0], q[:, 1] = cx + (q[:, 0] - cx) * kx, cy + (q[:, 1] - cy) * ky
    return q


def pose(t):
    P = ACTS[act](t)
    sy = P["sy"]
    sx = 1 / math.sqrt(sy)
    sh = P["shake"] * 0.022 * math.sin(t * 2 * math.pi * 7.5)
    Rm = rot(0.0, P["yaw"], P["tilt"])
    base = np.array((sh, P["y"] + 0.52, 0))  # 몸 바닥의 높이: 다리 길이

    def deform(q):
        """늘임·배부름·휨·비틂을 한 번에. 바닥이 기준이라 발 위에서 찌그러진다"""
        q = q.copy()
        h = (q[:, 1] + H) / (2 * H)
        k = sx * (1 + 0.10 * (1 - sy) * np.sin(np.pi * np.clip(h, 0, 1)) * 1.6)
        q[:, 0] *= k
        q[:, 2] *= k
        y = (q[:, 1] + H) * sy
        q[:, 0] += P["bend"] * y * y * 0.5
        q[:, 1] = y
        return q @ Rm.T + base

    for s in face:
        q = s.p
        if s in mouth_a:
            k = max(0.02, P["open"])
            q = scale_about(q, 0, MY + (0.10 if act == "banzai" else 0.06), 0.72 + 0.28 * k, k)
        elif s in eyes_open and act == "jaw_drop":
            k = 0.82 + 0.18 * P["open"]
            q = scale_about(q, math.copysign(EX, q[:, 0].mean()), EY + 0.06, k, k)
        elif s in brows:
            q = q + np.array((0, 0.09 * P["brow"] if act == "jaw_drop" else 0, 0))
        s.set(deform(q))
    if act == "teary":
        b = P["blink"] > 0.5
        hide(eyes_open, b), hide(eyes_shut, not b)
        o = P["open"] > 0.12
        hide(mouth_a, not o), hide(mouth_b, o)
    pt = lambda *p: deform(np.array([p], float))[0]
    for (h, c, s), k in zip(hands, "lr"):
        x, y, z, a = P[k + "x"], P[k + "y"], P[k + "z"], P[("l" if k == "l" else "r") + "a"]
        sh0 = pt(s * W * 0.97, -0.12, 0.12)
        hp = base + np.array((x * (0.5 + 0.5 * sx), H * sy + y, z)) @ rot(0, P["yaw"], 0).T
        # a: 0 = 손이 아래로, 약 2.7 = 손을 위로 활짝
        Hm = rot(0, P["yaw"], 0) @ rot(0, 0, s * (math.pi - a)) @ rot(0, 0 if s > 0 else 0, 0)
        if act == "teary" and a > 1:
            Hm = rot(0, P["yaw"], 0) @ rot(0.25, 0, -s * 0.5 * (1 if a < 2 else 1.2))
        if act == "jaw_drop" and a > 2.5:
            Hm = rot(0, P["yaw"], 0) @ rot(0.1, 0, -s * 0.32)
        place(h, hp, Hm, (-1.2, 1.2, 1.2) if s > 0 else (1.2, 1.2, 1.2))
        place(c, hp, Hm, (1.2, 1.2, 1.2))
        wrist = hp + Hm @ np.array((0, -0.24, 0))
        mid = Hm @ np.array((0, -0.42, 0))
        out_ = rot(0, P["yaw"], 0) @ np.array((s * 0.40, -0.10, 0.08))
        path = bez(sh0, sh0 + out_, wrist + mid, wrist, TN)
        limbs["a" + k].set(np.array(sweep(list(path), [0.074] * TN, 14)[0]))
    for (o, s), k in zip(shoes, "lr"):
        lift = P["y"] * 0.88 + P["f" + k]
        yaw = P["yaw"] + s * 0.38
        fp = np.array((s * 0.46, 0.20 + lift, 0.10)) @ rot(0, P["yaw"], 0).T
        toe = min(0.7, P["y"] * 0.55 + P["f" + k] * 1.2)
        place(o, fp, rot(toe, yaw, 0))
        hip = pt(s * 0.42, -H * 0.94, 0)
        ank = fp + np.array((0, 0.12, 0)) + rot(toe, yaw, 0) @ np.array((0, 0.04, -0.07))
        gap = max(0.0, 0.42 - np.linalg.norm(hip - ank))
        knee = (hip + ank) / 2 + rot(0, yaw, 0) @ np.array((s * 0.05 + s * gap * 0.35, 0, 0.10 + gap * 0.5))
        limbs["l" + k].set(np.array(sweep(list(bez(hip, knee, knee, ank, TN)), [0.08] * TN, 14)[0]))
    for i, d in enumerate(drops):
        if act == "jaw_drop":
            d.hide_render = i > 0 or P["sweat"] < 0.05
            place(d, pt(0.80, 0.62 - 0.34 * P["sweat"], D * 0.93), rot(0, P["yaw"], 0), (1.15,) * 3)
            continue
        T = 0.62
        ph = (t / T + i * 0.618) % 1.0
        s = -1 if i % 2 else 1
        big = P["blink"] > 0.5
        born = t - ph * T
        on = born > (0.10 if i < 6 else 0.72) and (i < 6 or born < 1.75)
        d.hide_render = not on
        if big or born > 0.72 and born < 1.75:  # 분수처럼 솟는 눈물
            a = 0.9 + 0.5 * math.sin(i * 7.1)
            v = np.array((s * a * 1.25, 1.75 + 0.8 * math.sin(i * 3.3), 0.75 + 0.3 * math.cos(i * 5.0)))
            tt = ph * T
            p = pt(s * (EX + 0.14), EY - 0.06, D) + (v * tt + np.array((0, -7.5, 0)) * tt * tt * 0.5) @ rot(0, P["yaw"], 0).T
            vel = (v + np.array((0, -7.5, 0)) * tt) @ rot(0, P["yaw"], 0).T
            ang = math.atan2(-vel[0], vel[1])
            place(d, p, rot(0, 0, ang + (math.pi if vel[1] < 0 else 0) * 0) @ rot(0, 0, 0) if vel[1] > 0 else rot(0, 0, math.atan2(vel[0], -vel[1])), (1.0 * min(1, 0.35 + ph * 2.6) * (1 - 0.3 * ph),) * 3)
            d.hide_render = bool(not on or p[1] < 0.05)
        else:  # 볼을 타고 흐름
            y = EY - 0.26 - 0.62 * ph * ph
            place(d, pt(s * (EX + 0.05), y, D + 0.055), rot(0, P["yaw"], P["tilt"]), (0.62 + 0.4 * min(1, ph * 3),) * 3)
            d.hide_render = not on or i >= 6
    for o, v, r, w, dl in conf:
        tt = t - 0.40 - dl
        o.hide_render = tt < 0 or tt > 1.75
        k = 1 - math.exp(-1.9 * max(tt, 0))
        p = np.array((0, 2.1, -0.3)) + v * np.array((k / 1.9, k / 1.9 * 1.5, k / 1.9)) + np.array((0.10 * math.sin(tt * 6 + r[0]), -1.28 * max(tt, 0) ** 1.35, 0))
        f = 1 if tt < 1.45 else max(0.05, (1.75 - tt) / 0.3)
        place(o, p, rot(*(r + w * tt)), (f,) * 3)
        o.hide_render = bool(o.hide_render or p[1] < 0.03)


camera((0, 2.6, 9.2), (0, 1.86 if act == "banzai" else 1.72, 0), 35.5 if act == "banzai" else 31.5)
S().cycles.adaptive_threshold = 0.03
os.makedirs(out, exist_ok=True)
for f in range(FRAMES)[sel]:
    pose(f / FPS)
    render(f"{out}/{f:03d}.png")
