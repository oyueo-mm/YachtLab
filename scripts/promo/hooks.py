#!/usr/bin/env python3
"""첫 문장만 다른 비교용 홍보 영상 (PROMO-HOOKS-1). 화면·길이·소리·끝 장면은 모두 같고 첫 문장만 바뀐다.

사용: python3 scripts/promo/hooks.py <촬영 폴더> <출력 폴더> --sounds <game-sound-effects>/public/sounds --vsco <music-samples-2>/package [--still t1,t2] [--only bet,odds] [--mute]
촬영: node scripts/promo/scenarios.mjs fullhouse-yacht --look sea-angel --dsf 3 --out <폴더> (vite build 뒤 vite preview 주소를 --base로)
소리는 전부 CC0 녹음(Kenney, VSCO 2 CE, 저장소의 뽑기 등장 음악)이고 합성음은 쓰지 않는다. 출처는 docs/operations/DRAW-SOUND-1.md.
"""
import argparse, json, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from edit import W, H, CREAM, draw_text_item, draw_endcard, ease, font  # noqa: E402

ap = argparse.ArgumentParser(); ap.add_argument("raw"); ap.add_argument("out"); ap.add_argument("--sounds", required=True); ap.add_argument("--vsco", required=True)
ap.add_argument("--still"); ap.add_argument("--only"); ap.add_argument("--mute", action="store_true")
A = ap.parse_args()
TL = json.load(open(f"{A.raw}/timeline.json")); FPS = TL["fps"]; M = TL["marks"]
GOLD = (255, 216, 107)
HOOKS = {
    "bet": "지금 22점 받을까?\n{9%} 확률로 {50점} 노릴까?",
    "odds": "주사위 5개를 똑같이!\n세 번 안에, 확률 {4.6%}",
    "ai": "주사위는 다 운이라고?\n그럼 {AI}를 이겨 봐",
    "one": "딱 {한 판}만\n하려던 주사위 게임",
}
START = 0.3               # 주사위가 이미 날고 있는 장면에서 시작
END_AT = M["record"] + 0.55 - START
DUR = END_AT + 2.6
TOP = 350                 # 촬영 화면(굴림 횟수 줄부터)이 시작하는 높이. 위 띠에는 글자만 둔다
t_of = lambda s: s - START  # 촬영 시각 -> 영상 시각

def landed(mark):
    """mark 뒤 첫 착지 시각(촬영 초)."""
    return min(e["o"] for e in TL["fx"] if e["type"] == "land" and e["o"] is not None and e["o"] >= M[mark])
L1, L2, L3 = landed("roll1"), landed("roll2"), landed("roll3")
HOOK_END = t_of(M["roll2"]) - 0.05

def caps(hook):
    one = lambda text, a, b, size=88: dict(text=text, t=[a, b], y=0.139, size=size, accent=GOLD, **{"in": 0.12, "out": 0.1})
    return [
        dict(text=HOOKS[hook], t=[-1, HOOK_END], y=0.136, size=76, leading=1.24, accent=GOLD, out=0.1),
        one("{6} 세 개 남기고 다시", HOOK_END, t_of(L2) + 0.05),
        one("네 개! {마지막 한 번}", t_of(L2) + 0.05, t_of(L3)),
        one("다섯 개 전부, {50점}!", t_of(L3), END_AT + 0.25, 92),
    ]

def frame(hook, t, cache={}):
    i = min(max(int(round((t + START) * FPS)), 0), len(TL["frames"]) - 1)
    if cache.get("i") != i:  # 바탕은 네 편이 같다
        im = Image.open(f"{A.raw}/{TL['frames'][i]['f']}").convert("RGB")
        # 마지막 굴림에서 놀이판 안으로만 천천히 다가간다
        u = ease((t - t_of(M["roll3"])) / 1.6) - ease((t - t_of(L3) + 0.15) / 0.4)
        z = 1 + 0.05 * max(0, u); w, h = im.size
        cx, cy = w * 0.5, 0
        box = (cx - cx / z, cy - cy / z, cx + (w - cx) / z, cy + (h - cy) / z)
        ph = round(h * W / w)
        pic = im.resize((W, ph), Image.LANCZOS, box=box)
        # 위 띠: 같은 장면의 윗부분을 뒤집어 크게 흐린 빛. 합성 배경을 따로 쓰지 않는다
        band = pic.crop((60, 120, W - 60, 120 + TOP)).transpose(Image.FLIP_TOP_BOTTOM).resize((W // 8, TOP // 8)).filter(ImageFilter.GaussianBlur(9)).resize((W, TOP), Image.BICUBIC)
        band = Image.blend(band, Image.new("RGB", band.size, (2, 10, 22)), 0.62)
        base = Image.new("RGB", (W, H), (2, 10, 22)); base.paste(pic, (0, TOP)); base.paste(band, (0, 0))
        cache.update(i=i, base=base)
    img = cache["base"].copy()
    for c in caps(hook): img = draw_text_item(img, c, t)
    if t < t_of(L3) - 0.1:  # 요트 말풍선이 뜨는 자리라 그때는 비운다
        d = ImageDraw.Draw(img); f = font("SemiBold", 38); s = "yachtdicelab.app"
        d.text(((W - d.textlength(s, font=f)) / 2, 366), s, font=f, fill=CREAM)
    img = draw_endcard(img, dict(t=[END_AT, DUR], y=0.44, dim=0.8, tint=(2, 10, 22), cta="가입·설치 없이 바로 한 판", url="yachtdicelab.app", note="재현한 장면이에요. 결과는 판마다 달라요.", **{"in": 0.35}), t)
    return draw_text_item(img, dict(text="이번엔 {당신 차례}", t=[END_AT + 0.25, DUR + 1], y=0.139, size=92, accent=GOLD), t)

# ---- 소리 ----------------------------------------------------------------------------------------------------
SR = 48000
def read(path, ss=0, dur=None):
    cut = ["-ss", str(ss)] + (["-t", str(dur)] if dur else [])
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", path, *cut, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(r, np.float32).reshape(-1, 2).astype(np.float64)
def onset(x, th=0.12):
    a = np.abs(x).max(axis=1); return x[max(0, int(np.argmax(a > th * a.max())) - 70):]
def cut(x, sec, tail=0.03):
    x = x[: int(sec * SR)].copy(); n = min(len(x), int(tail * SR)); x[-n:] *= np.linspace(1, 0, n)[:, None]; return x
def tape(x, r):
    p = np.arange(0, len(x) - 1, r); return np.stack([np.interp(p, np.arange(len(x)), x[:, c]) for c in (0, 1)], axis=1)
def unit(x): return x / max(1e-9, np.abs(x).max())

def sound(path):
    k = lambda n, sec=None, r=1.0: unit(cut(tape(onset(read(f"{A.sounds}/{n}.mp3")), r), sec or 9))
    n = int(DUR * SR); fx = np.zeros((n, 2)); mus = np.zeros((n, 2))
    def put(bus, x, t, g, pan=0.0):
        i = int(t * SR); a = max(0, -i); m = min(len(x), n - i)
        if m > a: bus[i + a : i + m] += x[a:m] * g * np.array([1 - max(0, pan), 1 + min(0, pan)])
    # 주사위: 게임이 알린 부딪힘마다 실제 주사위·나무 녹음 한 번
    knocks = [k(f"casino-audio/die-throw-{i}", 0.16) for i in (1, 2, 3, 4)] + [k(f"impact-sounds/impactWood_light_00{i}", 0.14) for i in (0, 2)]
    last = -1
    hits = sorted((e for e in TL["fx"] if e["type"] in ("impact", "land") and e["o"] is not None), key=lambda e: e["o"])
    for j, e in enumerate(hits):
        t = t_of(e["o"]); s = min(1, (e["strength"] or 1) / 14)
        if s < 0.06 or t - last < 0.018: continue
        last = t; put(fx, tape(knocks[(e["id"] * 2 + j) % len(knocks)], 0.92 + 0.05 * (j % 4)), t, 0.2 + 0.75 * s, ((e["x"] or 215) - 215) / 420)
    for m in ("roll2", "roll3"): put(fx, k("casino-audio/dice-grab-2", 0.4), t_of(M[m]) - 0.12, 0.35)
    for m, c in (("hold1", 3), ("hold2", 1)):
        for i in range(c): put(fx, k(f"casino-audio/chip-lay-{i + 1}", 0.25), t_of(M[m]) + 0.2 * i + 0.02, 0.5)
    # 음악: 첼로 짧은 활 연주가 점점 촘촘해지고, 마지막 굴림 끝에 비운 뒤 등장 음악의 화음이 착지에 닿는다
    v = f"{A.vsco}/VSCO-2-CE"; note = lambda p, rr=1, dyn=1: unit(cut(onset(read(f"{v}/Strings/Cello Section/spic/spic_{p}_v{dyn}_RR{rr}.wav")), 0.7, 0.2))
    seq = [("D2", 0.9), ("A2", 0.55), ("D2", 0.7), ("F2", 0.6)]; notes = {(p, r): note(p, r) for p, _ in seq for r in (1, 2)}
    t, j, stop = 0.0, 0, t_of(L3) - 0.32
    while t < stop:
        p, g = seq[j % 4]; put(mus, notes[(p, j % 2 + 1)], t, g * (0.10 + 0.12 * t / stop)); j += 1
        t += 0.5 if t < t_of(M["roll2"]) else 0.375 if t < t_of(M["roll3"]) else 0.25
    timp = unit(cut(onset(read(f"{v}/Percussion/Timpani/Timpani1_Hit_v3_rr1_Sum.wav")), 1.6, 0.6)); put(mus, timp, t_of(L2) + 0.02, 0.2)
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../src/lab/crane/sounds")
    at, length, chord = json.load(open(f"{root}/sprite-map.json"))["arrival"]["appear3"]
    lead = 0.3; put(mus, unit(read(f"{root}/arrival.mp3", at + chord - lead, length - chord + lead)) * np.minimum(1, np.arange(int((length - chord + lead) * SR)) / (0.25 * SR))[:, None][: int((length - chord + lead) * SR)], t_of(L3) - lead, 0.8)
    put(fx, k("rpg-audio/handleCoins2", 1.2), t_of(M["record"]) + 0.15, 0.4)
    mix = fx * 1.5 + mus; mix[-int(0.5 * SR):] *= np.linspace(1, 0, int(0.5 * SR))[:, None]
    raw = path + ".f32"; mix.astype(np.float32).tofile(raw); src = ["-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", raw]
    # 두 번 재기: 먼저 크기를 재고 그 값으로 맞춘 뒤 최고점을 누른다
    m = subprocess.run(["ffmpeg", "-hide_banner", *src, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
    lvl = float(json.loads(m[m.rindex("{"):])["input_i"])
    subprocess.run(["ffmpeg", "-y", "-v", "error", *src, "-af", f"volume={-14 - lvl + 0.6:.2f}dB,alimiter=limit=0.76:level=disabled:attack=2:release=60", path], check=True); os.remove(raw)

os.makedirs(A.out, exist_ok=True)
names = A.only.split(",") if A.only else list(HOOKS)
if A.still:
    for nme in names:
        for t in map(float, A.still.split(",")): frame(nme, t).save(f"{A.out}/still-{nme}-{t:05.2f}.jpg", quality=90)
    print(f"{DUR=:.2f} {HOOK_END=:.2f} {END_AT=:.2f}", M, L1, L2, L3); sys.exit()
wav = f"{A.out}/sound.wav"
if not A.mute: sound(wav)
enc = {}
for nme in names:
    enc[nme] = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", *([] if A.mute else ["-i", wav, "-c:a", "aac", "-b:a", "192k"]),
        "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-t", f"{DUR:.3f}", "-movflags", "+faststart", f"{A.out}/{nme}.mp4"], stdin=subprocess.PIPE)
for i in range(int(DUR * FPS)):
    t = i / FPS; shared = None
    for nme in names:  # 첫 문장이 사라진 뒤에는 네 편의 그림이 같으므로 한 번만 그린다
        if t > HOOK_END: shared = shared or frame(nme, t).tobytes(); enc[nme].stdin.write(shared)
        else: enc[nme].stdin.write(frame(nme, t).tobytes())
for p in enc.values(): p.stdin.close(); p.wait()
print("wrote", ", ".join(names), f"{DUR:.2f}s")
