import sys; sys.path.insert(0, '/tmp/b3d')
from common import *
W, H, S = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]); OUT = sys.argv[4]
random.seed(11); np.random.seed(11)
sc = reset(); setup_render(sc, W, H, S, OUT)
sc.view_settings.exposure = -0.7

# sky: peach horizon -> rose -> lavender -> deep indigo by view direction
w = bpy.data.worlds.new('w'); w.use_nodes = True; sc.world = w
nt = w.node_tree; bg = nt.nodes['Background']
tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); mr = nt.nodes.new('ShaderNodeMapRange'); ramp = nt.nodes.new('ShaderNodeValToRGB')
mr.inputs['From Min'].default_value = -.02; mr.inputs['From Max'].default_value = .5
nt.links.new(tc.outputs['Object'], sep.inputs['Vector']); nt.links.new(sep.outputs['Z'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
cr = ramp.color_ramp; cr.elements[0].position = 0.0; cr.elements[0].color = (1., .62, .34, 1); cr.elements[1].position = 1.0; cr.elements[1].color = (.05, .04, .3, 1)
e = cr.elements.new(.3); e.color = (.9, .38, .5, 1); e2 = cr.elements.new(.6); e2.color = (.38, .22, .75, 1)
nt.links.new(ramp.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = .8

marble = bpy.data.materials.new('marble'); marble.use_nodes = True; nt = marble.node_tree
b = nt.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.9, .86, .95, 1); b.inputs['Roughness'].default_value = .16
for k in ('Specular IOR Level',):
    if k in b.inputs: b.inputs[k].default_value = .6
tcn = nt.nodes.new('ShaderNodeTexCoord'); vor = nt.nodes.new('ShaderNodeTexVoronoi'); vor.feature = 'DISTANCE_TO_EDGE'; vor.inputs['Scale'].default_value = .09
nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = .07; nz.inputs['Detail'].default_value = 10
nt.links.new(tcn.outputs['Object'], vor.inputs['Vector']); nt.links.new(tcn.outputs['Object'], nz.inputs['Vector'])
mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs['A'].default_value = (.93, .9, .97, 1); mx.inputs['B'].default_value = (.7, .66, .85, 1)
mrp = nt.nodes.new('ShaderNodeMapRange'); mrp.inputs['From Min'].default_value = 0.; mrp.inputs['From Max'].default_value = .02; mrp.inputs['To Min'].default_value = 1.; mrp.inputs['To Max'].default_value = 0.
nt.links.new(vor.outputs['Distance'], mrp.inputs['Value'])
vm = nt.nodes.new('ShaderNodeMath'); vm.operation = 'MULTIPLY'; nt.links.new(mrp.outputs['Result'], vm.inputs[0]); nt.links.new(nz.outputs['Fac'], vm.inputs[1])
vm2 = nt.nodes.new('ShaderNodeMath'); vm2.operation = 'MULTIPLY'; nt.links.new(vm.outputs['Value'], vm2.inputs[0]); vm2.inputs[1].default_value = .8
nt.links.new(vm2.outputs['Value'], mx.inputs['Factor']); nt.links.new(mx.outputs['Result'], b.inputs['Base Color'])
bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .05; nt.links.new(nz.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])

gold = mat('gold', (1., .72, .25, 1), .22, metal=1.)
carpet = mat('carpet', (.55, .08, .2, 1), .85)
cloudm = mat('cloud', (1., .93, .96, 1), .95); 
feather = mat('feather', (.97, .95, 1., 1), .38); add_noise_bump(feather, 90., .15)

# floor terrace + a grand stair (13 steps) up to the platform; gold inlay lines in the floor
bm = bmesh.new(); bg_ = bmesh.new(); bc = bmesh.new()
box(bm, (0, 25, -1), (240, 150, 2))
steps = 13; y0 = 42.; sd = 4.6; sh = 1.05
for i in range(steps):
    wid = 40 - i * 1.1
    box(bm, (0, y0 + i * sd + sd / 2, i * sh + sh / 2 - 1.0 + 0.0), (wid, sd, sh + 2 + i * 0))
    box(bc, (0, y0 + i * sd + sd / 2, i * sh + sh + .02), (wid * .3, sd - .1, .06))
    box(bg_, (0, y0 + i * sd + .02, i * sh + sh * .5), (wid * .3 + 1.2, .1, sh))
ytop = y0 + steps * sd; ztop = steps * sh - 1.
box(bm, (0, ytop + 10, ztop + 1), (60, 22, 2)); 
for sx in (-1, 1):      # parapets with finials
    for i in range(steps):
        wid = 40 - i * 1.1
        box(bm, (sx * (wid / 2 + 1.5), y0 + i * sd + sd / 2, i * sh + 3.5), (2.4, sd, 5.5))
        if i % 3 == 0: 
            r = bmesh.ops.create_uvsphere(bg_, u_segments=12, v_segments=8, radius=1.5); bmesh.ops.translate(bg_, vec=Vector((sx * (wid / 2 + 1.5), y0 + i * sd + 1.2, i * sh + 7.2)), verts=r['verts'])
obj = obj_from_bm('stone', bm, marble); obj_from_bm('gold', bg_, gold); obj_from_bm('carpet', bc, carpet)
# gold inlay lines in the floor
bi = bmesh.new()
for x in range(-120, 121, 12):
    if abs(x) > 24: box(bi, (x, 60, .02), (.35, 220, .02))
for y in range(-40, 160, 14): box(bi, (0, y, .02), (300, .35, .02))
obj_from_bm('inlay', bi, gold)

# the gate: a great gold ring with a glowing disc, on the platform
RC = Vector((0, ytop + 12, ztop + 30)); RR = 17.
bpy.ops.mesh.primitive_torus_add(location=RC, major_radius=RR, minor_radius=1.7, major_segments=96, minor_segments=24, rotation=(math.pi / 2, 0, 0)); ring = bpy.context.object; ring.data.materials.append(gold)
for k in range(24):
    a = k / 24. * math.tau
    bpy.ops.mesh.primitive_uv_sphere_add(location=RC + Vector((math.cos(a) * (RR + 2.3), 0, math.sin(a) * (RR + 2.3))), radius=.75, segments=12, ring_count=8); bpy.context.object.data.materials.append(gold)
bpy.ops.mesh.primitive_circle_add(vertices=96, radius=RR - .3, fill_type='NGON', location=RC + Vector((0, .2, 0)), rotation=(math.pi / 2, 0, 0)); disc = bpy.context.object
dm = bpy.data.materials.new('disc'); dm.use_nodes = True; nt = dm.node_tree
for n in list(nt.nodes): nt.nodes.remove(n)
o = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (1., .9, .65, 1); em.inputs['Strength'].default_value = 9.
nt.links.new(em.outputs['Emission'], o.inputs['Surface']); disc.data.materials.append(dm)
# sun-like key behind the ring toward the camera, and an upper-left fill (L = -.4, .55, .75 mirrored to this scene's axes)
bpy.ops.object.light_add(type='AREA', location=RC + Vector((0, 4, 0)), rotation=(-math.pi / 2, 0, 0)); L = bpy.context.object; L.data.shape = 'DISK'; L.data.size = RR * 2; L.data.energy = 26000; L.data.color = (1., .78, .5)
L.rotation_euler = (math.pi / 2 + .0, 0, 0)
bpy.ops.object.light_add(type='SUN', location=(-30, -30, 60)); s = bpy.context.object; s.data.energy = 1.4; s.data.color = (1., .9, .8); s.rotation_euler = Vector((.62, .0, -.4))

# wings: two fans of long feathers (flattened ellipsoids) rooted on the ring, in two layers
for sx in (-1, 1):
    for layer in range(3):
        n = 10 - layer * 1
        for i in range(n):
            t = i / (n - 1)
            th = (1.05 - t * 1.85)                       # root angle on the ring
            root = RC + Vector((sx * math.cos(th) * RR * .95, -layer * .6, math.sin(th) * RR * .95))
            ph = (0.55 - t * 1.25) + (layer * .03)
            length = (25 + 20 * math.sin(t * math.pi * .95 + .2)) * (1. - .33 * layer)
            d = Vector((sx * math.cos(ph), 0, math.sin(ph)))
            c = root + d * length * .5 + Vector((0, -layer * .8 - i * .03, 0))
            bpy.ops.mesh.primitive_uv_sphere_add(location=c, segments=24, ring_count=12); f = bpy.context.object
            f.scale = (length * .5, .45 - layer * .05, 3.4 - layer * .5)
            f.rotation_euler = (0, -math.atan2(d.z, abs(d.x)) * sx if sx > 0 else math.atan2(d.z, abs(d.x)), 0)
            f.rotation_euler = (0, (-ph) if sx > 0 else (ph), 0)
            f.data.materials.append(feather)
            for p in f.data.polygons: p.use_smooth = True

# distant spires + cloud sea (flattened noisy puffs) + warm haze
bsp = bmesh.new(); bgo = bmesh.new()
for sx in (-1, 1):
    for k in range(14):
        x = sx * (46 + k * 11 + random.random() * 6); y = 120 + k * 9 + random.random() * 20; hgt = 25 + random.random() * 50
        box(bsp, (x, y, hgt / 2 - 4), (3.2, 3.2, hgt)); cone(bsp, (x, y, hgt - 4), 2.8, 0., 11, 4); cone(bgo, (x, y, hgt + 5.5), .5, .0, 3, 4)
obj_from_bm('spires', bsp, marble); obj_from_bm('spiregold', bgo, gold)
for i in range(340):
    x = random.uniform(-300, 300); y = random.uniform(-10, 420); z = random.uniform(-30, -6) + (y / 420.) * 14
    if y < 102 and abs(x) < 125: continue           # under the terrace
    r = random.uniform(9, 26)
    bpy.ops.mesh.primitive_ico_sphere_add(location=(x, y, z), subdivisions=4, radius=r); c = bpy.context.object; c.scale = (1.6, 1.0, .5)
    c.data.materials.append(cloudm)
    d = c.modifiers.new('d', 'DISPLACE'); tx = bpy.data.textures.new('t', 'CLOUDS'); tx.noise_scale = r * .6; d.texture = tx; d.strength = r * .5
    for p in c.data.polygons: p.use_smooth = True

bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 120, 40)); fog = bpy.context.object; fog.scale = (400, 400, 110); fog.display_type = 'WIRE'
fm = bpy.data.materials.new('fog'); fm.use_nodes = True; nt = fm.node_tree
for n in list(nt.nodes): nt.nodes.remove(n)
o = nt.nodes.new('ShaderNodeOutputMaterial'); v = nt.nodes.new('ShaderNodeVolumeScatter'); v.inputs['Density'].default_value = .0007; v.inputs['Color'].default_value = (1., .82, .75, 1); v.inputs['Anisotropy'].default_value = .6
nt.links.new(v.outputs['Volume'], o.inputs['Volume']); fog.data.materials.append(fm)

camera(sc, (0, -40, 7.5), (0, 120, 36), 30)
bpy.ops.render.render(write_still=True)
print("done", OUT)
