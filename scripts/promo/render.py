#!/usr/bin/env python3
"""EDL 하나를 끝까지 만든다: sound.py(합성음) → edit.py(영상+소리 입히기) → 소리 크기가 목표(−16~−12 LUFS, TP ≤ −1.0)를 벗어나면 ffmpeg 2패스 loudnorm으로 보정해 다시 입힘 → qc.py.
사용: PROMO_RAW=<촬영 상위 폴더> python3 scripts/promo/render.py <edl.json> [<edl2.json> …]   (결과는 EDL의 out에서 `_silent`를 뺀 .mp4, qc 결과는 화면에 출력)
"""
import json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))

def run(*a, **k):
    return subprocess.run(a, check=True, text=True, capture_output=True, **k)

def measure(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-vn", "-af", "loudnorm=I=-14:TP=-2.5:LRA=11:print_format=json", "-f", "null", "-"], text=True, capture_output=True)
    return json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", r.stderr, re.S).group(0))

for edl in sys.argv[1:]:
    cfg = json.load(open(edl))
    print(f"== {cfg['name']}")
    run("python3", f"{HERE}/sound.py", edl); run("python3", f"{HERE}/edit.py", edl)
    silent, wav = cfg["out"], cfg["audio"]
    final = silent.replace("_silent", "")
    m = measure(silent)
    i, tp = float(m["input_i"]), float(m["input_tp"])
    if not (-16 <= i <= -12 and tp <= -1.0):
        print(f"   소리 크기 {i:.1f} LUFS / TP {tp:.1f} → 2패스 보정")
        f = (f"loudnorm=I=-14:TP=-2.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,alimiter=limit=0.76:level=disabled")
        fixed = wav.replace(".wav", "_ln.wav")
        run("ffmpeg", "-y", "-v", "error", "-i", wav, "-af", f, "-ar", "48000", fixed)
        run("ffmpeg", "-y", "-v", "error", "-i", silent, "-i", fixed, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", final)
    else:
        run("cp", silent, final)
    q = subprocess.run(["python3", f"{HERE}/qc.py", final, "--edl", edl], text=True, capture_output=True)
    print(q.stdout[-1500:] or q.stderr[-800:])
