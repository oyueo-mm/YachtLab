#!/usr/bin/env python3
"""친구 편: 두 사람 화면을 위아래로 놓은 홍보 영상 (PROMO-HOOKS-1). 촬영은 duo-record.mjs, 소리는 CC0 녹음만 쓴다.
사용: python3 scripts/promo/duo.py <촬영 폴더/duo> <출력 폴더> --sounds <…/public/sounds> --vsco <music-samples-2>/package [--still t1,t2]
"""
import argparse, json, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clips import SR, Bus, cut, finish, onset, read, tape, unit  # noqa: E402
from edit import W, H, CREAM, draw_text_item, draw_endcard, ease, font  # noqa: E402

ap = argparse.ArgumentParser(); ap.add_argument("raw"); ap.add_argument("out"); ap.add_argument("--sounds", required=True); ap.add_argument("--vsco", required=True); ap.add_argument("--still"); ap.add_argument("--audio", action="store_true")  # --audio: 소리만
A = ap.parse_args(); TL = json.load(open(f"{A.raw}/timeline.json")); FPS = TL["fps"]
INTRO = 1.4  # 앞에 두 화면이 함께 구르는 장면을 먼저 보이고, 그 뒤 링크를 보내는 처음으로 돌아간다
COLD = TL["marks"]["turn0"] + 0.25
M = {k: v + INTRO for k, v in TL["marks"].items()}  # 이 아래의 시각은 모두 영상 시각
for tp in TL["taps"]: tp["o"] += INTRO
for l in TL["fx"]:
    for e in l: e["src"], e["o"] = e["o"], None if e["o"] is None else e["o"] + INTRO
GOLD, INK = (255, 216, 107), (2, 10, 22)
END_AT = M["end"] + 0.1; DUR = END_AT + 2.5
PW, PH = 980, round(980 * TL["clipH"] / 400); X = (W - PW) // 2; TOPS = [372, 372 + PH + 34]
OPEN = M["open"]
MASK = Image.new("L", (PW, PH), 0); ImageDraw.Draw(MASK).rounded_rectangle([0, 0, PW - 1, PH - 1], 36, fill=255)

def caps():
    one = lambda text, a, b: dict(text=text, t=[a, b], y=0.139, size=84, accent=GOLD, **{"in": 0.12, "out": 0.1})
    return [dict(text="심심할 때 {링크 하나} 보내면\n바로 붙는 게임", t=[-1, M["joined"] + 0.5], y=0.136, size=76, leading=1.24, accent=GOLD, out=0.1),
        one("가입 없이 {바로 입장}", M["joined"] + 0.5, M["turn0"] + 0.05), one("같은 주사위를 {동시에}", M["turn0"] + 0.05, M["turn1"] + 0.05), one("이제 {친구 차례}", M["turn1"] + 0.05, END_AT + 0.25)]

def frame(t):
    src = COLD + t if t < INTRO else t - INTRO
    i = min(max(int(round(src * FPS)), 0), TL["n"] - 1); game = src >= TL["marks"]["game"]
    img = Image.new("RGB", (W, H), INK); d = ImageDraw.Draw(img, "RGBA")
    z = 1 if game else 1 + 0.045 * (t - INTRO) / (M["game"] - INTRO)  # 방 화면은 천천히 다가간다
    for k in (0, 1):
        pic = Image.open(f"{A.raw}/{'ab'[k]}{i:05d}.jpg").convert("RGB")
        m = pic.width * 0.0225 if game else 0  # 경기 화면은 양옆 여백을 덜어 낸다
        top = 4 if game else 0  # 경기 화면 맨 위의 밝은 테두리 한 줄은 뺀다
        w, h = (pic.width - 2 * m) / z, pic.height * (1 - 2 * m / pic.width) / z - top
        x0, y0 = (pic.width - w) / 2, top + (pic.height - h - top) / 2 * (z > 1)
        pic = pic.resize((PW, PH), Image.LANCZOS, box=(x0, y0, x0 + w, y0 + h))
        if k == 1 and t >= INTRO:  # 친구가 링크를 열기 전에는 친구 화면을 어둡게 둔다
            dark = 0.94 * (1 - ease((t - OPEN + 0.02) / 0.15))
            if dark > 0: pic = Image.blend(pic, Image.new("RGB", pic.size, (16, 22, 34)), dark)
        img.paste(pic, (X, TOPS[k]), MASK)
        if k == 1 and INTRO <= t < OPEN:
            f = font("SemiBold", 46); s = "친구 휴대전화"; d.text(((W - d.textlength(s, font=f)) / 2, TOPS[1] + PH / 2 - 30), s, font=f, fill=(*CREAM, 170))
    for tp in TL["taps"]:  # 누른 자리
        u = (t - tp["o"]) / 0.45
        if 0 <= u <= 1:
            r = 26 + 44 * ease(u, "out"); x, y = X + PW / 2 + (tp["x"] * PW / 400 - PW / 2) * z, TOPS[tp["k"]] + PH / 2 + (tp["y"] * PW / 400 - PH / 2) * z
            d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, int(110 * (1 - u))), outline=(255, 255, 255, int(230 * (1 - u))), width=5)
    for c in caps(): img = draw_text_item(img, c, t)
    if t < END_AT + 0.25:
        d = ImageDraw.Draw(img); f = font("SemiBold", 36); s = "yachtdicelab.app"
        if t > M["joined"] + 0.5: d.text(((W - d.textlength(s, font=f)) / 2, 324), s, font=f, fill=CREAM)
    img = draw_endcard(img, dict(t=[END_AT, DUR], y=0.44, dim=0.86, tint=INK, cta="가입·설치 없이 바로 한 판", url="yachtdicelab.app", note="재현한 장면이에요. 결과는 판마다 달라요.", **{"in": 0.35}), t)
    return draw_text_item(img, dict(text="링크 하나 {보내 보세요}", t=[END_AT + 0.25, DUR + 1], y=0.139, size=88, accent=GOLD), t)

def sound(path):
    k = lambda n, sec=None, r=1.0: unit(cut(tape(onset(read(f"{A.sounds}/{n}.mp3")), r), sec or 9))
    fx, mus = Bus(DUR), Bus(DUR)
    for tp in TL["taps"]: fx.put(k("ui-audio/click2", 0.2), tp["o"] + 0.05, 0.5)
    fx.put(k("casino-audio/card-slide-3", 0.4), OPEN - 0.05, 0.5)
    fx.put(k("casino-audio/chip-lay-1", 0.3), M["joined"], 0.7); fx.put(k("casino-audio/chip-lay-2", 0.3), M["joined"] + 0.1, 0.5)
    knocks = [k(f"casino-audio/die-throw-{i}", 0.16) for i in (1, 2, 3, 4)] + [k(f"impact-sounds/impactWood_light_00{i}", 0.14) for i in (0, 2)]
    for turn, a, b, shift in ((0, COLD, COLD + INTRO, -COLD), (0, M["turn0"] - INTRO, M["score"] - INTRO, INTRO), (1, M["turn1"] - INTRO, DUR, INTRO)):  # 굴린 사람 화면의 부딪힘만 소리로
        last = -1
        hits = [dict(e, o=e["src"] + shift) for e in sorted((e for e in TL["fx"][turn] if e["type"] in ("impact", "land") and e["src"] is not None and a <= e["src"] < b), key=lambda e: e["src"])]
        for j, e in enumerate(hits):
            s = min(1, (e["strength"] or 1) / 14)
            if s < 0.06 or e["o"] - last < 0.018: continue
            last = e["o"]; fx.put(tape(knocks[(e["id"] * 2 + j) % len(knocks)], 0.92 + 0.05 * (j % 4)), last, 0.2 + 0.75 * s, ((e["x"] or 200) - 200) / 420)
        if shift == INTRO: fx.put(k("casino-audio/dice-grab-2", 0.4), M[f"turn{turn}"] - 0.1, 0.35)
    fx.put(k("casino-audio/chips-stack-2", 0.4), M["score"] + 0.05, 0.5)
    v = f"{A.vsco}/VSCO-2-CE"; notes = {p: unit(cut(onset(read(f"{v}/Strings/Cello Section/spic/spic_{p}_v1_RR1.wav")), 0.7, 0.2)) for p in ("C3", "G3", "E3", "A2")}
    t, j = 0.0, 0
    while t < END_AT - 0.3:  # 밝은 장조로 가볍게
        mus.put(notes[("C3", "G3", "E3", "G3", "A2", "E3", "C3", "E3")[j % 8]], t, 0.16 if j % 4 == 0 else 0.11); j += 1; t += 0.375
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../src/lab/crane/sounds"); at, length, chord = json.load(open(f"{root}/sprite-map.json"))["arrival"]["appear1"]
    mus.put(unit(read(f"{root}/arrival.mp3", at, length)), END_AT - chord, 0.6)
    finish(fx.x * 1.5 + mus.x, path)

os.makedirs(A.out, exist_ok=True)
if A.still:
    for t in map(float, A.still.split(",")): frame(t).save(f"{A.out}/still-duo-{t:05.2f}.jpg", quality=90)
    print(f"{DUR=:.2f} {END_AT=:.2f}", M); sys.exit()
wav = f"{A.out}/duo.wav"; sound(wav)
if A.audio: sys.exit()
p = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", wav, "-c:a", "aac", "-b:a", "192k", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-t", f"{DUR:.3f}", "-movflags", "+faststart", f"{A.out}/friend.mp4"], stdin=subprocess.PIPE)
for i in range(int(DUR * FPS)): p.stdin.write(frame(i / FPS).tobytes())
p.stdin.close(); p.wait(); print(f"wrote friend.mp4 {DUR:.2f}s")
