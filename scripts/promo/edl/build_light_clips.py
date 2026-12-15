#!/usr/bin/env python3
"""가벼운 실험용 짧은 클립 5종 (YACHTLAB-GROWTH-FIRST, 12-15): 시네마틱 완성도보다 "재미 있는 순간·확률 이야기·밈·소리"를 빨리 여러 개.
실제 게임 화면을 그대로 쓴다(말풍선 등 게임 요소를 가리거나 다시 그리지 않음, 어두운 윗띠·합성 없음). 카메라는 고정(보드 열 전체), 글자와 끝 카드만 얹는다.
원본은 merge-raw.py로 이은 $PROMO_RAW/montage(매크로 0~7.9초(요트 기록 뒤 장면 포함) = 지옥 보드 첫 굴림 요트 시드 563, 이후 L(t)=7.9+t = 천국 보드 마지막 한 개 시드 1864).
사용: PROMO_RAW=<상위 폴더> python3 scripts/promo/edl/build_light_clips.py <출력 폴더>
"""
import json, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/edl"
os.makedirs(OUT, exist_ok=True)
OFF = 7.9
L = lambda s: s + OFF
CAM = [{"t": 0, "cx": 612, "cy": 1345, "zoom": 1.12}, {"t": 10, "cx": 612, "cy": 1290, "zoom": 1.26, "ease": "inout"}, {"t": 60, "cx": 612, "cy": 1290, "zoom": 1.26}]  # 느린 밀어 넣기: 정지에 가까운 순간에도 화면이 살아 있게(게임 화면은 그대로)
LABEL = {"t": [0.3, 99], "text": "YachtDiceLab  ·  고정 시드 재현 장면", "y": 0.345, "align": "left", "x": 60, "size": 34, "weight": "SemiBold", "in": 0.4, "out": 0.3, "anim": "fade", "shadow": 1.2}

def clip(name, segs, dur, end0, texts, cues, gains=None, stopdown=None):
    last = segs[-1][1]
    out_end = segs[-1][3]
    texts = [dict(t, **{"t": [t["t"][0], min(t["t"][1], end0 + 0.1)]}) for t in texts]
    lab = dict(LABEL, t=[0.3, end0 + 0.1])
    return {
        "name": name, "source": "{RAW}/montage/timeline.json", "fps": 30, "duration": dur,
        "out": f"/tmp/out/{name}_silent.mp4", "audio": f"/tmp/out/{name}.wav", "still_dir": "/tmp/stills",
        "segments": [{"src": [a, b], "out": [c, d]} for a, b, c, d in segs] + ([{"src": [last, last], "out": [out_end, dur]}] if out_end < dur else []),
        "camera": CAM, "vignette": 0.25,
        "text": texts + [lab],
        "endcard": {"t": [end0, dur], "y": 0.46, "dim": 0.95, "cta": "지금 한 판", "note": "고정 시드로 재현한 연출 장면입니다.\n실제 결과는 판마다 다릅니다."},
        "sound": {"dice": 1.15, "whoosh": 0.5, "ui": 0.7, "duck": 0.55, "lufs": -14, "fade_out": 0.5, "stems_dir": f"/tmp/out/stems_{name}",
                  "gains": gains or {"dice": 1.15, "whoosh": 0.9, "ui": 1.7, "amb": 0.9, "tension": 0.9, "sting": 0.85, "music": 0.9},
                  "cues": cues, "stopdown": stopdown or []},
    }

def amb(dur, lp=1800): return {"type": "ambience", "t": 0, "d": dur, "g": 0.22, "lp": lp}

clips = []
# 1) 퀴즈: 한 번에 요트가 나올 확률 (댓글 유도형 질문, 정답 1296분의 1)
D, E = 8.25, 6.85
clips.append(clip("q1_quiz_1296", [(0.38, 3.6, 0, 4.0), (3.6, 7.85, 4.0, 8.25)], D, E, [
    {"t": [0, 4.0], "text": "한 번에 요트가\n나올 확률은?", "y": 0.15, "size": 84, "in": 0.04},
    {"t": [0.2, 4.0], "text": "① 36분의 1    ② 216분의 1\n③ 1296분의 1", "y": 0.255, "size": 46, "weight": "SemiBold"},
    {"t": [4.1, E], "text": "정답 ③\n{1296분의 1}", "y": 0.2, "size": 100}],
    [amb(D), {"type": "pad", "t": 0, "d": 4.0, "notes": [45, 57, 60, 64], "g": 0.3, "bright": 0.3}, {"type": "reverse", "t": 4.0, "d": 1.0, "g": 0.5},
     {"type": "sting", "t": 4.0, "g": 0.55}, {"type": "pluck", "t": E, "m": 76, "d": 1.4, "g": 0.5}], stopdown=[[3.8, 3.98]]))
# 2) 밈: 오늘 운 다 썼다
D, E = 6.5, 5.1
clips.append(clip("m1_meme_luck", [(0.38, 3.6, 0, 3.2), (3.6, 6.9, 3.2, 6.5)], D, E, [
    {"t": [0, 3.15], "text": "오늘 운 다 썼다", "y": 0.15, "size": 104, "in": 0.04},
    {"t": [3.3, E], "text": "{1296분의 1}", "y": 0.15, "size": 112}],
    [amb(D), {"type": "pad", "t": 0, "d": 3.2, "notes": [45, 57, 60, 64], "g": 0.3, "bright": 0.3}, {"type": "sting", "t": 3.2, "g": 0.9},
     {"type": "pluck", "t": E, "m": 76, "d": 1.2, "g": 0.5}], stopdown=[[3.0, 3.18]]))
# 3) 퀴즈: 네 개의 6을 잡고 마지막 한 개를 두 번 굴려 6이 나올 확률(정답 약 31%)
SEG3 = [(L(3.4), L(4.5), 0, 1.1), (L(4.9), L(7.5), 1.1, 3.3), (L(7.6), L(10.3), 3.3, 5.3), (L(10.3), L(15.2), 5.3, 10.2)]
POP = 5.3 + (L(10.78) - L(10.3))
D, E = 10.2, 8.8
clips.append(clip("q2_quiz_31", SEG3, D, E, [
    {"t": [0, 3.3], "text": "마지막 한 개, 두 번 굴려\n6이 나올 확률은?", "y": 0.17, "size": 76, "in": 0.04},
    {"t": [0.3, round(POP - 0.1, 2)], "text": "① 6분의 1   ② 약 31%   ③ 2분의 1", "y": 0.255, "size": 44, "weight": "SemiBold"},
    {"t": [round(POP + 0.6, 2), E], "text": "정답 ② 약 {31%}", "y": 0.17, "size": 100},
    {"t": [round(POP + 1.0, 2), E], "text": "1 − (5/6)² ≈ 0.31", "y": 0.225, "size": 50, "weight": "SemiBold"}],
    [amb(D, 2200), {"type": "pad", "t": 0, "d": round(POP, 2), "notes": [57, 64, 69], "g": 0.28, "bright": 0.4},
     {"type": "heartbeat", "t": round(3.3 - 1.0, 2), "d": round(POP - 3.3 + 0.8, 2), "a": 58, "b": 100, "g": 0.8},
     {"type": "reverse", "t": round(POP, 2), "d": 1.4, "g": 0.6}, {"type": "sting", "t": round(POP, 2), "g": 1.0},
     {"type": "pad", "t": round(POP, 2), "d": round(D - POP - 1.0, 2), "notes": [60, 64, 67, 72], "g": 0.34, "bright": 0.6, "attack": 0.3},
     {"type": "pluck", "t": E, "m": 76, "d": 1.4, "g": 0.5}], stopdown=[[round(POP - 0.22, 2), round(POP - 0.02, 2)]]))
# 4) 밈: 제발 6… (같은 한 판을 반응 문구로)
clips.append(clip("m2_meme_please", SEG3, D, E, [
    {"t": [0, 2.7], "text": "6 네 개 잡았다\n이제 마지막 한 개만", "y": 0.17, "size": 80, "in": 0.04},
    {"t": [2.7, 3.55], "text": "…4", "y": 0.17, "size": 130},
    {"t": [3.6, round(POP - 0.1, 2)], "text": "제발 6…", "y": 0.17, "size": 120},
    {"t": [round(POP + 0.2, 2), E], "text": "{요트}!!", "y": 0.17, "size": 132}],
    [amb(D, 2200), {"type": "pad", "t": 0, "d": round(POP, 2), "notes": [57, 64, 69], "g": 0.28, "bright": 0.4},
     {"type": "heartbeat", "t": round(3.3 - 1.0, 2), "d": round(POP - 3.3 + 0.8, 2), "a": 58, "b": 100, "g": 0.8},
     {"type": "reverse", "t": round(POP, 2), "d": 1.4, "g": 0.6}, {"type": "sting", "t": round(POP, 2), "g": 1.0},
     {"type": "pad", "t": round(POP, 2), "d": round(D - POP - 1.0, 2), "notes": [60, 64, 67, 72], "g": 0.34, "bright": 0.6, "attack": 0.3},
     {"type": "pluck", "t": E, "m": 76, "d": 1.4, "g": 0.5}], stopdown=[[round(POP - 0.22, 2), round(POP - 0.02, 2)]]))
# 5) 소리 중심: 주사위 굴림 ASMR(가볍게, 소리는 OWNER가 들어 판단)
D, E = 7.85, 6.45
clips.append(clip("s1_asmr_roll", [(0.38, 3.6, 0, 3.6), (3.6, 7.85, 3.6, 7.85)], D, E, [
    {"t": [0, 3.0], "text": "주사위 소리 ASMR", "y": 0.16, "size": 90, "in": 0.04},
    {"t": [0.4, 3.0], "text": "이어폰 추천", "y": 0.215, "size": 48, "weight": "SemiBold"}],
    [{"type": "ambience", "t": 0, "d": D, "g": 0.2, "lp": 1800}, {"type": "pad", "t": 0, "d": D - 1.0, "notes": [57, 64, 69], "g": 0.22, "bright": 0.4}, {"type": "sting", "t": 3.6, "g": 0.5}, {"type": "pluck", "t": E, "m": 76, "d": 1.2, "g": 0.4}],
    gains={"dice": 1.25, "whoosh": 0.8, "ui": 1.0, "amb": 0.9, "tension": 0.5, "sting": 0.6, "music": 0.6}))
for c in clips:
    json.dump(c, open(f"{OUT}/{c['name']}.json", "w"), ensure_ascii=False, indent=1)
print([c["name"] for c in clips], "POP(q2)", round(POP, 2))
