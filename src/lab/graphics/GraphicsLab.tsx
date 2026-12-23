import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent as RPointer } from "react";
import { itemById, lookAt } from "../../economy/live/catalog";
import { TIERS } from "../../economy/live/config";
import { tierLabel } from "../../shell/ItemViews";
import { DieCArt } from "../../emote-art/die-c/DieCArt";
import { CraneFail } from "../crane/CraneBoundary";
import type { DiceStage, DiceView } from "./dice-stage";
import { EMOTE_NEXT, EMOTE_SECONDS, EmoteSprite } from "./emote-next";
import "./graphics.css";

/**
 * GRAPHICS-METHOD-1 (admin lab): the artwork in the game and the candidate made with the new pipeline, side by side. Nothing here is used by
 * the game: the candidates' files load only after a press, and choosing one changes no item, price or draw.
 */
const DICE = Object.keys(import.meta.glob("./assets/dice/*.c.webp")).map((f) => f.split("/").pop()!.split(".")[0]);
/** Every candidate, grouped the way the shop ranks them. */
const ORDER = TIERS.map(({ id: t }) => [t, DICE.filter((d) => itemById("dice." + d)?.tier === t)] as const).filter(([, ds]) => ds.length);
const LANDS = new Set<string>(["gold", "ruby", "lava", "frost", "galaxy", "heaven_wing", "hell_ember"]);
const VIEWS: { id: DiceView; label: string }[] = [{ id: "close", label: "가까이" }, { id: "play", label: "경기 시점" }, { id: "land", label: "착지 효과" }];
const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
type Side = "both" | "current" | "next";
const SIDES: { id: Side; label: string }[] = [{ id: "both", label: "나란히" }, { id: "current", label: "현재만" }, { id: "next", label: "후보만" }];
const nameOf = (id: string) => itemById(id)?.name ?? id;

function DiceCompare() { const [n, setN] = useState(0); return <DiceCompareOnce key={n} retry={() => setN(n + 1)} />; }
function DiceCompareOnce({ retry }: { retry: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null), stage = useRef<DiceStage | null>(null), drag = useRef<{ x: number; y: number } | null>(null);
  const [side, setSide] = useState<Side>("both"), [id, setId] = useState<string>("gold"), [level, setLevel] = useState(1), [view, setView] = useState<DiceView>("close"), [busy, setBusy] = useState(true), [err, setErr] = useState<string | null>(null), [run, setRun] = useState(0);
  const lv = Math.min(level, itemById("dice." + id)?.maxLevel ?? 1);
  const at = view === "land" && !LANDS.has(id) ? "close" : view;
  useEffect(() => {
    let off = false; const el = canvas.current!;
    const lost = (e: Event) => { e.preventDefault(); if (!off) setErr("그래픽 장치 연결이 끊겼어요"); };
    el.addEventListener("webglcontextlost", lost);
    import("./dice-stage").then(({ DiceStage }) => { if (off) return; const s = new DiceStage(el); s.auto = !reduced(); s.overlay = over.current; stage.current = s; setRun((n) => n + 1); }).catch((e) => { if (!off) setErr(String(e?.message ?? e)); });
    return () => { off = true; el.removeEventListener("webglcontextlost", lost); stage.current?.dispose(); stage.current = null; };
  }, []);
  useEffect(() => {
    const s = stage.current, it = itemById("dice." + id); if (!s || !it) return; let off = false; setBusy(true);
    s.show(id, lookAt(it, lv).dice!, lv).then(() => { if (!off) setBusy(false); }).catch((e) => { if (!off) setErr(String(e?.message ?? e)); });
    return () => { off = true; };
  }, [id, lv, run]);
  useEffect(() => { const s = stage.current; if (s) { s.view = at; s.only = side === "both" ? null : side === "current" ? 0 : 1; s.replay(); } }, [at, side, run]);
  const move = (e: RPointer) => { const s = stage.current, d = drag.current; if (!s || !d) return; s.auto = false; s.spin.y += (e.clientX - d.x) * 0.01; s.spin.x += (e.clientY - d.y) * 0.01; drag.current = { x: e.clientX, y: e.clientY }; };
  const step = (n: number) => { const all = ORDER.flatMap(([, ds]) => ds); setId(all[(all.indexOf(id) + n + all.length) % all.length]); };
  if (err) return <CraneFail title="주사위 비교를 시작하지 못했어요" message={err} onRetry={retry} />;
  return (
    <>
      <div className="row chips" role="group" aria-label="주사위 고르기">
        <button type="button" aria-label="이전 주사위" data-step="-1" onClick={() => step(-1)}>‹</button>
        <select aria-label="주사위" data-pick value={id} onChange={(e) => setId(e.target.value)}>{ORDER.map(([t, ds]) => <optgroup key={t} label={tierLabel(t)}>{ds.map((d) => <option key={d} value={d}>{nameOf("dice." + d)}</option>)}</optgroup>)}</select>
        <button type="button" aria-label="다음 주사위" data-step="1" onClick={() => step(1)}>›</button>
        <span className="gfxm-gap" />{[1, 2, 3].slice(0, itemById("dice." + id)?.maxLevel ?? 1).map((l) => <button key={l} type="button" data-dlevel={l} aria-pressed={lv === l} onClick={() => setLevel(l)}>Lv.{l}</button>)}
      </div>
      <div className="row chips" role="group" aria-label="시점">{VIEWS.map((v) => <button key={v.id} type="button" data-dview={v.id} aria-pressed={at === v.id} disabled={v.id === "land" && !LANDS.has(id)} onClick={() => setView(v.id)}>{v.label}</button>)}<span className="gfxm-gap" />{SIDES.map((v) => <button key={v.id} type="button" data-side={v.id} aria-pressed={side === v.id} onClick={() => setSide(v.id)}>{v.label}</button>)}</div>
      <div className="gfxm-dice" data-testid="gfxm-dice" data-ready={busy ? undefined : ""} data-view={at} data-only={side}
        onPointerDown={(e) => { if (at !== "close") return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY }; }} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        <canvas ref={canvas} role="img" aria-label={`${nameOf("dice." + id)} 현재와 후보 비교`} /><canvas ref={over} className="gfxm-over" aria-hidden="true" />
        {side !== "next" ? <span className="gfxm-tag">현재</span> : null}{side !== "current" ? <span className="gfxm-tag gfxm-tag-b">후보</span> : null}
      </div>
    </>
  );
}

/** The two pictures fill their boxes differently, so the current one is scaled until both dice are the same width. */
function EmoteCompare() {
  const [slug, setSlug] = useState(EMOTE_NEXT[0]), [turn, setTurn] = useState(0);
  useEffect(() => { if (reduced()) return; const t = setInterval(() => setTurn((n) => n + 1), (EMOTE_SECONDS + 1.6) * 1000); return () => clearInterval(t); }, [slug]);
  const pick = (s: string) => { setSlug(s); setTurn((n) => n + 1); };
  return (
    <>
      <div className="line-buttons" role="group" aria-label="이모티콘">{EMOTE_NEXT.map((s) => <button key={s} type="button" aria-pressed={s === slug} onClick={() => pick(s)}>{nameOf("emote." + s)}</button>)}</div>
      <div className="gfxm-emotes" data-testid="gfxm-emotes">
        {(["현재", "후보"] as const).map((l, i) => <figure key={l}><figcaption>{l}</figcaption>
          {([150, 90, 48] as const).map((px) => <span key={px} style={{ width: px, height: px, fontSize: px * 0.72 }}>{i ? <EmoteSprite key={slug + turn} slug={slug} px={px} /> : <DieCArt key={slug + turn} slug={slug} level={3} play />}</span>)}
        </figure>)}
      </div>
    </>
  );
}

const SpaceLab = lazy(() => import("./SpaceLab")), ProfileLab = lazy(() => import("./ProfileLab")), BubbleLab = lazy(() => import("./BubbleLab")), NameLab = lazy(() => import("./NameLab"));
const TABS: { id: string; label: string; el: ComponentType }[] = [{ id: "space", label: "입체 공간", el: SpaceLab }, { id: "dice", label: "주사위", el: DiceCompare }, { id: "emote", label: "이모티콘", el: EmoteCompare }, { id: "bubble", label: "말풍선", el: BubbleLab }, { id: "profile", label: "프로필 장식", el: ProfileLab }, { id: "name", label: "닉네임·칭호", el: NameLab }];

export default function GraphicsLab() {
  const [tab, setTab] = useState<string | null>(null); const El = useMemo(() => TABS.find((t) => t.id === tab)?.el, [tab]);
  const crane = () => { const el = document.querySelector<HTMLElement>('[data-testid="crane-lab"]'); el?.scrollIntoView({ block: "start" }); el?.querySelector<HTMLButtonElement>('[data-look="next"]')?.click(); };
  return (
    <section className="gfxm-lab" aria-label="새 그래픽 비교" data-testid="gfxm-lab">
      <h2>새 그래픽 비교</h2>
      <div className="row chips" role="group" aria-label="비교할 그래픽">
        {TABS.map((t) => <button key={t.id} type="button" aria-pressed={tab === t.id} data-gfxm={t.id} onClick={() => setTab(t.id)}>{t.label}</button>)}
        <button type="button" data-gfxm="crane" onClick={crane}>뽑기 기계</button>
      </div>
      {El ? <Suspense fallback={null}><El /></Suspense> : null}
    </section>
  );
}
