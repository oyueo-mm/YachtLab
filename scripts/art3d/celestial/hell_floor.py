"""Hell forecourt floor, baked from the game camera: real beveled, chipped basalt slabs at different heights, deep black joints, one wide rift with a lava stream meandering inside it.
Cycles renders two passes from the same perspective camera the game uses: <out>_lit.png (moon/sun light, ambient occlusion in the joints) and <out>_glow.png (emission only: the lava, seen only through the rifts).
Run: python hell_floor.py <out_prefix> <px_w> <px_h> <half_width> [samples] [cut_scale]
Camera (three.js world units, die edge = 1): position (0, 9, 14), looks at (0, 0, -2) with a 40 degree vertical field. Blender axes: x, -z, y."""
import sys, math, random
import bpy, bmesh
from mathutils import Vector

out = sys.argv[1]; PW = int(sys.argv[2]); PH = int(sys.argv[3]); HW = float(sys.argv[4])
samples = int(sys.argv[5]) if len(sys.argv) > 5 else 32; cutk = float(sys.argv[6]) if len(sys.argv) > 6 else 1.0
Y0, Y1 = -9.0, 9.0          # floor rows (blender y = -three z): near edge to just behind the seam
SC = float(sys.argv[7]) if len(sys.argv) > 7 else 1.35   # slab size scale (the phone's narrow field needs smaller slabs)
SK = SC / 1.35
rng = random.Random(5); random.seed(5)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def stream_x(y): return SK * (1.5 * math.sin(y * .33 + .4) + .7 * math.sin(y * .81 + 2.))   # the lava stream's centre line, wanders left and right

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

def mat_lava():
    """Mostly cooled black crust, stretched along the flow; the bright interior shows only in thin fissures between the plates."""
    m = bpy.data.materials.new("lava"); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new("ShaderNodeOutputMaterial"); e = nt.nodes.new("ShaderNodeEmission")
    tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); nz = nt.nodes.new("ShaderNodeTexNoise"); rp = nt.nodes.new("ShaderNodeValToRGB")
    mp.inputs["Scale"].default_value = (1.7, .32, 1.0)         # long plates: the flow runs along y
    nz.inputs["Scale"].default_value = 2.2; nz.inputs["Detail"].default_value = 5; nz.inputs["Roughness"].default_value = .62
    cr = rp.color_ramp; cr.elements[0].position = .0; cr.elements[0].color = (.006, .004, .004, 1)
    cr.elements[1].position = .50; cr.elements[1].color = (.012, .006, .005, 1)
    e1 = cr.elements.new(.535); e1.color = (.9, .16, .02, 1)
    e2 = cr.elements.new(.575); e2.color = (1.0, .40, .07, 1)
    e3 = cr.elements.new(.625); e3.color = (.02, .01, .008, 1)
    e.inputs["Strength"].default_value = 3.2
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], nz.inputs["Vector"]); nt.links.new(nz.outputs["Fac"], rp.inputs["Fac"]); nt.links.new(rp.outputs["Color"], e.inputs["Color"])
    nt.links.new(e.outputs["Emission"], o.inputs["Surface"]); return m

stone, lava = mat_stone(), mat_lava()
dark = bpy.data.materials.new("dark"); dark.use_nodes = True; dark.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.01, .01, .012, 1)

# lava far below the slab tops: only the rifts show it
dimm = bpy.data.materials.new("dim"); dimm.use_nodes = True; _nt = dimm.node_tree; _nt.nodes.clear(); _o = _nt.nodes.new("ShaderNodeOutputMaterial"); _em = _nt.nodes.new("ShaderNodeEmission")
_em.inputs["Color"].default_value = (1., .2, .04, 1); _em.inputs["Strength"].default_value = .008; _nt.links.new(_em.outputs["Emission"], _o.inputs["Surface"])
bpy.ops.mesh.primitive_plane_add(size=2 * HW + 40, location=(0, (Y0 + Y1) / 2, -2.6)); fl = bpy.context.object; fl.scale.y = (Y1 - Y0 + 40) / (2 * HW + 40); fl.data.materials.append(dimm)

# the stream itself: a flat strip of lava a little below the slab tops, following the rift's centre line
bm = bmesh.new(); row = []
ys = [Y0 - 2 + k * .25 for k in range(int((Y1 - Y0 + 6) / .25))]
for yy in ys:
    cxs = stream_x(yy); wd = SK * (.5 + .1 * math.sin(yy * 1.7)) * (1. - .4 * math.exp(-((yy + 3.5) / 1.3) ** 2))
    row.append((bm.verts.new((cxs - wd, yy, 0)), bm.verts.new((cxs + wd, yy, 0))))
for a_, b_ in zip(row[:-1], row[1:]): bm.faces.new((a_[0], a_[1], b_[1], b_[0]))
me = bpy.data.meshes.new("stream"); bm.to_mesh(me); bm.free()
stm = bpy.data.objects.new("stream", me); sc.collection.objects.link(stm); stm.location = (0, 0, -.62); stm.data.materials.append(lava)

# sites: mixed big slabs, medium pieces and rubble; mirrored pairs along the stream so that the rift opens exactly on its centre line
pts = []
nx = int((2 * HW) / (3.2 * SC)) + 1; ny = int((Y1 - Y0) / (3.2 * SC)) + 1
for i in range(nx):
    for j in range(ny):
        cx_ = -HW + (i + .5) * 2 * HW / nx; cy_ = Y0 + (j + .5) * (Y1 - Y0) / ny; roll = rng.random()
        if abs(cx_ - stream_x(cy_)) < 2.6 * SC: continue
        if roll < .45: pts.append((cx_ + rng.uniform(-.7, .7) * SC, cy_ + rng.uniform(-.7, .7) * SC))
        else:
            for _ in range(rng.randint(2, 3) if roll < .8 else rng.randint(4, 6)):
                pts.append((cx_ + rng.uniform(-1.5, 1.5) * SC, cy_ + rng.uniform(-1.5, 1.5) * SC))
sy = Y0
pairs = []
while sy < Y1:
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
    if tuple(sorted((a, b))) in pairset or abs(mx - stream_x(my)) < .55 * SC: return rng.uniform(1.3, 1.9) * SK       # the stream's rift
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
    bm = bmesh.new(); vs = [bm.verts.new((x, y, 0)) for (x, y) in poly]; f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, 0, -h), verts=[e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    area = abs(sum(poly[k][0] * poly[(k + 1) % len(poly)][1] - poly[(k + 1) % len(poly)][0] * poly[k][1] for k in range(len(poly)))) / 2
    cuts = max(6, min(26, int(10 * math.sqrt(area) * cutk)))
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    me = bpy.data.meshes.new("s"); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new("slab", me); sc.collection.objects.link(ob); ob.data.materials.append(stone)
    ob.location = (0, 0, r.uniform(-.28, .16) - .25); ob.rotation_euler = (r.uniform(-.07, .07), r.uniform(-.07, .07), 0)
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
bg.inputs["Color"].default_value = (.56, .58, .64, 1); bg.inputs["Strength"].default_value = .16
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 1.5; sun.angle = .07; sun.color = (.82, .87, 1.0); so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so)
so.rotation_euler = Vector((.4, .75, -.55)).to_track_quat("-Z", "Y").to_euler()    # light from the upper left, toward the viewer: (-.4, -.75 front, +.55) as in the scene
rim = bpy.data.lights.new("rim", "SUN"); rim.energy = .14; rim.angle = .05; rim.color = (1.0, .22, .10); ro = bpy.data.objects.new("rim", rim); sc.collection.objects.link(ro)
ro.rotation_euler = Vector((0, -.92, -.38)).to_track_quat("-Z", "Y").to_euler()    # the red moon behind the castle: low, far side, grazing the far edges of the slabs
lava.node_tree.nodes["Emission"].inputs["Strength"].default_value = 1.5
sc.render.filepath = out + "_lit.png"; bpy.ops.render.render(write_still=True)
lava.node_tree.nodes["Emission"].inputs["Strength"].default_value = 3.0; sun.energy = 0.0; rim.energy = 0.0; bg.inputs["Strength"].default_value = 0.0
for sl in [o for o in sc.objects if o.name.startswith("slab")]: sl.data.materials[0] = dark
fl.data.materials[0] = dark
sc.render.filepath = out + "_glow.png"; bpy.ops.render.render(write_still=True)
