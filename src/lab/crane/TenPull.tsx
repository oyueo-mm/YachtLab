import { stageHeld } from "../live-stage";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { DrawTier } from "../../economy/live/draw";
import { ItemThumb, tierLabel } from "../../shell/ItemViews";
import { arcadeEnvScene } from "./materials";
import { makeCapsuleKit } from "./parts";
import { RevealStage } from "./reveal";
import { mark } from "./perf";
import type { CraneSkin, CraneSkinParts } from "./engine";
import { TenStage, type TenResult, type TenVariant } from "./tenstage";
import { sampleTen } from "./ten-sample";
import type { CraneAudio } from "./audio";
import type { ItemDef } from "../../economy/live/catalog";
import { ResultCard, type EquipControl } from "./CraneLab";

/**
 * GACHA-CRANE 10-pull prototype host: variant A (one big capsule), B (ten dispensed one after another) or C (ten in a tray).
 * Same result grid for all three: new / duplicate, rarity, refund total, tap a tile to look at the item, open all, skip.
 */
export type TenShopProps = {
  /** The ten server-decided results (shop). Without them the lab's made-up sample for `tier` is used. */
  results?: TenResult[];
  /** Shop: leave the tray (돌아가기) and play again (한 번 더, with the real cost written in `againNote`). Shown with the final summary. */
  onBack?: () => void; onAgain?: () => void; againNote?: string; againDisabled?: boolean;
  /** Shop (GACHA-CRANE-6): the wear control for one result (an item opened in the detail view), or none. */
  equipFor?: (item: ItemDef) => EquipControl | undefined;
  /** Shop: the machine's own renderer, environment, capsule kit and canvas, lent for the tray (no second WebGL context or environment map). They stay the machine's. */
  shared?: () => { renderer: THREE.WebGLRenderer; env: THREE.Texture; kit: ReturnType<typeof makeCapsuleKit>; canvas: HTMLCanvasElement; reveal?: CraneSkinParts["reveal"]; light?: CraneSkinParts["trayLight"] };
};
export default function TenPull({ skin, variant, low, pixelCap = 2, reduced, audio, height, tier, onFail, results: given, onBack, onAgain, againNote, againDisabled, shared, equipFor }: TenShopProps & { /** GRAPHICS-METHOD-1 (lab): the candidate look, so the tray and the item close-up use the same machine look as the single pull. */ skin?: CraneSkin; onFail?: (e?: unknown) => void; variant: TenVariant; low: boolean; pixelCap?: number; reduced: boolean; audio: CraneAudio; height: string; tier: DrawTier }) {
  const host = useRef<HTMLDivElement>(null);
  const results = useMemo(() => given ?? sampleTen(tier), [given, tier]);
  const [opened, setOpened] = useState<boolean[]>(() => results.map(() => false));
  const [phase, setPhase] = useState<"wait" | "dispensing" | "ready" | "done">("wait");
  const [inspect, setInspect] = useState<number | null>(null);
  /** The single-item reveal has finished arriving (its name card may show). */
  const [lookReady, setLookReady] = useState(false);
  const [wide, setWide] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const reveal = useRef<CraneSkinParts["reveal"]>(undefined);
  const api = useRef<{ stage: TenStage | null; rs: RevealStage | null; renderer: THREE.WebGLRenderer | null; kit: ReturnType<typeof makeCapsuleKit> | null; env: THREE.Texture | null; canvas: HTMLCanvasElement | null; tick: (dt: number) => void }>({ stage: null, rs: null, renderer: null, kit: null, env: null, canvas: null, tick: () => undefined });
  const insp = useRef<number | null>(null); insp.current = inspect;
  const pickRef = useRef<(i: number) => void>(() => undefined);

  useEffect(() => {
    const box = host.current; if (!box) return; mark("ten:start");
    setOpened(results.map(() => false)); setInspect(null); setPhase(variant === "A" ? "ready" : variant === "C" ? "ready" : "wait");
    const own = !shared; const lent = shared?.();
    const el = lent?.canvas ?? document.createElement("canvas"); el.className = "crane-canvas"; el.setAttribute("role", "application"); el.setAttribute("aria-label", "10연 뽑기 캡슐"); el.tabIndex = 0; box.appendChild(el);
    let renderer: THREE.WebGLRenderer | undefined = lent?.renderer;
    let pm: THREE.PMREMGenerator | undefined;
    try {
    if (!renderer) { renderer = new THREE.WebGLRenderer({ canvas: el, antialias: !low, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(low ? 1 : pixelCap, window.devicePixelRatio || 1)); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = low ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; }
    let env: THREE.Texture; let parts: CraneSkinParts | null = null;
    if (lent) env = lent.env; else { pm = new THREE.PMREMGenerator(renderer); if (skin) { parts = skin(renderer, pm, low); env = parts.env; } else { const room = arcadeEnvScene(); env = pm.fromScene(room.scene, 0.03).texture; room.dispose(); } }
    // the tray and the close-up show a capsule big and still, so the skin's smoother "hero" capsule is the one to use
    reveal.current = lent ? lent.reveal : parts?.reveal;
    const kit = lent?.kit ?? parts?.hero ?? makeCapsuleKit(env, 0.5, low);
    const stage = new TenStage({ light: lent ? lent.light : parts?.trayLight, renderer, env, canvas: el, kit, variant, results, audio, low, reduced, onPick: (i) => pickRef.current(i), onOpened: (i) => { if (i < 0) setOpened(results.map(() => true)); else setOpened((o) => o.map((v, k) => (k === i ? true : v))); }, onPhase: setPhase });
    mark("ten:constructed"); let first = true;
    Object.assign(api.current, { stage, renderer, kit, env, canvas: el, tick: (dt: number) => { const rs = api.current.rs; if (rs) rs.update(dt); else stage.update(dt); } });
    const size = () => { renderer!.setSize(el.clientWidth || 640, el.clientHeight || 480, false); stage.layout(); api.current.rs?.layout(); setWide((el.clientWidth || 1) / (el.clientHeight || 1) > 1.6); setNarrow((el.clientWidth || 999) < 440); };
    size(); const ro = new ResizeObserver(size); ro.observe(el);
    const w = window as unknown as { __craneManual?: boolean; __craneSimT?: number };
    const manual = !!w.__craneManual; if (manual) { audio.record = true; audio.clock = () => w.__craneSimT ?? 0; (w as { __craneAudio?: CraneAudio }).__craneAudio = audio; }
    let raf = 0, last = 0;
    const loop = (now: number) => { raf = requestAnimationFrame(loop); if (document.hidden || stageHeld("crane")) { last = now; return; } const dt = last ? (now - last) / 1000 : 1 / 60; last = now; const rs = api.current.rs; if (rs) rs.update(dt); else stage.update(dt); if (first) { first = false; mark("ten:frame1"); } };
    if (!manual) raf = requestAnimationFrame(loop);
    (window as unknown as { __ten?: unknown }).__ten = api.current;
    const vis = () => { if (document.hidden) audio.silence(); }; document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); cancelAnimationFrame(raf); ro.disconnect(); audio.silence(); api.current.rs?.dispose(); api.current.rs = null; stage.dispose(); if (own) { if (parts) parts.dispose(); else { kit.dispose(); env.dispose(); } pm?.dispose(); renderer!.dispose(); renderer!.forceContextLoss(); } el.remove(); api.current.stage = null; };
    } catch (x) { try { if (own) { renderer?.dispose(); renderer?.forceContextLoss(); } } catch { /* ignore */ } el.remove(); onFail?.(x); return; }
  }, [variant, low, pixelCap, reduced, audio, results, skin]);

  /** Show one item with the single-pull stage. `fresh`: a capsule just pressed in the tray (full rarity reveal from the opening); otherwise an item already opened (starts open). */
  const look = (i: number, fresh = false) => {
    const a = api.current; if (!a.renderer || !a.kit || !a.env || !a.canvas) return; const r = results[i];
    a.rs?.dispose(); if (a.stage) a.stage.frozen = true; setLookReady(false);
    a.rs = new RevealStage({ skin: reveal.current, renderer: a.renderer, env: a.env, canvas: a.canvas, kit: a.kit, colorIndex: r.colorIndex, item: r.item, rank: r.rank, duplicate: r.dup, refund: r.refund, audio, low, reduced, seed: i + 3, instant: !fresh, onState: (st) => { if (st === "shown") setLookReady(true); } });
    a.rs.layout(); if (fresh) a.rs.open(); setInspect(i);
  };
  pickRef.current = (i) => look(i, true);
  const closeLook = () => { const a = api.current; a.rs?.dispose(); a.rs = null; if (a.stage) a.stage.frozen = false; setInspect(null); setLookReady(false); };
  const n = opened.filter(Boolean).length; const refund = results.reduce((s, r, i) => s + (opened[i] && r.dup ? r.refund : 0), 0);
  const startable = variant === "B" && phase === "wait";
  const allOpened = n === results.length; const newCount = results.filter((r) => !r.dup).length;

  return (
    <div className="crane-host crane-ten" style={{ height }} ref={host} data-testid="ten-host" data-variant={variant} data-phase={phase} data-opened={n}>
      {startable && <button type="button" className="crane-go" aria-label="뽑기 시작" onClick={() => api.current.stage?.dispense()}><i /></button>}
      {variant === "A" && n === 0 && <button type="button" className="crane-sr" onClick={() => api.current.stage?.openAll()}>캡슐 열기</button>}
      {(phase === "ready" || phase === "dispensing" || phase === "done") && inspect === null && (
        <div className={"crane-bar" + (wide ? " wide" : "")}>
          {n < results.length && variant !== "A" && phase !== "dispensing" && <button type="button" onClick={() => api.current.stage?.openAll()}>모두 열기</button>}
          {phase === "dispensing" && <button type="button" onClick={() => api.current.stage?.skip()}>건너뛰기</button>}
        </div>
      )}
      {n > 0 && inspect === null && (
        <div className={"crane-grid" + (wide ? " wide" : "") + (variant === "A" || (variant === "C" && allOpened) ? " centre" : "") + (narrow ? " narrow" : "")} data-testid="ten-grid" role="list" aria-label="10연 결과">
          {results.map((r, i) => opened[i] ? (
            <button key={i} type="button" role="listitem" className="crane-tile" data-tier={r.tier} data-dup={r.dup ? 1 : 0} style={{ ["--d" as string]: `${variant === "A" ? i * 70 : 0}ms` }} onClick={() => look(i)} aria-label={`${tierLabel(r.tier)} ${r.item.name} ${r.dup ? `중복 환급 ${r.refund}코인` : "새 상품"}`}>
              <ItemThumb item={r.item} size={narrow ? 44 : variant === "A" || (variant === "C" && allOpened) ? 84 : wide ? 52 : 60} />
              <span className="crane-badge">{r.dup ? `+${r.refund}` : "NEW"}</span>
            </button>
          ) : <span key={i} role="listitem" className="crane-tile empty" aria-hidden />)}
        </div>
      )}
      {allOpened && inspect === null && <div className="crane-sum" role="status">{`NEW ${newCount} · 중복 ${results.length - newCount}${refund > 0 ? ` · 환급 +${refund} 코인` : ""}`}</div>}
      {allOpened && inspect === null && (onBack || onAgain) && (
        <div className="crane-r-bar crane-sum-bar">
          {onBack && <button type="button" className="crane-r-btn crane-r-back" onClick={onBack}><span aria-hidden>‹</span> 돌아가기</button>}
          {onAgain && <button type="button" className="crane-r-btn crane-r-again" onClick={onAgain} disabled={againDisabled}>한 번 더 <span aria-hidden>↻</span>{againNote && <small>{againNote}</small>}</button>}
        </div>
      )}
      {variant === "C" && inspect === null && !allOpened && <div className="crane-srlist">{results.map((r, i) => opened[i] ? null : <button key={i} type="button" onClick={() => api.current.stage?.open(i)}>{`캡슐 ${i + 1} 열기`}</button>)}</div>}
      {inspect !== null && lookReady && <ResultCard item={results[inspect].item} tier={results[inspect].tier} dup={results[inspect].dup} refund={results[inspect].refund} kind={reveal.current?.boardPlace && results[inspect].item.category === "board" ? "보드판" : undefined} onBack={closeLook} equip={equipFor?.(results[inspect].item)} />}
    </div>
  );
}
