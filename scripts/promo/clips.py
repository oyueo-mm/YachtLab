"""홍보 영상 소리 공용: CC0 녹음 읽기·자르기·놓기·크기 맞추기 (PROMO-HOOKS-1). 합성음은 만들지 않는다."""
import json, os, subprocess
import numpy as np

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
class Bus:
    def __init__(self, sec): self.x = np.zeros((int(sec * SR), 2))
    def put(self, x, t, g, pan=0.0):
        n = len(self.x); i = int(t * SR); a = max(0, -i); m = min(len(x), n - i)
        if m > a: self.x[i + a : i + m] += x[a:m] * g * np.array([1 - max(0, pan), 1 + min(0, pan)])
def finish(mix, path):
    mix = mix.copy()
    mix[-int(0.5 * SR):] *= np.linspace(1, 0, int(0.5 * SR))[:, None]
    raw = path + ".f32"; mix.astype(np.float32).tofile(raw); src = ["-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", raw]
    # 두 번 재기: 먼저 크기를 재고 그 값으로 맞춘 뒤 최고점을 누른다
    m = subprocess.run(["ffmpeg", "-hide_banner", *src, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
    lvl = float(json.loads(m[m.rindex("{"):])["input_i"]); gain = -14 - lvl + 0.6
    for _ in range(3):  # 부딪힘이 뾰족하면 최고점을 누른 만큼 작아진다. -16보다 작으면 모자란 만큼 더 올린다
        subprocess.run(["ffmpeg", "-y", "-v", "error", *src, "-af", f"volume={gain:.2f}dB,alimiter=limit=0.76:level=disabled:attack=2:release=60", path], check=True)
        m = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr
        out = float(m[m.rindex("I:") + 2:].split()[0])  # qc.py와 같은 측정기
        if out >= -16: break
        gain += -15 - out
    os.remove(raw)
