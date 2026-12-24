import { useEffect, useRef, useState } from "react";
import type { CraneEngine } from "./engine";

/**
 * GRAPHICS-METHOD-1 (admin lab): measures the machine while someone really plays it, on any device. While it is on, every drawn frame's
 * interval is filed under the machine's current phase; the renderer's counters and the JS heap are read alongside. "복사" puts the result
 * (look, quality, screen, GPU name) on the clipboard as JSON, so one run on a phone per look is enough to compare. Reads only; the machine is untouched.
 */
type Row = { n: number; p50: number; p95: number; max: number };
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1) : 0; };
const sum = (a: number[]): Row => ({ n: a.length, p50: q(a, 0.5), p95: q(a, 0.95), max: q(a, 1) });

export default function PerfProbe({ eng, look, quality, loadMs }: { eng: { current: CraneEngine | null }; look: string; quality: string; loadMs: number | null }) {
  const [on, setOn] = useState(false); const [out, setOut] = useState<Record<string, unknown> | null>(null); const [note, setNote] = useState("");
  const data = useRef<Record<string, number[]>>({}); const result = useRef<Record<string, unknown> | null>(null);
  const read = () => {
    const e = eng.current; const r = e?.renderer; const gl = r?.getContext(); const dbg = gl?.getExtension("WEBGL_debug_renderer_info");
    const phases = Object.fromEntries(Object.entries(data.current).map(([k, v]) => [k, sum(v)]));
    const all = Object.values(data.current).flat();
    return {
      look, quality, loadMs, frames: all.length, frameMs: sum(all), phases,
      renderer: r ? { calls: r.info.render.calls, triangles: r.info.render.triangles, textures: r.info.memory.textures, geometries: r.info.memory.geometries } : null,
      heapMB: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory ? +((performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1048576).toFixed(1) : null,
      screen: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`, gpu: dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : null, ua: navigator.userAgent,
    };
  };
  useEffect(() => {
    if (!on) return; data.current = {}; let raf = 0, last = 0, tick = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop); const e = eng.current;
      if (last && e && !document.hidden) { const dt = now - last; if (dt < 500) (data.current[e.phase] ??= []).push(dt); }
      last = now; if (++tick % 30 === 0) { const r = read(); result.current = r; setOut(r); }
    };
    raf = requestAnimationFrame(loop); return () => { cancelAnimationFrame(raf); result.current = read(); setOut(result.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  const copy = async () => { const text = JSON.stringify(result.current ?? read()); try { await navigator.clipboard.writeText(text); setNote("복사했어요"); } catch { setNote(text.slice(0, 2000)); } };
  const fm = out?.frameMs as Row | undefined; const rd = out?.renderer as { calls: number; triangles: number } | null | undefined;
  return (
    <div className="row" data-testid="crane-probe">
      <button type="button" aria-pressed={on} onClick={() => { setNote(""); setOn((v) => !v); }}>조작 중 측정 {on ? "끄기" : "켜기"}</button>
      {out && <button type="button" onClick={copy}>결과 복사</button>}
      {out && fm && <span role="status">{`${look === "next" ? "새 후보" : "현재"} · ${fm.n}프레임 · p50 ${fm.p50}ms · p95 ${fm.p95}ms · 최대 ${fm.max}ms${rd ? ` · 호출 ${rd.calls} · 삼각형 ${rd.triangles}` : ""}`}</span>}
      {note && <code>{note}</code>}
    </div>
  );
}
