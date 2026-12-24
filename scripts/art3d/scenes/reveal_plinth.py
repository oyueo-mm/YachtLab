"""뽑기 개봉 무대 받침대. 청색 옻칠 윗면 + 금 상감 + 강철 테 + 현무암 옆면을 만들고 빛(왼쪽 위 주광, 약속 L)과 차폐를 한 장(2048x1024)에 굽는다.
왼쪽 절반 = 윗면(평면 투영), 오른쪽 아래 = 옆면(둘레 펼침). 실시간 쪽은 같은 UV로 지오메트리를 만든다.
(굽기 대신 윗면 정사영 한 장: 옆면은 얇아 실시간 재질로 충분) 사용: python reveal_plinth.py <출력.webp> <샘플> [preview.png]"""
import sys, os, math
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../lib"))
import bpy, bmesh
import numpy as np
from yl3d import *

out, spp = sys.argv[1], int(sys.argv[2])
preview = sys.argv[3] if len(sys.argv) > 3 else None
reset(spp, (900, 600))
world("#4a64b0", 0.45)

lac = principled("lacquer", "#14338a", 0.3, coat=0.9, coat_rough=0.2, peel=0.02)
steel = brushed("steel", "#aeb6c4", 0.34, "x")
gold = principled("gold", "#ffd072", 0.22, metal=0.55)
stone = principled("stone", "#2a2c36", 0.62, wear=0.2, peel=0.5)

P = [(0, 0), (1.42, 0), (1.42, 0.011), (1.47, 0.011), (1.47, 0), (1.70, 0), (1.70, 0.011), (1.75, 0.011), (1.75, 0), (1.93, 0),
     (2.0, -0.02), (2.0, -0.09), (1.96, -0.1), (1.96, -0.115), (2.06, -0.12), (2.1, -0.15), (2.15, -0.26), (0, -0.26)]
o = lathe(P, (0, 0, 0), lac, steps=160, name="plinth", angle=40)
for m in (steel, gold, stone):
    o.data.materials.append(m)
me = o.data
for p in me.polygons:
    c = p.center  # blender: x,y 수평, z 높이
    r, h = math.hypot(c.x, c.y), c.z
    if h > 0.005 and r < 1.78:
        p.material_index = 2
    elif abs(p.normal.z) > 0.9 and h > -0.001:
        p.material_index = 0 if r < 1.9 else 1
    elif h > -0.115:
        p.material_index = 1
    else:
        p.material_index = 3
    p.use_smooth = h < -0.1 or r > 1.9

# 빛: 주광(왼쪽 위 L), 부드러운 하늘 채움, 오른쪽 뒤 약한 림
Lv = LIGHT
area((Lv.x * 12, Lv.y * 12, Lv.z * 12), (0, 0, 0), (7, 7), 2400, "#ffe6c0")
area((6, 4, -6), (0, 0, 0), (6, 6), 260, "#7f9bff")
area((-6, 5.5, 3.5), (0, 0, 0), (4.5, 4.5), 700, "#fff1d8")

if preview:
    camera((0, 3.2, 6.2), (0, -0.05, 0), 30)
    render(preview)

# 윗면 정사영: 왼쪽 위 주광이 만든 모서리 음영·금 상감 반사·옻칠 광택이 그대로 한 장에 들어간다
S().render.resolution_x = S().render.resolution_y = 1024
S().render.film_transparent = True
S().render.image_settings.color_mode = "RGBA"
camera((0, 10, 0.0001), (0, 0, 0), 30, ortho=4.4)
render(out.replace(".webp", ".png"))
from PIL import Image
Image.open(out.replace(".webp", ".png")).save(out, quality=90, method=6)
print("BYTES", os.path.getsize(out))
