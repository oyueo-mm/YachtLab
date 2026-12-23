import { useEffect, useRef, useState } from "react";
import { attachToTray } from "../../play/tray-attach";
import { FxPreview, type FxPreviewHandle } from "../../fx-preview/FxPreview";
import { NextGfx, type Level, type QualityName } from "../../play/nextgfx/core";
import { probeCaps } from "../../play/nextgfx/gl";
import { loadArt } from "../../play/nextgfx/art";
import { NEXT_BOARDS } from "../../play/nextgfx/scenes";
import { affinity } from "../../play/board-affinity";
import { unlockAudio } from "../../sound";
import { CraneFail } from "../crane/CraneBoundary";
import { SpaceScene, spaceState } from "./space/space-scene";
import { STEPS } from "./space/quality";
import { HeavenWorld } from "./space/heaven-world";
import { claimStage, releaseStage } from "../live-stage";
import SpaceProbe from "./SpaceProbe";
import "../nextgfx/nextgfx.css";

/** The product board and its real-time space under the same dice table, one at a time so each is drawn and measured alone. */
export const SPACES = [{ id: "heaven", name: "천국", board: "board.heaven", dice: "dice.heaven_wing", factory: () => new SpaceScene("space.heaven", HeavenWorld.load) }] as const;
export type Look = "current" | "next";
export type Tier = "auto" | QualityName;
const TIERS: { id: Tier; label: string }[] = [{ id: "auto", label: "자동" }, { id: "high", label: "높음" }, { id: "mid", label: "중간" }, { id: "low", label: "낮음" }];

export default function SpaceLab() {
  const [look, setLook] = useState<Look>("next"), [level, setLevel] = useState<Level>(3), [tier, setTier] = useState<Tier>("auto"), [dice, setDice] = useState(false), [err, setErr] = useState(""), [run, setRun] = useState(0);
  const wrap = useRef<HTMLDivElement>(null), preview = useRef<FxPreviewHandle>(null), gfx = useRef<NextGfx | null>(null), lv = useRef(level);
  lv.current = level;
  const space = SPACES[0], caps = probeCaps();
  useEffect(() => {
    const host = wrap.current?.querySelector<HTMLElement>("section.fx-preview");
    if (!host || !caps.ok) return;
    spaceState.auto = tier === "auto";
    const q = tier === "auto" ? "high" : tier;
    return attachToTray(host, (tray) => {
      try {
        const factory = look === "next" ? space.factory : NEXT_BOARDS.find((b) => b.id === space.board)!.factory;
        const g = new NextGfx({ tray, factory, level: lv.current, quality: q, scale: 1, art: loadArt, onLost: setErr });
        gfx.current = g;
        g.setMeasuring(true);
        return { dispose: () => { if (gfx.current === g) gfx.current = null; g.dispose(); } };
      } catch (e) { setErr(e instanceof Error ? e.message : String(e)); return { dispose() {} }; }
    });
  }, [look, tier, run, caps.ok]);
  useEffect(() => { gfx.current?.setLevel(level); }, [level, look, tier, run]);
  useEffect(() => { affinity.set(dice ? 1 : 0); return () => affinity.set(0); }, [dice]);
  useEffect(() => { claimStage("space"); return () => releaseStage("space"); }, []);
  if (!caps.ok) return <p role="status">이 기기에서는 입체 공간을 켤 수 없어요. {caps.reason}</p>;
  if (err) return <CraneFail title="입체 공간을 시작하지 못했어요" message={err} onRetry={() => { setErr(""); setRun((n) => n + 1); }} />;
  return (
    <div data-testid="space-lab" onPointerDownCapture={() => claimStage("space")} onKeyDownCapture={() => claimStage("space")}>
      <div className="row chips" role="group" aria-label="비교">
        {(["current", "next"] as const).map((l) => <button key={l} type="button" data-look={l} aria-pressed={look === l} onClick={() => setLook(l)}>{l === "current" ? "현재" : "후보"}</button>)}
        {([1, 2, 3] as const).map((l) => <button key={l} type="button" data-level={l} aria-pressed={level === l} onClick={() => setLevel(l)}>Lv.{l}</button>)}
        <button type="button" data-set aria-pressed={dice} onClick={() => setDice(!dice)}>천사 주사위</button>
      </div>
      <div className="gfxm-space ngx-stage" ref={wrap} data-mode="next" data-testid="space-stage">
        <FxPreview ref={preview} legacyBoard dice={dice ? space.dice : null} diceLevel={level} board={space.board} boardLevel={1} autoRoll={false} className="ngx-board" label="입체 공간 보드판" />
      </div>
      <div className="row chips">
        <button type="button" data-roll onClick={() => { unlockAudio(); preview.current?.roll(); }}>주사위 굴리기</button>
        <button type="button" data-yacht onClick={() => { unlockAudio(); preview.current?.moment("yacht"); }}>요트</button>
        <button type="button" onClick={() => preview.current?.reset()}>되돌리기</button>
      </div>
      {look === "next" ? <div className="row chips" role="group" aria-label="품질">{TIERS.map((t) => <button key={t.id} type="button" data-tier={t.id} aria-pressed={tier === t.id} onClick={() => setTier(t.id)}>{t.label}</button>)}</div> : null}
      <SpaceProbe look={look} setLook={setLook} level={level} tier={tier} roll={() => preview.current?.roll()} gfx={gfx} steps={STEPS.length} />
    </div>
  );
}
