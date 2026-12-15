#!/usr/bin/env python3
"""홍보 영상 기술 점검 (MARKETING-KNOWLEDGE-1, 04-QUALITY-CHECKLIST §4). 객관적으로 잴 수 있는 것만 본다.
사용: python3 scripts/promo/qc.py <영상.mp4> [--edl edl.json] [--json 결과.json]
확인: 컨테이너·코덱·해상도·fps·길이 / 중복 프레임 비율·최장 연속 / PTS 간격 균일 / 소리 크기(LUFS)·true peak / 첫 프레임이 빈 화면이 아닌지 /
      (edl 있을 때) 글자 상자가 안전 영역 안인지 / 끝 카드 유지 시간.
귀로 듣는 품질·재미·예쁨은 판정하지 않는다(OWNER 몫, VERIFY-SPLIT D-1180). 안전 영역 수치는 제3자 자료라 미검증이다.
"""
import json, re, subprocess, sys
import numpy as np

SAFE = dict(top=210, bottom=370, left=60, right=120)
W, H = 1080, 1920
res = {"checks": [], "fail": []}

def check(name, ok, detail):
    res["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
    if not ok: res["fail"].append(name)
    print(("PASS " if ok else "FAIL ") + f"{name}: {detail}")

def run(cmd): return subprocess.run(cmd, capture_output=True, text=True)

def main():
    args = sys.argv[1:]
    path = args[0]
    edl_path = args[args.index("--edl") + 1] if "--edl" in args else None
    pr = json.loads(run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path]).stdout)
    v = next((s for s in pr["streams"] if s["codec_type"] == "video"), None)
    a = next((s for s in pr["streams"] if s["codec_type"] == "audio"), None)
    check("X1 재생 가능(스트림)", v is not None and float(pr["format"]["duration"]) > 1, f"video={bool(v)} audio={bool(a)} dur={pr['format'].get('duration')}")
    if not v: return finish()
    num, den = map(int, v["r_frame_rate"].split("/"))
    fps = num / den
    check("규격", v["codec_name"] == "h264" and (v["width"], v["height"]) == (W, H) and abs(fps - 30) < 0.01 and v["pix_fmt"] == "yuv420p",
          f"{v['codec_name']} {v['width']}x{v['height']} {fps:g}fps {v['pix_fmt']} audio={a['codec_name'] if a else None}")
    dur = float(pr["format"]["duration"])
    check("길이 5~60초(15~25초 권장)", 5 <= dur <= 60, f"{dur:.2f}s" + ("" if 15 <= dur <= 25 else " (권장 15~25초 밖: 가벼운 실험 클립은 사유 기록)"))
    # 프레임 해시: 축소 그레이 프레임을 읽어 직전과 같은지 본다
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", "scale=108:192,format=gray", "-f", "rawvideo", "-"], capture_output=True)
    fr = np.frombuffer(p.stdout, dtype=np.uint8).reshape(-1, 192, 108).astype(np.int16)
    diffs = np.abs(fr[1:] - fr[:-1]).mean(axis=(1, 2))
    dup = diffs < 0.02
    run_max = cur = 0
    for d in dup:
        cur = cur + 1 if d else 0; run_max = max(run_max, cur)
    res["dup_ratio"] = float(dup.mean())
    ptsout = run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "packet=pts_time", "-of", "csv=p=0", path]).stdout.split()
    pts = np.array(sorted(float(x) for x in ptsout if x))
    gaps = np.diff(pts)
    check("X2 PTS 간격 균일", gaps.size == 0 or (gaps.max() - gaps.min()) < 1.5 / fps, f"최소 {gaps.min()*1000:.1f} ms 최대 {gaps.max()*1000:.1f} ms")
    # 끝의 정지(엔드 카드 유지)는 제외하고 본다: 끝에서 1.5 s 구간 제외
    body = dup[: max(0, len(dup) - int(1.5 * fps))]
    check("X2 중복 프레임(끝 1.5s 제외)", body.mean() < 0.05, f"{body.mean()*100:.1f}% (최장 연속 {run_max}프레임, 의도된 정지 포함 전체 {dup.mean()*100:.1f}%)")
    f0 = fr[0].astype(np.float32)
    check("첫 프레임이 빈 화면 아님", f0.std() > 12, f"밝기 평균 {f0.mean():.0f} 표준편차 {f0.std():.0f}")
    check("첫 0.5초에 움직임", diffs[: int(0.5 * fps)].mean() > 0.5, f"평균 프레임 차 {diffs[:int(0.5*fps)].mean():.2f}")
    # 소리
    if a:
        o = run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"]).stderr
        i_l = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", o)[-1]); tp = float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", o)[-1])
        check("X5 소리 크기", -16 <= i_l <= -12 and tp <= -1.0, f"통합 {i_l} LUFS, true peak {tp} dBFS")
        check("소리 길이 = 영상 길이", abs(float(a["duration"]) - dur) < 0.1, f"audio {a['duration']}s / video {dur:.2f}s")
    else:
        check("소리 있음", False, "오디오 스트림 없음")
    if edl_path:
        edl = json.load(open(edl_path))
        sys.path.insert(0, __file__.rsplit("/", 1)[0])
        import edit
        from PIL import Image, ImageDraw
        d = ImageDraw.Draw(Image.new("RGB", (W, H)))
        bad = []
        for it in edl.get("text", []):
            fnt = edit.font(it.get("weight", "ExtraBold"), int(it.get("size", 96)))
            for ln in it["text"].split("\n"):
                txt = ln.replace("{", "").replace("}", "")
                tw = d.textlength(txt, font=fnt)
                x0 = (W - tw) / 2
                lh = int(it.get("size", 96) * it.get("leading", 1.18))
                n = len(it["text"].split("\n"))
                yc = it["y"] * H
                y0, y1 = yc - lh * n / 2, yc + lh * n / 2
                if x0 < SAFE["left"] or x0 + tw > W - SAFE["right"] or y0 < SAFE["top"] - 40 or y1 > H - SAFE["bottom"]:
                    bad.append(f"{ln!r} x[{x0:.0f},{x0+tw:.0f}] y[{y0:.0f},{y1:.0f}]")
            # 읽는 시간: 한글 7자/초 이하(글자 수/표시 시간)
            chars = len(re.sub(r"[\s{}]", "", it["text"])); shown = it["t"][1] - it["t"][0]
            if shown < 0.8 or chars / shown > 7: bad.append(f"읽는 시간 부족 {it['text']!r}: {chars}자/{shown:.1f}s")
        check("X3 글자 안전 영역·읽는 시간", not bad, "; ".join(bad) if bad else f"{len(edl.get('text', []))}개 항목 안전 영역 안")
        ec = edl.get("endcard")
        if ec: check("끝 카드 1.2초 이상", ec["t"][1] - ec["t"][0] >= 1.2, f"{ec['t'][1]-ec['t'][0]:.1f}s")
    finish()

def finish():
    if "--json" in sys.argv:
        json.dump(res, open(sys.argv[sys.argv.index("--json") + 1], "w"), ensure_ascii=False, indent=1)
    print("결과:", "불합격 " + ", ".join(res["fail"]) if res["fail"] else "객관 점검 통과(주관 품질은 OWNER)")
    sys.exit(1 if res["fail"] else 0)

main()
