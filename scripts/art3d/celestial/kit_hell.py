"""Parts of the hell spaces: black stone, iron, embers, the sea of lava, gothic towers, chains."""
from kit import *

stone = marble("stone", (.105, .098, .100), (.060, .056, .060), (.020, .018, .020), .6, .6, .42, .30, .9); block = marble("block", (.13, .12, .122), (.075, .070, .074), (.03, .026, .028), .5, .9, .6, .3, 1.)
iron = plain("iron", (.16, .13, .12), .38, .8); ember = emit("ember", (1., .10, .012), 2.2); hot = emit("hot", (1., .17, .022), 3.4); window = emit("window", (1., .22, .03), 2.6)
def lava(y, scale=.16, size=260, k=3.2, thin=(.05, .42), fade=None):
    """A sea of lava: black crust plates parting over the melt."""
    bpy.ops.mesh.primitive_plane_add(size=size); pl = bpy.context.object; pl.location = V(0, y, 0); m = bpy.data.materials.new("lava"); m.use_nodes = True; nt = m.node_tree; L = nt.links.new; b = nt.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.016, .004, .003, 1); b.inputs["Roughness"].default_value = 1.; b.inputs["Specular IOR Level"].default_value = 0.
    g = N(nt, "ShaderNodeNewGeometry"); wn = N(nt, "ShaderNodeTexNoise", Scale=scale * 1.3, Detail=6., Roughness=.6); L(g.outputs["Position"], wn.inputs["Vector"]); ad = N(nt, "ShaderNodeVectorMath", _operation="MULTIPLY_ADD"); ad.inputs[1].default_value = (5., 5., 0.); L(wn.outputs["Color"], ad.inputs[0]); L(g.outputs["Position"], ad.inputs[2])
    vo = N(nt, "ShaderNodeTexVoronoi", Scale=scale * 1.6); vo.feature = "DISTANCE_TO_EDGE"; L(ad.outputs[0], vo.inputs["Vector"]); big = N(nt, "ShaderNodeTexNoise", Scale=scale * .45, Detail=4.); L(g.outputs["Position"], big.inputs["Vector"])
    wd = N(nt, "ShaderNodeMapRange", From_Min=.44, From_Max=.66, To_Min=thin[0], To_Max=thin[1]); L(big.outputs["Fac"], wd.inputs["Value"]); dv = N(nt, "ShaderNodeMath", _operation="DIVIDE"); L(vo.outputs["Distance"], dv.inputs[0]); L(wd.outputs["Result"], dv.inputs[1]); iv = N(nt, "ShaderNodeMath", _operation="SUBTRACT", ); iv.inputs[0].default_value = 1.; L(dv.outputs[0], iv.inputs[1]); fn = N(nt, "ShaderNodeTexNoise", Scale=scale * 6, Detail=6.); L(ad.outputs[0], fn.inputs["Vector"]); mx = N(nt, "ShaderNodeMath", _operation="MULTIPLY_ADD"); L(fn.outputs["Fac"], mx.inputs[0]); mx.inputs[1].default_value = .7; sb = N(nt, "ShaderNodeMath", _operation="SUBTRACT"); L(iv.outputs[0], sb.inputs[0]); sb.inputs[1].default_value = .35; L(sb.outputs[0], mx.inputs[2])
    cr = N(nt, "ShaderNodeValToRGB"); L(mx.outputs[0], cr.inputs[0]); el = cr.color_ramp.elements; el[0].position = .18; el[0].color = (.030, .0022, .0006, 1); el[1].position = 1.; el[1].color = (1., .36, .06, 1); e = el.new(.45); e.color = (.32, .016, .002, 1); e = el.new(.80); e.color = (1., .11, .008, 1)
    L(cr.outputs[0], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = k
    if fade:                                                                                 # (x, z, near, far): the glow dies away into smoke with distance
        ds = N(nt, "ShaderNodeVectorMath", _operation="DISTANCE"); ds.inputs[1].default_value = V(fade[0], y, fade[1]); L(g.outputs["Position"], ds.inputs[0]); mr = N(nt, "ShaderNodeMapRange", From_Min=fade[2], From_Max=fade[3], To_Min=k, To_Max=k * .10); mr.interpolation_type = "SMOOTHSTEP"; L(ds.outputs["Value"], mr.inputs["Value"]); L(mr.outputs["Result"], b.inputs["Emission Strength"])
    pl.data.materials.append(m); return pl
def spire(h, r, seed, name="spire"):
    """A gothic tower: an octagonal shaft with corner ribs, a corbelled gallery with merlons, a needle roof with small turrets, burning windows."""
    r_ = random.Random(seed); P = []; oct_ = lambda rad, a0=math.pi / 8: [(math.cos(a0 + k * math.pi / 4) * rad, math.sin(a0 + k * math.pi / 4) * rad) for k in range(8)]
    def prism(prof, mat, pos=(0, 0, 0), bev=.02):
        bm = bmesh.new(); rows = [[bm.verts.new(V(p[0], y, p[1])) for p in oct_(rad)] for (rad, y) in prof]
        for a, b in zip(rows[:-1], rows[1:]):
            for k in range(8): bm.faces.new((a[k], a[(k + 1) % 8], b[(k + 1) % 8], b[k]))
        bm.faces.new(rows[-1]); bm.faces.new(rows[0]); bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = obj(bm, mat, "p", 20, bev, seed=r_.random()); o.location = V(*pos); return o
    sh = h * .48; P.append(prism([(r * 1.25, -14), (r * 1.2, 0), (r * 1.05, .25), (r, .3), (r * .94, sh * .6), (r * .92, sh), (r * 1.25, sh + r * .35), (r * 1.25, sh + r * .75), (r * .85, sh + r * .75), (r * .8, sh + r * 1.1), (r * .98, sh + r * 1.2), (.02, h)], block))
    for k in range(8):
        a = math.pi / 8 + k * math.pi / 4; c, s = math.cos(a), math.sin(a); P.append(box(stone, (r * .22, sh + r * .5, r * .22), (c * r * 1.0, sh / 2, s * r * 1.0), (0, -a, 0), .015)); P.append(prism([(r * .15, sh + r * .4), (r * .15, sh + r * 1.0), (.004, sh + r * 1.75)], stone, (c * r * 1.18, 0, s * r * 1.18), .005))
        a2 = k * math.pi / 4; c, s = math.cos(a2), math.sin(a2)
        for yy in (.35, .72):
            P.append(box(window, (r * .05, sh * .16, r * .17), (c * r * .90, sh * yy, s * r * .90), (0, -a2, 0), 0))
    return join([p for p in P], name)
def chain(a, b, sag, n, w, mat=None):
    """Real links between two points, hanging under their own weight."""
    A, B = Vector(a), Vector(b); bm = bmesh.new(); prof = []
    import mathutils
    def pt(t): p = A.lerp(B, t); p.y -= sag * 4 * t * (1 - t); return p
    objs = []
    for k in range(n):
        t = (k + .5) / n; p = pt(t); d = (pt(min(1, t + .01)) - pt(max(0, t - .01))).normalized(); L = (pt((k + 1) / n) - pt(k / n)).length * .72
        m = 20; q = 6; up = Vector((0, 1, 0)); sd_ = d.cross(up).normalized(); nn = sd_.cross(d); s1 = sd_ if k % 2 else nn; s2 = nn if k % 2 else sd_; rows = []
        for i in range(m):
            th = i / m * math.tau; c, s = math.cos(th), math.sin(th); ctr = d * (max(0, L - w) * (1 if c > 0 else -1) * (abs(c) > .02) + c * w) * 1. + s1 * s * w; out = (d * c + s1 * s); rows.append([bm.verts.new(V(*(p + ctr + (out * math.cos(j / q * math.tau) + s2 * math.sin(j / q * math.tau)) * w * .30))) for j in range(q)])
        for i in range(m):
            for j in range(q): bm.faces.new((rows[i][j], rows[(i + 1) % m][j], rows[(i + 1) % m][(j + 1) % q], rows[i][(j + 1) % q]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(bm, mat or iron, "chain", 60)
