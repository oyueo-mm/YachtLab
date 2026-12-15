#!/usr/bin/env python3
"""`last-die` 촬영(시드 1864) → 숏폼 2편의 편집 결정 목록(EDL)을 만든다. MARKETING-KNOWLEDGE-1 2차 편집.
  A 질문형(question): "남은 두 번 안에 마지막이 6일 확률은?" → 결과 → "정답 약 31%"(= 1 − (5/6)²)
  B 서사형(last-chance): "네 개의 6." / "마지막 기회."
사용: PROMO_RAW=<촬영 상위 폴더> python3 scripts/promo/edl/build_last_die.py <출력 폴더>   (촬영 폴더는 $PROMO_RAW/last-die-heaven)
컷 구성(원본 초 → 출력 초)은 SEGS, 사건 시각은 원본 timeline.json의 fx(roll 0.68, land 2.36, hold 3.62.., roll 5.22, roll 7.85, yacht 10.65, 기록 12.27)에서 왔다.
"""
import json, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/edl"
os.makedirs(OUT, exist_ok=True)
SEGS = [  # (src_a, src_b, out_a, out_b) — 첫 굴림은 생략하고 4개의 6이 트레이에 고정되는 순간에서 시작(첫 프레임부터 상황이 읽힘).
    # 마지막 굴림의 긴 슬로모션은 1.5배로 압축해 정체 구간을 줄인다. 점수 기록 뒤 되감기(트레이 비움)는 쓰지 않고 마지막 프레임을 카메라 이동과 함께 유지한다.
    (3.4, 4.5, 0, 1.1), (4.9, 7.5, 1.1, 3.7), (7.6, 8.1, 3.7, 4.2), (8.1, 10.2, 4.2, 5.6),
    (10.2, 11.9, 5.6, 6.9), (11.9, 13.4, 6.9, 8.4)]
HOLD_SRC, HOLD_END, DUR = 13.4, 13.2, 13.2
END0 = 10.9

def out_t(s):
    for a, b, c, d in SEGS:
        if a <= s <= b: return c + (s - a) / (b - a) * (d - c)

POP = out_t(10.65)        # 요트 말풍선
REC = out_t(12.27)        # 점수 기록
ROLL3 = out_t(7.85)

def base(name, texts):
    return {
        "name": name, "source": "{RAW}/last-die-heaven/timeline.json", "fps": 30, "duration": DUR,
        "out": f"/tmp/out/{name}_silent.mp4", "audio": f"/tmp/out/{name}.wav", "still_dir": "/tmp/stills",
        "segments": [{"src": [a, b], "out": [c, d]} for a, b, c, d in SEGS] + [{"src": [HOLD_SRC, HOLD_SRC], "out": [8.4, DUR]}],
        "camera": [
            {"t": 0, "cx": 810, "cy": 1900, "zoom": 1.18},
            {"t": 1.0, "cx": 930, "cy": 1890, "zoom": 1.3, "ease": "inout"},
            {"t": 1.8, "cx": 1050, "cy": 1890, "zoom": 1.4, "ease": "inout"},
            {"t": 3.7, "cx": 1110, "cy": 1880, "zoom": 1.46, "ease": "inout"},
            {"t": round(POP - 0.1, 2), "cx": 1150, "cy": 1870, "zoom": 1.58, "ease": "inout"},
            {"t": round(POP + 0.8, 2), "cx": 880, "cy": 1880, "zoom": 1.3, "ease": "inout"},
            {"t": 8.6, "cx": 810, "cy": 1950, "zoom": 1.15, "ease": "inout"},
            {"t": DUR, "cx": 810, "cy": 1950, "zoom": 1.2}],
        "dim_above": {"y": 1350, "soft": 160, "backdrop": "board", "sat": 1.6, "keys": [{"t": 0, "amount": 0.22, "blur": 46}, {"t": 20, "amount": 0.22, "blur": 46}]},
        "vignette": 0.35,
        "flash": [{"t": round(POP - 0.12, 2), "a": 0}, {"t": round(POP, 2), "a": 0.38}, {"t": round(POP + 0.4, 2), "a": 0}, {"t": 20, "a": 0}],
        "text": texts + [{"t": [0.4, END0 + 0.1], "text": "YachtDiceLab", "y": 0.275, "align": "left", "x": 660, "size": 44, "weight": "SemiBold", "in": 0.5, "out": 0.4, "anim": "fade", "shadow": 1.2}],
        "endcard": {"t": [END0, DUR], "y": 0.46, "dim": 0.86, "cta": "지금 한 판", "note": "고정 시드로 재현한 연출 장면입니다.\n실제 결과는 판마다 다릅니다."},
        "sound": {"dice": 1.15, "whoosh": 0.5, "ui": 0.7, "duck": 0.55, "lufs": -14, "fade_out": 0.5, "stems_dir": "/tmp/out/stems",
                  "gains": {"dice": 1.15, "whoosh": 0.9, "ui": 1.7, "amb": 0.9, "tension": 0.9, "sting": 0.85, "music": 0.9},
                  "cues": [
                      {"type": "ambience", "t": 0, "d": DUR, "g": 0.22, "lp": 2200},
                      {"type": "pad", "t": 0.0, "d": round(POP, 2), "notes": [57, 64, 69], "g": 0.28, "bright": 0.4},
                      {"type": "heartbeat", "t": round(ROLL3 - 1.0, 2), "d": round(POP - ROLL3 + 1.0 - 0.2, 2), "a": 58, "b": 100, "g": 0.8},
                      {"type": "reverse", "t": round(POP, 2), "d": 1.4, "g": 0.6},
                      {"type": "sting", "t": round(POP, 2), "g": 1.0},
                      {"type": "pad", "t": round(POP, 2), "d": round(DUR - POP - 1.0, 2), "notes": [60, 64, 67, 72], "g": 0.34, "bright": 0.6, "attack": 0.3},
                      {"type": "pop", "t": round(REC, 2), "f": 740, "g": 0.6},
                      {"type": "pluck", "t": END0, "m": 76, "d": 1.8, "g": 0.5}],
                  "stopdown": [[round(POP - 0.22, 2), round(POP - 0.02, 2)]]},
    }

A = base("fa_question", [
    {"t": [0.25, 3.6], "text": "마지막 한 개, 두 번 굴려\n{6}이 나올 확률은?", "y": 0.15, "size": 90},
    {"t": [round(POP + 1.0, 2), END0 + 0.1], "text": "정답 약 {31%}", "y": 0.15, "size": 118},
    {"t": [round(POP + 1.3, 2), END0 + 0.1], "text": "1 − (5/6)²", "y": 0.2, "size": 66, "weight": "SemiBold"},
    {"t": [round(POP + 1.6, 2), END0 + 0.1], "text": "이 영상은 성공한 한 판만 보여 줍니다", "y": 0.232, "size": 46, "weight": "SemiBold"}])
B = base("fb_lastchance", [
    {"t": [0.25, 2.4], "text": "네 개의 {6}.\n마지막이 6이면 {요트}.", "y": 0.15, "size": 90},
    {"t": [2.7, round(POP - 0.2, 2)], "text": "마지막 기회.", "y": 0.15, "size": 120}])
for e in (A, B):
    json.dump(e, open(f"{OUT}/{e['name']}.json", "w"), ensure_ascii=False, indent=1)
print("POP", round(POP, 2), "REC", round(REC, 2), "ROLL3", round(ROLL3, 2))
