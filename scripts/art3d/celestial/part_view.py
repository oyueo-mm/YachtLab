"""One part alone, seen by the board's own camera where it will stand: python part_view.py <wing|tower> <out.png> [samples]"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); what, out = sys.argv[1:3]; n = int(sys.argv[3]) if len(sys.argv) > 3 else 24
TH = 300 / 52; D = 1 + TH / 2 / math.tan(math.radians(12)); T = math.radians(18 if what == "wing" else 23)
if what == "wing":
    from wing import *
    white = marble("white", (.90, .85, .77), (.76, .70, .64), (.52, .43, .36), .3, .5, .35, .06); m = plume_mat()
    wing(1, (5.9, -1.9), ((.65, -.35), (1.45, -.55), (2.35, .15)), (2, 27), (2.3, 3.9), m, 3); box(white, (3., .5, 8), (4.2, -.9, 0)); backdrop(-60, (.20, .20, .42), (.86, .55, .38), .05)
    setup(960, 1200, n, (.58, .55, 1.), .46); sunlight((-.24, .74, -.62), (1., .65, .31), 3.1, .02); sunlight((.45, .60, .66), (1., .62, .44), .45, .3)
else:
    from gothic import *
    drum(8.95, -.3, .95, -12, -2.75, .1, 5, keep_mats()); box(block, (3., 9, 8), (4.2, -4.4, 0)); LY = -8.; sea = lava(LY, .24, 260, 1.5, (.05, .40))
    setup(960, 1200, n, (.50, .44, .72), .17); sunlight((-.50, .72, -.46), (1., .74, .66), 2.5, .03)
    for (px, pz, e, s_) in ((17, 6, 9000, 7), (15, -9, 5200, 6)): l = bpy.data.lights.new("rim", "AREA"); l.size = s_; l.energy = e; l.color = (1., .16, .025); o = bpy.data.objects.new("rim", l); sc.collection.objects.link(o); o.location = V(px, LY + 1, pz); o.rotation_euler = (V(8, -2.5, -.6) - V(px, LY + 1, pz)).to_track_quat("-Z", "Y").to_euler()
camera((0, D * math.cos(T), D * math.sin(T)), (0, 0, 0), 24); c = sc.camera.data; c.shift_x = 7.1 / TH / (960 / 1200) * (960 / 1200); render(out)
