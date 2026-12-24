"""뽑기 기계 내보내기. 단계: body(메시+빛 굽기) | parts | env
결과: src/lab/graphics/assets/crane/{body.glb, parts.glb, light.webp, ao.webp, env-in.webp, env-out.webp}"""
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
from crane import *
from crane_parts import *
from bake import *
import yl3d

step, spp, size = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../src/lab/graphics/assets/crane"))
WORK = os.environ.get("ART3D_WORK", "/tmp/art3d-work")
os.makedirs(OUT, exist_ok=True)
os.makedirs(WORK, exist_ok=True)
reset(spp, (64, 64))


def finish(objs, dist, spp):
    """정점 차폐를 굽고 쓰지 않는 UV를 버린다"""
    for o in objs:
        o.hide_render = dist > 1  # 기계 부품은 서로를 가리지 않게 하나씩 굽는다
    for o in objs:
        o.hide_render = False
        vertex_ao(o, spp, dist)
        o.hide_render = dist > 1
    for o in objs:
        o.hide_render = False
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        print("TRIS", o.name, tris(o))

if step == "body":
    M = mats()
    objs = build(M)
    glassy = [o for o in objs if o.data.materials[0].name.startswith("glass")]
    solid = [o for o in objs if o not in glassy]
    body = join(solid, "body")
    # 정적 레일도 몸체에 넣는다
    body = join([body, rails(M)], "body")
    gl = join(glassy, "glass")
    gl.hide_render = True
    print("TRIS body", tris(body), "glass", tris(gl))
    atlas_uv(body)
    room()
    S().render.bake.use_pass_direct = S().render.bake.use_pass_indirect = True
    S().render.bake.use_pass_color = False
    if spp:
        L = bake_to(body, "DIFFUSE", size, spp, f"{WORK}/light.npy", pass_filter={"DIRECT", "INDIRECT"})
        L = denoise(L)
        np.save(f"{WORK}/light-dn.npy", L)
        print("light max/mean/p99", L.max(), L.mean(), np.percentile(L, 99))
        print("light.webp", save_webp(L / LIGHTMAP_SCALE, f"{OUT}/light.webp"))
        S().world.light_settings.distance = 1.6
        A = denoise(bake_to(body, "AO", size, max(16, spp // 2), f"{WORK}/ao.npy"))
        print("ao.webp", save_webp(A, f"{OUT}/ao.webp", 80, srgb=False))
    print("body.glb", export([body, gl], f"{OUT}/body.glb"))
elif step == "parts":
    M = part_mats(mats())
    sb, st = joystick(M)
    bb, bc = button(M)
    parts = [claw_head(M), claw_collar(M), claw_link(M), claw_finger(M["alu"], M["rubber"], M["chrome"]), bridge(M), carriage(M), sb, st, bb, bc]
    finish(parts, 1.2, spp)
    print("parts.glb", export(parts, f"{OUT}/parts.glb"))
elif step in ("pile", "hero"):
    # 같은 캡슐을 두 벌로: 더미용(가벼움)과 결과 화면에서 크게 보이는 것(매끈함)
    hero = step == "hero"
    yl3d.Q = 1.0 if hero else 0.34
    n = 72 if hero else round(26 / 0.34)
    C = cap_mats()
    top, rim = capsule_top(C["top"], C["rim"], n)
    top.name = "cap_top"
    caps = [join([capsule_bottom(C["b0"], n, not hero)], "cap_bottom"), join([rim], "cap_rim"), gift(C["gift"], C["ribbon"])]
    top.hide_render = True
    finish(caps, 0.8, spp)
    print(f"{step}.glb", export(caps + [top], f"{OUT}/{step}.glb"))
elif step == "env":
    # 상자 안(캡슐·집게가 비출 풍경)과 바깥(몸체가 비출 방)을 전방위로 찍는다
    M = mats()
    objs = build(M)
    room()
    area((0, 17, 1), (0, 0, 2), (18, 13), 700, "#dfe6ff")  # 조작판이 비출 부드러운 천장 빛
    for o in S().objects:
        if o.type == "LIGHT":
            o.visible_camera = True
    s = S()
    s.render.resolution_x, s.render.resolution_y = size * 2, size
    s.view_settings.view_transform = "Raw"
    s.view_settings.look = "None"
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_depth = "32"
    s.cycles.samples = spp
    for name, pos, hide in (("in", (0, 2.6, 0), False), ("out", (0, 2.5, 5.5), True)):
        for o in objs:
            o.hide_render = hide or o.data.materials[0].name.startswith("glass")
        c = camera(pos, (pos[0], pos[1], pos[2] - 1), 60)
        c.data.type = "PANO"
        c.data.panorama_type = "EQUIRECTANGULAR"
        s.render.filepath = f"{WORK}/env-{name}.exr"
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(s.render.filepath, check_existing=False)
        im.colorspace_settings.name = "Non-Color"
        a = np.empty(size * size * 2 * 4, np.float32)
        im.pixels.foreach_get(a)
        a = a.reshape(size, size * 2, 4)[::-1, :, :3]
        print(name, "max", a.max(), "mean", a.mean())
        # 0..32 범위를 네제곱근으로 압축해 8비트에 담는다(실시간 쪽에서 v^4*32로 되돌림)
        print(name, save_webp((np.clip(a, 0, 32) / 32) ** 0.25, f"{OUT}/env-{name}.webp", 92, srgb=False))
