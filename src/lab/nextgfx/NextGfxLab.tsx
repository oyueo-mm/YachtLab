import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FxPreview, type FxPreviewHandle } from "../../fx-preview/FxPreview";
import { attachToTray } from "../../play/tray-attach";
import { unlockAudio } from "../../sound";
import { emitFx } from "../../fx-bus";
import { NextGfx, QUALITY, type Level, type QualityName, type Snapshot } from "../../play/nextgfx/core";
import { probeCaps } from "../../play/nextgfx/gl";
import { loadArt } from "../../play/nextgfx/art";
import { NEXT_BOARDS as NEXT_SCENES } from "../../play/nextgfx/scenes";
import { LAB_COMPARE_BOARDS, PRIOR_BOARDS } from "../../play/nextgfx/scenes/prior";
import { WORLD_BOARDS } from "../../play/nextgfx/scenes/world3d";
import { LAB_PROPOSAL_BOARDS, LAB_PROTOTYPE_BOARDS, LAB_WORLD_BOARDS } from "../../play/nextgfx/scenes/lab-prototypes";
import { BOARD_TEXT, WORLD_TEXT, MOMENT_VARIANT_TEXT, QUALITY_LABEL } from "./labtext";
import { AFFINITY_LABEL, AFFINITY_NOTE, CELESTIAL_TEXT, CELESTIAL_VARIANT_TEXT } from "./celestial-text";
import { affinity } from "../../play/nextgfx/scenes/celestial/affinity";
import { mountCelestialFallback, type CelestialCanvas } from "../../play/nextgfx/scenes/celestial/fallback";
import { captureStill } from "../../play/nextgfx/scenes/celestial2/still";
import { PROTO_DICE } from "./celestial-dice";
import { MOMENT_VARIANT_IDS, setMomentVariant } from "../../play/nextgfx/variants";
import { CELESTIAL_PACK_BOARDS, CELESTIAL_PACK_VARIANTS } from "./celestial-packs";
import { creatureVariant, setCreatureVariant, type CreatureVariant } from "../../play/nextgfx/creatures/variant";
import { paintStats, registerLiveCreatures } from "../../play/nextgfx/creatures/layer";
import { worldStats } from "../../play/nextgfx/scenes/world3d/scene";
import { LiveLayer } from "../../play/nextgfx/creatures/live/layer";

const SCENES = [...NEXT_SCENES, ...PRIOR_BOARDS, ...LAB_COMPARE_BOARDS, ...LAB_PROTOTYPE_BOARDS, ...LAB_PROPOSAL_BOARDS, ...CELESTIAL_PACK_BOARDS];
// the boards of the game that are real-time 3D places (D-1734); the scene each one replaced is its ".v2"
const PLACES = new Set(WORLD_BOARDS.map((b) => b.id));
const textOf = (id: string) => {
  const was = id.endsWith(".v2") ? BOARD_TEXT[id.slice(0, -3)] : undefined;
  if (was) return { ...was, name: `${was.name} (이전 그림)` };
  const now = BOARD_TEXT[id] ?? CELESTIAL_TEXT[id];
  return PLACES.has(id) ? { ...now, note: WORLD_TEXT[id] } : now;
};
const NEXT_BOARDS = SCENES.map((b) => ({ ...b, ...textOf(b.id) }));
// the heaven and hell boards (product and first-pass drafts) get the lab dice chips, the collection chips and the Canvas2D twin
// NATURE-WORLD-1: the real-time 3D candidate of a board, by the id of the board in use
const WORLDS = new Map(LAB_WORLD_BOARDS.map((b) => [b.id.replace(/\.r3$/, ""), b]));
// a draft ("board.heaven.r4", "board.neon.v1") is compared with the board in use that it was drawn for
const inUse = (id: string) => { const base = id.replace(/(\.r\d+|[._]v\d+)$/, ""); return base === id ? undefined : NEXT_SCENES.find((b) => b.id === base); };
/** What the stage shows: the board players have now, the candidate, or both under the same dice with a divider. */
type View = "now" | "new" | "split";
const TIER_LABEL = { "": "자동", full: "고품질", light: "가벼움" } as const;
const PROTOTYPE_IDS = new Set([...LAB_PROTOTYPE_BOARDS.map((b) => b.id), ...LAB_PROPOSAL_BOARDS.map((b) => b.id), "board.heaven", "board.hell"]);
import { boardGroup, GROUP_LABEL, GROUP_ORDER, matchesQuery, type BoardGroup } from "./board-groups";
import { Fold } from "../Fold";
import "./nextgfx.css";

/**
 * ENGINE-NEXT-2B: the next-generation board lab (admin research lab, 꾸미기 미리보기). The same real dice table as a match
 * (FxPreview), with the board drawn either by the existing Canvas2D layer, by the WebGL2 layer, or split down the middle so the two
 * can be compared under the same dice. Measurements are shown here only; the game screens never show them. Nothing is saved or sent.
 */
type Mode = "legacy" | "next" | "split";
const MODE_LABEL: Record<Mode, string> = { legacy: "기존 Canvas2D", next: "차세대 WebGL2", split: "Canvas2D와 나눠 보기" };
const SCALES = [0.5, 0.75, 1, 1.5] as const;

/** Frame intervals of the page, whatever draws them: the same yardstick for every mode. */
class FrameSampler {
  private raf = 0;
  private last = 0;
  private dts: number[] = [];
  start() {
    this.stop();
    this.last = 0;
    this.dts = [];
    const tick = (t: number) => {
      if (this.last) this.dts.push(t - this.last);
      if (this.dts.length > 900) this.dts.shift();
      this.last = t;
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  reset() { this.dts = []; this.last = 0; }
  stats() {
    const xs = this.dts;
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b), q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    return { frames: xs.length, fps: 1000 / mean, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s[s.length - 1], long: xs.filter((v) => v > 33.4).length };
  }
}

type FrameStats = NonNullable<ReturnType<FrameSampler["stats"]>>;
// the third set of creatures (NATURE-CREATURES-3) exists only here until the owner picks it
registerLiveCreatures((seed) => new LiveLayer(seed));

type BenchRow = { mode: Mode; board: string; level: number; quality: string; scale: number; page: FrameStats | null; cpuMs: Snapshot["cpuMs"] | null; gpuMs: Snapshot["gpuMs"]; buffer: string };
const ms = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? "–" : v.toFixed(v < 10 ? 2 : 1));

export default function NextGfxLab({ start = false, group }: { start?: boolean; group?: BoardGroup }) {
  // like the crane: nothing heavy runs until the panel is started, so the other lab panels stay as light as before
  const [open, setOpen] = useState(start);
  return open ? <NextGfxStage first={group} /> : (
    <section className="ngx-lab" aria-labelledby="ngx-title" data-testid="ngx-lab-idle">
      <h2 id="ngx-title">보드판 비교 <small>(연구용 · 운영 보드판은 그대로예요)</small></h2>
      <p className="ngx-hint">현재 보드판과 새 후보를 같은 주사위로 굴려 보며 비교해요.</p>
      <div className="row"><button type="button" className="primary" data-testid="ngx-start" onClick={() => setOpen(true)}>보드판 비교 켜기</button></div>
    </section>
  );
}

function NextGfxStage({ first }: { first?: BoardGroup }) {
  const caps = useMemo(() => probeCaps(), []);
  const [boardId, setBoardId] = useState(() => (NEXT_BOARDS.find((b) => boardGroup(b.id) === first) ?? NEXT_BOARDS[0]).id);
  const [level, setLevel] = useState<Level>(3);
  // NATURE-CREATURES-1: the first or the second painted set of the nature boards' creatures, to compare them under the same dice
  const [cv, setCv] = useState<CreatureVariant>(creatureVariant());
  const [mode, setMode] = useState<Mode>(caps.ok ? "next" : "legacy");
  const [quality, setQuality] = useState<QualityName>("high");
  const [scale, setScale] = useState<number>(1);
  const [split, setSplit] = useState(50);
  const [error, setError] = useState("");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [page, setPage] = useState<FrameStats | null>(null);
  const [bench, setBench] = useState<{ running: boolean; step: string; rows: BenchRow[] }>({ running: false, step: "", rows: [] });
  const wrap = useRef<HTMLDivElement>(null);
  const preview = useRef<FxPreviewHandle>(null);
  const gfx = useRef<NextGfx | null>(null);
  const besideGfx = useRef<NextGfx | null>(null);
  const sampler = useRef(new FrameSampler());
  const levelRef = useRef(level);
  levelRef.current = level;
  const [tier, setTier] = useState<keyof typeof TIER_LABEL>("");
  const twin = WORLDS.get(boardId), base = inUse(boardId);
  const [view, setView] = useState<View>(base ? "new" : "now");
  const compared = !!(twin || base);
  // the real-time 3D candidate is on the stage (alone or beside the board in use)
  const candidate3d = !!twin && view !== "now", world = candidate3d || PLACES.has(boardId);
  const board = useMemo(() => {
    const b = NEXT_BOARDS.find((x) => x.id === boardId) ?? NEXT_BOARDS[0];
    if (candidate3d && twin) return { ...b, factory: twin.factory, note: WORLD_TEXT[boardId] };
    return base && view === "now" ? { ...b, factory: base.factory } : b;
  }, [boardId, candidate3d, twin, base, view]);
  const pickBoard = (id: string) => {
    if (inUse(id)) setView((v) => (v === "now" ? "new" : v));
    else if (base) setView("now");
    setBoardId(id);
  };
  const pickView = (v: View) => {
    setView(v);
    if (mode !== "next" && caps.ok) setMode("next");
    // the 3D candidates carry the third set of creatures, the game the second
    if (twin) setCv(v === "now" ? 2 : 3);
  };
  useEffect(() => () => { worldStats.force = ""; }, []);
  const nextOn = caps.ok && mode !== "legacy" && !error;
  // the board in use, drawn the way the game draws it, on the left of the divider
  const beside = view === "split" && mode === "next" ? (twin ? NEXT_BOARDS.find((b) => b.id === boardId)?.factory : base?.factory) : undefined;
  const wiped = nextOn && (mode === "split" || !!beside);

  // The Canvas2D layer is the real one in "legacy" and "split"; in "next" it stays at Lv.1 (a still painting, almost free) so that the
  // measurements of the WebGL2 layer are not mixed with the cost of the layer it replaces.
  const legacyLevel = mode === "next" && nextOn ? 1 : level;

  useEffect(() => {
    const host = wrap.current?.querySelector<HTMLElement>("section.fx-preview");
    if (!host || !nextOn) return;
    const detach = attachToTray(host, (tray) => {
      let left: NextGfx | null = null;
      try {
        setCreatureVariant(cv);
        const g = new NextGfx({
          tray, factory: board.factory, level: levelRef.current, quality, scale, art: loadArt,
          onLost: (why) => { setError(why); },
        });
        gfx.current = g;
        g.setMeasuring(true);
        if (beside) {
          try {
            setCreatureVariant(2);
            left = new NextGfx({ tray, factory: beside, level: levelRef.current, quality, scale, art: loadArt, onLost: (why) => { setError(why); } });
            left.canvas.dataset.side = "now";
            besideGfx.current = left;
          } catch (e) { gfx.current = null; g.dispose(); throw e; }
        }
        return { dispose: () => { if (gfx.current === g) gfx.current = null; g.dispose(); if (left) { delete left.canvas.dataset.side; left.dispose(); besideGfx.current = null; } setCreatureVariant(2); } };
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return { dispose() {} };
      }
    });
    return detach;
    // the layer is rebuilt when the board, quality or resolution change; the level changes in place
  }, [nextOn, board, beside, quality, scale, cv, tier]);

  useEffect(() => { gfx.current?.setLevel(level); besideGfx.current?.setLevel(level); }, [level, nextOn, board, quality, scale, tier]);

  // the wipe: the WebGL2 canvas shows to the right of the divider
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    el.style.setProperty("--ngx-split", wiped ? `${split}%` : "0%");
  }, [wiped, split]);

  // the page's frame intervals + the layer's own timers, twice a second
  useEffect(() => {
    const s = sampler.current;
    s.start();
    const id = window.setInterval(() => { setPage(s.stats()); setSnap(gfx.current?.snapshot() ?? null); }, 500);
    return () => { s.stop(); window.clearInterval(id); };
  }, []);
  useEffect(() => { sampler.current.reset(); gfx.current?.setMeasuring(true); }, [mode, boardId, view, tier, level, quality, scale]);

  // test handle (lab only): lets the browser tests and the screenshot tool drive the board without throwing the 3D dice
  useEffect(() => {
    const w = window as unknown as { __yachtlabNextGfx?: unknown };
    w.__yachtlabNextGfx = { emitFx, snapshot: () => gfx.current?.snapshot() ?? null, active: () => gfx.current !== null };
    return () => { delete w.__yachtlabNextGfx; };
  }, []);

  const [variant, setVariant] = useState(0);
  const variantIds = MOMENT_VARIANT_IDS[boardId] ?? CELESTIAL_PACK_VARIANTS[boardId];
  const variantText = MOMENT_VARIANT_TEXT[boardId] ?? CELESTIAL_VARIANT_TEXT[boardId];
  const proto = PROTOTYPE_IDS.has(boardId);
  // a proposal is a lab-only choice: it resets with the board and is cleared when the lab closes (production boards never read it)
  useEffect(() => { setVariant(0); }, [boardId]);
  useEffect(() => { setMomentVariant(boardId, variant); return () => setMomentVariant(boardId, 0); }, [boardId, variant]);
  // CELESTIAL-INFERNAL-1: the dice collection imagined on the table (synergy / cross synergy) and the Canvas2D twin of the prototypes (WebGL2-less devices)
  const [aff, setAff] = useState(0);
  // the prototype dice on the table (index into PROTO_DICE, -1 = the plain dice); picking one also picks the collection the board reacts to
  const [protoDice, setProtoDice] = useState(-1);
  useEffect(() => { setAff(0); setProtoDice(-1); }, [boardId]);
  useEffect(() => { affinity.set(proto ? aff : 0); return () => affinity.set(0); }, [aff, proto]);
  const fallback = useRef<CelestialCanvas | null>(null);
  const variantRef = useRef(variant);
  variantRef.current = variant;
  const wantFallback = proto && !(nextOn && mode === "next");
  useEffect(() => {
    const host = wrap.current?.querySelector<HTMLElement>("section.fx-preview");
    if (!host || !wantFallback) return;
    return attachToTray(host, (tray) => {
      const layer = mountCelestialFallback(tray, boardId, levelRef.current, variantRef.current, boardId === "board.heaven" || boardId === "board.hell");   // the boards in use: only what the game draws over their still
      fallback.current = layer;
      let dead = false;
      let seq = 0;
      let timer = 0;
      const run = (tries: number) => {
        const mine = seq, r = tray.getBoundingClientRect();
        // wait for a laid-out tray: a capture at the wrong aspect would be a different picture
        if (r.width < 120 || r.height < 40) { if (tries < 20) timer = window.setTimeout(() => run(tries + 1), 100); return; }
        void captureStill(board.factory, r.width, r.height, Math.min(window.devicePixelRatio || 1, 2) * 0.9).then((c) => { if (!dead && mine === seq && c) layer?.setStill(c); });
      };
      recapture.current = () => {
        if (!layer || boardId.endsWith(".v1")) return;
        seq++; window.clearTimeout(timer); timer = window.setTimeout(() => run(0), 120);
      };
      const ro = new ResizeObserver(() => recapture.current());
      ro.observe(tray);
      recapture.current();
      return { dispose: () => { dead = true; ro.disconnect(); window.clearTimeout(timer); recapture.current = () => undefined; if (fallback.current === layer) fallback.current = null; layer?.dispose(); } };
    });
  }, [wantFallback, boardId, board]);
  useEffect(() => { fallback.current?.setLevel(level); }, [level, wantFallback, boardId]);
  useEffect(() => { fallback.current?.setVariant(variant); }, [variant, wantFallback, boardId]);
  // CELESTIAL-INFERNAL-2: the second-pass twin lays a still of the real WebGL2 scene under its living layer (D-1410's approach; captured at run time here because a prototype has no build-time still)
  const recapture = useRef<() => void>(() => undefined);
  useEffect(() => { recapture.current(); }, [variant, aff, wantFallback, boardId]);
  // the divider follows the pointer exactly, wherever it is grabbed on the grip (a phone finger included)
  const dragWipe = (e: { clientX: number }) => {
    const r = wrap.current?.getBoundingClientRect();
    if (r && r.width > 0) setSplit(Math.min(95, Math.max(5, ((e.clientX - r.left) / r.width) * 100)));
  };
  const roll = () => { unlockAudio(); preview.current?.roll(); };

  const runBench = useCallback(async () => {
    if (bench.running) return;
    const rows: BenchRow[] = [];
    const modes: Mode[] = caps.ok ? ["legacy", "next"] : ["legacy"];
    const wait = (t: number) => new Promise((r) => window.setTimeout(r, t));
    setBench({ running: true, step: "준비", rows: [] });
    for (const m of modes) {
      setMode(m);
      setBench({ running: true, step: `${MODE_LABEL[m]} 측정 중(6초, 1.5초마다 굴림)`, rows });
      await wait(1200);
      sampler.current.reset();
      gfx.current?.setMeasuring(true);
      for (let i = 0; i < 4; i++) { preview.current?.roll(); await wait(1500); }
      const sn = gfx.current?.snapshot();
      rows.push({ mode: m, board: boardId, level, quality, scale, page: sampler.current.stats(), cpuMs: m === "legacy" ? null : sn?.cpuMs ?? null, gpuMs: m === "legacy" ? null : sn?.gpuMs ?? null, buffer: m === "legacy" ? "–" : sn?.buffer ?? "–" });
    }
    setBench({ running: false, step: "", rows });
  }, [bench.running, caps.ok, boardId, level, quality, scale]);

  const copyJson = () => {
    const out = { when: new Date().toISOString(), renderer: caps.renderer, software: caps.software, ua: navigator.userAgent, dpr: window.devicePixelRatio, rows: bench.rows };
    void navigator.clipboard?.writeText(JSON.stringify(out, null, 2)).catch(() => undefined);
  };

  const [group, setGroup] = useState<BoardGroup>(boardGroup(boardId));
  const [query, setQuery] = useState("");
  useEffect(() => { setGroup(boardGroup(boardId)); }, [boardId]);
  const groups = GROUP_ORDER.map((g) => ({ g, boards: NEXT_BOARDS.filter((b) => boardGroup(b.id) === g) })).filter((x) => x.boards.length);
  const searching = query.trim() !== "";
  const shown = (b: (typeof NEXT_BOARDS)[number]) => (searching ? matchesQuery(b.name, query) : boardGroup(b.id) === group);
  const candidate = boardGroup(boardId) === "past" ? "지난 시안" : "새 후보";
  const hasVariants = !!(world || twin || proto || (variantIds && variantText));

  return (
    <section className="ngx-lab" aria-labelledby="ngx-title" data-testid="ngx-lab">
      <h2 id="ngx-title">보드판 비교 <small>(연구용 · 운영 보드판은 그대로예요)</small></h2>

      <div className="ngx-picker">
        <div className="ngx-picker-top">
          <div className="row chips ngx-tabs" role="group" aria-label="보드판 분류">
            {groups.map(({ g, boards }) => <button key={g} type="button" aria-pressed={!searching && group === g} onClick={() => { setQuery(""); setGroup(g); }}>{GROUP_LABEL[g]} <small>{boards.length}</small></button>)}
          </div>
          <input type="search" className="ngx-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="보드판 이름 찾기" aria-label="보드판 검색" />
        </div>
        <select className="ngx-board-select" value={boardId} aria-label="보드판 고르기" data-testid="ngx-board-select" onChange={(e) => pickBoard(e.target.value)}>
          {groups.map(({ g, boards }) => <optgroup key={g} label={GROUP_LABEL[g]}>{boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</optgroup>)}
        </select>
        {/* every board stays in the page (the browser tests and other lab threads address them by name); the groups not shown are only folded away */}
        <div className="row chips ngx-boards" role="group" aria-label="보드판">
          {NEXT_BOARDS.map((b) => <button key={b.id} type="button" className={shown(b) ? undefined : "ngx-folded"} tabIndex={shown(b) ? undefined : -1} aria-pressed={b.id === boardId} onClick={() => pickBoard(b.id)}>{b.name}</button>)}
          {searching && !NEXT_BOARDS.some(shown) && <span className="ngx-hint">찾는 보드판이 없어요</span>}
        </div>
      </div>

      <div className="ngx-controls ngx-main">
        {compared && (
          <div className="row chips" role="group" aria-label="비교" data-testid="ngx-world">
            <button type="button" aria-pressed={view === "now"} data-testid="ngx-world-now" onClick={() => pickView("now")}>현재</button>
            <button type="button" aria-pressed={view === "new"} data-testid="ngx-world-new" onClick={() => pickView("new")}>{candidate}</button>
            <button type="button" aria-pressed={view === "split"} data-testid="ngx-world-split" disabled={!caps.ok} onClick={() => pickView("split")}>나란히 비교</button>
          </div>
        )}
        <div className="row chips" role="group" aria-label="단계">
          {([1, 2, 3] as const).map((l) => <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(l)}>Lv.{l}</button>)}
        </div>
      </div>

      {!caps.ok && <p className="ngx-note" role="status" data-testid="ngx-fallback">이 기기에서는 차세대 그래픽을 켤 수 없어 기존 Canvas2D 보드판만 보여요 — {caps.reason}</p>}
      {error && <p className="ngx-note" role="alert" data-testid="ngx-error">차세대 그래픽을 멈추고 기존 보드판으로 돌아왔어요 — {error} <button type="button" onClick={() => { setError(""); }}>다시 시도</button></p>}

      <div className="ngx-stage" ref={wrap} data-mode={nextOn ? mode : "legacy"} data-board={boardId} data-testid="ngx-stage">
        <FxPreview ref={preview} legacyBoard diceLook={proto && protoDice >= 0 ? { ...PROTO_DICE[protoDice].look, fxLevel: level } : null} board={boardId} boardLevel={legacyLevel} autoRoll={false} className="ngx-board" label={`${board.name} 보드판`} />
        {wiped && (
          <div className="ngx-wipe" style={{ left: `${split}%` }} data-testid="ngx-wipe">
            <div
              className="ngx-grip" role="slider" tabIndex={0} aria-label="비교 경계" aria-valuemin={5} aria-valuemax={95} aria-valuenow={Math.round(split)}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); dragWipe(e); }}
              onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) dragWipe(e); }}
              onKeyDown={(e) => { const d = e.key === "ArrowLeft" ? -5 : e.key === "ArrowRight" ? 5 : 0; if (d) { e.preventDefault(); setSplit((v) => Math.min(95, Math.max(5, v + d))); } }}
            ><i aria-hidden="true">‹ ›</i></div>
            <span className="ngx-tag ngx-tag-l">{beside ? "현재" : "Canvas2D"}</span><span className="ngx-tag ngx-tag-r">{beside ? candidate : "WebGL2"}</span>
          </div>
        )}
      </div>
      <div className="row ngx-rollbar">
        <button type="button" className="primary" onClick={roll} data-testid="ngx-roll">주사위 굴리기</button>
        <button type="button" onClick={() => { unlockAudio(); preview.current?.reset(); }}>되돌리기</button>
      </div>
      <p className="ngx-hint ngx-note-line">{board.note}</p>

      <Fold title="시안·연출" hint="3D 방식, 큰 순간, 주사위 조합, 생물" defaultOpen={hasVariants} testid="ngx-fold-variants">
        <div className="ngx-controls">
          {world && (
            <>
              <div className="row chips" role="group" aria-label="그리기 방식">
                {(Object.keys(TIER_LABEL) as (keyof typeof TIER_LABEL)[]).map((k) => <button key={k} type="button" aria-pressed={tier === k} data-testid={`ngx-tier-${k || "auto"}`} onClick={() => { worldStats.force = k; setTier(k); }}>{TIER_LABEL[k]}</button>)}
              </div>
              <div className="row chips" role="group" aria-label="큰 순간 재생(Lv.3에서 보여요)">
                {([["small", "스몰 스트레이트"], ["straight", "라지 스트레이트"], ["full", "풀 하우스"], ["bonus", "보너스"], ["yacht", "요트"]] as const).map(([k, label]) => <button key={k} type="button" data-testid={`ngx-world-${k}`} onClick={() => { unlockAudio(); setLevel(3); emitFx({ type: k, strength: 1 }); }}>{label}</button>)}
              </div>
            </>
          )}
          {!world && (
            <div className="row chips" role="group" aria-label="생물 시안">
              {([1, 2, 3] as const).map((v) => <button key={v} type="button" aria-pressed={cv === v} onClick={() => setCv(v)}>생물 {v}차 시안</button>)}
            </div>
          )}
        </div>
      {proto && (
        <div className="ngx-variants" data-testid="ngx-affinity">
          <div className="row chips" role="group" aria-label="주사위 조합(시너지 시연)">
            {AFFINITY_LABEL.map((l, i) => <button key={l} type="button" aria-pressed={aff === i} data-testid={`ngx-aff-${i}`} onClick={() => { setLevel(3); setAff(i); setProtoDice(-1); }}>{l}</button>)}
          </div>
          <div className="row chips" role="group" aria-label="전용 주사위 외형(시제품)">
            {PROTO_DICE.map((d, i) => <button key={d.key} type="button" aria-pressed={protoDice === i} data-testid={`ngx-dice-${d.key}`} onClick={() => { setLevel(3); setProtoDice(i); setAff(d.aff); }}>{d.label}</button>)}
          </div>
          {protoDice >= 0 && <span className="ngx-hint">{PROTO_DICE[protoDice].note}</span>}
          <span className="ngx-hint">{AFFINITY_NOTE[boardId]?.[aff] || "주사위 컬렉션이 정해지기 전이라, 어떤 주사위가 놓였다고 보고 보드판이 어떻게 달라지는지만 보여 줘요(Lv.3)"}</span>
        </div>
      )}
      {(proto || (variantIds && variantText)) && (
        <div className="ngx-variants" data-testid="ngx-variants">
          {variantIds && variantText && <div className="row chips" role="group" aria-label="큰 순간 시안">
            {variantIds.map((id) => <button key={id} type="button" aria-pressed={variant === id} data-testid={`ngx-variant-${id}`} onClick={() => setVariant(id)}>{variantText[id].name}</button>)}
          </div>}
          <div className="row chips" role="group" aria-label="큰 순간 재생(Lv.3에서 보여요)">
            {([["small", "스몰 스트레이트"], ["straight", "라지 스트레이트"], ["full", "풀 하우스"], ["bonus", "보너스"], ["yacht", "요트"], ["win", "승리"]] as const).map(([k, label]) => <button key={k} type="button" data-testid={`ngx-moment-${k}`} onClick={() => { unlockAudio(); setLevel(3); emitFx({ type: k, strength: 1 }); }}>{label}</button>)}
          </div>
          {variantText?.[variant] && <span className="ngx-hint">{variantText[variant].note}</span>}
        </div>
      )}
      </Fold>

      <Fold title="그래픽 설정·성능" hint="품질, 해상도, 측정 지표" testid="ngx-fold-advanced">
        <div className="ngx-controls">
          <div className="row chips" role="group" aria-label="그리는 엔진">
            {(Object.keys(MODE_LABEL) as Mode[]).map((m) => <button key={m} type="button" aria-pressed={mode === m} disabled={m !== "legacy" && !caps.ok} onClick={() => setMode(m)}>{MODE_LABEL[m]}</button>)}
          </div>
          <div className="row chips" role="group" aria-label="그래픽 품질">
            {(Object.keys(QUALITY) as QualityName[]).map((q) => <button key={q} type="button" aria-pressed={quality === q} onClick={() => setQuality(q)}>품질 {QUALITY_LABEL[q]}</button>)}
          </div>
          <div className="row chips" role="group" aria-label="해상도">
            {SCALES.map((s) => <button key={s} type="button" aria-pressed={scale === s} onClick={() => setScale(s)}>해상도 ×{s}</button>)}
          </div>
        </div>
      <div className="ngx-metrics" data-testid="ngx-metrics" role="group" aria-label="성능 지표(연구실 전용)">
        <strong>성능 지표 <small>(이 연구실에서만 보여요)</small></strong>
        <dl>
          <dt>화면 프레임</dt><dd data-testid="ngx-fps">{page ? `${page.fps.toFixed(0)} fps · 중앙값 ${ms(page.p50)}ms · p95 ${ms(page.p95)}ms · p99 ${ms(page.p99)}ms · 33ms 넘김 ${page.long}회` : "측정 중…"}</dd>
          <dt>CPU(그리기 명령)</dt><dd>{snap && nextOn ? `평균 ${ms(snap.cpuMs.mean)}ms · p95 ${ms(snap.cpuMs.p95)}ms · p99 ${ms(snap.cpuMs.p99)}ms` : "차세대 레이어가 꺼져 있어요"}</dd>
          <dt>GPU 시간</dt><dd>{snap && nextOn ? (snap.gpuMs ? `평균 ${ms(snap.gpuMs.mean)}ms · p95 ${ms(snap.gpuMs.p95)}ms` : snap.gpuTimer ? "측정 중…" : "이 브라우저는 GPU 타이머를 주지 않아요") : "–"}</dd>
          <dt>그리기 해상도</dt><dd>{snap && nextOn ? `${snap.buffer} (해상도 ×${scale}, 품질 ${QUALITY_LABEL[quality]})` : "–"}</dd>
          <dt>생물 그림(이 탭)</dt><dd data-testid="ngx-paint">{paintStats.sheets ? `${paintStats.sheets}장 · 합계 ${paintStats.ms.toFixed(0)}ms · ${(paintStats.pixels * 4 / 1048576).toFixed(1)}MB(그림 원본)` : "–"}</dd>
          {world && nextOn && <><dt>3D 배경</dt><dd data-testid="ngx-world-stats">{`${worldStats.light ? "가벼움" : "고품질"} · 식물 ${worldStats.plants}그루 · 삼각형 ${Math.round(worldStats.tris / 1000)}천 개 · 준비 ${worldStats.buildMs.toFixed(0)}ms · 모양 데이터 ${(worldStats.bytes / 1048576).toFixed(1)}MB`}</dd></>}
          <dt>그래픽 장치</dt><dd data-testid="ngx-renderer">{caps.renderer || "알 수 없음"}{caps.software ? " — 소프트웨어 렌더링: 수치가 실제 GPU를 대표하지 않아요" : ""}</dd>
        </dl>
        <div className="row">
          <button type="button" onClick={() => void runBench()} disabled={bench.running} data-testid="ngx-bench">{bench.running ? bench.step : "기존 ↔ 차세대 자동 비교(약 15초)"}</button>
          {bench.rows.length > 0 && <button type="button" onClick={copyJson}>결과 JSON 복사</button>}
        </div>
        {bench.rows.length > 0 && (
          <table className="ngx-bench" data-testid="ngx-bench-table">
            <thead><tr><th>보기</th><th>fps</th><th>p95</th><th>p99</th><th>33ms 넘김</th><th>CPU</th><th>GPU</th><th>해상도</th></tr></thead>
            <tbody>
              {bench.rows.map((r) => (
                <tr key={r.mode}>
                  <td>{MODE_LABEL[r.mode]}</td><td>{r.page ? r.page.fps.toFixed(0) : "–"}</td><td>{ms(r.page?.p95)}</td><td>{ms(r.page?.p99)}</td><td>{r.page?.long ?? "–"}</td>
                  <td>{r.cpuMs ? ms(r.cpuMs.mean) : "–"}</td><td>{r.gpuMs ? ms(r.gpuMs.mean) : "–"}</td><td>{r.buffer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      </Fold>
    </section>
  );
}
