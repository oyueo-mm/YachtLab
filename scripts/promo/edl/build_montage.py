#!/usr/bin/env python3
"""대비 몽타주(4차 편집): 한 번에 요트(지옥 보드, 시드 563, 1/1296) → 네 개를 잡고 마지막 한 개를 두 번 굴리면(천국 보드, 시드 1864, 약 31%).
두 장면 모두 실제 게임 화면의 시드 고정 재현이며, 확률 수치는 계산값이다(6/6⁵ = 1/1296 ≈ 0.077%, 1−(5/6)² ≈ 30.6%: 네 개의 6을 고정한 뒤 남은 두 번).
사용: python3 scripts/promo/merge-raw.py $PROMO_RAW/montage $PROMO_RAW/macro-roll-tall-hell $PROMO_RAW/last-die-tall-heaven  (B_OFFSET 출력)
      PROMO_RAW=<상위 폴더> python3 scripts/promo/edl/build_montage.py <출력 폴더>
"""
import json, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/edl"
os.makedirs(OUT, exist_ok=True)
OFF = 7.9  # merge-raw.py가 알려 주는 B_OFFSET(매크로 촬영 길이; 12-15 5차 촬영에서 6.1 → 7.9로 늘어남, 몽타주 영상은 6.1 촬영본으로 만들었다)
L = lambda s: s + OFF
D1 = 3.7   # 컷(지옥→천국) 시각
SEGS = [(0.38, 3.6, 0, 2.5),                      # 지옥 보드 첫 굴림(슬로모션은 촬영에 구워짐), 착지 3.61
        (3.6, 4.8, 2.5, D1),                      # 요트 말풍선·결과(1296분의 1을 읽을 시간 1.2초)
        (L(3.4), L(4.5), D1, D1 + 1.1),           # 하드컷: 천국 보드, 네 개의 6을 고정하는 손동작
        (L(4.9), L(7.5), D1 + 1.1, D1 + 3.3),     # 두 번째 굴림(실패: 4)
        (L(7.6), L(10.3), D1 + 3.3, D1 + 5.3),    # 마지막 굴림 슬로모션(1.35배 압축)
        (L(10.3), L(12.0), D1 + 5.3, D1 + 7.0),   # 요트(10.78) → 기록(12.27 직전)
        (L(12.0), L(14.6), D1 + 7.0, D1 + 9.6)]   # 기록 뒤 실제 장면(+50, 다음 라운드)
END0, DUR = D1 + 9.2, D1 + 11.6

def out_t(s):
    for a, b, c, d in SEGS:
        if a <= s <= b: return c + (s - a) / (b - a) * (d - c)

POP1, CUT = out_t(3.61), D1
POP2, REC, ROLL3 = out_t(L(10.78)), out_t(L(12.27)), out_t(L(7.85))
BX = 612

def base(name, texts):
    return {
        "name": name, "source": "{RAW}/montage/timeline.json", "fps": 30, "duration": DUR,
        "out": f"/tmp/out/{name}_silent.mp4", "audio": f"/tmp/out/{name}.wav", "still_dir": "/tmp/stills",
        "segments": [{"src": [a, b], "out": [c, d]} for a, b, c, d in SEGS] + [{"src": [L(14.65), L(14.65)], "out": [D1 + 9.6, DUR]}],
        "camera": [  # 원본 px(구역 촬영 2235×2460): 보드 열 x≈15~1209, 트레이 y≈417~1905, 선반 y≈1905~2151, 점수표 열 x≈1260~2214
            {"t": 0, "cx": 600, "cy": 1270, "zoom": 1.3},
            {"t": round(POP1 - 0.2, 2), "cx": 600, "cy": 1160, "zoom": 1.5, "ease": "inout"},     # 다섯 개가 멈추는 트레이 + 요트 말풍선
            {"t": CUT - 0.01, "cx": 600, "cy": 1160, "zoom": 1.52},
            {"t": CUT, "cx": 600, "cy": 1330, "zoom": 1.2},                                       # 컷: 선반의 고정 동작
            {"t": D1 + 3.2, "cx": 600, "cy": 1310, "zoom": 1.4, "ease": "inout"},
            {"t": round(POP2 - 1.6, 2), "cx": 560, "cy": 1250, "zoom": 1.6, "ease": "inout"},     # 마지막 굴림: 주사위 쪽으로 다가감
            {"t": round(POP2 - 0.45, 2), "cx": 560, "cy": 1260, "zoom": 2.0, "ease": "inout"},    # 주사위 클로즈업(멈추기 직전)
            {"t": round(POP2 + 0.05, 2), "cx": 560, "cy": 790, "zoom": 1.72, "ease": "inout"},    # 요트 순간: 물러나며 말풍선+주사위(말풍선은 어두운 윗띠 아래)
            {"t": round(REC - 0.2, 2), "cx": 610, "cy": 1300, "zoom": 1.2, "ease": "inout"},
            {"t": round(REC + 0.5, 2), "cx": 1737, "cy": 1500, "zoom": 1.3, "ease": "inout"},    # 점수표: 요트 +50
            {"t": DUR, "cx": 1737, "cy": 1500, "zoom": 1.34}],
        "dim_above": {"y": 235, "soft": 40, "keys": [{"t": 0, "amount": 0.92, "blur": 0, "y": 235}, {"t": round(REC - 0.3, 2), "amount": 0.92, "blur": 0, "y": 235}, {"t": round(REC + 0.2, 2), "amount": 0.82, "blur": 0, "y": 1180}, {"t": 30, "amount": 0.82, "blur": 0, "y": 1180}]},  # 윗띠: 보드 위 흰 페이지 여백을 가려 말풍선이 안전 영역 아래로 내려오게 하고, 점수표 구간은 글자가 읽히게
        "vignette": 0.3,
        "flash": [{"t": 0, "a": 0}, {"t": round(POP1 - 0.1, 2), "a": 0}, {"t": round(POP1, 2), "a": 0.3}, {"t": round(POP1 + 0.35, 2), "a": 0},
                  {"t": CUT - 0.03, "a": 0}, {"t": CUT, "a": 0.45}, {"t": CUT + 0.2, "a": 0},
                  {"t": round(POP2 - 0.12, 2), "a": 0}, {"t": round(POP2, 2), "a": 0.38}, {"t": round(POP2 + 0.4, 2), "a": 0}, {"t": 30, "a": 0}],
        "text": texts + [{"t": [0.4, END0 + 0.1], "text": "YachtDiceLab  ·  고정 시드 재현 장면", "y": 0.27, "align": "left", "x": 60, "size": 36, "weight": "SemiBold", "in": 0.5, "out": 0.4, "anim": "fade", "shadow": 1.2}],
        "endcard": {"t": [END0, DUR], "y": 0.46, "dim": 0.95, "cta": "지금 한 판", "note": "고정 시드로 재현한 연출 장면입니다.\n실제 결과는 판마다 다릅니다."},
        "sound": {"dice": 1.15, "whoosh": 0.5, "ui": 0.7, "duck": 0.55, "lufs": -14, "fade_out": 0.5, "stems_dir": "/tmp/out/stems",
                  "gains": {"dice": 1.15, "whoosh": 0.9, "ui": 1.7, "amb": 0.9, "tension": 0.9, "sting": 0.85, "music": 0.9},
                  "cues": [
                      {"type": "ambience", "t": 0, "d": DUR, "g": 0.22, "lp": 1800},
                      {"type": "pad", "t": 0.0, "d": round(POP1, 2), "notes": [45, 57, 60, 64], "g": 0.3, "bright": 0.3},
                      {"type": "reverse", "t": round(POP1, 2), "d": 1.0, "g": 0.5},
                      {"type": "sting", "t": round(POP1, 2), "g": 0.8},
                      {"type": "pad", "t": CUT, "d": round(POP2 - CUT, 2), "notes": [57, 64, 69], "g": 0.28, "bright": 0.4},
                      {"type": "heartbeat", "t": round(ROLL3 - 1.0, 2), "d": round(POP2 - ROLL3 + 1.0 - 0.2, 2), "a": 58, "b": 100, "g": 0.8},
                      {"type": "reverse", "t": round(POP2, 2), "d": 1.4, "g": 0.6},
                      {"type": "sting", "t": round(POP2, 2), "g": 1.0},
                      {"type": "pad", "t": round(POP2, 2), "d": round(DUR - POP2 - 1.0, 2), "notes": [60, 64, 67, 72], "g": 0.34, "bright": 0.6, "attack": 0.3},
                      {"type": "pop", "t": round(REC, 2), "f": 740, "g": 0.6},
                      {"type": "pluck", "t": round(REC + 0.55, 2), "m": 83, "d": 0.9, "g": 0.35},
                      {"type": "pluck", "t": END0, "m": 76, "d": 1.8, "g": 0.5}],
                  "stopdown": [[round(POP1 - 0.2, 2), round(POP1 - 0.02, 2)], [round(POP2 - 0.22, 2), round(POP2 - 0.02, 2)]]},
    }

A = base("ma_question", [
    {"t": [0.0, 2.3], "text": "한 번에 요트가\n나올 확률은?", "y": 0.15, "size": 90, "in": 0.04},
    {"t": [round(POP1 - 0.05, 2), CUT - 0.05], "text": "{1296}분의 1", "y": 0.15, "size": 112},
    {"t": [CUT + 0.1, D1 + 4.0], "text": "네 개를 잡고 마지막 한 개를\n두 번 굴리면?", "y": 0.165, "size": 78},
    {"t": [round(POP2 + 0.9, 2), END0 + 0.1], "text": "약 {31%}", "y": 0.15, "size": 120},
    {"t": [round(POP2 + 1.3, 2), END0 + 0.1], "text": "이 영상은 성공한 장면만 보여 줍니다", "y": 0.21, "size": 44, "weight": "SemiBold"}])
B = base("mb_story", [
    {"t": [0.0, CUT - 0.05], "text": "한 번에 요트?\n{1296}분의 1", "y": 0.15, "size": 90, "in": 0.04},
    {"t": [CUT + 0.1, D1 + 2.8], "text": "그런데 네 개를 잡으면", "y": 0.15, "size": 90},
    {"t": [round(ROLL3 + 0.2, 2), round(POP2 - 0.2, 2)], "text": "마지막 기회.", "y": 0.15, "size": 120},
    {"t": [round(POP2 + 0.9, 2), END0 + 0.1], "text": "{31%}의 승부", "y": 0.15, "size": 112},
    {"t": [round(POP2 + 1.3, 2), END0 + 0.1], "text": "이 영상은 성공한 장면만 보여 줍니다", "y": 0.21, "size": 44, "weight": "SemiBold"}])
for e in (A, B):
    json.dump(e, open(f"{OUT}/{e['name']}.json", "w"), ensure_ascii=False, indent=1)
print("POP1", round(POP1, 2), "POP2", round(POP2, 2), "REC", round(REC, 2), "ROLL3", round(ROLL3, 2))
