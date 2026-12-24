"""Heaven, layout C: the court of a temple in the sky, looked down on at a slight slant. Colonnades and two colossal wings embrace it, and from the foot of a gate at the far end a broad golden light pours over the marble.
The middle of the picture, where dice come to rest, is nothing but flat floor; everything tall stands in the outer fifths (wide tray) or below the rim (tall tray).
Run: python heaven_court.py <out.png> <pc|phone|mid> <px_w> <px_h> [samples] for one finished picture, or <out> without .png for the board's passes. mid: a large window's tray, laid out like the phone's."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from wing import plume_mat
from angel import angel
out, KIND, PW, PH_ = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); samples = int(sys.argv[5]) if len(sys.argv) > 5 else 16
PHONE = KIND != "pc"; TH = 380 / 58 if KIND == "phone" else 650 / 112 if PHONE else 300 / 52; D = 1 + TH / 2 / math.tan(math.radians(12)); TILT = math.radians(float(os.environ.get("TILT", 18)))
floor_m = marble("floor", (.72, .60, .46), (.55, .45, .36), (.33, .24, .17), .42, .45, .2, .16); white = marble("white", (.90, .85, .77), (.76, .70, .64), (.52, .43, .36), .3, .5, .35, .06); dark = marble("dark", (.50, .36, .27), (.38, .27, .20), (.60, .44, .24), .5, .6, .25, .1)
pale = marble("pale", (.76, .62, .44), (.64, .50, .35), (.44, .31, .19), .5, .4, .2, .08); gold = plain("gold", (.88, .47, .125), .36, .5); leaf = marble("leaf", (.36, .38, .13), (.22, .26, .08), (.12, .15, .05), .3, 1.2, .9, .15, 1.); tree = marble("tree", (.17, .22, .09), (.09, .13, .05), (.05, .07, .03), .3, 2., .9, .2, 1.); cliff = marble("cliff", (.62, .55, .50), (.42, .37, .38), (.26, .22, .26), .4, .5, .8, .2, .9); fe = plume_mat(); hair = marble("hair", (.66, .43, .18), (.46, .27, .10), (.26, .14, .05), .3, 1.2, .5, .1); robe = marble("robe", (.93, .87, .77), (.82, .74, .64), (.62, .50, .38), .2, .5, .45, .05)
HX = 5.45; RC, CZ = 10., -9.15; GZ = -4.6; ZB = 5.; E_ = (0, -1.35) if PHONE else (0, -.75); ER = 1.75 if PHONE else 1.9      # the court: half width (wide tray) / rim circle (tall tray); gate line; the sun emblem
PL = [(math.cos(a), math.sin(a), RC + CZ * math.sin(a)) for a in [math.radians(60 + 60 * k / 24) for k in range(25)]] if PHONE else [(1, 0, HX), (-1, 0, HX)]
rnd.seed(11)
# ---- paving: great slabs in rings round the sun, cut by the rim
rr = ER + .40; sd = 0
for q, w in enumerate((.95, 1.25, .34, 1.35, 1.45, .34, 1.5, 1.6, 1.6)):
    band = w < .5; n = max(10, round(math.tau * (rr + w / 2) / (2.05 if not band else 1.1))); off = rnd.random()
    for k in range(n):
        g = .008; a0, a1 = (k + off) / n * math.tau + g / rr, (k + 1 + off) / n * math.tau - g / rr; m_ = max(3, int((a1 - a0) * rr / .12)); A = [a0 + (a1 - a0) * t / m_ for t in range(m_ + 1)]
        P = [(E_[0] + math.cos(a) * (rr + g), E_[1] + math.sin(a) * (rr + g)) for a in A] + [(E_[0] + math.cos(a) * (rr + w - g), E_[1] + math.sin(a) * (rr + w - g)) for a in reversed(A)]
        if min(abs(p[0]) for p in P) > 6 or min(p[1] for p in P) > ZB or max(p[1] for p in P) < -5.5: continue
        sd += 1; slab(clip(P, PL), -.5, rnd.uniform(-.004, .002), dark if band else floor_m, .008, sd, .001)
    rr += w
mortar = plain("mortar", (.34, .26, .19))
if PHONE: turned(mortar, [(RC - .06, -.6), (RC - .06, -.012), (.01, -.012)], (0, 0, CZ), 256)
else: box(mortar, (HX * 2, .2, ZB - GZ + 1), (0, -.112, (ZB + GZ) / 2), bevel=0)
def disc(r0, r1, y, mat, n=192): return turned(mat, [(r1, y - .05), (r1, y), (r0, y)] + ([(r0, y - .05)] if r0 > .01 else []), (E_[0], 0, E_[1]), n, seed=.3)
disc(ER, ER + .34, .010, dark); disc(ER + .34, ER + .39, .016, gold); disc(ER - .05, ER, .016, gold); disc(.001, ER - .05, .007, pale); disc(ER - .22, ER - .195, .014, gold); disc(.46, .50, .016, gold)
def ray(a, l0, l1, w, y, lift):
    """One ray of the sun: a blade of gold with a raised spine, so light breaks along it."""
    c, s = math.cos(a), math.sin(a); at = lambda l, u, y_: V(E_[0] + c * l - s * u, y_, E_[1] + s * l + c * u); bm = bmesh.new(); A, B, C, Q, M = [bm.verts.new(p) for p in (at(l0, -w, y), at(l1, 0, y), at(l0, w, y), at(l0 - .02, 0, y + lift), at(l0 + (l1 - l0) * .5, 0, y + lift * .75))]
    for f in ((A, M, Q), (A, B, M), (B, C, M), (C, Q, M)): bm.faces.new(f)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(bm, gold, "ray", 0)
for q in range(32): ray(q / 32 * math.tau, .56, (ER - .22) * (.96 if q % 4 == 0 else .82 if q % 2 == 0 else .62), .085 if q % 2 == 0 else .05, .008, .035 if q % 2 == 0 else .022)
turned(gold, [(.42, .0), (.41, .016), (.37, .020), (.35, .012), (.33, .014), (.30, .030), (.20, .046), (.10, .054), (.001, .056)], (E_[0], 0, E_[1]), 96)
# ---- rim and colonnade
def rail(pts, y=0., post=5):
    """A balustrade along a line: turned balusters, a broad handrail, a post with a gold cap here and there."""
    for k, (x, z, a) in enumerate(pts):
        if k % post == 0: box(white, (.26, .62, .26), (x, y + .31, z), (0, a, 0), .02); box(white, (.32, .06, .32), (x, y + .64, z), (0, a, 0), .015); turned(gold, [(.12, .0), (.12, .02), (.07, .05), (.03, .075), (.001, .08)], (x, y + .67, z), 24)
        else: o = copy(baluster, (x, y, z), a)
    for (a_, b_) in zip(pts[:-1], pts[1:]): d = math.hypot(b_[0] - a_[0], b_[1] - a_[1]); box(white, (d + .02, .09, .20), ((a_[0] + b_[0]) / 2, y + .53, (a_[1] + b_[1]) / 2), (0, -math.atan2(b_[1] - a_[1], b_[0] - a_[0]), 0), .015, seed=k)
baluster = turned(white, [(.075, 0), (.075, .05), (.035, .08), (.075, .20), (.05, .32), (.03, .40), (.06, .46), (.06, .49)], n=16); baluster.location = V(0, -300, 0)
if not PHONE:
    for s in (-1, 1):
        box(dark, (.34, .02, 14), (s * (HX - .62), .0, 1), bevel=0)
        for x_ in (-.19, .19): box(gold, (.03, .028, 14), (s * (HX - .62) + x_, .0, 1), bevel=0)
        for k in range(15): o = box(gold, (.13, .026, .13), (s * (HX - .62), .0, -4.6 + k * .62), (0, math.pi / 4, 0), 0)
        box(gold, (.06, .03, 14), (s * (HX - .16), .0, 1), bevel=0); box(white, (.30, .7, 14), (s * (HX + .10), -.26, 1), bevel=.03); box(white, (.42, .5, 14), (s * (HX + .42), -.46, 1), bevel=.03); box(white, (.36, 7., 14), (s * (HX + .34), -4.1, 1), bevel=.03)
        rail([(s * (HX + .40), -4.2 + .245 * q, math.pi / 2) for q in range(37)], -.20)
    e0 = set(sc.objects); G_ = lambda k, J, fan, reach: (tuple((x * k, z * k) for (x, z) in J), fan, tuple(q * k for q in reach))
    angel((-7.46, .85, .42), -.10, .71, 3, (white, robe, fe, gold, hair), (G_(1.20, ((.32, -.60), (.72, -1.24), (1.16, -1.62)), (28, 86), (.62, 1.45)), G_(1.28, ((.24, -.70), (.48, -1.42), (.80, -1.96)), (20, 68), (.60, 1.40))), "trumpet", .14)
    angel((7.52, .95, .26), .14, .74, 5, (white, robe, fe, gold, hair), (G_(1.20, ((.32, -.56), (.76, -1.12), (1.24, -1.40)), (20, 70), (.62, 1.45)), G_(1.24, ((.28, -.66), (.60, -1.34), (1.00, -1.80)), (30, 90), (.60, 1.40))), "palm", -.18)
else:
    turned(white, [(RC - .12, -.1), (RC - .12, .05), (RC + .02, .07), (RC + .16, .07), (RC + .18, .13), (RC + .40, .13), (RC + .44, .06), (RC + .44, -.16), (RC + .38, -.22), (RC + .38, -.62), (RC + .44, -.68), (RC + .44, -.80), (RC + .30, -1.0), (RC - .1, -1.4), (RC - 1.4, -1.9)], (0, 0, CZ), 512); turned(gold, [(RC + .06, .06), (RC + .06, .085), (RC + .12, .085), (RC + .12, .06)], (0, 0, CZ), 512); turned(gold, [(RC + .43, -.69), (RC + .465, -.72), (RC + .465, -.77), (RC + .43, -.80)], (0, 0, CZ), 512)
    for k_ in range(-34, 35): a_ = math.pi / 2 + k_ * .0125; box(white, (.055, .32, .07), (math.cos(a_) * (RC + .40), -.42, CZ + math.sin(a_) * (RC + .40)), (0, math.pi / 2 - a_, 0), .008)
    e0 = set(sc.objects); G_ = lambda k, J, fan, reach: (tuple((x * k, z * k) for (x, z) in J), fan, tuple(q * k for q in reach)); k_ = 1.24 if KIND == "phone" else 1.3
    angel((0, .75, 2.16 if KIND == "phone" else 1.96), .10, .76 if KIND == "phone" else .69, 3, (white, robe, fe, gold, hair), (G_(k_, ((.38, -.42), (.95, -.78), (1.56, -.88)), (18, 68), (.64, 1.50)), G_(k_, ((.36, -.50), (.88, -.98), (1.44, -1.24)), (20, 76), (.64, 1.50))), "open", .16)
edge = set(sc.objects) - e0
# ---- far below
n0 = len(sc.objects); cloud_sea(-26, -34, 34, -28, 14, .075, 1.25, .46, 4, (.80, .62, .52)); backdrop(-90, (.15, .15, .36), (.82, .46, .28), .03); under = list(sc.objects[n0:])
# ---- light: a low warm sun behind the gate, the gate's own glow, violet sky in the shade
def opening(x, z):
    """The gate's outline as it falls on the floor: a round door between two spread wings."""
    import numpy as np
    x = np.abs(x); z = z - E_[1]; sm = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1)); m = 1 - sm(ER + .05, ER + 1.25, np.hypot(x, z)); w_ = np.zeros_like(x)
    for q in range(11):
        t = q / 10; px, pz = ER + .55 + 2.3 * t, -.55 - .75 * math.sin(math.pi * t * .8); an = math.radians(8 + 62 * t); L = 1.5 + .7 * t; dx, dz = math.sin(an), math.cos(an); u = (x - px) * dx + (z - pz) * dz; v = np.abs(-(x - px) * dz + (z - pz) * dx); hw = .155 * np.clip(1.15 - (np.clip(u / L, 0, 1)) ** 3, 0, 1); w_ = np.maximum(w_, (1 - sm(.0, .07, v - hw)) * sm(-.35, .1, u) * (1 - sm(L - .25, L, u)))
    return np.maximum(m, w_ * .85) + .16
al = projector((0, 9.5, -13.), (0, 0, E_[1] + .3), 60, opening, (1., .62, .22), float(os.environ.get("GATE", 17500)))
camera((0, D * math.cos(TILT), D * math.sin(TILT)), (0, 0, 0), 24); setup(PW, PH_, samples, (.58, .55, 1.), .46); sunlight((-.24, .74, -.62), (1., .65, .31), 3.1, .02); sunlight((.45, .60, .66), (1., .62, .44), .45, .3)
al_ = bpy.data.collections.new("angels")                                                   # a low sun behind the angels alone: gold along the upper edges of wings, shoulders and hair
for o in edge:
    if o.type == "MESH": al_.objects.link(o)
for (to, col, en) in (((.10, .30, -1.), (1., .60, .20), 2.6), ((-.3, 1., .25), (1., .88, .70), .9)): q = sunlight(to, col, en, .05); next(o for o in sc.objects if o.data == q).light_linking.receiver_collection = al_
if os.environ.get("DRAFT"): draft(edge, os.environ["DRAFT"])
print("objects", len(sc.objects))
if out.endswith(".png"): render(out)
else: figure(out + "_angel.png", edge); passes(out, {"gate": [al]}, under, -.3, -16.)
