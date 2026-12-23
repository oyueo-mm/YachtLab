"""뽑기 기계 뒤 배경: 초점이 나간 밤 오락실. 실시간에서는 그림 한 장이라 비용이 거의 없다.
사용: python arcade_bg.py <출력.webp> <샘플>"""
import sys, os, random
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../lib"))
from yl3d import *

out, spp = sys.argv[1], int(sys.argv[2])
reset(spp, (768, 480))
world("#070b1e", 0.6)
random.seed(4)
wall, floor = principled("w", "#0c1430", 0.6), principled("f", "#0a1026", 0.16, coat=0.6, wear=0.08)
box((60, 0.1, 60), (0, -3.1, -14), floor, 0)
box((60, 22, 0.2), (0, 7, -22), wall, 0)
body = [principled(f"b{i}", c, 0.3, coat=1) for i, c in enumerate(("#1a2a66", "#3a1c4e", "#123f4a", "#4a1f2c"))]
glow = [emissive(f"g{i}", c, k) for i, (c, k) in enumerate((("#ffb45e", 5), ("#ff6d8a", 3.4), ("#57d8d2", 3.2), ("#7f9bff", 4), ("#ffe2ad", 7)))]
for row, (z, n) in enumerate(((-10, 9), (-16, 12))):
    for i in range(n):
        x = (i - (n - 1) / 2) * 3.7 + random.uniform(-0.3, 0.3)
        if abs(x) < 2.6 and row == 0:
            continue
        h = random.uniform(6.6, 8.4)
        box((2.7, h, 2.2), (x, h / 2 - 3.1, z), body[(i + row) % 4], 0.2)
        g = glow[(i * 2 + row) % 5]
        box((2.2, 1.0, 0.1), (x, h - 3.9, z + 1.15), g, 0.05)
        box((2.0, 2.4, 0.1), (x, h - 6.5, z + 1.13), glow[(i + 3) % 5] if i % 3 == 0 else principled(f"s{row}{i}", "#22366f", 0.1, emit="#3c62c8", emit_strength=0.7), 0.05)
for i in range(70):  # 천장 전구 줄
    x, z = random.uniform(-19, 19), random.uniform(-19, -7)
    box((0.09,) * 3, (x, random.uniform(8.6, 11), z), glow[random.choice((0, 4, 4, 2, 3))], 0.03).scale = (1.6,) * 3
c = camera((0, 8.6, 21.5), (0, 3.4, 0), 40)
c.data.dof.use_dof, c.data.dof.focus_distance, c.data.dof.aperture_fstop = True, 21.0, 0.018
render(out.replace(".webp", ".png"))
from PIL import Image, ImageFilter
import numpy as np
im = Image.open(out.replace(".webp", ".png")).convert("RGB").filter(ImageFilter.GaussianBlur(6))
a = np.asarray(im, np.float32) / 255
y = np.linspace(0, 1, a.shape[0])[:, None, None]
x = np.linspace(-1, 1, a.shape[1])[None, :, None]
navy = np.array([0.045, 0.075, 0.19]) * (1 - 0.75 * np.abs(y - 0.42)) ** 1.5
a = navy + a * 0.44 * (0.35 + 0.65 * np.abs(x))  # 기계 바로 뒤는 차분하게
a += np.random.default_rng(1).normal(0, 0.004, a.shape)  # 어두운 그라데이션의 띠 방지
Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8")).save(out, quality=84, method=6)
print("BG", os.path.getsize(out))
