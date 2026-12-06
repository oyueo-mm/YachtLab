import { useEffect, useRef, useState } from "react";

/**
 * ADMIN-TEST-CENTER-1: one-click screen-size check. The game site frames itself (same origin only, D-945) at the common
 * phone / tablet / desktop sizes, and each frame reports whether the page overflows sideways. It only loads pages and reads
 * their size: no sign-in, no request of its own. The frames share this browser's own storage, so a first visit shows up
 * as a first visit when this browser is reset (see the tutorial test).
 */
const SIZES: [number, number][] = [[320, 568], [360, 740], [390, 844], [412, 915], [844, 390], [768, 1024], [1280, 800]];
const SCREENS: [string, string][] = [["홈", "#home"], ["오프라인 AI 설정", "#play-setup"], ["상점", "#shop"], ["뽑기", "#draw"], ["오늘의 요트", "#daily"], ["업적", "#achievements"], ["규칙 배우기", "#learn"]];
type Result = "wait" | "ok" | { overflow: number } | "blocked";

function Frame({ w, h, src, run, onResult }: { w: number; h: number; src: string; run: number; onResult: (r: Result) => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const scale = Math.min(1, 300 / w);
  useEffect(() => {
    const frame = ref.current; if (!frame) return;
    onResult("wait");
    let timer = 0;
    const measure = () => {
      try {
        const doc = frame.contentDocument; if (!doc) throw new Error("none");
        const over = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        onResult(over > 1 ? { overflow: over } : "ok");
      } catch { onResult("blocked"); }
    };
    const load = () => { timer = window.setTimeout(measure, 1800); };
    frame.addEventListener("load", load);
    return () => { frame.removeEventListener("load", load); window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, src]);
  return (
    <div style={{ width: w * scale, height: h * scale, overflow: "hidden", border: "1px solid #888", borderRadius: 6 }}>
      <iframe ref={ref} key={`${run}-${src}`} title={`${w}×${h}`} src={src} width={w} height={h}
        style={{ border: 0, transform: `scale(${scale})`, transformOrigin: "0 0", background: "#fff" }} />
    </div>
  );
}

export function ViewportCheck() {
  const [screen, setScreen] = useState(SCREENS[0][1]);
  const [run, setRun] = useState(0);
  const [results, setResults] = useState<Record<string, Result>>({});
  const base = `${location.origin}${location.pathname}`;
  const src = `${base}${screen}`;
  const bad = Object.values(results).filter((r) => typeof r === "object").length;
  return (
    <section aria-label="화면 크기 점검" data-testid="viewport-check">
      <h2>화면 크기 점검 <small>(실제 화면을 크기별로 열어 가로 넘침을 확인 · 요청·저장 없음)</small></h2>
      <div className="row chips" role="group" aria-label="점검할 화면">
        {SCREENS.map(([label, hash]) => <button key={hash} type="button" aria-pressed={screen === hash} onClick={() => { setScreen(hash); setRun(0); setResults({}); }}>{label}</button>)}
      </div>
      <button type="button" className="primary" onClick={() => { setResults({}); setRun((n) => n + 1); }}>한 번에 점검</button>
      {run > 0 && <>
        <p role="status" data-testid="viewport-summary">{Object.keys(results).length < SIZES.length || Object.values(results).includes("wait")
          ? "점검 중…" : bad ? `가로 넘침 ${bad}곳` : "모든 크기에서 가로 넘침 없음"}</p>
        <div className="row" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
          {SIZES.map(([w, h]) => {
            const r = results[`${w}x${h}`];
            return (
              <figure key={`${w}x${h}`} style={{ margin: 0 }} data-size={`${w}x${h}`}>
                <Frame w={w} h={h} src={src} run={run} onResult={(v) => setResults((cur) => ({ ...cur, [`${w}x${h}`]: v }))} />
                <figcaption>{w}×{h} · {r === "ok" ? "넘침 없음" : r === "blocked" ? "읽을 수 없음" : typeof r === "object" ? `가로로 ${r.overflow}px 넘침` : "점검 중…"}</figcaption>
              </figure>
            );
          })}
        </div>
      </>}
    </section>
  );
}
