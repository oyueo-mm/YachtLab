"""Packs hell_keep.py's passes for the phone altar into the board's pictures.
Run: python hell_pack.py <in prefix> <out dir>. Writes hell_ph_lit.webp, hell_ph_aux.webp (red: the ring's light, green: the melt's light, blue: 255 burning, 70..140 how far a stone face lies below the floor, 0 the floor) and hell_ph_shade.webp (a blurred outline, for the altar's shade on the melt)."""
import sys
import numpy as np
from PIL import Image, ImageFilter
src, out = sys.argv[1:3]; grey = lambda n: Image.open(f"{src}_{n}.png").convert("RGB").convert("L")
lit = Image.open(src + "_lit.png").convert("RGBA"); w, h = lit.size
lit.save(f"{out}/hell_ph_lit.webp", quality=91, method=4, exact=True, alpha_quality=100)
lit.getchannel("A").resize((w // 8, h // 8), Image.BOX).filter(ImageFilter.GaussianBlur(h / 8 * .022)).convert("RGB").save(f"{out}/hell_ph_shade.webp", quality=92, method=6)
d = np.asarray(Image.open(src + "_data.png").convert("RGB")).astype(float); below = d[..., 2] / 255 * 8.93 + .07                    # hell_keep.py writes depth from .07 to 9 below the floor
b = np.where(d[..., 0] >= 128, 255, np.where(d[..., 2] >= 1, 70 + 70 * np.clip(below / 2.3, 0, 1), 0)).astype("u1")
Image.merge("RGB", (grey("gate"), grey("heat"), Image.fromarray(b))).save(f"{out}/hell_ph_aux.webp", quality=92, method=4)
