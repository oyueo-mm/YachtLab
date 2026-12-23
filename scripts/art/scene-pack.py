"""CELESTIAL-INFERNAL-7: assemble an art pack (engine format yachtlab-art-pack/1) from a finished scene picture (a Blender render, an AI picture or a mix).
   usage: build_pack.py <heaven|hell> <picture.png> <out_dir> <id> <name> [--depth z.png] [--emit e.png]
   The maps come from the picture unless a render pass is given; overlays and particles are drawn here (procedural, seamless)."""
import sys, json, math, os
import numpy as np
from PIL import Image, ImageFilter
theme, src, out, pid, pname = sys.argv[1:6]
opt = {sys.argv[i][2:]: sys.argv[i + 1] for i in range(6, len(sys.argv) - 1, 2) if sys.argv[i].startswith('--')}
os.makedirs(out, exist_ok=True)
rng = np.random.RandomState(5)
img = Image.open(src).convert('RGB')
if 'crop' in opt:
    y0, y1 = [float(v) for v in opt['crop'].split(',')]; W0, H0 = img.size; img = img.crop((0, int(H0 * y0), W0, int(H0 * y1)))
TW = 2048; TH = int(round(TW * img.size[1] / img.size[0]))
img = img.resize((TW, TH), Image.LANCZOS)
a = np.asarray(img).astype(np.float32) / 255.

def blur(arr, r):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8)); return np.asarray(im.filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255.
def save(arr, name, mode=None):
    arr = np.clip(arr, 0, 1); im = Image.fromarray((arr * 255).astype(np.uint8)); im.save(os.path.join(out, name), quality=92 if name.endswith('.webp') else None)
def noise_tile(n, octaves=5, seed=0):
    r = np.random.RandomState(seed); acc = np.zeros((n, n), np.float32); amp = 1.
    for o in range(octaves):
        g = r.rand(n, n).astype(np.float32); f = np.fft.fft2(g)
        fx = np.fft.fftfreq(n)[:, None]; fy = np.fft.fftfreq(n)[None, :]; rad = np.sqrt(fx ** 2 + fy ** 2) + 1e-6
        k = (2 ** o) * 1.5 / n * 6
        filt = np.exp(-(rad / (k * .12 + 1e-6)) ** 2 * .0) * (1 / (1 + (rad * n / (2 ** (o + 1))) ** 2))
        acc += amp * np.real(np.fft.ifft2(f * filt)); amp *= .55
    acc = (acc - acc.min()) / (acc.max() - acc.min() + 1e-6); return acc

# ---- tone: a gentle bloom and vignette make the render read as one finished picture
lum = a.mean(axis=2, keepdims=True)
bloom = blur(np.clip(a - .55, 0, 1), 18) * .55 + blur(np.clip(a - .7, 0, 1), 5) * .35
a = a + bloom * (.3 if theme == 'hell' else .15)
yy, xx = np.mgrid[0:TH, 0:TW].astype(np.float32); vg = 1 - .28 * (((xx / TW - .5) * 1.7) ** 2 + ((yy / TH - .5) * 1.5) ** 2)
a = np.clip(a * vg[..., None], 0, 1)
save(a, 'base.webp')

# ---- maps: depth (white = near) from the pass if given, else from the picture's layout; emissive from the glow; interact on the floor; flow on lava
if 'depth' in opt:
    d = np.asarray(Image.open(opt['depth']).convert('L').resize((TW, TH))).astype(np.float32) / 255.
else:
    d = np.clip((yy / TH) * 1.1, 0, 1) ** 1.2; d = blur(d, 6)
if 'emit' in opt:
    e = np.asarray(Image.open(opt['emit']).convert('L').resize((TW, TH))).astype(np.float32) / 255.
else:
    mx = a.max(axis=2); mn = a.min(axis=2); sat = (mx - mn) / (mx + 1e-3)
    e = np.clip((mx - .62) * 4, 0, 1) * np.clip(sat * 2.2, 0, 1) if theme == 'hell' else np.clip((a.mean(axis=2) - .93) * 14, 0, 1)
e = blur(e, 2)
floor_top = int(TH * float(opt.get('floor', .8)))
inter = np.zeros((TH, TW), np.float32); inter[floor_top:] = np.clip((yy[floor_top:] - floor_top) / 40., 0, 1)
rough = np.full((TH, TW), .62, np.float32)
def savehalf(arr, name):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8)).resize((TW // 2, TH // 2), Image.BILINEAR); im.save(os.path.join(out, name))
savehalf(d, 'depth.png'); savehalf(e, 'emissive.png'); savehalf(inter, 'interact.png'); savehalf(rough, 'roughness.png')
flow = None
if theme == 'hell':
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    lava = np.clip((R - .5) * 3, 0, 1) * np.clip((R - B) * 3, 0, 1) * np.clip((G - .15) * 4, 0, 1) * (yy / TH > float(opt.get('lava', .5)))
    lava = blur(lava, 3)
    fl = np.zeros((TH, TW, 3), np.float32); fl[..., 0] = .5; fl[..., 1] = .5 + .5 * np.clip(lava * 1.0, 0, 1) * .8; fl[..., 2] = np.clip(lava * 1.4, 0, 1)
    Image.fromarray((fl * 255).astype(np.uint8)).resize((TW // 2, TH // 2), Image.BILINEAR).save(os.path.join(out, 'flow.png')); flow = 'flow'

# ---- overlays (seamless noise) and particles
n = noise_tile(512, 5, 1)
if theme == 'heaven':
    mist = np.stack([n * 1.0, n * .88, n * .95], -1); save(mist * .9, 'mist.png')
    rays = noise_tile(512, 3, 4); stripe = (np.sin(np.linspace(0, math.pi * 14, 512))[None, :] * .5 + .5) ** 3
    sh = np.clip(rays * stripe * 1.8, 0, 1); save(np.stack([sh, sh * .9, sh * .7], -1), 'shafts.png')
else:
    smoke = np.stack([n * .85, n * .6, n * .6], -1); save(smoke * .85, 'smoke.png')
    heat = noise_tile(512, 4, 7); save(np.stack([heat, heat * .45, heat * .12], -1), 'heat.png')
def glow_sprite(name, size, color, shape='round', power=2.2):
    s = np.zeros((size, size, 4), np.float32); c = size / 2; Y, X = np.mgrid[0:size, 0:size].astype(np.float32)
    if shape == 'round': r = np.sqrt((X - c) ** 2 + (Y - c) ** 2) / c
    else: r = np.sqrt(((X - c) / (c * .35)) ** 2 + ((Y - c) / c) ** 2)   # a feather: long thin ellipse
    al = np.clip(1 - r, 0, 1) ** power; s[..., :3] = color; s[..., 3] = al
    if shape != 'round':
        s[..., 3] *= (.7 + .3 * np.cos(np.arctan2(Y - c, X - c) * 6)) * .95
    Image.fromarray((s * 255).astype(np.uint8), 'RGBA').save(os.path.join(out, name))
if theme == 'heaven':
    glow_sprite('mote.png', 64, (1., .93, .7)); glow_sprite('feather.png', 96, (1., .98, 1.), 'ellipse', 1.0)
else:
    glow_sprite('ember.png', 64, (1., .55, .15)); glow_sprite('ash.png', 64, (.35, .3, .32), power=1.2)

# ---- manifest
imgs = {'base': 'base.webp', 'depth': 'depth.png', 'roughness': 'roughness.png', 'emissive': 'emissive.png', 'interact': 'interact.png'}
maps = {'depth': 'depth', 'roughness': 'roughness', 'emissive': 'emissive', 'interact': 'interact', 'interactDefault': 0}
if flow: imgs['flow'] = 'flow.png'; maps['flow'] = 'flow'
man = {'format': 'yachtlab-art-pack/1', 'id': f'{theme}.{pid}', 'theme': theme, 'name': pname,
       'license': opt.get('license', 'AI 생성 시안(Cloudflare Workers AI · FLUX.2 klein 4B, 2026-12-23). FLUX.2 klein 4B: Apache-2.0 model licence (Black Forest Labs). OWNER 선택 전 후보이며 운영 보드판에는 연결하지 않음'),
       'credit': 'CELESTIAL-INFERNAL-7 (D-1690)', 'aspect': round(TW / TH, 3), 'images': imgs, 'base': 'base', 'maps': maps}
if theme == 'hell':
    imgs.update({'smoke': 'smoke.png', 'heat': 'heat.png', 'ember': 'ember.png', 'ash': 'ash.png'})
    man['lighting'] = {'strength': .35, 'ambient': .6, 'specular': .2, 'emissive': 1.35, 'key': {'angle': 135, 'height': .6, 'intensity': .25, 'color': [1, .6, .4], 'drift': .08},
                       'points': [{'x': .5, 'y': .52, 'radius': .35, 'color': [1, .45, .15], 'intensity': .35, 'flicker': .25}]}
    man['flow'] = {'strength': .02, 'cycle': 5, 'minLevel': 2}
    man['reactions'] = {'ripple': {'amplitude': .004, 'speed': .4, 'wavelength': .08, 'decay': 2}, 'glow': 1.2}
    man['overlays'] = [{'id': 'smoke', 'image': 'smoke', 'blend': 'normal', 'opacity': .1, 'scroll': [.004, -.008], 'scale': 1.6, 'tile': True, 'minLevel': 2},
                       {'id': 'heat', 'image': 'heat', 'blend': 'add', 'opacity': .05, 'scroll': [0, -.02], 'scale': 1.4, 'tile': True, 'minLevel': 2}]
    man['emitters'] = [{'id': 'ember', 'image': 'ember', 'kind': 'rise', 'count': 28, 'size': .007, 'speed': .06, 'area': [0, .25, 1, 1], 'sway': .02, 'opacity': .85, 'minLevel': 2, 'blend': 'add'},
                       {'id': 'ash', 'image': 'ash', 'kind': 'fall', 'count': 14, 'size': .009, 'speed': .035, 'area': [0, 0, 1, .7], 'sway': .02, 'opacity': .4, 'minLevel': 2}]
    man['moments'] = {'yacht': {'duration': 4, 'glow': 1.6, 'flow': 2.2}, 'win': {'duration': 5, 'glow': 1.5, 'flow': 1.8}}
else:
    imgs.update({'mist': 'mist.png', 'shafts': 'shafts.png', 'mote': 'mote.png', 'feather': 'feather.png'})
    man['lighting'] = {'strength': .3, 'ambient': 1.0, 'specular': .2, 'emissive': .45, 'key': {'angle': 135, 'height': .7, 'intensity': .3, 'color': [1, .88, .7], 'drift': .08}}
    man['reactions'] = {'ripple': {'amplitude': .004, 'speed': .4, 'wavelength': .09, 'decay': 2}, 'glow': 1.1}
    man['overlays'] = [{'id': 'shafts', 'image': 'shafts', 'blend': 'add', 'opacity': .05, 'scroll': [.002, 0], 'scale': 1.2, 'tile': True, 'minLevel': 2},
                       {'id': 'mist', 'image': 'mist', 'blend': 'screen', 'opacity': .04, 'scroll': [.004, -.002], 'scale': 1.7, 'tile': True, 'minLevel': 2}]
    man['emitters'] = [{'id': 'mote', 'image': 'mote', 'kind': 'rise', 'count': 30, 'size': .006, 'speed': .03, 'area': [0, .1, 1, 1], 'sway': .02, 'opacity': .8, 'minLevel': 2, 'blend': 'add'},
                       {'id': 'feather', 'image': 'feather', 'kind': 'fall', 'count': 9, 'size': .018, 'speed': .03, 'area': [0, 0, 1, 1], 'sway': .04, 'spin': .4, 'opacity': .75, 'minLevel': 2}]
    man['moments'] = {'yacht': {'duration': 4, 'glow': 1.5}, 'win': {'duration': 5, 'glow': 1.5}}
json.dump(man, open(os.path.join(out, 'manifest.json'), 'w'), ensure_ascii=False, indent=1)
print('pack', out)
