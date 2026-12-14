import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { Dices, RotateCcw, X } from "lucide-react";
import { PreviewStage, type PreviewStageHandle } from "./PreviewStage";
import { useBackDismiss } from "../nav-history";
import { t } from "../../i18n";
import { silenceSfx } from "../../sound";
import { clearScoreFx } from "../../score-fx";
import "./experience.css";

/**
 * SHOP-PREVIEW-NEXT-1 (D-1440): the shop's full-size experience. The same FxPreview stage the small detail
 * preview mounts (real 3D dice, real board scene, moments, score celebration, sounds), shown in an in-app
 * full-screen dialog (no browser fullscreen permission). The small stage is unmounted while this is open
 * (one live renderer at a time, preview-registry policy); the shop page underneath keeps its state, so
 * closing returns to the same item, level, filter and scroll. Nothing here equips, buys or scores.
 */
export function ExperienceStage({ dice, diceLevel, board, boardLevel, title, levels, onClose, stageRef }: {
  dice: string | null;
  diceLevel: number;
  board: string | null;
  boardLevel: number;
  title: string;
  levels?: ReactNode;
  onClose: () => void;
  stageRef?: Ref<PreviewStageHandle>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<PreviewStageHandle>(null);
  const closed = useRef(false);
  const close = () => {
    if (closed.current) return;
    closed.current = true;
    onClose();
  };
  useBackDismiss(close);
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    return () => {
      // Closing: stop what is still ringing and the score moment (timers, sounds); the stage's own cleanup frees the GPU resources.
      silenceSfx();
      clearScoreFx();
    };
  }, []);
  const set = (h: PreviewStageHandle | null) => {
    (stage as { current: PreviewStageHandle | null }).current = h;
    if (typeof stageRef === "function") stageRef(h);
    else if (stageRef) (stageRef as { current: PreviewStageHandle | null }).current = h;
  };
  return createPortal(
    <dialog ref={dialog} className="exp-dialog" aria-label={t("shopexp.aria", { name: title })} onCancel={(e) => { e.preventDefault(); close(); }} onClose={close}
      // React events bubble through the portal into the detail dialog below, whose own Esc handler would close it too.
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } }}>
      <header className="exp-top">
        <strong>{title}</strong>
        <button type="button" className="icon-button exp-close" aria-label={t("shopexp.close")} onClick={close}><X size={20} /></button>
      </header>
      <div className="exp-stage">
        <PreviewStage ref={set} dice={dice} diceLevel={diceLevel} board={board} boardLevel={boardLevel} className="exp-board" label={t("shopexp.stageLabel")} />
      </div>
      <footer className="exp-bar">
        {levels && <div className="exp-levels">{levels}</div>}
        <div className="exp-actions" role="group" aria-label={t("shopexp.group.controls")}>
          <button type="button" className="primary stage-action" onClick={() => stage.current?.roll()}><Dices size={17} /> {t("shopexp.roll")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.reset()}><RotateCcw size={15} /> {t("shopexp.reset")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.replay()}>{t("shopexp.replay")}</button>
        </div>
        <div className="exp-actions" role="group" aria-label={t("shopexp.group.moments")}>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("small")}>{t("shopexp.small")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("straight")}>{t("shopexp.large")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("full")}>{t("shopexp.full")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("yacht")}>{t("shopexp.yacht")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("bonus")}>{t("shopexp.bonus")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("win")}>{t("shopexp.win")}</button>
        </div>
        <div className="exp-actions" role="group" aria-label={t("shopexp.group.records")}>
          <span className="exp-label">{t("shopexp.recordLabel")}</span>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.scoreFx("small")}>{t("shopexp.recordSmall")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.scoreFx("large")}>{t("shopexp.recordLarge")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.scoreFx("full")}>{t("shopexp.full")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.scoreFx("yacht")}>{t("shopexp.yacht")}</button>
        </div>
      </footer>
    </dialog>,
    document.body,
  );
}
