"""Hell plaza slab tile: real beveled, chipped, tilted stone slabs with open joints, rendered top-down with Cycles.
Output: <out>_lit.png (uniform-sky lit: occlusion in the joints and under the chipped edges) and <out>_glow.png (emission only: the lava seen through the joints).
Run: python hell_slab.py <out_prefix> [size] [samples]. The tile repeats: slab layout is periodic and every slab stays inside its own cell."""
import sys, math, random
import bpy, bmesh

out = sys.argv[1]; size = int(sys.argv[2]) if len(sys.argv) > 2 else 1024; samples = int(sys.argv[3]) if len(sys.argv) > 3 else 24
random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
N = 5                      # slabs per side
T = 8.0                    # tile size
cell = T / N

def mat_stone():
    m = bpy.data.materials.new("stone"); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord"); n1 = nt.nodes.new("ShaderNodeTexNoise"); n2 = nt.nodes.new("ShaderNodeTexNoise"); ramp = nt.nodes.new("ShaderNodeValToRGB")
    n1.inputs["Scale"].default_value = 2.2; n1.inputs["Detail"].default_value = 8; n2.inputs["Scale"].default_value = 38; n2.inputs["Detail"].default_value = 4
    mix = nt.nodes.new("ShaderNodeMath"); mix.operation = "MULTIPLY_ADD"; mix.inputs[1].default_value = .35; 
    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"]); nt.links.new(tc.outputs["Object"], n2.inputs["Vector"])
    nt.links.new(n1.outputs["Fac"], mix.inputs[0]); nt.links.new(n2.outputs["Fac"], mix.inputs[2])
    ramp.color_ramp.elements[0].position = .2; ramp.color_ramp.elements[0].color = (.022, .021, .027, 1)
    ramp.color_ramp.elements[1].position = .75; ramp.color_ramp.elements[1].color = (.115, .105, .125, 1)
    oi = nt.nodes.new("ShaderNodeObjectInfo"); mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = .7
    ad = nt.nodes.new("ShaderNodeMath"); ad.operation = "ADD"
    nt.links.new(oi.outputs["Random"], mul.inputs[0]); nt.links.new(mix.outputs[0], ad.inputs[0]); nt.links.new(mul.outputs[0], ad.inputs[1])
    nt.links.new(ad.outputs[0], ramp.inputs["Fac"]); nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = .55
    nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
    return m

def mat_lava():
    m = bpy.data.materials.new("lava"); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new("ShaderNodeOutputMaterial"); e = nt.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (1.0, .22, .03, 1); e.inputs["Strength"].default_value = 1.1
    nt.links.new(e.outputs["Emission"], o.inputs["Surface"]); return m

stone, lava = mat_stone(), mat_lava()

# the joint floor: lava far below the slab tops, so only the joints show it and it sits in shadow
bpy.ops.mesh.primitive_plane_add(size=T * 3, location=(0, 0, -.55)); fl = bpy.context.object; fl.data.materials.append(lava)

# irregular slabs: a jittered periodic point set, every slab is the Voronoi cell of its point, pulled in by half a joint width
rng = random.Random(9)
M = 4          # a few big slabs; some are broken up into medium pieces and small rubble
pts = []
for i in range(M):
    for j in range(M):
        cx_, cy_ = (i + .5) * T / M - T / 2, (j + .5) * T / M - T / 2; roll = rng.random()
        if roll < .5: pts.append((cx_ + rng.uniform(-.55, .55), cy_ + rng.uniform(-.55, .55)))
        else:
            for _ in range(rng.randint(2, 3) if roll < .8 else rng.randint(4, 6)):
                pts.append((cx_ + rng.uniform(-1., 1.), cy_ + rng.uniform(-1., 1.)))
allp = [(x + tx, y + ty, i) for i, (x, y) in enumerate(pts) for tx in (-T, 0, T) for ty in (-T, 0, T)]
def clip(poly, nx, ny, c):  # keep nx*x + ny*y <= c
    out_ = []
    for k in range(len(poly)):
        p1, p2 = poly[k], poly[(k + 1) % len(poly)]
        d1 = nx * p1[0] + ny * p1[1] - c; d2 = nx * p2[0] + ny * p2[1] - c
        if d1 <= 0: out_.append(p1)
        if (d1 < 0 < d2) or (d2 < 0 < d1):
            t = d1 / (d1 - d2); out_.append((p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])))
    return out_
gap = .075
K = 2 * math.pi / T
def pair_gap(mx, my, a, b):
    # two meandering bands across the tile (periodic) open up into wide rifts; every other joint is a hairline
    f1 = abs(math.sin(K * (mx + my) + .4 * math.sin(K * 2 * mx)))
    f2 = abs(math.sin(K * (mx - 2 * my) + 1.0 + .5 * math.sin(K * my)))
    if f1 < .24 or f2 < .20: return .30
    r_ = random.Random(min(a, b) * 977 + max(a, b)); return r_.choice([.03, .04, .05, .07])
for i, (px, py) in enumerate(pts):
    poly = [(px - 3, py - 3), (px + 3, py - 3), (px + 3, py + 3), (px - 3, py + 3)]
    for (qx, qy, j) in allp:
        if j == i and abs(qx - px) < 1e-6 and abs(qy - py) < 1e-6: continue
        dx, dy = qx - px, qy - py; L = math.hypot(dx, dy)
        if L > 3.2: continue
        nx, ny = dx / L, dy / L; c = nx * (px + dx / 2) + ny * (py + dy / 2) - pair_gap(px + dx / 2, py + dy / 2, i, j) / 2
        poly = clip(poly, nx, ny, c)
        if len(poly) < 3: break
    if len(poly) < 3: continue
    r = random.Random(i * 31 + 7); h = r.uniform(.2, .45)
    for tx in (-T, 0, T):
        for ty in (-T, 0, T):
            if abs(px + tx) > T * .75 or abs(py + ty) > T * .75: continue
            bm = bmesh.new(); vs = [bm.verts.new((x, y, 0)) for (x, y) in poly]; f = bm.faces.new(vs)
            ext = bmesh.ops.extrude_face_region(bm, geom=[f]); 
            bmesh.ops.translate(bm, vec=(0, 0, -h), verts=[e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)])
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bmesh.ops.triangulate(bm, faces=bm.faces[:])
            bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=28, use_grid_fill=True)
            me = bpy.data.meshes.new("s"); bm.to_mesh(me); bm.free()
            ob = bpy.data.objects.new("slab", me); sc.collection.objects.link(ob); ob.data.materials.append(stone)
            ob.location = (tx, ty, r.uniform(-.16, .12)); ob.rotation_euler = (r.uniform(-.06, .06), r.uniform(-.06, .06), 0)
            ob.pass_index = i
            bev = ob.modifiers.new("bev", "BEVEL"); bev.width = r.uniform(.06, .16); bev.segments = 3; bev.limit_method = "ANGLE"
            tex = bpy.data.textures.new("t", "CLOUDS"); tex.noise_scale = r.uniform(.5, 1.1); tex.noise_depth = 4
            dis = ob.modifiers.new("dis", "DISPLACE"); dis.texture = tex; dis.strength = r.uniform(.22, .4); dis.mid_level = .5; dis.direction = "Z"
            tex2 = bpy.data.textures.new("t2", "CLOUDS"); tex2.noise_scale = .07; tex2.noise_depth = 2
            d2 = ob.modifiers.new("dis2", "DISPLACE"); d2.texture = tex2; d2.strength = .03; d2.mid_level = .5; d2.direction = "NORMAL"

cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = T
co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); co.location = (0, 0, 6); co.rotation_euler = (0, 0, 0); sc.camera = co
sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.device = "CPU"; sc.cycles.use_denoising = True
sc.render.resolution_x = sc.render.resolution_y = size; sc.render.image_settings.file_format = "PNG"; sc.render.film_transparent = False
sc.view_settings.view_transform = "Standard"
w_ = bpy.data.worlds.new("w"); sc.world = w_; w_.use_nodes = True; bg = w_.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (.55, .58, .68, 1); bg.inputs["Strength"].default_value = .28
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 1.7; sun.angle = .08; so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so)
so.rotation_euler = (math.radians(38), 0, math.radians(-24))  # light from the upper left, low angle, as in the scene
dark = bpy.data.materials.new("dark"); dark.use_nodes = True; dark.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.01, .01, .012, 1)
fl.data.materials[0] = dark
sc.render.filepath = out + "_lit.png"; bpy.ops.render.render(write_still=True)
fl.data.materials[0] = lava; sun.energy = 0.0
bg.inputs["Strength"].default_value = 0.0
sc.render.filepath = out + "_glow.png"; bpy.ops.render.render(write_still=True)
