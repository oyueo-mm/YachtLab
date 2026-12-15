import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Dices, Info, Pause, Play, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import { PreviewStage, type PreviewStageHandle } from "./PreviewStage";
import { useBackDismiss } from "../nav-history";
import { t } from "../../i18n";
import { silenceSfx } from "../../sound";
import { clearScoreFx } from "../../score-fx";
import "./experience.css";

/**
 * SHOP-PREVIEW-NEXT-2 (D-1441): the shop's full-screen showcase. The same FxPreview stage the small detail preview
 * mounts (real 3D dice, real board scene, moments, score celebration, sounds) in an in-app dialog (no browser
 * fullscreen permission). Two modes: 감상 (default) plays the product's scenes in order by itself with a timeline;
 * 상세 keeps every manual control for testing and comparing. The small stage is unmounted while this is open
 * (one live renderer at a time, preview-registry policy). Nothing here equips, buys or scores by itself.
 */
type SceneId = "base" | "roll" | "hit" | "yacht" | "bonus" | "win";
type Scene = { id: SceneId; ms: number; boardOnly?: boolean; run: (s: PreviewStageHandle) => (() => void) | void };

/** Scenes are named in the player's words; the combination names stay as small helper text. */
const SCENES: Scene[] = [
  { id: "base", ms: 4200, run: (s) => { s.reset(); s.replay(); } },
  { id: "roll", ms: 3600, run: (s) => s.roll() },
  { id: "hit", ms: 7000, run: (s) => { s.moment("straight"); const id = window.setTimeout(() => s.moment("full"), 3400); return () => window.clearTimeout(id); } },
  { id: "yacht", ms: 5200, run: (s) => s.moment("yacht") },
  { id: "bonus", ms: 4200, boardOnly: true, run: (s) => s.moment("bonus") },
  { id: "win", ms: 5200, run: (s) => s.moment("win") },
];
const SCENE_LABEL = { base: "shopexp.scene.base", roll: "shopexp.scene.roll", hit: "shopexp.scene.hit", yacht: "shopexp.scene.yacht", bonus: "shopexp.scene.bonus", win: "shopexp.scene.win" } as const;
const SCENE_DESC = { base: "shopexp.scene.base.desc", roll: "shopexp.scene.roll.desc", hit: "shopexp.scene.hit.desc", yacht: "shopexp.scene.yacht.desc", bonus: "shopexp.scene.bonus.desc", win: "shopexp.scene.win.desc" } as const;
const SCENE_HELP: Record<SceneId, string> = { base: "", roll: "", hit: "shopexp.help.hit", yacht: "shopexp.help.yacht", bonus: "shopexp.help.bonus", win: "" };

const prefersReducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function ExperienceStage({ dice, diceLevel, board, boardLevel, title, subtitle, levels, extras, actions, collectionName, collectionItems, onClose, stageRef }: {
  dice: string | null;
  diceLevel: number;
  board: string | null;
  boardLevel: number;
  title: string;
  /** "신화 · 주사위" style line under the title in the side panel. */
  subtitle?: string;
  levels?: ReactNode;
  /** The detail's own switches (collection pair, "with my die/board"), shown beside the stage. */
  extras?: ReactNode;
  /** The detail's buy / equip buttons, so the wish to own it has a button right where it appears. */
  actions?: ReactNode;
  collectionName?: string;
  collectionItems?: string[];
  onClose: () => void;
  stageRef?: Ref<PreviewStageHandle>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<PreviewStageHandle>(null);
  const closed = useRef(false);
  const [mode, setMode] = useState<"watch" | "detail">("watch");
  const [playing, setPlaying] = useState(() => !prefersReducedMotion());
  const [soundOn, setSoundOn] = useState(true);
  const [infoOpen, setInfoOpen] = useState(false);
  const scenes = SCENES.filter((s) => !s.boardOnly || !!board);
  const [index, setIndex] = useState(0);
  // Bumped to restart the current scene (same scene chosen again) and to re-arm the progress bar.
  const [run, setRun] = useState(0);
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
  const scene = scenes[Math.min(index, scenes.length - 1)];
  const go = useCallback((i: number) => { setIndex((i + scenes.length) % scenes.length); setRun((n) => n + 1); }, [scenes.length]);
  const goRef = useRef(go);
  goRef.current = go;

  // 감상 mode: the scene plays when it starts (pausing never replays it); a second timer moves on when it ends.
  useEffect(() => {
    if (mode !== "watch") return;
    // The stage throws once by itself on mount; the very first scene waits for that so it is not thrown twice.
    let stop: (() => void) | void;
    const begin = window.setTimeout(() => { if (stage.current) stop = scene.run(stage.current); }, index === 0 && run === 0 ? 900 : 0);
    return () => {
      window.clearTimeout(begin);
      stop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, index, run, scenes.length]);
  useEffect(() => {
    if (mode !== "watch" || !playing) return;
    const next = window.setTimeout(() => goRef.current(index + 1), scene.ms + (index === 0 && run === 0 ? 900 : 0));
    return () => window.clearTimeout(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, index, run, playing, scenes.length]);

  const pick = (i: number) => { go(i); };
  const isWatch = mode === "watch";
  const call = (fn: (s: PreviewStageHandle) => void) => () => { if (stage.current) fn(stage.current); };
  const board0 = !!board;
  return createPortal(
    <dialog ref={dialog} className={"exp-dialog exp-" + mode} aria-label={t("shopexp.aria", { name: title })} onCancel={(e) => { e.preventDefault(); close(); }} onClose={close}
      // React events bubble through the portal into the detail dialog below, whose own Esc handler would close it too.
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } }}>
      <header className="exp-top">
        <strong>{title}</strong>
        <div className="exp-modes" role="group" aria-label={t("shopexp.mode.aria")}>
          <button type="button" aria-pressed={isWatch} onClick={() => setMode("watch")}>{t("shopexp.mode.watch")}</button>
          <button type="button" aria-pressed={!isWatch} onClick={() => setMode("detail")}>{t("shopexp.mode.detail")}</button>
        </div>
        <button type="button" className="icon-button exp-sound" aria-label={soundOn ? t("shopexp.soundOn") : t("shopexp.soundOff")} aria-pressed={soundOn} onClick={() => { if (soundOn) silenceSfx(); setSoundOn(!soundOn); }}>
          {soundOn ? <Volume2 size={19} /> : <VolumeX size={19} />}
        </button>
        <button type="button" className="icon-button exp-close" aria-label={t("shopexp.close")} onClick={close}><X size={20} /></button>
      </header>
      <div className="exp-stage">
        <PreviewStage ref={set} dice={dice} diceLevel={diceLevel} board={board} boardLevel={boardLevel} sound={soundOn} className="exp-board" label={t("shopexp.stageLabel")} />
        {isWatch && (
          <div className="exp-caption" aria-live="polite">
            <b>{t(SCENE_LABEL[scene.id])}</b>
            <span>{t(SCENE_DESC[scene.id])}</span>
          </div>
        )}
      </div>
      <aside className={"exp-side" + (infoOpen ? " open" : "")} aria-label={t("shopexp.info")}>
        <div className="exp-side-head">
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <section className="exp-block">
          <h3>{t("shopexp.changes")}</h3>
          <ul className="exp-chips">
            {dice && <><li>{t("shopexp.change.dice.roll")}</li><li>{t("shopexp.change.dice.face")}</li><li>{t("shopexp.change.dice.hit")}</li></>}
            {board0 && <><li>{t("shopexp.change.board.bg")}</li><li>{t("shopexp.change.board.score")}</li><li>{t("shopexp.change.board.win")}</li></>}
          </ul>
        </section>
        {levels && <section className="exp-block exp-levels"><h3>{t("shopexp.levels")}</h3>{levels}</section>}
        {(collectionName || extras) && (
          <section className="exp-block">
            <h3>{t("shopexp.set")}</h3>
            {collectionName && <p className="exp-collection"><b>{t("shopexp.collection", { name: collectionName })}</b>{collectionItems && collectionItems.length > 0 && <span>{collectionItems.join(" · ")}</span>}</p>}
            {extras}
          </section>
        )}
        {!isWatch && (
          <section className="exp-block exp-manual">
            <div className="exp-actions" role="group" aria-label={t("shopexp.group.controls")}>
              <button type="button" className="primary stage-action" onClick={call((s) => s.roll())}><Dices size={17} /> {t("shopexp.roll")}</button>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.reset())}><RotateCcw size={15} /> {t("shopexp.reset")}</button>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.replay())}>{t("shopexp.replay")}</button>
            </div>
            <h3>{t("shopexp.detail.moments")}</h3>
            <div className="exp-actions" role="group" aria-label={t("shopexp.group.moments")}>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.moment("small"))}>{t("shopexp.small")}</button>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.moment("straight"))}>{t("shopexp.large")}</button>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.moment("full"))}>{t("shopexp.full")}</button>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.moment("yacht"))}>{t("shopexp.yacht")}</button>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.moment("bonus"))}>{t("shopexp.bonus")}</button>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.moment("win"))}>{t("shopexp.win")}</button>
            </div>
            <h3>{t("shopexp.detail.records")}</h3>
            <div className="exp-actions" role="group" aria-label={t("shopexp.group.records")}>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.scoreFx("small"))}>{t("shopexp.recordSmall")}</button>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.scoreFx("large"))}>{t("shopexp.recordLarge")}</button>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.scoreFx("full"))}>{t("shopexp.full")}</button>
              <button type="button" className="secondary stage-action" onClick={call((s) => s.scoreFx("yacht"))}>{t("shopexp.yacht")}</button>
            </div>
          </section>
        )}
        {actions && <div className="exp-buy item-detail-actions">{actions}</div>}
      </aside>
      {isWatch && (
        <nav className="exp-timeline" aria-label={t("shopexp.timeline")}>
          <button type="button" className="icon-button" aria-label={t("shopexp.prev")} onClick={() => pick(index - 1)}><ChevronLeft size={20} /></button>
          <button type="button" className="icon-button exp-play" aria-label={playing ? t("shopexp.pause") : t("shopexp.play")} aria-pressed={playing} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
          <ol className="exp-scenes">
            {scenes.map((s, i) => (
              <li key={s.id}>
                <button type="button" className={i === index ? "on" : ""} aria-current={i === index ? "step" : undefined} onClick={() => pick(i)}>
                  <span className="exp-scene-name">{t(SCENE_LABEL[s.id])}</span>
                  {SCENE_HELP[s.id] && <small>{t(SCENE_HELP[s.id] as "shopexp.help.hit")}</small>}
                  {i === index && <i key={`${run}-${playing}`} className={"exp-progress" + (playing ? " run" : "")} style={{ "--ms": s.ms + "ms" } as CSSProperties} />}
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="icon-button" aria-label={t("shopexp.next")} onClick={() => pick(index + 1)}><ChevronRight size={20} /></button>
          <button type="button" className="icon-button exp-info-toggle" aria-label={t("shopexp.info")} aria-expanded={infoOpen} onClick={() => setInfoOpen(!infoOpen)}><Info size={19} /></button>
        </nav>
      )}
    </dialog>,
    document.body,
  );
}
