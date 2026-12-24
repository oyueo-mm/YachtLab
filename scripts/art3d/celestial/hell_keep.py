"""Hell, layout C: the black ward of a citadel over the sea of lava, looked down on at a slant. The floor runs to the far end of the picture, where a gate of fire throws its red light over it; curtain walls, towers and chains stand in the outer fifths (wide tray) or below the rim (large window). On a phone the floor is one round altar of basalt with nothing round it but the melt.
Run: python hell_keep.py <out.png> <pc|phone|mid> <px_w> <px_h> [samples] for one finished picture, or <out> without .png for the board's passes. mid: a large window's tray, laid out like the phone's."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit_hell import *
from gothic import drum, keep_mats
out, KIND, PW, PH_ = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); samples = int(sys.argv[5]) if len(sys.argv) > 5 else 16
PHONE = KIND != "pc"; ALTAR = KIND == "phone"; TH = 380 / 58 if KIND == "phone" else 650 / 112 if PHONE else 300 / 52; D = 1 + TH / 2 / math.tan(math.radians(12)); TILT = math.radians(float(os.environ.get("TILT", 23)))
HX = 7. if PHONE else 5.65; ZR = .95; GZ = -4.8; E_ = (0, -1.70) if ALTAR else (0, -1.45) if PHONE else (0, -.8); ER = 1.85 if PHONE else 1.95; rnd.seed(7)
block = marble("keep", (.052, .046, .048), (.030, .026, .029), (.010, .008, .009), .5, .9, .55, .3, 1.)                       # walls and towers: nearly black, so that only the lava's rim light draws them
red = emit("red", (1., .050, .006), 3.0)
# ---- the floor: one great plate of basalt broken again and again, so no two pieces are alike; the heat under it shows through the joints near the ring
ZE = 2.6 if ALTAR else ZR if PHONE else 4.8; sd = 0
def shatter(poly, size, seed, out_):
    """Breaks a convex piece along slanting lines until it is about as large as size says at that place."""
    r_ = random.Random(seed); xs, zs = [p[0] for p in poly], [p[1] for p in poly]; w, d = max(xs) - min(xs), max(zs) - min(zs); cx, cz = sum(xs) / len(xs), sum(zs) / len(zs); s_ = size(cx, cz) * r_.choice((.62, .85, 1.1, 1.5))
    if max(w, d) < s_ or len(poly) < 3: out_.append(poly); return
    a = (0 if w > d else math.pi / 2) + r_.uniform(-.42, .42); nx, nz = math.cos(a), math.sin(a); c = nx * (min(xs) + w * r_.uniform(.34, .66)) + nz * (min(zs) + d * r_.uniform(.34, .66)); g = .011
    for q in ((nx, nz, c - g), (-nx, -nz, -c - g)):
        p = clip(poly, [q])
        if len(p) > 2: shatter(p, size, r_.random(), out_)
pieces = []; shatter([(-HX, GZ - 1.5), (HX, GZ - 1.5), (HX, ZE), (-HX, ZE)], lambda x, z: 1.25 + .22 * abs(math.hypot(x - E_[0], z - E_[1]) - ER), 19, pieces)
def split(poly):
    """Real cracks wander and change width: every edge is bent by one field of noise, the same for both stones beside it, and drawn back by another."""
    out_ = []; n = len(poly); cx, cz = sum(p[0] for p in poly) / n, sum(p[1] for p in poly) / n
    for i in range(n):
        a, b = Vector(poly[i]), Vector(poly[(i + 1) % n]); m = max(1, int((b - a).length / .13))
        for k in range(m):
            p = a.lerp(b, k / m); q = Vector((p.x, p.y, 0)); f = noise.noise_vector(q * 1.7 + Vector((3, 7, 1))) * .085 + noise.noise_vector(q * 5.5) * .032; w = max(0., noise.noise(q * 1.1 + Vector((9, 2, 5))) + .12) * .055; d = Vector((cx, cz)) - p; d = d / max(.05, d.length); out_.append((p.x + f.x + d.x * w, p.y + f.y + d.y * w))
    return out_
if ALTAR:                                                                                 # a phone has no ward but one thick round altar, afloat over the melt, so wide that the dice never meet its kerb
    AC, AR, KB = (0, -4.9), 6.95, .55; circle = [(math.cos(a), math.sin(a), AR - KB - .02 + math.cos(a) * AC[0] + math.sin(a) * AC[1]) for a in (k / 120 * math.tau for k in range(120))]; pieces = [q for q in (clip(p, circle) for p in pieces) if len(q) > 2]
for p in pieces: sd += 1; slab(split(p), -.6, rnd.uniform(-.016, .008), stone, .014, sd, .006)
bed = bpy.data.materials.new("bed"); bed.use_nodes = True; nt = bed.node_tree; b = nt.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (0, 0, 0, 1); b.inputs["Emission Color"].default_value = (1., .07, .008, 1); g = N(nt, "ShaderNodeNewGeometry"); ds = N(nt, "ShaderNodeVectorMath", _operation="DISTANCE"); ds.inputs[1].default_value = V(E_[0], -.05, E_[1]); nt.links.new(g.outputs["Position"], ds.inputs[0]); no = N(nt, "ShaderNodeTexNoise", Scale=.75, Detail=3.); nt.links.new(g.outputs["Position"], no.inputs["Vector"]); ad = N(nt, "ShaderNodeMath", _operation="MULTIPLY_ADD"); nt.links.new(no.outputs["Fac"], ad.inputs[0]); ad.inputs[1].default_value = -3.4; nt.links.new(ds.outputs["Value"], ad.inputs[2])
mr = N(nt, "ShaderNodeMapRange", From_Min=ER - 1.2, From_Max=ER + .5, To_Min=4., To_Max=0.); mr.interpolation_type = "SMOOTHSTEP"; nt.links.new(ad.outputs[0], mr.inputs["Value"]); nt.links.new(mr.outputs["Result"], b.inputs["Emission Strength"])
if ALTAR: bed["glow"] = (1., .07, .008); fz = N(nt, "ShaderNodeMapRange", From_Min=ER + .95, From_Max=ER + .40); nt.links.new(ds.outputs["Value"], fz.inputs["Value"]); mu = N(nt, "ShaderNodeMath", _operation="MULTIPLY"); nt.links.new(fz.outputs["Result"], mu.inputs[0]); nt.links.new(mr.outputs["Result"], mu.inputs[1]); nt.links.new(mu.outputs[0], b.inputs["Emission Strength"])      # the heat in the joints dies away before the kerb
if ALTAR: slab([(AC[0] + math.cos(k / 96 * math.tau) * (AR - .3), AC[1] + math.sin(k / 96 * math.tau) * (AR - .3)) for k in range(96)], -.35, -.05, bed, 0)
else: box(bed, (HX * 2 - .3, .3, ZE - GZ + 1.2), (0, -.20, (ZE + GZ) / 2 - .7), bevel=0)
# ---- the ring: one deep band of red heat between two kerbs of hewn stone
def ring(r0, r1, y, mat, lo=.06, n=220): return turned(mat, [(r1, y - lo), (r1, y), (r0, y), (r0, y - lo)], (E_[0], 0, E_[1]), n, seed=.4)
ring(ER - .17, ER + .17, .012, red)
for (r0, r1, n) in ((ER + .17, ER + .42, 26), (ER - .38, ER - .17, 20)):
    off = rnd.random()
    for k in range(n):
        A = [(k + off + t * .96 / 5) / n * math.tau for t in range(6)]; sd += 1; slab([(E_[0] + math.cos(a) * r0, E_[1] + math.sin(a) * r0) for a in A] + [(E_[0] + math.cos(a) * r1, E_[1] + math.sin(a) * r1) for a in reversed(A)], -.2, .035 + rnd.uniform(-.012, .012), stone, .02, sd, .01)
# ---- walls and towers
def wall(p0, p1, top=.62, thick=.62, deep=9., seed=1, tooth=1.):
    """A curtain wall of coursed stone with battlements no two of which are alike, some of them broken. tooth: how broad they and the gaps are."""
    ragged = deep < 3; r_ = random.Random(seed); a, b = Vector(p0), Vector(p1); d = b - a; L = d.length; u = d / L; nn = Vector((-u.y, u.x)); ry = -math.atan2(d.y, d.x); at = lambda t, o, y: ((a + u * t + nn * o).x, y, (a + u * t + nn * o).y)
    box(block, (L, deep + top - .12, thick - .10), at(L / 2, 0, (top - .12 - deep) / 2), (0, ry, 0), .02, seed=L)
    t = 0
    while t < L:                                                                          # the walk along the top, slab by slab
        w = min(L - t, r_.uniform(.4, .75)); box(stone, (w - .014, .10, thick - .26), at(t + w / 2, 0, top - .10 + r_.uniform(-.01, .01)), (0, ry, 0), .015, seed=r_.random()); t += w
    for s in (-1, 1):
        for c in range(12 if ragged else 9):                                                                # faces, course by course; a wall that ends in view loses stones toward its foot, and a few stand proud to catch the glow
            t = -r_.uniform(0, .3); y = top - .02 - c * .24
            while t < L:
                w = r_.uniform(.30, .58); t0, t1 = max(0, t), min(L, t + w); t += w
                if ragged and -y + .24 > 1.22 + 1.5 * max(0., noise.noise(Vector((a.x + u.x * (t0 + t1) / 2, seed * 3.1, 4.)) * 1.15) + .22) + r_.uniform(-.12, .12): continue
                o_ = r_.uniform(.03, .075) if ragged and r_.random() < .16 else r_.uniform(-.012, .012)
                if t1 - t0 > .05: box(block, (t1 - t0 - .012, .228, .12), at((t0 + t1) / 2, s * (thick / 2 - .05 + o_), y - .12), (0, ry, 0), .014, seed=r_.random())
        t = r_.uniform(.02, .15)
        while t < L - .2:
            w = r_.uniform(.26, .46) * tooth; h = r_.uniform(.26, .42) * (.45 if r_.random() < .14 else 1.); box(block, (w, h, .15), at(t + w / 2, s * (thick / 2 - .06), top + h / 2 - .02), (r_.uniform(-.02, .02), ry, r_.uniform(-.03, .03)), .022, seed=r_.random())
            if h > .25: box(stone, (w + .05, .06, .21), at(t + w / 2, s * (thick / 2 - .06), top + h), (0, ry, 0), .015, seed=r_.random())
            t += w + r_.uniform(.15, .26) * tooth
mats = keep_mats()
def course(r0, r1, y0, y1, n, mat, seed, bevel=.03):
    """A round course of hewn stones, no two of one width."""
    r_ = random.Random(seed); w = [r_.uniform(.7, 1.35) for _ in range(n)]; t = 0; k_ = math.tau / sum(w); out_ = []
    for q in w:
        a0, a1 = t * k_, (t + q) * k_ - .014 / r1; t += q; m = 9; arc = lambda r, up: [(AC[0] + math.cos(a) * r, AC[1] + math.sin(a) * r) for a in ((a0 + (a1 - a0) * (j if up else m - j) / m) for j in range(m + 1))]
        o = r1 + r_.uniform(-.014, .014); outer = arc(o, True)
        out_.append(slab(outer + arc(r0, False), y0, y1 + r_.uniform(-.012, .012), mat, bevel, r_.random(), .004))
    return out_
if ALTAR:
    kerb = marble("kerb", (.165, .158, .165), (.100, .097, .104), (.03, .028, .032), .6, .6, .42, .30, .9); under = course(AR - KB, AR, -.60, .055, 46, kerb, 5, .035) + course(AR - 1., AR - .09, -1.95, -.62, 36, block, 9); e0 = set(sc.objects) - set(under)
elif PHONE:
    K = 1.42 if KIND == "mid" else 1.
    wall((-1.95 * K, ZR + .24), (1.5 * K, ZR + .24), .22, .52, 1.16, 3, 1.5); wall((1.5 * K, ZR + .24), (4.8, ZR + .62), .22, .52, 1.16, 4, 1.5); wall((-5., ZR + .55), (-1.95 * K, ZR + .24), .22, .52, 1.16, 5, 1.5)
    e0 = set(sc.objects)
    drum(-1.62 * K, ZR + 1.34, .72, -9., -1.0, 1.0, 3, mats, n=32); drum(2.02 * K, ZR + 1.62, .58, -9., -2.5, -.75, 5, mats, n=32, sides=8, a0=.2, merlons=8)
    chain((-1.05 * K, -1.5, ZR + 1.45), (1.62 * K, -2.9, ZR + 1.7), .55, 40 if K == 1. else 54, .066)
else:
    wall((HX + .30, -6), (HX + .30, 6), .34, .52, 9., 3); wall((-HX - .30, -6), (-HX - .30, 6), .34, .52, 9., 8)
    e0 = set(sc.objects)
    drum(HX + 1.86, -.20, 1.08, -9., .62, 3.1, 3, mats, n=44); drum(-HX - 1.88, 1.0, 1.02, -9., .40, 2.6, 7, mats, n=40, sides=8, a0=.2, merlons=8)      # one tower a side, each with its own shape and height
LY = -8.; edge = set(sc.objects) - e0
sea = lava(LY, .24, 260, 1.5, (.05, .40))
def opening(x, z):
    """The ring's own light on the stones: strongest beside the ring, dying away evenly with distance."""
    import numpy as np
    r_ = np.abs(np.hypot(x, z - E_[1]) - ER); return np.exp(-r_ / .95) * .95 + .03
al = projector((0, 11., E_[1] - 2.), (0, 0, E_[1]), 75, opening, (1., .10, .018), float(os.environ.get("GATE", 15000 if PHONE else 24000)))
lb = bpy.data.lights.new("heat", "AREA"); lb.size = 44; lb.energy = 3000; lb.color = (1., .14, .02); lo = bpy.data.objects.new("heat", lb); sc.collection.objects.link(lo); lo.location = V(0, LY + .4, 0); lo.rotation_euler = (math.pi, 0, 0)
rim = []                                                                                  # the glow of the melt climbs the towers' outer edges
for (px, pz, e, s_) in (((9, 2.6, 1500, 4), (-8.5, 2.2, 1500, 4)) if PHONE else ((HX + 11, 6, 9000, 6), (HX + 9, -9, 4500, 6), (-HX - 11, 8, 9000, 6), (-HX - 9, -8, 4500, 6))):
    l = bpy.data.lights.new("rim", "AREA"); l.size = s_; l.energy = e; l.color = (1., .14, .02); o = bpy.data.objects.new("rim", l); sc.collection.objects.link(o); o.location = V(px, LY + 1, pz); o.rotation_euler = (V((HX + 2 if px > 0 else -HX - 2) if not PHONE else math.copysign(2, px), -1.5, 0 if not PHONE else 2.4) - V(px, LY + 1, pz)).to_track_quat("-Z", "Y").to_euler(); rim.append(l)
if ALTAR:                                                                                 # the melt lights the altar's flank from below
    c = bpy.data.collections.new("flank"); [c.objects.link(q) for q in under]
    for (px, pz, e) in ((-4.5, 3.6, 260), (0., 5.6, 320), (4.5, 3.6, 260)):
        l = bpy.data.lights.new("foot", "AREA"); l.size = 3; l.energy = e; o = bpy.data.objects.new("foot", l); sc.collection.objects.link(o); o.location = V(px, LY + 1.5, pz); o.rotation_euler = (V(px * .5, -2., 1.4) - V(px, LY + 1.5, pz)).to_track_quat("-Z", "Y").to_euler(); o.light_linking.receiver_collection = c; rim.append(l)
elif PHONE:                                                                                 # the glow from the front must not print the towers' shadows on the wall behind them
    walls = bpy.data.collections.new("walls")
    for o in sc.objects:
        if o.type == "MESH" and o not in edge and o is not sea: walls.objects.link(o)
    for o in sc.objects:
        if o.name.startswith(("rim", "heat")): o.light_linking.blocker_collection = walls
    foot = bpy.data.lights.new("foot", "AREA"); foot.shape = "RECTANGLE"; foot.size = 11; foot.size_y = .25; foot.energy = float(os.environ.get("FOOT", 55)); foot.color = (1., .17, .02); rim.append(foot)       # the melt right under the wall: its foot burns orange, its crown stays black
    o = bpy.data.objects.new("foot", foot); sc.collection.objects.link(o); o.location = V(0, -1.95, ZR + .86); o.rotation_euler = (V(0, -1.2, ZR + .5) - V(0, -1.95, ZR + .86)).to_track_quat("-Z", "Y").to_euler(); o.light_linking.receiver_collection = walls; o.light_linking.blocker_collection = walls
camera((0, D * math.cos(TILT), D * math.sin(TILT)), (0, 0, 0), 24); setup(PW, PH_, samples, (.50, .44, .72), .17); sunlight((-.50, .72, -.46), (1., .74, .66), 2.5, .03)
fill = sunlight((.30 if PHONE else .12, .50, .85), (.80, .74, 1.), 1.1, .3); fo = next(o for o in sc.objects if o.data == fill); cl = bpy.data.collections.new("keeps"); fo.light_linking.receiver_collection = cl      # a cool light for the towers alone, so their masonry reads against the melt while the floor keeps its dark
for o in list(sc.objects):
    if o.name.startswith("keep"): cl.objects.link(o)
if os.environ.get("DRAFT"): draft(edge, os.environ["DRAFT"])
print("objects", len(sc.objects))
if out.endswith(".png"): render(out)
else: passes(out, {"gate": [al], "heat": [lb, *rim, sea, red, ember, window, bed]}, [sea], near=-.07 if ALTAR else -.3, far=-9.)
