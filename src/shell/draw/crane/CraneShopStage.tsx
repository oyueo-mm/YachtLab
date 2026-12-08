import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { DrawReceipt } from "../../../economy/live/draw";
import { CraneEngine, type Phase } from "../../../lab/crane/engine";
import { CraneAudio } from "../../../lab/crane/audio";
import type { RevealState } from "../../../lab/crane/reveal";
import { ResultCard } from "../../../lab/crane/CraneLab";
import { t } from "../../../i18n";
import { capsuleColor, craneResults, trayResults } from "./crane-flow";
import "../../../lab/crane/crane.css";
import "./crane-shop.css";

const TenPull = lazy(() => import("../../../lab/crane/TenPull"));

/**
 * The claw machine as the draw's presentation (GACHA-CRANE-3). The receipts were decided and paid by the server before this mounts; the machine only
 * plays them back, so the stick, the claw and how long it takes never change what was won, and leaving at any moment loses nothing (the results are
 * in the server's history and the inventory). One receipt: operate the machine, the caught capsule opens on the item, the F-design result. Ten: one
 * operation, then the capsule tray (press a capsule to open it). Any failure (WebGL, audio, an item the machine cannot show) is reported with `onFail`
 * and the earlier reveal takes over; audio trouble alone is silent and never stops the machine.
 */
export type CraneShopHandle = { skip: () => void };
export default function CraneShopStage({ receipts, low, pixelCap, reduced, onClose, onAgain, againNote, againDisabled, onFail, handle }: {
  receipts: DrawReceipt[]; low: boolean; pixelCap: number; reduced: boolean;
  onClose: () => void; onAgain?: () => void; againNote?: string; againDisabled?: boolean;
  onFail: (e?: unknown) => void; handle: MutableRefObject<CraneShopHandle | null>;
}) {
  const results = useMemo(() => craneResults(receipts), [receipts]);
  const ten = receipts.length > 1;
  const seedAt = receipts[0]?.at ?? 7;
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
  const fail = useCallback((e?: unknown) => { if (failed.current) return; failed.current = true; console.error("[crane-shop] failure", e); onFail(e); }, [onFail]);

  useEffect(() => { if (!results) fail(new Error("item not shown by the machine")); }, [results, fail]);
  useEffect(() => { const a = audioRef.current!; a.onFailure = setAudioNote; return () => { a.onFailure = null; }; }, []);
  useEffect(() => () => audioRef.current?.dispose(), []);
  useEffect(() => { const h = () => { if (document.hidden) audioRef.current?.silence(); }; document.addEventListener("visibilitychange", h); return () => document.removeEventListener("visibilitychange", h); }, []);

  const startReveal = useCallback(() => {
    const e = eng.current; const r = results?.[0]; if (!e || !r || ten) return;
    e.beginReveal({ item: r.item, rank: r.rank, duplicate: r.dup, refund: r.refund, colorIndex: capsuleColor(e.state.caught?.colorIndex, r.colorIndex) });
  }, [results, ten]);

  useEffect(() => {
    if (part !== "machine" || !results) return;
    const box = host.current; if (!box) return;
    const el = document.createElement("canvas"); el.className = "crane-canvas"; el.setAttribute("role", "application"); el.setAttribute("aria-label", t("draw.crane.aria")); box.appendChild(el);
    const audio = audioRef.current!; let timer = 0; let e: CraneEngine;
    try {
      e = new CraneEngine({ canvas: el, low, pixelCap, reduced, audio, seed: seedAt % 1000, onPhase: (p: Phase) => { if (p === "caught") { const c = e.state.caught?.colorIndex; timer = window.setTimeout(() => { if (ten) { setDelivered(c ?? null); setPart("tray"); } else startReveal(); }, 900); } }, onReveal: setReveal, onFail: fail });
      e.resize(); e.start();
    } catch (x) { el.remove(); audio.silence(); fail(x); return; }
    eng.current = e; setReveal(null); (window as unknown as { __craneShop?: unknown }).__craneShop = e;
    const ro = new ResizeObserver(() => e.resize()); ro.observe(el);
    return () => { window.clearTimeout(timer); ro.disconnect(); e.dispose(); audio.silence(); el.remove(); eng.current = null; };
  }, [part, results, low, pixelCap, reduced, ten, startReveal, fail, seedAt]);

  /** "연출 건너뛰기": from the machine straight to the capsule (or the tray); while a capsule opens, to its end. */
  useEffect(() => {
    handle.current = { skip: () => {
      if (part === "machine") { if (ten) setPart("tray"); else if (!eng.current?.stage) startReveal(); else eng.current.stage.skip(); }
    } };
    return () => { handle.current = null; };
  }, [handle, part, ten, startReveal]);

  if (!results) return null;
  const r0 = results[0];
  return (
    <div className="crane-shop" data-testid="crane-shop" data-part={part} data-reveal={reveal ?? ""}>
      {part === "machine" ? (
        <div className="crane-host crane-shop-host" ref={host} data-testid="crane-shop-host">
          {!ten && reveal === "sealed" && <button type="button" className="crane-sr" onClick={() => eng.current?.stage?.open()}>{t("draw.crane.open")}</button>}
          {!ten && reveal === "shown" && <ResultCard item={r0.item} tier={r0.tier} dup={r0.dup} refund={r0.refund} onBack={onClose} onAgain={onAgain} againDisabled={againDisabled} costNote={againNote} />}
        </div>
      ) : (
        <Suspense fallback={null}><TenPull variant="C" results={tray ?? results} low={low} pixelCap={pixelCap} reduced={reduced} audio={audioRef.current!} height="var(--crane-shop-h)" tier={r0.tier} onFail={fail} onBack={onClose} onAgain={onAgain} againNote={againNote} againDisabled={againDisabled} /></Suspense>
      )}
      {audioNote && <p className="crane-audio-note" role="status" data-testid="crane-audio-note">{t("draw.crane.mute")} <button type="button" onClick={() => { setAudioNote(null); audioRef.current?.unlock(); }}>{t("draw.crane.retry")}</button></p>}
      {part === "machine" && !reveal && <p className="crane-shop-hint" role="note">{t("draw.crane.hint")}</p>}
    </div>
  );
}
