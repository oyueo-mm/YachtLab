import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { DrawReceipt } from "../../../economy/live/draw";
import { CraneEngine, type CraneSkin, type Phase } from "../../../lab/crane/engine";
import { CraneAudio } from "../../../lab/crane/audio";
import type { RevealState } from "../../../lab/crane/reveal";
import { ResultCard, type EquipControl } from "../../../lab/crane/CraneLab";
import type { ItemDef } from "../../../economy/live/catalog";
import { t } from "../../../i18n";
import { tr } from "../../../i18n/tm";
import { BrandMark } from "../../../ui/BrandLoading";
import { capsuleColor, craneResults, lookOrNull, nextLook, trayResults } from "./crane-flow";
import { mark } from "../../../lab/crane/perf";
import "../../../lab/crane/crane.css";
import "./crane-shop.css";

const TenPull = lazy(() => import("../../../lab/crane/TenPull"));

/** The new artwork (its own chunk and files), fetched once per page. It starts with this module, not with the screen, and a failed fetch may be tried again on the next visit. */
let look: Promise<CraneSkin> | null = null;
const loadLook = () => (look ??= import("../../../lab/graphics/crane-skin").then((m) => m.loadCraneSkin({ gameDice: true })).catch((e) => { look = null; throw e; }));

/**
 * The claw machine as the draw's presentation (GACHA-CRANE-3). The receipts were decided and paid by the server before this mounts; the machine only
 * plays them back, so the stick, the claw and how long it takes never change what was won, and leaving at any moment loses nothing (the results are
 * in the server's history and the inventory). One receipt: operate the machine, the caught capsule opens on the item, the F-design result. Ten: one
 * operation, then the capsule tray (press a capsule to open it). Any failure (WebGL, audio, an item the machine cannot show) is reported with `onFail`
 * and the earlier reveal takes over; audio trouble alone is silent and never stops the machine.
 */
export type CraneShopHandle = { skip: () => void };
export default function CraneShopStage({ receipts, low, pixelCap, reduced, onClose, onAgain, againNote, againDisabled, onFail, handle, equipFor }: {
  /** The wear control for a won item (null when it cannot be worn from here). */
  equipFor?: (item: ItemDef) => EquipControl | undefined;
  /** null: the machine stands by (the draw screen's default); the receipts arm it. The same engine, canvas and renderer serve every draw. */
  receipts: DrawReceipt[] | null; low: boolean; pixelCap: number; reduced: boolean;
  onClose: () => void; onAgain?: () => void; againNote?: string; againDisabled?: boolean;
  onFail: (e?: unknown) => void; handle: MutableRefObject<CraneShopHandle | null>;
}) {
  const results = useMemo(() => (receipts ? craneResults(receipts) : null), [receipts]);
  useEffect(() => { mark("shop:stage-mounted"); }, []);
  const ten = (receipts?.length ?? 0) > 1;
  const drawId = receipts?.[0]?.requestId ?? null;
  const host = useRef<HTMLDivElement>(null);
  const eng = useRef<CraneEngine | null>(null);
  const audioRef = useRef<CraneAudio | null>(null);
  if (!audioRef.current) audioRef.current = new CraneAudio();
  const [audioNote, setAudioNote] = useState<string | null>(null);
  const [part, setPart] = useState<"machine" | "tray">("machine");
  const [reveal, setReveal] = useState<RevealState | null>(null);
  /** Colour index of the capsule the claw delivered (null until one lands in the tray). */
  const [delivered, setDelivered] = useState<number | null>(null);
  const tray = useMemo(() => (results ? trayResults(results, delivered) : null), [results, delivered]);
  const failed = useRef(false);
  /** undefined: still loading (the machine waits for it); null: the look before this one (switched off, slow, or failed). */
  const [skin, setSkin] = useState<CraneSkin | null | undefined>(() => (nextLook() ? undefined : null));
  useEffect(() => { if (skin !== undefined) return; let on = true; void lookOrNull(loadLook).then((s) => { if (on) setSkin(() => s); }); return () => { on = false; }; }, [skin]);
  /** Counts the machines built, so a draw or a skip that came before the machine was there reaches it. */
  const [built, setBuilt] = useState(0); const skipEarly = useRef(false);
  // the parent's handler changes with every draw; the machine must not be rebuilt for that, so it is read through a ref
  const onFailRef = useRef(onFail); onFailRef.current = onFail;
  const fail = useCallback((e?: unknown) => { if (failed.current) return; failed.current = true; console.error("[crane-shop] failure", e); onFailRef.current(e); }, []);
  const live = useRef({ results, ten }); live.current = { results, ten };

  useEffect(() => { if (receipts && !results) fail(new Error("item not shown by the machine")); }, [receipts, results, fail]);
  useEffect(() => { const a = audioRef.current!; a.onFailure = setAudioNote; a.prepare(); return () => { a.onFailure = null; }; }, []);
  useEffect(() => () => audioRef.current?.dispose(), []);
  useEffect(() => { const h = () => { if (document.hidden) audioRef.current?.silence(); }; document.addEventListener("visibilitychange", h); return () => document.removeEventListener("visibilitychange", h); }, []);

  const startReveal = useCallback(() => {
    const e = eng.current; const r = live.current.results?.[0]; if (!e || !r || live.current.ten) return;
    e.beginReveal({ item: r.item, rank: r.rank, duplicate: r.dup, refund: r.refund, colorIndex: capsuleColor(e.state.caught?.colorIndex, r.colorIndex) });
  }, []);

  /** The delivered capsule flies to the middle of the screen and the reveal opens on that same capsule (no cut); without a flight (reduced motion) the reveal starts at once. */
  const flyToReveal = useCallback(() => {
    const e = eng.current; const r = live.current.results?.[0]; if (!e || !r || live.current.ten || e.stage) return;
    const req = { item: r.item, rank: r.rank, duplicate: r.dup, refund: r.refund, colorIndex: capsuleColor(e.state.caught?.colorIndex, r.colorIndex) };
    if (!e.beginApproach(req, () => e.beginReveal(req))) startReveal();
  }, [startReveal]);

  // the machine: built once when the draw screen opens (in standby), kept through payment, play, result and the next draw
  useEffect(() => {
    const box = host.current; if (!box || skin === undefined) return;
    const el = document.createElement("canvas"); el.className = "crane-canvas"; el.setAttribute("role", "application"); el.setAttribute("aria-label", t("draw.crane.aria")); box.appendChild(el);
    const audio = audioRef.current!; let timer = 0; let making = true; let e: CraneEngine;
    try {
      e = new CraneEngine({ skin: skin ?? undefined, canvas: el, low, pixelCap, reduced, audio, seed: Math.floor(Math.random() * 1000), onPhase: (p: Phase) => { if (p === "caught" && !e.standby) { const c = e.state.caught?.colorIndex; timer = window.setTimeout(() => { if (live.current.ten) { setDelivered(c ?? null); setPart("tray"); } else flyToReveal(); }, live.current.ten ? 900 : 650); } }, onReveal: setReveal, onFail: (x) => { if (!making) fail(x); } }); making = false;
      e.standby = true; e.resize(); mark("shop:standby");
    } catch (x) {
      el.remove(); audio.silence();
      // the new look alone may be at fault: once more without it, before the earlier reveal takes over
      if (skin) { console.warn("[crane-shop] new look not usable", x); el.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext(); setSkin(null); } else fail(x);
      return;
    }
    eng.current = e; setBuilt((n) => n + 1); (window as unknown as { __craneShop?: unknown }).__craneShop = e;
    const ro = new ResizeObserver(() => { if (!e.paused) e.resize(); }); ro.observe(box);
    return () => { window.clearTimeout(timer); ro.disconnect(); e.dispose(); audio.silence(); el.remove(); eng.current = null; };
  }, [low, pixelCap, reduced, skin, startReveal, flyToReveal, fail]);

  // a draw arrives (arm the machine) or ends (back to standby): the same engine, nothing is rebuilt
  useEffect(() => {
    const e = eng.current; if (!e) return;
    if (drawId) {
      if (e.stage) e.endReveal();
      setReveal(null); setDelivered(null); setPart("machine"); e.setStandby(false); e.start(); mark("shop:armed");
    } else { if (e.stage) e.endReveal(); e.setStandby(true); setReveal(null); setPart("machine"); } // the previous reveal never lingers behind the next draw
  }, [drawId, built]);

  // the ten-capsule tray borrows the machine's renderer and canvas; the machine gets them back when the tray goes
  useEffect(() => {
    const e = eng.current; const box = host.current; if (!e || !box || part !== "machine" || !e.paused) return;
    const cv = e.canvasEl; if (cv.parentElement !== box) box.appendChild(cv);
    e.reclaim();
  }, [part]);

  /** "연출 건너뛰기": from the machine straight to the capsule (or the tray); while a capsule opens, to its end. */
  useEffect(() => {
    handle.current = { skip: () => {
      if (!receipts) return;
      if (!eng.current) { skipEarly.current = true; return; }
      if (part === "machine") { if (ten) { setDelivered(eng.current?.state.caught?.colorIndex ?? null); setPart("tray"); } else if (eng.current?.approach) eng.current.finishApproach(); else if (!eng.current?.stage) startReveal(); else eng.current.stage.skip(); }
    } };
    return () => { handle.current = null; };
  }, [handle, part, ten, startReveal, receipts]);

  useEffect(() => { if (built && skipEarly.current) { skipEarly.current = false; handle.current?.skip(); } }, [built, handle]);

  const r0 = results?.[0];
  return (
    <div className="crane-shop" data-testid="crane-shop" data-part={part} data-standby={receipts ? "0" : "1"} data-reveal={reveal ?? ""}>
      <div className="crane-host crane-shop-host" ref={host} data-testid="crane-shop-host" hidden={part === "tray"} data-look={skin === undefined ? "loading" : skin ? "next" : "current"}>
        {skin === undefined && <p className="crane-shop-wait econ-note" role="status"><BrandMark /> {tr("뽑기 기계를 불러오는 중…")}</p>}
        {!ten && receipts && reveal === "sealed" && <button type="button" className="crane-sr" onClick={() => eng.current?.stage?.open()}>{t("draw.crane.open")}</button>}
        {!ten && r0 && reveal === "shown" && <ResultCard item={r0.item} tier={r0.tier} dup={r0.dup} refund={r0.refund} kind={skin && r0.item.category === "board" ? tr("보드판") : undefined} onBack={onClose} onAgain={onAgain} againDisabled={againDisabled} costNote={againNote} equip={equipFor?.(r0.item)} />}
      </div>
      {part === "tray" && r0 && eng.current && (
        <Suspense fallback={null}><TenPull variant="C" results={tray ?? results!} low={low} pixelCap={pixelCap} reduced={reduced} audio={audioRef.current!} height="var(--crane-shop-h)" tier={r0.tier} shared={() => eng.current!.lend()} onFail={fail} onBack={onClose} onAgain={onAgain} againNote={againNote} againDisabled={againDisabled} equipFor={equipFor} /></Suspense>
      )}
      {audioNote && <p className="crane-audio-note" role="status" data-testid="crane-audio-note">{t("draw.crane.mute")} <button type="button" onClick={() => { setAudioNote(null); audioRef.current?.unlock(); }}>{t("draw.crane.retry")}</button></p>}
      {part === "machine" && receipts && !reveal && <p className="crane-shop-hint" role="note">{t("draw.crane.hint")}</p>}
    </div>
  );
}
