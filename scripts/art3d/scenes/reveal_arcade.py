"""뽑기 개봉 무대 뒤 공간: 받침대에 초점을 맞춘 카메라가 본, 밤 오락실의 흐려진 기계들. 진짜 피사계 심도라 전구는 조리개 모양의 둥근 보케로, 기계는 형광 간판이 달린 덩어리로 읽힌다.
사용: python reveal_arcade.py <출력.webp> <샘플>"""
import sys, os, random
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../lib"))
import bpy
import numpy as np
from yl3d import *

out, spp = sys.argv[1], int(sys.argv[2])
reset(spp, (1024, 640), bounces=3)
world("#050818", 0.35)
random.seed(7)
floor = principled("f", "#0b1228", 0.12, coat=0.7)
wall = principled("w", "#0a1030", 0.7)
box((90, 0.1, 90), (0, 0, -30), floor, 0)
box((90, 30, 0.2), (0, 14, -34), wall, 0)
body = [principled(f"b{i}", c, 0.32, coat=1) for i, c in enumerate(("#1b2c70", "#44205a", "#12474f", "#52222f", "#2a2f5c"))]
glow = [emissive(f"g{i}", c, k) for i, (c, k) in enumerate((("#ffb25a", 9), ("#ff5f86", 6), ("#4fe0d6", 6), ("#7f9bff", 7), ("#ffe0a6", 11)))]
dim = principled("s", "#162a66", 0.1, emit="#2f56c4", emit_strength=1.4)
# 세 줄의 기계: 가까운 줄은 아주 흐리고, 먼 줄은 작게 모여 빛 덩어리가 된다
for row, (z, n, sx) in enumerate(((-9, 8, 3.6), (-15, 11, 3.4), (-22, 14, 3.2))):
    for i in range(n):
        x = (i - (n - 1) / 2) * sx + random.uniform(-0.35, 0.35)
        if abs(x) < 1.9 and row == 0:  # 정면은 비워 받침대 뒤가 트이게
            continue
        h = random.uniform(3.2, 4.0)
        box((2.4, h, 1.8), (x, h / 2, z), body[(i + row) % 5], 0.14)
        box((2.2, 0.55, 0.1), (x, h - 0.45, z + 0.95), glow[(i * 2 + row) % 5], 0.04)  # 간판
        box((1.9, 1.1, 0.1), (x, h - 1.55, z + 0.93), glow[(i + 3) % 5] if i % 3 == 0 else dim, 0.04)  # 화면
        box((2.0, 0.12, 0.7), (x, h * 0.42, z + 1.0), glow[(i + row) % 5] if i % 4 == 0 else body[i % 5], 0.03)  # 조작대
# 천장 전구 줄 + 흩어진 불빛(보케의 재료)
for k in range(110):
    x, z = random.uniform(-16, 16), random.uniform(-26, -4)
    y = random.uniform(4.2, 7.2) if k % 3 else random.uniform(0.4, 3.0)
    s = random.uniform(0.07, 0.16)
    b = box((s, s, s), (x, y, z), glow[random.choice((0, 0, 4, 4, 1, 2, 3))], s * 0.45)
c = camera((0, 2.3, 7.6), (0, 1.55, 0), 38)
c.data.dof.use_dof, c.data.dof.focus_distance, c.data.dof.aperture_fstop = True, 7.6, 0.1
c.data.dof.aperture_blades = 7
render(out.replace(".webp", ".png"))
from PIL import Image
im = Image.open(out.replace(".webp", ".png")).convert("RGB")
a = np.asarray(im, np.float32) / 255
a = a * 0.9 + np.array([0.02, 0.03, 0.07]) * (1 - a) + np.random.default_rng(1).normal(0, 0.004, a.shape)  # 받침대와 글씨를 가리지 않게 살짝 남색으로 띄우고, 어두운 그라데이션의 띠를 막는다
Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8")).save(out, quality=86, method=6)
print("BG", os.path.getsize(out))
