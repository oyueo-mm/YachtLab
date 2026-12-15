#!/usr/bin/env python3
"""꾸미기 쇼케이스 카드(OVERNIGHT-1 §5): `scenarios.mjs showcase-tall --look <이름>`로 찍은 실제 게임 화면(보드판+주사위 짝)을 갤러리·A/B 투표 카드로 만든다.
게임 화면은 잘라 쓰기만 하고 다시 그리지 않는다. 번호·글자는 타일 바깥 여백에만 둔다. 이름·가격·확률 표기는 넣지 않는다(상점 표기와 어긋날 수 있음).
사용: [PROMO_FONT_DIR=<Pretendard otf 폴더>] python3 scripts/promo/showcase_cards.py <촬영 폴더(showcase-tall-<look>들의 부모)> <출력 폴더>
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/show"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/show/cards"
FONTS = os.environ.get("PROMO_FONT_DIR", "/tmp/fonts/package/dist/public/static")
os.makedirs(OUT, exist_ok=True)
CREAM, INK, RED = (251, 246, 239), (31, 26, 26), (232, 72, 60)
DISCLOSE = "YachtDiceLab · 고정 시드 재현 장면"
# dsf 2로 찍은 보드 열 윗부분(말풍선 자리~보관칸 위)의 잘라내기 상자. 촬영 배율이 다르면 dsf/2를 곱한다.
BASE_BOX = (7, 180, 809, 1040)

def font(w, size): return ImageFont.truetype(f"{FONTS}/Pretendard-{w}.otf", size)

def settled(look):
    d = f"{SRC}/showcase-tall-{look}"
    t = json.load(open(f"{d}/timeline.json"))
    sc = t["width"] / 1490
    box = tuple(round(v * sc) for v in BASE_BOX)
    return Image.open(f"{d}/{t['frames'][-1]['f']}").convert("RGB").crop(box)

def rounded(im, r):
    m = Image.new("L", im.size, 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, im.size[0] - 1, im.size[1] - 1], r, fill=255)
    o = im.convert("RGBA"); o.putalpha(m); return o

def tile(c, im, x, y, w, r=22):
    h = round(im.height * w / im.width)
    c.alpha_composite(rounded(im.resize((w, h), Image.LANCZOS), r), (x, y)); return h

def rich(d, cx, y, parts, size):
    f = font("ExtraBold", size); ws = [d.textlength(s, font=f) for s, _ in parts]; x = cx - sum(ws) / 2
    for (s, col), w in zip(parts, ws): d.text((x, y), s, font=f, fill=col, anchor="la"); x += w

LOOKS = [l for l in ["heaven", "hell", "lava", "deepsea", "ink", "neon", "sakura", "gold", "marble", "space", "storm"] if os.path.isdir(f"{SRC}/showcase-tall-{l}")]
made = []

def gallery(name, looks, head, sub):
    W, H = 1080, 1350
    c = Image.new("RGBA", (W, H), CREAM + (255,)); d = ImageDraw.Draw(c); d.rectangle([0, 0, W, 14], fill=RED)
    rich(d, W // 2, 54, head, 76)
    d.text((W // 2, 150), sub, font=font("SemiBold", 38), fill=(90, 80, 80), anchor="ma")
    tw, gap, y0 = 285, 40, 215
    x0 = (W - (3 * tw + 2 * gap)) // 2
    for k, l in enumerate(looks):
        im = settled(l); col, row = k % 3, k // 3
        th = round(im.height * tw / im.width)
        x, y = x0 + col * (tw + gap), y0 + row * (th + 46)
        tile(c, im, x, y, tw)
        d.text((x + tw // 2, y + th + 6), str(k + 1), font=font("ExtraBold", 34), fill=RED, anchor="ma")
    d.text((W // 2, H - 52), DISCLOSE, font=font("Medium", 26), fill=(120, 110, 110), anchor="ma")
    p = f"{OUT}/{name}.png"; c.convert("RGB").save(p); made.append(p)

def versus(name, a, b, head):
    W, H = 1080, 1350
    c = Image.new("RGBA", (W, H), CREAM + (255,)); d = ImageDraw.Draw(c); d.rectangle([0, 0, W, 14], fill=RED)
    rich(d, W // 2, 70, head, 84)
    tw = 480
    for k, l in enumerate((a, b)):
        im = settled(l); th = round(im.height * tw / im.width)
        x, y = 40 + k * (tw + 40), 300
        tile(c, im, x, y, tw, r=30)
        d.text((x + tw // 2, y + th + 18), "A" if k == 0 else "B", font=font("ExtraBold", 80), fill=RED, anchor="ma")
    d.text((W // 2, H - 52), DISCLOSE, font=font("Medium", 26), fill=(120, 110, 110), anchor="ma")
    p = f"{OUT}/{name}.png"; c.convert("RGB").save(p); made.append(p)

if len(LOOKS) >= 9:
    gallery("showcase_gallery_3x3", LOOKS[:9], [("마음에 드는 ", INK), ("보드판", RED), ("은?", INK)], "보드판 + 주사위 조합 · 번호로 골라 주세요")
if "heaven" in LOOKS and "hell" in LOOKS:
    versus("showcase_vs_heaven_hell", "heaven", "hell", [("천국 ", INK), ("vs", RED), (" 지옥", INK)])
for l in LOOKS:   # 개별 원본 타일(다른 레이아웃에 쓸 수 있게 잘라 낸 정지 이미지)
    p = f"{OUT}/tile_{l}.png"; settled(l).save(p); made.append(p)
print("\n".join(made))
