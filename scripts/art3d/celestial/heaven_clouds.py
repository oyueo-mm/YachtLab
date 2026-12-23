"""The cloud sea under the heaven terrace: heaped cumulus tops seen from above, built from domes on domes on domes, lit by the same sun, from the same camera with a little more field all round (so the picture can drift without showing its edge).
Run: python heaven_clouds.py <out.png> <pc|phone> <px_w> <px_h> [samples]"""
import sys, os, math
import bpy
import numpy as np
from mathutils import Vector
out, KIND, PW, PH_ = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); samples = int(sys.argv[5]) if len(sys.argv) > 5 else 24
PHONE = KIND == "phone"; MARGIN = 1.12; rng = np.random.default_rng(int(os.environ.get("SEED", "4")))
def V(x, y, z): return Vector((x, -z, y))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
FOV, CP, CT = (68., (0, 22, 10), (0, 0, -6)) if PHONE else (40., (0, 17, 8), (0, 0, -5))
X0, X1, Z0, Z1 = (-46, 46, -62, 26) if PHONE else (-40, 40, -44, 14); ST = .085 if PHONE else .062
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
K = 1.45 if PHONE else 1.
mask = np.clip((smooth_noise(9. * K, 1) * .6 + smooth_noise(4.5 * K, 2) * .4 - float(os.environ.get("OPEN", ".40"))) / .16, 0, 1)      # where the heaps stand; blue sky shows elsewhere
big = domes(3.1 * K, 1.9 * K, 4.6 * K, 3, mask, .85); med = domes(1.25 * K, .75 * K, 1.75 * K, 4, np.clip(big / (1.2 * K), 0, 1), .8); small = domes(.55 * K, .32 * K, .78 * K, 5, np.clip(big / (.8 * K), 0, 1), .75); tiny = domes(.27 * K, .14 * K, .34 * K, 6, np.clip(big / (.5 * K), 0, 1), .7)
fray = smooth_noise(.8 * K, 7) * .5 + smooth_noise(.35 * K, 8) * .3 + smooth_noise(.17 * K, 9) * .2
h = big + med * .62 + small * .55 + tiny * .34 * np.clip(fray * 2 - .3, 0, 1) + (fray - .5) * .34 * K
Y = -13.5 if PHONE else -12.2
co_ = np.empty((nz, nx, 3), "f4"); co_[..., 0] = xs[None, :]; co_[..., 1] = -zs[:, None]; co_[..., 2] = Y + h
me = bpy.data.meshes.new("sea"); me.vertices.add(nx * nz); me.vertices.foreach_set("co", co_.ravel()); idx = np.arange(nx * nz, dtype="i4").reshape(nz, nx); f = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4); me.loops.add(f.size); me.loops.foreach_set("vertex_index", f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(0, f.size, 4, dtype="i4")); me.polygons.foreach_set("loop_total", np.full(len(f), 4, "i4")); me.update(); me.shade_smooth()
at = me.attributes.new("thick", "FLOAT", "POINT"); at.data.foreach_set("value", h.ravel())
sea = bpy.data.objects.new("sea", me); sc.collection.objects.link(sea)
m = bpy.data.materials.new("cloud"); m.use_nodes = True; nt = m.node_tree; L = nt.links.new; b = nt.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.93, .93, .94, 1); b.inputs["Roughness"].default_value = 1.; b.inputs["Specular IOR Level"].default_value = 0.
b.inputs["Subsurface Weight"].default_value = .5; b.inputs["Subsurface Radius"].default_value = (1., .9, .8); b.inputs["Subsurface Scale"].default_value = .35 * K
a = nt.nodes.new("ShaderNodeAttribute"); a.attribute_name = "thick"; mr = nt.nodes.new("ShaderNodeMapRange"); mr.interpolation_type = "SMOOTHSTEP"; mr.inputs["From Min"].default_value = .15 * K; mr.inputs["From Max"].default_value = 2.3 * K; L(a.outputs["Fac"], mr.inputs["Value"]); L(mr.outputs["Result"], b.inputs["Alpha"]); me.materials.append(m)
# the sky far below, seen through the gaps
bpy.ops.mesh.primitive_plane_add(size=900); pl = bpy.context.object; pl.location = V(0, -60, -60); e = bpy.data.materials.new("deep"); e.use_nodes = True; q = e.node_tree.nodes["Principled BSDF"]; q.inputs["Base Color"].default_value = (0, 0, 0, 1); q.inputs["Specular IOR Level"].default_value = 0.; q.inputs["Emission Strength"].default_value = 1.; pl.data.materials.append(e)
en = e.node_tree; g = en.nodes.new("ShaderNodeNewGeometry"); n1 = en.nodes.new("ShaderNodeTexNoise"); n1.inputs["Scale"].default_value = .055; n1.inputs["Detail"].default_value = 7.; n1.inputs["Distortion"].default_value = .8; en.links.new(g.outputs["Position"], n1.inputs["Vector"]); cr = en.nodes.new("ShaderNodeValToRGB"); en.links.new(n1.outputs["Fac"], cr.inputs[0]); en.links.new(cr.outputs[0], q.inputs["Emission Color"])      # thin veils far below
cr.color_ramp.elements[0].position = .40; cr.color_ramp.elements[0].color = (.10, .27, .62, 1); cr.color_ramp.elements[1].position = .74; cr.color_ramp.elements[1].color = (.52, .68, .88, 1)
cam = bpy.data.cameras.new("c"); cam.sensor_fit = "VERTICAL"; cam.angle_y = 2 * math.atan(math.tan(math.radians(FOV / 2)) * MARGIN); cam.clip_end = 900; co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); co.location = V(*CP); sc.camera = co; co.rotation_euler = (V(*CT) - V(*CP)).to_track_quat("-Z", "Y").to_euler()
sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.device = "CPU"; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 5
sc.render.resolution_x, sc.render.resolution_y = PW, PH_; sc.render.image_settings.file_format = "PNG"; sc.view_settings.view_transform = "Standard"
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (.46, .64, 1., 1); bg.inputs["Strength"].default_value = .36
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 2.7; sun.angle = .12; sun.color = (1., .84, .62); so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so); so.rotation_euler = (-V(-.70, .40, -.45)).to_track_quat("-Z", "Y").to_euler()
sc.render.filepath = out; bpy.ops.render.render(write_still=True)
