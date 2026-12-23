"""구운 빛 만들기: 정적 장면을 한 아틀라스(UV2)에 굽고, 움직이는 부품은 정점 색에 차폐(AO)를 굽는다. glTF로 내보낸다."""
import math, os
import bpy, bmesh
import numpy as np
from yl3d import S

LIGHTMAP_SCALE = 4.0  # 8비트 저장: 값/4 를 sRGB로. three.js lightMapIntensity = PI * 4


def select(objs, active=None):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def atlas_uv(o, margin=0.0018, angle=66):
    """UV0은 타일 재질용(상자 투영), UV1은 겹치지 않는 빛 아틀라스"""
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    u0 = me.uv_layers.new(name="tile")
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        i, j = [(1, 2), (0, 2), (0, 1)][ax]
        for li in p.loop_indices:
            c = co[me.loops[li].vertex_index]
            u0.data[li].uv = (c[i] * 0.5, c[j] * 0.5)
    me.uv_layers.new(name="light")
    me.uv_layers.active_index = 1
    select([o])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.6, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake_to(o, kind, size, spp, path_npy, **kw):
    img = bpy.data.images.new("bk_" + kind, size, size, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    for m in o.data.materials:
        t = m.node_tree
        n = t.nodes.new("ShaderNodeTexImage")
        n.image = img
        t.nodes.active = n
    S().cycles.samples = spp
    S().render.bake.margin = 6
    S().render.bake.use_clear = True
    o.data.uv_layers.active_index = 1
    select([o])
    bpy.ops.object.bake(type=kind, **kw)
    a = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(size, size, 4)[::-1, :, :3].copy()
    np.save(path_npy, a)
    return a


def denoise(a):
    """구운 빛의 잡음 제거. 합성기는 GPU가 필요해 쓸 수 없으므로, 그림을 스스로 빛나는 판으로 놓고 Cycles의 OpenImageDenoise를 통과시킨다"""
    h, w, _ = a.shape
    src = bpy.data.images.new("dn", w, h, float_buffer=True)
    src.colorspace_settings.name = "Non-Color"
    b = np.ones((h, w, 4), np.float32)
    b[..., :3] = a[::-1]
    src.pixels.foreach_set(b.ravel())
    sc = bpy.data.scenes.new("dn")
    sc.world = bpy.data.worlds.new("dn")
    sc.render.engine = "CYCLES"
    c = sc.cycles
    c.device, c.samples, c.use_adaptive_sampling, c.use_denoising, c.denoiser, c.denoising_input_passes = "CPU", 4, False, True, "OPENIMAGEDENOISE", "RGB"
    c.pixel_filter_type, c.filter_width = "BOX", 0.01
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.view_settings.view_transform = "Raw"
    sc.render.image_settings.file_format = "OPEN_EXR"
    sc.render.image_settings.color_depth = "32"
    me = bpy.data.meshes.new("dn")
    r = h / w
    me.from_pydata([(-0.5, -r / 2, 0), (0.5, -r / 2, 0), (0.5, r / 2, 0), (-0.5, r / 2, 0)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new()
    for i, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[i].uv = q
    m = bpy.data.materials.new("dn")
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    t, e, o = n.new("ShaderNodeTexImage"), n.new("ShaderNodeEmission"), n.new("ShaderNodeOutputMaterial")
    t.image, t.interpolation = src, "Closest"
    l.new(t.outputs[0], e.inputs[0])
    l.new(e.outputs[0], o.inputs[0])
    me.materials.append(m)
    sc.collection.objects.link(bpy.data.objects.new("dn", me))
    d = bpy.data.cameras.new("dn")
    d.type, d.ortho_scale = "ORTHO", max(1, r)
    cam = bpy.data.objects.new("dncam", d)
    cam.location = (0, 0, 1)
    sc.collection.objects.link(cam)
    sc.camera = cam
    tmp = f"/tmp/dn-{os.getpid()}.exr"
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True, scene=sc.name)
    im = bpy.data.images.load(tmp, check_existing=False)
    im.colorspace_settings.name = "Non-Color"
    out = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(out)
    os.remove(tmp)
    bpy.data.scenes.remove(sc)
    return out.reshape(h, w, 4)[::-1, :, :3].copy()


def save_webp(a, path, q=88, srgb=True):
    from PIL import Image
    a = np.clip(a, 0, 1)
    if srgb:
        a = np.where(a <= 0.0031308, a * 12.92, 1.055 * np.power(a, 1 / 2.4) - 0.055)
    im = Image.fromarray((a * 255 + 0.5).astype(np.uint8))
    im.save(path, quality=q, method=6)
    return os.path.getsize(path)


def vertex_ao(o, spp=48, dist=1.2):
    """움직이는 부품: 정점 색에 차폐만 굽는다(자기 그림자, 접합부의 어둠)"""
    me = o.data
    ca = me.color_attributes.new("ao", "BYTE_COLOR", "POINT")
    me.color_attributes.active_color = ca
    S().world.light_settings.distance = dist
    S().cycles.samples = spp
    S().render.bake.target = "VERTEX_COLORS"
    select([o])
    bpy.ops.object.bake(type="AO")
    S().render.bake.target = "IMAGE_TEXTURES"


def plain_values(objs):
    """노드가 이어진 값(거칠기 얼룩 등)은 glTF로 나가지 않고 1로 바뀐다. 대표값만 남기고 연결을 끊는다."""
    for m in {s.material for o in objs for s in o.material_slots if s.material}:
        t = m.node_tree
        for b in [n for n in t.nodes if n.type == "BSDF_PRINCIPLED"]:
            for k in ("Roughness", "Normal", "Coat Normal", "Metallic"):
                for l in list(b.inputs[k].links):
                    t.links.remove(l)


def export(objs, path):
    plain_values(objs)
    select(objs)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials="EXPORT", export_image_format="NONE", export_animations=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_extras=True)
    return os.path.getsize(path)
