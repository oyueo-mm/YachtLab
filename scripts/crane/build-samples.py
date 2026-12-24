#!/usr/bin/env python3
"""
Builds the draw machine's sound files from CC0 recordings (docs/operations/DRAW-SOUND-1.md lists where each came from).

  python3 -I scripts/crane/build-samples.py <kenney dir> <vsco dir> [<vsco dir> ...] --out src/lab/crane/sounds [--wav <dir>]

kenney: the `public/sounds` folder of npm `game-sound-effects@0.2.5` (only Kenney's packs in it are read)
vsco:   the `package` folders of npm `@minicut/music-samples-1` and `-2` (VSCO-2-CE and VCSL)

Two sprites come out (one download each, decoded once) and `sprite-map.json` with where every clip sits. A short click opens each sprite:
MP3 decoders differ in how much silence they add in front, so the player finds that click and measures every clip from it.
Needs numpy, scipy and ffmpeg.
"""
import argparse, glob, json, os, re, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, resample_poly, fftconvolve

SR = 44100
ap = argparse.ArgumentParser(); ap.add_argument("kenney"); ap.add_argument("vsco", nargs="+"); ap.add_argument("--out", required=True); ap.add_argument("--wav")
A = ap.parse_args(); rng = np.random.default_rng(1224)


def read(path):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(r, np.float32).astype(np.float64)

def filt(x, kind, hz, order=2): return sosfilt(butter(order, hz, kind, fs=SR, output="sos"), x)
def lp(x, hz, o=2): return filt(x, "lowpass", hz, o)
def hp(x, hz, o=2): return filt(x, "highpass", hz, o)
def pitch(x, ratio):
    """Higher and shorter (ratio > 1) or lower and longer, like a tape."""
    if abs(ratio - 1) < 1e-4: return x
    x = lp(x, 20000 / ratio, 4) if ratio > 1.02 else x
    return np.interp(np.arange(0, len(x) - 1, ratio), np.arange(len(x)), x)
def fade(x, i=0.0005, o=0.02):
    y = x.copy(); a, b = max(1, int(i * SR)), max(1, min(len(x), int(o * SR))); y[:a] *= np.linspace(0, 1, a); y[-b:] *= np.linspace(1, 0, b) ** 1.5; return y
def norm(x, peak): return x * (peak / max(1e-9, np.abs(x).max()))
def onset(x, pre=0.0015, th=0.12):
    """Cut the silence in front, so a click sounds when the part moves."""
    i = int(np.argmax(np.abs(x) > th * np.abs(x).max())); return x[max(0, i - int(pre * SR)):]
_k = {}
def k(name, dur=None, p=1.0, peak=1.0, lo=None, hi=None, start=0.0):
    """One Kenney recording: starts at its attack, optionally cut, pitched and filtered."""
    if name not in _k: _k[name] = onset(read(os.path.join(A.kenney, name + ".mp3")))
    x = pitch(_k[name][int(start * SR):], p)
    if lo: x = hp(x, lo)
    if hi: x = lp(x, hi)
    if dur: x = x[: int(dur * SR)]
    return norm(fade(x, o=min(0.06, len(x) / SR * 0.5)), peak)
def mix(sec, *parts):
    """parts: (clip, at seconds, gain)"""
    o = np.zeros(int(sec * SR))
    for x, at, g in parts:
        i = int(at * SR); n = min(len(x), len(o) - i)
        if n > 0: o[i : i + n] += x[:n] * g
    return o

# ------------------------------------------------------------------------------------------------------------------ the machine
M, LOOP = {}, {}
def one(name, x, peak, tail=0.03): M[name] = norm(fade(hp(x, 70), o=tail), peak)

# a coin goes in, runs down the chute and trips the switch: the machine wakes
one("power", mix(1.15, (k("casino-audio/chips-stack-1", p=0.8), 0, 0.5), (k("rpg-audio/handleCoins2", p=0.92), 0.05, 0.75), (k("casino-audio/chip-lay-1", p=0.86), 0.33, 0.35), (k("casino-audio/chip-lay-2", p=0.8), 0.43, 0.3),
    (k("ui-audio/switch17", p=0.8), 0.58, 0.9), (k("impact-sounds/impactMetal_medium_001", p=0.8), 0.58, 0.45), (k("ui-audio/switch27"), 0.78, 0.4)), 0.72, 0.1)
for i, (n, p) in enumerate((("switch10", 1.0), ("switch24", 1.12), ("switch28", 0.9))):
    one(f"stick{i}", mix(0.12, (k("ui-audio/" + n, 0.1, p, hi=6500), 0, 1)), 0.5)
    one(f"stickS{i}", mix(0.1, (k("ui-audio/" + n, 0.07, p * 0.84, hi=3000), 0, 1)), 0.34)
one("endStop", mix(0.3, (k("impact-sounds/impactMetal_medium_002", p=0.9), 0, 0.8), (k("rpg-audio/bookPlace1", p=0.8, start=0.045), 0.004, 0.7)), 0.6)
one("stop", mix(0.32, (k("ui-audio/switch22", p=0.82, hi=4500), 0, 0.8), (k("rpg-audio/bookPlace2", p=1.1, start=0.04), 0.02, 0.45)), 0.5)
one("buttonDown", mix(0.3, (k("ui-audio/click2"), 0, 0.55), (k("ui-audio/switch16"), 0.002, 0.9), (k("rpg-audio/bookPlace3", p=0.9, start=0.025), 0.003, 0.5)), 0.85)
one("buttonUp", mix(0.18, (k("ui-audio/switch18", 0.12, 1.25), 0, 0.8), (k("ui-audio/click3"), 0.012, 0.3)), 0.48)
one("clawOpen", mix(0.5, (k("rpg-audio/metalLatch", p=0.8, hi=7000), 0, 0.6), (k("ui-audio/switch33", p=0.85, hi=6000), 0.05, 0.8), (k("impact-sounds/impactMetal_light_004", p=0.75), 0.2, 0.25)), 0.55, 0.08)
one("clawClamp", mix(0.55, (k("impact-sounds/impactMetal_medium_000", p=0.95), 0, 0.8), (k("rpg-audio/metalLatch", p=0.8, hi=3000), 0.004, 0.4), (k("impact-sounds/impactMetal_heavy_001", p=1.1, lo=90), 0, 0.7),
    (k("ui-audio/switch11", p=0.8), 0.13, 0.4)), 0.85, 0.12)
one("winchStart", mix(0.34, (k("ui-audio/switch20", p=0.85), 0, 0.8), (k("rpg-audio/bookPlace1", p=1.1, start=0.045), 0.02, 0.5)), 0.5)
one("winchEnd", mix(0.4, (k("rpg-audio/doorClose_1", 0.3, 1.1, hi=5000, start=0.17), 0, 0.7), (k("ui-audio/switch34", 0.22, 0.8), 0.02, 0.5)), 0.5, 0.08)

# the capsules are thin hollow plastic: a hard dry knock (die on wood, chip) with a little shell ring (light glass, pitched down)
KNOCK = ["casino-audio/die-throw-1", "casino-audio/die-throw-4", "casino-audio/dice-throw-1", "casino-audio/chip-lay-3", "impact-sounds/impactGeneric_light_000", "impact-sounds/impactGeneric_light_002"]
for v in range(6):
    kn, up = KNOCK[v], 1.75 + 0.12 * (v % 3); ring = f"impact-sounds/impactGlass_light_00{v % 5}"; tick = f"casino-audio/chips-collide-{v % 4 + 1}"
    one(f"hit-capsule-{v}", mix(0.13, (k(kn, 0.09, up, lo=250), 0, 0.9), (k(ring, 0.07, 0.95 + 0.05 * v), 0, 0.42), (k(tick, 0.03, 0.8), 0, 0.12)), 0.62)
for v in range(3):
    one(f"hit-floor-{v}", mix(0.2, (k(KNOCK[v], 0.14, 1.2), 0, 0.9), (k(f"impact-sounds/impactPlank_medium_00{v}", 0.16, 1.5), 0, 0.5), (k(f"impact-sounds/impactGlass_light_00{v}", 0.06, 0.8), 0, 0.2)), 0.62)
    one(f"hit-wall-{v}", mix(0.2, (k(f"impact-sounds/impactGlass_medium_00{v}", 0.18, 0.9), 0, 0.8), (k(KNOCK[v + 1], 0.08, 1.8, lo=300), 0, 0.5)), 0.55)
    one(f"hit-ramp-{v}", mix(0.3, (k(f"impact-sounds/impactTin_medium_00{v}", p=0.85), 0, 0.8), (k(KNOCK[v], 0.1, 1.6), 0, 0.6), (k(f"impact-sounds/impactMetal_medium_00{v}", p=0.7), 0, 0.22)), 0.68)
    one(f"hit-tray-{v}", mix(0.3, (k(KNOCK[v + 2], 0.16, 1.35), 0, 0.9), (k(f"impact-sounds/impactMetal_medium_00{v + 2}", p=0.85), 0, 0.3), (k(f"impact-sounds/impactGlass_light_00{v}", 0.08, 0.85), 0, 0.3)), 0.66)
    one(f"hit-claw-{v}", mix(0.2, (k(f"impact-sounds/impactMetal_light_00{v}", 0.16, 0.72), 0, 0.5), (k(KNOCK[v], 0.08, 1.9, lo=300), 0, 0.7)), 0.55)
    # the shells of an opened capsule land on the floor: two or three dying taps
    a, b = 0.085 + 0.012 * v, 0.15 + 0.02 * v
    one(f"shell{v}", mix(0.36, (M[f"hit-capsule-{v}"], 0, 1), (M[f"hit-capsule-{v + 1}"], a, 0.42), (M[f"hit-capsule-{(v + 3) % 6}"], b, 0.18)), 0.5)

one("capsulePress", mix(0.16, (k("ui-audio/switch15", 0.12, 0.9), 0, 0.7), (k("rpg-audio/handleSmallLeather2", 0.1, 1.2), 0.01, 0.35)), 0.55)
# the seam cracks, the lid pops off, air rushes out
one("capsuleOpen", mix(0.6, (k("ui-audio/switch12", p=0.8, hi=6000), 0, 0.3), (k("interface-sounds/drop_002", p=0.95), 0.02, 0.9), (k("casino-audio/chip-lay-3", 0.16, 1.4), 0.02, 0.6), (k("impact-sounds/impactGeneric_light_000", p=1.5), 0.02, 0.45),
    (k("rpg-audio/cloth4", 0.34, 1.3, lo=300), 0.03, 0.22)), 0.88, 0.12)
coin = lambda i, p: k("impact-sounds/impactMetal_light_00%d" % i, 0.35, p)
one("coins", mix(1.6, *[(k("rpg-audio/handleCoins2", p=p), t, g) for t, p, g in ((0, 1.0, 0.8), (0.21, 1.12, 0.6), (0.4, 0.92, 0.7), (0.64, 1.05, 0.45))], *[(coin(i % 5, 1.55 + 0.17 * (i * 7 % 5)), 0.05 + 0.115 * i + 0.02 * (i * 3 % 4), 0.15 - 0.01 * i) for i in range(9)]), 0.7, 0.25)
one("tile", mix(0.06, (k("ui-audio/click3", p=1.1), 0, 1)), 0.35)

def rail(sec, rate, jit, grains, bed, bg, low, high, seed):
    """
    A moving part out of recordings: `rate` small knocks a second (rollers on rail joints, gear teeth), each another take at another strength, over
    a bed of real sliding cut into overlapping pieces. Written around a circle and filtered across the seam, so it loops. Knocks that are too
    regular (or ~100 a second) turn into a buzz; these rates and seeds are the ones a sound classifier heard as rails and a small motor.
    """
    r = np.random.default_rng(seed); n = int(sec * SR); o = np.zeros(n); b = np.zeros(n); N = round(sec * rate); L = int(0.16 * SR)
    for i in range(N): x = grains[r.integers(len(grains))]; np.add.at(o, (int((i + r.normal(0, jit)) / N * sec * SR) + np.arange(len(x))) % n, x * (0.5 + r.random()))
    for i in range(int(sec / 0.06)):
        g = bed[r.integers(len(bed))]; at = r.integers(0, max(1, len(g) - L)); y = g[at : at + L] * np.hanning(min(L, len(g) - at)); np.add.at(b, (int(i * 0.06 * SR) + np.arange(len(y))) % n, y / np.sqrt((y**2).mean() + 1e-9))
    o = o / np.sqrt((o**2).mean()) + bg * b / np.sqrt((b**2).mean())
    return norm(lp(hp(np.concatenate([o, o, o]), low), high, 3)[n : 2 * n], 0.7)
def grain(name, ms, p): return norm(fade(k(name, p=p)[: int(ms * SR / 1000)], o=ms / 1600), 1)
ROLLER = [grain("impact-sounds/impactMetal_medium_00%d" % i, 30, 0.8) for i in range(5)]; TOOTH = [grain("ui-audio/switch%d" % i, 25, 0.65) for i in (10, 11, 16, 22, 23, 24, 25, 27)]
SLIDE = [k("casino-audio/card-slide-%d" % i, lo=250) for i in (4, 6, 7, 8)]; RUB = [k("rpg-audio/cloth%d" % i, lo=200) for i in (1, 2, 4)]
LOOP["loop-x"] = rail(2.4, 60, 0.12, ROLLER, SLIDE, 1.2, 200, 4500, 2)
LOOP["loop-z"] = rail(2.4, 56, 0.12, [pitch(g, 0.88) for g in ROLLER], SLIDE, 1.4, 180, 3800, 2)
LOOP["loop-down"] = rail(1.8, 66, 0.1, TOOTH, RUB, 0.3, 210, 4000, 2)
LOOP["loop-up"] = rail(2.0, 48, 0.1, TOOTH, RUB, 0.4, 180, 3400, 2)

# ------------------------------------------------------------------------------------------------ the arrival: a real small orchestra
def files(pat): return sorted(sum((glob.glob(os.path.join(d, "VSCO-2-CE", pat), recursive=True) for d in A.vsco), []))
def named(pat, rx):
    """{midi: file} from the note in the file name (VSCO counts octaves so that C3 is middle C)."""
    S = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11); o = {}
    for f in files(pat):
        m = re.search(rx, os.path.basename(f))
        if m: o[S[m[1]] + (m[2] == "#") + 12 * (int(m[3]) + 2)] = f
    return o
NOTE = r"_([A-G])(#?)(\d)_"
INST = {
    "piano": {21 + 2 * int(re.search(r"_(\d+)\.wav", f)[1]): f for f in files("Keys/Upright Piano/*.wav")},
    "violins": named("Strings/Violin Section/susVib/*_v2.wav", NOTE), "cellos": named("Strings/Cello Section/susvib/*_v3_1.wav", NOTE), "spic": named("Strings/Cello Section/spic/*_v2_RR1.wav", NOTE),
    "spicB": named("Strings/Cello Section/spic/*_v2_RR2.wav", NOTE), "horn": named("Brass/F Horn/sus/*_v3_1.wav", NOTE), "trombone": named("Brass/Tenor Trombone/sus/*_v3_1.wav", NOTE), "tuba": named("Brass/Tuba/sus/*_v2_rr1_Mid.wav", NOTE),
}
assert all(INST.values()), {a: len(b) for a, b in INST.items()}
_n = {}
def note(inst, midi, sec, gain, skip=None, att=0.004, rel=0.3):
    """One played note: the nearest recorded pitch, moved at most a few semitones. `skip` starts inside the note (past a slow attack)."""
    src = min(INST[inst], key=lambda m: abs(m - midi)); f = INST[inst][src]
    if f not in _n:
        x = read(f); x = onset(x, 0.004, 0.06 if inst in ("piano", "spic", "spicB") else 0.15); _n[f] = x / (np.sqrt(np.mean(x[: int(1.5 * SR)] ** 2)) + 1e-9) * 0.1
    x = pitch(_n[f][int((skip or 0) * SR):], 2 ** ((midi - src) / 12))[: int((sec + rel) * SR)]
    return fade(x, att, rel) * gain
ROOM = None
def room(sec=1.9):
    """A hall for the players: decaying noise, different in each ear."""
    global ROOM
    if ROOM is None:
        t = np.arange(int(sec * SR)) / SR; ROOM = [lp(hp(rng.normal(0, 1, len(t)) * np.exp(-t / 0.42) * (1 - np.exp(-t / 0.012)), 180), 5200) for _ in range(2)]; ROOM = [r / np.sqrt((r**2).sum()) for r in ROOM]
    return ROOM
PAN = dict(piano=-0.12, violins=-0.42, cellos=0.4, spic=0.35, spicB=0.45, horn=-0.25, trombone=0.3, tuba=0.15)
class Score:
    def __init__(s, sec): s.n = int(sec * SR); s.d = np.zeros((2, s.n)); s.w = np.zeros(s.n)
    def add(s, x, at, pan=0.0, wet=0.3, g=1.0):
        i = int(at * SR); x = x[: max(0, s.n - i)] * g; a = (pan + 1) * np.pi / 4
        s.d[0, i : i + len(x)] += x * np.cos(a) * 1.4; s.d[1, i : i + len(x)] += x * np.sin(a) * 1.4; s.w[i : i + len(x)] += x * wet
    def play(s, inst, midis, at, sec, g, wet=0.3, **kw):
        for j, m in enumerate(midis if isinstance(midis, (list, tuple)) else [midis]): s.add(note(inst, m, sec, g, **kw), at, PAN[inst] + 0.05 * (j % 3 - 1), wet)
    def swell(s, inst, midis, at, sec, g, curve=2.2, wet=0.35):
        """A crescendo that stops at at+sec."""
        for j, m in enumerate(midis): x = note(inst, m, sec, 1, att=0.05, rel=0.09); s.add(x * (0.06 + 0.94 * np.minimum(1, np.arange(len(x)) / (sec * SR)) ** curve), at, PAN[inst] + 0.06 * (j % 3 - 1), wet, g)
    def out(s, peak, tail):
        o = np.stack([s.d[c] + fftconvolve(s.w, room()[c])[: s.n] for c in range(2)]); o = np.stack([hp(c, 45) for c in o]); o = np.tanh(o / np.abs(o).max() * 1.35); f = int(tail * SR); o[:, -f:] *= np.linspace(1, 0, f) ** 1.6
        return o * peak / np.abs(o).max()
hit = lambda f, at0=0.004: (lambda x: x / np.abs(x).max())(onset(read(f), at0))
TIMP = hit(files("Percussion/Timpani/Timpani3_Hit_v3_rr1*")[0]); DRUM = hit(files("VSCO 1 Percussion/drums/bass/bdrum_fff_1.wav")[0]); SOFT = hit(files("VSCO 1 Percussion/drums/bass/bdrum_mp_1.wav")[0])
timp = lambda midi, sec=2.0: fade(pitch(TIMP, 2 ** ((midi - 37.3) / 12))[: int(sec * SR)], o=0.7)
ting = lambda p, sec=0.2: k("impact-sounds/impactGlass_light_000", sec, p)
R, HIT = {}, {}

# common: two soft piano notes
s = Score(1.7); s.play("piano", 69, 0, 0.3, 0.5); s.play("piano", 74, 0.13, 0.7, 0.75, rel=0.6); s.play("piano", 62, 0.13, 0.6, 0.3, rel=0.5); R["appear0"] = s.out(0.5, 0.5); HIT["appear0"] = 0.13
# uncommon: a three-note rise with the violins breathing in behind it
s = Score(2.4)
for i, m in enumerate((69, 74, 78)): s.play("piano", m, i * 0.12, 0.35, 0.55 + 0.08 * i)
s.play("piano", [81, 74, 62], 0.42, 1.0, 0.6, rel=0.8); s.play("violins", [74, 78], 0.3, 1.1, 0.32, att=0.2, rel=0.8); s.add(ting(1.6), 0.42, 0.2, 0.6, 0.16); R["appear1"] = s.out(0.56, 0.8); HIT["appear1"] = 0.42
# epic: a running figure climbs over plucked-short cellos, and lands on a full chord
H = 1.5; s = Score(H + 2.5)
for i, m in enumerate((62, 66, 69, 74, 69, 74, 78, 81, 78, 81, 86)): s.play("piano", m, i * H / 11, 0.25, 0.35 + 0.035 * i)
for i, m in enumerate((50, 50, 57, 50, 57, 62)): s.play(("spic", "spicB")[i % 2], m, i * H / 6, 0.2, 0.3 + 0.07 * i)
s.swell("violins", [69, 74], 0.3, H - 0.32, 0.6); s.play("piano", [62, 74, 78, 81, 86], H, 1.4, 0.55, rel=1.0); s.play("spic", [38, 50, 57], H, 0.4, 0.75); s.play("violins", [74, 78, 81], H, 1.1, 0.5, skip=0.3, att=0.02, rel=1.0)
s.play("cellos", [50, 57], H, 1.1, 0.4, skip=0.3, att=0.02, rel=1.0); s.add(timp(38), H, 0.1, 0.35, 0.55); s.add(ting(1.6), H, 0.25, 0.7, 0.2); R["appear2"] = s.out(0.68, 1.0); HIT["appear2"] = H
# legendary: the lights go down on a low drum, strings drive up, brass and timpani arrive with the item
H = 2.05; s = Score(H + 3.4); s.add(timp(38), 0, 0.1, 0.4, 0.5); s.add(SOFT, 0, 0, 0.3, 0.45); s.play("cellos", [38, 50], 0, H - 0.3, 0.3, att=0.1, rel=0.1)
t = 0.32; i = 0
while t < H - 0.14:
    u = t / H; s.play(("spic", "spicB")[i % 2], (50, 57, 62, 57)[i % 4] + (0 if u < 0.6 else 5 if u < 0.8 else 7), t, 0.16, 0.22 + 0.6 * u); t += 0.155; i += 1
s.swell("horn", [50, 57], 0.55, H - 0.65, 0.62); s.swell("violins", [69, 74, 78], 0.7, H - 0.8, 0.62)
s.add(timp(38, 2.6), H, 0.1, 0.4, 0.9); s.add(DRUM, H, 0, 0.3, 0.8); s.play("horn", [50, 57, 62, 66], H, 1.7, 0.5, skip=0.22, att=0.012, rel=1.2); s.play("trombone", [45, 50], H, 1.5, 0.45, skip=0.22, att=0.012, rel=1.2); s.play("tuba", 38, H, 1.3, 0.4, skip=0.2, att=0.012, rel=1.0)
s.play("violins", [74, 78, 81, 86], H, 1.9, 0.5, skip=0.35, att=0.015, rel=1.3); s.play("piano", [62, 74, 78, 81, 86], H, 1.8, 0.5, rel=1.2)
for i, m in enumerate((86, 90, 93, 98)): s.play("piano", m, H + 0.3 + i * 0.13, 0.9, 0.34, wet=0.6, rel=0.8)
s.add(ting(1.6), H, 0.3, 0.8, 0.2); R["appear3"] = s.out(0.8, 1.5); HIT["appear3"] = H
# mythic: Bb, C ... a held breath ... D. The whole orchestra, then a high line that keeps rising as the camera circles
H = 2.6; s = Score(H + 4.6); s.add(DRUM, 0, 0, 0.4, 0.6); s.add(timp(34), 0, 0.1, 0.4, 0.6)
for at, sec, ch, vl in ((0.0, 1.12, (46, 53, 58, 62), (70, 74)), (1.15, 1.12, (48, 55, 60, 64), (72, 76, 79))):
    g = 0.34 if at == 0 else 0.46; s.play("horn", ch, at, sec, g, skip=0.05, att=0.06, rel=0.14); s.play("trombone", ch[0], at, sec, g, skip=0.05, att=0.06, rel=0.14); s.play("tuba", ch[0] - 12, at, sec, g, att=0.05, rel=0.14); s.play("violins", vl, at, sec, g + 0.06, skip=0.1, att=0.08, rel=0.14)
    for i in range(7): s.play(("spic", "spicB")[i % 2], (ch[0], ch[1], ch[2], ch[1])[i % 4], at + 0.02 + i * 0.16, 0.14, 0.28 + 0.04 * i + (0.2 if at else 0))
s.add(timp(36), 1.15, 0.1, 0.4, 0.6)
for i in range(6): s.add(timp(38, 0.5), H - 0.72 + i * 0.075, 0.1, 0.4, 0.16 + 0.07 * i)
s.add(timp(38, 3.2), H, 0.1, 0.45, 1.0); s.add(DRUM, H, 0, 0.45, 1.0); s.add(DRUM, H + 0.005, 0, 0.4, 0.4); s.play("horn", [50, 57, 62, 66, 69], H, 2.3, 0.55, skip=0.22, att=0.01, rel=1.5); s.play("trombone", [45, 50, 57], H, 2.1, 0.5, skip=0.22, att=0.01, rel=1.4)
s.play("tuba", [26, 38], H, 1.9, 0.45, skip=0.2, att=0.01, rel=1.2); s.play("violins", [74, 78, 81, 86], H, 2.8, 0.55, skip=0.35, att=0.012, rel=1.6); s.play("cellos", [50, 57, 62], H, 2.4, 0.4, skip=0.3, att=0.012, rel=1.4); s.play("piano", [38, 50, 62, 74, 78, 81, 86], H, 2.4, 0.5, rel=1.4)
s.add(k("impact-sounds/impactBell_heavy_001", p=1.236, lo=200), H, -0.2, 0.7, 0.4)
for i, m in enumerate((86, 90, 93, 98, 93, 98, 102)): s.play("piano", m, H + 0.35 + i * 0.16, 1.0, 0.36, wet=0.7, rel=1.0)
s.play("violins", 90, H + 1.3, 1.4, 0.3, att=0.35, rel=1.4); s.add(ting(1.6), H, 0.3, 0.8, 0.22); R["appear4"] = s.out(0.86, 2.0); HIT["appear4"] = H
# the capsule flies to the screen: a piano chord played backwards, with cloth moving through air; it ends as the capsule arrives (1.15 s)
s = Score(1.3); ch = sum(note("piano", m, 1.1, 0.5, rel=0.4)[: int(1.15 * SR)] for m in (50, 57, 62, 69)); s.add(ch[::-1] * np.linspace(0.2, 1, len(ch)), 0, 0, 0.35, 1.0)
s.add(k("rpg-audio/cloth1", p=0.55, lo=220), 0.08, -0.4, 0.3, 0.28); s.add(k("casino-audio/card-slide-8", p=0.6, lo=400, hi=5000), 0.3, 0.4, 0.3, 0.26); R["approach"] = s.out(0.5, 0.16); HIT["approach"] = 1.15

# ---------------------------------------------------------------------------------------------------------------------- the sprites
os.makedirs(A.out, exist_ok=True); GAP = 0.08; WRAP = 0.06; T0 = 0.05; table = {}
def click(o): o[..., int(T0 * SR) : int(T0 * SR) + 24] = 0.9 * np.sin(np.pi * np.arange(24) / 24)
def sprite(file, clips, ch, rate):
    """T0: where the marker click is. Clip times are counted from it."""
    parts = [np.zeros((ch, int(0.3 * SR)))]; click(parts[0]); at = parts[0].shape[1]; rows = {}
    for n, x in clips.items():
        x = np.atleast_2d(x); L = x.shape[1]; pad = int(WRAP * SR) if n.startswith("loop") else 0
        if pad: x = np.concatenate([x[:, -pad:], x, x[:, :pad]], 1)  # the codec sees the loop's own neighbours, so the seam stays clean
        rows[n] = [round((at + pad) / SR - T0, 5), round(L / SR, 5)] + ([HIT[n]] if n in HIT else []); parts += [x, np.zeros((ch, int(GAP * SR)))]; at += x.shape[1] + int(GAP * SR)
    o = np.clip(np.concatenate(parts, 1), -1, 1); pcm = (o.T * 32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", str(ch), "-i", "-", "-c:a", "libmp3lame", "-b:a", rate, "-map_metadata", "-1", "-fflags", "+bitexact", os.path.join(A.out, file)], input=pcm, check=True)
    table[file.split(".")[0]] = rows; print(file, round(at / SR, 1), "s", os.path.getsize(os.path.join(A.out, file)) // 1024, "KB")
sprite("machine.mp3", {**M, **LOOP}, 1, "96k"); sprite("arrival.mp3", R, 2, "128k")
with open(os.path.join(A.out, "sprite-map.json"), "w") as f: f.write("{\n" + ",\n".join(f' "{a}": {{\n' + ",\n".join(f'  "{n}": {json.dumps(v)}' for n, v in b.items()) + "\n }" for a, b in table.items()) + "\n}\n")
if A.wav:
    os.makedirs(A.wav, exist_ok=True)
    for n, x in {**M, **LOOP, **R}.items():
        x = np.atleast_2d(x); subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(len(x)), "-i", "-", os.path.join(A.wav, n + ".wav")], input=x.T.astype("<f4").tobytes(), check=True)
