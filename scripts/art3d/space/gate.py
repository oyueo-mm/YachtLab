"""Heaven gate: ring of light, marble wings, stairs, floating islands with small temples. Low-poly meshes with ambient occlusion baked per vertex.

  python gate.py <out.glb>
Units are die edges, y up after export, the gate faces +z (the player). Each material name is a material slot of the space shader.
"""
import sys, math, random
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

random.seed(5)
bpy.ops.wm.read_factory_settings(use_empty=True)
V = Vector


def mesh(name, verts, faces, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    m = bpy.data.materials.get(mat) or bpy.data.materials.new(mat)
    me.materials.append(m)
    if smooth:
        me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


# ---- wings -------------------------------------------------------------------------------------------------------------------------------
def feather(verts, faces, root, ang, length, width, lift, curl, layer):
    """A vane: 4 strips across a raised shaft, notched edge, bending toward the viewer at the tip. ang: direction in the wing plane."""
    n = 9
    base = len(verts)
    d, s = V((math.cos(ang), 0, math.sin(ang))), V((-math.sin(ang), 0, math.cos(ang)))
    seed = random.random() * 50
    for i in range(n + 1):
        t = i / n
        w = width * (math.sin(min(1, t * 1.9 + 0.22) * math.pi * 0.5) * (1 - max(0, (t - 0.62) / 0.38) ** 2.2) + 0.01)
        bend = curl * t * t * length
        c = root + d * (t * length) + s * bend
        for j, u in enumerate((-1, -0.5, 0, 0.5, 1)):
            rag = 1 + 0.09 * noise.noise(V((t * 9, u * 3, seed))) if abs(u) == 1 else 1
            # shaft raised, edges tucked back, the whole vane cupped: this is what catches the raking light
            y = -lift - 0.05 * layer - width * (0.26 * (1 - abs(u)) ** 0.7) + width * 0.34 * abs(u) ** 2 - 0.10 * length * math.sin(t * math.pi) + 0.06 * t * length
            verts.append(c + s * (u * w * rag * (0.82 if u > 0 else 1.0)) + V((0, y, 0)))
    for i in range(n):
        for j in range(4):
            a = base + i * 5 + j
            faces.append((a, a + 1, a + 6, a + 5))


def arm(t):
    """Leading edge of a raised right wing: up from the root, over the wrist, out to the tip."""
    p = [V((0, 0, 0)), V((0.55, 0, 0.95)), V((1.55, 0, 1.55)), V((2.75, 0, 2.25))]
    a = 1 - t
    return p[0] * a ** 3 + p[1] * 3 * a * a * t + p[2] * 3 * a * t * t + p[3] * t ** 3


def wing(side):
    verts, faces = [], []
    rows = (  # count, from t, to t, length root/tip, width, lift, layer
        (22, 0.02, 1.0, 1.25, 1.75, 0.135, 0.0, 0),
        (22, 0.02, 0.97, 0.86, 1.15, 0.12, 0.05, 1),
        (24, 0.0, 0.94, 0.56, 0.72, 0.1, 0.1, 2),
        (26, 0.0, 0.92, 0.36, 0.44, 0.082, 0.14, 3),
        (28, 0.0, 0.92, 0.22, 0.26, 0.064, 0.17, 4),
    )
    for count, t0, t1, l0, l1, w, lift, layer in rows:
        for k in range(count):
            u = (k + random.uniform(-0.18, 0.18)) / (count - 1)
            u = min(1, max(0, u))
            t = t0 + (t1 - t0) * u
            # from hanging straight down at the root to flying outward at the tip
            ang = math.radians(-96 + 128 * u ** 1.25 + random.uniform(-2.2, 2.2))
            L = (l0 + (l1 - l0) * math.sin(u * math.pi * 0.5) ** 1.5) * random.uniform(0.94, 1.05)
            if layer == 0:
                L *= 0.8 + 0.42 * math.sin(math.pi * min(1, u * 1.15 + 0.1)) ** 0.6
            feather(verts, faces, arm(t) + V((0, 0, -0.02)), ang, L, w * random.uniform(0.93, 1.06), lift, 0.16 * (0.4 + u), layer * 0.4)
    # the arm itself: a tapering tube under the smallest coverts
    base = len(verts)
    seg, ring = 20, 8
    for i in range(seg + 1):
        t = i / seg
        c = arm(t)
        tan = (arm(min(1, t + 0.01)) - arm(max(0, t - 0.01))).normalized()
        nrm = V((-tan.z, 0, tan.x))
        r = 0.13 * (1 - t) ** 0.7 + 0.025
        for j in range(ring):
            a = j / ring * math.tau
            verts.append(c + nrm * (math.cos(a) * r) + V((0, math.sin(a) * r - 0.17, 0)))
    for i in range(seg):
        for j in range(ring):
            a, b = base + i * ring + j, base + i * ring + (j + 1) % ring
            faces.append((a, b, b + ring, a + ring))
    root = V((0.74, 0.12, 1.28))
    out = [V((side * (v.x + root.x), v.y + root.y - 0.16 * (v.x / 3) ** 2 * 3, v.z + root.z)) for v in verts]
    if side < 0:
        faces = [tuple(reversed(f)) for f in faces]
    # face toward the viewer (-y)
    return mesh("wing", out, [tuple(reversed(f)) for f in faces], "marble")


# ---- ring --------------------------------------------------------------------------------------------------------------------------------
def ring(rx, rz, cz, prof, seg, mat, y=0.0):
    verts, faces = [], []
    n = len(prof)
    for i in range(seg):
        a = i / seg * math.tau
        nx, nz = math.cos(a) * rz, math.sin(a) * rx
        l = math.hypot(nx, nz)
        nx, nz = nx / l, nz / l
        for (o, d) in prof:
            verts.append(V((math.cos(a) * rx + nx * o, y - d, cz + math.sin(a) * rz + nz * o)))
    for i in range(seg):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            c, e = ((i + 1) % seg) * n + j, ((i + 1) % seg) * n + (j + 1) % n
            faces.append((a, b, e, c))
    return mesh("ring", verts, faces, mat, smooth=False)


def moulding(w, d):
    """Cross-section of the gate frame: step, cove, bead."""
    return [(0, -d), (0, d * .55), (w * .12, d * .8), (w * .2, d * .55), (w * .42, d * .62), (w * .5, d * 1.0), (w * .62, d * 1.08), (w * .72, d * .9), (w * .8, d * .55), (w, d * .4), (w, -d)]


def beads(rx, rz, cz, count, r, y):
    bm = bmesh.new()
    for i in range(count):
        a = (i + .5) / count * math.tau
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r, matrix=Matrix.Translation((math.cos(a) * rx, y, cz + math.sin(a) * rz)))
    me = bpy.data.meshes.new("beads")
    bm.to_mesh(me)
    me.shade_smooth()
    me.materials.append(bpy.data.materials.get("gold"))
    bpy.context.collection.objects.link(bpy.data.objects.new("beads", me))


def box(cx, cy, z0, sx, sy, sz, mat, bev=0.02, name="box"):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation((cx, cy, z0 + sz / 2)) @ Matrix.Diagonal((sx, sy, sz, 1)))
    if bev:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bev, segments=1, affect="EDGES")
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    me.materials.append(bpy.data.materials.get(mat) or bpy.data.materials.new(mat))
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def column(cx, cy, z0, r, h, mat="marble"):
    verts, faces = [], []
    prof = [(1.5, 0), (1.5, .05), (1.3, .07), (1.32, .1), (1.06, .13), (1.0, .16), (0.97, .5), (0.86, .86), (1.0, .88), (1.0, .9), (1.32, .94), (1.4, .95), (1.4, 1)]
    seg = 24
    for (k, t) in prof:
        fl = .16 <= t <= .87
        for j in range(seg):
            a = j / seg * math.tau
            q = r * k * (0.9 if fl and j % 2 else 1)
            verts.append(V((cx + math.cos(a) * q, cy + math.sin(a) * q, z0 + t * h)))
    for i in range(len(prof) - 1):
        for j in range(seg):
            a, b = i * seg + j, i * seg + (j + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    faces.append(tuple((len(prof) - 1) * seg + j for j in range(seg)))
    return mesh("column", verts, faces, mat, smooth=False)


def rock(cx, cy, top, rx, ry, depth, seed, res=48):
    """A floating island: flat top, stalactite underside with ridged noise."""
    verts, faces = [], []
    rows = 24
    for i in range(rows + 1):
        t = i / rows
        for j in range(res):
            a = j / res * math.tau
            p = V((math.cos(a) * 1.3, math.sin(a) * 1.3, t * 2.2 + seed * 7))
            ridge = 1 - abs(noise.noise(p * 1.7)) * 1.6
            n = noise.noise(p * 0.9) * .34 + ridge * .3 + noise.noise(p * 5.1) * .12
            k = (1 - t) ** (0.62 + 0.3 * noise.noise(V((math.cos(a), math.sin(a), seed)))) * (0.78 + n * (0.35 + t))
            k = max(0.004, k)
            z = top - depth * (t ** 1.15) * (1 + .25 * noise.noise(V((math.cos(a) * 2, math.sin(a) * 2, seed + 3)))) - .03 * abs(noise.noise(p * 3))
            verts.append(V((cx + math.cos(a) * rx * k, cy + math.sin(a) * ry * k, z)))
    for i in range(rows):
        for j in range(res):
            a, b = i * res + j, i * res + (j + 1) % res
            faces.append((a, a + res, b + res, b))
    faces.append(tuple(reversed(range(res))) if False else tuple(range(res)))
    ob = mesh("rock", verts, faces, "rock")
    ob.data.polygons[len(faces) - 1].use_smooth = False
    ob.data.set_sharp_from_angle(angle=math.radians(48))
    return ob


def temple(cx, cy, z, s):
    for k in range(3):
        box(cx, cy, z + k * .05 * s, (1.5 - .12 * k) * s, (1.05 - .12 * k) * s, .05 * s, "marble", 0)
    for i in range(5):
        for j in (0, 1):
            column(cx + (i / 4 - .5) * 1.1 * s, cy + (j - .5) * .7 * s, z + .15 * s, .055 * s, .75 * s)
    box(cx, cy, z + .9 * s, 1.34 * s, .92 * s, .12 * s, "marble", 0)
    w, d, h, z1 = .72 * s, .5 * s, .3 * s, z + 1.02 * s
    mesh("roof", [V((cx - w, cy - d, z1)), V((cx + w, cy - d, z1)), V((cx, cy - d, z1 + h)), V((cx - w, cy + d, z1)), V((cx + w, cy + d, z1)), V((cx, cy + d, z1 + h))],
         [(0, 1, 2), (4, 3, 5), (1, 4, 5, 2), (3, 0, 2, 5), (3, 4, 1, 0)], "marble", False)


bpy.data.materials.new("gold")
RX, RZ, CZ = .62, 1.0, 1.55
ring(RX, RZ, CZ, moulding(.24, .13), 96, "gold")
ring(RX - .045, RZ - .045, CZ, [(0, -.05), (0, .09), (.03, .11), (.05, .06), (.05, -.05)], 80, "glow")
beads(RX + .275, RZ + .275, CZ, 60, .021, -.05)
for k in range(9):  # rays on the upper half of the frame
    a = math.radians(90 + (k - 4) * 17)
    L = .34 if k % 2 == 0 else .2
    c, s = math.cos(a), math.sin(a)
    q = V((c * (RX + .22), -.02, CZ + s * (RZ + .22)))
    d, w = V((c, 0, s)), V((-s, 0, c))
    mesh("ray", [q + w * .045, q - w * .045, q + d * L, q + V((0, -.05, 0)) + d * .04, q + V((0, .05, 0)) + d * .04], [(0, 3, 2), (3, 1, 2), (1, 4, 2), (4, 0, 2)], "gold", False)
wing(1), wing(-1)
# pedestals that carry the wings, stairs, cheek walls
STEPS, RUN, RISE = 9, .2, .075
top = STEPS * RISE
for s in (-1, 1):
    box(s * .98, .1, 0, .52, .56, top + .42, "marble", .025)
    box(s * .98, .1, top + .42, .62, .66, .07, "marble", .02)
    box(s * .98, .1, top + .36, .57, .61, .03, "gold", .008)
for i in range(STEPS):
    w = 1.5 + .05 * i
    box(0, -.2 - RUN * i / 1 - 0, 0, w, .4 + 0 * i, top - RISE * i - .0, "marble", .012)
for s in (-1, 1):
    y0, y1 = -.12, -.2 - RUN * STEPS
    x0, x1 = s * .82, s * 1.04
    vs = []
    for (x) in (x0, x1):
        vs += [V((x, y0, 0)), V((x, y1, 0)), V((x, y1, .26)), V((x, y0, top + .24))]
    f = [(0, 1, 2, 3), (7, 6, 5, 4), (3, 2, 6, 7), (1, 5, 6, 2), (0, 3, 7, 4)]
    mesh("cheek", vs, f if s > 0 else [tuple(reversed(q)) for q in f], "marble", False)
    box(s * .93, y1 - .06, 0, .34, .34, .44, "marble", .02)
    box(s * .93, y1 - .06, .44, .42, .42, .06, "marble", .015)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=.15, matrix=Matrix.Translation((s * .93, y1 - .06, .65)))
    me = bpy.data.meshes.new("orb"); bm.to_mesh(me); me.shade_smooth(); me.materials.append(bpy.data.materials["gold"])
    bpy.context.collection.objects.link(bpy.data.objects.new("orb", me))
gate = list(bpy.context.collection.objects)
rock(0, -.75, -.01, 1.75, 1.75, 2.6, 1.3, 72)
gate = list(bpy.context.collection.objects)


def join(obs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    obs[0].name = name
    return obs[0]


groups = [join(gate, "gate")]
for i, (r, s, d) in enumerate(((1.1, .8, 1.7), (.7, 0, 1.2))):
    before = set(bpy.context.collection.objects)
    rock(0, 0, 0, r, r * .8, d, 3.1 + i * 2.7, 44)
    if s:
        temple(0, 0, 0, s)
    groups.append(join([o for o in bpy.context.collection.objects if o not in before], f"isle{i}"))


# ---- ambient occlusion per vertex (rays over the hemisphere against the group itself) -----------------------------------------------------
def bake(ob, reach):
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    rng = np.random.default_rng(2)
    u, v = rng.random(48), rng.random(48)
    dirs = np.stack([np.sqrt(u) * np.cos(v * math.tau), np.sqrt(u) * np.sin(v * math.tau), np.sqrt(1 - u)], 1)
    col = me.color_attributes.new("ao", "BYTE_COLOR", "CORNER")
    cache = {}
    nrm = me.corner_normals
    for li, loop in enumerate(me.loops):
        n = V(nrm[li].vector)
        key = (loop.vertex_index, round(n.x, 1), round(n.y, 1), round(n.z, 1))
        a = cache.get(key)
        if a is None:
            t = n.orthogonal().normalized(); b = n.cross(t)
            p = me.vertices[loop.vertex_index].co + n * .006
            hit = 0.0
            for d in dirs:
                w = t * d[0] + b * d[1] + n * d[2]
                r = tree.ray_cast(p, w, reach)
                if r[0] is not None:
                    hit += 1 - (r[3] / reach) * .7
            a = cache[key] = 1 - hit / len(dirs)
        col.data[li].color = (a, a, a, 1)
    print(ob.name, len(me.polygons), "faces")


for g in groups:
    bake(g, .55)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=sys.argv[-1], export_format="GLB", use_selection=True, export_yup=True, export_vertex_color="ACTIVE", export_active_vertex_color_when_no_material=True, export_materials="EXPORT", export_texcoords=False)
