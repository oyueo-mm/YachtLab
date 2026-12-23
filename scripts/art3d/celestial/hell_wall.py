"""Hell castle wall tile (ashlar courses seen from the front; same camera/light as the slab tile). Hell plaza slab tile: real beveled, chipped, tilted stone slabs with open joints, rendered top-down with Cycles.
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

# ashlar masonry: courses of different height, blocks of different length, every block pushed out by a different amount; periodic by construction
rng = random.Random(23)
def split(total, n, lo, hi):
    v = [rng.uniform(lo, hi) for _ in range(n)]; k = total / sum(v); return [x * k for x in v]
rows = split(T, 8, .55, 1.25)
gapw = .05
yy = -T / 2
for ri, rh in enumerate(rows):
    ws = split(T, rng.randint(3, 5), .8, 2.6); xx = -T / 2 + rng.uniform(0, 1.5)
    for wi, ww in enumerate(ws):
        r = random.Random(ri * 53 + wi * 7 + 1)
        for tx in (-T, 0, T):
            for ty in (-T, 0, T):
                x = xx + ww / 2 + tx; y = yy + rh / 2 + ty
                if abs(x) > T * .8 or abs(y) > T * .8: continue
                w = ww - gapw * r.uniform(.8, 1.8); d = rh - gapw * r.uniform(.8, 1.8); h = r.uniform(.25, .5)
                bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
                bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, 0, -h / 2), verts=bm.verts)
                bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=42, use_grid_fill=True)
                me = bpy.data.meshes.new("s"); bm.to_mesh(me); bm.free()
                ob = bpy.data.objects.new("blk", me); sc.collection.objects.link(ob); ob.data.materials.append(stone)
                ob.location = (x, y, r.uniform(-.3, .25)); ob.rotation_euler = (r.uniform(-.02, .02), r.uniform(-.02, .02), r.uniform(-.012, .012))
                bev = ob.modifiers.new("bev", "BEVEL"); bev.width = r.uniform(.08, .2); bev.segments = 3; bev.limit_method = "ANGLE"
                tex = bpy.data.textures.new("t", "CLOUDS"); tex.noise_scale = r.uniform(.4, .9); tex.noise_depth = 4
                dis = ob.modifiers.new("dis", "DISPLACE"); dis.texture = tex; dis.strength = r.uniform(.3, .55); dis.mid_level = .5; dis.direction = "Z"
                tex2 = bpy.data.textures.new("t2", "CLOUDS"); tex2.noise_scale = .06; tex2.noise_depth = 2
                d2 = ob.modifiers.new("dis2", "DISPLACE"); d2.texture = tex2; d2.strength = .03; d2.mid_level = .5; d2.direction = "NORMAL"
        xx += ww
    yy += rh

cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = T
co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); co.location = (0, 0, 6); co.rotation_euler = (0, 0, 0); sc.camera = co
sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.device = "CPU"; sc.cycles.use_denoising = True
sc.render.resolution_x = sc.render.resolution_y = size; sc.render.image_settings.file_format = "PNG"; sc.render.film_transparent = False
sc.view_settings.view_transform = "Standard"
w_ = bpy.data.worlds.new("w"); sc.world = w_; w_.use_nodes = True; bg = w_.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (.55, .58, .68, 1); bg.inputs["Strength"].default_value = .28
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 2.4; sun.angle = .08; so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so)
so.rotation_euler = (math.radians(62), 0, math.radians(-24))  # light from the upper left, low angle, as in the scene
dark = bpy.data.materials.new("dark"); dark.use_nodes = True; dark.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.01, .01, .012, 1)
fl.data.materials[0] = dark
sc.render.filepath = out + "_lit.png"; bpy.ops.render.render(write_still=True)
fl.data.materials[0] = lava; sun.energy = 0.0
bg.inputs["Strength"].default_value = 0.0
