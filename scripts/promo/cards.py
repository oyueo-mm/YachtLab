#!/usr/bin/env python3
"""정지 이미지 소재(공유 카드·썸네일·링크 미리보기)를 실제 게임 촬영 프레임에서 만든다 (OVERNIGHT-1 §5, GROWTH-FIRST).
게임 화면은 잘라 쓰기만 하고 다시 그리지 않는다(말풍선·UI 그대로). 글자는 카드 여백에만 얹는다.
사용: PROMO_RAW=<상위 폴더> [PROMO_FONT_DIR=<Pretendard otf 폴더>] python3 scripts/promo/cards.py <출력 폴더>
원본: $PROMO_RAW/montage (merge-raw.py로 이은 촬영: 0~7.9초 지옥 첫 굴림 요트 시드 563, 이후 천국 마지막 한 개 시드 1864, 30fps → 프레임 번호 = 초×30).
"""
import os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

RAW = os.path.join(os.environ.get("PROMO_RAW", "/tmp/rawt"), "montage", "f%05d.jpg")
FONTS = os.environ.get("PROMO_FONT_DIR", "/tmp/fonts/package/dist/public/static")
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/cards/out"
os.makedirs(OUT, exist_ok=True)

CREAM, INK, RED, ORANGE = (251, 246, 239), (31, 26, 26), (232, 72, 60), (242, 140, 40)
BOARD = (10, 270, 1214, 2445)         # 보드 열 전체(말풍선 포함 위쪽부터 굴리기 버튼까지)
PLAY = (10, 270, 1214, 1560)          # 주사위가 구르는 윗부분(말풍선~보관칸 윗부분)
SHELF = (10, 270, 1214, 2010)         # 보관칸(고정한 주사위)까지 포함
F_HELL, F_HEAVEN_Q, F_HEAVEN_Y = 126, 430, 590   # 지옥 요트 순간 / 천국 마지막 한 개 굴리는 중 / 천국 요트 순간
DISCLOSE = "YachtDiceLab · 고정 시드 재현 장면"

def font(w, size): return ImageFont.truetype(f"{FONTS}/Pretendard-{w}.otf", size)

def frame(i, box):
    return Image.open(RAW % i).convert("RGB").crop(box)

def rounded(im, r):
    m = Image.new("L", im.size, 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, im.size[0] - 1, im.size[1] - 1], r, fill=255)
    o = im.convert("RGBA"); o.putalpha(m); return o

def paste_tile(canvas, im, x, y, w, r=36, shadow=True):
    h = round(im.height * w / im.width)
    t = rounded(im.resize((w, h), Image.LANCZOS), r)
    if shadow:
        sh = Image.new("RGBA", (w + 120, h + 120), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([60, 70, 60 + w, 70 + h], r, fill=(0, 0, 0, 70))
        sh = sh.filter(ImageFilter.GaussianBlur(22))
        canvas.alpha_composite(sh, (x - 60, y - 60))
    canvas.alpha_composite(t, (x, y)); return h

def text(d, xy, s, f, fill=INK, anchor="la", spacing=10):
    d.multiline_text(xy, s, font=f, fill=fill, anchor=anchor, spacing=spacing, align="center" if anchor[0] == "m" else "left")

def rich(d, cx, y, parts, size, w="ExtraBold"):
    """parts = [(글자, 색)] 한 줄 가운데 정렬"""
    f = font(w, size); widths = [d.textlength(s, font=f) for s, _ in parts]; x = cx - sum(widths) / 2
    for (s, c), wd in zip(parts, widths): d.text((x, y), s, font=f, fill=c, anchor="la"); x += wd

def card(name, size, head, sub, fr, box, tile_w, tag=None, foot=DISCLOSE, head_size=92):
    W, H = size
    c = Image.new("RGBA", size, CREAM + (255,)); d = ImageDraw.Draw(c)
    d.rectangle([0, 0, W, 14], fill=RED)
    y = 70
    for line in head:
        rich(d, W // 2, y, line, head_size); y += int(head_size * 1.18)
    if sub: d.text((W // 2, y + 8), sub, font=font("SemiBold", 44), fill=(90, 80, 80), anchor="ma"); y += 80
    avail = H - 92 - (y + 24)                      # 글자 아래 ~ 고지 문구 위 사이에 타일이 들어가도록 폭을 줄인다
    tile_w = min(tile_w, int(avail * (box[2] - box[0]) / (box[3] - box[1])))
    th = round((box[3] - box[1]) * tile_w / (box[2] - box[0]))
    ty = H - 92 - th
    paste_tile(c, frame(fr, box), (W - tile_w) // 2, ty, tile_w)
    d.text((W // 2, H - 58), foot, font=font("Medium", 28), fill=(120, 110, 110), anchor="ma")
    if tag: d.text((W - 60, 34), tag, font=font("SemiBold", 28), fill=RED, anchor="ra")
    c.convert("RGB").save(f"{OUT}/{name}.png"); return f"{OUT}/{name}.png"

R_, K_ = RED, INK
made = []
# 공유 카드 4:5 (1080×1350)
sz = (1080, 1350)
made += [
 card("card_q1_question_4x5", sz, [[("한 번에 ", K_), ("요트", R_), ("가", K_)], [("나올 확률은?", K_)]], "① 36분의 1   ② 216분의 1   ③ 1296분의 1", F_HELL, PLAY, 860, "퀴즈"),
 card("card_q1_answer_4x5", sz, [[("정답 ③", R_)], [("1296분의 1", K_)]], "다섯 개가 모두 같을 확률 6 ÷ 6⁵", F_HELL, PLAY, 860, "정답"),
 card("card_q2_question_4x5", sz, [[("마지막 한 개를", K_)], [("두 번 굴려 ", K_), ("6", R_), ("이 나올 확률은?", K_)]], "6 네 개를 고정한 상태에서", F_HEAVEN_Q, SHELF, 860, "퀴즈", head_size=80),
 card("card_q2_answer_4x5", sz, [[("정답 ② 약 ", K_), ("31%", R_)], [("1 − (5/6)² ≈ 0.31", K_)]], "고정하고 다시 굴리는 게 요트의 재미", F_HEAVEN_Y, SHELF, 860, "정답", head_size=84),
 card("card_m1_meme_4x5", sz, [[("오늘 ", K_), ("운", R_), (" 다 썼다", K_)]], None, F_HELL, PLAY, 860, "밈", head_size=104),
 card("card_m2_please_4x5", sz, [[("제발 ", K_), ("6", R_), ("…", K_)]], "고정한 네 개 · 남은 한 개 · 마지막 굴림", F_HEAVEN_Q, SHELF, 860, "밈", head_size=110),
]
# 정사각 1:1 (1080×1080) 퀴즈 1종 (피드·메신저용)
made.append(card("card_q1_question_1x1", (1080, 1080), [[("한 번에 ", K_), ("요트", R_), ("가 나올 확률은?", K_)]], None, F_HELL, PLAY, 640, "퀴즈", head_size=72))

# 링크 미리보기 1200×630 (제목·한 줄 설명 + 게임 화면)
def og(name, fr):
    W, H = 1200, 630
    c = Image.new("RGBA", (W, H), CREAM + (255,)); d = ImageDraw.Draw(c)
    d.rectangle([0, 0, 14, H], fill=RED)
    d.text((70, 120), "YachtDiceLab", font=font("ExtraBold", 70), fill=INK)
    d.text((70, 235), "주사위 다섯 개로 하는\n요트 한 판, 바로 시작", font=font("Bold", 46), fill=INK, spacing=14)
    d.rounded_rectangle([70, 420, 400, 500], 40, fill=RED); d.text((235, 460), "지금 한 판", font=font("ExtraBold", 38), fill=(255, 255, 255), anchor="mm")
    d.text((70, 560), "설치 없이 웹에서 · 혼자·AI·친구 대전", font=font("Medium", 28), fill=(110, 100, 100))
    box = (10, 270, 1214, 1560)
    t = frame(fr, box); h = 560; w = round(t.width * h / t.height)
    paste_tile(c, t, 1200 - 60 - w, 35, w, r=30)
    c.convert("RGB").save(f"{OUT}/{name}.png"); return f"{OUT}/{name}.png"
made.append(og("og_link_preview_1200x630", F_HEAVEN_Y))

# Shorts/릴스 표지 1080×1920: 보드 열 전체 + 위 글자 (플랫폼 상단·하단 UI 영역 밖)
def cover(name, head, fr, box=BOARD):
    W, H = 1080, 1920
    c = Image.new("RGBA", (W, H), CREAM + (255,)); d = ImageDraw.Draw(c)
    d.rectangle([0, 0, W, 16], fill=RED)
    y = 250
    for line in head:
        rich(d, W // 2, y, line, 104); y += 124
    t = frame(fr, box); avail = H - 330 - (y + 40)   # 위 글자와 아래 고지 문구(플랫폼 하단 UI 위) 사이에 맞춘다
    tw = min(700, int(avail * t.width / t.height)); th = round(t.height * tw / t.width)
    ty = y + 40 + (avail - th) // 2
    paste_tile(c, t, (W - tw) // 2, ty, tw)
    d.text((W // 2, H - 280 + 8), DISCLOSE, font=font("Medium", 30), fill=(120, 110, 110), anchor="ma")
    c.convert("RGB").save(f"{OUT}/{name}.png"); return f"{OUT}/{name}.png"
made += [
 cover("cover_q1_1080x1920", [[("요트 ", K_), ("1296", R_), ("분의 1", K_)], [("뜨면 무슨 기분?", K_)]], F_HELL),
 cover("cover_q2_1080x1920", [[("마지막 한 개 ", K_), ("6", R_), ("?", K_)], [("확률은 약 ", K_), ("31%", R_)]], F_HEAVEN_Q),
]
# 유튜브식 16:9 썸네일 1280×720
def thumb(name, head, fr, box=PLAY):
    W, H = 1280, 720
    c = Image.new("RGBA", (W, H), CREAM + (255,)); d = ImageDraw.Draw(c)
    d.rectangle([0, 0, 16, H], fill=RED)
    y = 150
    for line in head:
        rich_left(d, 70, y, line, 100); y += 122
    t = frame(fr, box); h = 640; w = round(t.width * h / t.height)
    paste_tile(c, t, W - 50 - w, 40, w, r=28)
    c.convert("RGB").save(f"{OUT}/{name}.png"); return f"{OUT}/{name}.png"

def rich_left(d, x, y, parts, size):
    f = font("ExtraBold", size)
    for s, c in parts: d.text((x, y), s, font=f, fill=c); x += d.textlength(s, font=f)
made.append(thumb("thumb_q1_16x9", [[("한 번에", K_)], [("요트 ", K_), ("1296", R_)], [("분의 1", K_)]], F_HELL))
print("\n".join(made))
