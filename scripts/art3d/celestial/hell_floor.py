"""Hell forecourt floor, baked from the game camera: real beveled, chipped basalt slabs at different heights, deep black joints, one wide rift with a lava stream meandering inside it.
Cycles renders two passes from the same perspective camera the game uses: <out>_lit.png (moon/sun light, ambient occlusion in the joints) and <out>_glow.png (emission only: the lava, seen only through the rifts).
Run: python hell_floor.py <out_prefix> <px_w> <px_h> <half_width> [samples] [cut_scale]
Camera (three.js world units, die edge = 1): position (0, 9, 14), looks at (0, 0, -2) with a 40 degree vertical field. Blender axes: x, -z, y."""
import sys, math, random
import bpy, bmesh
from mathutils import Vector

out = sys.argv[1]; PW = int(sys.argv[2]); PH = int(sys.argv[3]); HW = float(sys.argv[4])
samples = int(sys.argv[5]) if len(sys.argv) > 5 else 32; cutk = float(sys.argv[6]) if len(sys.argv) > 6 else 1.0
Y0, Y1 = -9.0, 17.0          # floor rows (blender y = -three z): near edge to just behind the seam
SC = float(sys.argv[7]) if len(sys.argv) > 7 else 1.35   # slab size scale (the phone's narrow field needs smaller slabs)
SK = SC / 1.35
rng = random.Random(5); random.seed(5)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def stream_x(y): return SK * (1.5 * math.sin(y * .33 + .4) + .7 * math.sin(y * .81 + 2.))   # the lava stream's centre line, wanders left and right

YEND = 3.3                                              # the stream wells up beside the plinth at the castle gate
def cor_hw(y):
    """Half width of the rift the lava runs in: wide in front, narrowing with distance, closing under the rubble at the gate."""
    t = min(1., max(0., (y + 9.) / 12.)); tp = min(1., max(0., (YEND - .4 - y) / 1.6)) ** .7
    return SK * (1.1 - .6 * t) * (1. + .08 * math.sin(y * 1.7)) * tp

def mat_stone():
    m = bpy.data.materials.new("stone"); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord"); n1 = nt.nodes.new("ShaderNodeTexNoise"); n2 = nt.nodes.new("ShaderNodeTexNoise"); ramp = nt.nodes.new("ShaderNodeValToRGB")
    n1.inputs["Scale"].default_value = 1.6; n1.inputs["Detail"].default_value = 8; n2.inputs["Scale"].default_value = 24; n2.inputs["Detail"].default_value = 4
    mix = nt.nodes.new("ShaderNodeMath"); mix.operation = "MULTIPLY_ADD"; mix.inputs[1].default_value = .35
    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"]); nt.links.new(tc.outputs["Object"], n2.inputs["Vector"])
    nt.links.new(n1.outputs["Fac"], mix.inputs[0]); nt.links.new(n2.outputs["Fac"], mix.inputs[2])
    ramp.color_ramp.elements[0].position = .2; ramp.color_ramp.elements[0].color = (.021, .021, .023, 1)
    ramp.color_ramp.elements[1].position = .75; ramp.color_ramp.elements[1].color = (.100, .098, .105, 1)
    oi = nt.nodes.new("ShaderNodeObjectInfo"); mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = .7
    ad = nt.nodes.new("ShaderNodeMath"); ad.operation = "ADD"
    nt.links.new(oi.outputs["Random"], mul.inputs[0]); nt.links.new(mix.outputs[0], ad.inputs[0]); nt.links.new(mul.outputs[0], ad.inputs[1])
    nt.links.new(ad.outputs[0], ramp.inputs["Fac"]); nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = .55
    nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
    return m

def mat_lava(mode="beauty"):
    """One liquid stream: a continuous bright core, a few large black crust plates drifting on it, edges cooling to dark orange.
    mode 'beauty': seen by the camera; 'light': invisible to the camera but lights the stone (the lava light pass)."""
    m = bpy.data.materials.new("lava_" + mode); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new("ShaderNodeOutputMaterial"); e = nt.nodes.new("ShaderNodeEmission")
    uv = nt.nodes.new("ShaderNodeTexCoord"); sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mp = nt.nodes.new("ShaderNodeMapping"); vo = nt.nodes.new("ShaderNodeTexVoronoi"); vo2 = nt.nodes.new("ShaderNodeTexVoronoi")
    nz = nt.nodes.new("ShaderNodeTexNoise")
    mp.inputs["Scale"].default_value = (1.5, .34, 1.0)       # big plates, stretched along the flow
    vo.feature = "DISTANCE_TO_EDGE"; vo.inputs["Scale"].default_value = 1.0
    vo2.feature = "F1"; vo2.inputs["Scale"].default_value = 1.0
    nz.inputs["Scale"].default_value = 3.0; nz.inputs["Detail"].default_value = 3
    nt.links.new(uv.outputs["UV"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], vo.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], vo2.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], nz.inputs["Vector"])
    nt.links.new(uv.outputs["UV"], sep.inputs["Vector"])
    def math(op, a_, b_=None, clamp=False):
        n_ = nt.nodes.new("ShaderNodeMath"); n_.operation = op; n_.use_clamp = clamp
        for k, v in enumerate((a_, b_)):
            if v is None: continue
            if isinstance(v, (int, float)): n_.inputs[k].default_value = v
            else: nt.links.new(v, n_.inputs[k])
        return n_.outputs[0]
    ax = math("ABSOLUTE", math("SUBTRACT", sep.outputs["X"], .5))              # 0 on the centre line, .5 at the banks
    core = math("SUBTRACT", 1., math("MULTIPLY", ax, 2.), True)                # 1 centre -> 0 bank
    # a plate exists only in some Voronoi cells (random per cell) and only where the distance to the cell edge is large
    rnd = nt.nodes.new("ShaderNodeSeparateColor"); vc = nt.nodes.new("ShaderNodeTexVoronoi"); vc.feature = "F1"
    nt.links.new(mp.outputs["Vector"], vc.inputs["Vector"]); nt.links.new(vc.outputs["Color"], rnd.inputs["Color"])
    own = math("GREATER_THAN", rnd.outputs["Red"], .45)
    edge = math("SMOOTH_MAX", vo.outputs["Distance"], 0.0) if False else vo.outputs["Distance"]
    plate = math("MULTIPLY", own, math("MULTIPLY", math("SUBTRACT", edge, .035), 10., True))     # 1 inside a crust plate, soft edge
    plate = math("MULTIPLY", plate, math("MULTIPLY", core, 1.6, True))                          # plates thin out at the cool banks
    bright = math("ADD", math("MULTIPLY", core, .75), math("MULTIPLY", nz.outputs["Fac"], .25))
    bright = math("MULTIPLY", math("SUBTRACT", 1., plate), bright)
    cr = nt.nodes.new("ShaderNodeValToRGB"); cr.color_ramp.elements[0].position = .06; cr.color_ramp.elements[0].color = (.03, .006, .004, 1)
    cr.color_ramp.elements[1].position = .95; cr.color_ramp.elements[1].color = (1.0, .42, .08, 1)
    m1 = cr.color_ramp.elements.new(.35); m1.color = (.62, .09, .015, 1)
    nt.links.new(bright, cr.inputs["Fac"]); nt.links.new(cr.outputs["Color"], e.inputs["Color"])
    e.inputs["Strength"].default_value = 3.0
    if mode == "light":
        lp = nt.nodes.new("ShaderNodeLightPath"); mx = nt.nodes.new("ShaderNodeMixShader"); dk = nt.nodes.new("ShaderNodeBsdfDiffuse"); dk.inputs["Color"].default_value = (.004, .003, .003, 1)
        nt.links.new(lp.outputs["Is Camera Ray"], mx.inputs["Fac"]); nt.links.new(e.outputs["Emission"], mx.inputs[1]); nt.links.new(dk.outputs["BSDF"], mx.inputs[2]); nt.links.new(mx.outputs["Shader"], o.inputs["Surface"])
    else:
        nt.links.new(e.outputs["Emission"], o.inputs["Surface"])
    return m

stone, lava, lava_light = mat_stone(), mat_lava(), mat_lava('light')
dark = bpy.data.materials.new("dark"); dark.use_nodes = True; dark.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.01, .01, .012, 1)

# lava far below the slab tops: only the rifts show it
dimm = bpy.data.materials.new("dim"); dimm.use_nodes = True; _nt = dimm.node_tree; _nt.nodes.clear(); _o = _nt.nodes.new("ShaderNodeOutputMaterial"); _em = _nt.nodes.new("ShaderNodeEmission")
_em.inputs["Color"].default_value = (1., .2, .04, 1); _em.inputs["Strength"].default_value = .008; _nt.links.new(_em.outputs["Emission"], _o.inputs["Surface"])
bpy.ops.mesh.primitive_plane_add(size=2 * HW + 40, location=(0, (Y0 + Y1) / 2, -2.6)); fl = bpy.context.object; fl.scale.y = (Y1 - Y0 + 40) / (2 * HW + 40); fl.data.materials.append(dimm)

# the stream itself: a flat strip of lava a little below the slab tops, following the rift's centre line
bm = bmesh.new(); row = []
ys = [Y0 - 2 + k * .2 for k in range(int((YEND - Y0 + 2) / .2) + 1)]
for yy in ys:
    cxs = stream_x(yy); wd = cor_hw(yy) + .55 * SK * min(1., max(0., (YEND - .4 - yy) / 1.6))     # wider than the rift: the stone edges, not the strip, shape the lava's outline
    row.append((bm.verts.new((cxs - wd, yy, 0)), bm.verts.new((cxs + wd, yy, 0))))
uvl = bm.loops.layers.uv.new("UVMap")
for k, (a_, b_) in enumerate(zip(row[:-1], row[1:])):
    f_ = bm.faces.new((a_[0], a_[1], b_[1], b_[0]))
    for lp_, (u_, v_) in zip(f_.loops, ((0, ys[k]), (1, ys[k]), (1, ys[k + 1]), (0, ys[k + 1]))): lp_[uvl].uv = (u_, v_)
me = bpy.data.meshes.new("stream"); bm.to_mesh(me); bm.free()
stm = bpy.data.objects.new("stream", me); sc.collection.objects.link(stm); stm.location = (0, 0, -.3); stm.data.materials.append(lava)

# the gate's plinth: a low base with four steps facing the viewer, left of the stream's source
def box(cx, cy, w, d_, z0, z1, name):
    bm_ = bmesh.new(); bmesh.ops.create_cube(bm_, size=1.0)
    for v in bm_.verts: v.co.x = v.co.x * w + cx; v.co.y = v.co.y * d_ + cy; v.co.z = (v.co.z + .5) * (z1 - z0) + z0
    bmesh.ops.subdivide_edges(bm_, edges=bm_.edges[:], cuts=8, use_grid_fill=True)
    me_ = bpy.data.meshes.new(name); bm_.to_mesh(me_); bm_.free()
    ob_ = bpy.data.objects.new(name, me_); sc.collection.objects.link(ob_); ob_.data.materials.append(stone)
    bev_ = ob_.modifiers.new("bev", "BEVEL"); bev_.width = .07; bev_.segments = 2
    tx_ = bpy.data.textures.new("t", "CLOUDS"); tx_.noise_scale = .5; ds_ = ob_.modifiers.new("dis", "DISPLACE"); ds_.texture = tx_; ds_.strength = .05; ds_.mid_level = .5
    return ob_
PX = -.9 * SK
PLW = max(SK, .85)                                         # the plinth is as wide as the gate needs, whatever the slab scale
for k in range(3):
    box(PX, 1.7 + k * .6, (5.0 - k * .9) * PLW, .62, -1.0, -.12 + k * .2, "slab_step%d" % k)   # the lowest step is flush with the slabs and half buried
box(PX, 3.55, 2.8 * PLW, 1.2, -1.0, .3, "slab_plinth")
for k, (ox, oy, w_, d_) in enumerate(((-.55, 3.0, 1.0, .8), (.35, 3.15, .8, .7), (1.15, 2.85, .7, .6), (.0, 2.55, .55, .5))):    # broken rubble where the stream comes out from under the gate
    box(stream_x(oy) + ox * SK, oy, w_ * max(SK, .8), d_, -1.0, .15 + .06 * k, "slab_rubble%d" % k)

# sites: mixed big slabs, medium pieces and rubble; mirrored pairs along the stream so that the rift opens exactly on its centre line
pts = []
nx = int((2 * HW) / (3.2 * SC)) + 1; ny = int((Y1 - Y0) / (3.2 * SC)) + 1
for i in range(nx):
    for j in range(ny):
        cx_ = -HW + (i + .5) * 2 * HW / nx; cy_ = Y0 + (j + .5) * (Y1 - Y0) / ny; roll = rng.random()
        if (cy_ < 3.2 and abs(cx_ - stream_x(cy_)) < 2.6 * SC) or (cy_ > 0.5 and abs(cx_ - PX) < 3.2 * SK): continue
        if roll < .45: pts.append((cx_ + rng.uniform(-.7, .7) * SC, cy_ + rng.uniform(-.7, .7) * SC))
        else:
            for _ in range(rng.randint(2, 3) if roll < .8 else rng.randint(4, 6)):
                pts.append((cx_ + rng.uniform(-1.5, 1.5) * SC, cy_ + rng.uniform(-1.5, 1.5) * SC))
sy = Y0
pairs = []
while sy < 2.6:
    cxs = stream_x(sy); s = rng.uniform(1.2, 2.0) * SC; step = rng.uniform(1.6, 2.6) * SC
    la, lb = (cxs - s, sy + rng.uniform(-.4, .4)), (cxs + s, sy + rng.uniform(-.4, .4)); pts.append(la); pts.append(lb); pairs.append((len(pts) - 2, len(pts) - 1))
    # a second, farther ring of slabs on each side keeps the banks broken up
    pts.append((cxs - s - rng.uniform(1.8, 3.4) * SC, sy + rng.uniform(-.8, .8))); pts.append((cxs + s + rng.uniform(1.8, 3.4) * SC, sy + rng.uniform(-.8, .8)))
    sy += step
pairset = {tuple(sorted(p)) for p in pairs}

def clip(poly, nx_, ny_, c):
    out_ = []
    for k in range(len(poly)):
        p1, p2 = poly[k], poly[(k + 1) % len(poly)]
        d1 = nx_ * p1[0] + ny_ * p1[1] - c; d2 = nx_ * p2[0] + ny_ * p2[1] - c
        if d1 <= 0: out_.append(p1)
        if (d1 < 0 < d2) or (d2 < 0 < d1):
            t = d1 / (d1 - d2); out_.append((p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])))
    return out_

def pair_gap(mx, my, a, b):
    if tuple(sorted((a, b))) in pairset or abs(mx - stream_x(my)) < .55 * SC: return rng.uniform(.3, .45) * SK       # the stream's rift: the clamp below shapes its real edge
    r_ = random.Random(min(a, b) * 977 + max(a, b)); return r_.choice([.04, .05, .07, .09, .13])        # deep dark joints

nslab = 0
for i, (px, py) in enumerate(pts):
    poly = [(px - 6, py - 6), (px + 6, py - 6), (px + 6, py + 6), (px - 6, py + 6)]
    for j, (qx, qy) in enumerate(pts):
        if j == i: continue
        dx, dy = qx - px, qy - py; L = math.hypot(dx, dy)
        if L > 7 or L < 1e-6: continue
        nx_, ny_ = dx / L, dy / L; c = nx_ * (px + dx / 2) + ny_ * (py + dy / 2) - pair_gap(px + dx / 2, py + dy / 2, i, j) / 2
        poly = clip(poly, nx_, ny_, c)
        if len(poly) < 3: break
    if len(poly) < 3: continue
    # slabs on the left and right edges are cut off by the render, keep them as they are
    r = random.Random(i * 31 + 7); h = r.uniform(.28, .6)
    nearflag = False
    bm = bmesh.new(); vs = [bm.verts.new((x, y, 0)) for (x, y) in poly]; f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, 0, -h), verts=[e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    area = abs(sum(poly[k][0] * poly[(k + 1) % len(poly)][1] - poly[(k + 1) % len(poly)][0] * poly[k][1] for k in range(len(poly)))) / 2
    cuts = max(6, min(26, int(10 * math.sqrt(area) * cutk)))
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    # the rift's edge: every slab beside the stream is pushed back to a wavy, chipped line that follows the stream's S curve
    cx_m = sum(p_[0] for p_ in poly) / len(poly); cy_m = sum(p_[1] for p_ in poly) / len(poly)
    near = cy_m < YEND + .5 and any(abs(v.co.x - stream_x(v.co.y)) < cor_hw(v.co.y) * 1.3 + .05 for v in bm.verts)
    if near:
        side = 1 if cx_m > stream_x(cy_m) else -1; ph = r.uniform(0, 6.28); chip = r.uniform(.1, .3)
        for v in bm.verts:
            hw_ = cor_hw(v.co.y)
            if hw_ <= .02: continue
            e = max(.06, hw_ * (1. + .3 * math.sin(v.co.y * 2.1 + ph)) + chip * math.sin(v.co.y * 5.3 + ph * 1.7) * SK)
            if side * (v.co.x - stream_x(v.co.y)) < e: v.co.x = stream_x(v.co.y) + side * e
    nearflag = near
    me = bpy.data.meshes.new("s"); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new("slab", me); sc.collection.objects.link(ob); ob.data.materials.append(stone)
    ob.location = (0, 0, r.uniform(-.1, .02) if nearflag else r.uniform(-.28, .16) - .25); ob.rotation_euler = (0, 0, 0) if nearflag else (r.uniform(-.07, .07), r.uniform(-.07, .07), 0)
    bev = ob.modifiers.new("bev", "BEVEL"); bev.width = r.uniform(.07, .2); bev.segments = 3; bev.limit_method = "ANGLE"
    tex = bpy.data.textures.new("t", "CLOUDS"); tex.noise_scale = r.uniform(.6, 1.3); tex.noise_depth = 4
    dis = ob.modifiers.new("dis", "DISPLACE"); dis.texture = tex; dis.strength = r.uniform(.25, .45); dis.mid_level = .5; dis.direction = "Z"
    tex2 = bpy.data.textures.new("t2", "CLOUDS"); tex2.noise_scale = .08; tex2.noise_depth = 2
    d2 = ob.modifiers.new("dis2", "DISPLACE"); d2.texture = tex2; d2.strength = .035; d2.mid_level = .5; d2.direction = "NORMAL"
    nslab += 1
print("slabs", nslab)

cam = bpy.data.cameras.new("c"); cam.angle_y = math.radians(40); cam.sensor_fit = "VERTICAL"
co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); co.location = (0, -14, 9); sc.camera = co
d = Vector((0, 2, 0)) - Vector(co.location); co.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.device = "CPU"; sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = PW, PH; sc.render.image_settings.file_format = "PNG"; sc.view_settings.view_transform = "Standard"
w_ = bpy.data.worlds.new("w"); sc.world = w_; w_.use_nodes = True; bg = w_.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (.56, .58, .64, 1); bg.inputs["Strength"].default_value = .13
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 1.45; sun.angle = .07; sun.color = (.82, .87, 1.0); so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so)
so.rotation_euler = Vector((.4, .75, -.55)).to_track_quat("-Z", "Y").to_euler()    # light from the upper left, toward the viewer: (-.4, -.75 front, +.55) as in the scene
rim = bpy.data.lights.new("rim", "SUN"); rim.energy = .14; rim.angle = .05; rim.color = (1.0, .22, .10); ro = bpy.data.objects.new("rim", rim); sc.collection.objects.link(ro)
ro.rotation_euler = Vector((0, -.92, -.38)).to_track_quat("-Z", "Y").to_euler()    # the red moon behind the castle: low, far side, grazing the far edges of the slabs
fl.data.materials[0] = dark
stm.data.materials[0] = dark
# pass 1 (lit): the sun, the grazing red rim and a low sky; no lava at all
sc.render.filepath = out + "_lit.png"; bpy.ops.render.render(write_still=True)
# pass 2 (lava light): only the lava lights the stone: walls brightest, top edges next, tops fade within a slab's reach; the lava itself is hidden from the camera
sun.energy = 0.0; rim.energy = 0.0; bg.inputs["Strength"].default_value = 0.0
lava_light.node_tree.nodes["Emission"].inputs["Strength"].default_value = 42.0
stm.data.materials[0] = lava_light
dl = bpy.data.materials.new("dimlight"); dl.use_nodes = True; _n = dl.node_tree; _n.nodes.clear(); _o2 = _n.nodes.new("ShaderNodeOutputMaterial"); _e2 = _n.nodes.new("ShaderNodeEmission"); _lp2 = _n.nodes.new("ShaderNodeLightPath"); _mx2 = _n.nodes.new("ShaderNodeMixShader"); _dk2 = _n.nodes.new("ShaderNodeBsdfDiffuse")
_e2.inputs["Color"].default_value = (1., .2, .04, 1); _e2.inputs["Strength"].default_value = .22; _dk2.inputs["Color"].default_value = (.004, .003, .003, 1)
_n.links.new(_lp2.outputs["Is Camera Ray"], _mx2.inputs["Fac"]); _n.links.new(_e2.outputs["Emission"], _mx2.inputs[1]); _n.links.new(_dk2.outputs["BSDF"], _mx2.inputs[2]); _n.links.new(_mx2.outputs["Shader"], _o2.inputs["Surface"])
fl.data.materials[0] = dl
sc.render.filepath = out + "_lavalight.png"; bpy.ops.render.render(write_still=True)
# pass 3 (glow): the lava as the camera sees it, everything else black
for sl in [o for o in sc.objects if o.name.startswith("slab")]: sl.data.materials[0] = dark
fl.data.materials[0] = dark
mk = bpy.data.materials.new("mask"); mk.use_nodes = True; _t = mk.node_tree; _t.nodes.clear(); _oo = _t.nodes.new("ShaderNodeOutputMaterial"); _ee = _t.nodes.new("ShaderNodeEmission"); _ee.inputs["Strength"].default_value = 1.0; _t.links.new(_ee.outputs["Emission"], _oo.inputs["Surface"])
stm.data.materials[0] = mk
sc.render.filepath = out + "_glow.png"; bpy.ops.render.render(write_still=True)
