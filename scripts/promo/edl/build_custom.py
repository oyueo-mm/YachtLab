#!/usr/bin/env python3
"""게임 매력 4편 "꾸미기" (한국어·영어): 같은 한 판(시드 고정)을 보드판+주사위 짝 9종으로 빠르게 바꿔 보여 준다. 첫 프레임은 공중에 뜬 주사위 클로즈업(시선 유도).
이름·가격·확률·획득 방법은 말하지 않는다(상점 표기와 어긋나지 않게 "꾸밀 수 있어요"까지만). 시드 고정 재현 라벨·끝 카드로 밝힌다.
원본: merge-raw.py로 이은 $PROMO_RAW/looks (showcase-tall 촬영 LOOKS 순서, 각 4.1초). 같은 굴림(시드 1864 첫 굴림)이라 짝만 달라진다.
사용: PROMO_RAW=<상위 폴더> python3 scripts/promo/edl/build_custom.py <출력 폴더>
"""
import json, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/edl"
os.makedirs(OUT, exist_ok=True)
PER, N = 4.1, 9
FIRST, SEG = 3.6, 1.3
LANG = {
 "ko": dict(hook="같은 한 판,\n다른 세계", hook_end=3.0, t2="보드판과 주사위를\n{꾸밀 수 있어요}", t3="{내 조합}은?", label="YachtDiceLab  ·  고정 시드 재현 장면", cta="지금 한 판",
            note="보드판·주사위는 꾸미기로 바꿀 수 있어요.\n고정 시드로 재현한 장면입니다."),
 "en": dict(hook="Same roll,\ndifferent world", hook_end=3.5, t2="Customize your\n{boards} and {dice}", t3="Which is {yours}?", label="YachtDiceLab  ·  fixed-seed recreation", cta="Play a round",
            note="Boards and dice are customizable.\nRecreated with a fixed seed. UI shown in Korean."),
}

def build(lang):
    L = LANG[lang]
    starts = [0.0] + [FIRST + SEG * i for i in range(N - 1)]
    ends = [FIRST] + [FIRST + SEG * (i + 1) for i in range(N - 1)]
    E = ends[-1]; D = E + 2.2
    segs = []
    for i in range(N):
        o = PER * i
        a = o + 0.38 if i == 0 else o + 0.9
        segs.append({"src": [round(a, 3), round(a + ends[i] - starts[i], 3)], "out": [round(starts[i], 3), round(ends[i], 3)]})
    segs.append({"src": [round(PER * (N - 1) + 4.05, 3)] * 2, "out": [round(E, 3), round(D, 3)]})
    cam = [{"t": 0, "cx": 612, "cy": 1000, "zoom": 1.9}, {"t": 1.3, "cx": 612, "cy": 1345, "zoom": 1.12, "ease": "inout"}, {"t": round(FIRST - 0.02, 2), "cx": 612, "cy": 1290, "zoom": 1.22}]
    for i in range(1, N):
        cam += [{"t": round(starts[i], 3), "cx": 612, "cy": 1345, "zoom": 1.14}, {"t": round(ends[i] - 0.02, 3), "cx": 612, "cy": 1300, "zoom": 1.24, "ease": "inout"}]
    cam.append({"t": round(D, 3), "cx": 612, "cy": 1300, "zoom": 1.24})
    text = [{"t": [0, L["hook_end"]], "text": L["hook"], "y": 0.15, "size": 88, "in": 0.04},
            {"t": [round(FIRST + 0.05, 2), round(FIRST + 4.05, 2)], "text": L["t2"], "y": 0.15, "size": 74, "in": 0.12},
            {"t": [round(ends[6] + 0.0, 2), round(E - 0.05, 2)], "text": L["t3"], "y": 0.15, "size": 92, "in": 0.12},
            {"t": [0.3, round(E + 0.1, 2)], "text": L["label"], "y": 0.345, "align": "left", "x": 60, "size": 34, "weight": "SemiBold", "in": 0.4, "out": 0.3, "anim": "fade", "shadow": 1.2}]
    scale = [57, 60, 64, 67, 69, 72, 76, 79]
    cues = [{"type": "ambience", "t": 0, "d": D, "g": 0.2, "lp": 2400}, {"type": "pad", "t": 0, "d": round(E, 2), "notes": [57, 64, 69, 72], "g": 0.24, "bright": 0.5}]
    cues += [{"type": "whoosh", "t": round(starts[i], 3), "d": 0.35, "g": 0.4} for i in range(1, N)]
    cues += [{"type": "pluck", "t": round(starts[i], 3), "m": scale[(i - 1) % len(scale)] + 12, "d": 0.8, "g": 0.3} for i in range(1, N)]
    cues += [{"type": "reverse", "t": round(E - 0.7, 2), "d": 0.7, "g": 0.4}, {"type": "sting", "t": round(E, 2), "g": 0.55}, {"type": "pluck", "t": round(E + 0.15, 2), "m": 76, "d": 1.4, "g": 0.45}]
    name = f"custom_{lang}"
    return {"name": name, "source": "{RAW}/looks/timeline.json", "fps": 30, "duration": round(D, 3),
            "out": f"/tmp/out/{name}_silent.mp4", "audio": f"/tmp/out/{name}.wav", "still_dir": "/tmp/stills",
            "segments": segs, "camera": cam, "vignette": 0.25, "text": text,
            "endcard": {"t": [round(E, 3), round(D, 3)], "y": 0.46, "dim": 0.95, "cta": L["cta"], "note": L["note"]},
            "sound": {"dice": 1.15, "whoosh": 0.5, "ui": 0.7, "duck": 0.55, "lufs": -14, "fade_out": 0.5, "stems_dir": f"/tmp/out/stems_{name}",
                      "gains": {"dice": 1.15, "whoosh": 0.9, "ui": 1.2, "amb": 0.9, "tension": 0.6, "sting": 0.7, "music": 0.9}, "cues": cues, "stopdown": []}}

for lang in LANG:
    json.dump(build(lang), open(f"{OUT}/custom_{lang}.json", "w"), ensure_ascii=False, indent=1)
print("custom_ko, custom_en")
