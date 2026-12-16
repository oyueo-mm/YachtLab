#!/usr/bin/env python3
"""게임 매력 2편 "인형뽑기 뽑기·캡슐 개봉" (한국어·영어): 상점 뽑기의 3D 인형뽑기 기계를 키보드로 조종해 캡슐을 집고, 캡슐을 열어 주사위가 나오는 과정을 실제 화면 그대로 보여 준다.
카메라는 첫 1~2초 집게 위로 크게 당겨 시작해 물러나고, 지루한 이동 구간만 빠르게 돌린다. 끝은 짧은 끝 카드 → 처음 장면(집게)으로 이어져 반복 재생이 자연스럽다.
주의: 이 화면은 서버가 결과를 확정하는 구조라, 촬영에는 결과를 미리 정한 테스트용 모의 서버를 썼다(scenarios-crane.mts). 그래서 "연출 재현"임을 라벨·끝 카드로 밝히고, 확률·획득 가능성·기계 조종 실력으로 결과가 정해진다는 말은 하지 않는다.
원본: scenarios-crane.mts가 찍은 $PROMO_RAW/crane-draw (30fps, 마크: press 2.5초, sealed 15.0초, open 15.9초, result 20.4초, 끝 21.9초).
사용: PROMO_RAW=<상위 폴더> python3 scripts/promo/edl/build_crane.py <출력 폴더>
"""
import json, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/edl"
os.makedirs(OUT, exist_ok=True)
# (원본 시작, 원본 끝, 배속) — 이동 구간(5.9~11초)만 2.2배
PLAN = [(0.5, 3.7, 1.0), (3.7, 5.9, 1.0), (5.9, 11.0, 2.2), (11.0, 14.2, 1.0), (14.2, 15.9, 1.0), (15.9, 20.4, 1.0), (20.4, 21.9, 1.0)]

LANG = {
 "ko": dict(hook="뽑기는\n인형뽑기 기계로", hook_end=3.0, t2="{집게}로 캡슐을 집고", t3="{캡슐}을 열면", t4="{바로 장착}할 수 있어요",
            label="연출 재현 장면", cta="지금 한 판",
            note="뽑기 결과는 서버가 정하고, 이 영상은\n정해 둔 결과로 재현한 장면입니다."),
 "en": dict(hook="Claw machine\nitem draws", hook_end=3.2, t2="{Grab} a capsule", t3="{Open} it up", t4="{Equip} right away",
            label="Staged recreation", cta="Play a round",
            note="Draw results are decided by the server.\nThis is a staged recreation. UI shown in Korean."),
}

def build(lang):
    L = LANG[lang]
    segs, o = [], 0.0
    bounds = []                                # 각 구간의 (원본 a, b, 출력 c, d)
    for a, b, sp in PLAN:
        d = o + (b - a) / sp
        segs.append({"src": [a, b], "out": [round(o, 3), round(d, 3)]}); bounds.append((a, b, o, d)); o = d
    freeze = 1.0
    segs.append({"src": [21.9, 21.9], "out": [round(o, 3), round(o + freeze, 3)]})
    E = o + freeze; D = E + 2.2
    segs.append({"src": [21.9, 21.9], "out": [round(E, 3), round(D, 3)]})
    O = lambda s: next(c + (s - a) / (b - a) * (d - c) for a, b, c, d in bounds if a <= s <= b)   # 원본 초 → 출력 초
    cam = [{"t": 0, "cx": 540, "cy": 760, "zoom": 1.55}, {"t": 1.6, "cx": 540, "cy": 900, "zoom": 1.2, "ease": "inout"},
           {"t": round(O(3.7), 2), "cx": 540, "cy": 1000, "zoom": 1.3, "ease": "inout"}, {"t": round(O(5.9), 2), "cx": 540, "cy": 960, "zoom": 1.15, "ease": "inout"},
           {"t": round(O(11.0), 2), "cx": 540, "cy": 960, "zoom": 1.0, "ease": "inout"}, {"t": round(O(15.9), 2), "cx": 540, "cy": 960, "zoom": 1.0},
           {"t": round(O(17.0), 2), "cx": 540, "cy": 900, "zoom": 1.1, "ease": "inout"}, {"t": round(O(20.4), 2), "cx": 540, "cy": 960, "zoom": 1.0, "ease": "inout"}, {"t": round(D, 2), "cx": 540, "cy": 960, "zoom": 1.0}]
    text = [{"t": [0, L["hook_end"]], "text": L["hook"], "y": 0.15, "size": 86, "in": 0.04},
            {"t": [round(L["hook_end"] + 0.05, 2), round(O(5.9) - 0.05, 2)], "text": L["t2"], "y": 0.15, "size": 80, "in": 0.12},
            {"t": [round(O(14.4), 2), round(O(15.85), 2)], "text": L["t3"], "y": 0.15, "size": 88, "in": 0.1},
            {"t": [round(O(20.5), 2), round(E - 0.05, 2)], "text": L["t4"], "y": 0.15, "size": 76, "in": 0.1},
            *[{"t": [a, b], "text": L["label"], "y": 0.235, "align": "left", "x": 60, "size": 30, "weight": "SemiBold", "in": 0.3, "out": 0.3, "anim": "fade", "shadow": 1.4}
              for a, b in ((0.3, L["hook_end"] + 0.2), (round(O(11.0), 2), round(E + 0.1, 2)))]]   # 고지 라벨은 게임 UI와 겹치지 않는 위쪽 빈 곳에, 기계 장면(3~11초)에서는 잠시 접는다
    cues = [{"type": "ambience", "t": 0, "d": D, "g": 0.22, "lp": 900},
            {"type": "pad", "t": 0, "d": round(O(15.9) - 0.5, 2), "notes": [57, 64, 69], "g": 0.22, "bright": 0.35},
            {"type": "tick", "t": round(O(0.6), 2), "f": 1800, "g": 0.5}, {"type": "whoosh", "t": round(O(0.75), 2), "d": 0.5, "g": 0.45}, {"type": "whoosh", "t": round(O(1.45), 2), "d": 0.4, "g": 0.4},
            {"type": "tick", "t": round(O(2.55), 2), "f": 2200, "g": 0.6}, {"type": "whoosh", "t": round(O(2.7), 2), "d": 0.9, "g": 0.45},
            {"type": "pop", "t": round(O(4.1), 2), "f": 420, "g": 0.6}, {"type": "whoosh", "t": round(O(5.2), 2), "d": 1.2, "g": 0.4},
            {"type": "pop", "t": round(O(13.0), 2), "f": 220, "g": 0.8},
            {"type": "reverse", "t": round(O(15.9), 2), "d": 1.0, "g": 0.5}, {"type": "pop", "t": round(O(15.95), 2), "f": 700, "g": 0.9},
            {"type": "sting", "t": round(O(17.0), 2), "g": 0.8}, {"type": "pad", "t": round(O(17.0), 2), "d": round(E - O(17.0), 2), "notes": [60, 64, 67, 72], "g": 0.3, "bright": 0.6, "attack": 0.3},
            {"type": "pluck", "t": round(E + 0.15, 2), "m": 76, "d": 1.4, "g": 0.4}]
    name = f"crane_{lang}"
    return {"name": name, "source": "{RAW}/crane-draw/timeline.json", "fps": 30, "duration": round(D, 3),
            "out": f"/tmp/out/{name}_silent.mp4", "audio": f"/tmp/out/{name}.wav", "still_dir": "/tmp/stills",
            "segments": segs, "camera": cam, "vignette": 0.2, "text": text,
            "endcard": {"t": [round(E, 3), round(D, 3)], "y": 0.46, "dim": 0.95, "cta": L["cta"], "note": L["note"]},
            "sound": {"dice": 1.0, "whoosh": 0.8, "ui": 1.1, "duck": 0.45, "lufs": -14, "fade_out": 0.5, "stems_dir": f"/tmp/out/stems_{name}",
                      "gains": {"dice": 1.0, "whoosh": 0.9, "ui": 1.2, "amb": 0.9, "tension": 0.6, "sting": 0.7, "music": 0.9}, "cues": cues, "stopdown": []}}

for lang in LANG:
    json.dump(build(lang), open(f"{OUT}/crane_{lang}.json", "w"), ensure_ascii=False, indent=1)
print("crane_ko, crane_en")
