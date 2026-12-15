// 홍보 영상용 실제 화면 녹화 도우미 (GROWTH-EXECUTION-1 §5). 실제 게임 화면만 녹화하고 합성·생성 화면은 쓰지 않는다.
// Playwright의 자체 ffmpeg가 없는 환경에서도 돌도록 CDP screencast로 JPEG 프레임을 받아 시스템 ffmpeg로 한 번에 인코딩한다.
import fs from "node:fs";
import { spawnSync } from "node:child_process";

export async function startCast(page, dir, quality = 82) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  let n = 0;
  cdp.on("Page.screencastFrame", async (f) => {
    const name = `f${String(n++).padStart(6, "0")}.jpg`;
    fs.writeFileSync(`${dir}/${name}`, Buffer.from(f.data, "base64"));
    frames.push({ name, t: f.metadata.timestamp });
    try { await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch { /* page closed */ }
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality, everyNthFrame: 1 });
  return { frames, stop: async () => { try { await cdp.send("Page.stopScreencast"); } catch { /* closed */ } return frames; } };
}

/** frames → mp4 (H.264, yuv420p, faststart). `trim` = [startSec, endSec] relative to the first frame. */
export function encode(dir, frames, out, { w, h, fps = 30, tail = 0.5, trim } = {}) {
  let fr = frames;
  if (trim) { const t0 = frames[0].t; fr = frames.filter((f) => f.t - t0 >= trim[0] && f.t - t0 <= trim[1]); }
  let list = "";
  for (let i = 0; i < fr.length; i++) {
    const d = i < fr.length - 1 ? fr[i + 1].t - fr[i].t : tail;
    list += `file '${dir}/${fr[i].name}'\nduration ${Math.max(d, 0.001).toFixed(4)}\n`;
  }
  list += `file '${dir}/${fr.at(-1).name}'\n`;
  fs.writeFileSync(`${dir}/list.txt`, list);
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", `${dir}/list.txt`, "-vf", `fps=${fps},scale=${w}:${h}:flags=lanczos,format=yuv420p`, "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-movflags", "+faststart", out], { stdio: "inherit" });
  return r.status === 0;
}
