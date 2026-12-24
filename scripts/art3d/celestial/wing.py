"""A real wing in the round: flight feathers fanned from the hand and the forearm, and coverts laid over them row by row, every feather thin and none like its neighbour. Used by heaven_court.py."""
from kit import *

def plume_mat():
    """Thin living feathers: ivory vanes that let a little light through, fine slanted barbs, a warm glow of gold toward the tips. UV: x = 0 root .. 1 tip, y = across in world units; 'fe' = (length, gold, tone)."""
    m, nt, b = nodes("feather"); L = nt.links.new; out_ = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    uv = N(nt, "ShaderNodeUVMap"); s = N(nt, "ShaderNodeSeparateXYZ"); L(uv.outputs["UV"], s.inputs[0]); at = N(nt, "ShaderNodeAttribute"); at.attribute_name = "fe"; a = N(nt, "ShaderNodeSeparateXYZ"); L(at.outputs["Vector"], a.inputs[0])
    def M(op, x, y=None, z=None):
        n = N(nt, "ShaderNodeMath", _operation=op)
        for k, v in enumerate((x, y, z)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: L(v, n.inputs[k])
        return n.outputs[0]
    ay = M("ABSOLUTE", s.outputs[1]); geo = N(nt, "ShaderNodeNewGeometry"); nz = N(nt, "ShaderNodeTexNoise", Scale=2.2, Detail=5.); L(geo.outputs["Position"], nz.inputs["Vector"])
    ph = M("ADD", M("SUBTRACT", M("MULTIPLY", M("MULTIPLY", s.outputs[0], a.outputs[0]), 170.), M("MULTIPLY", ay, 230.)), M("MULTIPLY", nz.outputs["Fac"], 20.)); bp = N(nt, "ShaderNodeBump", Strength=.16, Distance=.008); L(M("SINE", ph), bp.inputs["Height"]); L(bp.outputs["Normal"], b.inputs["Normal"])
    root = N(nt, "ShaderNodeMapRange", From_Min=0., From_Max=.55); L(s.outputs[0], root.inputs["Value"]); base = N(nt, "ShaderNodeMix", _data_type="RGBA"); base.inputs["A"].default_value = (.90, .81, .68, 1); base.inputs["B"].default_value = (.98, .94, .85, 1); L(root.outputs["Result"], base.inputs["Factor"])
    g = N(nt, "ShaderNodeMapRange", From_Min=.55, From_Max=1.05); L(M("ADD", s.outputs[0], M("MULTIPLY", M("SUBTRACT", nz.outputs["Fac"], .5), .3)), g.inputs["Value"]); gm = M("MULTIPLY", g.outputs["Result"], a.outputs[1])
    mx = N(nt, "ShaderNodeMix", _data_type="RGBA"); mx.inputs["B"].default_value = (1., .62, .20, 1); L(base.outputs["Result"], mx.inputs["A"]); L(gm, mx.inputs["Factor"])
    ml = N(nt, "ShaderNodeVectorMath", _operation="SCALE"); L(mx.outputs["Result"], ml.inputs[0]); L(a.outputs[2], ml.inputs["Scale"]); L(ml.outputs[0], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = .55; b.inputs["Specular IOR Level"].default_value = .3
    tr = N(nt, "ShaderNodeBsdfTranslucent"); L(ml.outputs[0], tr.inputs["Color"]); ms = N(nt, "ShaderNodeMixShader"); ms.inputs[0].default_value = .38; L(b.outputs[0], ms.inputs[1]); L(tr.outputs[0], ms.inputs[2]); L(ms.outputs[0], out_.inputs["Surface"]); return m
def plume(bm, uvl, fel, p0, d, length, width, y, droop, bend, roll, r_, lead, gold, tone, blunt=.5):
    """One feather, no thicker than paper: a narrow leading vane and a broad trailing one, arched across, sagging and curving toward the tip, its edge parted here and there where barbs have come apart."""
    n, k_ = (30, 10) if length > .8 else (14, 6); d = Vector(d).normalized(); nr = Vector((-d.y, d.x)); rows = []; cuts = [(r_.uniform(.30, .95), r_.choice((-1, 1)), r_.uniform(.25, .75), r_.uniform(.010, .022)) for _ in range(r_.choice((1, 2, 3, 4)) if length > .8 else r_.choice((0, 0, 1)))]
    for i in range(n + 1):
        t = i / n; w = width * .5 * min(1., .12 + t / .22) ** .7 * (1. if t < blunt else max(0., 1. - ((t - blunt) / (1.0001 - blunt)) ** 2.1) ** .62); c = Vector(p0) + d * (length * (t - .06 * bend * bend * t * t)) + nr * (bend * length * t * t); row = []
        for j in range(k_ + 1):
            s = -1 + 2 * j / k_; ws = w * (.62 if s * lead > 0 else 1.38); sk = .10 * width * abs(s)                       # barbs slant forward, so the edge runs ahead of the shaft
            for (tc, sd, dp, cw) in cuts:
                if s * sd > 0: ws *= 1. - dp * max(0., 1. - abs(t - tc - .06 * abs(s)) / cw) * abs(s) ** 1.5
            q = c + nr * (s * ws) + d * (sk * min(1., t * 3) * (1. - t)); yy = y + (.16 if length > .8 else .10) * width * (1. - s * s) * min(1., t * 5) + .05 * width * math.exp(-(s / .10) ** 2) * (1. - .6 * t) + roll * s * ws - droop * length * t ** 1.8
            row.append((bm.verts.new(V(q.x, yy, q.y)), t, s * ws))
        rows.append(row)
    for A, B in zip(rows[:-1], rows[1:]):
        for j in range(k_):
            q = (A[j], A[j + 1], B[j + 1], B[j]); f = bm.faces.new([v[0] for v in q]); f.smooth = True
            for lp, v in zip(f.loops, q): lp[uvl].uv = (v[1], v[2])
    for row in rows:
        for v in row: v[0][fel] = (length, gold, tone)
def wing(side, root, joints, fan, reach, mat, seed, y=0., lift=.55, tuft=46, n2=13, coverts=6, spread=0.):
    """root: where it grows from (x, z) with x measured outward; joints: elbow, wrist, fingertip relative to the root; fan: directions of the innermost and the outermost flight feather in degrees from +z toward the outside; reach: length of the innermost and of the longest flight feather; spread: 1 = the last feathers of the hand are longer, narrower and stand apart, so the sky shows between them."""
    r_ = random.Random(seed); J = [Vector((0, 0))] + [Vector(p) for p in joints]; L_ = [0.]
    for a, b in zip(J[:-1], J[1:]): L_.append(L_[-1] + (b - a).length)
    T = L_[-1]
    def arm(u):                                                                          # a point of the arm, rounded at the joints
        def raw(u):
            q = max(0., min(1., u)) * T
            for i in range(len(J) - 1):
                if q <= L_[i + 1] + 1e-6: return J[i].lerp(J[i + 1], (q - L_[i]) / max(1e-6, L_[i + 1] - L_[i]))
            return J[-1]
        return sum((raw(u + (k - 3) * .035) for k in range(7)), Vector((0, 0))) / 7
    W = L_[2] / T; hy = lambda u: y + lift * math.sin(min(1., u * 1.15) * math.pi * .62)       # height of the arm: rises to the wrist, sinks to the tip
    ang = lambda u: math.radians(fan[0] + (fan[1] - fan[0]) * (.30 * min(1., u / W) + .70 * max(0., (u - W) / (1 - W)) ** .85))
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap"); fel = bm.verts.layers.float_vector.new("fe"); Rt = Vector(root)
    def put(u, back, length, width, h, droop, gold, da=0., roll=0., blunt=.5, bend=None):
        a = ang(u) + da; d = Vector((math.sin(a), math.cos(a))); p = Rt + arm(u) + d * back; tone = r_.uniform(.90, 1.04)
        plume(bm, uvl, fel, (side * p.x, p.y), (side * d.x, d.y), length, width, hy(u) + h, droop, (r_.uniform(-.05, .05) if bend is None else bend) * side, roll * side, r_, side, gold, tone, blunt)
    zs = min(1., reach[1] / 2.3)                                                          # a small wing has small feathers, not few
    J_ = lambda k: r_.uniform(1 - k, 1 + k)
    n1 = round(10 - 3 * spread)                                                                      # secondaries and tertials on the forearm, then the primaries of the hand
    for i in range(n2):
        u = W * (.04 + .96 * i / n2); q = i / n2; put(u, .05, (reach[0] + (reach[1] * .74 - reach[0]) * q ** (.8 + .35 * spread)) * J_(.05) , .46 * zs * J_(.08), (-.16 - .012 * i) * zs, .10, .55, math.radians(r_.uniform(-2.5, 2.5)), -.16, .74)
    for i in range(n1):
        q = i / (n1 - 1); u = W + (1 - W) * (.02 + .98 * q); lg = reach[1] * (.76 + .24 * math.sin(min(1., q * 1.35) * math.pi / 2) - .16 * max(0., q - .74) / .26); lg *= 1. + spread * (.20 * q - .10); put(u, .02, lg * J_(.035 + .03 * spread), (.44 - .10 * q) * (1. - .36 * spread) * zs * J_(.06), (-.30 - .016 * i) * zs, .05 + .05 * q, .8, math.radians(r_.uniform(-1.5, 1.5)), -.14, .62 + .1 * q, -.05 - .06 * q)
    for (n, share, wd, h, gold, jl, ja, back) in ((24, .50, .34, -.05, .40, .12, 4, .02), (30, .30, .25, .02, .22, .16, 6, .0), (40, .21, .18, .070, .10, .2, 8, -.02), (48, .155, .14, .105, .05, .25, 10, -.06), (54, .12, .115, .12, .0, .25, 12, -.13), (58, .10, .10, .09, .0, .25, 14, -.19))[:coverts]:
        for i in range(n):
            u = (i + .5 + r_.uniform(-.3, .3)) / n; full = reach[0] + (reach[1] - reach[0]) * min(1., u / W * .8); taper = 1. if u < .8 else 1. - .45 * (u - .8) / .2
            put(u, zs * back * (1.4 if u < W else 1.) + zs * r_.uniform(-.03, .03), full * share * taper * J_(jl), zs * wd * (1. if u < .85 else .8) * J_(.14), zs * (h - .001 * i + r_.uniform(-.008, .008)), .14 + .1 * r_.random(), gold, math.radians(r_.uniform(-ja, ja)), r_.uniform(-.14, .02), .55 + .2 * r_.random())
    for i in range(tuft):                                                                  # the shoulder: loose feathers closing the wing over what it grows from
        q = r_.random(); a = math.radians(fan[0] - 75 + 95 * r_.random()); d = Vector((math.sin(a), math.cos(a))); p = Rt + arm(.10 * r_.random()) + Vector((r_.uniform(-.22, .10), r_.uniform(-.10, .16))) * (reach[0] / 1.4); lg = reach[0] * (.62 - .42 * q) * J_(.15); plume(bm, uvl, fel, (side * p.x, p.y), (side * d.x, d.y), lg, lg * (.30 + .30 * q), hy(.03) + .02 + .16 * q, .22, r_.uniform(-.06, .06) * side, r_.uniform(-.1, .1), r_, side, .25 * (1 - q), r_.uniform(.93, 1.04), .6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new("wing"); bm.to_mesh(me); bm.free(); me.materials.append(mat); o = bpy.data.objects.new("wing", me); sc.collection.objects.link(o); return o
