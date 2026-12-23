"""A marble angel in flight, made to be known from above: a halo round the head, hair, shoulders, two spread wings, arms and a robe streaming behind. Used by heaven_court.py."""
from kit import *
from wing import wing

def loft(path, mat, name, n=64, seed=None, smooth=50, hem=0.):
    """A skin over rings. path: [(x, y, z, half width, half height, ripple, folds, phase)], from the head end to the feet. hem: how far the last rings wave to and fro across the width."""
    bm = bmesh.new(); R_ = []; P = [Vector(p[:3]) for p in path]
    for i, p in enumerate(path):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); sx = Vector((d.z, 0, -d.x)).normalized() if abs(d.y) < .98 else Vector((1, 0, 0)); up = d.cross(sx).normalized(); up = up if up.y > 0 else -up; row = []
        for k in range(n): a = k / n * math.tau; w = 1 + p[5] * (.65 * math.sin(a * p[6] + p[7]) + .35 * math.sin(a * (p[6] * 1.7 + 1) - p[7] * 1.6)); q = P[i] + sx * (math.cos(a) * p[3] * w) + up * (math.sin(a) * p[4] * w); row.append(bm.verts.new(V(q.x, q.y, q.z + hem * min(1., 1.2 * i / (len(P) - 1)) ** 9 * (math.sin(math.cos(a) * 3.6 + 1.2) + .55 * math.sin(math.cos(a) * 8. + 2.) + .22 * math.sin(math.cos(a) * 17.) - .8 * math.cos(a) * hem * 9.))))
        R_.append(row)
    for a_, b_ in zip(R_[:-1], R_[1:]):
        for k in range(n): bm.faces.new((a_[k], a_[(k + 1) % n], b_[(k + 1) % n], b_[k]))
    bm.faces.new(R_[0]); hem or bm.faces.new(R_[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(bm, mat, name, smooth, seed=seed)
def smooth_path(pts, m=7):
    """Rounds a coarse list of rings into a flowing one (Catmull-Rom on every value)."""
    Q = [pts[0]] + list(pts) + [pts[-1]]; o = []
    for i in range(len(pts) - 1):
        a, b, c, d = Q[i:i + 4]
        for k in range(m): t = k / m; o.append(tuple(.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3) for p, q, r, s in zip(a, b, c, d)))
    return o + [tuple(pts[-1])]
def limb(pts, mat, n=20): return loft(smooth_path([(x, y, z, r, r, 0., 3, 0.) for (x, y, z, r) in pts], 6), mat, "limb", n)
def angel(pos, turn, scale, seed, mats, spread, arms="open", sway=.0, roll=0., pitch=0.):
    """pos: where the shoulders are. turn: about the up axis; at 0 the head points away from the viewer. mats = (skin, robe, feather, gold). spread = (left wing, right wing), each (joints, fan, reach). arms: open | trumpet | palm."""
    skin, robe, fe, gold, hair = mats; P = []; r_ = random.Random(seed)
    P.append(loft(smooth_path([(0, .02, -.26, .08, .08, 0, 5, 0), (0, .02, -.18, .15, .12, .0, 5, 0), (0, .02, -.05, .39, .19, .02, 7, 0), (0, .02, .16, .37, .23, .04, 8, .4), (0, .02, .46, .27, .18, .05, 8, .9), (sway * .12, .0, .72, .36, .21, .08, 9, 1.4), (sway * .35, -.04, 1.15, .43, .23, .12, 9, 2.0), (sway * .70, -.10, 1.65, .47, .22, .16, 9, 2.8), (sway * 1.05, -.15, 2.05, .56, .17, .20, 9, 3.8), (sway * 1.35, -.20, 2.34, .68, .10, .22, 9, 4.4), (sway * 1.75, -.23, 2.62, .80, .045, .20, 9, 5.0), (sway * 2.1, -.25, 2.86, .92, .016, .16, 9, 5.4)]), robe, "robe", 160, seed=.2, hem=.12))
    for k in range(6):                                                                    # folds that ride over the back of the robe
        x = -.32 + .128 * k; P.append(loft(smooth_path([(x * .5, .17, .38, .018, .025, 0, 3, 0), (x * .85 + sway * .2, .18, .92, .034, .055, 0, 3, 0), (x * 1.15 + sway * .65, .11, 1.60, .042, .06, 0, 3, 0), (x * 1.6 + sway * 1.3 + r_.uniform(-.05, .05), -.08, 2.42, .024, .035, 0, 3, 0)]), robe, "fold", 14, seed=.2))
    a = -1 if sway > 0 else 1                                                             # one end of the mantle blown aside in a long curve
    P.append(loft(smooth_path([(a * .20, .14, .46, .10, .07, 0, 5, 0), (a * .42, .11, .84, .17, .06, .10, 5, 1.), (a * .80, .06, 1.08, .19, .05, .18, 5, 2.), (a * 1.06, .02, 1.46, .17, .045, .22, 5, 3.), (a * 1.02, -.02, 1.86, .15, .04, .22, 5, 4.), (a * 1.24, -.05, 2.20, .10, .03, .22, 5, 5.), (a * 1.44, -.06, 2.34, .02, .015, .2, 5, 5.5)]), robe, "mantle", 48, seed=.2, hem=.03))
    P.append(loft(smooth_path([(-.33, .04, .42, .03, .06, 0, 3, 0), (0, .185, .49, .03, .05, 0, 3, 0), (.33, .04, .42, .03, .06, 0, 3, 0)]), gold, "belt", 12))
    P.append(limb([(0, .03, -.14, .085), (0, .07, -.30, .08), (0, .10, -.36, .08)], skin))
    head = turned(hair, [(.001, -.20), (.09, -.185), (.145, -.12), (.165, -.02), (.16, .08), (.12, .15), (.06, .19), (.001, .20)], (0, .13, -.46), 40); head.scale = (1.25, 1.25, 1.1); P.append(head)
    for k in range(34):                                                                   # hair: locks combed back from the brow, curling at the neck
        a = -1.9 + 3.8 * k / 33; ln = r_.uniform(.36, .50); s, c = math.sin(a), math.cos(a); w = r_.uniform(.8, 1.2); P.append(limb([(q[0] * 1.32, .13 + (q[1] - .13) * 1.32, -.46 + (q[2] + .46) * 1.24, q[3] * 1.35) for q in ((s * .06, .335, -.52 - .02 * c, .02), (s * .150, .26, -.49 + .02 * abs(s), .036 * w), (s * .185, .15, -.40, .040 * w), (s * (.17 + .06 * r_.random()), .08, -.46 + ln * .62, .036 * w), (s * (.15 + .16 * r_.random()), .10, -.46 + ln * .92, .012))], hair, 8))
    for k in range(44):                                                                   # seen from above the crown is all hair: waves fall from a parting near the brow, short in front, long over neck and shoulders
        a = k * 2.39996; s, c = math.sin(a), -math.cos(a); back = max(0., -math.cos(a)); w = r_.uniform(.62, 1.0); b = .035 * r_.uniform(-1, 1); L_ = r_.uniform(.85, 1.1) * (1 + 1.25 * back); y_ = .012 * (k % 4)
        P.append(limb([(s * .02, .40 + y_, -.56 + c * .02, .022), (s * .12 + b, .385 + y_, -.55 + c * .10 * L_, .036 * w), (s * .20 - b, .315 + y_, -.54 + c * .20 * L_, .040 * w), (s * .235 + b * 1.4, .225 + y_, -.53 + c * .30 * L_, .038 * w), (s * .25 - b * 1.4, .19 + y_, -.52 + c * .38 * L_, .030 * w), (s * .27 + b, .17, -.51 + c * .45 * L_, .008)], hair, 8))
    P.append(turned(gold, [(.365, .0), (.38, .02), (.42, .02), (.435, .0), (.42, -.02), (.38, -.02), (.365, .0)], (0, .30, -.50), 96))
    for k in range(32): a = k / 32 * math.tau; q = .475 if k % 2 else .505; P.append(box(gold, (.07 if k % 2 else .13, .018, .018), (math.cos(a) * q, .30, -.50 + math.sin(a) * q), (0, -a, 0), 0))
    def arm(side, el, ha, sleeve=1.):
        E_, H_ = Vector((side * el[0], el[1], el[2])), Vector((side * ha[0], ha[1], ha[2])); f = (H_ - E_).normalized(); u = Vector((0, 1, 0)); w_ = f.cross(u).normalized()
        P.append(limb([(side * .28, .03, -.02, .115), (*E_, .078), (*E_.lerp(H_, .55), .060), (*H_, .040)], skin))
        P.append(loft(smooth_path([(*(H_ - f * .03), .040, .036, 0, 4, 0), (*(H_ + f * .05), .070, .034, 0, 4, 0), (*(H_ + f * .13), .078, .030, 0, 4, 0), (*(H_ + f * .17), .060, .020, 0, 4, 0)]), skin, "palm", 20))
        for k in range(5):                                                                # four fingers a little apart, and the thumb
            q = (k - 1.5) * .038 if k < 4 else -.075 * side; b0 = H_ + f * (.14 if k < 4 else .04) + w_ * q; ln = (.115, .14, .135, .105, .10)[k]; d = (f + w_ * (q * 2.4 if k < 4 else -.8 * side)).normalized(); P.append(limb([(*b0, .019), (*(b0 + d * ln * .55), .017), (*(b0 + d * ln - u * .02), .009)], skin, 8))
        m = Vector((side * .27, .03, 0)).lerp(E_, .6); g = E_.lerp(H_, .62)                 # the sleeve hangs open below the forearm
        P.append(loft(smooth_path([(side * .25, .03, .0, .17, .15, .04, 7, 0), (*m, .16, .14, .09, 7, .8), (*(E_ + Vector((0, -.02, .05))), .18, .13, .13, 7, 1.6), (*(g + Vector((0, -.05, .10))), .25, .12, .18, 7, 2.3), (*(g + f * .10 + Vector((0, -.07, .15))), .31, .09, .20, 7, 2.8)]), robe, "sleeve", 72, seed=.2))
    if arms == "trumpet":                                                                 # one hand holds the horn high, the other arm is thrown wide
        arm(1, (.40, .16, -.34), (.20, .20, -.80)); arm(-1, (.58, .26, .10), (1.02, .46, -.10)); P.append(limb([(.05, .20, -.70, .024), (.20, .22, -1.10, .028), (.38, .23, -1.58, .042), (.46, .23, -1.80, .075), (.52, .23, -1.96, .20), (.525, .23, -1.975, .13)], gold, 28))
    elif arms == "palm":                                                                  # a wreath held out
        arm(1, (.56, .26, .08), (.98, .46, -.12)); arm(-1, (.56, .26, .14), (.98, .42, .10)); c = (1.24, .52, -.22)
        P.append(turned(gold, [(.20, 0), (.23, .03), (.28, .03), (.31, 0), (.28, -.03), (.23, -.03), (.20, 0)], c, 48))
        for k in range(20): a = k / 20 * math.tau; P.append(box(gold, (.15, .025, .06), (c[0] + math.cos(a) * .27, c[1] + .03, c[2] + math.sin(a) * .27), (0, -a + .7, 0), .01))
    else: arm(1, (.58, .26, .10), (1.04, .46, -.12)); arm(-1, (.58, .26, .10), (1.04, .46, -.12))                                                     # arms opened in blessing
    for (side, (joints, fan, reach)) in zip((-1, 1), spread):
        w = wing(side, (.16, .02), joints, fan, reach, fe, seed + side, .10, .30, 5); P.append(w)
    o = bpy.data.objects.new("angel", None); sc.collection.objects.link(o)
    for p in P: p.parent = o
    o.location = V(*pos); o.scale = (scale,) * 3; o.rotation_mode = "XYZ"; o.rotation_euler = (pitch, roll, turn); return o
