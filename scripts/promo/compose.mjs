// 녹화한 실제 게임 클립을 10·15·30초 세로 숏폼으로 자른다(자막 띠만 추가, 게임 화면은 가공·생성하지 않는다).
// 사용: node scripts/promo/compose.mjs --dir /mnt/project-files/promo-1
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const DIR = args[args.indexOf("--dir") + 1] ?? "/tmp/promo-out";
const FONT = process.env.PROMO_FONT || "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"; // 한글 지원 글꼴(없으면 PROMO_FONT 지정)
const V = `${DIR}/video`;
const OUTD = `${DIR}/shorts`;
fs.mkdirSync(OUTD, { recursive: true });
const esc = (s) => s.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\u2019").replace(/%/g, "\\%");
const dur = (f) => parseFloat(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout);

/** seg: { file, ss, t, l1, l2 } — 게임 화면은 945×1680으로 줄여 아래에 두고, 위 240px 띠에 자막 2줄. 마지막 구간 끝 2초는 주소 카드. */
function build(name, segs, { endCard = true } = {}) {
  const inputs = []; const parts = [];
  segs.forEach((s, i) => {
    const path = `${V}/${s.file}.mp4`;
    const t = Math.min(s.t, dur(path) - s.ss);
    inputs.push("-ss", String(s.ss), "-t", String(t), "-i", path);
    const last = endCard && i === segs.length - 1;
    const card = last ? `,drawtext=fontfile=${FONT}:text='${esc("무료 · 가입 없이 바로 시작")}':fontsize=60:fontcolor=white:x=(w-text_w)/2:y=70:enable='gte(t,${(t - 2).toFixed(2)})',drawtext=fontfile=${FONT}:text='yachtdicelab.app':fontsize=76:fontcolor=0xffd86b:x=(w-text_w)/2:y=140:enable='gte(t,${(t - 2).toFixed(2)})'` : "";
    const cap = `drawtext=fontfile=${FONT}:text='${esc(s.l1)}':fontsize=72:fontcolor=white:x=(w-text_w)/2:y=48${last ? `:enable='lt(t,${(t - 2).toFixed(2)})'` : ""},drawtext=fontfile=${FONT}:text='${esc(s.l2 ?? "")}':fontsize=48:fontcolor=0xc9d6ff:x=(w-text_w)/2:y=150${last ? `:enable='lt(t,${(t - 2).toFixed(2)})'` : ""}`;
    parts.push(`[${i}:a]aresample=48000,asetpts=PTS-STARTPTS[a${i}]`);
    parts.push(`[${i}:v]scale=945:1680:flags=lanczos,pad=1080:1920:67:240:color=0x0e1b3d,setsar=1,fps=30,${cap}${card}[v${i}]`);
  });
  const total = segs.reduce((a, s, i) => a + Math.min(s.t, dur(`${V}/${s.file}.mp4`) - s.ss), 0);
  const filter = `${parts.join(";")};${segs.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${segs.length}:v=1:a=1[out][araw];[araw]afade=t=out:st=${(total - 0.7).toFixed(2)}:d=0.7,loudnorm=I=-16:TP=-1.5:LRA=11[aout]`;
  const out = `${OUTD}/${name}.mp4`;
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", filter, "-map", "[out]", "-map", "[aout]", "-c:a", "aac", "-b:a", "160k", "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: "inherit" });
  console.log(r.status === 0 ? `${name}: ${dur(out).toFixed(1)}s` : `${name}: 실패`);
}

const has = (n) => fs.existsSync(`${V}/${n}.mp4`);
if (has("yacht-heaven-9x16")) build("short-10s-yacht-heaven", [{ file: "yacht-heaven-9x16", ss: 0, t: 10, l1: "마지막 턴, 요트!", l2: "천국 보드판 · 천사 주사위" }]);
if (has("yacht-heaven-9x16") && has("yacht-hell-9x16"))
  build("short-15s-heaven-vs-hell", [
    { file: "yacht-heaven-9x16", ss: 0, t: 7.5, l1: "천국에서 요트!", l2: "천국 보드판 · 천사 주사위" },
    { file: "yacht-hell-9x16", ss: 0, t: 7.5, l1: "지옥에서도 요트!", l2: "지옥 보드판 · 악마 주사위" },
  ]);
if (["ai-challenge-9x16", "yacht-classic-9x16", "board-heaven-9x16", "board-hell-9x16", "board-deep_sea-9x16", "board-volcano-9x16"].every(has))
  build("short-30s-highlights", [
    { file: "ai-challenge-9x16", ss: 0, t: 11, l1: "AI와 한 판 붙어볼까?", l2: "5단계 난이도 · 가입 없이" },
    { file: "yacht-classic-9x16", ss: 0, t: 6, l1: "기본 주사위로도 요트!", l2: "12칸 요트다이스" },
    { file: "board-heaven-9x16", ss: 0, t: 3.2, l1: "천국 보드판", l2: "구름과 빛이 움직이는 배경" },
    { file: "board-hell-9x16", ss: 0, t: 3.2, l1: "지옥 보드판", l2: "용암이 흐르는 배경" },
    { file: "board-deep_sea-9x16", ss: 0, t: 3, l1: "심해 보드판", l2: "굴릴수록 살아나는 배경" },
    { file: "board-volcano-9x16", ss: 0, t: 3.6, l1: "화산 보드판", l2: "친구와 대전도 가능" },
  ]);

// 스틸: 주사위가 멈춘 장면을 녹화본에서 뽑는다(게임 화면 그대로, 자르기·줄이기만). 썸네일은 위에 제목 띠만 얹는다.
const still = (src, t, out, vf) => spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(t), "-i", `${V}/${src}.mp4`, "-frames:v", "1", "-vf", vf, `${DIR}/images/${out}.png`], { stdio: "inherit" });
fs.mkdirSync(`${DIR}/images`, { recursive: true });
for (const n of ["heaven", "hell", "classic"]) {
  if (!has(`yacht-${n}-9x16`)) continue;
  still(`yacht-${n}-9x16`, 3.6, `yacht-${n}-1080x1920`, "null");
  still(`yacht-${n}-9x16`, 3.6, `yacht-${n}-1080x1350`, "crop=1080:1350:0:570");
}
for (const b of ["heaven", "hell", "deep_sea", "volcano", "sakura", "marble"]) if (has(`board-${b}-9x16`)) still(`board-${b}-9x16`, 3.6, `board-${b}-1080x1920`, "null");
if (has("yacht-heaven-16x9")) {
  still("yacht-heaven-16x9", 3.6, "yacht-heaven-1920x1080", "null");
  const src = `${DIR}/images/yacht-heaven-1920x1080.png`;
  for (const [w, h, tag] of [[1280, 3.6, "youtube-1280x720"], [1200, 630, "link-1200x630"]]) {
    const t = (txt, size, y, color) => `drawtext=fontfile=${FONT}:text='${esc(txt)}':fontsize=${size}:fontcolor=${color}:borderw=5:bordercolor=0x000000cc:x=(w-text_w)/2:y=${y}`;
    const vf = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},drawbox=x=0:y=0:w=iw:h=ih*0.34:color=black@0.6:t=fill,${t("마지막 턴, 요트!", Math.round(h * 0.12), Math.round(h * 0.05), "white")},${t("천국 보드판 · 천사 주사위 · 무료", Math.round(h * 0.06), Math.round(h * 0.21), "0xffd86b")}`;
    spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-vf", vf, "-frames:v", "1", `${DIR}/images/thumb-heaven-${tag}.png`], { stdio: "inherit" });
  }
}
