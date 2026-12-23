"""Shared parts of the celestial spaces: stone, metal and feather materials, hewn blocks, turned profiles, carved feathers, light and render passes.
World units are the game's: die edge = 1, three.js axes (x right, y up, z toward the viewer); V() turns them into Blender's."""
import math, os, random
import bpy, bmesh
from mathutils import Vector, Matrix, Quaternion, noise

def V(x, y, z): return Vector((x, -z, y))
rnd = random.Random(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]; return m, nt, b
def N(nt, t, **kw):
    n = nt.nodes.new(t)
    for k, v in kw.items():
        if k.startswith("_"): setattr(n, k[1:], v)
        else: n.inputs[k.replace("_", " ")].default_value = v
    return n
def marble(name, light, dark, vein, vk=.55, scale=.32, rough=.32, spread=.10, bump=.25):
    """Marble: soft clouds of two tones, thin bent veins, a tone of its own for every stone."""
    m, nt, b = nodes(name); L = nt.links.new
    geo = N(nt, "ShaderNodeNewGeometry"); oi = N(nt, "ShaderNodeObjectInfo"); at = N(nt, "ShaderNodeAttribute"); at.attribute_name = "stone"
    off = N(nt, "ShaderNodeVectorMath", _operation="MULTIPLY_ADD"); off.inputs[1].default_value = (37., 23., 11.); L(at.outputs["Color"], off.inputs[0]); L(geo.outputs["Position"], off.inputs[2])
    n1 = N(nt, "ShaderNodeTexNoise", Scale=scale, Detail=8., Roughness=.62); L(off.outputs[0], n1.inputs["Vector"])
    wp = N(nt, "ShaderNodeVectorMath", _operation="MULTIPLY_ADD"); wp.inputs[1].default_value = (3.2, 3.2, 3.2); L(n1.outputs["Color"], wp.inputs[0]); L(off.outputs[0], wp.inputs[2])
    n2 = N(nt, "ShaderNodeTexNoise", Scale=scale * 1.1, Detail=5., Roughness=.55); L(wp.outputs[0], n2.inputs["Vector"])
    ab = N(nt, "ShaderNodeMath", _operation="SUBTRACT"); ab.inputs[1].default_value = .5; L(n2.outputs["Fac"], ab.inputs[0]); ab2 = N(nt, "ShaderNodeMath", _operation="ABSOLUTE"); L(ab.outputs[0], ab2.inputs[0])
    vr = N(nt, "ShaderNodeMapRange", From_Min=0., From_Max=.035, To_Min=vk, To_Max=0.); L(ab2.outputs[0], vr.inputs["Value"])
    cl = N(nt, "ShaderNodeMix", _data_type="RGBA"); cl.inputs["A"].default_value = (*light, 1); cl.inputs["B"].default_value = (*dark, 1); mr = N(nt, "ShaderNodeMapRange", From_Min=.35, From_Max=.7); L(n1.outputs["Fac"], mr.inputs["Value"]); L(mr.outputs["Result"], cl.inputs["Factor"])
    vv = N(nt, "ShaderNodeMix", _data_type="RGBA"); vv.inputs["B"].default_value = (*vein, 1); L(cl.outputs["Result"], vv.inputs["A"]); L(vr.outputs["Result"], vv.inputs["Factor"])
    sp = N(nt, "ShaderNodeSeparateColor"); L(at.outputs["Color"], sp.inputs[0]); tn = N(nt, "ShaderNodeMapRange", To_Min=1. - spread * 1.6, To_Max=1. + spread * .4); L(sp.outputs[0], tn.inputs["Value"])
    ml = N(nt, "ShaderNodeVectorMath", _operation="SCALE"); L(vv.outputs["Result"], ml.inputs[0]); L(tn.outputs["Result"], ml.inputs["Scale"]); L(ml.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    n3 = N(nt, "ShaderNodeTexNoise", Scale=4., Detail=8., Roughness=.65); L(geo.outputs["Position"], n3.inputs["Vector"]); bp = N(nt, "ShaderNodeBump", Strength=bump, Distance=.05); L(n3.outputs["Fac"], bp.inputs["Height"]); L(bp.outputs["Normal"], b.inputs["Normal"])
    return m
def obj(bm, mat, name="o", smooth=35., bevel=0., seed=None, loc=None):
    if smooth:
        for f in bm.faces: f.smooth = True
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if smooth: me.set_sharp_from_angle(angle=math.radians(smooth))
    r_ = random.Random(seed if seed is not None else rnd.random()); at = me.attributes.new("stone", "FLOAT_COLOR", "POINT"); c = (r_.random(), r_.random(), r_.random(), 1.)
    at.data.foreach_set("color", c * len(me.vertices))
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.data.materials.append(mat)
    if bevel: b_ = o.modifiers.new("b", "BEVEL"); b_.width = bevel; b_.segments = 2; b_.limit_method = "ANGLE"; b_.angle_limit = math.radians(40)
    if loc is not None: o.location = loc
    return o
def lathe(prof, n=160, cx=0., cz=0., y0=0.):
    bm = bmesh.new(); rows = [[bm.verts.new(V(cx + math.cos(k / n * math.tau) * r, y0 + y, cz + math.sin(k / n * math.tau) * r)) for k in range(n)] for (r, y) in prof]
    for a_, b_ in zip(rows[:-1], rows[1:]):
        for k in range(n): bm.faces.new((a_[k], a_[(k + 1) % n], b_[(k + 1) % n], b_[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm


def box(mat, size, pos, rot=(0, 0, 0), bevel=.03, name="box", seed=None):
    """An axis-aligned block: size and pos in game axes, rot = (about x, about y, about z) in game axes."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.)
    for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[2], v.co.z * size[1]))
    o = obj(bm, mat, name, 30, bevel, seed=seed); o.location = V(*pos); o.rotation_euler = (rot[0], -rot[2], rot[1]); return o
def turned(mat, prof, pos=(0, 0, 0), n=32, smooth=30, name="turned", seed=None):
    o = obj(lathe(prof, n), mat, name, smooth, seed=seed); o.location = V(*pos); return o
def copy(o, pos=None, rotz=0., scale=1., stone=None):
    """A linked copy: same mesh, new place (rotz about the up axis)."""
    c = o.copy(); sc.collection.objects.link(c)
    if pos is not None: c.location = V(*pos)
    c.rotation_euler = (o.rotation_euler.x, o.rotation_euler.y, o.rotation_euler.z + rotz); c.scale = o.scale * scale; return c
def join(objs, name="part"):
    """Bakes modifiers and merges several objects into one mesh in world space, so that a building can be copied as one thing."""
    dg = bpy.context.evaluated_depsgraph_get(); bm = bmesh.new(); mats = []; dg.update()
    for o in objs:
        ev = o.evaluated_get(dg); me = bpy.data.meshes.new_from_object(ev); me.transform(o.matrix_world); base = len(mats)
        for m in o.data.materials: mats.append(m)
        n0 = len(bm.faces); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        for f in bm.faces[n0:]: f.material_index += base
        bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    for o in objs: bpy.data.objects.remove(o, do_unlink=True)
    r = bpy.data.objects.new(name, me); sc.collection.objects.link(r); return r
def emit(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (0, 0, 0, 1); b.inputs["Specular IOR Level"].default_value = 0.; b.inputs["Emission Color"].default_value = (*color, 1); b.inputs["Emission Strength"].default_value = strength; return m
def plain(name, color, rough=.8, metal=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; return m
def camera(pos, to, fov, up=(0, 1, 0), clip=900):
    """fov is vertical, in degrees. up: which way is up on the picture (for a camera that looks straight down pass (0, 0, -1))."""
    c = bpy.data.cameras.new("c"); c.sensor_fit = "VERTICAL"; c.angle_y = math.radians(fov); c.clip_end = clip; o = bpy.data.objects.new("c", c); sc.collection.objects.link(o); sc.camera = o
    f = (V(*to) - V(*pos)).normalized(); r = f.cross(V(*up)).normalized(); u = r.cross(f); m = Matrix((r, u, -f)).transposed().to_4x4(); m.translation = V(*pos); o.matrix_world = m; return o
def setup(w, h, samples, world=(.5, .6, 1.), wk=.4, bounces=5):
    sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.device = "CPU"; sc.cycles.use_denoising = True; sc.cycles.max_bounces = bounces
    sc.render.resolution_x, sc.render.resolution_y = w, h; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.view_settings.view_transform = "Standard"
    wd = bpy.data.worlds.new("w"); sc.world = wd; wd.use_nodes = True; bg = wd.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (*world, 1); bg.inputs["Strength"].default_value = wk; return bg
def sunlight(toward, color, energy, angle=.03):
    """toward: direction from the ground to the sun, game axes."""
    s = bpy.data.lights.new("sun", "SUN"); s.energy = energy; s.angle = angle; s.color = color; o = bpy.data.objects.new("sun", s); sc.collection.objects.link(o); o.rotation_euler = (-V(*toward)).to_track_quat("-Z", "Y").to_euler(); return s
def projector(pos, to, deg, mask, color, energy, px=512, soft=.05):
    """A lamp that throws a picture on the floor, as light falls in through a shaped opening. mask(x, z) -> 0..1 is written in floor places (arrays), and is seen from the lamp, so pillars and wings in the way cut it."""
    import numpy as np
    l = bpy.data.lights.new("gate", "SPOT"); l.spot_size = math.radians(deg); l.spot_blend = .02; l.shadow_soft_size = soft; l.energy = energy; l.color = color; o = bpy.data.objects.new("gate", l); sc.collection.objects.link(o); o.location = V(*pos); q = (V(*to) - V(*pos)).to_track_quat("-Z", "Y"); o.rotation_euler = q.to_euler(); M = q.to_matrix()
    T = math.tan(math.radians(deg / 2)); a, b = np.meshgrid((np.arange(px) + .5) / px * 2 - 1, (np.arange(px) + .5) / px * 2 - 1); d = [M[i][0] * a * T + M[i][1] * b * T - M[i][2] for i in range(3)]; P = V(*pos); k = np.where(d[2] < -1e-4, -P.z / np.minimum(d[2], -1e-4), 1e4); v = np.clip(mask(P.x + d[0] * k, -(P.y + d[1] * k)), 0, 1).astype("f4")
    im = bpy.data.images.new("gobo", px, px, float_buffer=True); im.colorspace_settings.name = "Non-Color"; im.pixels.foreach_set(np.stack([v, v, v, np.ones_like(v)], -1).ravel()); im.pack()
    l.use_nodes = True; nt = l.node_tree; em = nt.nodes["Emission"]; tc = N(nt, "ShaderNodeTexCoord"); sx = N(nt, "ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Normal"], sx.inputs[0]); c = N(nt, "ShaderNodeCombineXYZ")
    for i in (0, 1): dv = N(nt, "ShaderNodeMath", _operation="DIVIDE"); nt.links.new(sx.outputs[i], dv.inputs[0]); nt.links.new(sx.outputs[2], dv.inputs[1]); ma = N(nt, "ShaderNodeMath", _operation="MULTIPLY_ADD"); nt.links.new(dv.outputs[0], ma.inputs[0]); ma.inputs[1].default_value = -.5 / T; ma.inputs[2].default_value = .5; nt.links.new(ma.outputs[0], c.inputs[i])
    tx = N(nt, "ShaderNodeTexImage"); tx.image = im; tx.extension = "CLIP"; nt.links.new(c.outputs[0], tx.inputs[0]); nt.links.new(tx.outputs["Color"], em.inputs["Color"]); return l
def cloud_sea(y, x0, x1, z0, z1, st, k=1., open_=.36, seed=4, color=(.93, .93, .94), soft=.35):
    """A sea of heaped cumulus tops at height y over the ground rectangle: domes on domes on domes, thinning to nothing in the gaps."""
    import numpy as np
    X0, X1, Z0, Z1, ST, K = x0, x1, z0, z1, st, k
    xs, zs = np.arange(X0, X1, ST, dtype="f4"), np.arange(Z0, Z1, ST, dtype="f4"); nx, nz = len(xs), len(zs)
    def smooth_noise(cell, seed):
        r = np.random.default_rng(seed); gx, gz = int((X1 - X0) / cell) + 3, int((Z1 - Z0) / cell) + 3; g = r.random((gz, gx), dtype="f4"); u, v = (xs - X0) / cell, (zs - Z0) / cell; iu, iv = u.astype(int), v.astype(int); fu, fv = u - iu, v - iv; fu = fu * fu * (3 - 2 * fu); fv = (fv * fv * (3 - 2 * fv))[:, None]
        a = g[iv][:, iu] * (1 - fu) + g[iv][:, iu + 1] * fu; b = g[iv + 1][:, iu] * (1 - fu) + g[iv + 1][:, iu + 1] * fu; return a * (1 - fv) + b * fv
    def domes(cell, r0, r1, seed, keep=None, squash=1., warp=0.):
        """Union of round heaps, one or so per cell, radius r0..r1; keep(x, z) in 0..1 thins them out."""
        r = np.random.default_rng(seed); h = np.zeros((nz, nx), "f4")
        for cx in np.arange(X0, X1, cell):
            for cz in np.arange(Z0, Z1, cell):
                x, z, q = cx + r.random() * cell, cz + r.random() * cell, r0 + (r1 - r0) * r.random() ** 1.6; ang, ec = r.random() * 3.14, 1 + .35 * r.random()
                if keep is not None:
                    i, j = min(nz - 1, max(0, int((z - Z0) / ST))), min(nx - 1, max(0, int((x - X0) / ST))); k = keep[i, j]
                    if k < .12: continue
                    q *= .55 + .45 * k
                i0, i1, j0, j1 = max(0, int((z - q * 1.4 - Z0) / ST)), min(nz, int((z + q * 1.4 - Z0) / ST) + 1), max(0, int((x - q * 1.4 - X0) / ST)), min(nx, int((x + q * 1.4 - X0) / ST) + 1)
                if i1 <= i0 or j1 <= j0: continue
                dx, dz = xs[j0:j1][None, :] - x, zs[i0:i1][:, None] - z; a, b = dx * math.cos(ang) + dz * math.sin(ang), -dx * math.sin(ang) + dz * math.cos(ang); d = np.sqrt(np.maximum(0, 1 - ((a / ec) ** 2 + (b * ec ** .3) ** 2) / (q * q))) * q * squash
                np.maximum(h[i0:i1, j0:j1], d, out=h[i0:i1, j0:j1])
        return h
    mask = np.clip((smooth_noise(9. * K, seed) * .6 + smooth_noise(4.5 * K, seed + 1) * .4 - open_) / .16, 0, 1)
    big = domes(3.1 * K, 1.9 * K, 4.6 * K, seed + 2, mask, .85); med = domes(1.25 * K, .75 * K, 1.75 * K, seed + 3, np.clip(big / (1.2 * K), 0, 1), .8); small = domes(.55 * K, .32 * K, .78 * K, seed + 4, np.clip(big / (.8 * K), 0, 1), .75); tiny = domes(.27 * K, .14 * K, .34 * K, seed + 5, np.clip(big / (.5 * K), 0, 1), .7)
    fray = smooth_noise(.8 * K, seed + 6) * .5 + smooth_noise(.35 * K, seed + 7) * .3 + smooth_noise(.17 * K, seed + 8) * .2
    h = big + med * .62 + small * .55 + tiny * .34 * np.clip(fray * 2 - .3, 0, 1) + (fray - .5) * .34 * K
    co_ = np.empty((nz, nx, 3), "f4"); co_[..., 0] = xs[None, :]; co_[..., 1] = -zs[:, None]; co_[..., 2] = y + h - 4. * K
    me = bpy.data.meshes.new("sea"); me.vertices.add(nx * nz); me.vertices.foreach_set("co", co_.ravel()); idx = np.arange(nx * nz, dtype="i4").reshape(nz, nx); f = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4); me.loops.add(f.size); me.loops.foreach_set("vertex_index", f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(0, f.size, 4, dtype="i4")); me.polygons.foreach_set("loop_total", np.full(len(f), 4, "i4")); me.update(); me.shade_smooth()
    at = me.attributes.new("thick", "FLOAT", "POINT"); at.data.foreach_set("value", h.ravel()); o = bpy.data.objects.new("sea", me); sc.collection.objects.link(o)
    m = bpy.data.materials.new("cloud"); m.use_nodes = True; nt = m.node_tree; L = nt.links.new; b = nt.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = 1.; b.inputs["Specular IOR Level"].default_value = 0.
    b.inputs["Subsurface Weight"].default_value = .5; b.inputs["Subsurface Radius"].default_value = (1., .8, .6); b.inputs["Subsurface Scale"].default_value = soft * K
    a = nt.nodes.new("ShaderNodeAttribute"); a.attribute_name = "thick"; mr = nt.nodes.new("ShaderNodeMapRange"); mr.interpolation_type = "SMOOTHSTEP"; mr.inputs["From Min"].default_value = .15 * K; mr.inputs["From Max"].default_value = 2.3 * K; L(a.outputs["Fac"], mr.inputs["Value"]); L(mr.outputs["Result"], b.inputs["Alpha"]); me.materials.append(m); return o
def backdrop(y, lo, hi, scale=.055, size=900):
    """The glowing deep far below: two colours in drifting veils."""
    bpy.ops.mesh.primitive_plane_add(size=size); pl = bpy.context.object; pl.location = V(0, y, 0); m = emit("deep", lo, 1.); nt = m.node_tree; q = nt.nodes["Principled BSDF"]
    g = nt.nodes.new("ShaderNodeNewGeometry"); n1 = nt.nodes.new("ShaderNodeTexNoise"); n1.inputs["Scale"].default_value = scale; n1.inputs["Detail"].default_value = 7.; n1.inputs["Distortion"].default_value = .8; nt.links.new(g.outputs["Position"], n1.inputs["Vector"]); cr = nt.nodes.new("ShaderNodeValToRGB"); nt.links.new(n1.outputs["Fac"], cr.inputs[0]); nt.links.new(cr.outputs[0], q.inputs["Emission Color"])
    cr.color_ramp.elements[0].position = .40; cr.color_ramp.elements[0].color = (*lo, 1); cr.color_ramp.elements[1].position = .74; cr.color_ramp.elements[1].color = (*hi, 1); pl.data.materials.append(m); return pl
def clip(poly, planes):
    """Cuts a convex polygon [(x, z)] by half planes (nx, nz, d): keeps nx*x + nz*z <= d."""
    for (a, b, d) in planes:
        out = []; n = len(poly)
        for i in range(n):
            p, q = poly[i], poly[(i + 1) % n]; u, v = a * p[0] + b * p[1] - d, a * q[0] + b * q[1] - d
            if u <= 0: out.append(p)
            if (u < 0) != (v < 0) and u != v: k = u / (u - v); out.append((p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k))
        poly = out
        if len(poly) < 3: return []
    return poly
def slab(poly, y0, y1, mat, bevel=.02, seed=None, tilt=0.):
    """A paving stone with the given outline."""
    if len(poly) < 3: return None
    r_ = random.Random(seed); cx, cz = sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly); tx, tz = r_.uniform(-tilt, tilt), r_.uniform(-tilt, tilt); bm = bmesh.new()
    t = [bm.verts.new(V(p[0], y1 + (p[0] - cx) * tx + (p[1] - cz) * tz, p[1])) for p in poly]; b = [bm.verts.new(V(p[0], y0, p[1])) for p in poly]; bm.faces.new(t); bm.faces.new(list(reversed(b)))
    for k in range(len(t)): bm.faces.new((t[k], b[k], b[(k + 1) % len(t)], t[(k + 1) % len(t)]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(bm, mat, "slab", 30, bevel, seed=seed)
def passes(out, lights, under, near=-.3, far=-6.):
    """The pictures the live board is put together from, all from one camera.
    <out>_lit.png: sun and sky; its alpha is where the live sky or lava shows through. <out>_<name>.png: a grey picture of one more light alone, for lights = {name: [lamp data, emitting materials or glowing objects]}, so the board can colour it and let it breathe.
    <out>_data.png: red = burning surfaces, green = along a feather from root to tip (0 elsewhere), blue = how far a surface lies below the floor (near .. far). under: objects that only light the scene and are drawn live."""
    sc.render.film_transparent = True; bg = sc.world.node_tree.nodes["Background"]; sun = [o.data for o in sc.objects if o.type == "LIGHT" and o.data.type == "SUN"]; E = lambda m: m.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
    fire = [m for m in bpy.data.materials if m.use_nodes and "Principled BSDF" in m.node_tree.nodes and (E(m).default_value > 0 or E(m).is_linked) and m.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value[0] > 0 and max(m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value[:3]) == 0]
    keep = {l: l.energy for l in bpy.data.lights}; hot = {m: E(m).default_value for m in fire}; samples = sc.cycles.samples; col = {l: tuple(l.color) for l in bpy.data.lights}
    for o in under: o.visible_camera = False
    glow = [x for ls in lights.values() for x in ls if isinstance(x, bpy.types.Object)]
    def only(ls):
        for l in bpy.data.lights: l.energy = keep[l] if l in ls else 0.
        for m in fire: E(m).default_value = hot[m] if m in ls else 0.
        for m in fire:                                                                          # a strength that is wired cannot be set; such a material goes dark by its colour when it asks for it
            if "glow" in m: m.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (*(m["glow"] if m in ls else (0., 0., 0.)), 1.)
        for o in glow: o.hide_render = o not in ls
    only(sun); render(out + "_lit.png")
    if os.environ.get("ONLY") == "lit": return                                                 # a change of sun or sky needs no more than this
    bg.inputs["Strength"].default_value = 0.; sc.render.film_transparent = False
    for name, ls in lights.items():
        only(ls)
        for l in ls:
            if isinstance(l, bpy.types.Light): l.color = (1., 1., 1.)
        sc.cycles.samples = max(8, samples * 2 // 3); render(out + "_" + name + ".png")
        for l in ls:
            if isinstance(l, bpy.types.Light): l.color = col[l]
    for o in glow: o.hide_render = False
    for m in bpy.data.materials:                                                                # data: every material becomes a plain colour that says what it is
        if not m.use_nodes: continue
        nt = m.node_tree; o_ = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if not o_: continue
        g = N(nt, "ShaderNodeNewGeometry"); sx = N(nt, "ShaderNodeSeparateXYZ"); nt.links.new(g.outputs["Position"], sx.inputs[0]); mr = N(nt, "ShaderNodeMapRange", From_Min=near, From_Max=far); nt.links.new(sx.outputs[2], mr.inputs["Value"]); cb = N(nt, "ShaderNodeCombineColor"); cb.inputs[0].default_value = 1. if m in fire else 0.; nt.links.new(mr.outputs["Result"], cb.inputs[2])
        if m.name.startswith("feather"): u = N(nt, "ShaderNodeUVMap"); us = N(nt, "ShaderNodeSeparateXYZ"); nt.links.new(u.outputs["UV"], us.inputs[0]); k = N(nt, "ShaderNodeMapRange", To_Min=.12, To_Max=1.); nt.links.new(us.outputs[0], k.inputs["Value"]); nt.links.new(k.outputs["Result"], cb.inputs[1])
        em = N(nt, "ShaderNodeEmission"); nt.links.new(cb.outputs[0], em.inputs["Color"]); nt.links.new(em.outputs[0], o_.inputs["Surface"])
    sc.cycles.samples = 8; sc.cycles.use_denoising = False; sc.view_settings.view_transform = "Raw"; sc.cycles.max_bounces = 0; render(out + "_data.png")
def figure(path, objs, over=1.):
    """Some objects alone on a transparent ground, cut where something stands before them, in the light and shade of the whole scene, so the board can move them over what they hide. over: how much wider than the picture this layer reaches, so what moves in from beyond the edge is there. Afterwards they only cast shadows. Call before passes()."""
    lamps = [l for l in bpy.data.lights if l.type != "SUN"]; e = [l.energy for l in lamps]; seen = [o for o in sc.objects if o.type == "MESH" and o not in objs and o.visible_camera]; sc.render.film_transparent = True
    for l in lamps: l.energy = 0.
    for o in seen: o.is_holdout = True
    r, c = sc.render, sc.camera.data; size, fov = (r.resolution_x, r.resolution_y), c.angle_y
    if over != 1.: r.resolution_x, r.resolution_y = (round(v * over) for v in size); c.angle_y = 2 * math.atan(math.tan(fov / 2) * over)
    render(path); r.resolution_x, r.resolution_y = size; c.angle_y = fov
    for l, q in zip(lamps, e): l.energy = q
    for o in seen: o.is_holdout = False
    for o in objs: o.visible_camera = False
def draft(edge, how, under=()):
    """For choosing shapes before materials. how = clay: everything in one grey; shape: only the things at the edge, black on white."""
    if how == "clay":
        for o in under: o.hide_render = True
        sc.view_layers[0].material_override = plain("draft", (.55, .55, .55)); return
    g = .28 if how == "both" else 1.; black, white = emit("draft_b", (0, 0, 0), 0.), emit("draft_w", (g, g, g), 1.)                                                # both: the rest in grey, without what lies far below
    for o in under if how == "both" else (): o.hide_render = True
    w = sc.world.node_tree.nodes["Background"].inputs; w["Color"].default_value = (1, 1, 1, 1); w["Strength"].default_value = 1.
    for o in sc.objects:                                                                  # the rest stays in the way as white, so only what the game shows is black
        if o.type in ("MESH", "CURVE"):
            o.data = o.data.copy(); o.data.materials.clear(); o.data.materials.append(black if o in edge else white)
def render(path): sc.render.filepath = path; bpy.ops.render.render(write_still=True)
