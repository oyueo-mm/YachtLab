#!/usr/bin/env python3
"""게임 매력 1편 "보드판 투어" (한국어·영어): 천국·지옥·심해·숲 보드판에서 물리 주사위가 굴러가는 실제 화면을 빠르게 이어 보여 준다.
첫 프레임부터 주사위가 공중에 떠 있고(첫 1~2초 시선 유도), 카메라가 크게 당긴 상태에서 물러나며 시작한다. 끝은 짧은 끝 카드 뒤 다시 공중의 주사위로 돌아가 반복 재생이 자연스럽다.
게임 화면은 가리거나 다시 그리지 않는다(글자와 끝 카드만 얹음). 시드 고정 재현이라 영상 안 상시 라벨과 끝 카드 문구로 밝힌다.
원본: merge-raw.py로 이은 $PROMO_RAW/boards (showcase-tall 촬영 heaven·hell·deepsea·forest 순, 각 4.1초, 굴림 0.27초·충돌 0.4~2.0초·착지 2.2초).
사용: PROMO_RAW=<상위 폴더> python3 scripts/promo/edl/build_tour.py <출력 폴더>
"""
import json, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/edl"
os.makedirs(OUT, exist_ok=True)
PER = 4.1                      # 촬영 한 장면 길이(초)
BOARDS = 4
SEG = 2.6                      # 보드판 하나가 화면에 나오는 길이(첫 장면은 첫 1~2초 훅 때문에 0.8초 더)
IN0, IN1 = 0.38, 2.98          # 각 촬영에서 쓰는 구간: 굴림 직후 ~ 착지 뒤 잠깐

LANG = {
 "ko": dict(
  hook="주사위가\n진짜 굴러가요", hook_end=2.2, first_extra=0.8, names=["천국", "지옥", "심해", "숲"],
  label="YachtDiceLab  ·  고정 시드 재현 장면", cta="지금 한 판",
  note="보드판·주사위는 꾸미기로 바꿀 수 있어요.\n고정 시드로 재현한 장면입니다."),
 "en": dict(
  hook="Dice that\nreally roll", hook_end=2.75, first_extra=1.2, names=["Heaven", "Hell", "Deep Sea", "Forest"],
  label="YachtDiceLab  ·  fixed-seed recreation", cta="Play a round",
  note="Boards and dice are customizable.\nRecreated with a fixed seed. UI shown in Korean."),
}

def build(lang):
    L = LANG[lang]
    FIRST = SEG + L["first_extra"]   # 첫 장면은 첫 1~2초 훅 글자를 읽을 시간만큼 길다
    starts = [0.0] + [FIRST + SEG * i for i in range(BOARDS - 1)]
    ends = [FIRST] + [FIRST + SEG * (i + 1) for i in range(BOARDS - 1)]
    D = ends[-1] + 2.2
    segs = []
    for i in range(BOARDS):
        o = PER * i
        a, b = o + IN0, o + IN0 + (ends[i] - starts[i])
        segs.append({"src": [round(a, 3), round(b, 3)], "out": [round(starts[i], 3), round(ends[i], 3)]})
    segs.append({"src": [round(PER * (BOARDS - 1) + 4.05, 3)] * 2, "out": [round(ends[-1], 3), round(D, 3)]})
    # 카메라: 첫 장면은 주사위 위로 크게 당겨 시작해 물러난다(시선 유도), 나머지는 느린 밀어 넣기
    cam = [{"t": 0, "cx": 612, "cy": 1000, "zoom": 1.9}, {"t": 1.3, "cx": 612, "cy": 1345, "zoom": 1.12, "ease": "inout"}, {"t": ends[0] - 0.02, "cx": 612, "cy": 1290, "zoom": 1.24}]
    for i in range(1, BOARDS):
        cam += [{"t": round(starts[i], 3), "cx": 612, "cy": 1345, "zoom": 1.12}, {"t": round(ends[i] - 0.02, 3), "cx": 612, "cy": 1290, "zoom": 1.26, "ease": "inout"}]
    cam.append({"t": round(D, 3), "cx": 612, "cy": 1290, "zoom": 1.26})
    E = ends[-1]
    text = [{"t": [0, L["hook_end"]], "text": L["hook"], "y": 0.15, "size": 88, "in": 0.04}]
    for i, n in enumerate(L["names"]):
        t0 = L["hook_end"] + 0.05 if i == 0 else starts[i] + 0.12
        text.append({"t": [round(t0, 2), round(ends[i] - 0.1, 2)], "text": "{" + n + "}", "y": 0.15, "size": 112, "shadow": 1.6, "in": 0.12 if i else 0.15})
    text.append({"t": [0.3, round(E + 0.1, 2)], "text": L["label"], "y": 0.345, "align": "left", "x": 60, "size": 34, "weight": "SemiBold", "in": 0.4, "out": 0.3, "anim": "fade", "shadow": 1.2})
    cues = [{"type": "ambience", "t": 0, "d": D, "g": 0.2, "lp": 2400},
            {"type": "pad", "t": 0, "d": round(E, 2), "notes": [57, 64, 69, 72], "g": 0.26, "bright": 0.5}]
    cues += [{"type": "pluck", "t": round(starts[i], 3), "m": m, "d": 0.9, "g": 0.32} for i, m in zip(range(1, BOARDS), (69, 72, 76))]
    cues += [{"type": "reverse", "t": round(E - 0.7, 2), "d": 0.7, "g": 0.4}, {"type": "sting", "t": round(E, 2), "g": 0.55}, {"type": "pluck", "t": round(E + 0.15, 2), "m": 76, "d": 1.4, "g": 0.45}]
    name = f"tour_{lang}"
    return {
        "name": name, "source": "{RAW}/boards/timeline.json", "fps": 30, "duration": round(D, 3),
        "out": f"/tmp/out/{name}_silent.mp4", "audio": f"/tmp/out/{name}.wav", "still_dir": "/tmp/stills",
        "segments": segs, "camera": cam, "vignette": 0.25, "text": text,
        "endcard": {"t": [round(E, 3), round(D, 3)], "y": 0.46, "dim": 0.95, "cta": L["cta"], "note": L["note"]},
        "sound": {"dice": 1.15, "whoosh": 0.5, "ui": 0.7, "duck": 0.55, "lufs": -14, "fade_out": 0.5, "stems_dir": f"/tmp/out/stems_{name}",
                  "gains": {"dice": 1.15, "whoosh": 0.9, "ui": 1.2, "amb": 0.9, "tension": 0.6, "sting": 0.7, "music": 0.9}, "cues": cues, "stopdown": []},
    }

for lang in LANG:
    json.dump(build(lang), open(f"{OUT}/tour_{lang}.json", "w"), ensure_ascii=False, indent=1)
print("tour_ko, tour_en")
