#!/usr/bin/env python3
"""`last-die-tall` 촬영(세로 전용 구역 촬영, 시드 1864) → 숏폼 2편의 EDL. MARKETING-KNOWLEDGE-1 3차 편집.
  A 질문형(question) / B 서사형(last-chance). 원본은 태블릿 세로 레이아웃(768 CSS px)의 구역 촬영(2235×2460, dsf 3)이라
  카메라 좌표는 이 원본 px다: 보드 열 x≈15~1209·y≈279~2439, 주사위 트레이 y≈417~1905, 고정 선반 y≈1905~2151, 점수표 열 x≈1260~2214(요트 행 y≈1791, 합계 y≈1917).
사용: PROMO_RAW=<촬영 상위 폴더> python3 scripts/promo/edl/build_last_die_tall.py <출력 폴더>   (촬영 폴더는 $PROMO_RAW/last-die-tall-heaven)
사건 시각(원본 초): roll 0.68, land 2.75, hold 3.62.., roll 5.22, 착지 6.74, roll 7.85, 요트 10.78, 기록 12.27, 끝 15.3.
"""
import json, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/edl"
os.makedirs(OUT, exist_ok=True)
SEGS = [(4.2, 7.5, 0, 2.6), (7.6, 8.1, 2.6, 3.1), (8.1, 10.3, 3.1, 4.5),
        (10.3, 12.0, 4.5, 5.8), (12.0, 15.2, 5.8, 9.0)]   # 4개의 6이 선반에 이미 고정된 상태에서 시작(첫 프레임부터 상황이 읽힘)   # 마지막 구간: 기록 뒤 실제 장면(+50이 점수표에 채워짐, 다음 라운드)
DUR, END0 = 11.5, 9.2
LASTSRC = 15.25

def out_t(s):
    for a, b, c, d in SEGS:
        if a <= s <= b: return c + (s - a) / (b - a) * (d - c)

POP, REC, ROLL3 = out_t(10.78), out_t(12.27), out_t(7.85)
assert POP + 1.0 < END0
BX, BY = 612, 1380            # 보드 열 중심
SX, SY = 1737, 1500           # 점수표 열(요트 행·합계가 보이는 높이)

def base(name, texts):
    return {
        "name": name, "source": "{RAW}/last-die-tall-heaven/timeline.json", "fps": 30, "duration": DUR,
        "out": f"/tmp/out/{name}_silent.mp4", "audio": f"/tmp/out/{name}.wav", "still_dir": "/tmp/stills",
        "segments": [{"src": [a, b], "out": [c, d]} for a, b, c, d in SEGS] + [{"src": [LASTSRC, LASTSRC], "out": [9.0, DUR]}],
        "camera": [
            {"t": 0, "cx": BX, "cy": 1330, "zoom": 1.2},
            {"t": 2.6, "cx": 600, "cy": 1310, "zoom": 1.42, "ease": "inout"},       # 마지막 굴림: 트레이+고정 선반이 함께 보이는 높이로 다가감(네 개의 6이 선반에 남는다)
            {"t": round(POP - 0.4, 2), "cx": 600, "cy": 1310, "zoom": 1.42, "ease": "inout"},
            {"t": round(POP - 0.05, 2), "cx": 610, "cy": 1250, "zoom": 1.28, "ease": "inout"},       # 요트 말풍선(보드 열 맨 위)이 함께 들어오는 폭
            {"t": round(REC - 0.2, 2), "cx": 610, "cy": 1300, "zoom": 1.2, "ease": "inout"},
            {"t": round(REC + 0.5, 2), "cx": SX, "cy": SY, "zoom": 1.3, "ease": "inout"},   # 점수표로 이동: 요트 +50
            {"t": round(REC + 2.3, 2), "cx": SX, "cy": SY, "zoom": 1.34, "ease": "inout"},
            {"t": round(REC + 3.0, 2), "cx": BX, "cy": 1400, "zoom": 1.12, "ease": "inout"},
            {"t": DUR, "cx": BX, "cy": 1400, "zoom": 1.15}],
        "dim_above": {"y": 1180, "soft": 200, "keys": [{"t": 0, "amount": 0, "blur": 0}, {"t": round(REC - 0.3, 2), "amount": 0, "blur": 0}, {"t": round(REC + 0.2, 2), "amount": 0.82, "blur": 0}, {"t": round(REC + 2.4, 2), "amount": 0.82, "blur": 0}, {"t": round(REC + 3.0, 2), "amount": 0, "blur": 0}, {"t": 20, "amount": 0, "blur": 0}]},  # 점수표 구간: 글자가 흰 표 위에서 읽히도록 위쪽을 어둡게
        "vignette": 0.3,
        "flash": [{"t": round(POP - 0.12, 2), "a": 0}, {"t": round(POP, 2), "a": 0.38}, {"t": round(POP + 0.4, 2), "a": 0}, {"t": 20, "a": 0}],
        "text": texts + [{"t": [0.4, END0 + 0.1], "text": "YachtDiceLab", "y": 0.27, "align": "left", "x": 60, "size": 40, "weight": "SemiBold", "in": 0.5, "out": 0.4, "anim": "fade", "shadow": 1.2}],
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
                      {"type": "pluck", "t": round(REC + 0.55, 2), "m": 83, "d": 0.9, "g": 0.35},
                      {"type": "pluck", "t": END0, "m": 76, "d": 1.8, "g": 0.5}],
                  "stopdown": [[round(POP - 0.22, 2), round(POP - 0.02, 2)]]},
    }

A = base("ta_question", [
    {"t": [0.1, 3.5], "text": "마지막 한 개, 두 번 굴려\n{6}이 나올 확률은?", "y": 0.15, "size": 84},
    {"t": [round(POP + 1.0, 2), END0 + 0.1], "text": "정답 약 {31%}", "y": 0.15, "size": 112},
    {"t": [round(POP + 1.4, 2), END0 + 0.1], "text": "이 영상은 성공한 한 판만 보여 줍니다", "y": 0.21, "size": 44, "weight": "SemiBold"}])
B = base("tb_lastchance", [
    {"t": [0.1, 2.4], "text": "네 개의 {6}.\n마지막이 6이면 {요트}.", "y": 0.15, "size": 84},
    {"t": [2.6, round(POP - 0.2, 2)], "text": "마지막 기회.", "y": 0.15, "size": 116},
    {"t": [round(REC + 0.4, 2), END0 + 0.1], "text": "{요트} +50", "y": 0.15, "size": 110}])
for e in (A, B):
    json.dump(e, open(f"{OUT}/{e['name']}.json", "w"), ensure_ascii=False, indent=1)
print("POP", round(POP, 2), "REC", round(REC, 2), "ROLL3", round(ROLL3, 2))
