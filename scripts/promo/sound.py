#!/usr/bin/env python3
"""홍보 영상 사운드 설계기 (MARKETING-KNOWLEDGE-1). 전부 코드로 합성한다: 외부 음원·샘플·글꼴 없이 만들어 상업 이용 권한 문제가 없다.

층(stem)을 따로 설계한 뒤 합친다:
  dice     주사위 충돌음: 게임이 알리는 충돌(impact) 이벤트마다 1타. 강도(strength)별로 딸깍(고음 노이즈) + 몸통(감쇠 사인) + 낮은 쿵(세게 칠 때).
           슬로모션 구간은 같은 충돌을 낮고 길게(속도 비례로 피치를 내리고 꼬리를 늘림). 스테레오 위치는 화면 x.
  whoosh   굴림 시작의 공기 가르는 소리.
  ui       주사위 고정 틱, 기록 확정음.
  ambience 보드의 공기(천국: 높고 넓은 바람결, 지옥: 낮은 울림)
  tension  마지막 굴림 직전 상승 노이즈 + 심장박동 + 역재생 스웰, 그리고 "순간 정적"(스톱다운): 결과 직전 모든 층을 아주 짧게 비운다.
  sting    성취(요트) 음향: 종소리 화음 + 반짝임 + 저음 붐 + 긴 잔향.
  music    저음량 패드와 소박한 모티프. 긴장 구간은 열린 화음, 성취 시 장조로 해소.
믹스: 층별 게인 → 주사위 층으로 음악 덕킹 → 소프트 리미터 → ffmpeg loudnorm(-14 LUFS 목표, TP -1.5).
사용: python3 scripts/promo/sound.py <edl.json>   EDL의 "sound" 항목을 읽어 edl["audio"] 경로에 WAV를 쓴다.
의존: numpy, scipy. 귀로 듣는 품질은 이 스크립트가 판정하지 못한다(OWNER 몫). 에이전트는 파형·라우드니스·동기화만 확인한다.
"""
import json, math, os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 48000
rng = np.random.default_rng(20261215)

def n_of(sec): return int(round(sec * SR))
def tgrid(sec): return np.arange(n_of(sec)) / SR
def bp(x, lo, hi, order=2): return sosfilt(butter(order, [lo, hi], btype="band", fs=SR, output="sos"), x)
def lp(x, f, order=2): return sosfilt(butter(order, f, btype="low", fs=SR, output="sos"), x)
def hp(x, f, order=2): return sosfilt(butter(order, f, btype="high", fs=SR, output="sos"), x)
def noise(n): return rng.standard_normal(n).astype(np.float64)
def dB(x): return 10 ** (x / 20)

class Stem:
    def __init__(self, dur): self.L = np.zeros(n_of(dur)); self.R = np.zeros(n_of(dur))
    def add(self, sig, t, pan=0.0, gain=1.0):
        i = int(round(t * SR))
        if i >= len(self.L) or i + len(sig) <= 0: return
        a, b = max(0, -i), min(len(sig), len(self.L) - i)
        g = gain * np.array([math.cos((pan + 1) * math.pi / 4), math.sin((pan + 1) * math.pi / 4)])
        self.L[i + a:i + b] += sig[a:b] * g[0]; self.R[i + a:i + b] += sig[a:b] * g[1]
    def stereo(self): return np.stack([self.L, self.R], axis=1)

def reverb_ir(sec=1.6, decay=3.0, bright=0.6):
    n = n_of(sec); t = np.arange(n) / SR
    out = []
    for _ in range(2):
        x = noise(n) * np.exp(-decay * t / sec * 3.2)
        x = lp(x, 9000 * bright + 2500) ; out.append(x)
    ir = np.stack(out, axis=1); ir[:int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))[:, None]
    return ir / np.sqrt((ir ** 2).sum())

def reverb(st, ir, wet):
    n = len(st)
    out = np.stack([fftconvolve(st[:, c], ir[:, c])[:n] for c in range(2)], axis=1)
    return st * (1 - wet) * 0 + out * wet  # 건조음은 호출 쪽에서 합산

# ---- 개별 음 합성 -------------------------------------------------------------------------------------
def clack(strength, die_id, slow=1.0):
    """주사위 충돌 1타. slow: 1=보통, 작을수록 슬로모션(낮고 길게)."""
    r = np.random.default_rng(1000 + int(die_id or 0) * 7 + int(strength * 10))
    amp = min(1.0, strength / 16.0) ** 0.85
    pitch = (0.55 + 0.45 * slow)  # 슬로모션 피치 하강
    dur = 0.16 + 0.35 * (1 - slow)
    n = n_of(dur); t = np.arange(n) / SR
    f1 = (430 + 90 * (die_id or 0) % 340 + r.uniform(-30, 30)) * pitch
    body = np.sin(2 * np.pi * f1 * t) * np.exp(-t / (0.022 / pitch)) + 0.5 * np.sin(2 * np.pi * f1 * 2.31 * t) * np.exp(-t / (0.011 / pitch))
    click = bp(noise(n), 1800 * pitch, 5200 * pitch, 2) * np.exp(-t / (0.007 / pitch))
    thud = np.sin(2 * np.pi * (95 * pitch) * t) * np.exp(-t / (0.05 / pitch)) * (strength / 16.0) ** 1.4
    sig = amp * (0.55 * body + 0.75 * click + 0.9 * thud)
    return sig * 0.9

def whoosh(dur=0.5):
    n = n_of(dur); t = np.arange(n) / SR
    x = noise(n)
    out = np.zeros(n)
    # 중심 주파수가 오르내리는 대역 노이즈(블록 단위로 근사)
    blk = 480
    for i in range(0, n, blk):
        u = i / n; f = 500 + 2600 * math.sin(math.pi * u) ** 1.2
        out[i:i + blk] = bp(x[i:i + blk + 1024], f * 0.7, f * 1.3, 2)[:min(blk, n - i)]
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2
    return out * env * 0.5

def tick(freq=2300):
    n = n_of(0.05); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * freq * t) * np.exp(-t / 0.004) * 0.6 + bp(noise(n), 3000, 7000) * np.exp(-t / 0.003) * 0.35)

def pop(freq=660):
    n = n_of(0.16); t = np.arange(n) / SR
    return np.sin(2 * np.pi * freq * t * (1 + 0.25 * np.exp(-t / 0.03))) * np.exp(-t / 0.05) * 0.6

def bell(freq, dur=2.6, bright=1.0):
    n = n_of(dur); t = np.arange(n) / SR
    mod = np.sin(2 * np.pi * freq * 3.5 * t) * np.exp(-t / 0.18) * 2.2 * bright
    x = np.sin(2 * np.pi * freq * t + mod) * np.exp(-t / (dur * 0.33))
    x += 0.35 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t / (dur * 0.22))
    return x * np.minimum(1, t / 0.003)

def sparkle(dur=2.0):
    n = n_of(dur); out = np.zeros(n)
    for _ in range(26):
        t0 = rng.uniform(0, dur * 0.8); f = rng.choice([2093, 2637, 3136, 3951, 4699, 5274]) * rng.choice([1, 1, 2])
        m = n_of(0.45); tt = np.arange(m) / SR
        s = np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.09) * rng.uniform(0.1, 0.35)
        i = n_of(t0); out[i:i + m] += s[:max(0, min(m, n - i))]
    return out

def boom(dur=1.4):
    n = n_of(dur); t = np.arange(n) / SR
    f = 46 + 70 * np.exp(-t / 0.12)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t / 0.42) * 0.9

def reverse_swell(dur=1.2):
    n = n_of(dur); t = np.arange(n) / SR
    # 시간에 따라 컷오프가 오르는 효과: 세 대역(900·1800·3400 Hz 이상)을 시간 순서로 크로스페이드한다
    u = t / dur
    nz = noise(n)
    w = [np.clip(1 - 2 * u, 0, 1), 1 - np.abs(2 * u - 1), np.clip(2 * u - 1, 0, 1)]
    x = sum(hp(nz, f) * wi for f, wi in zip((900, 1800, 3400), w)) * u ** 2.2
    return x * 0.55

def heartbeat(dur, bpm_a=62, bpm_b=96):
    n = n_of(dur); out = np.zeros(n); t = 0.0
    while t < dur:
        u = t / dur; bpm = bpm_a + (bpm_b - bpm_a) * u; period = 60 / bpm
        for off, g in ((0, 1.0), (0.17 * period, 0.65)):
            m = n_of(0.16); tt = np.arange(m) / SR
            s = np.sin(2 * np.pi * 52 * tt * (1 + 0.5 * np.exp(-tt / 0.03))) * np.exp(-tt / 0.055) * g * (0.35 + 0.65 * u)
            i = n_of(t + off)
            if i < n: out[i:i + m] += s[:max(0, min(m, n - i))]
        t += period
    return out

def pad(freqs, dur, bright=0.5, attack=1.2, release=1.5):
    n = n_of(dur); t = np.arange(n) / SR; out = np.zeros(n)
    for f in freqs:
        for det in (-0.07, 0.0, 0.07):
            ph = rng.uniform(0, 2 * np.pi)
            out += (2 * ((f * (1 + det / 100) * t + ph / (2 * np.pi)) % 1) - 1) * 0.25  # 톱니파
    out = lp(out, 600 + 2600 * bright, 2)
    env = np.minimum(1, t / attack) * np.minimum(1, np.maximum(0, (dur - t) / release))
    return out * env / max(1, len(freqs)) ** 0.5

def pluck(freq, dur=1.8):
    n = n_of(dur); N = int(SR / freq); buf = rng.uniform(-1, 1, N); out = np.zeros(n)
    for i in range(n):
        out[i] = buf[i % N]
        buf[i % N] = 0.5 * (buf[i % N] + buf[(i + 1) % N]) * 0.9965
    return lp(out, 3800, 2) * 0.7

def midi(m): return 440 * 2 ** ((m - 69) / 12)

# ---- 장면 매핑 -----------------------------------------------------------------------------------------
def edit_time_of_src(edl, s):
    """원본 출력 시각 s → 편집 출력 시각. segments 없으면 offset만."""
    segs = edl.get("segments")
    if not segs: return s - edl.get("offset", 0.0)
    for g in segs:
        c, d = g["src"]
        if c <= s <= d: a, b = g["out"]; return a + (s - c) / (d - c) * (b - a)
    return None

def local_speed(tl, s):
    """원본 시각 s에서의 재생 속도(가상 시간 / 출력 시간)."""
    fr = tl["frames"]; fps = tl["fps"]
    i = min(max(int(s * fps), 1), len(fr) - 1)
    return (fr[i]["v"] - fr[i - 1]["v"]) / (1000 / fps)

def render(edl_path):
    edl = json.load(open(edl_path)); sd = edl["sound"]
    tl = json.load(open(edl["source"].replace("{RAW}", os.environ.get("PROMO_RAW", "/tmp/raw")))); dur = edl["duration"]
    S = {k: Stem(dur) for k in ("dice", "whoosh", "ui", "amb", "tension", "sting", "music")}
    ev = []
    for e in tl["fx"]:
        t = edit_time_of_src(edl, e["o"]) if e.get("o") is not None else None
        if t is not None and 0 <= t < dur: ev.append((t, e))
    pan_of = lambda e: float(np.clip(((e.get("x") or 270) / 540 - 0.5) * 1.4, -0.8, 0.8))
    # 주사위 충돌
    gain_dice = sd.get("dice", 1.0)
    for t, e in ev:
        if e["type"] == "impact":
            sp = local_speed(tl, e["o"])
            slow = float(np.clip(sp, 0.12, 1.0))
            S["dice"].add(clack(e["strength"] or 4, e["id"], slow), t, pan_of(e), gain_dice)
        elif e["type"] == "roll" and sd.get("whoosh", 0) > 0:
            S["whoosh"].add(whoosh(0.55), t - 0.04, 0, sd["whoosh"])
        elif e["type"] == "hold" and sd.get("ui", 0) > 0:
            S["ui"].add(tick(2100 + 170 * (len([1 for tt, ee in ev if ee['type'] == 'hold' and tt <= t]))), t, 0, sd["ui"])
    # 수동 큐
    for c in sd.get("cues", []):
        t = c["t"]; k = c["type"]
        if k == "pop": S["ui"].add(pop(c.get("f", 660)), t, 0, c.get("g", 0.6))
        elif k == "tick": S["ui"].add(tick(c.get("f", 2300)), t, 0, c.get("g", 0.6))
        elif k == "whoosh": S["whoosh"].add(whoosh(c.get("d", 0.5)), t, 0, c.get("g", 0.6))
        elif k == "reverse": S["tension"].add(reverse_swell(c.get("d", 1.2)), t - c.get("d", 1.2), 0, c.get("g", 0.7))
        elif k == "heartbeat": S["tension"].add(heartbeat(c["d"], c.get("a", 62), c.get("b", 96)), t, 0, c.get("g", 0.8))
        elif k == "sting":
            g = c.get("g", 1.0); notes = c.get("notes", [72, 76, 79, 83, 86])
            for j, m in enumerate(notes): S["sting"].add(bell(midi(m), 2.8), t + 0.045 * j, (j - 2) * 0.12, 0.34 * g)
            S["sting"].add(sparkle(2.2), t + 0.05, 0, 0.5 * g)
            S["sting"].add(boom(1.5), t, 0, 0.9 * g)
        elif k == "ambience":
            n = n_of(c["d"]); tt = np.arange(n) / SR
            base = lp(noise(n), c.get("lp", 1400), 2) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.11 * tt + 1.3))
            air = hp(noise(n), 3500) * 0.12 * (0.5 + 0.5 * np.sin(2 * np.pi * 0.07 * tt))
            env = np.minimum(1, tt / 1.0) * np.minimum(1, np.maximum(0, (c["d"] - tt) / 1.2))
            S["amb"].add((base + air) * env, t, 0, c.get("g", 0.25))
        elif k == "pad":
            S["music"].add(pad([midi(m) for m in c["notes"]], c["d"], c.get("bright", 0.5), c.get("attack", 1.0), c.get("release", 1.3)), t, 0, c.get("g", 0.35))
        elif k == "pluck":
            S["music"].add(pluck(midi(c["m"]), c.get("d", 1.6)), t, c.get("pan", 0), c.get("g", 0.5))
    # 순간 정적(스톱다운): 지정 구간의 음악·앰비언스·긴장 층을 짧은 페이드로 비운다
    gate = np.ones(n_of(dur))
    for s0, s1 in sd.get("stopdown", []):
        a, b = n_of(s0), n_of(s1); f = n_of(0.012)
        gate[max(0, a - f):a] = np.linspace(1, 0, min(f, a))
        gate[a:b] = 0
        gate[b:b + n_of(0.03)] = np.linspace(0, 1, min(n_of(0.03), len(gate) - b))
    for k in ("amb", "music", "tension"):
        S[k].L *= gate; S[k].R *= gate
    # 잔향: 성취·종소리는 길게, 주사위는 짧은 방
    ir_long, ir_room = reverb_ir(2.4, 2.6, 0.7), reverb_ir(0.35, 2.4, 0.5)
    mixed = {}
    for k, st in S.items():
        x = st.stereo()
        if k == "sting": x = x * 0.55 + reverb(x, ir_long, 0.9)
        elif k == "dice": x = x * 0.85 + reverb(x, ir_room, 0.55)
        elif k == "music": x = x * 0.8 + reverb(x, ir_long, 0.25)
        mixed[k] = x
    # 덕킹: 주사위·UI 층의 포락선으로 음악·앰비언스를 낮춘다
    n = len(gate)
    env = np.abs(mixed["dice"]).max(axis=1) + np.abs(mixed["ui"]).max(axis=1)
    env = np.convolve(env, np.ones(n_of(0.02)) / n_of(0.02), mode="same")
    env = fftconvolve(env, np.exp(-np.arange(n_of(0.25)) / n_of(0.08)) / n_of(0.08))[:n]
    duck = 1 - np.clip(env * 5.0, 0, sd.get("duck", 0.5))
    for k in ("music", "amb"): mixed[k] = mixed[k] * duck[:, None]
    gains = sd.get("gains", {})
    mix = sum(mixed[k] * gains.get(k, 1.0) for k in mixed)
    mix = np.tanh(mix * 1.1) / np.tanh(1.1)  # 부드러운 리미팅
    fade = np.minimum(1, np.arange(n) / n_of(0.01)) * np.minimum(1, (n - np.arange(n)) / n_of(sd.get("fade_out", 0.5)))
    mix = mix * fade[:, None]
    out = edl["audio"]; os.makedirs(os.path.dirname(out), exist_ok=True)
    raw = out + ".raw.wav"
    write_wav(raw, mix)
    # 라우드니스 정규화(두 번 측정 없이 단일 패스): 쇼츠·릴스 권장 근처 -14 LUFS, TP -1.5
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-af", f"loudnorm=I={sd.get('lufs', -14)}:TP=-2.5:LRA=11,alimiter=limit=0.79:level=disabled", "-ar", "48000", out], check=True)
    os.remove(raw)
    if sd.get("stems_dir"):
        os.makedirs(sd["stems_dir"], exist_ok=True)
        for k, x in mixed.items(): write_wav(f"{sd['stems_dir']}/{edl['name']}-{k}.wav", x)
    print("wrote", out)

def write_wav(path, x):
    import wave
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

if __name__ == "__main__":
    render(sys.argv[1])
