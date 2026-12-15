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
export function encode(dir, frames, out, { w, h, fps = 30, tail = 0.5, trim, audio } = {}) {
  let fr = frames;
  if (trim) { const t0 = frames[0].t; fr = frames.filter((f) => f.t - t0 >= trim[0] && f.t - t0 <= trim[1]); }
  let list = "";
  for (let i = 0; i < fr.length; i++) {
    const d = i < fr.length - 1 ? fr[i + 1].t - fr[i].t : tail;
    list += `file '${dir}/${fr[i].name}'\nduration ${Math.max(d, 0.001).toFixed(4)}\n`;
  }
  list += `file '${dir}/${fr.at(-1).name}'\n`;
  fs.writeFileSync(`${dir}/list.txt`, list);
  const total = fr.at(-1).t - fr[0].t + tail;
  const ain = [], amap = [];
  if (audio?.files?.length) {
    // 영상은 첫 프레임 시각(fr[0].t)부터라 녹음 시작(audio.startedAt)과의 차이만큼 오디오를 잘라 맞춘다.
    const off = fr[0].t - audio.startedAt;
    audio.files.forEach((f) => ain.push("-ss", String(Math.max(0, off).toFixed(3)), "-t", total.toFixed(3), "-i", f));
    const n = audio.files.length;
    amap.push("-filter_complex", `${audio.files.map((_, i) => `[${i + 1}:a]aresample=48000,apad=whole_dur=${total.toFixed(3)}[a${i}]`).join(";")};${audio.files.map((_, i) => `[a${i}]`).join("")}amix=inputs=${n}:normalize=0[aout]`, "-map", "0:v", "-map", "[aout]", "-c:a", "aac", "-b:a", "160k", "-t", total.toFixed(3));
  }
  const vparams = ["-vf", `fps=${fps},scale=${w}:${h}:flags=lanczos,format=yuv420p`];
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", `${dir}/list.txt`, ...ain, ...(amap.length ? [] : []), ...vparams, ...amap, "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-movflags", "+faststart", out], { stdio: "inherit" });
  return r.status === 0;
}

/**
 * 게임이 실제로 내는 소리(Web Audio 합성음, docs/audio/LICENSES.md: 외부 음원 없음)를 그대로 받아 적는다.
 * lib.mjs의 init 스크립트가 실시간 AudioContext의 destination 연결을 MediaStream 탭으로 복제해 두면, 여기서 MediaRecorder로 녹음한다.
 */
export const AUDIO_TAP = () => {
  const orig = AudioNode.prototype.connect;
  window.__yTaps = [];
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = orig.call(this, dest, ...rest);
    try {
      const ctx = this.context;
      if (dest === ctx.destination && typeof ctx.createMediaStreamDestination === "function") {
        if (!ctx.__yTap) { ctx.__yTap = ctx.createMediaStreamDestination(); window.__yTaps.push(ctx.__yTap); }
        orig.call(this, ctx.__yTap);
      }
    } catch { /* tap is best effort */ }
    return r;
  };
};

export async function startAudio(page) {
  return page.evaluate(() => {
    window.__yRecs = [];
    const t = Date.now() / 1000;
    const arm = (tap) => {
      const rec = new MediaRecorder(tap.stream, { mimeType: "audio/webm;codecs=opus" });
      const chunks = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.start();
      window.__yRecs.push({ rec, chunks, tap });
    };
    window.__yTaps.forEach(arm);
    const push = window.__yTaps.push.bind(window.__yTaps);
    window.__yTaps.push = (tap) => { arm(tap); return push(tap); }; // contexts created after the start
    return t;
  });
}

/** 녹음 끝 → tapN.webm 파일들(없으면 빈 배열). */
export async function stopAudio(page, dir) {
  const blobs = await page.evaluate(async () => {
    const out = [];
    for (const r of window.__yRecs ?? []) {
      await new Promise((res) => { r.rec.onstop = res; try { r.rec.stop(); } catch { res(); } });
      const blob = new Blob(r.chunks, { type: "audio/webm" });
      if (blob.size < 2000) continue;
      out.push(await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(blob); }));
    }
    return out;
  });
  return blobs.map((b64, i) => { const f = `${dir}/audio${i}.webm`; fs.writeFileSync(f, Buffer.from(b64, "base64")); return f; });
}
