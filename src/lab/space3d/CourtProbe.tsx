import { useEffect, useRef, useState, type RefObject } from "react";
import type { NextGfx } from "../../play/nextgfx/core";
import type { Draw, Side, Theme } from "./HellSpaceLab";

/**
 * One-press device measurement of the boards the OWNER chose: heaven and hell first, then the heaviest of the nature boards. The board in use and the new one take turns
 * under real throws, under four minutes in all. The nature boards have two ways of drawing (Draw); the heaviest is measured both ways. The frame times of the first and the last third are compared, because a phone that heats up slows down and a web page can read no temperature. The result stays on the device until it is copied.
 */
export type ProbeStage = { side: Side; gfx: NextGfx | null; roll: () => void };
const KEY = "yachtlab.lab.court-probe", EVERY = 3500, MIN = 2;
type Row = { theme: Theme; side: Side; frames: number; p50: number; p95: number; slow: number; early: number; late: number; gpu: number | null; step: number | null; buffer: string; load: number; draw?: Draw; light?: boolean };
type Report = { when: string; renderer: string; software: boolean; dpr: number; screen: string; rows: Row[] };
const PLAN: [Theme, Side, Draw?][] = [["heaven", "live"], ["heaven", "candidate"], ["hell", "live"], ["hell", "candidate"], ["deep_sea", "live"], ["deep_sea", "candidate", "full"], ["deep_sea", "candidate", "light"], ["aurora", "live"], ["aurora", "candidate", "full"], ["flower_field", "live"], ["flower_field", "candidate", "full"]];
/** Seconds on each board: heaven and hell long enough to feel the heat, the others short. */
const LONG = 24, SHORT = 13, isCourt = (t: Theme) => t === "heaven" || t === "hell";
const NAME: Record<Theme, string> = { heaven: "천국", hell: "지옥", deep_sea: "심해", aurora: "오로라", flower_field: "꽃밭" }, SIDE: Record<Side, string> = { live: "현재", candidate: "새 보드", temple: "" };
const read = (): Report | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null") as Report | null; } catch { return null; } };
const at = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const ms = (v: number | null) => (v === null ? "미측정" : `${v.toFixed(1)}ms`);
const STEP = ["최고", "중간", "낮음", "정지 배경"];
const LINES: [string, (r: Row) => string][] = [
  ["프레임 중간값", (r) => ms(r.p50)], ["느린 5%", (r) => ms(r.p95)], ["끊긴 프레임", (r) => `${(r.slow * 100).toFixed(1)}%`], ["처음 → 끝", (r) => `${r.early.toFixed(1)} → ${ms(r.late)}`],
  ["GPU", (r) => ms(r.gpu)], ["화면이 뜰 때까지", (r) => `${Math.round(r.load)}ms`], ["품질", (r) => (r.light !== undefined ? (r.light ? "가벼움" : "고품질") : r.step === null ? "" : STEP[r.step])],
];

/** The courts are in the game (D-1694): beside them stands the board they replaced. The nature boards are still candidates next to the board in use. */
const sideName = (r: { theme: Theme; side: Side }) => (isCourt(r.theme) ? (r.side === "live" ? "이전" : "현재") : SIDE[r.side]);
const label = (r: { theme: Theme; side: Side; draw?: Draw }) => `${NAME[r.theme]} ${sideName(r)}${r.draw === "light" ? " (가벼움)" : ""}`;

export default function CourtProbe({ stage, onStart, show }: { stage: RefObject<ProbeStage | null>; onStart: () => void; show: (t: Theme, s: Side, d: Draw) => void }) {
  const [busy, setBusy] = useState(""), [rep, setRep] = useState<Report | null>(read), [copied, setCopied] = useState(false);
  const stop = useRef(false);
  useEffect(() => { stop.current = false; return () => { stop.current = true; }; }, []);
  const run = async (seconds?: number) => {
    const rows: Row[] = [], [{ courtStats }, { probeCaps }, { worldStats }] = await Promise.all([import("../../play/nextgfx/scenes/courts/scene"), import("../../play/nextgfx/gl"), import("../../play/nextgfx/scenes/world3d/scene")]);
    onStart();
    try {
      for (const [i, [theme, side, draw = ""]] of PLAN.entries()) {
        setBusy(`${i + 1}/${PLAN.length} ${label({ theme, side, draw })}`);
        stage.current = null;
        // the board just shown may be the one to measure: another one in between makes sure it is mounted anew
        show(theme, side === "live" ? "candidate" : "live", "");
        await wait(60);
        stage.current = null;
        const t0 = performance.now();
        show(theme, side, draw);
        const s = () => stage.current as ProbeStage | null;
        while (!s()?.gfx || s()?.side !== side || s()!.gfx!.canvas.style.visibility === "hidden") { if (stop.current || performance.now() - t0 > 30000) return; await wait(30); }
        const load = performance.now() - t0;
        await wait(1500);
        const gfx = s()!.gfx!, dts: number[] = [];
        gfx.setMeasuring(true);
        let last = 0, on = true;
        const tick = (t: number) => { const d = t - last; if (last && d < 1000) dts.push(d); last = t; if (on) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        const end = performance.now() + Math.max(MIN, seconds ?? (isCourt(theme) ? LONG : SHORT)) * 1000;
        while (performance.now() < end && !stop.current) { s()?.roll(); await wait(Math.min(EVERY, end - performance.now())); }
        on = false;
        if (stop.current) return;
        const third = Math.floor(dts.length / 3), shot = gfx.snapshot();
        rows.push({ theme, side, frames: dts.length, p50: at(dts, 0.5), p95: at(dts, 0.95), slow: dts.filter((v) => v > 34).length / Math.max(1, dts.length), early: at(dts.slice(0, third), 0.5), late: at(dts.slice(-third), 0.5), gpu: shot.gpuMs?.mean ?? null, step: side === "candidate" && isCourt(theme) ? courtStats.step : null, buffer: shot.buffer, load, ...(side === "candidate" && !isCourt(theme) ? { draw, light: worldStats.light } : {}) });
      }
      const caps = probeCaps(), out: Report = { when: new Date().toISOString(), renderer: caps.renderer, software: caps.software, dpr: window.devicePixelRatio, screen: `${innerWidth}×${innerHeight}`, rows };
      try { localStorage.setItem(KEY, JSON.stringify(out)); } catch { /* private mode: the table below still shows it */ }
      setRep(out); setCopied(false);
    } finally { setBusy(""); if (!stop.current) show("hell", "candidate", ""); }
  };
  useEffect(() => { // test handle (lab only)
    const w = window as unknown as { __yachtlabCourtProbe?: unknown };
    w.__yachtlabCourtProbe = run;
    return () => { delete w.__yachtlabCourtProbe; };
  });
  const text = rep && JSON.stringify(rep);
  return (
    <div data-testid="court-probe" style={{ marginTop: 12, overflowX: "auto" }}>
      <div className="row chips"><button type="button" data-probe disabled={!!busy} onClick={() => void run()}>{busy || "이 기기에서 4분 측정"}</button>
        {text && !busy && <button type="button" onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined)}>{copied ? "복사했어요" : "결과 복사"}</button>}</div>
      {rep && <table><thead><tr><th />{rep.rows.map((r) => <th key={label(r)}>{label(r)}</th>)}</tr></thead>
        <tbody>{LINES.map(([name, f]) => <tr key={name}><th>{name}</th>{rep.rows.map((r) => <td key={label(r)}>{f(r)}</td>)}</tr>)}</tbody></table>}
    </div>
  );
}
