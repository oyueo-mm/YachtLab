import { useEffect, useRef, useState } from "react";
import { ITEMS } from "../../economy/live/catalog";
import { FxBurst } from "../../play/FxBurst";
import { FX_NEXT, FX_SECONDS, fxPainter, type FxMoment } from "../../play/next-fx/painter";

const FXS = ITEMS.filter((i) => i.category === "fx" && i.look.fx && FX_NEXT.includes(i.id.slice(3)));
const MOMENTS: { id: FxMoment; label: string; text: string }[] = [{ id: "win", label: "승리", text: "승리했습니다!" }, { id: "yacht", label: "요트", text: "요트!" }, { id: "large", label: "라지 스트레이트", text: "라지 스트레이트" }, { id: "bonus", label: "상단 보너스", text: "BONUS!" }];
const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The candidate on its canvas. With reduced motion one still moment stands in for the clip, so the look can still be compared. */
function Candidate({ id, kind, run }: { id: string; kind: FxMoment; run: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!; let raf = 0, off = false; const dpr = Math.min(2, window.devicePixelRatio || 1); c.width = Math.round(c.clientWidth * dpr); c.height = Math.round(c.clientHeight * dpr); delete c.dataset.ready;
    void fxPainter(id, kind, "lab" + run, 1, kind === "win").then((draw) => {
      if (off) return; c.dataset.ready = ""; if (still()) return draw(c, FX_SECONDS[kind] * 0.4);
      const t0 = performance.now(), step = () => { const t = (performance.now() - t0) / 1000; draw(c, t); if (t < FX_SECONDS[kind]) raf = requestAnimationFrame(step); }; step();
    });
    return () => { off = true; cancelAnimationFrame(raf); };
  }, [id, kind, run]);
  return <canvas ref={ref} aria-hidden="true" />;
}

export default function FxLab() {
  const [id, setId] = useState("petals"), [kind, setKind] = useState<FxMoment>("win"), [run, setRun] = useState(0);
  const item = FXS.find((i) => i.id === "fx." + id)!, moment = MOMENTS.find((m) => m.id === kind)!, again = () => setRun((n) => n + 1);
  return (
    <>
      <div className="row chips" role="group" aria-label="특수 효과">{FXS.map((i) => <button key={i.id} type="button" data-fx={i.id.slice(3)} aria-pressed={i.id === item.id} onClick={() => { setId(i.id.slice(3)); again(); }}>{i.name}</button>)}</div>
      <div className="row chips" role="group" aria-label="순간">{MOMENTS.map((m) => <button key={m.id} type="button" data-moment={m.id} aria-pressed={m.id === kind} onClick={() => { setKind(m.id); again(); }}>{m.label}</button>)}<span className="gfxm-gap" /><button type="button" onClick={again}>다시 보기</button></div>
      <div className="gfxm-fx" data-testid="gfxm-fx" data-kind={kind}>
        <figure><figcaption>현재</figcaption><div><strong>{moment.text}</strong><FxBurst key={`${id}-${kind}-${run}`} fx={item.look.fx!} level={3} seed={`gfxm-${id}-${kind}-${run}`} kind={kind} sound={false} before /></div></figure>
        <figure><figcaption>후보</figcaption><div><strong>{moment.text}</strong><Candidate id={id} kind={kind} run={run} /></div></figure>
      </div>
    </>
  );
}
