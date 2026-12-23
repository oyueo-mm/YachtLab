"""Packs the passes of heaven_door.py into the pictures the lab loads: <kind>_lit, _aux (r: light of the gate, g: the light itself, b: soft shade under the wings), _shade, _angel (the wings).

python door_pack.py <prefix> <kind> <outdir>        reads <prefix>_lit.png, _data.png, _gate.png, _angel.png; kind: pc, mid or ph
"""
import os
import sys
from PIL import Image, ImageChops, ImageFilter

src, kind, outdir = sys.argv[1:4]
save = lambda im, name, **k: im.save(f"{outdir}/door_{kind}_{name}.webp", **k)
flat = lambda c, size: Image.new("RGB", size, c)
lit = Image.open(f"{src}_lit.png").convert("RGBA")
wings = Image.open(f"{src}_angel.png").convert("RGBA") if os.path.exists(f"{src}_angel.png") else None          # heaven_gate.py has none
glow = Image.open(f"{src}_data.png").convert("RGB").split()[0]
gate = Image.open(f"{src}_gate.png").convert("RGB").convert("L")
w, h = lit.size

# The light must not shine through hair-thin joints, and it spills on the walls beside it: without this they bake to a black line one pixel wide.
light = ImageChops.darker(glow, glow.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(9)))
hair = ImageChops.subtract(glow, light)
near = light.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1))
alpha = lit.getchannel("A")
stone = Image.composite(flat((150, 96, 44), lit.size), lit.convert("RGB"), hair)
stone = ImageChops.lighter(stone, Image.composite(flat((168, 104, 38), lit.size), flat((0, 0, 0), lit.size), near))
stone.putalpha(alpha)

feathers = wings.getchannel("A") if wings else Image.new("L", lit.size)
x, y = (feathers.width - w) // 2, (feathers.height - h) // 2                                          # the layer of the wings may reach past the picture
feathers = feathers.crop((x, y, x + w, y + h))
shade = ImageChops.lighter(alpha, feathers).resize((w // 8, h // 8), Image.BOX).filter(ImageFilter.GaussianBlur(h / 8 * .035))
contact = ImageChops.offset(feathers, int(h * .006), int(h * .016)).filter(ImageFilter.GaussianBlur(h * .022))
save(stone, "lit", quality=91, method=4, exact=True, alpha_quality=100)
save(Image.merge("RGB", (gate, light, contact)), "aux", quality=90, method=4)
save(shade.convert("RGB"), "shade", quality=92, method=6)
if wings: save(wings, "angel", quality=91, method=4, alpha_quality=95)
