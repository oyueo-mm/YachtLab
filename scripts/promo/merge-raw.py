#!/usr/bin/env python3
"""두 촬영 폴더(같은 크기·fps)를 하나의 원본 timeline으로 잇는다(MARKETING-KNOWLEDGE-1). edit.py·sound.py는 원본을 하나만 받으므로,
서로 다른 장면의 몽타주는 먼저 이어 붙여 두고 EDL의 원본 초(src)로 구간을 고른다. 프레임은 하드링크(없으면 복사)한다.
사용: python3 scripts/promo/merge-raw.py <출력 폴더> <촬영 폴더 A> <촬영 폴더 B>
출력 timeline: marks에 접두사 a_/b_, fx의 o(원본 초)는 B에 A의 길이(초)를 더한다. 반환되는 오프셋은 stdout 마지막 줄(B_OFFSET=초)."""
import json, os, shutil, sys

out, a, b = sys.argv[1:4]
ta, tb = (json.load(open(f"{d}/timeline.json")) for d in (a, b))
assert (ta["width"], ta["height"], ta["fps"]) == (tb["width"], tb["height"], tb["fps"]), "크기·fps가 달라 이을 수 없다"
shutil.rmtree(out, ignore_errors=True)
os.makedirs(out)
frames, n = [], 0
for d, t in ((a, ta), (b, tb)):
    for fr in t["frames"]:
        name = f"f{n:05d}.jpg"
        src = f"{d}/{fr['f']}"
        try: os.link(src, f"{out}/{name}")
        except OSError: shutil.copyfile(src, f"{out}/{name}")
        frames.append({"f": name, "v": fr["v"]})
        n += 1
        if d == a and fr is t["frames"][-1]: off_frames = n
off = off_frames / ta["fps"]
fx = list(ta["fx"]) + [{**e, "o": (e["o"] + off) if e.get("o") is not None else None} for e in tb["fx"]]
marks = {**{"a_" + k: v for k, v in ta["marks"].items()}, **{"b_" + k: v + off for k, v in tb["marks"].items()}}
merged = {**ta, "name": "merged", "frames": frames, "marks": marks, "fx": fx}
json.dump(merged, open(f"{out}/timeline.json", "w"))
print(f"frames={n} B_OFFSET={off}")
