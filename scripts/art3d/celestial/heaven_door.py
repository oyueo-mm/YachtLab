"""Heaven, second candidate: the gate itself is the floor. A round double door lies open to the sky, light standing in the seam between its leaves and round its frame, and two great wings spread from its hinges over the clouds.
Run: python heaven_door.py <out.png> <pc|phone|mid> <px_w> <px_h> [samples]; DRAFT=shape|clay for choosing the layout."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from wing import plume, plume_mat, wing
out, KIND, PW, PH_ = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); samples = int(sys.argv[5]) if len(sys.argv) > 5 else 16
PHONE = KIND != "pc"; TH = 380 / 58 if KIND == "phone" else 650 / 112 if PHONE else 300 / 52; D = 1 + TH / 2 / math.tan(math.radians(12)); TILT = math.radians(float(os.environ.get("TILT", 18)))
white = marble("white", (.93, .89, .82), (.86, .81, .73), (.60, .54, .45), .30, .5, .24, .05, .03); pale = marble("pale", (.86, .80, .70), (.79, .725, .62), (.47, .42, .34), .42, .42, .22, .05, .03); rose = marble("rose", (.71, .61, .48), (.64, .54, .41), (.80, .68, .48), .35, .6, .22, .06, .03)
def true_gold():
    """Worn, polished gold: nearly a mirror, so its look comes from what it reflects (sky_in_gold)."""
    m, nt, b = nodes("gold"); b.inputs["Base Color"].default_value = (.98, .64, .25, 1); b.inputs["Metallic"].default_value = 1.; g = N(nt, "ShaderNodeNewGeometry"); n = N(nt, "ShaderNodeTexNoise", Scale=5., Detail=4.); nt.links.new(g.outputs["Position"], n.inputs["Vector"])
    r = N(nt, "ShaderNodeMapRange", From_Min=.3, From_Max=.7, To_Min=.14, To_Max=.30); nt.links.new(n.outputs["Fac"], r.inputs["Value"]); nt.links.new(r.outputs["Result"], b.inputs["Roughness"]); bp = N(nt, "ShaderNodeBump", Strength=.05, Distance=.05); nt.links.new(n.outputs["Fac"], bp.inputs["Height"]); nt.links.new(bp.outputs["Normal"], b.inputs["Normal"]); return m
gold = true_gold(); groove = plain("groove", (.13, .075, .04), .9); fe = plume_mat(); glow = emit("glow", (1., .62, .22), 3.)
# The door. CZ: the middle of its sun; R: from there down to its lower rim; RO: the radius of the rim. In a tall tray the rim is far wider than the sun's own circle, so the dice have flat stone
# from side to side: the rings then open step by step from circles round the sun to the wide arc of the rim, all touching what a circle of that size would touch below. K: the size of its mouldings
R, CZ, RO = {"pc": (5.35, -.35, 5.35), "mid": (3.30, -1.74, 9.), "phone": (3.77, -1.97, 4.7)}[KIND]; K = .69 if PHONE else 1.; CO = CZ + R - RO; M0, M1 = (.27, .345) if PHONE else (.20, .27)
rho = lambda r: r + (RO - R) * (min(r, R) / R) ** 3                                            # the radius of the ring that lies r below the sun's middle
WINGS = KIND != "phone"                                                                     # on a phone the door fills the tray from side to side and spread wings would be cut off, so there it goes without
SEAM = .08 if WINGS else .10; rnd.seed(5); sd = 0
turned(glow, [(RO + .03, -.16), (.001, -.16)], (0, 0, CO), 256)                              # the light behind the door: it stands in the seam and round the leaves
turned(glow, [(RO + .036, .010), (RO - (.088 if PHONE else .058), .004)], (0, 0, CO), 256)                         # round the rim it stands higher, or the walls of the narrow gap would hide it from a camera off to the side
def P(r, a): q = rho(r); return (math.cos(a) * q, CZ + r - q + math.sin(a) * q)
def leaf_stone(r0, r1, a0, a1, mat, y=0., gap=.007, bevel=.012, set_=.026 * K):
    """One stone of a leaf: a piece of a ring, cut back along the seam (the line x = 0)."""
    global sd
    m_ = max(3, int((a1 - a0) * rho(r1) / .10)); A = [a0 + (a1 - a0) * t / m_ for t in range(m_ + 1)]; g = gap / max(.3, (r0 + r1) / 2); poly = [P(r0 + set_, min(max(a, a0 + g), a1 - g)) for a in A] + [P(r1 - set_, min(max(a, a0 + g), a1 - g)) for a in reversed(A)]
    s = 1 if math.cos((a0 + a1) / 2) > 0 else -1; sd += 1; slab(clip(poly, [(-s, 0, -SEAM)]), -.12, y, mat, bevel, sd, .0008)
def band(r0, r1, n, mat, y=0., off=0.):
    """A ring of n stones in each leaf."""
    for h in (-math.pi / 2, math.pi / 2):
        for k in range(n): leaf_stone(r0 * R, r1 * R, h + math.pi * k / n, h + math.pi * (k + 1) / n, mat, y + rnd.uniform(-.002, .002))
def arc(r, w, y, mat=gold):
    """A half-round line of gold along each leaf, set into the joint between two rings and broken at the seam."""
    prof = [(-.5, -.05), (-.5, y * .1), (-.36, y * .72), (-.14, y), (.14, y), (.36, y * .72), (.5, y * .1), (.5, -.05)]
    for h in (-math.pi / 2, math.pi / 2):
        d = (SEAM + .02) / rho(r * R); m_ = 128; bm = bmesh.new(); rows = [[bm.verts.new(V(p[0], y_, p[1])) for (q, y_) in prof for p in (P(r * R + q * w, h + d + (math.pi - 2 * d) * k / m_),)] for k in range(m_ + 1)]
        for A, B in zip(rows[:-1], rows[1:]):
            for k in range(len(prof) - 1): bm.faces.new((A[k], A[k + 1], B[k + 1], B[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); obj(bm, mat, "line", 50)
band(.0, M0, 1, pale); band(M0, M1, 6, rose); band(M1, .60, 6, pale); band(.60, .68, 12, rose); band(.68, .925, 9, pale); band(.925, 1 - .032 / R, 40 if KIND == "mid" else 24, white, .012)
for (r, w) in ((M0, .035), (M1, .035), (.60, .04), (.68, .04), (.925, .05)): arc(r, w * K * 1.15, .024 * K)
arc(1 - .075 * K / R, .055 * K, .050)                                                     # the outermost line of gold, which the mouldings beside the seam run into
def ray(a, r0, r1, w, mat, y=.004, lift=.045):
    """A blade of gold laid into the stone from ring r0 to ring r1, with a low spine."""
    p, q = Vector(P(r0, a)), Vector(P(r1, a)); d = q - p; u = Vector((-d.y, d.x)).normalized(); at = lambda t, k, y_: V(*(lambda o: (o.x, y_, o.y))(p + d * t + u * k)); bm = bmesh.new(); A, B, C, D_, M = [bm.verts.new(v) for v in (at(0, 0, y), at(.22, -w, y), at(1, 0, y), at(.22, w, y), at(.24, 0, y + lift))]
    for f in ((A, M, B), (B, M, C), (C, M, D_), (D_, M, A)): bm.faces.new(f)
    e = .016; k_ = bmesh.new(); k_.faces.new([k_.verts.new(v) for v in (at(-.05, 0, y - .0015), at(.21, -w - e, y - .0015), at(1.04, 0, y - .0015), at(.21, w + e, y - .0015))]); obj(k_, groove, "bed", 0)      # the bed it lies in: a thin dark line all round
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(bm, mat, "ray", 0)
for k in range(24):
    a = math.pi / 2 + (k + .5) / 24 * math.tau; ray(a, (M1 + .015) * R, (.585 if k % 2 else .50) * R, (.085 if k % 2 else .055) * (.8 if PHONE else 1.), gold)
for k in range(48 if WINGS else 12): a = math.pi / 2 + (k + .5) / (48 if WINGS else 12) * math.tau; ray(a, .70 * R, (.90 if k % 2 else .80) * R, .035 * K, gold, lift=.024)
def rail(s, x0, prof, mat):
    """A moulding that runs the whole length of a leaf beside the seam. prof: (distance from x0, height)."""
    L_ = RO - .075 * K; bm = bmesh.new(); A, B = [[bm.verts.new(V(s * (x0 + dx), y, CO + q * math.sqrt(max(0., L_ * L_ - (x0 + dx) ** 2)))) for (dx, y) in prof] for q in (-1, 1)]
    for i in range(len(prof) - 1): bm.faces.new((A[i], A[i + 1], B[i + 1], B[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(bm, mat, "rail", 40)
SW, X0 = (.20 if WINGS else .27) if PHONE else .36, {-1: SEAM + .15, 1: SEAM + .07}                                     # the stile: each leaf is framed on its own, all the way round
rail(-1, SEAM, [(-.01, -.155), (.02, -.15), (.13, -.02), (.15, .02)], rose); rail(-1, SEAM + .13, [(0, -.03), (.0, .035), (.02, .045), (.05, .03), (.05, -.02)], gold)    # the left leaf shows its thickness: its edge slants down into the light
rail(1, SEAM - .03, [(0, -.12), (0, .045), (.02, .07), (.07, .075), (.10, .05), (.10, -.02)], gold)                                                                    # the right leaf stands a little higher, its gold lip over the gap
for s in (-1, 1):
    n_ = int(2 * RO / 1.05); L_ = RO - .07 * K
    for k in range(n_):
        z0, z1 = [CO + L_ * (-1 + 2 * (k + q) / n_) for q in (0, 1)]; sd += 1; x0, x1 = X0[s], X0[s] + SW; pts = [(s * x0, z0 + .006), (s * x1, z0 + .006), (s * x1, z1 - .006), (s * x0, z1 - .006)]; slab(pts if s > 0 else pts[::-1], -.05, .026 + rnd.uniform(-.002, .002), pale, .010, sd, .0006)
    rail(s, X0[s] + SW, [(0, -.02), (0, .035), (.02, .045), (.045, .035), (.045, -.02)], gold)
    # a ring to pull it by: a round plate, a boss and the ring hanging from it
    hx, hz = (.83, CZ + .10) if PHONE else (.98, -.16); hr = (.28 if WINGS else .36) if PHONE else .33; turned(rose, [(hr * 1.02, .0), (hr * 1.0, .03), (hr * .9, .036), (.001, .036)], (s * hx, 0, hz), 64); turned(gold, [(hr * 1.10, .0), (hr * 1.09, .035), (hr * 1.0, .04), (hr * .99, .0)], (s * hx, 0, hz), 64)
    cz = hz + hr * .10; w_ = hr * .13; turned(gold, [(hr * .66 + w_ * math.cos(q / 12 * math.tau), .055 + w_ * math.sin(q / 12 * math.tau)) for q in range(13)], (s * hx, 0, cz), 64); turned(gold, [(hr * .26, .03), (hr * .25, .09), (hr * .15, .14), (.001, .15)], (s * hx, 0, cz - hr * .66), 32)
# the frame: three steps down to the clouds, a gold bead, blocks with a stud on every second one
turned(gold, [(RO + .035, -.2), (RO + .035, .035), (RO + .075, .055), (RO + .115, .035), (RO + .115, -.2)], (0, 0, CO), 256)
NF = {"pc": 60, "phone": 54, "mid": 100}[KIND]
for k in range(NF):
    a0, a1 = [(k + q) / NF * math.tau for q in (.006, .994)]; m_ = 6; A = [a0 + (a1 - a0) * t / m_ for t in range(m_ + 1)]; sd += 1; slab([P(R + .13, a) for a in A] + [P(R + .13 + .42 * K, a) for a in reversed(A)], -.5, .07 + rnd.uniform(-.004, .004), white, .02, sd, .001)
    a = (a0 + a1) / 2; x, z = P(R + .13 + .21 * K, a); off = math.degrees(math.atan2(abs(x), z - CO)); lo, hi = {"pc": (66, 108), "phone": (0, 0), "mid": (0, 23)}[KIND]
    if k % 2 and not lo < off < hi: o = turned(gold, [(.09 * K, 0), (.085 * K, .03), (.045 * K, .06), (.001, .068)], (x, .068, z), 24)
turned(white, [(RO + .1, -.06), (RO + .13 + .42 * K, -.06), (RO + .13 + .46 * K, -.10), (RO + .13 + .46 * K, -.34), (RO + .13 + .60 * K, -.36), (RO + .13 + .60 * K, -.62), (RO + .13 + .50 * K, -.70), (RO + .13 + .50 * K, -2.2), (RO - .6, -4.)], (0, 0, CO), 256); turned(gold, [(RO + .13 + .60 * K, -.44), (RO + .13 + .64 * K, -.46), (RO + .13 + .64 * K, -.52), (RO + .13 + .60 * K, -.54)], (0, 0, CO), 256)
e0 = set(sc.objects)
RF = RO + .13 + .42 * K                                                                      # the outer edge of the frame
def mantle(side, a0, a1, turn, rows, size, seed, y=.10, closed=False):
    """Short feathers that grow over the frame where a wing comes out from under it, so the two are one body. a0 .. a1: the stretch of the rim they cover (degrees from +z toward the outside, seen from the rim's own middle); turn: which way they point at its two ends; rows: (how far in from the edge, length, height); closed: the first end meets the other wing and does not thin out."""
    r_ = random.Random(seed); bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap"); fel = bm.verts.layers.float_vector.new("fe")
    for (inset, lg, h) in rows:
        n = int(math.radians(abs(a1 - a0)) * RF / (lg * .30 * size)) + 2
        for i in range(n):
            q = (i + .5 + r_.uniform(-.3, .3)) / n; swell = math.sin((.5 + .5 * q if closed else q) * math.pi) ** .5 * (min(1., .55 + 1.1 * q) if closed else 1.) if 0 < q < 1 else 0.; a = math.radians(a0 + (a1 - a0) * q); rr = RF - inset * size * (.35 + .65 * swell) - (r_.uniform(.05, .26) * size * swell if inset > .2 and r_.random() < .45 else 0.); d = math.radians(turn[0] + (turn[1] - turn[0]) * q + r_.uniform(-7, 7)); l = lg * size * (.38 + .62 * swell) * r_.uniform(.88, 1.12)
            plume(bm, uvl, fel, (side * math.sin(a) * rr, CO + math.cos(a) * rr), (side * math.sin(d), math.cos(d)), l, l * .42, y + h + r_.uniform(-.004, .004), .16 + .08 * r_.random(), r_.uniform(-.06, .06) * side, r_.uniform(-.1, .1), r_, side, .35 if lg > 1. else .10, r_.uniform(.94, 1.04), .55)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new("mantle"); bm.to_mesh(me); bm.free(); me.materials.append(fe); sc.collection.objects.link(bpy.data.objects.new("mantle", me))
ROWS = ((.02, 1.30, .015), (.10, 1.05, .045), (.18, .84, .075), (.26, .66, .102), (.34, .52, .125))
# where each wing grows and how it opens; the two are not mirror pictures
SIDES = {"mid": {-1: ((1.86, 1.72), ((.95, -.42), (1.85, -.74), (2.70, -.66)), (0, 48), (.10, 3.0)), 1: ((1.94, 1.70), ((.86, -.48), (1.74, -.80), (2.56, -.66)), (-4, 40), (.10, 2.85))}}
for s in (-1, 1) if WINGS else ():
    if PHONE: wing(s, *SIDES[KIND][s], fe, 5 + s, -.06, .42, 0, 13, 5, spread=1.); mantle(s, 9, 22, (24, 34), ROWS, .60, 9 + s)
    else: wing(s, (5.62, 1.12), ((.12, -2.34), (1.43, -2.95), (2.38, -3.47)), (8, 72), (.30, 4.7), fe, 5 + s, -.12, .55, 0, 19); mantle(s, 75, 99, (14, 68), ROWS, 1.0, 9 + s)
edge = set(sc.objects) - e0
# ---- far below: only their light and the colour they throw back
n0 = len(sc.objects); cloud_sea(-26, -34, 34, -28, 14, .075, 1.25, .46, 4, (.80, .62, .52)); backdrop(-90, (.15, .15, .36), (.82, .46, .28), .03); under = list(sc.objects[n0:])
# ---- light: a low warm sun, and the light that breaks out of the seam and the rim
def opening(x, z):
    import numpy as np
    r_ = np.hypot(x, z - CZ); ro = np.hypot(x, z - CO); return np.exp(-np.abs(x) / (.20 * K)) * (ro < RO) * .85 + np.exp(-np.abs(ro - RO) / (.30 * K)) * .55 + np.exp(-r_ / (1.2 * K)) * .25 + .03
al = projector((0, 13., CZ), (0, 0, CZ), 60, opening, (1., .62, .22), float(os.environ.get("GATE", 15000)))
camera((0, D * math.cos(TILT), D * math.sin(TILT)), (0, 0, 0), 24); setup(PW, PH_, samples, (.58, .55, 1.), .46); sunlight((-.24, .74, -.62), (1., .74, .47), 2.75, .02); sunlight((.45, .60, .66), (1., .62, .44), .45, .3)
al_ = bpy.data.collections.new("wings")                                                    # a low sun for the wings alone: gold along their upper edges
for o in edge:
    if o.type == "MESH": al_.objects.link(o)
for (to, col, en) in () if not WINGS else (((.10, .30, -1.), (1., .60, .20), 2.6), ((-.3, 1., .25), (1., .88, .70), .9)): q = sunlight(to, col, en, .05); next(o for o in sc.objects if o.data == q).light_linking.receiver_collection = al_
def sky_in_gold():
    """What polished things see: warm dusk with narrow bright breaks of light and a little blue. Only glossy rays meet it; it goes out with the sky."""
    nt = sc.world.node_tree; L = nt.links.new; bg = nt.nodes["Background"]; base = tuple(bg.inputs["Color"].default_value); lp = N(nt, "ShaderNodeLightPath"); tc = N(nt, "ShaderNodeTexCoord"); mp = N(nt, "ShaderNodeMapping"); mp.inputs["Scale"].default_value = (3.4, 1.5, .6); mp.inputs["Rotation"].default_value = (0, 0, .5); L(tc.outputs["Generated"], mp.inputs[0])
    n = N(nt, "ShaderNodeTexNoise", Scale=2.6, Detail=2., Roughness=.45, Distortion=.6); L(mp.outputs[0], n.inputs["Vector"]); cr = N(nt, "ShaderNodeValToRGB"); L(n.outputs["Fac"], cr.inputs["Fac"]); e = cr.color_ramp.elements
    e[0].position, e[0].color = .34, (.16, .075, .035, 1); e[1].position, e[1].color = 0.67, (6.0, 4.4, 2.7, 1)
    for (q, c) in ((.44, (.42, .24, .12, 1)), (.51, (1.3, .84, .46, 1)), (.575, (2.1, 1.45, .85, 1))): cr.color_ramp.elements.new(q).color = c
    mx = N(nt, "ShaderNodeMix", _data_type="RGBA"); mx.inputs["A"].default_value = base; L(cr.outputs["Color"], mx.inputs["B"]); L(lp.outputs["Is Glossy Ray"], mx.inputs["Factor"]); L(mx.outputs["Result"], bg.inputs["Color"])
sky_in_gold()
if os.environ.get("DRAFT"): draft(edge, os.environ["DRAFT"], under)
print("objects", len(sc.objects))
if out.endswith(".png"): render(out)
else:
    if WINGS: figure(out + "_angel.png", edge, 1.2 if PHONE else 1.)
    passes(out, {"gate": [al, glow]}, under, -.3, -16.)
