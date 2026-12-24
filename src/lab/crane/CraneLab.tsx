import { claimStage, onStageChange, releaseStage, stageHeld } from "../live-stage";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { drawItems, DRAW_TIERS, duplicateCoins, type DrawTier } from "../../economy/live/draw";
import type { ItemDef } from "../../economy/live/catalog";
import { tierLabel } from "../../shell/ItemViews";
import { CraneEngine, type CraneSkin, type Phase } from "./engine";
import PerfProbe from "./PerfProbe";
import { CraneAudio, SOUND_LIST, type SoundId } from "./audio";
import * as D from "./dsp";
import type { RevealState } from "./reveal";
import { CraneFail } from "./CraneBoundary";
import { Fold } from "../Fold";
import "./crane.css";

const TenPull = lazy(() => import("./TenPull"));
let skinLoad: Promise<CraneSkin> | null = null;

/**
 * GACHA-CRANE research stage (admin lab only). A claw machine that hands you a sealed capsule; you press the capsule, it opens, the item is there.
 * Everything here is made up in the browser: nothing is requested, charged or saved, and what the machine "wins" is chosen in this panel,
 * never by how the stick was moved (the real draw is decided by the server and the controls only play it out).
 */
const SIZES = [
  { id: "pc", label: "PC", w: "100%", h: "min(78vh, 760px)" },
  { id: "tablet", label: "태블릿", w: "820px", h: "640px" },
  { id: "phone", label: "폰 세로", w: "390px", h: "780px" },
  { id: "land", label: "폰 가로", w: "780px", h: "360px" },
] as const;
const QUALITY = [{ id: "high", label: "높음" }, { id: "std", label: "표준" }, { id: "low", label: "낮음" }] as const;
type Mode = "single" | "A" | "B" | "C";

/** One readable line: error name, message, first stack frame and the GPU the browser reports (when it can be read). */
function describeFailure(e: unknown): string {
  if (e === undefined) return "그래픽 장치 연결이 끊겼어요(WebGL 컨텍스트 소실)";
  const err = e instanceof Error ? e : new Error(String(e));
  const frame = (err.stack ?? "").split("\n").find((l) => /at /.test(l))?.trim().replace(/https?:\/\/[^/]+/, "") ?? "";
  let gpu = "";
  try {
    const gl = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
    const x = gl?.getExtension("WEBGL_debug_renderer_info");
    gpu = gl ? `${gl instanceof WebGL2RenderingContext ? "webgl2" : "webgl1"} · ${x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : "gpu?"}` : "WebGL 없음";
  } catch { gpu = "gpu 조회 실패"; }
  return `${err.name}: ${err.message}${frame ? ` @ ${frame}` : ""} [${gpu}]`.slice(0, 600);
}

export default function CraneLab() {
  const host = useRef<HTMLDivElement>(null);
  const eng = useRef<CraneEngine | null>(null);
  const audioRef = useRef<CraneAudio | null>(null);
  if (!audioRef.current) audioRef.current = new CraneAudio();
  /** Sound trouble is separate from graphics trouble: the machine keeps running, silently, and this says why. */
  const [audioNote, setAudioNote] = useState<string | null>(null);
  useEffect(() => {
    const a = audioRef.current!; a.onFailure = setAudioNote; a.prepare();
    Object.assign(window, { __craneAudioState: () => a.state, __craneAudioPlay: (id: SoundId) => a.audition(id, true) });
    return () => { a.onFailure = null; };
  }, []);
  /** The machine (WebGL + physics + audio) only starts on a press, so opening the lab doesn't load the other lab panels' pages. */
  const [on, setOn] = useState(() => !!(window as unknown as { __craneManual?: boolean }).__craneManual);
  const [phase, setPhase] = useState<Phase>("intro");
  const [reveal, setReveal] = useState<RevealState | null>(null);
  const [run, setRun] = useState(0);
  /** Set when the machine could not start or its graphics device died; the panel shows it with a retry instead of the page going blank. */
  const [err, setErr] = useState<string | null>(null);
  const fail = useCallback((e?: unknown) => {
    // the real reason goes on screen (and to the console) so a failure on someone's own GPU can be diagnosed without asking them to collect logs
    console.error("[crane-lab] init/runtime failure", e);
    setErr(describeFailure(e));
  }, []);
  const retry = () => { setErr(null); setRun((n) => n + 1); };
  const [tier, setTier] = useState<DrawTier>("legendary");
  const pool = useMemo(() => drawItems("standard", tier).filter((i) => i.category === "dice" || i.category === "board"), [tier]);
  const [itemId, setItemId] = useState("");
  const item: ItemDef | undefined = pool.find((i) => i.id === itemId) ?? pool[0];
  const [dup, setDup] = useState(false);
  const [size, setSize] = useState<(typeof SIZES)[number]["id"]>("pc");
  const [quality, setQuality] = useState<(typeof QUALITY)[number]["id"]>("high");
  const [mode, setMode] = useState<Mode>("single");
  /** GRAPHICS-METHOD-1: the same machine in its current look or the candidate look (loaded only when chosen). */
  const [look, setLook] = useState<"current" | "next">("current");
  const [skin, setSkin] = useState<CraneSkin | null>(null);
  // The candidate files (1.8 MB) are fetched and parsed in an idle moment once the machine is on, so choosing "새 후보" later does not wait for them.
  useEffect(() => {
    if (skin || (look !== "next" && !on)) return; let live = true; let t = 0;
    const go = () => { skinLoad ??= import("../graphics/crane-skin").then((m) => m.loadCraneSkin()); skinLoad.then((s) => { if (live) setSkin(() => s); }, (e) => { skinLoad = null; if (live && look === "next") { setLook("current"); fail(e); } }); };
    if (look === "next") go(); else { const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
      if (w.requestIdleCallback) { t = w.requestIdleCallback(go, { timeout: 4000 }); return () => { live = false; w.cancelIdleCallback?.(t); }; } t = window.setTimeout(go, 1500); return () => { live = false; window.clearTimeout(t); }; }
    return () => { live = false; };
  }, [look, skin, on, fail]);
  const useSkin = look === "next" ? skin : null; const waiting = look === "next" && !skin;
  const [volume, setVolume] = useState(1);
  const [descent, setDescent] = useState(1);
  const rank = DRAW_TIERS.indexOf(tier);
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const live = useRef({ item, dup, tier, rank });
  live.current = { item, dup, tier, rank };

  const startReveal = useCallback(() => {
    const e = eng.current; const L = live.current; if (!e || !L.item) return;
    e.beginReveal({ item: L.item, rank: L.rank, duplicate: L.dup, refund: duplicateCoins(L.tier) });
  }, []);

  useEffect(() => {
    if (mode !== "single" || !on || err || waiting) return;
    const box = host.current; if (!box) return;
    const el = document.createElement("canvas"); el.className = "crane-canvas"; el.setAttribute("role", "application"); el.setAttribute("aria-label", "뽑기 기계. 방향키나 WASD로 집게를 움직이고 스페이스로 내립니다.");
    box.appendChild(el);
    const audio = audioRef.current!;
    const w = window as unknown as { __craneManual?: boolean; __craneSimT?: number; __craneAudio?: CraneAudio; __craneReveal?: () => void };
    const manual = !!w.__craneManual; if (manual) { audio.record = true; audio.clock = () => w.__craneSimT ?? 0; Object.assign(w, { __craneAudio: audio, __craneReveal: startReveal }); }
    let timer = 0;
    let e: CraneEngine;
    try {
    e = new CraneEngine({ skin: useSkin ?? undefined, canvas: el, low: quality === "low", pixelCap: quality === "std" ? 1.25 : 2, reduced, audio, seed: 7 + run * 31, manual, onPhase: (p) => { setPhase(p); if (p === "caught" && !manual) timer = window.setTimeout(startReveal, 1000); }, onReveal: setReveal, onFail: fail });
    e.resize(); e.start();
    } catch (x) { el.remove(); audio.silence(); fail(x); return; }
    eng.current = e; setReveal(null); setPhase("intro");
    // starting the machine makes it the stage in use; another 3D stage on the page pauses it until it is touched again
    claimStage("crane"); const off = onStageChange(() => { e.paused = stageHeld("crane"); if (e.paused) audio.silence(); });
    const ro = new ResizeObserver(() => e.resize()); ro.observe(el);
    (window as unknown as { __crane?: unknown }).__crane = e;
    return () => { off(); releaseStage("crane"); window.clearTimeout(timer); ro.disconnect(); e.dispose(); audio.silence(); el.remove(); eng.current = null; };
  }, [run, quality, mode, on, reduced, startReveal, err, fail, useSkin, waiting]);
  useEffect(() => () => audioRef.current?.dispose(), []);
  useEffect(() => { if (audioRef.current) audioRef.current.mix = volume; }, [volume]);
  useEffect(() => { const h = () => { if (document.hidden) audioRef.current?.silence(); }; document.addEventListener("visibilitychange", h); return () => document.removeEventListener("visibilitychange", h); }, []);

  const sz = SIZES.find((s) => s.id === size)!;
  const again = () => { eng.current?.endReveal(); setReveal(null); };
  const playAgain = () => { eng.current?.endReveal(); setReveal(null); setRun((n) => n + 1); };
  const stage = eng.current?.stage;
  const use = () => { if (on) claimStage("crane"); };

  return (
    <section aria-label="뽑기 기계 시제품" onPointerDownCapture={use} onKeyDownCapture={use} data-testid="crane-lab" data-stage={mode === "single" ? look : "current"} data-phase={phase} data-reveal={reveal ?? ""}>
      <h2>뽑기 기계 시제품 <small>(관리자 전용 · 실제 뽑기·재화·기록과 무관)</small></h2>
      <div className="row chips" role="group" aria-label="희귀도">
        {DRAW_TIERS.map((t) => <button key={t} type="button" aria-pressed={tier === t} onClick={() => { setTier(t); setItemId(""); }}>{tierLabel(t)}</button>)}
      </div>
      <div className="row">
        <label>상품 <select value={item?.id ?? ""} onChange={(e) => setItemId(e.target.value)}>{pool.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
        <label><input type="checkbox" checked={dup} onChange={(e) => setDup(e.target.checked)} /> 이미 가진 상품(중복 환급)</label>
      </div>
      <div className="row chips" role="group" aria-label="방식">
        {([["single", "1회"], ["A", "10연 A"], ["B", "10연 B"], ["C", "10연 C"]] as const).map(([id, l]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => { setOn(true); setErr(null); setMode(id); }}>{l}</button>)}
      </div>

      <div className="row chips" role="group" aria-label="기계 외형">
        {([["current", "현재 기계"], ["next", "새 후보"]] as const).map(([id, l]) => <button key={id} type="button" aria-pressed={look === id} data-look={id} disabled={mode !== "single"} onClick={() => { setErr(null); setLook(id); setOn(true); }}>{l}</button>)}
      </div>

      <div className="crane-frame" style={{ width: sz.w, maxWidth: "100%" }}>
        {err ? (
          <CraneFail message={err} onRetry={retry} />
        ) : !on ? (
          <div className="crane-host crane-idle" style={{ height: sz.h }} data-testid="crane-host">
            <button type="button" className="crane-start" data-testid="crane-start" onClick={() => setOn(true)}>기계 켜기</button>
          </div>
        ) : mode === "single" ? (
          <div className="crane-host" style={{ height: sz.h }} ref={host} data-testid="crane-host">
            {reveal === "sealed" && <button type="button" className="crane-sr" onClick={() => stage?.open()}>캡슐 열기</button>}
            {reveal === "shown" && item && <ResultCard item={item} tier={tier} dup={dup} onBack={again} onAgain={playAgain} costNote="연구실 · 차감 없음" kind={look === "next" && item.category === "board" ? "보드판" : undefined} />}
            {!reveal && phase === "caught" && null}
          </div>
        ) : (
          <Suspense fallback={null}>{waiting ? null : <TenPull skin={useSkin ?? undefined} key={mode + quality + size + run + look} onFail={fail} variant={mode} low={quality === "low"} pixelCap={quality === "std" ? 1.25 : 2} reduced={reduced} audio={audioRef.current!} height={sz.h} tier={tier} />}</Suspense>
        )}
      </div>
      {audioNote && <p className="crane-audio-note" role="status" data-testid="crane-audio-note">소리를 켤 수 없어 무음으로 동작해요. 기계는 그대로 쓸 수 있어요. <code>{audioNote.slice(0, 300)}</code> <button type="button" onClick={() => { setAudioNote(null); audioRef.current?.unlock(); }}>소리 다시 시도</button></p>}
      {mode === "single" && on && !err && <PerfProbe key={look + quality + run} eng={eng} look={look} quality={quality} loadMs={null} />}
      <p className="cosm-hint" role="note">조작 위치·속도·시간은 결과와 확률에 영향을 주지 않아요.</p>

      <div className="row">
        <button type="button" onClick={() => { if (mode === "single") { eng.current?.endReveal(); setRun((n) => n + 1); } }}>처음부터</button>
        <button type="button" onClick={() => { if (mode === "single" && on) startReveal(); }}>캡슐 화면으로 바로</button>
        <label>소리 <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} aria-label="시제품 소리 크기" /></label>
      </div>
      <Fold title="크기·품질·소리" hint="화면 크기, 그래픽 품질, 효과음" testid="crane-fold">
      <div className="row chips" role="group" aria-label="화면 크기">
        {SIZES.map((s) => <button key={s.id} type="button" aria-pressed={size === s.id} onClick={() => setSize(s.id)}>{s.label}</button>)}
      </div>
      <div className="row chips" role="group" aria-label="그래픽 품질">
        {QUALITY.map((q) => <button key={q.id} type="button" aria-pressed={quality === q.id} onClick={() => setQuality(q.id)}>{q.label}</button>)}
      </div>
      <div className="crane-descent" role="group" aria-label="집게 하강음 비교" data-testid="crane-descent">
        <strong>집게 하강음 비교</strong>
        <div className="row chips">
          {D.WINCH_DOWN_VARIANTS.map((v, i) => <button key={i} type="button" title={v.hint} aria-pressed={descent === i} data-descent={i} onClick={() => { setDescent(i); audioRef.current!.winchDownVariant = i; audioRef.current!.auditionDescent(); }}>{v.label}</button>)}
          <button type="button" onClick={() => audioRef.current!.auditionDescent()}>다시 듣기</button>
        </div>
        <small>고른 소리가 기계의 집게 하강에도 그대로 쓰여요. 기존은 시작·정지 소리 없이 지금과 같아요.</small>
      </div>
      <details className="crane-sounds"><summary>소리 하나씩 듣기</summary>
        <div className="row chips">
          {SOUND_LIST.map((s) => <SoundButton key={s.id} id={s.id} label={s.label} hint={s.hint} loop={s.loop} audio={audioRef.current!} />)}
        </div>
      </details>
      </Fold>
    </section>
  );
}

function SoundButton({ id, label, hint, loop, audio }: { id: SoundId; label: string; hint: string; loop?: boolean; audio: CraneAudio }) {
  const stop = () => { if (loop) audio.audition(id, false); };
  return <button type="button" title={hint} data-sound={id} onPointerDown={() => audio.audition(id, true)} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
    onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) audio.audition(id, true); }} onKeyUp={(e) => { if (e.key === "Enter" || e.key === " ") stop(); }}>{label}</button>;
}

/**
 * F design (OWNER 12-08): the item is the star. A gradient at the bottom of the scene carries a small rarity line, the name, a small NEW (or the real refund
 * with a short coin shower) and two frameless controls: 돌아가기 on the left, 한 번 더 on the right. No card, no border, no white pill.
 * Arrival order: rarity → name → NEW / refund → controls. Any press or key while it plays jumps to the end; reduced motion shows everything at once.
 * `costNote` is where the real shop will state the cost and whether it is charged (the lab says nothing is).
 */
/** GACHA-CRANE-6: wear the result right here. `on` is what the saved loadout says; `onEquip` saves it through the same request the inventory uses and rejects with a message to show. */
export type EquipControl = { on: boolean; onEquip: () => Promise<void> };
function EquipButton({ equip }: { equip: EquipControl }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const on = equip.on;
  return (
    <span className="crane-r-equipwrap">
      <button type="button" className={"crane-r-btn crane-r-equip" + (on ? " on" : "")} aria-pressed={on} disabled={on || busy} data-testid="crane-equip"
        onClick={() => { setBusy(true); setErr(""); equip.onEquip().catch((e) => setErr(e instanceof Error && e.message ? e.message : "장착하지 못했어요. 인벤토리에서 다시 시도해 주세요.")).finally(() => setBusy(false)); }}>
        {on ? "장착 중" : busy ? "장착하는 중…" : "바로 장착"}
      </button>
      {err && <small className="crane-r-equiperr" role="alert">{err}</small>}
    </span>
  );
}
export function ResultCard({ item, tier, dup, refund, onBack, onAgain, againDisabled, backLabel = "돌아가기", costNote, equip, kind }: { /** What sort of item it is, next to its rarity, where the picture alone does not say it. */ kind?: string; equip?: EquipControl; item: ItemDef; tier: DrawTier; dup: boolean; /** The refund the server paid (the lab computes it from the rarity). */ refund?: number; onBack: () => void; onAgain?: () => void; againDisabled?: boolean; backLabel?: string; costNote?: string }) {
  const coins = refund ?? duplicateCoins(tier);
  const [skip, setSkip] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); onBack(); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [onBack]);
  return (
    <div className="crane-result" data-tier={tier} data-skip={skip ? 1 : undefined} role="group" aria-label={`${tierLabel(tier)} ${item.name} ${dup ? `중복 환급 ${coins}코인` : "새 상품"}`} onPointerDown={() => setSkip(true)}>
      <div className="crane-r-info" role="status" aria-live="polite">
        {kind && <span className="crane-r-steps" aria-hidden>{DRAW_TIERS.map((t, i) => <b key={t} data-on={i <= DRAW_TIERS.indexOf(tier) || undefined} />)}</span>}
        <span className="crane-r-tier">{tierLabel(tier)}{kind && <i>{kind}</i>}</span>
        <div className="crane-r-name"><strong>{item.name}</strong>{!dup && <span className="crane-r-new" aria-label="새 상품">NEW</span>}</div>
        {dup && <div className="crane-refund">
          <span className="crane-coins" aria-hidden>{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}</span>+{coins} 코인<span className="crane-r-dupnote"> · 중복 환급</span>
        </div>}
      </div>
      <div className="crane-r-bar">
        <button type="button" className="crane-r-btn crane-r-back" onClick={onBack}><span aria-hidden>‹</span> {backLabel}</button>
        {equip && <EquipButton equip={equip} />}
        {onAgain && <button type="button" className="crane-r-btn crane-r-again" onClick={onAgain} disabled={againDisabled}>한 번 더 <span aria-hidden>↻</span>{costNote && <small>{costNote}</small>}</button>}
      </div>
    </div>
  );
}
