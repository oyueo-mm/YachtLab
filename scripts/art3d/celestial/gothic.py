"""A gothic keep built the way masons build: coursed blocks, buttresses with weathered steps, a corbelled gallery, slated roofs with crocketed hips, corner pinnacles, lit dormers. Used by hell_keep.py."""
from kit_hell import *

class Mason:
    """Collects blocks into one mesh; every block has its own size, tone and wear."""
    def __init__(s, seed): s.r = random.Random(seed); s.bm = bmesh.new(); s.tone = s.bm.verts.layers.float_color.new("stone"); s.mat = 0
    def hexa(s, pts, mat=0):
        """A block from its 8 corners: the bottom ring, then the top ring (game axes)."""
        t = (s.r.random(), s.r.random(), s.r.random(), 1.); v = [s.bm.verts.new(V(*p)) for p in pts]
        for q in v: q[s.tone] = t
        for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): s.bm.faces.new([v[i] for i in f]).material_index = mat
    def block(s, c, a, w, d, y0, y1, mat=0, top=1., wear=.0):
        """A box standing at c = (x, z), turned by a (its outer face looks along a), w across, d deep; top < 1 narrows it upward."""
        co, si = math.cos(a), math.sin(a); P = []
        for (y, k) in ((y0, 1.), (y1, top)):
            for (u, v) in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)): e = s.r.uniform(-wear, wear); q = (v * d * k + e, u * w * k + e); P.append((c[0] + co * q[0] - si * q[1], y + e * .5, c[1] + si * q[0] + co * q[1]))
        s.hexa(P, mat)
    def needle(s, c, y0, h, r, mat=0, n=4, a0=0., knobs=2):
        """A slim spire with crockets climbing its edges and a finial."""
        t = (s.r.random(), s.r.random(), s.r.random(), 1.); B = [s.bm.verts.new(V(c[0] + math.cos(a0 + (k + .5) / n * math.tau) * r, y0, c[1] + math.sin(a0 + (k + .5) / n * math.tau) * r)) for k in range(n)]; A = s.bm.verts.new(V(c[0], y0 + h, c[1]))
        for q in B + [A]: q[s.tone] = t
        for k in range(n): s.bm.faces.new((B[k], B[(k + 1) % n], A)).material_index = mat
        for k in range(n):
            a = a0 + (k + .5) / n * math.tau
            for j in range(knobs): q = (j + .7) / (knobs + 1.2); rr = r * (1 - q) + .02; s.block((c[0] + math.cos(a) * rr, c[1] + math.sin(a) * rr), a, r * .30, r * .46, y0 + h * q - r * .14, y0 + h * q + r * .30, mat, .4)
        s.block(c, a0, r * .34, r * .34, y0 + h * .94, y0 + h * 1.03, mat, .6)
    def done(s, mats, name, bevel=.012):
        bmesh.ops.recalc_face_normals(s.bm, faces=s.bm.faces); me = bpy.data.meshes.new(name); s.bm.to_mesh(me); s.bm.free(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
        for m in mats: me.materials.append(m)
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 1; b.limit_method = "ANGLE"; b.angle_limit = math.radians(40); return o
def drum(x, z, r, base, top, peak, seed, mats, n=40, hall=.60, merlons=12, sides=0, a0=0., porch=0.):
    """A tower made to be known from above: one clean ring of battlements round a walk, and one steep roof in the middle. sides = 0 for a round tower, else its number of faces. mats = (wall stone, roof slate, trim, window)."""
    M = Mason(seed); r_ = M.r; S = lambda a: 1. if not sides else math.cos(math.pi / sides) / math.cos((a - a0 + math.pi / sides) % (math.tau / sides) - math.pi / sides); at = lambda a, rr: (x + math.cos(a) * rr, z + math.sin(a) * rr)
    def sector(a, b, ra, rb, y0, y1, mat, k=1., rb1=None, ra1=None):
        P = []
        for (y, i_, o_) in ((y0, ra, rb), (y1, ra if ra1 is None else ra1, rb if rb1 is None else rb1)):
            for (q, rr) in ((a, i_), (b, i_), (b, o_), (a, o_)): c = at(q, rr * S(q)); P.append((c[0], y, c[1]))
        M.hexa([P[i] for i in (0, 3, 2, 1, 4, 7, 6, 5)], mat)
    y = top - .02; q = 0                                                                  # the shaft: big coursed blocks, battered toward the foot
    while y > base:
        h = r * r_.uniform(.20, .27); q += 1; cnt = max(12, n // 2); wd = 1. + .035 * max(0., (top - y) / r - .6)
        for k in range(cnt): a = (k + .5 * (q % 2)) / cnt * math.tau; g = .010; sector(a + g, a + math.tau / cnt - g, r * .70, r * wd * r_.uniform(.985, 1.), y - h + .015 * r, y, 0, rb1=r * wd * .995)
        y -= h
    for k in range(n): a = k / n * math.tau; sector(a, a + math.tau / n, r * .4, r * .80, base, top - .10 * r, 0)
    cb = max(14, n * 3 // 4)
    for k in range(cb): a = k / cb * math.tau; sector(a, a + math.tau / cb * .52, r * .9, r * 1.13, top - .20 * r, top - .01 * r, 2, rb1=r * 1.15)       # corbels under the walk
    for k in range(n): a = k / n * math.tau; sector(a + .004, a + math.tau / n - .004, r * .98, r * 1.20, top, top + .10 * r, 2)
    for ring_ in range(3):                                                                # the walk, flagged in rings
        c = 14 + ring_ * 4; ra, rb = r * (hall - .02 + ring_ * .135), r * (hall + .105 + ring_ * .135); of = r_.random()
        for k in range(c): a = (k + of) / c * math.tau; sector(a + .008, a + math.tau / c - .008, ra, rb, top - .06 * r, top + r_.uniform(-.004, .01) * r, 0)
    for k in range(28): a = k / 28 * math.tau; sector(a + .035, a + math.tau / 28 - .035, r * .69, r * .775, top - .03 * r, top + .016 * r, 3)      # a grate round the foot of the roof, fire below it
    for k in range(merlons):                                                              # merlons: few, broad and high, with a coping
        a = (k + .5) / merlons * math.tau + a0
        if k % (merlons // 4) == (merlons // 4) // 2:                                      # four of them grown into great horns that curl outward and up
            pr = [(r * (1.09 + .62 * t ** .8), top + r * (.06 + 1.02 * t ** 1.5), r * .20 * (1 - t) ** .8 + .004) for t in (i / 9 for i in range(10))]
            for (p0, p1) in zip(pr, pr[1:]):
                u = (-math.sin(a), math.cos(a)); Q = []
                for (rr, y_, w_) in (p0, p1): c = at(a, rr); d = (math.cos(a) * w_ * .8, math.sin(a) * w_ * .8); Q.append([(c[0] - u[0] * w_ - d[0] * .3, y_ - w_ * .4, c[1] - u[1] * w_ - d[1] * .3), (c[0] + d[0], y_ - w_ * .5, c[1] + d[1]), (c[0] + u[0] * w_ - d[0] * .3, y_ - w_ * .4, c[1] + u[1] * w_ - d[1] * .3), (c[0] - d[0] * .5, y_ + w_, c[1] - d[1] * .5)])
                M.hexa([*Q[0], *Q[1]], 1)
            sector(a - .13, a + .13, r * .97, r * 1.24, top + .06 * r, top + .24 * r, 2); continue
        w = math.tau / merlons * r_.uniform(.56, .64) / 2; h = r * r_.uniform(.34, .40); sector(a - w, a + w, r * 1.0, r * 1.19, top + .10 * r, top + .10 * r + h, 0); sector(a - w - .02, a + w + .02, r * .985, r * 1.215, top + .10 * r + h, top + .16 * r + h, 2, rb1=r * 1.16, ra1=r * 1.03)
    for k in range(n): a = k / n * math.tau; sector(a, a + math.tau / n, r * (merlons and 1.03), r * 1.17, top + .10 * r, top + .20 * r, 0)
    w0, w1 = top - .05 * r, top + .42 * r                                                  # the lantern room under the roof, its windows burning
    for k in range(n):
        a = k / n * math.tau; lit = sides == 0 and k % 5 == 0 or sides and k % (n // sides) == n // sides // 2; sector(a, a + math.tau / n, r * .2, r * hall * (.80 if lit else .84), w0, w1, 3 if lit else 0)
    H = peak - w1; rows = 9; prof = lambda t: r * hall * 1.06 * ((1 - t) * (.90 + .10 * (1 - t)))                                    # the roof: broad courses of slate, the shape kept whole
    for i in range(rows):
        t0, t1 = i / rows, min(.985, (i + 1.12) / rows); c = max(sides or 12, round((n * .8) * (1 - t0 * .55))); c = c // (sides or 1) * (sides or 1) if sides else c; of = .5 * (i % 2) if not sides else 0
        for k in range(c): a = (k + of) / c * math.tau + (a0 + math.pi / sides if sides else 0); d_ = r_.uniform(.985, 1.012); sector(a + .012, a + math.tau / c - .012, prof(t0) * .72, prof(t0) * d_ + .012 * r, w1 + H * t0 - .02 * r, w1 + H * t1, 1, rb1=prof(t1) * d_ + .002, ra1=prof(t1) * .5)
    for k in range(n): a = k / n * math.tau; sector(a, a + math.tau / n, r * hall * .9, r * hall * 1.13, w1 - .05 * r, w1 + .01 * r, 2)
    for k in range(sides or 0):                                                           # hips
        a = a0 + math.pi / sides + k / sides * math.tau; P0, P1 = at(a, prof(0) * S(a) * 1.02), at(a, .02); u = (-math.sin(a), math.cos(a)); w = .035 * r; M.hexa([(P0[0] - u[0] * w, w1, P0[1] - u[1] * w), (P0[0] + u[0] * w, w1, P0[1] + u[1] * w), (P1[0] + u[0] * w, peak - .02, P1[1] + u[1] * w), (P1[0] - u[0] * w, peak - .02, P1[1] - u[1] * w), (P0[0] - u[0] * w, w1 + .07 * r, P0[1] - u[1] * w), (P0[0] + u[0] * w, w1 + .07 * r, P0[1] + u[1] * w), (P1[0] + u[0] * w, peak + .05 * r, P1[1] + u[1] * w), (P1[0] - u[0] * w, peak + .05 * r, P1[1] - u[1] * w)], 2)
    for (y0, y1, a, b) in ((peak - .10 * r, peak + .03 * r, .10, .075), (peak + .03 * r, peak + .16 * r, .035, .03), (peak + .14 * r, peak + .24 * r, .075, .05), (peak + .24 * r, peak + .52 * r, .035, .004)):
        for k in range(8): t = k / 8 * math.tau; sector(t, t + math.tau / 8, 0.001, a * r, y0, y1, 2, rb1=b * r, ra1=.0005)
    return M.done(mats, "keep", .010)
def keep_mats():
    slate = marble("slate", (.150, .140, .152), (.085, .078, .090), (.030, .026, .032), .3, 1.2, .38, .55, .7); wallm = marble("keepwall", (.120, .116, .124), (.066, .064, .072), (.024, .022, .026), .45, .9, .6, .5, 1.); trim = marble("trim", (.18, .172, .180), (.11, .106, .114), (.04, .036, .04), .4, .9, .5, .3, .7); return wallm, slate, trim, window
