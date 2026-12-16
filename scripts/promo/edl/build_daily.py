#!/usr/bin/env python3
"""게임 매력 4편째 "오늘의 요트" (한국어·영어): 홈의 '오늘의 도전' 카드 → 공식 도전 시작 → 굴리고 다시 굴려 점수 칸에 기록하는 3라운드.
모두 같은 주사위로 하루 한 번 도전한다는 사실(게임 안 안내 문구 "모두 같은 주사위로 12라운드")만 말하고, 순위·점수 자랑·보상 같은 말은 하지 않는다.
원본: scenarios-daily.mts 촬영 $PROMO_RAW/daily (30fps, 홈 0·시작 1.8·1라운드 3.0·2라운드 6.6·3라운드 11.9·끝 17.2, 끝 18.0). 이 컴퓨터 안의 실제 서버 코드 + 테스트 계정.
사용: PROMO_RAW=<상위 폴더> python3 scripts/promo/edl/build_daily.py <출력 폴더>
"""
import json, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/edl"
os.makedirs(OUT, exist_ok=True)
# 움직임이 있는 구간만 이어 붙인다(촬영본은 굴림이 멈춘 뒤 기다리는 시간이 길다): 시작 직전 홈 · 1라운드 굴림 · 점수 기록 · 2라운드 굴림·재굴림·기록 · 3라운드 굴림·재굴림·기록
PLAN = [(1.35, 2.4, 1.0), (3.2, 5.0, 1.0), (5.45, 6.05, 1.0), (6.5, 7.8, 1.0), (8.6, 9.75, 1.0), (10.7, 11.5, 1.0), (11.8, 12.9, 1.0), (13.85, 15.35, 1.0), (16.1, 16.85, 1.0)]
LANG = {
 "ko": dict(hook="모두 같은 주사위로\n하루 한 번", tB="굴리고, 다시 굴려요", tC="점수 칸에 기록해요", tD="12라운드를 채워요", tE="오늘의 요트",
            cta="오늘의 한 판", note="공식 도전은 하루 한 번이에요.\n테스트 계정으로 촬영한 장면이에요."),
 "en": dict(hook="Same dice\nfor everyone", tB="Roll, reroll", tC="Mark a box", tD="12 rounds", tE="Daily Yacht",
            cta="Today's round", note="One official run a day.\nFilmed with a test account. UI shown in Korean."),
}

def build(lang):
    L = LANG[lang]
    segs, o, bounds = [], 0.0, []
    for a, b, sp in PLAN:
        d = o + (b - a) / sp
        segs.append({"src": [a, b], "out": [round(o, 3), round(d, 3)]}); bounds.append((a, b, o, d)); o = d
    hold = 1.1
    segs.append({"src": [17.9, 17.9], "out": [round(o, 3), round(o + hold, 3)]})
    E = o + hold; D = E + 2.2
    segs.append({"src": [17.9, 17.9], "out": [round(E, 3), round(D, 3)]})
    def O(s):  # 원본 시각 → 출력 시각(구간 밖이면 다음 구간의 시작)
        for a, b, c, d in bounds:
            if a <= s <= b: return c + (s - a) / (b - a) * (d - c)
            if s < a: return c
        return bounds[-1][3]
    t1 = O(3.2)
    cam = [{"t": 0, "cx": 540, "cy": 560, "zoom": 1.3}, {"t": round(t1 - 0.1, 2), "cx": 540, "cy": 560, "zoom": 1.2}, {"t": round(t1 + 0.45, 2), "cx": 540, "cy": 1000, "zoom": 1.0, "ease": "inout"},
           {"t": round(o - 0.05, 2), "cx": 540, "cy": 1040, "zoom": 1.1}, {"t": round(D, 2), "cx": 540, "cy": 700, "zoom": 1.15, "ease": "inout"}]   # 보드 구간은 천천히 다가가고, 끝에서 점수판으로 올라간다
    text = [{"t": [0, round(O(6.05), 2)], "text": L["hook"], "y": 0.15, "size": 82, "in": 0.04},
            {"t": [round(O(6.5) + 0.05, 2), round(O(9.75), 2)], "text": L["tB"], "y": 0.15, "size": 80, "in": 0.12},
            {"t": [round(O(10.7) + 0.05, 2), round(O(12.9), 2)], "text": L["tC"], "y": 0.15, "size": 80, "in": 0.12},
            {"t": [round(O(13.85) + 0.05, 2), round(O(15.35), 2)], "text": L["tD"], "y": 0.15, "size": 80, "in": 0.12},
            {"t": [round(O(16.1) + 0.05, 2), round(E - 0.05, 2)], "text": L["tE"], "y": 0.15, "size": 96, "in": 0.12}]
    cues = [{"type": "ambience", "t": 0, "d": D, "g": 0.2, "lp": 2000}, {"type": "pad", "t": 0, "d": round(E, 2), "notes": [57, 64, 69, 72], "g": 0.24, "bright": 0.5},
            {"type": "pop", "t": round(O(1.95), 2), "f": 620, "g": 0.55},
            {"type": "pop", "t": round(O(5.7), 2), "f": 700, "g": 0.6}, {"type": "pop", "t": round(O(10.95), 2), "f": 700, "g": 0.6}, {"type": "pop", "t": round(O(16.3), 2), "f": 700, "g": 0.6},
            {"type": "reverse", "t": round(E - 0.4, 2), "d": 0.9, "g": 0.4}, {"type": "sting", "t": round(E, 2), "g": 0.5}, {"type": "pluck", "t": round(E + 0.15, 2), "m": 76, "d": 1.4, "g": 0.45}]
    name = f"daily_{lang}"
    return {"name": name, "source": "{RAW}/daily/timeline.json", "fps": 30, "duration": round(D, 3),
            "out": f"/tmp/out/{name}_silent.mp4", "audio": f"/tmp/out/{name}.wav", "still_dir": "/tmp/stills",
            "segments": segs, "camera": cam, "vignette": 0.25, "text": text,
            "dim_above": {"y": 940, "soft": 120, "keys": [{"t": 0, "amount": 0.8, "blur": 0}, {"t": round(D, 2), "amount": 0.8, "blur": 0}]},  # 점수표·홈 카드 위로 글자를 얹으므로 윗면을 어둡게(흰 면 위 흰 글자 방지)
            "endcard": {"t": [round(E, 3), round(D, 3)], "y": 0.46, "dim": 0.95, "cta": L["cta"], "note": L["note"]},
            "sound": {"dice": 1.15, "whoosh": 0.5, "ui": 0.9, "duck": 0.55, "lufs": -14, "fade_out": 0.5, "stems_dir": f"/tmp/out/stems_{name}",
                      "gains": {"dice": 1.15, "whoosh": 0.9, "ui": 1.3, "amb": 0.9, "tension": 0.6, "sting": 0.7, "music": 0.9}, "cues": cues, "stopdown": []}}

for lang in LANG:
    json.dump(build(lang), open(f"{OUT}/daily_{lang}.json", "w"), ensure_ascii=False, indent=1)
print("daily_ko, daily_en")
