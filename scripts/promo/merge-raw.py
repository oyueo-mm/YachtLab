#!/usr/bin/env python3
"""두 촬영 폴더(같은 크기·fps)를 하나의 원본 timeline으로 잇는다(MARKETING-KNOWLEDGE-1). edit.py·sound.py는 원본을 하나만 받으므로,
서로 다른 장면의 몽타주는 먼저 이어 붙여 두고 EDL의 원본 초(src)로 구간을 고른다. 프레임은 하드링크(없으면 복사)한다.
사용: python3 scripts/promo/merge-raw.py <출력 폴더> <촬영 폴더 A> <촬영 폴더 B> [<C> …] (둘 이상, 접두사 a_ b_ c_…)
출력 timeline: marks에 접두사 a_/b_, fx의 o(원본 초)는 B에 A의 길이(초)를 더한다. 반환되는 오프셋은 stdout 마지막 줄(B_OFFSET=초)."""
import json, os, shutil, sys

out, *dirs = sys.argv[1:]
assert len(dirs) >= 2, "촬영 폴더가 둘 이상 필요하다"
tls = [json.load(open(f"{d}/timeline.json")) for d in dirs]
assert len({(t["width"], t["height"], t["fps"]) for t in tls}) == 1, "크기·fps가 달라 이을 수 없다"
shutil.rmtree(out, ignore_errors=True)
os.makedirs(out)
frames, n, fx, marks, offsets = [], 0, [], {}, []
for k, (d, t) in enumerate(zip(dirs, tls)):
    off = n / t["fps"]; offsets.append(off)
    for fr in t["frames"]:
        name = f"f{n:05d}.jpg"
        src = f"{d}/{fr['f']}"
        try: os.link(src, f"{out}/{name}")
        except OSError: shutil.copyfile(src, f"{out}/{name}")
        frames.append({"f": name, "v": fr["v"]})
        n += 1
    fx += [{**e, "o": (e["o"] + off) if e.get("o") is not None else None} for e in t["fx"]]
    pre = chr(ord("a") + k) + "_"
    marks.update({pre + m: v + off for m, v in t["marks"].items()})
merged = {**tls[0], "name": "merged", "frames": frames, "marks": marks, "fx": fx}
json.dump(merged, open(f"{out}/timeline.json", "w"))
print(f"frames={n} B_OFFSET={offsets[1]} OFFSETS={','.join(f'{o:.4f}' for o in offsets)}")
