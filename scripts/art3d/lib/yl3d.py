"""YachtDiceLab 3D 제작 공통 도구 (Blender 5.x `bpy`, Cycles CPU).

게임 좌표(x 오른쪽, y 위, z 보는 사람 쪽)로 모델을 쓰고 V()로 Blender 좌표(z 위)로 옮긴다. glTF 내보내기(+Y up)가 다시 게임 좌표로 돌려놓는다.
빛 약속: 왼쪽 위에서 오는 주광 L = normalize(-0.4, 0.55, 0.75), 그림자는 오른쪽 아래. 색 변환은 AgX.
"""
import math, os
import bpy, bmesh
from mathutils import Vector, Matrix

LIGHT = Vector((-0.4, 0.55, 0.75)).normalized()  # 화면 좌표(x 오른쪽, y 위, z 보는 쪽)
S = lambda: bpy.context.scene
Q = float(os.environ.get("ART3D_Q", "1"))  # 모델 정밀도: 1 = 오프라인 렌더, 0.4 안팎 = 실시간 내보내기
qn = lambda n, lo=1: max(lo, round(n * Q))


def V(x, y, z):
    return Vector((x, -z, y))


def srgb(h, a=1.0):
    """'#rrggbb' -> 선형 RGBA"""
    h = h.lstrip("#")
    f = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return tuple(f(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4)) + (a,)


def reset(samples=64, res=(960, 720), transparent=False, look="AgX - Medium High Contrast", exposure=0.0, bounces=8, seed=1):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = S()
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    s.render.engine = "CYCLES"
    c = s.cycles
    c.device = "CPU"
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.015
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.max_bounces = bounces
    c.transparent_max_bounces = 16
    c.transmission_bounces = 10
    c.sample_clamp_indirect = 6
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.seed = seed
    s.render.resolution_x, s.render.resolution_y = res
    s.render.film_transparent = transparent
    s.render.use_persistent_data = True
    s.view_settings.view_transform = "AgX"
    try:
        s.view_settings.look = look
    except TypeError:
        pass
    s.view_settings.exposure = exposure
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    return s


def world(color="#101626", strength=1.0):
    bg = S().world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = srgb(color)
    bg.inputs[1].default_value = strength


def camera(pos, look, fov, ortho=None):
    """게임 좌표의 카메라. fov는 세로 화각(도, three.js와 같음)."""
    d = bpy.data.cameras.new("cam")
    o = bpy.data.objects.new("cam", d)
    S().collection.objects.link(o)
    o.location = V(*pos)
    o.rotation_euler = (V(*look) - V(*pos)).to_track_quat("-Z", "Y").to_euler()
    d.sensor_fit = "VERTICAL"
    d.angle = math.radians(fov)
    d.clip_end = 500
    if ortho:
        d.type = "ORTHO"
        d.ortho_scale = ortho
    S().camera = o
    return o


def area(pos, look, size, power, color="#ffffff", visible=False, shape=None):
    d = bpy.data.lights.new("area", "AREA")
    d.shape = "RECTANGLE"
    d.size, d.size_y = size
    d.energy = power
    d.color = srgb(color)[:3]
    o = bpy.data.objects.new("area", d)
    S().collection.objects.link(o)
    o.location = V(*pos)
    o.rotation_euler = (V(*look) - V(*pos)).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = visible
    return o


# ---------------------------------------------------------------- 재질
def _mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    return m, m.node_tree, n["Principled BSDF"]


def _noise(t, scale, detail=4, rough=0.55, coord="Object", stretch=None):
    tc = t.nodes.new("ShaderNodeTexCoord")
    mp = t.nodes.new("ShaderNodeMapping")
    if stretch:
        mp.inputs["Scale"].default_value = stretch
    nz = t.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = scale
    nz.inputs["Detail"].default_value = detail
    nz.inputs["Roughness"].default_value = rough
    t.links.new(tc.outputs[coord], mp.inputs[0])
    t.links.new(mp.outputs[0], nz.inputs["Vector"])
    return nz


def _bump(t, b, src, strength, dist=0.02, coat=False):
    bp = t.nodes.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = strength
    bp.inputs["Distance"].default_value = dist
    t.links.new(src, bp.inputs["Height"])
    t.links.new(bp.outputs[0], b.inputs["Coat Normal" if coat else "Normal"])
    return bp


def _ramp(t, src, stops):
    r = t.nodes.new("ShaderNodeValToRGB")
    e = r.color_ramp.elements
    while len(e) < len(stops):
        e.new(0.5)
    for el, (p, c) in zip(e, stops):
        el.position = p
        el.color = c
    t.links.new(src, r.inputs[0])
    return r


def principled(name, color, rough=0.5, metal=0.0, coat=0.0, coat_rough=0.05, sss=0.0, sss_color=None, trans=0.0, ior=1.5, sheen=0.0, emit=None, emit_strength=0.0, wear=0.0, peel=0.0, alpha=1.0):
    """기본 재질. wear = 거칠기 얼룩(손때), peel = 도장 표면의 미세한 굴곡"""
    m, t, b = _mat(name)
    I = b.inputs
    I["Base Color"].default_value = srgb(color) if isinstance(color, str) else color
    I["Roughness"].default_value = rough
    I["Metallic"].default_value = metal
    I["Coat Weight"].default_value = coat
    I["Coat Roughness"].default_value = coat_rough
    I["IOR"].default_value = ior
    I["Transmission Weight"].default_value = trans
    I["Alpha"].default_value = alpha
    I["Sheen Weight"].default_value = sheen
    if sss:
        I["Subsurface Weight"].default_value = sss
        I["Subsurface Radius"].default_value = (1.0, 0.6, 0.4) if not sss_color else srgb(sss_color)[:3]
        I["Subsurface Scale"].default_value = 0.12
    if emit:
        I["Emission Color"].default_value = srgb(emit)
        I["Emission Strength"].default_value = emit_strength
    if wear:
        nz = _noise(t, 3.2, 8, 0.65)
        mr = t.nodes.new("ShaderNodeMapRange")
        mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = 0.3, 0.7
        mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = max(0.02, rough - wear), min(1, rough + wear)
        t.links.new(nz.outputs[0], mr.inputs[0])
        t.links.new(mr.outputs[0], I["Roughness"])
    if peel:
        _bump(t, b, _noise(t, 38, 2).outputs[0], peel, 0.004)
    return m


def brushed(name, color, rough=0.32, axis="x"):
    m, t, b = _mat(name)
    b.inputs["Base Color"].default_value = srgb(color)
    b.inputs["Metallic"].default_value = 1
    st = {"x": (0.6, 60, 60), "y": (60, 0.6, 60), "z": (60, 60, 0.6)}[axis]
    nz = _noise(t, 4, 6, 0.6, stretch=st)
    mr = t.nodes.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = rough - 0.12, rough + 0.16
    t.links.new(nz.outputs[0], mr.inputs[0])
    b.inputs["Roughness"].default_value = rough
    t.links.new(mr.outputs[0], b.inputs["Roughness"])
    _bump(t, b, nz.outputs[0], 0.12, 0.004)
    return m


def glass(name, tint="#ffffff", rough=0.0, ior=1.45, thin=True):
    """thin: 두께가 없는 유리 판(굴절 없이 반사만, 소음이 적음)"""
    m, t, b = _mat(name)
    if not thin:
        b.inputs["Base Color"].default_value = srgb(tint)
        b.inputs["Transmission Weight"].default_value = 1
        b.inputs["Roughness"].default_value = rough
        b.inputs["IOR"].default_value = ior
        return m
    n = t.nodes
    n.remove(b)
    out = n["Material Output"]
    tr, gl, mx, fr = n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeBsdfGlossy"), n.new("ShaderNodeMixShader"), n.new("ShaderNodeFresnel")
    tr.inputs[0].default_value = srgb(tint)
    gl.inputs["Roughness"].default_value = max(rough, 0.01)
    fr.inputs[0].default_value = ior
    t.links.new(fr.outputs[0], mx.inputs[0])
    t.links.new(tr.outputs[0], mx.inputs[1])
    t.links.new(gl.outputs[0], mx.inputs[2])
    t.links.new(mx.outputs[0], out.inputs[0])
    return m


def clear_plastic(name, tint="#eaf4ff", edge=0.55, ior=1.5):
    """사출 투명 플라스틱: 정면은 맑고 가장자리로 갈수록 빛을 머금는다. 실시간 재질(clearShell)과 같은 식"""
    m, t, b = _mat(name)
    n = t.nodes
    b.inputs["Base Color"].default_value = srgb(tint)
    b.inputs["Roughness"].default_value = 0.03
    b.inputs["Coat Weight"].default_value = 1
    lw = n.new("ShaderNodeLayerWeight")
    lw.inputs[0].default_value = 0.35
    pw = n.new("ShaderNodeMath")
    pw.operation = "POWER"
    pw.inputs[1].default_value = 2.2
    mr = n.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 0.05, edge
    t.links.new(lw.outputs["Facing"], pw.inputs[0])
    t.links.new(pw.outputs[0], mr.inputs[0])
    tr, gl, mx, ad, fr = n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeBsdfGlossy"), n.new("ShaderNodeMixShader"), n.new("ShaderNodeMixShader"), n.new("ShaderNodeFresnel")
    gl.inputs["Roughness"].default_value = 0.03
    fr.inputs[0].default_value = ior
    t.links.new(mr.outputs[0], mx.inputs[0])
    t.links.new(tr.outputs[0], mx.inputs[1])
    t.links.new(b.outputs[0], mx.inputs[2])
    t.links.new(fr.outputs[0], ad.inputs[0])
    t.links.new(mx.outputs[0], ad.inputs[1])
    t.links.new(gl.outputs[0], ad.inputs[2])
    t.links.new(ad.outputs[0], n["Material Output"].inputs[0])
    return m


def emissive(name, color, strength):
    m, t, b = _mat(name)
    b.inputs["Base Color"].default_value = (0, 0, 0, 1)
    b.inputs["Emission Color"].default_value = srgb(color)
    b.inputs["Emission Strength"].default_value = strength
    return m


# ---------------------------------------------------------------- 모양
def link(o, mat=None, parent=None):
    if o.name not in S().collection.objects:
        S().collection.objects.link(o)
    if mat:
        o.data.materials.clear()
        o.data.materials.append(mat)
    if parent:
        o.parent = parent
    return o


def smooth(o, angle=35):
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(angle))
    return o


def bevel(o, w, seg=3, angle=30, harden=True):
    m = o.modifiers.new("bevel", "BEVEL")
    m.width, m.segments, m.limit_method, m.angle_limit = w, seg, "ANGLE", math.radians(angle)
    m.harden_normals = harden
    return o


def subsurf(o, lv=2):
    m = o.modifiers.new("ss", "SUBSURF")
    m.levels = m.render_levels = lv
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def box(size, pos, mat, bev=0.04, seg=4, name="box", rot=None):
    """게임 좌표 크기(w,h,d)"""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, verts=bm.verts, vec=(size[0], size[2], size[1]))
    seg = qn(seg, 2)
    if bev:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bev, min(size) * 0.49), segments=seg, profile=0.5, affect="EDGES")
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), mat)
    o.location = V(*pos)
    if rot:
        o.rotation_euler = rot
    return smooth(o, 50)


def lathe(profile, pos, mat, steps=96, name="lathe", angle=40):
    """profile = [(반지름, 높이)], 게임 y축 둘레로 돌린다"""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    steps = qn(steps, 10)
    vs = [bm.verts.new((r, 0, h)) for r, h in profile]
    es = [bm.edges.new((a, b)) for a, b in zip(vs, vs[1:])]
    bmesh.ops.spin(bm, geom=vs + es, axis=(0, 0, 1), cent=(0, 0, 0), dvec=(0, 0, 0), angle=2 * math.pi, steps=steps, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), mat)
    o.location = V(*pos)
    return smooth(o, angle)


def round_profile(pts, r=0.02, n=4):
    """꺾인 옆모습의 모서리를 둥글린다(lathe용)"""
    n = qn(n, 2)
    out = [pts[0]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        a, b, c = Vector(a), Vector(b), Vector(c)
        u, v = a - b, c - b
        k = min(r, u.length * 0.45, v.length * 0.45)
        p, q = b + u.normalized() * k, b + v.normalized() * k
        for i in range(n + 1):
            t = i / n
            out.append(tuple(p * (1 - t) ** 2 + b * 2 * t * (1 - t) + q * t * t))
    out.append(pts[-1])
    return out


def rrect(w, h, r, cx=0, cy=0, n=10):
    n = qn(n, 4)
    pts = []
    for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + sx * (w / 2 - r) + r * math.cos(a), cy + sy * (h / 2 - r) + r * math.sin(a)))
    return pts


def fillet(pts, radii, n=10):
    """닫힌 다각형의 꼭짓점을 둥글린다"""
    n = qn(n, 2)
    out = []
    N = len(pts)
    for i in range(N):
        a, b, c = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % N])
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        if r <= 0:
            out.append(tuple(b))
            continue
        u, v = (a - b).normalized(), (c - b).normalized()
        half = math.acos(max(-1, min(1, u.dot(v)))) / 2
        d = min(r / math.tan(half), (a - b).length * 0.48, (c - b).length * 0.48)
        p, q = b + u * d, b + v * d
        k = d * math.tan(half)
        cen = b + (u + v).normalized() * (k / math.sin(half))
        a0, a1 = math.atan2(*(p - cen).yx), math.atan2(*(q - cen).yx)
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for j in range(n + 1):
            t = a0 + da * j / n
            out.append((cen.x + k * math.cos(t), cen.y + k * math.sin(t)))
    return out


def plate(outline, holes, thick, mat, bev=0.03, seg=4, name="plate"):
    """2D 윤곽(구멍 포함)을 두께와 모서리 라운드가 있는 판으로. XY 평면에 서고 +Z로 두께의 절반씩."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = max(0, thick / 2 - bev)
    cu.bevel_depth = bev
    cu.bevel_resolution = qn(seg, 1)
    cu.offset = -bev
    for loop in [outline] + list(holes):
        sp = cu.splines.new("POLY")
        sp.points.add(len(loop) - 1)
        for p, (x, y) in zip(sp.points, loop):
            p.co = (x, y, 0, 1)
        sp.use_cyclic_u = True
    o = bpy.data.objects.new(name, cu)
    S().collection.objects.link(o)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    o = link(bpy.data.objects.new(name, me), mat)
    return smooth(o, 32)


def face_front(o, pos):
    """XY 판을 게임의 정면(+z)을 보게 세운다"""
    o.matrix_world = Matrix.Translation(V(*pos)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    return o


def face_side(o, x):
    """XY 판(가로=게임 z, 세로=게임 y)을 옆면(±x)에 세운다"""
    # 판의 x축 -> 게임 z(-blender y), 판의 y축 -> 게임 y(blender z), 두께 -> x
    m = Matrix(((0, 0, -1, x), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    o.matrix_world = m
    return o


def tube(points, r, mat, cyclic=False, name="tube", res=6, smooth_curve=False):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = qn(res, 1)
    cu.use_fill_caps = True
    sp = cu.splines.new("NURBS" if smooth_curve else "POLY")
    sp.points.add(len(points) - 1)
    for p, q in zip(sp.points, points):
        p.co = (*V(*q), 1)
    sp.use_cyclic_u = cyclic
    if smooth_curve:
        sp.order_u = 4
        sp.use_endpoint_u = True
        sp.resolution_u = 8
    o = bpy.data.objects.new(name, cu)
    S().collection.objects.link(o)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    return smooth(link(bpy.data.objects.new(name, me), mat), 40)


def render(path, frame=None):
    s = S()
    if frame is not None:
        s.frame_set(frame)
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    s.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)
