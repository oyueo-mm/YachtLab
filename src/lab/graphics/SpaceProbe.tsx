import { useEffect, useRef, useState, type RefObject } from "react";
import type { NextGfx, Snapshot } from "../../play/nextgfx/core";
import { probeCaps } from "../../play/nextgfx/gl";
import { spaceState } from "./space/space-scene";
import type { Look, Tier } from "./SpaceLab";

/**
 * One-press device measurement: both looks are played for a while with real throws, and the result is kept on the device. Frame times of the first and the
 * last third are compared: a phone that heats up slows down, which is the only sign of heat a web page can see (temperature itself is not readable).
 */
const KEY = "yachtlab.lab.space-probe", SECONDS = 60, EVERY = 4000;
type Row = { look: Look; frames: number; p50: number; p95: number; slow: number; early: number; late: number; gpu: number | null; cpu: number; step: number | null; buffer: string; heap: number | null; load: number | null };
type Report = { when: string; renderer: string; software: boolean; dpr: number; screen: string; rows: Row[] };
const read = (): Report | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null") as Report | null; } catch { return null; } };
const pick = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const ms = (v: number | null) => (v === null ? "미측정" : `${v.toFixed(1)}ms`);
const LINES: [string, (r: Row) => string][] = [
  ["프레임 중간값", (r) => ms(r.p50)], ["느린 5%", (r) => ms(r.p95)], ["끊긴 프레임", (r) => `${(r.slow * 100).toFixed(1)}%`], ["처음 → 끝", (r) => `${r.early.toFixed(1)} → ${ms(r.late)}`],
  ["GPU", (r) => ms(r.gpu)], ["메모리", (r) => (r.heap === null ? "미측정" : `${Math.round(r.heap)}MB`)], ["불러오기", (r) => (r.load === null ? "미측정" : `${Math.round(r.load)}ms`)], ["자동으로 낮춘 품질", (r) => (r.step === null ? "없음" : `${r.step}단계`)],
];

export default function SpaceProbe({ look, setLook, roll, gfx }: { look: Look; setLook: (l: Look) => void; level: number; tier: Tier; roll: () => void; gfx: RefObject<NextGfx | null>; steps: number }) {
  const [live, setLive] = useState(""), [busy, setBusy] = useState(""), [rep, setRep] = useState<Report | null>(read);
  const dts = useRef<number[]>([]), stop = useRef(false), rollRef = useRef(roll);
  rollRef.current = roll;
  useEffect(() => {
    let raf = 0, last = 0, shown = 0;
    const tick = (t: number) => {
      const d = t - last;
      if (last && d < 1000) dts.current.push(d);
      last = t;
      if (dts.current.length > 12000) dts.current.splice(0, 6000);
      if (t - shown > 700) { shown = t; const r = dts.current.slice(-90), m = pick(r, 0.5); setLive(m ? `${Math.round(1000 / m)}fps · ${m.toFixed(1)}ms` : ""); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); stop.current = true; };
  }, []);
  useEffect(() => { stop.current = false; }, []);
  const run = async (seconds = SECONDS) => {
    const back = look, rows: Row[] = [];
    try {
      for (const l of ["current", "next"] as const) {
        setLook(l);
        await wait(3500);
        gfx.current?.setMeasuring(true);
        dts.current = [];
        const end = performance.now() + seconds * 1000;
        while (performance.now() < end) {
          if (stop.current) return;
          setBusy(`${l === "current" ? "현재" : "후보"} ${Math.ceil((end - performance.now()) / 1000)}초`);
          rollRef.current();
          await wait(Math.min(EVERY, end - performance.now()));
        }
        const d = dts.current, third = Math.floor(d.length / 3), s: Snapshot | undefined = gfx.current?.snapshot(), mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
        rows.push({ look: l, frames: d.length, p50: pick(d, 0.5), p95: pick(d, 0.95), slow: d.filter((v) => v > 34).length / Math.max(1, d.length), early: pick(d.slice(0, third), 0.5), late: pick(d.slice(-third), 0.5),
          gpu: s?.gpuMs?.mean ?? null, cpu: s?.cpuMs.mean ?? 0, step: l === "next" ? spaceState.step : null, buffer: s?.buffer ?? "", heap: mem ? mem.usedJSHeapSize / 1048576 : null, load: l === "next" ? spaceState.loadMs : null });
      }
      const caps = probeCaps(), out: Report = { when: new Date().toISOString(), renderer: caps.renderer, software: caps.software, dpr: window.devicePixelRatio, screen: `${innerWidth}×${innerHeight}`, rows };
      try { localStorage.setItem(KEY, JSON.stringify(out)); } catch { /* private mode: the table below still shows it */ }
      setRep(out);
    } finally { setBusy(""); setLook(back); }
  };
  useEffect(() => { // test handle (lab only)
    const w = window as unknown as { __yachtlabSpace?: unknown };
    w.__yachtlabSpace = { state: spaceState, snapshot: () => gfx.current?.snapshot() ?? null, probe: run };
    return () => { delete w.__yachtlabSpace; };
  });
  return (
    <div className="gfxm-probe" data-testid="space-probe">
      <div className="row chips"><button type="button" data-probe disabled={!!busy} onClick={() => void run()}>{busy || "이 기기에서 2분 측정"}</button><span>{live}</span></div>
      {rep ? (
        <>
          <table><thead><tr><th />{rep.rows.map((r) => <th key={r.look}>{r.look === "current" ? "현재" : "후보"}</th>)}</tr></thead>
            <tbody>{LINES.map(([name, f]) => <tr key={name}><th>{name}</th>{rep.rows.map((r) => <td key={r.look}>{f(r)}</td>)}</tr>)}</tbody></table>
          <div className="row chips"><button type="button" onClick={() => void navigator.clipboard?.writeText(JSON.stringify(rep)).catch(() => undefined)}>결과 복사</button></div>
        </>
      ) : null}
    </div>
  );
}
