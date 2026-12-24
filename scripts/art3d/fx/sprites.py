"""승리·요트·족보 효과의 알갱이. 하나하나를 입체로 만들어 구르는 모습을 연속 그림으로 굽는다.
한 장 = 가로 12칸(한 바퀴 구르는 모습) x 세로 색 갈래. 기기에서는 칸을 골라 그리기만 하므로 알갱이마다 사각형 하나다.
빛은 왼쪽 위(공통 기준). 사용: python sprites.py <이름,이름|all> <출력 폴더> [샘플] [칸]"""
import math, os, sys
sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), d) for d in ("../lib", "../profile")]
from yl3d import *
from medals import shape, spline, puff, ball, rod, ring_pts
import numpy as np
from PIL import Image

STEPS, TAU = 12, 2 * math.pi
gold = lambda n, c: principled(n, c, 0.22, 1.0, wear=0.05)
silk = lambda n, c, r=0.32: principled(n, c, r, sss=0.18, coat=0.5)


def both(pts, mat, high, width):
    """앞뒤가 모두 부푼 쿠션"""
    for f in (1, -1):  # 두 짝이 조금 겹쳐 이음매가 보이지 않는다
        puff(pts, mat, high, width, -0.035).scale = (1, f, 1)


def heart(c):
    both(spline([(0, 0.44), (0.30, 0.78), (0.70, 0.72), (0.84, 0.36), (0.62, -0.10), (0, -0.78, 1), (-0.62, -0.10), (-0.84, 0.36), (-0.70, 0.72), (-0.30, 0.78)]), principled("h", c, 0.16, coat=1, sss=0.12), 0.34, 0.60)


def star(c):
    both(ring_pts(5, 0.92, 0.44), gold("s", c), 0.24, 0.40)


def petal(c):
    m = silk("p", c, 0.45)
    pts = [(0, -0.72), (0.40, -0.30), (0.50, 0.22), (0.26, 0.68), (0.0, 0.50, 1), (-0.26, 0.68), (-0.50, 0.22), (-0.40, -0.30)]
    bend(sheet(spline(pts), m), 0.55, 0.40)


def maple(c):
    half = [(0.05, -0.42, 1), (0.40, -0.50, 1), (0.36, -0.30, 1), (0.80, -0.02, 1), (0.66, 0.06, 1), (0.74, 0.34, 1), (0.50, 0.28, 1), (0.42, 0.42, 1), (0.22, 0.20, 1), (0.30, 0.66, 1), (0.16, 0.60, 1)]
    pts = [(0, 0.92, 1)] + half[::-1] + [(-x, y, 1) for x, y, _ in half]
    m = silk("l", c, 0.5)
    bend(sheet([(x, y) for x, y, _ in pts], m), 0.35, 0.30)
    v = principled("v", "#ffd9a0", 0.5)
    for x, y in ((0, 0.70), (0.56, 0.18), (-0.56, 0.18), (0.30, -0.34), (-0.30, -0.34)):
        rod((0, -0.42, 0.03), (x, y, 0.03 - 0.30 * x * x), 0.022, v, 0.008)
    rod((0, -0.40, 0), (0.06, -0.92, 0.10), 0.030, v, 0.022)


def sheet(pts, mat):
    """얇은 판(꽃잎·잎)"""
    return shape(pts, mat, 0.012, 0.010, 0.0, seg=2)


def bend(o, k, cup):
    """판을 오므려 그늘과 빛이 생기게 한다"""
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    me = bpy.context.object.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for _ in range(3):
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.12], cuts=1)
    for v in bm.verts:
        v.co.z += cup * v.co.x * v.co.x - k * 0.5 * (v.co.y + 0.1) ** 2
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True


def snow(c):
    m = principled("i", c, 0.12, coat=1, sss=0.2, emit=c, emit_strength=0.25)
    for i in range(6):
        a = TAU * i / 6
        d, n = (math.sin(a), math.cos(a)), (math.cos(a), -math.sin(a))
        rod((0, 0, 0), (0.90 * d[0], 0.90 * d[1], 0), 0.065, m, 0.045)
        for t, L in ((0.40, 0.30), (0.64, 0.24)):
            for s in (-1, 1):
                rod((t * d[0], t * d[1], 0), ((t + L * 0.6) * d[0] + s * L * 0.8 * n[0], (t + L * 0.6) * d[1] + s * L * 0.8 * n[1], 0), 0.046, m, 0.030)
    ball(0.15, (0, 0, 0), m, (1, 1, 0.6))


def note(c):
    m = principled("n", c, 0.14, coat=1)
    for x, y in ((-0.44, -0.56), (0.40, -0.42)):
        ball(0.25, (x, y, 0), m, (1.18, 0.86, 0.7))
        rod((x + 0.24, y + 0.04, 0), (x + 0.24, y + 1.12, 0), 0.055, m)
    shape([(-0.255, 0.42), (0.695, 0.56), (0.695, 0.84), (-0.255, 0.70)], m, 0.05, 0.03, 0.0)


def coin(c):
    """좁은 테 안에 큰 별을 높게 돋을새긴 금화. 옆면에는 톱니가 있어 섰을 때도 동전으로 읽힌다"""
    g = gold("c", c)
    for f in (1, -1):
        o = lathe([(0, 0.075), (0.76, 0.075), (0.79, 0.15), (0.87, 0.15), (0.91, 0.12), (0.91, 0)], (0, 0, 0), g, steps=72, angle=40)
        o.rotation_euler = (f * math.pi / 2, 0, 0)
        e = puff(ring_pts(5, 0.68, 0.30), g, 0.17, 0.30, 0.06)
        e.scale = (1, f, 1)
    for k in range(40):
        a = TAU * k / 40
        x, y = 0.905 * math.cos(a), 0.905 * math.sin(a)
        rod((x, y, -0.10), (x, y, 0.10), 0.022, g, 0.022)


def ribbon(c):
    """돌돌 말린 리본"""
    m = principled("r", c, 0.24, 0.25, coat=0.6, sheen=0.5)
    n, vs, fs = 90, [], []
    for i in range(n + 1):
        t = i / n
        a = t * TAU * 1.5
        for s in (-1, 1):
            vs.append(tuple(V(0.30 * math.cos(a) * (0.75 + 0.25 * t), 0.88 - 1.76 * t + s * 0.17, 0.30 * math.sin(a))))
    for i in range(n):
        fs.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    me = bpy.data.meshes.new("rb")
    me.from_pydata(vs, [], fs)
    o = link(bpy.data.objects.new("rb", me), m)
    md = o.modifiers.new("t", "SOLIDIFY")
    md.thickness = 0.02
    for p in me.polygons:
        p.use_smooth = True


def bubbles(out, tile):
    """비눗방울: 막의 두께가 아래로 갈수록 두꺼워 색띠가 흐르고, 왼쪽 위 창과 오른쪽 아래 되비침이 맺힌다"""
    n = tile * 2
    a = (np.arange(n) + 0.5) / n * 2 - 1
    x, y = np.meshgrid(a, a)
    rows = []
    for v in range(3):
        cells = []
        for k in range(STEPS):
            ph = TAU * k / STEPS
            rr = np.hypot(x * (1 + 0.03 * math.sin(ph)), y * (1 - 0.03 * math.sin(ph))) / 0.90
            z = np.sqrt(np.clip(1 - rr * rr, 0, 1))
            film = 2.2 * (y + 1) + 0.35 * np.sin(x * 4 + ph + v) + 0.25 * np.sin(y * 7 - ph) + v * 0.33 + 1.1 * (1 - z)
            hue = 0.5 + 0.5 * np.cos(TAU * (film[..., None] * 0.55 + np.array([0.0, 0.33, 0.67])))
            col = 0.45 + 0.55 * hue
            rim = np.clip(1 - z, 0, 1) ** 1.8
            al = 0.10 + 0.72 * rim
            win = np.exp(-(((x + 0.40) / 0.16) ** 2 + ((y + 0.46 - 0.35 * (x + 0.40)) / 0.11) ** 2) ** 2)
            back = 0.75 * np.exp(-(((np.hypot(x, y) - 0.70) / 0.045) ** 2)) * np.clip((x + y - 0.62) / 0.35, 0, 1)
            hi = np.clip(win + back, 0, 1)
            al = np.maximum(al, hi) * np.clip((1 - rr) * n * 0.45, 0, 1)
            col = col * (1 - hi[..., None]) + hi[..., None]
            im = Image.fromarray((np.dstack([col, al]).clip(0, 1) * 255).astype(np.uint8), "RGBA")
            cells.append(im.resize((tile, tile), Image.LANCZOS))
        rows.append(cells)
    save("bubble", out, rows, tile)


def confetti(c):
    bend(sheet([(-0.40, -0.72), (0.40, -0.72), (0.40, 0.72), (-0.40, 0.72)], gold("f", c)), 0.5, 0.0)


#          만드는 법, 색 갈래, 구르는 축(x, y, z 바퀴 수), 기울기
ITEMS = dict(
    heart=(heart, ("#f5123f", "#ff5583", "#ff9ab8"), (0, 1, 0)), star=(star, ("#ffc83a", "#ffe9a0"), (0, 1, 0)), petal=(petal, ("#ff5f94", "#ffa8c6"), (1, 1, 0)), snow=(snow, ("#e8f6ff", "#8fc8ff", "#3f93ea"), (0, 1, 0)),
    maple=(maple, ("#e0440c", "#f59a00", "#b81f1f"), (1, 1, 0)), note=(note, ("#7a45f0", "#1c86ea", "#0fb884"), (0, 1, 0)), coin=(coin, ("#ffc12e",), (1, 0, 0)), ribbon=(ribbon, ("#ff4f93", "#8a55ff", "#19c0d8"), (0, 1, 0)),
    confetti=(confetti, ("#ffcf4a", "#fff0b8", "#ff9a3a"), (1, 1, 0)),
)


def vivid(im, sat=1.45, lift=0.80):
    """톤 매핑이 눌러 놓은 채도와 밝기를 되살린다. 효과는 순간에 읽혀야 한다"""
    a = np.asarray(im, np.float32) / 255
    c = a[..., :3] ** lift
    g = c @ np.array([0.3, 0.59, 0.11], np.float32)
    return Image.fromarray((np.dstack([np.clip(g[..., None] + (c - g[..., None]) * sat, 0, 1), a[..., 3]]) * 255 + 0.5).astype(np.uint8), "RGBA")


GILD = {"#ffc83a": ("#8a3f00", "#f0980c", "#ffcf33", "#fff0a8"), "#ffe9a0": ("#a86a10", "#f5bf3a", "#ffe680", "#fffbe2"), "#ffc12e": ("#7a3600", "#ea8f08", "#ffc928", "#fff0a0"),
        "#ffcf4a": ("#8a4300", "#f0a010", "#ffd640", "#fff6c4"), "#fff0b8": ("#b07a1c", "#f7cf5a", "#fff0a0", "#ffffff"), "#ff9a3a": ("#7a1c0a", "#e8541c", "#ff9440", "#ffe0b0")}


def gild(im, tones):
    """금속은 흐린 하늘이 비치면 겨자색이 된다. 밝기만 남기고 짙은 호박색에서 흰빛까지의 금빛 계조로 다시 입힌다"""
    a = np.asarray(im, np.float32) / 255
    g = a[..., :3] @ np.array([0.3, 0.59, 0.11], np.float32)
    on = a[..., 3] > 0.5
    lo, hi = np.percentile(g[on], (4, 97)) if on.any() else (0, 1)
    lo, hi = min(lo, 0.30), max(hi, 0.75)  # 칸마다 밝기가 널뛰지 않게
    k = np.clip((g - lo) / (hi - lo), 0, 1)
    ramp = np.array([[int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)] for h in tones])
    c = np.dstack([np.interp(k, (0, 0.40, 0.72, 1), ramp[:, i]) for i in range(3)])
    return Image.fromarray((np.dstack([c, a[..., 3]]) * 255 + 0.5).astype(np.uint8), "RGBA")


def save(name, out, rows, tile):
    im = Image.new("RGBA", (STEPS * tile, len(rows) * tile))
    for j, cells in enumerate(rows):
        for k, c in enumerate(cells):
            im.paste(c, (k * tile, j * tile))
    im.save(f"{out}/{name}.png")
    im.save(f"{out}/{name}.webp", quality=84, method=6, alpha_quality=90)
    print(name, os.path.getsize(f"{out}/{name}.webp") // 1024, "KB", flush=True)


def shoot(name, out, samples, tile):
    make, colors, spin = ITEMS[name]
    rows = []
    for row, c in enumerate(colors):
        reset(samples, (tile * 2, tile * 2), True, look="AgX - Punchy", exposure=0.35)
        world("#dfe6f4", 0.85)
        camera((0, 0, 9), (0, 0, 0), 14.0)
        area((-3.2, 4.4, 5), (0, 0, 0), (2.2, 2.2), 420, "#fff1dc")
        area((4, -2, 4), (0, 0, 0), (3, 3), 110, "#a9c4ff")
        area((-2, 5, 11), (0, 0, 0), (12, 9), 2200, "#fff6e8")
        make(c)
        root = bpy.data.objects.new("root", None)
        S().collection.objects.link(root)
        for o in list(S().collection.objects):
            if o.type in ("MESH", "CURVE") and o.parent is None:
                o.parent = root
        cells = []
        for k in range(STEPS):
            a = TAU * k / STEPS
            root.rotation_euler = (0.25 + a * spin[0], 0.15 * math.sin(a) + a * spin[2], a * spin[1])
            p = f"{out}/_{name}-{row}-{k}.png"
            render(p)
            im = Image.open(p).convert("RGBA").resize((tile, tile), Image.LANCZOS)
            cells.append(gild(im, GILD[c]) if c in GILD else vivid(im))
            os.remove(p)
        rows.append(cells)
    save(name, out, rows, tile)


if __name__ == "__main__":
    out = sys.argv[2]
    os.makedirs(out, exist_ok=True)
    samples, tile = int(sys.argv[3]) if len(sys.argv) > 3 else 24, int(sys.argv[4]) if len(sys.argv) > 4 else 96
    for n in [*ITEMS, "bubble"] if sys.argv[1] == "all" else sys.argv[1].split(","):
        bubbles(out, tile) if n == "bubble" else shoot(n, out, samples, tile)
