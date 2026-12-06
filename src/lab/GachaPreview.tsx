import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ITEMS, type ItemDef } from "../economy/live/catalog";
import { DRAW_TIERS, type DrawHand, type DrawReceipt, type DrawTier } from "../economy/live/draw";
import { DrawBurst, DrawCombo, DrawShowcase } from "../shell/draw/DrawStage";
import { revealLength, tierShow } from "../shell/draw/draw-show";
import { tierLabel } from "../shell/ItemViews";
import "../shell/draw/draw-stage.css";
import "../shell/draw/draw-ux3.css";

const RevealStage3D = lazy(() => import("../shell/draw/reveal3d/RevealStage3D"));

/**
 * ADMIN-TEST-CENTER-1: the gacha reveal on demand. Pick a rarity, a product and new / duplicate, and the reveal and result
 * play with the same components as the real draw (DrawBurst, DrawShowcase, the 3D stage for dice and boards). The receipt
 * is made up here: nothing is requested, drawn, spent or saved.
 */
const SAMPLE: Record<DrawTier, { hand: DrawHand; dice: number[] }> = {
  common: { hand: "pair", dice: [2, 2, 4, 5, 6] },
  rare: { hand: "triple", dice: [3, 3, 3, 5, 6] },
  epic: { hand: "full", dice: [4, 4, 5, 5, 5] },
  legendary: { hand: "large", dice: [1, 2, 3, 4, 5] },
  mythic: { hand: "yacht", dice: [6, 6, 6, 6, 6] },
};
type Phase = "idle" | "combo" | "reveal" | "result";

export function GachaPreview() {
  const [tier, setTier] = useState<DrawTier>("legendary");
  const pool = useMemo(() => ITEMS.filter((i) => i.tier === tier && !i.id.endsWith(".none") && !i.id.endsWith("basic")), [tier]);
  const [itemId, setItemId] = useState("");
  const item: ItemDef | undefined = pool.find((i) => i.id === itemId) ?? pool[0];
  const [duplicate, setDuplicate] = useState(false);
  const [use3d, setUse3d] = useState(true);
  const [phase, setPhase] = useState<Phase>("idle");
  const [run, setRun] = useState(0);
  const [level, setLevel] = useState(1);
  const [failed, setFailed] = useState(false);
  const show = useMemo(() => tierShow(tier), [tier]);
  const stage3d = use3d && !failed && !!item && (item.category === "dice" || item.category === "board");
  const sample = SAMPLE[tier];
  const receipt: DrawReceipt | null = item ? {
    requestId: `lab-${run}`, at: run + 1, pool: "standard", dice: sample.dice, hand: sample.hand, itemId: item.id, cost: 0,
    duplicateCoins: duplicate ? 50 : 0,
  } : null;

  useEffect(() => {
    if (phase === "idle" || phase === "result") return;
    const wait = phase === "combo" ? show.combo : revealLength(tier);
    const id = window.setTimeout(() => setPhase(phase === "combo" ? "reveal" : "result"), wait);
    return () => window.clearTimeout(id);
  }, [phase, run, show, tier]);

  const play = () => { setFailed(false); setLevel(1); setRun((n) => n + 1); setPhase("combo"); };
  const reset = (fn: () => void) => { fn(); setPhase("idle"); };

  return (
    <section aria-label="뽑기 연출" data-testid="gacha-preview">
      <h2>뽑기 연출 <small>(희귀도·상품을 골라 보기 · 실제 뽑기·재화·기록과 무관)</small></h2>
      <div className="row chips" role="group" aria-label="희귀도">
        {DRAW_TIERS.map((t) => <button key={t} type="button" aria-pressed={tier === t} onClick={() => reset(() => { setTier(t); setItemId(""); })}>{tierLabel(t)}</button>)}
      </div>
      <div className="row">
        <label>상품 <select value={item?.id ?? ""} onChange={(e) => reset(() => setItemId(e.target.value))}>
          {pool.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select></label>
        <label><input type="checkbox" checked={duplicate} onChange={(e) => reset(() => setDuplicate(e.target.checked))} /> 이미 가진 상품(중복 환급)</label>
        <label><input type="checkbox" checked={use3d} onChange={(e) => reset(() => setUse3d(e.target.checked))} /> 주사위·보드판은 3D 무대</label>
      </div>
      <button type="button" className="primary" disabled={!item} onClick={play}>연출 보기</button>
      {receipt && item && phase !== "idle" && (
        <div className="draw-panel"><div className="draw-stage-col"><section className={`game-board throw-tray stage-board draw-board phase-${phase}`} data-phase={phase} data-tier={tier} aria-label="뽑기 연출 무대" style={{ marginTop: 12 }}>
          <div className="draw-camera">
            {stage3d && <Suspense fallback={null}>
              <RevealStage3D key={run} item={item} level={phase === "result" ? level : 1} rank={show.rank} dice={receipt.dice} duplicate={duplicate} seed={receipt.at} budget={1} low={false} skipSignal={0} onFail={() => setFailed(true)} />
            </Suspense>}
          </div>
          {phase === "combo" && <DrawCombo hand={receipt.hand} tier={tier} />}
          {phase === "reveal" && !stage3d && <DrawBurst show={show} tier={tier} hand={receipt.hand} item={item} hushing={false} seed={run} budget={1} />}
          {phase === "result" && (
            <div className={"draw-showcase-wrap" + (stage3d ? " with-stage" : "")} data-cat={item.category}>
              <DrawShowcase receipt={receipt} item={item} compact={false} animate stage3d={stage3d} level={level} setLevel={setLevel}
                canRepeat repeatLabel="다시 보기" onRepeat={play} onClose={() => setPhase("idle")} />
            </div>
          )}
        </section></div></div>
      )}
      {failed && <p className="cosm-hint">이 기기에서는 3D 무대를 열지 못해 2D 연출로 보여 줘요.</p>}
    </section>
  );
}
