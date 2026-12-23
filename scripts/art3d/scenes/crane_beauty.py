"""완성 모습 확인용: 몸체 + 움직이는 부품 + 캡슐 더미를 한 장으로 렌더"""
import re, sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
from crane import *
from crane_parts import *

out, spp, res = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
reset(spp, (res, res))
M = part_mats(mats())
build(M)
room()
C = cap_mats()
src = open(os.path.join(os.path.dirname(__file__), "../../../src/lab/crane/pile-data.ts")).read()
rows = re.findall(r"\[(-?[\d.]+(?:, ?-?[\d.]+){7})\]", src)[:40]
from mathutils import Quaternion
protos = [(capsule_top(C["top"], C["rim"]), gift(C["gift"], C["ribbon"]), 0)]
bots = [capsule_bottom(C[f"b{i}"]) for i in range(8)]
A = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
def inst(o, mw):
    c = o.copy(); link(c); c.matrix_world = mw @ o.matrix_world
for i, r in enumerate(rows):
    _, x, y, z, qx, qy, qz, qw = map(float, r.split(","))
    mw = A @ (Matrix.Translation((x, y, z)) @ Quaternion((qw, qx, qy, qz)).to_matrix().to_4x4()) @ A.inverted()
    (t, rim), ti, _ = protos[0]
    for o in (t, rim, ti, bots[i % 8]): inst(o, mw)
for (t, rim), ti, _ in protos:
    for o in (t, rim, ti): o.hide_render = True
for b in bots: b.hide_render = True
rails(M)
g = Matrix.Translation(V(-0.6, 0, 0.4))
b = bridge(M); b.matrix_world = Matrix.Translation(V(0, 6.0, 0.4))
c = carriage(M); c.matrix_world = Matrix.Translation(V(-0.6, 6.0, 0.4))
cl = Matrix.Translation(V(-0.6, 4.3, 0.4))
claw_head(M).matrix_world = cl
co = claw_collar(M); co.matrix_world = cl @ Matrix.Translation((0, 0, -0.72))
f = claw_finger(M["alu"], M["rubber"], M["chrome"])
for i in range(3):
    k = f if i == 0 else link(f.copy())
    k.matrix_world = cl @ Matrix.Rotation(i * 2 * math.pi / 3 + 0.4, 4, "Z") @ Matrix.Translation(V(0.34, -0.4, 0)) @ Matrix.Rotation(-0.35, 4, "Y")
tube([(-0.6, 5.4, 0.4), (-0.6, 4.35, 0.4)], 0.022, M["chrome"])
ang = math.atan2(0.55, 1.15)
base = Matrix.Translation(V(0, -0.25, 3.3)) @ Matrix.Rotation(ang, 4, "X")
sb, st = joystick(M); sb.matrix_world = base @ Matrix.Translation((-1.35, 0, 0.03)); st.matrix_world = base @ Matrix.Translation((-1.35, 0, 0.23))
bb, bc = button(M); bb.matrix_world = base @ Matrix.Translation((1.25, 0, 0.03)); bc.matrix_world = bb.matrix_world.copy()
camera((0, 8.6, 21.5), (0, 2.75, 0.9), 36)
render(out)
