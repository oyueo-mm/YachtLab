#!/usr/bin/env python3
"""홍보 영상 합성기 (MARKETING-KNOWLEDGE-1).

프레임 고정 촬영(step-record.mjs)의 프레임 폴더 + 편집 결정 목록(EDL, JSON)으로 1080x1920 세로 영상을 만든다.
- 카메라: 원본 프레임(예: 1620x2880) 안의 크롭 창을 키프레임으로 움직인다(푸시인·풀백). 원본이 3배 해상도라 1.5배 확대까지 선명하다.
- 위계: 장면의 주인공이 아닌 영역(점수표 등)을 어둡게·흐리게 눌러 시선을 보드·주사위로 유도한다.
- 타이포: Pretendard 한 가족으로 크기·굵기·정렬·등장 타이밍을 EDL의 text 항목으로 관리한다. 안전 영역(상 210·하 370·좌 60·우 120) 밖에는 두지 않는다.
- 소리는 sound.py가 만든 WAV를 입힌다(없으면 무음).
사용: python3 scripts/promo/edit.py <edl.json> [--still t1,t2,...]   (--still: 해당 초의 정지 프레임만 PNG로 저장해 확인)
의존: numpy, pillow, ffmpeg. 글꼴: PROMO_FONT_DIR (기본 /tmp/fonts/package/dist/public/static, `npm pack pretendard` 후 풀어 둔 OTF; OFL).
"""
import json, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT_DIR = os.environ.get("PROMO_FONT_DIR", "/tmp/fonts/package/dist/public/static")
W, H = 1080, 1920
SAFE = dict(top=210, bottom=370, left=60, right=120)  # 플랫폼 UI 합집합(제3자 수치, 04-QUALITY-CHECKLIST 참고)
INK, RED, CREAM = (31, 26, 26), (232, 72, 60), (251, 246, 239)

_fonts = {}
def font(weight, size):
    k = (weight, size)
    if k not in _fonts:
        _fonts[k] = ImageFont.truetype(f"{FONT_DIR}/Pretendard-{weight}.otf", size)
    return _fonts[k]

def ease(t, kind="inout"):
    t = min(1, max(0, t))
    if kind == "out": return 1 - (1 - t) ** 3
    if kind == "in": return t ** 3
    if kind == "lin": return t
    return 3 * t * t - 2 * t * t * t if kind == "inout" else t

def keyed(keys, t, fields):
    """키프레임 [{t, ...fields, ease}] 보간."""
    if t <= keys[0]["t"]: return {f: keys[0][f] for f in fields}
    for a, b in zip(keys, keys[1:]):
        if t <= b["t"]:
            u = ease((t - a["t"]) / max(b["t"] - a["t"], 1e-6), b.get("ease", "inout"))
            return {f: a[f] + (b[f] - a[f]) * u for f in fields}
    return {f: keys[-1][f] for f in fields}

def resolve_source(edl):
    """edl["source"]의 {RAW}는 환경 변수 PROMO_RAW(촬영 폴더의 상위)로 바꾼다. EDL을 저장소에 두고 경로만 환경에 맡긴다."""
    return edl["source"].replace("{RAW}", os.environ.get("PROMO_RAW", "/tmp/raw"))

def load_source(edl):
    src = resolve_source(edl)
    tl = json.load(open(src))
    d = os.path.dirname(src)
    return tl, d

def src_frame_for(edl, t):
    """출력 시각 t(초) → 원본 프레임 번호. segments: [{out:[a,b], src:[c,d]}] 선형 대응(속도는 촬영 때 이미 구워져 있다). 없으면 1:1."""
    segs = edl.get("segments")
    fps = edl["fps"]
    if not segs: return int(round(t * fps))
    for s in segs:
        a, b = s["out"]
        if a <= t < b:
            c, d = s["src"]
            return int(round((c + (t - a) / (b - a) * (d - c)) * fps))
    s = segs[-1]
    return int(round(s["src"][1] * fps)) - 1

def camera_box(cam, tl):
    sw, sh = tl["width"], tl["height"]
    z = cam["zoom"]
    if tl.get("fit") == "height":
        # 구역 촬영(clip): 원본이 9:16이 아니다. zoom 1 = 원본 높이 전체를 세로로 채우는 9:16 창, 가로는 cx로 좌우 이동(점수표로 이동 등).
        ch = sh / z
        cw = ch * W / H
    else:
        cw, ch = sw / z, sh / z
    x0 = min(max(cam["cx"] - cw / 2, 0), sw - cw)
    y0 = min(max(cam["cy"] - ch / 2, 0), sh - ch)
    return (x0, y0, x0 + cw, y0 + ch), (x0, y0, cw, ch)

def apply_hierarchy(img, edl, t, cropinfo, tl):
    """dim_above: 원본 y(px) 위쪽을 어둡게·흐리게(점수표·메뉴). 키프레임 amount(0~1)."""
    spec = edl.get("dim_above")
    if not spec: return img
    keyed_y = "y" in spec["keys"][0]  # 키프레임마다 경계 y를 바꿀 수 있다(보드 위 가장자리 ↔ 점수표 위)
    k = keyed(spec["keys"], t, ["amount", "blur"] + (["y"] if keyed_y else []))
    if k["amount"] <= 0.003: return img
    x0, y0, cw, ch = cropinfo
    scale = H / ch
    y_edge = ((k["y"] if keyed_y else spec["y"]) - y0) * scale  # 출력 좌표
    soft = spec.get("soft", 140)
    ys = np.arange(H, dtype=np.float32)
    mask = np.clip((y_edge - ys) / soft + 0.5, 0, 1)  # 위쪽 1, 아래쪽 0
    if mask.max() <= 0: return img
    arr = np.asarray(img).astype(np.float32)
    if spec.get("backdrop") == "board" and 0 < y_edge < H - 200:
        # 위쪽을 점수표 대신 보드 띠를 크게 늘려 흐린 배경으로 채운다(9:16에서 보드가 짧아 생기는 빈 면 처리). 글자는 이 면 위에 둔다.
        strip = img.crop((0, int(y_edge), W, H - 330)).resize((W // 4, (H - 330 - int(y_edge)) // 4), Image.BILINEAR)
        sw, sh = strip.size
        sc = max((W // 4) / sw, (H // 4) / sh) * 1.25
        big = strip.resize((int(sw * sc), int(sh * sc)), Image.BILINEAR)
        bx, by = (big.width - W // 4) // 2, (big.height - H // 4) // 2
        big = big.crop((bx, by, bx + W // 4, by + H // 4)).filter(ImageFilter.GaussianBlur(max(k["blur"], 46) / 4)).resize((W, H), Image.BILINEAR)
        b = np.asarray(big).astype(np.float32)
        lum = b.mean(axis=2, keepdims=True)
        b = (lum + (b - lum) * spec.get("sat", 1.6)).clip(0, 255)  # 흐린 면이 회색으로 죽지 않게 채도를 올린다
        arr = arr * (1 - mask[:, None, None]) + b * mask[:, None, None]
    elif k["blur"] > 0.5:
        small = img.resize((W // 4, H // 4), Image.BILINEAR).filter(ImageFilter.GaussianBlur(k["blur"] / 4)).resize((W, H), Image.BILINEAR)
        b = np.asarray(small).astype(np.float32)
        arr = arr * (1 - mask[:, None, None] * 0.85) + b * (mask[:, None, None] * 0.85)
    dark = np.array(spec.get("tint", (14, 18, 36)), dtype=np.float32)
    a = (mask * k["amount"])[:, None, None]
    arr = arr * (1 - a) + dark * a
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8))

_vig = None
def vignette(img, strength):
    global _vig
    if strength <= 0: return img
    if _vig is None:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        r = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H * 0.5) / (H * 0.5)) ** 2)
        _vig = np.clip(r - 0.55, 0, 1) ** 1.6
    arr = np.asarray(img).astype(np.float32)
    arr *= (1 - strength * _vig)[:, :, None]
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8))

def parse_runs(text):
    """'네 개의 {6}.' → [('네 개의 ', False), ('6', True), ('.', False)]"""
    out, cur, acc = [], "", False
    for ch in text:
        if ch == "{": out.append((cur, acc)); cur, acc = "", True
        elif ch == "}": out.append((cur, acc)); cur, acc = "", False
        else: cur += ch
    out.append((cur, acc))
    return [r for r in out if r[0]]

def draw_text_item(base, item, t):
    t0, t1 = item["t"]
    if t < t0 or t > t1: return base
    fade_in, fade_out = item.get("in", 0.25), item.get("out", 0.2)
    a = min(1, (t - t0) / max(fade_in, 1e-3)) if t < t0 + fade_in else 1
    if t > t1 - fade_out: a = min(a, (t1 - t) / max(fade_out, 1e-3))
    a = ease(a, "out")
    anim = item.get("anim", "rise")
    dy = (1 - a) * 28 if anim == "rise" else 0
    scale = 0.92 + 0.08 * a if anim == "pop" else 1
    size = int(item.get("size", 96) * scale)
    fnt = font(item.get("weight", "ExtraBold"), size)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    lines = item["text"].split("\n")
    lh = int(size * item.get("leading", 1.18))
    cy = item["y"] * H + dy
    y = cy - lh * len(lines) / 2
    align = item.get("align", "center")
    color = tuple(item.get("color", CREAM))
    accent = tuple(item.get("accent", RED))
    for ln in lines:
        runs = parse_runs(ln)
        widths = [d.textlength(r[0], font=fnt) for r in runs]
        total = sum(widths)
        x = (W - total) / 2 if align == "center" else item.get("x", SAFE["left"])
        x = min(max(x, SAFE["left"]), W - SAFE["right"] - total)
        for (txt, acc), w in zip(runs, widths):
            d.text((x, y), txt, font=fnt, fill=(*(accent if acc else color), 255))
            x += w
        y += lh
    # 그림자(가독성): 같은 글자를 어둡게 번지게 해 아래에 깐다
    sh = layer.filter(ImageFilter.GaussianBlur(10))
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sa = np.asarray(sh)[:, :, 3].astype(np.float32) * 0.8 * item.get("shadow", 1)
    s_arr = np.zeros((H, W, 4), dtype=np.uint8)
    s_arr[:, :, 3] = sa.clip(0, 255).astype(np.uint8)
    shadow = Image.fromarray(s_arr)
    la = np.asarray(layer).copy()
    la[:, :, 3] = (la[:, :, 3].astype(np.float32) * a).astype(np.uint8)
    s_arr[:, :, 3] = (s_arr[:, :, 3].astype(np.float32) * a).astype(np.uint8)
    base = base.convert("RGBA")
    base = Image.alpha_composite(base, Image.fromarray(s_arr))
    base = Image.alpha_composite(base, Image.fromarray(la))
    return base.convert("RGB")

def draw_endcard(base, spec, t):
    t0 = spec["t"][0]
    if t < t0: return base
    u = ease((t - t0) / spec.get("in", 0.5), "out")
    arr = np.asarray(base).astype(np.float32)
    dark = np.array(spec.get("tint", (16, 14, 20)), dtype=np.float32)
    dim = spec.get("dim", 0.62)
    arr = arr * (1 - dim * u) + dark * dim * u
    img = Image.fromarray(arr.clip(0, 255).astype(np.uint8)).convert("RGBA")
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cy = spec.get("y", 0.46) * H + (1 - u) * 24
    # 주사위 아이콘 + 워드마크(공식 워드마크 SVG와 같은 구성: 둥근 사각 + 네 점 + 붉은 중앙점)
    s = 150
    x0, y0 = (W - s) / 2, cy - 250
    d.rounded_rectangle([x0, y0, x0 + s, y0 + s], radius=34, outline=(*CREAM, 255), width=11)
    for px, py in [(0.3, 0.3), (0.7, 0.3), (0.3, 0.7), (0.7, 0.7)]:
        d.ellipse([x0 + px * s - 9, y0 + py * s - 9, x0 + px * s + 9, y0 + py * s + 9], fill=(*CREAM, 255))
    d.ellipse([x0 + s / 2 - 11, y0 + s / 2 - 11, x0 + s / 2 + 11, y0 + s / 2 + 11], fill=(*RED, 255))
    f = font("ExtraBold", 118)
    parts = [("Yacht", CREAM), ("Dice", RED), ("Lab", CREAM)]
    tw = sum(d.textlength(p, font=f) for p, _ in parts)
    x = (W - tw) / 2
    for p, c in parts:
        d.text((x, cy - 70), p, font=f, fill=(*c, 255)); x += d.textlength(p, font=f)
    f2 = font("SemiBold", 62)
    cta = spec.get("cta", "지금 한 판")
    d.text(((W - d.textlength(cta, font=f2)) / 2, cy + 100), cta, font=f2, fill=(*CREAM, 255))
    f3 = font("Medium", 50)
    url = spec.get("url", "yachtdicelab.app")
    d.text(((W - d.textlength(url, font=f3)) / 2, cy + 190), url, font=f3, fill=(255, 216, 107, 255))
    if spec.get("note"):
        f4 = font("Medium", 34)
        for i, ln in enumerate(spec["note"].split("\n")):
            d.text(((W - d.textlength(ln, font=f4)) / 2, cy + 320 + i * 46), ln, font=f4, fill=(*CREAM, 190))
    la = np.asarray(layer).copy()
    la[:, :, 3] = (la[:, :, 3].astype(np.float32) * u).astype(np.uint8)
    return Image.alpha_composite(img, Image.fromarray(la)).convert("RGB")

def flash(img, edl, t):
    """흰 섬광(성취 순간) 키프레임 [{t, a}]"""
    spec = edl.get("flash")
    if not spec: return img
    k = keyed(spec, t, ["a"])
    if k["a"] <= 0.004: return img
    arr = np.asarray(img).astype(np.float32)
    arr = arr * (1 - k["a"]) + 255 * k["a"]
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8))

def render_frame(edl, tl, srcdir, t, cache={}):
    idx = min(max(src_frame_for(edl, t), 0), len(tl["frames"]) - 1)
    path = f"{srcdir}/{tl['frames'][idx]['f']}"
    if cache.get("p") != path:
        cache["p"] = path; cache["im"] = Image.open(path).convert("RGB")
    im = cache["im"]
    cam = keyed(edl["camera"], t, ["cx", "cy", "zoom"])
    box, info = camera_box(cam, tl)
    img = im.resize((W, H), Image.LANCZOS, box=box)
    img = apply_hierarchy(img, edl, t, info, tl)
    img = vignette(img, edl.get("vignette", 0.0))
    img = flash(img, edl, t)
    for item in edl.get("text", []):
        img = draw_text_item(img, item, t)
    if edl.get("endcard"): img = draw_endcard(img, edl["endcard"], t)
    return img

def main():
    edl_path = sys.argv[1]
    edl = json.load(open(edl_path))
    tl, srcdir = load_source(edl)
    edl.setdefault("fps", tl["fps"])
    dur = edl["duration"]
    if "--still" in sys.argv:
        ts = [float(x) for x in sys.argv[sys.argv.index("--still") + 1].split(",")]
        os.makedirs(edl.get("still_dir", "/tmp/stills"), exist_ok=True)
        for t in ts:
            render_frame(edl, tl, srcdir, t).save(f"{edl.get('still_dir', '/tmp/stills')}/{edl['name']}-{t:06.2f}.png")
        return
    fps = edl["fps"]
    n = int(round(dur * fps))
    out = edl["out"]
    os.makedirs(os.path.dirname(out), exist_ok=True)
    silent = out + ".silent.mp4"
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
           "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", silent]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(n):
        p.stdin.write(render_frame(edl, tl, srcdir, i / fps).tobytes())
    p.stdin.close(); p.wait()
    if edl.get("audio") and os.path.exists(edl["audio"]):
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", silent, "-i", edl["audio"], "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", str(dur), "-movflags", "+faststart", out], check=True)
        os.remove(silent)
    else:
        os.replace(silent, out)
    print("wrote", out)

if __name__ == "__main__":
    main()
