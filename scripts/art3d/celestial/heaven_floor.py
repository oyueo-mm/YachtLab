"""Heaven terrace, baked from the game camera: a round door of light lying in a marble terrace, two wings of carved feathers spreading from it, a broken marble rim over the cloud sea, small islands.
Cycles renders separate passes: <out>_lit.png (sun and sky; its alpha is where the cloud sea shows) and <out>_door.png (only the light that comes out of the door).
Run: python heaven_floor.py <out_prefix> <pc|phone> <px_w> <px_h> [samples]
World units are the game's: die edge = 1, three.js axes (x right, y up, z toward the viewer); V() turns them into Blender's."""
import sys, os, math, random
import bpy, bmesh
from mathutils import Vector, Matrix, Quaternion

out, KIND, PW, PH_ = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); samples = int(sys.argv[5]) if len(sys.argv) > 5 else 24
PHONE = KIND == "phone"
def V(x, y, z): return Vector((x, -z, y))
rnd = random.Random(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

# ---------------------------------------------------------------- camera (the same numbers as src/lab/space3d/heaven-terrace.ts)
FOV, CP, CT = (68., Vector((0, 22, 10)), Vector((0, 0, -6))) if PHONE else (40., Vector((0, 17, 8)), Vector((0, 0, -5)))
ASP0 = 360 / 380 if PHONE else 960 / 300                       # the layout is composed for these trays
F_ = (CT - CP).normalized(); R_ = F_.cross(Vector((0, 1, 0))).normalized(); U_ = R_.cross(F_); TF = math.tan(math.radians(FOV / 2))
def project(p):
    d = Vector(p) - CP; k = d.dot(F_); return (.5 + d.dot(R_) / k / TF / ASP0 / 2, .5 - d.dot(U_) / k / TF / 2)
def at_screen(u, v, y=0.):
    d = F_ + R_ * ((u * 2 - 1) * TF * ASP0) + U_ * ((1 - v * 2) * TF); return CP + d * ((y - CP.y) / d.y)

R = 6.8 if PHONE else 6.2; DZ = -14. if PHONE else -9.5         # the door: radius, place
def inside(x, z):
    if not PHONE: return (abs(x) / 14.5) ** 3 + (abs(z + 5.5) / 12.6) ** 3 < 1 or ((abs(x) - 14.8) / 11.5) ** 2 + ((z - DZ + 1.5) / 6.6) ** 2 < 1
    u, v = project((x, 0, z)); return (abs(u - .5) / .54) ** 4 + (abs(v - .27) / .45) ** 4 < 1

# ---------------------------------------------------------------- materials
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
paving = marble("paving", (.66, .655, .65), (.50, .505, .53), (.27, .28, .33), .5, spread=.22, rough=.5)
white = marble("white", (.82, .80, .77), (.62, .625, .64), (.42, .43, .47), .35, spread=.06)
cliff = marble("cliff", (.66, .65, .65), (.48, .49, .54), (.28, .30, .37), .4, .5, .7, .2, .9)
gold, _nt, _b = nodes("gold"); _b.inputs["Base Color"].default_value = (.83, .56, .22, 1); _b.inputs["Metallic"].default_value = 1.; _b.inputs["Roughness"].default_value = .34
leaf, _nt, _b = nodes("leaf"); _b.inputs["Roughness"].default_value = .8
_g = N(_nt, "ShaderNodeNewGeometry"); _n = N(_nt, "ShaderNodeTexNoise", Scale=2.2, Detail=6.); _nt.links.new(_g.outputs["Position"], _n.inputs["Vector"]); _r = N(_nt, "ShaderNodeMix", _data_type="RGBA"); _r.inputs["A"].default_value = (.20, .27, .16, 1); _r.inputs["B"].default_value = (.52, .55, .33, 1); _nt.links.new(_n.outputs["Fac"], _r.inputs["Factor"]); _nt.links.new(_r.outputs["Result"], _b.inputs["Base Color"])

def feather_mat():
    """Carved alabaster feathers: a raised shaft, fine slanted barbs, a breath of gold at the tips. UV: x = 0 root .. 1 tip, y = across in world units; the 'fe' attribute holds (length, gold, tone)."""
    m, nt, b = nodes("feather"); L = nt.links.new
    uv = N(nt, "ShaderNodeUVMap"); s = N(nt, "ShaderNodeSeparateXYZ"); L(uv.outputs["UV"], s.inputs[0]); at = N(nt, "ShaderNodeAttribute"); at.attribute_name = "fe"; a = N(nt, "ShaderNodeSeparateXYZ"); L(at.outputs["Vector"], a.inputs[0])
    def M(op, x, y=None, z=None):
        n = N(nt, "ShaderNodeMath", _operation=op)
        for k, v in enumerate((x, y, z)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: L(v, n.inputs[k])
        return n.outputs[0]
    along = M("MULTIPLY", s.outputs[0], a.outputs[0]); ay = M("ABSOLUTE", s.outputs[1])
    geo = N(nt, "ShaderNodeNewGeometry"); nz = N(nt, "ShaderNodeTexNoise", Scale=1.3, Detail=4.); L(geo.outputs["Position"], nz.inputs["Vector"])
    ph = M("ADD", M("SUBTRACT", M("MULTIPLY", along, 34.), M("MULTIPLY", ay, 40.)), M("MULTIPLY", nz.outputs["Fac"], 9.))
    barb = M("MULTIPLY", M("SINE", ph), .5)
    bp = N(nt, "ShaderNodeBump", Strength=.5, Distance=.035); L(barb, bp.inputs["Height"]); L(bp.outputs["Normal"], b.inputs["Normal"])
    base = N(nt, "ShaderNodeMix", _data_type="RGBA"); base.inputs["A"].default_value = (.88, .865, .835, 1); base.inputs["B"].default_value = (.78, .78, .785, 1); L(M("MULTIPLY", nz.outputs["Fac"], .8), base.inputs["Factor"])
    g = N(nt, "ShaderNodeMapRange", From_Min=.72, From_Max=1.02); L(M("ADD", s.outputs[0], M("MULTIPLY", M("SUBTRACT", nz.outputs["Fac"], .5), .25)), g.inputs["Value"])
    gm = M("MULTIPLY", g.outputs["Result"], a.outputs[1])
    mx = N(nt, "ShaderNodeMix", _data_type="RGBA"); mx.inputs["B"].default_value = (.80, .57, .27, 1); L(base.outputs["Result"], mx.inputs["A"]); L(gm, mx.inputs["Factor"])
    ml = N(nt, "ShaderNodeVectorMath", _operation="SCALE"); L(mx.outputs["Result"], ml.inputs[0]); L(a.outputs[2], ml.inputs["Scale"]); L(ml.outputs[0], b.inputs["Base Color"])
    L(M("MULTIPLY", gm, .45), b.inputs["Metallic"]); b.inputs["Roughness"].default_value = .42
    return m
feather_m = feather_mat()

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

# ---------------------------------------------------------------- the terrace: rings of stones around the door, uneven widths, a broken rim
def sector(r0, r1, a0, a1, y0, y1, gap):
    """One paving stone: a ring sector with parallel joints."""
    bm = bmesh.new(); n = max(2, int((a1 - a0) * r1 / .45)); top, bot = [], []
    for (rr, sgn) in ((r0 + gap, 1), (r1 - gap, -1)):
        g = gap / rr
        for k in (range(n + 1) if sgn > 0 else range(n, -1, -1)):
            a = a0 + g + (a1 - a0 - 2 * g) * k / n; top.append((math.cos(a) * rr, math.sin(a) * rr))
    cx = sum(p[0] for p in top) / len(top); cz = sum(p[1] for p in top) / len(top)
    vt = [bm.verts.new(V(p[0] - cx, y1, p[1] - cz)) for p in top]; vb = [bm.verts.new(V(p[0] - cx, y0, p[1] - cz)) for p in top]
    bm.faces.new(vt); bm.faces.new(list(reversed(vb)))
    for k in range(len(vt)): bm.faces.new((vt[k], vb[k], vb[(k + 1) % len(vt)], vt[(k + 1) % len(vt)]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm, cx, cz
K = 1.75 if PHONE else 1.
rings = []; rr = R + 2.75
while rr < (75 if PHONE else 34): wd = rnd.uniform(1.35, 2.5) * K * (1. + max(0., rr - 16) * .03 * (1 if PHONE else 0)); rings.append((rr, rr + wd)); rr += wd
def hew(bm, seed, cuts, depth, low=-.35):
    """Breaks a block: random planes shear off its corners and edges, so it reads as split stone. low limits how far a cut leans over the top."""
    r_ = random.Random(seed)
    for _ in range(cuts):
        an = r_.random() * math.tau; n_ = Vector((math.cos(an), math.sin(an), r_.uniform(low, .55))).normalized(); far = max(v.co.dot(n_) for v in bm.verts); near = min(v.co.dot(n_) for v in bm.verts)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n_ * (far - (far - near) * r_.uniform(.04, depth)), plane_no=n_, clear_outer=True)
        ed = [e for e in bm.edges if e.is_boundary]
        if ed: bmesh.ops.holes_fill(bm, edges=ed, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm
def rubble(size, seed):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.)
    for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    return hew(bm, seed, 11, .3, -.6)
nst = 0
for ri, (r0, r1) in enumerate(rings):
    rm = (r0 + r1) / 2; cnt = max(10, round(math.tau * rm / ((r1 - r0) * rnd.uniform(1.3, 1.9)))); a = rnd.random(); w_ = [rnd.uniform(.7, 1.35) for _ in range(cnt)]; tot = sum(w_)
    for k in range(cnt):
        da = math.tau * w_[k] / tot; a0, a1 = a, a + da; a += da; am = (a0 + a1) / 2; x, z = math.cos(am) * rm, DZ + math.sin(am) * rm
        if not inside(x, z) and not (PHONE and sum(inside(DZ * 0 + math.cos(q) * rq, DZ + math.sin(q) * rq) for q in (a0, a1) for rq in (r0, r1)) >= 2): continue
        far = r1 - r0 + 1.; edge = not all(inside(x + math.cos(q) * far * 1.15, z + math.sin(q) * far * 1.15) for q in [am + j * math.pi / 4 for j in range(8)])
        gap = .035 * (1.3 if PHONE else 1.); bm, cx, cz = sector(r0, r1, a0, a1, -1.1, 0., gap); wide = r1 - r0
        if edge: hew(bm, nst, rnd.choice((1, 2, 2)), .17)
        o = obj(bm, paving, "stone", 30, .045, seed=nst); nst += 1
        o.location = V(cx, rnd.uniform(-.035, .012), cz + DZ); o.rotation_euler = (rnd.uniform(-.006, .006), rnd.uniform(-.006, .006), 0)
        if edge:
            drop = rnd.random(); o.location.z -= .03 + .45 * drop ** 3; o.rotation_euler = (rnd.uniform(-.05, .05), rnd.uniform(-.05, .05), rnd.uniform(-.05, .05))
            # the masonry under the rim: split blocks in courses that step back into the shadow, so the terrace is a thick ruin and not a sheet
            for lv in range(1, 5):
                for _ in range(2):
                    q = obj(rubble((wide * rnd.uniform(.7, 1.25), wide * rnd.uniform(.7, 1.25), 1.5), nst * 9 + lv), cliff, "course", 30, .05, seed=nst * 7 + lv); inx = 1. + .02 - .03 * lv
                    q.location = V((cx + rnd.uniform(-.45, .45) * wide) * inx, -.55 - 1.05 * lv + rnd.uniform(-.2, .2), (cz + rnd.uniform(-.45, .45) * wide) * inx + DZ); q.rotation_euler = (rnd.uniform(-.12, .12), rnd.uniform(-.12, .12), rnd.random() * 6)
# mortar: a slab just under the stones, so that no joint opens onto the sky
bm = bmesh.new(); gs = .25; inset = 1.2 if PHONE else 1.5; ext = 60 if PHONE else 30
for gi in range(int(-ext / gs), int(ext / gs)):
    for gj in range(int(-ext * 1.6 / gs), int(20 / gs)):
        gx, gz = gi * gs, gj * gs
        if all(inside(gx + p * inset, gz + q * inset) for p in (-1, 0, 1) for q in (-1, 0, 1)): bm.faces.new([bm.verts.new(V(gx + p * gs, -1.0, gz + q * gs)) for (p, q) in ((0, 0), (0, 1), (1, 1), (1, 0))])
mortar, _nt, _b = nodes("mortar"); _b.inputs["Base Color"].default_value = (.30, .31, .35, 1); _b.inputs["Roughness"].default_value = .9; obj(bm, mortar, "mortar", 0)
# gold lines set into the paving, and a band of small lozenges around the door
def ring_line(r_, w_, y_):
    """A thin gold inlay; it stops where the paving stops."""
    bm = bmesh.new(); n = 360; ok = [all(inside(math.cos(a) * q, DZ + math.sin(a) * q) for q in (r_ - 1., r_ + (-.4 if PHONE else 1.6))) and (PHONE or math.sin(a) > -.5) for a in [k / n * math.tau for k in range(n)]]
    for k in range(n):
        if not (ok[k] and ok[(k + 1) % n]): continue
        a0, a1 = k / n * math.tau, (k + 1) / n * math.tau; P_ = lambda a, q, y: bm.verts.new(V(math.cos(a) * q, y, DZ + math.sin(a) * q)); ri, ro = r_ - w_ / 2, r_ + w_ / 2
        t0, t1, t2, t3 = P_(a0, ri, y_), P_(a1, ri, y_), P_(a1, ro, y_), P_(a0, ro, y_); u0, u1, u2, u3 = P_(a0, ri, y_ - .1), P_(a1, ri, y_ - .1), P_(a1, ro, y_ - .1), P_(a0, ro, y_ - .1)
        bm.faces.new((t0, t1, t2, t3)); bm.faces.new((u0, u1, t1, t0)); bm.faces.new((t3, t2, u2, u3))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(bm, gold, "line", 30)
for rq in ([rings[0][0], rings[2][0]] if len(rings) > 2 else []): ring_line(rq, .085 * (1.25 if PHONE else 1.), .02)

# ---------------------------------------------------------------- the door: two steps, a moulded frame, a flat face of light with shallow rays and the seam of its two leaves
obj(lathe([(R + 2.7, -.2), (R + 2.7, .14), (R + 2.62, .2), (R + 1.75, .2), (R + 1.72, .24), (R + 1.72, .36), (R + 1.64, .42), (R + 1.02, .42), (R + .98, .46), (R + .86, .60), (R + .66, .66), (R + .46, .60), (R + .36, .47), (R + .30, .44), (R + .12, .44), (R + .02, .34), (R + .02, .2)], 256, 0, DZ), white, "frame", 28)
obj(lathe([(R + .30, .3), (R + .30, .475), (R + .14, .475), (R + .14, .3)], 256, 0, DZ), gold, "inner", 30); obj(lathe([(R + 1.60, .3), (R + 1.60, .45), (R + 1.53, .45), (R + 1.53, .3)], 256, 0, DZ), gold, "outer", 30)
NL = 40
for k in range(NL):
    a = (k + .5) / NL * math.tau; bm = bmesh.new(); L_, W_ = ((.36, .15) if k % 2 else (.24, .10)); vs = [bm.verts.new(V(p[0], .0, p[1])) for p in ((L_, 0), (0, W_), (-L_, 0), (0, -W_))]; tp = bm.verts.new(V(0, .05, 0))
    for q in range(4): bm.faces.new((vs[q], vs[(q + 1) % 4], tp))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = obj(bm, gold, "loz", 0); o.location = V(math.cos(a) * (R + 2.18), .2, DZ + math.sin(a) * (R + 2.18)); o.rotation_euler = (0, 0, -a + math.pi / 2)
light_m = bpy.data.materials.new("light"); light_m.use_nodes = True; nt = light_m.node_tree; b = nt.nodes["Principled BSDF"]; L = nt.links.new
geo = N(nt, "ShaderNodeNewGeometry"); sb = N(nt, "ShaderNodeVectorMath", _operation="SUBTRACT"); sb.inputs[1].default_value = V(0, .3, DZ); L(geo.outputs["Position"], sb.inputs[0]); ln = N(nt, "ShaderNodeVectorMath", _operation="LENGTH"); L(sb.outputs[0], ln.inputs[0])
fr = N(nt, "ShaderNodeMapRange", From_Min=0., From_Max=R, To_Min=1., To_Max=0.); L(ln.outputs["Value"], fr.inputs["Value"]); cr = N(nt, "ShaderNodeValToRGB"); L(fr.outputs["Result"], cr.inputs["Fac"])
cr.color_ramp.elements[0].color = (.74, .45, .17, 1); cr.color_ramp.elements[1].color = (1., .90, .68, 1); e_ = cr.color_ramp.elements.new(.45); e_.color = (.95, .72, .38, 1)
b.inputs["Base Color"].default_value = (.75, .66, .5, 1); b.inputs["Roughness"].default_value = .45; L(cr.outputs["Color"], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = .55
obj(lathe([(R + .04, .28), (.001, .28)], 128, 0, DZ), light_m, "face", 0)
NR = 48
for k in range(NR):                                                       # the rays: wedges in low relief, long and short in turn, their crests catching the sun
    a = (k + .5) / NR * math.tau; l0, l1, wk = [(1.15, R * .965, .55), (2.1, R * .72, .4), (1.5, R * .86, .48), (2.1, R * .72, .4)][k % 4]; bm = bmesh.new()
    def P_(r_, off, y_): return bm.verts.new(V(math.cos(a) * r_ - math.sin(a) * off, y_, DZ + math.sin(a) * r_ + math.cos(a) * off))
    w1 = l1 * math.tau / NR * wk * .5; w0 = l0 * math.tau / NR * wk * .5; p0, p1 = P_(l0, -w0, .28), P_(l0, w0, .28); p2, p3 = P_(l1 * .93, w1, .28), P_(l1 * .93, -w1, .28); tip = P_(l1, 0, .28); c0, c1 = P_(l0, 0, .30), P_(l1 * .93, 0, .355)
    for f_ in ((p0, c0, c1, p3), (c0, p1, p2, c1), (p3, c1, tip), (c1, p2, tip)): bm.faces.new(f_)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); obj(bm, light_m, "ray", 0)
obj(lathe([(1.05, .27), (1.05, .34), (.92, .37), (.80, .34), (.80, .29)], 96, 0, DZ), gold, "hub", 40)
seam, _nt, _b = nodes("seam"); _b.inputs["Base Color"].default_value = (.30, .18, .07, 1)
bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.); o = obj(bm, seam, "seam", 0); o.scale = (.07, 2 * R * .985, .02); o.location = V(0, .357, DZ)

# ---------------------------------------------------------------- wings
def feather(root, d, length, width, y, bend, roll, goldk, tone, lead, seed):
    """A carved feather from root along the floor direction d (x, z): pointed oval vane, the leading side narrower, a raised shaft, a notch or two in the edge. bend curves it sideways; roll lifts one edge so each feather shades the next."""
    r_ = random.Random(seed); nt_, ns = 44, 14; bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap"); d = Vector((d[0], d[1])).normalized(); nrm = Vector((-d.y, d.x)); rows = []; notch = [(r_.uniform(.35, .9), r_.choice((-1, 1)), r_.uniform(.10, .28)) for _ in range(2)]
    for i in range(nt_ + 1):
        t = i / nt_; w_ = width * .5 * min(1., (t / .16)) ** .55 * (1. if t < .66 else math.sqrt(max(0., 1. - ((t - .66) / .34) ** 2.3))) * (.86 + .14 * math.sin(min(1., t * 1.4) * math.pi / 2)); c = Vector(root) + d * (length * t) + nrm * (bend * length * t * t); row = []
        for j in range(ns + 1):
            s = -1 + 2 * j / ns; ws = w_ * (.80 if s * lead > 0 else 1.2)
            for (tn, sd, dp) in notch:
                if s * sd > 0: ws *= 1. - dp * max(0., 1. - abs(t - tn - .05 * abs(s)) / .022) * abs(s)
            off = s * ws; p = c + nrm * off
            yy = y + .055 * (1. - s * s) * min(1., t * 6) + .035 * math.exp(-(s / .09) ** 2) * (1. - t * .7) + roll * off - .05 * t * t
            row.append((bm.verts.new(V(p.x, yy, p.y)), t, off))
        rows.append(row)
    for a_, b_ in zip(rows[:-1], rows[1:]):
        for j in range(ns):
            q = (a_[j], a_[j + 1], b_[j + 1], b_[j]); f_ = bm.faces.new([v[0] for v in q])
            for lp, v in zip(f_.loops, q): lp[uvl].uv = (v[1], v[2])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if sum(f_.normal.z for f_ in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    for f_ in bm.faces: f_.smooth = True
    me = bpy.data.meshes.new("feather"); bm.to_mesh(me); bm.free(); at = me.attributes.new("fe", "FLOAT_VECTOR", "POINT"); at.data.foreach_set("vector", (length, goldk, tone) * len(me.vertices))
    o = bpy.data.objects.new("feather", me); sc.collection.objects.link(o); me.materials.append(feather_m); so = o.modifiers.new("so", "SOLIDIFY"); so.thickness = .07; so.offset = -1
def poly_at(pts, t):
    f_ = min(.9999, max(0., t)) * (len(pts) - 1); k = int(f_); return pts[k].lerp(pts[k + 1], f_ - k)
fs = 0
for side in (-1, 1):
    if PHONE:
        def S(u, v): p = at_screen(u if side < 0 else 1 - u, v); return Vector((p.x, p.z))
        bone = [S(*q) for q in ((.326, .345), (.300, .255), (.262, .172), (.215, .100), (.160, .052), (.095, .034))]
        def aim(t, layer):                                                  # (tip on the picture) for a feather rooted at t on the bone, 0 = beside the door, 1 = the wing's outer end
            p = poly_at(bone, t); u, v = project((p.x, 0, p.y)); u = u if side < 0 else 1 - u; full = S(max(-.10, u - .125 - .065 * t), min(.55, v + .185 + .235 * t)); return p, full
        rows_ = [(11, 1.0, .30, .16, .05), (11, .68, .40, .27, .0), (12, .42, .52, .38, .0), (14, .22, .75, .47, .0)]
    else:
        bone = [Vector((side * (R + .9 + 15.2 * s), DZ - 5.6 * math.sin(math.pi * s * .8) + .4)) for s in [k / 14 for k in range(15)]]
        def aim(t, layer):
            p = poly_at(bone, t); phi = math.radians(36 + 45 * t); L_ = 8.6 + 7.2 * t; return p, p + Vector((side * math.sin(phi), math.cos(phi) * .92)) * L_
        rows_ = [(14, 1.0, .235, .16, .05), (15, .66, .33, .27, .0), (17, .40, .46, .38, .0), (20, .21, .70, .47, .0)]
    for (cnt, share, wk, y_, _) in rows_:
        for i in range(cnt):
            t = (i + .5) / cnt * (.93 if PHONE else 1.); root, full = aim(t, 0); dv = full - root; L_ = dv.length * share * rnd.uniform(.95, 1.04); w_ = (dv.length * share) * wk * rnd.uniform(.94, 1.06) * (1. - .38 * t if PHONE else 1.)
            flip = PHONE and side > 0; order = ((cnt - i) / cnt if flip else i / cnt) * (.10 if PHONE else .035)      # each feather lies on its inner neighbour; on the tall layout's right wing the other way round, so that the sun from the upper left draws a shade line beside every feather there too
            feather(root - dv.normalized() * .25, dv, L_ + .25, w_, y_ + order, .045 * side * (1 if not PHONE else -.6), .085 * side * ((-1.5 if flip else 1.2) if PHONE else 1), 1. if share == 1. else .55 if share > .5 else .25, rnd.uniform(.94, 1.03) * (1. if share < .5 else .97), side, fs); fs += 1
    # the shoulder: a tapering ridge under small scale feathers
    bm = bmesh.new(); ringsv = []; M_ = 40
    for k in range(M_ + 1):
        t = k / M_; p = poly_at(bone, t); q = poly_at(bone, min(1., t + .02)) - poly_at(bone, max(0., t - .02)); n_ = Vector((-q.y, q.x)).normalized(); rr_ = (.62 if not PHONE else .85) * (1. - .72 * t) * min(1., (1.02 - t) * 14) ** .5; ringsv.append([bm.verts.new(V(p.x + n_.x * math.cos(a_) * rr_, .42 + math.sin(a_) * rr_ * .42, p.y + n_.y * math.cos(a_) * rr_)) for a_ in [j / 14 * math.tau for j in range(14)]])
    for a_, b_ in zip(ringsv[:-1], ringsv[1:]):
        for j in range(14): bm.faces.new((a_[j], a_[(j + 1) % 14], b_[(j + 1) % 14], b_[j]))
    bm.faces.new(ringsv[0]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); obj(bm, white, "bone", 60)
    m_ = 26 if not PHONE else 18
    for i in range(m_):                                                     # scales lie over the ridge, pointing outward along it
        t = (i + .3) / m_; p = poly_at(bone, t); q = (poly_at(bone, min(1., t + .04)) - poly_at(bone, max(0., t - .04))).normalized(); inward = Vector((-q.y, q.x)) * (side if not PHONE else side); sz = (1.75 if not PHONE else 2.5) * (1. - .45 * t)
        for (o_, tw) in ((-.18, -.28), (.18, .30)): dd = Vector((q.x * math.cos(tw) - q.y * math.sin(tw), q.x * math.sin(tw) + q.y * math.cos(tw))); feather(p + Vector((-q.y, q.x)) * o_ * sz, dd, sz, sz * .55, .60 * (1. - .30 * t) + .02 * (i % 2), 0., .0, .2, rnd.uniform(.97, 1.04), side, fs); fs += 1

# ---------------------------------------------------------------- islands on the cloud sea
def upright(p, back=.35):
    """An 'up' for a thing standing at p that looks upright on the picture: no sideways lean, turned a little away from the viewer so that its height shows."""
    ray = (p - CP).normalized(); n_ = ray.cross(U_).normalized(); u_ = Vector((0, 1, 0)); u_ = (u_ - n_ * u_.dot(n_)).normalized(); w_ = U_ - n_ * U_.dot(n_); return (u_ * (1 - back) + w_.normalized() * back).normalized()
def island(p, s, temple, seed):
    up = upright(p); r_ = random.Random(seed); parts = []; rot = V(0, 1, 0).rotation_difference(V(*up)).to_matrix().to_4x4(); X = Matrix.Translation(V(*p)) @ rot @ Matrix.Scale(s, 4)
    def put(o): o.matrix_world = X @ o.matrix_basis; return o
    for k in range(46):                                                           # the rock under it: split blocks gathered into a hanging wedge, flat on top
        d_ = (k / 46) ** 1.15; rr_ = 5.1 * (1. - d_) ** .75; a_ = k * 2.4 + r_.uniform(-.3, .3); q_ = rr_ * (1. if k % 3 else .45); sz = 3.6 * (1. - .62 * d_) * r_.uniform(.8, 1.2)
        o = obj(rubble((sz, sz * r_.uniform(.7, 1.1), sz * r_.uniform(1., 1.6)), seed * 100 + k), cliff, "rock", 30, .05, seed=k); o.location = V(math.cos(a_) * q_ * .8, -.75 * sz - 6.8 * d_, math.sin(a_) * q_ * .8); o.rotation_euler = (r_.uniform(-.15, .15), r_.uniform(-.15, .15), r_.random() * 6); bpy.context.view_layer.update(); put(o)
    bm = lathe([(4.55, -.1), (4.5, .10), (0.001, .16)], 64); o = obj(bm, leaf, "turf", 30); d_ = o.modifiers.new("d", "DISPLACE"); t_ = bpy.data.textures.new("tt", "CLOUDS"); t_.noise_scale = .6; d_.texture = t_; d_.strength = .22; put(o)
    def bush(x, z, rad, hh):
        bm = bmesh.new()
        for _ in range(9): m4 = Matrix.Translation(V(x + r_.uniform(-.6, .6) * rad, hh + r_.uniform(-.35, .55) * rad, z + r_.uniform(-.6, .6) * rad)) @ Matrix.Scale(rad * r_.uniform(.5, .8), 4); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1., matrix=m4)
        for v in bm.verts: v.co += Vector((1, 1, 1)) * 0 + v.co.normalized() * 0
        o = obj(bm, leaf, "bush", 180); d_ = o.modifiers.new("d", "DISPLACE"); t_ = bpy.data.textures.new("tb", "CLOUDS"); t_.noise_scale = .22; d_.texture = t_; d_.strength = .35 * rad; put(o)
    if temple:
        put(obj(lathe([(3.75, 0), (3.75, .3), (3.45, .3), (3.45, .55), (3.15, .55), (3.15, .8), (.001, .8)], 72), white, "steps", 25)); put(obj(lathe([(1.7, .8), (1.7, .84), (.001, .84)], 48), light_m, "lamp", 0))
        nc = 9
        for k in range(nc):
            a_ = (k + .5) / nc * math.tau; bx, bz = math.cos(a_) * 2.62, math.sin(a_) * 2.62; prof = [(.46, .8), (.46, .92), (.40, .96), (.42, 1.04), (.31, 1.1), (.27, 3.9), (.31, 3.96), (.36, 4.05), (.46, 4.14), (.46, 4.28), (.001, 4.28)]
            put(obj(lathe(prof, 20, bx, bz), white, "col", 30, seed=k))
        put(obj(lathe([(2.2, 4.28), (2.2, 4.62), (2.12, 4.7), (3.12, 4.78), (3.12, 4.66), (3.02, 4.6), (3.02, 4.28), (2.2, 4.28)], 72), white, "ring", 25)); put(obj(lathe([(3.04, 4.40), (3.07, 4.40), (3.07, 4.5), (3.04, 4.5)], 72), gold, "band", 25))
        bush(4.0, 1.0, .55, .5); bush(-3.9, 1.5, .5, .45); bush(.4, 4.15, .5, .4)
    else:
        put(obj(lathe([(.42, 0), (.28, .5), (.22, 1.7), (.3, 2.3)], 14, -.6, 0), cliff, "trunk", 60)); bush(-.6, 0, 1.75, 3.1); bush(1.9, 1.4, .7, .5)
        put(obj(lathe([(.62, 0), (.62, .22), (.5, .3), (.44, 1.5), (.30, 1.62), (.001, 1.58)], 20, 2.0, -1.5), white, "stump", 30))
a_, b_ = at_screen(.21 if PHONE else .095, .90 if PHONE else .80, -1.), at_screen(.845 if PHONE else .905, .93 if PHONE else .74, -2.2)
if os.environ.get("ISL", "1") == "1": island(a_, .62 if PHONE else .5, True, 3); island(b_, .36 if PHONE else .30, False, 8)

# ---------------------------------------------------------------- camera, light, passes
cam = bpy.data.cameras.new("c"); cam.sensor_fit = "VERTICAL"; cam.angle_y = math.radians(FOV); cam.clip_end = 600; co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); co.location = V(*CP); sc.camera = co; co.rotation_euler = (V(*CT) - V(*CP)).to_track_quat("-Z", "Y").to_euler()
sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.device = "CPU"; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 5
sc.render.resolution_x, sc.render.resolution_y = PW, PH_; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.film_transparent = True; sc.view_settings.view_transform = "Standard"
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (.56, .72, 1., 1); bg.inputs["Strength"].default_value = .42
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 2.5; sun.angle = .035; sun.color = (1., .90, .76); so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so); so.rotation_euler = (-V(-.52, .60, -.50)).to_track_quat("-Z", "Y").to_euler()     # from the upper left, as on the dice; low enough for long, soft-edged feather shadows
print("objects", len(sc.objects))
if os.environ.get("LIT", "1") == "1": sc.render.filepath = out + "_lit.png"; bpy.ops.render.render(write_still=True)
if os.environ.get("DOOR", "1") == "1":
    sun.energy = 0.; al = bpy.data.lights.new("spill", "AREA"); al.shape = "DISK"; al.size = R * 1.5; al.energy = 900 if PHONE else 700; al.color = (1., .78, .46); ao = bpy.data.objects.new("spill", al); sc.collection.objects.link(ao); ao.location = V(0, 3.4, DZ); al.spread = math.pi     # the light standing over the open door, falling on the frame, the paving and the inner feathers
    al2 = bpy.data.lights.new("side", "POINT"); al2.energy = 900 if PHONE else 700; al2.shadow_soft_size = 2.; al2.color = (1., .74, .40); ap = bpy.data.objects.new("side", al2); sc.collection.objects.link(ap); ap.location = V(0, 2.6, DZ)
    bg.inputs["Strength"].default_value = 0.; light_m.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = .55
    sc.render.filepath = out + "_door.png"; bpy.ops.render.render(write_still=True)
if os.environ.get("DEEP", "1") == "1":                                       # <out>_deep.png: red where a surface lies far under the terrace (the mist of the cloud sea is laid over it live), green on the feathers, blue from a feather's root to its tip
    dm = bpy.data.materials.new("deep"); dm.use_nodes = True; nt = dm.node_tree; nt.nodes.clear(); g = nt.nodes.new("ShaderNodeNewGeometry"); sx_ = nt.nodes.new("ShaderNodeSeparateXYZ"); mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs["From Min"].default_value = -.4; mr.inputs["From Max"].default_value = -5.5; em = nt.nodes.new("ShaderNodeEmission"); o_ = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(g.outputs["Position"], sx_.inputs[0]); nt.links.new(sx_.outputs[2], mr.inputs["Value"]); fe = nt.nodes.new("ShaderNodeAttribute"); fe.attribute_name = "fe"; gt = nt.nodes.new("ShaderNodeMath"); gt.operation = "GREATER_THAN"; gt.inputs[1].default_value = .1; nt.links.new(fe.outputs["Fac"], gt.inputs[0]); uv_ = nt.nodes.new("ShaderNodeUVMap"); us = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(uv_.outputs[0], us.inputs[0]); al_ = nt.nodes.new("ShaderNodeMath"); al_.operation = "MULTIPLY"; nt.links.new(us.outputs[0], al_.inputs[0]); nt.links.new(gt.outputs[0], al_.inputs[1])
    cb = nt.nodes.new("ShaderNodeCombineColor"); nt.links.new(mr.outputs["Result"], cb.inputs[0]); nt.links.new(gt.outputs[0], cb.inputs[1]); nt.links.new(al_.outputs[0], cb.inputs[2]); nt.links.new(cb.outputs[0], em.inputs["Color"]); nt.links.new(em.outputs[0], o_.inputs["Surface"])
    sc.view_layers[0].material_override = dm
    for l_ in (al, al2) if os.environ.get("DOOR", "1") == "1" else (): l_.energy = 0.
    sc.cycles.samples = 8; sc.view_settings.view_transform = "Raw"; sc.render.filepath = out + "_deep.png"; bpy.ops.render.render(write_still=True)
