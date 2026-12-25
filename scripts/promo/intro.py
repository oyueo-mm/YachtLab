#!/usr/bin/env python3
"""만든 사람이 소개하는 편: "온라인 요트다이스 만들었어요" (PROMO-INTRO-1).

첫 화면, 플레이, 친구 초대를 짧게 보인 뒤 마지막 굴림에서 같은 주사위 움직임 위로 보드판과 주사위만 바꿔 간다.
같은 시드로 보드판마다 찍으면 주사위의 자리가 프레임까지 같아서 이어 붙여도 굴림이 끊기지 않는다.
사용: python3 scripts/promo/intro.py <촬영 폴더> <출력.mp4> --sounds <game-sound-effects>/public/sounds --music <배경음악> [--music-at 초] [--bpm n] [--still t1,t2 | --audio]
"""
import argparse, json, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clips import SR, Bus, cut, finish, onset, read, tape, unit  # noqa: E402
from edit import W, H, CREAM, draw_text_item, draw_endcard, ease, font  # noqa: E402

ap = argparse.ArgumentParser(); ap.add_argument("raw"); ap.add_argument("out"); ap.add_argument("--sounds"); ap.add_argument("--music"); ap.add_argument("--music-at", type=float, default=0)
ap.add_argument("--bpm", type=float, default=111.5); ap.add_argument("--still"); ap.add_argument("--audio", action="store_true")
A = ap.parse_args()
FPS, TOP, GOLD, INK = 30, 350, (255, 216, 107), (2, 10, 22)
LOOKS = ["meadow+ruby", "ice+marble_white", "volcano+lava", "sakura+sakura", "storm+thunder", "flower_field+sea_pearl", "gold_table+gold_ruby"]
tl = lambda d: json.load(open(f"{A.raw}/{d}/timeline.json"))
SOLO = {n: tl(f"fullhouse-yacht-{n}") for n in LOOKS}; HOME = tl("home-tap-heaven"); DUO = tl("duo")
G, D = SOLO[LOOKS[0]], DUO["marks"]; M = G["marks"]
land = lambda mark: min(e["o"] for e in G["fx"] if e["type"] == "land" and e["o"] is not None and e["o"] >= M[mark])
L3 = land("roll3")
BEAT = 60 / A.bpm  # 장면은 모두 박자에서 바뀐다

# (이름, 화면, 촬영 시작 초, 박자 수). 요트가 터지는 순간이 28번째 박 뒤, 곧 마디 첫 박에 온다
SRC3, BURST = M["roll3"] - 2 * BEAT, L3 - 0.08
SEG = [("hook", "solo", 0.3, 4), ("home", "home", 0.35, 3), ("play", "solo", M["hold1"] - 0.05, 5), ("link", "duo", D["link"] + 0.2, 3), ("open", "duo", D["link"] + 0.2 + 3 * BEAT, 2), ("both", "duo", D["turn0"] + 0.05, 5), ("last", "solo", SRC3, 6), ("yacht", "solo", BURST, 99)]
SEG = [(n, k, s, d * BEAT) for n, k, s, d in SEG]  # last와 yacht 사이에서 주사위가 멈춰 있는 0.5초쯤을 건너뛴다
AT, t = {}, 0.0
for n, _, _, d in SEG: AT[n] = t; t += d
LAST, LAND = AT["last"], AT["yacht"]; END = LAND + 4 * BEAT; DUR = END + 5 * BEAT
CUTS = [-1] + [LAND - b * BEAT for b in (4, 3, 2, 1, 0.5, 0)]  # 굴리는 순간부터 보드판이 박자에 맞춰 점점 빨리 바뀐다

def caps():
    c = lambda text, a, b, size=78: dict(text=text, t=[a, b], y=0.131, size=size, leading=1.24, accent=GOLD, **{"in": 0.1, "out": 0.08})
    out = [c("온라인 {요트다이스}\n만들었어요", -1, AT["home"], 92), c("가입도 설치도 없이\n{바로 시작}돼요", AT["home"], AT["play"]), c("주사위 다섯 개를\n{세 번까지} 굴리는 게임", AT["play"], AT["link"]),
           c("친구는 {링크 하나}로\n부르면 돼요", AT["link"], AT["both"]), c("번갈아 굴리면서\n{실시간}으로 겨뤄요", AT["both"], LAST), c("보드판이랑 주사위도\n{잔뜩} 만들었어요", LAST, LAND + 0.02), c("6이 다섯 개, {50점}!", LAND + 0.02, END + 0.15, 92)]
    return out

def on_canvas(pic, z=1.0, at=(0.5, 0.0)):
    w, h = pic.width / z, pic.height / z; x0, y0 = (pic.width - w) * at[0], (pic.height - h) * at[1]
    pic = pic.resize((W, round(pic.height * W / pic.width)), Image.LANCZOS, box=(x0, y0, x0 + w, y0 + h))
    band = pic.crop((60, 120, W - 60, 120 + TOP)).transpose(Image.FLIP_TOP_BOTTOM).resize((W // 8, TOP // 8)).filter(ImageFilter.GaussianBlur(9)).resize((W, TOP), Image.BICUBIC)
    img = Image.new("RGB", (W, H), INK); img.paste(pic, (0, TOP)); img.paste(Image.blend(band, Image.new("RGB", band.size, INK), 0.66), (0, 0)); return img

PW, PH = 980, round(980 * DUO["clipH"] / 400); X, TOPS = (W - PW) // 2, [372, 372 + PH + 34]
MASK = Image.new("L", (PW, PH), 0); ImageDraw.Draw(MASK).rounded_rectangle([0, 0, PW - 1, PH - 1], 36, fill=255)
def ring(d, x, y, u):
    if 0 <= u <= 1:
        r = 30 + 60 * ease(u, "out"); d.ellipse([x - r, y - r, x + r, y + r], fill=(232, 72, 60, int(110 * (1 - u))), outline=(232, 72, 60, int(240 * (1 - u))), width=7)

def scene(t):
    at = 0.0
    for name, kind, src, d in SEG:
        if t < at + d: break
        at += d
    s = src + t - at
    if kind == "solo":
        n = LOOKS[0] if t < LAST else LOOKS[max(i for i, c in enumerate(CUTS) if t >= c - 1e-6)]
        T = SOLO[n]; i = min(max(round(s * FPS), 0), len(T["frames"]) - 1)
        if n != LOOKS[0]: i = max(i, round(M["roll3"] * FPS))
        return on_canvas(Image.open(f"{A.raw}/fullhouse-yacht-{n}/{T['frames'][i]['f']}").convert("RGB"))
    if kind == "home":
        i = min(round(s * FPS), len(HOME["frames"]) - 1); img = on_canvas(Image.open(f"{A.raw}/home-tap-heaven/{HOME['frames'][i]['f']}").convert("RGB"), z := 1 + 0.018 * (s - 0.35), (0.5, 0.5))  # 누를 단추 쪽으로 천천히 다가간다
        ring(ImageDraw.Draw(img, "RGBA"), W / 2 + (104 - 200) * 2.7 * z, TOP + (291 + (575 - 56 - 291) * z) * 2.7, (s - HOME["marks"]["tap"] + 0.1) / 0.45); return img
    img = Image.new("RGB", (W, H), INK); i = min(round(s * FPS), DUO["n"] - 1); game = name == "both"; dr = ImageDraw.Draw(img, "RGBA")
    for k in (0, 1):
        pic = Image.open(f"{A.raw}/duo/{'ab'[k]}{i:05d}.jpg").convert("RGB"); m, y0 = (pic.width * 0.0225, 4) if game else (0, 0)
        z = 1 if game else 1 + 0.012 * s; w = (pic.width - 2 * m) / z; h = min(pic.height - y0, w * PH / PW); x0 = (pic.width - w) / 2  # 방 화면도 천천히 다가간다
        pic = pic.resize((PW, PH), Image.LANCZOS, box=(x0, y0, x0 + w, y0 + h))
        if k == 1 and s < D["open"] + 0.05: pic = Image.blend(pic, Image.new("RGB", pic.size, (16, 22, 34)), 0.94)
        img.paste(pic, (X, TOPS[k]), MASK)
        if k == 1 and s < D["open"] + 0.05:
            f = font("SemiBold", 46); x = "친구 휴대전화"; dr.text(((W - dr.textlength(x, font=f)) / 2, TOPS[1] + PH / 2 - 30), x, font=f, fill=(*CREAM, 170))
    for tp in DUO["taps"]: ring(dr, X + PW / 2 + (tp["x"] - 200) * PW / 400 * z, TOPS[tp["k"]] + tp["y"] * PW / 400 * z, (s - tp["o"]) / 0.45)
    return img

CAPS = caps()
def frame(t):
    img = scene(t)
    for c in CAPS: img = draw_text_item(img, c, t)
    img = draw_endcard(img, dict(t=[END, DUR], y=0.44, dim=0.82, tint=INK, cta="가입·설치 없이 무료", url="yachtdicelab.app", note="재현한 장면이에요. 결과는 판마다 달라요.", **{"in": 0.3}), t)
    return draw_text_item(img, dict(text="한 판 해 보고\n{어땠는지} 알려 주세요", t=[END + 0.2, DUR + 1], y=0.131, size=84, leading=1.24, accent=GOLD), t)

def sound(path):
    k = lambda n, sec=None, r=1.0: unit(cut(tape(onset(read(f"{A.sounds}/{n}.mp3")), r), sec or 9))
    fx = Bus(DUR); knocks = [k(f"casino-audio/die-throw-{i}", 0.16) for i in (1, 2, 3, 4)] + [k(f"impact-sounds/impactWood_light_00{i}", 0.14) for i in (0, 2)]
    at = 0.0
    for name, kind, src, d in SEG:
        ev = G["fx"] if kind == "solo" else DUO["fx"][0] if name == "both" else []; last = -1
        for j, e in enumerate(sorted((e for e in ev if e["type"] in ("impact", "land") and e["o"] is not None and src <= e["o"] < src + d), key=lambda e: e["o"])):
            t, s = at + e["o"] - src, min(1, (e["strength"] or 1) / 14)
            if s < 0.06 or t - last < 0.018 or t > END: continue
            last = t; fx.put(tape(knocks[(e["id"] * 2 + j) % len(knocks)], 0.92 + 0.05 * (j % 4)), t, 0.2 + 0.75 * s, ((e["x"] or 205) - 205) / 420)
        if name == "home": fx.put(k("ui-audio/click2", 0.2), at + HOME["marks"]["tap"] - src, 0.5)
        if kind == "duo":
            for tp in DUO["taps"]:
                if src <= tp["o"] < src + d: fx.put(k("ui-audio/click2", 0.2), at + tp["o"] - src + 0.05, 0.5)
        at += d
    for i, c in enumerate([M["hold1"] + 0.2 * j for j in range(3)]): fx.put(k(f"casino-audio/chip-lay-{i % 3 + 1}", 0.25), AT["play"] + c - M["hold1"] + 0.07, 0.45)
    fx.put(k("casino-audio/dice-grab-2", 0.4), AT["play"] + M["roll2"] - M["hold1"] - 0.07, 0.35)
    for c in CUTS[1:]: fx.put(k("casino-audio/card-slide-3", 0.25), c - 0.03, 0.4)
    mus = Bus(DUR)
    if A.music:  # 장면이 박자에 맞도록 첫 박을 0초에 둔다
        x = read(A.music, A.music_at, DUR + 1); mus.put(x / np.sqrt((x ** 2).mean()) * 0.075, 0, 1)
        fx.x *= 0.55
    finish(fx.x + mus.x, path)

print(f"{DUR=:.2f} {LAST=:.2f} {LAND=:.2f} {END=:.2f}", {k: round(v, 2) for k, v in AT.items()}, [round(c, 2) for c in CUTS])
os.makedirs(os.path.dirname(os.path.abspath(A.out)), exist_ok=True)
if A.still:
    for t in map(float, A.still.split(",")): frame(t).save(f"{A.out}-{t:05.2f}.jpg", quality=88)
    sys.exit()
wav = A.out + ".wav"; sound(wav)
if A.audio: sys.exit()
p = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", wav, "-c:a", "aac", "-b:a", "192k", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-t", f"{DUR:.3f}", "-movflags", "+faststart", A.out], stdin=subprocess.PIPE)
for i in range(int(DUR * FPS)): p.stdin.write(frame(i / FPS).tobytes())
p.stdin.close(); p.wait(); os.remove(wav); print("wrote", A.out)
