#!/usr/bin/env python3
"""게임 매력 3편 "AI 도전" (한국어·영어): AI 대전(어려움)에서 내 굴림과 AI의 굴림(고정·재굴림)이 번갈아 진행되고 점수판에 나와 AI의 점수가 쌓이는 실제 진행을 보여 준다.
카메라는 첫 1~2초 주사위 위로 크게 당겨 시작해 물러나고, AI 차례는 빠르게 돌리며, 끝에서 점수판(나 vs AI)으로 옮겨 간다. 끝 카드 뒤 처음 장면으로 이어져 반복 재생이 자연스럽다.
승패·"AI를 이긴다"·실력 관련 말은 하지 않는다(시드 고정 재현이라 결과가 정해져 있다). AI는 게임 안의 5단계 난이도 중 '어려움'을 골랐다는 사실만 말한다.
원본: scenarios.mjs ai-challenge-tall --look hell 촬영 $PROMO_RAW/ai-challenge-tall-hell (30fps, 내 굴림 0.5·기록 4.0·AI 5.3~11.5·내 굴림 12.0·기록 15.3·AI 16.8~20.5, 끝 21.8).
사용: PROMO_RAW=<상위 폴더> python3 scripts/promo/edl/build_ai.py <출력 폴더>
"""
import json, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/edl"
os.makedirs(OUT, exist_ok=True)
# (원본 시작, 원본 끝, 배속): AI 차례는 빠르게
PLAN = [(0.5, 4.3, 1.0), (4.3, 11.5, 2.0), (11.5, 15.5, 1.3), (15.5, 20.8, 2.2), (20.8, 21.8, 1.0)]
LANG = {
 "ko": dict(hook="AI와 한 판\n{어려움}으로 붙어요", hook_end=3.0, tB="{AI}가 직접 고정하고 굴려요", tC="번갈아 굴려서", tD="점수 칸을 채워 가요", tE="{나} vs {AI}",
            label="YachtDiceLab  ·  고정 시드 재현 장면", cta="지금 한 판", note="AI 대전은 난이도를 고를 수 있어요.\n고정 시드로 재현한 장면이며 결과는 판마다 달라요."),
 "en": dict(hook="Take on the AI\non {Hard}", hook_end=3.0, tB="{AI} holds and rerolls", tC="Take turns rolling", tD="Fill the sheet", tE="{You} vs {AI}",
            label="YachtDiceLab  ·  fixed-seed recreation", cta="Play a round", note="Pick the AI's difficulty yourself.\nRecreated with a fixed seed; results vary. UI shown in Korean."),
}

def build(lang):
    L = LANG[lang]
    segs, o, bounds = [], 0.0, []
    for a, b, sp in PLAN:
        d = o + (b - a) / sp
        segs.append({"src": [a, b], "out": [round(o, 3), round(d, 3)]}); bounds.append((a, b, o, d)); o = d
    pan = 1.6                                       # 마지막 장면을 멈춘 채 점수판으로 카메라를 옮겨 읽게 한다
    segs.append({"src": [21.8, 21.8], "out": [round(o, 3), round(o + pan, 3)]})
    E = o + pan; D = E + 2.2
    segs.append({"src": [21.8, 21.8], "out": [round(E, 3), round(D, 3)]})
    O = lambda s: next(c + (s - a) / (b - a) * (d - c) for a, b, c, d in bounds if a <= s <= b)
    cam = [{"t": 0, "cx": 612, "cy": 1000, "zoom": 1.8}, {"t": 1.4, "cx": 612, "cy": 1345, "zoom": 1.12, "ease": "inout"},
           {"t": round(O(20.8), 2), "cx": 612, "cy": 1300, "zoom": 1.18, "ease": "inout"}, {"t": round(O(21.8) + 0.2, 2), "cx": 612, "cy": 1300, "zoom": 1.18},
           {"t": round(E - 0.3, 2), "cx": 1545, "cy": 1230, "zoom": 1.0, "ease": "inout"}, {"t": round(D, 2), "cx": 1545, "cy": 1230, "zoom": 1.0}]
    text = [{"t": [0, L["hook_end"]], "text": L["hook"], "y": 0.15, "size": 82, "in": 0.04},
            {"t": [round(O(4.4), 2), round(O(11.4), 2)], "text": L["tB"], "y": 0.15, "size": 74, "in": 0.12},
            {"t": [round(O(11.6), 2), round(O(15.4), 2)], "text": L["tC"], "y": 0.15, "size": 80, "in": 0.12},
            {"t": [round(O(15.6), 2), round(O(20.7), 2)], "text": L["tD"], "y": 0.15, "size": 80, "in": 0.12},
            {"t": [round(O(20.9), 2), round(E - 0.05, 2)], "text": L["tE"], "y": 0.15, "size": 96, "in": 0.12},
            {"t": [0.3, round(E + 0.1, 2)], "text": L["label"], "y": 0.345, "align": "left", "x": 60, "size": 34, "weight": "SemiBold", "in": 0.4, "out": 0.3, "anim": "fade", "shadow": 1.2}]
    cues = [{"type": "ambience", "t": 0, "d": D, "g": 0.2, "lp": 2000}, {"type": "pad", "t": 0, "d": round(E, 2), "notes": [57, 64, 69, 72], "g": 0.24, "bright": 0.5},
            {"type": "pop", "t": round(O(4.0), 2), "f": 700, "g": 0.6}, {"type": "pop", "t": round(O(11.2), 2), "f": 560, "g": 0.5},
            {"type": "pop", "t": round(O(15.3), 2), "f": 700, "g": 0.6}, {"type": "pop", "t": round(O(20.5), 2), "f": 560, "g": 0.5},
            {"type": "reverse", "t": round(E - 0.4, 2), "d": 0.9, "g": 0.4}, {"type": "sting", "t": round(E, 2), "g": 0.5}, {"type": "pluck", "t": round(E + 0.15, 2), "m": 76, "d": 1.4, "g": 0.45}]
    name = f"ai_{lang}"
    return {"name": name, "source": "{RAW}/ai-challenge-tall-hell/timeline.json", "fps": 30, "duration": round(D, 3),
            "out": f"/tmp/out/{name}_silent.mp4", "audio": f"/tmp/out/{name}.wav", "still_dir": "/tmp/stills",
            "segments": segs, "camera": cam, "vignette": 0.25, "text": text,
            "endcard": {"t": [round(E, 3), round(D, 3)], "y": 0.46, "dim": 0.95, "cta": L["cta"], "note": L["note"]},
            "sound": {"dice": 1.15, "whoosh": 0.5, "ui": 0.9, "duck": 0.55, "lufs": -14, "fade_out": 0.5, "stems_dir": f"/tmp/out/stems_{name}",
                      "gains": {"dice": 1.15, "whoosh": 0.9, "ui": 1.3, "amb": 0.9, "tension": 0.6, "sting": 0.7, "music": 0.9}, "cues": cues, "stopdown": []}}

for lang in LANG:
    json.dump(build(lang), open(f"{OUT}/ai_{lang}.json", "w"), ensure_ascii=False, indent=1)
print("ai_ko, ai_en")
