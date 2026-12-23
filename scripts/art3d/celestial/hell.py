import sys; sys.path.insert(0, '/tmp/b3d')
from common import *
W, H, S = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]); OUT = sys.argv[4]
random.seed(7); np.random.seed(7)
sc = reset(); setup_render(sc, W, H, S, OUT)

# ---------- world: smoky crimson sky, a huge dark blood moon
w = bpy.data.worlds.new('w'); w.use_nodes = True; sc.world = w
nt = w.node_tree; bg = nt.nodes['Background']
tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); ramp = nt.nodes.new('ShaderNodeValToRGB')
nt.links.new(tc.outputs['Object'], sep.inputs['Vector']); mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -.05; mr.inputs['From Max'].default_value = .75
nt.links.new(sep.outputs['Z'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
ramp.color_ramp.elements[0].position = .0; ramp.color_ramp.elements[0].color = (.9, .16, .05, 1)
ramp.color_ramp.elements[1].position = 1.; ramp.color_ramp.elements[1].color = (.006, .002, .012, 1)
nt.links.new(ramp.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = .35

# ---------- terrain heightfield: calm obsidian floor in front, river down the middle, cliffs on both sides, a plateau for the fortress
N = 420; X0, X1, Y0, Y1 = -140, 140, -30, 260
xs = np.linspace(X0, X1, N); ys = np.linspace(Y0, Y1, N)
gx, gy = np.meshgrid(xs, ys)
def fbm(x, y, o=5, sc_=1.0, seed=0):
    r = np.zeros_like(x); a = .5; f = sc_
    rng = np.random.RandomState(seed)
    for i in range(o):
        ph = rng.rand(4) * 100
        r += a * (np.sin(x * f * 1.7 + ph[0]) * np.cos(y * f * 1.3 + ph[1]) + .5 * np.sin((x + y) * f * 2.3 + ph[2]) * np.cos((x - y) * f * 1.9 + ph[3]))
        a *= .5; f *= 2.0
    return r
river_x = 4. * np.sin(gy * .05) * np.clip((gy - 20) / 60, 0, 1)
river_w = 7. + gy * .09
d_river = np.abs(gx - river_x) - river_w
plateau = np.exp(-((gx / 70.) ** 2)) * np.clip((gy - 120) / 50, 0, 1) * 34.
cliffs = np.clip((np.abs(gx) - 40) / 60, 0, 1) ** 1.4 * (14 + 60 * np.clip((gy - 20) / 200, 0, 1))
rough = np.clip((gy + 10) / 120, 0, 1)
z = plateau + cliffs + fbm(gx * .05, gy * .05, 5, 1., 3) * (2.5 + 14 * rough) * (.2 + .8 * np.clip((np.abs(gx) - 20) / 60, 0, 1)) + fbm(gx, gy, 4, .5, 9) * .12 * rough
z -= np.clip(1 - np.maximum(d_river, 0) / 7., 0, 1) ** 1.6 * 4.5 * np.clip((gy + 8) / 20, 0, 1)   # the river bed
z += np.clip(d_river, -8, 0) * .0                                                                 # keep the bed level
lavamask = (d_river < 0).astype(np.float32)
bm = bmesh.new()
lm = bm.verts.layers.float.new('lava'); dm = bm.verts.layers.float.new('heat')
verts = [[bm.verts.new((gx[j, i], gy[j, i], float(z[j, i]))) for i in range(N)] for j in range(N)]
for j in range(N - 1):
    for i in range(N - 1):
        bm.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))
for j in range(N):
    for i in range(N): verts[j][i][lm] = float(lavamask[j, i]); verts[j][i][dm] = float(np.clip(1 - np.maximum(d_river[j, i], 0) / 26., 0, 1) ** 1.5)
terrain = obj_from_bm('terrain', bm)
for p in terrain.data.polygons: p.use_smooth = True
# shader: obsidian with glowing cracks, lava river from the vertex attribute
m = bpy.data.materials.new('ground'); m.use_nodes = True; nt = m.node_tree
for n in list(nt.nodes): nt.nodes.remove(n)
out = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
tc = nt.nodes.new('ShaderNodeTexCoord'); vor = nt.nodes.new('ShaderNodeTexVoronoi'); vor.feature = 'DISTANCE_TO_EDGE'; vor.inputs['Scale'].default_value = .5
mapn = nt.nodes.new('ShaderNodeMapping'); mapn.inputs['Scale'].default_value = (1, 1, 1)
nt.links.new(tc.outputs['Object'], vor.inputs['Vector'])
no = nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = .09; no.inputs['Detail'].default_value = 10; nt.links.new(tc.outputs['Object'], no.inputs['Vector'])
no2 = nt.nodes.new('ShaderNodeTexNoise'); no2.inputs['Scale'].default_value = .5; no2.inputs['Detail'].default_value = 8; nt.links.new(tc.outputs['Object'], no2.inputs['Vector'])
crack = nt.nodes.new('ShaderNodeMapRange'); crack.inputs['From Min'].default_value = .0; crack.inputs['From Max'].default_value = .045; crack.inputs['To Min'].default_value = 1.; crack.inputs['To Max'].default_value = 0.
nt.links.new(vor.outputs['Distance'], crack.inputs['Value'])
attr = nt.nodes.new('ShaderNodeAttribute'); attr.attribute_name = 'lava'
heat = nt.nodes.new('ShaderNodeAttribute'); heat.attribute_name = 'heat'
# crack visibility fades in away from the calm floor (dice area stays quiet) and with noise
geo = nt.nodes.new('ShaderNodeNewGeometry'); sepg = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Position'], sepg.inputs['Vector'])
far = nt.nodes.new('ShaderNodeMapRange'); far.inputs['From Min'].default_value = 8.; far.inputs['From Max'].default_value = 60.; far.inputs['To Min'].default_value = .05; far.inputs['To Max'].default_value = 1.
nt.links.new(sepg.outputs['Y'], far.inputs['Value'])
mulc = nt.nodes.new('ShaderNodeMath'); mulc.operation = 'MULTIPLY'; nt.links.new(crack.outputs['Result'], mulc.inputs[0]); nt.links.new(heat.outputs['Fac'], mulc.inputs[1])
thr = nt.nodes.new('ShaderNodeMath'); thr.operation = 'MULTIPLY'; nt.links.new(mulc.outputs['Value'], thr.inputs[0]); nt.links.new(no2.outputs['Fac'], thr.inputs[1])
ramp2 = nt.nodes.new('ShaderNodeValToRGB'); ramp2.color_ramp.elements[0].color = (.01, 0, 0, 1); ramp2.color_ramp.elements[1].color = (1, .45, .08, 1)
ramp2.color_ramp.elements[0].position = .25; ramp2.color_ramp.elements[1].position = .8
nt.links.new(no.outputs['Fac'], ramp2.inputs['Fac'])
mixlava = nt.nodes.new('ShaderNodeMix'); mixlava.data_type = 'FLOAT'; nt.links.new(attr.outputs['Fac'], mixlava.inputs['Factor']); nt.links.new(thr.outputs['Value'], mixlava.inputs['A']); mixlava.inputs['B'].default_value = 1.
base = nt.nodes.new('ShaderNodeMix'); base.data_type = 'RGBA'; base.inputs['A'].default_value = (.018, .014, .02, 1); base.inputs['B'].default_value = (.09, .062, .06, 1); nt.links.new(no.outputs['Fac'], base.inputs['Factor'])
bsdf.inputs['Roughness'].default_value = .42
nt.links.new(base.outputs['Result'], bsdf.inputs['Base Color'])
nt.links.new(ramp2.outputs['Color'], bsdf.inputs['Emission Color'])
em = nt.nodes.new('ShaderNodeMath'); em.operation = 'MULTIPLY'; nt.links.new(mixlava.outputs['Result'], em.inputs[0]); em.inputs[1].default_value = 7.
nt.links.new(em.outputs['Value'], bsdf.inputs['Emission Strength'])
bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .35; nt.links.new(no2.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
terrain.data.materials.append(m)

# ---------- the fortress on the plateau (gothic: keep, towers, spires, buttresses, crenellation, glowing windows)
stone = mat('stone', (.025, .02, .035, 1), .55); add_noise_bump(stone, 25., .8)
glow = mat('glow', (.5, .15, .02, 1), .5, emit=(1, .42, .08, 1), emit_strength=9.)
bs = bmesh.new(); bg_ = bmesh.new()
FY = 150.; FZ = 30.
def tower(cx, cy, r, h, spire_h, seg=8, windows=True):
    cone(bs, (cx, cy, FZ - 2), r, r * .9, h + 2, seg)
    cone(bs, (cx, cy, FZ + h), r * 1.25, r * 1.25, 1.6, seg)                         # corbel ring
    cone(bs, (cx, cy, FZ + h + 1.6), r * 1.1, .0, spire_h, seg)                       # spire
    for k in range(4):                                                              # four small pinnacles
        a = k * math.pi / 2 + math.pi / 4
        cone(bs, (cx + math.cos(a) * r * 1.1, cy + math.sin(a) * r * 1.1, FZ + h), .5, 0., 6., 4)
    if windows:
        for hz in np.arange(5, h - 3, 7):
            for k in range(3):
                if random.random() < .45: continue
                a = -math.pi / 2 + (k - 1) * .5
                box(bg_, (cx + math.cos(a) * r * .93, cy + math.sin(a) * r * .93, FZ + hz), (1.1, .5, 3.2), a + math.pi / 2)
def wall(x0, x1, cy, h, t=2.6):
    cx = (x0 + x1) / 2; L = abs(x1 - x0)
    box(bs, (cx, cy, FZ + h / 2 - 1), (L, t, h + 2))
    for i in np.arange(x0 + 1.2, x1 - 1, 3.2):                                       # crenellation
        box(bs, (i, cy - t * .35, FZ + h + 1.2), (1.8, t * .5, 2.4))
# keep
box(bs, (0, FY, FZ + 22), (34, 24, 48))
cone(bs, (0, FY, FZ + 46), 20., 0., 34., 4)
box(bs, (0, FY - 12.1, FZ + 8), (11, 1.2, 20)) 
for sx in (-1, 1):
    tower(sx * 22, FY - 2, 6.5, 52, 30)
    tower(sx * 44, FY + 2, 5.2, 38, 24)
    tower(sx * 64, FY + 6, 4.2, 26, 17)
    wall(sx * 28, sx * 40, FY - 4, 14); wall(sx * 50, sx * 62, FY, 11)
    for k in range(5):                                                               # flying buttresses
        t_ = k / 4.
        box(bs, (sx * (10 + 4 * k), FY - 16 + k * .6, FZ + 22 - k * 3.6), (3, 12, 3), 0.)
tower(0, FY - 4, 8, 62, 46, 6)
# rose window and great arched door glow
cyl = bmesh.ops.create_cone(bg_, cap_ends=True, segments=24, radius1=5.2, radius2=5.2, depth=1., matrix=__import__('mathutils').Matrix.Rotation(math.pi / 2, 4, 'X'))
bmesh.ops.translate(bg_, vec=Vector((0, FY - 12.5, FZ + 36)), verts=cyl['verts'])
box(bg_, (0, FY - 12.6, FZ + 8), (7, 1, 15))
obj_from_bm('fortress', bs, stone); obj_from_bm('glow', bg_, glow)

# ---------- chains hanging between the towers (links as small tori along a catenary)
chain_m = mat('iron', (.03, .028, .03, 1), .35, metal=1.)
def chain(p0, p1, sag, n=90):
    for i in range(n):
        t = i / (n - 1)
        p = Vector(p0).lerp(Vector(p1), t); p.z -= sag * 4 * t * (1 - t)
        bpy.ops.mesh.primitive_torus_add(location=p, major_radius=.55, minor_radius=.14, major_segments=10, minor_segments=5, rotation=(math.pi / 2 * (i % 2), 0, .3))
        bpy.context.object.data.materials.append(chain_m)
chain((-58, FY - 30, FZ + 62), (58, FY - 30, FZ + 62), 14, 70)

# ---------- blood moon (emissive, dark-edged) and lava / ember lights
bpy.ops.mesh.primitive_uv_sphere_add(radius=64, location=(0, 330, 150), segments=48, ring_count=24)
moon = bpy.context.object; mm = mat('moon', (.3, .02, .01, 1), 1., emit=(.9, .09, .03, 1), emit_strength=3.2); moon.data.materials.append(mm)
for loc, e, col in (((0, 60, 18), 4200, (1., .32, .1)), ((0, 140, 60), 9000, (1., .25, .08))):
    bpy.ops.object.light_add(type='POINT', location=loc); L = bpy.context.object; L.data.energy = e * 0.9; L.data.color = col; L.data.shadow_soft_size = 14
bpy.ops.object.light_add(type='SUN', location=(-30, -40, 60)); s = bpy.context.object; s.data.energy = .6; s.data.color = (.55, .5, .9)
s.rotation_euler = Vector((.5, -.3, -.6))

# ---------- volumetric haze
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 110, 40)); fog = bpy.context.object; fog.scale = (300, 330, 90)
fm = bpy.data.materials.new('fog'); fm.use_nodes = True; nt = fm.node_tree
for n in list(nt.nodes): nt.nodes.remove(n)
o = nt.nodes.new('ShaderNodeOutputMaterial'); v = nt.nodes.new('ShaderNodeVolumePrincipled'); v.inputs['Density'].default_value = .0024
v.inputs['Color'].default_value = (.5, .22, .2, 1); v.inputs['Anisotropy'].default_value = .35
nt.links.new(v.outputs['Volume'], o.inputs['Volume']); fog.data.materials.append(fm); fog.display_type = 'WIRE'

sc.view_settings.exposure = -1.2
camera(sc, (0, -44, 6.5), (0, 150, 42), 28)
bpy.ops.render.render(write_still=True)
print("done", OUT)
