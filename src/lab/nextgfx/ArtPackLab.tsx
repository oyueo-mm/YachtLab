import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FxPreview, type FxPreviewHandle } from "../../fx-preview/FxPreview";
import { attachToTray } from "../../play/tray-attach";
import { unlockAudio } from "../../sound";
import { emitFx } from "../../fx-bus";
import { NextGfx, QUALITY, type Level, type QualityName, type Snapshot } from "../../play/nextgfx/core";
import { probeCaps } from "../../play/nextgfx/gl";
import { loadArt } from "../../play/nextgfx/art";
import { ArtPackScene, type ArtPackStats, type PackView } from "../../play/nextgfx/artpack/scene";
import { NEXT_BOARDS } from "../../play/nextgfx/scenes";
import type { MomentKind } from "../../play/nextgfx/artpack/manifest";
import { packTextureMB, type ArtPackData } from "../../play/nextgfx/artpack/data";
import { LIMITS } from "../../play/nextgfx/artpack/manifest";
import { committedPacks, loadCommittedPack, loadPackFromFiles } from "./artpack-loader";
import { MANIFEST_TEMPLATE, THEMES, makeDiagnosticPack, makeLegacyPack, type ThemeKey } from "./artpack-diag";
import { QUALITY_LABEL } from "./labtext";
import ArtCenter, { type Place } from "./ArtCenter";
import { ITEMS } from "../../economy/live/catalog";
import "./nextgfx.css";

/**
 * ART-RESET-1 (admin research lab): shows finished art on the real dice table. A pack (pictures + manifest) is chosen per theme, compared against
 * another pack or against its own Lv.1 / Lv.2 / Lv.3, and tried with real throws. The lab judges nothing about how it looks (that is the OWNER's call);
 * it shows which parts of a pack the engine used, the warnings about the pack, and what it costs. Nothing is saved or sent; picked files stay in the browser.
 */
type Compare = "one" | "packs" | "packs3" | "levels" | "old";
const COMPARE_LABEL: Record<Compare, string> = { one: "하나만 보기", packs: "팩 비교(왼쪽 | 오른쪽)", packs3: "시안 3개 비교", levels: "Lv.1 | Lv.2 | Lv.3", old: "기존 보드판 | 아트 팩" };
/** Board sizes to judge a pack at. The sizes are approximations of the tray on a few screens (not measured from the game), the dice physics is the game's own. */
const SIZES = [
  { id: "fit", label: "맞춤", w: 0, h: 0 },
  { id: "pc", label: "PC 가로(약 960×420)", w: 960, h: 420 },
  { id: "phone-p", label: "폰 세로(약 360×300)", w: 360, h: 300 },
  { id: "phone-l", label: "폰 가로(약 700×300)", w: 700, h: 300 },
] as const;
/** Special moments the lab can play with the game's own dice throws (the preview lands real faces). */
const MOMENTS: { kind: "yacht" | "straight" | "full" | "bonus" | "win"; label: string }[] = [
  { kind: "yacht", label: "요트" }, { kind: "straight", label: "라지 스트레이트" }, { kind: "full", label: "풀 하우스" }, { kind: "bonus", label: "보너스" }, { kind: "win", label: "승리" },
];
const SCALES = [0.5, 0.75, 1, 1.5] as const;
/** Proposed budget (not measured on devices): decoded texture memory of the packs on screen, and draw calls per frame per strip. */
const BUDGET = { textureMB: 48, drawCalls: 40 };

const dataKey = (v: PackView) => (v.data ? v.data.manifest.id : "legacy");
const maxLevelOf = (vs: PackView[]): Level => (vs.some((v) => v.level === 3) ? 3 : vs.some((v) => v.level === 2) ? 2 : 1);

type Option = { id: string; label: string; kind: "legacy" | "diag-a" | "diag-b" | "committed" | "mine"; manifestPath?: string };
type Mine = Option & { theme: ThemeKey; data: ArtPackData };

export default function ArtPackLab() {
  const [open, setOpen] = useState(false);
  return open ? <ArtPackStage /> : (
    <section className="ngx-lab" aria-labelledby="apl-title" data-testid="apl-lab-idle">
      <h2 id="apl-title">아트 팩 연구실 <small>(완성된 그림을 움직이고 반응시키는 틀 · 연구용 · 운영 보드판은 그대로예요)</small></h2>
      <p className="ngx-hint">직접 만든 배경·오브젝트 그림 묶음(아트 팩)을 심해·벚꽃·대리석 보드판에 얹어 Lv.1~3을 비교해 봐요. 규격은 docs/art/ART-PACK-SPEC.md에 있어요.</p>
      <div className="row"><button type="button" className="primary" data-testid="apl-start" onClick={() => setOpen(true)}>아트 팩 연구실 켜기</button></div>
    </section>
  );
}

function ArtPackStage() {
  const caps = useMemo(() => probeCaps(), []);
  const [themeKey, setThemeKey] = useState<ThemeKey>("deep_sea");
  const theme = THEMES.find((t) => t.key === themeKey)!;
  const [compare, setCompare] = useState<Compare>("packs");
  const [level, setLevel] = useState<Level>(3);
  const [quality, setQuality] = useState<QualityName>("high");
  const [scale, setScale] = useState<number>(1);
  const [size, setSize] = useState<(typeof SIZES)[number]["id"]>("fit");
  const [packA, setPackA] = useState("diag-a");
  const [packB, setPackB] = useState("diag-b");
  const [packC, setPackC] = useState("legacy");
  const [diceId, setDiceId] = useState("");
  const [diceLevel, setDiceLevel] = useState(1);
  const [mine, setMine] = useState<Mine[]>([]);
  const [, setTick] = useState(0);
  const [error, setError] = useState("");
  const [stats, setStats] = useState<ArtPackStats | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const preview = useRef<FxPreviewHandle>(null);
  const gfx = useRef<NextGfx | null>(null);
  const sceneRef = useRef<ArtPackScene | null>(null);
  const viewsRef = useRef<PackView[]>([]);
  const boardRef = useRef(theme.board);
  boardRef.current = theme.board;
  const cache = useRef(new Map<string, ArtPackData | null>());
  const pending = useRef(new Set<string>());

  const options: Option[] = useMemo(() => [
    ...(theme.legacy ? [{ id: "legacy", label: "기존 그림(참고)", kind: "legacy" as const }] : []),
    { id: "diag-a", label: "진단용 시험 A(약하게)", kind: "diag-a" as const },
    { id: "diag-b", label: "진단용 시험 B(강하게)", kind: "diag-b" as const },
    ...committedPacks(theme.key).map((c) => ({ id: `c:${c.id}`, label: `저장소 팩 ${c.label}`, kind: "committed" as const, manifestPath: c.manifestPath })),
    ...mine.filter((m) => m.theme === theme.key),
  ], [theme, mine]);

  // a pack's data, built the first time it is asked for (the test charts are drawn in code, the rest are read)
  const dataOf = useCallback((opt: Option | undefined): ArtPackData | null => {
    if (!opt) return null;
    const ck = `${theme.key}/${opt.id}`;
    if (opt.kind === "mine") return (opt as Mine).data;
    if (cache.current.has(ck)) return cache.current.get(ck) ?? null;
    if (opt.kind === "diag-a" || opt.kind === "diag-b") { const d = makeDiagnosticPack(theme.key, opt.kind === "diag-a" ? "A" : "B"); cache.current.set(ck, d); return d; }
    if (!pending.current.has(ck)) {
      pending.current.add(ck);
      const p = opt.kind === "legacy" ? makeLegacyPack(theme.key) : loadCommittedPack(opt.manifestPath!);
      void p.then((d) => { cache.current.set(ck, d); setTick((n) => n + 1); }).catch((e) => { cache.current.set(ck, null); setError(e instanceof Error ? e.message : String(e)); setTick((n) => n + 1); });
    }
    return null;
  }, [theme]);

  const stageSize = SIZES.find((z) => z.id === size && z.w > 0);
  const optA = options.find((o) => o.id === packA) ?? options[0];
  const optB = options.find((o) => o.id === packB) ?? options[Math.min(1, options.length - 1)];
  const optC = options.find((o) => o.id === packC) ?? options[Math.min(2, options.length - 1)];
  const dataA = dataOf(optA), dataB = dataOf(optB), dataC = dataOf(optC);

  const views: PackView[] = useMemo(() => {
    if (!dataA) return [];
    if (compare === "levels") return ([1, 2, 3] as const).map((l) => ({ data: dataA, level: l }));
    if (compare === "old") return [{ legacy: true as const, level }, { data: dataA, level }];
    if (compare === "packs" && dataB) return [{ data: dataA, level }, { data: dataB, level }];
    if (compare === "packs3" && dataB && dataC) return [{ data: dataA, level }, { data: dataB, level }, { data: dataC, level }];
    return [{ data: dataA, level }];
  }, [dataA, dataB, dataC, compare, level]);
  viewsRef.current = views;
  const maxLevel = maxLevelOf(views);
  const nextOn = caps.ok && !error.startsWith("GL:");

  useEffect(() => {
    const host = wrap.current?.querySelector<HTMLElement>("section.fx-preview");
    if (!host || !caps.ok) return;
    return attachToTray(host, (tray) => {
      try {
        const g = new NextGfx({
          tray, level: 3, quality, scale, art: loadArt,
          factory: () => { const s = new ArtPackScene(() => NEXT_BOARDS.find((b) => b.id === boardRef.current)!.factory()); s.setViews(viewsRef.current); sceneRef.current = s; return s; },
          onLost: (why) => setError(`GL: ${why}`),
        });
        gfx.current = g;
        g.setMeasuring(true);
        g.setLevel(maxLevelOf(viewsRef.current));
        return { dispose: () => { if (gfx.current === g) gfx.current = null; sceneRef.current = null; g.dispose(); } };
      } catch (e) {
        setError(`GL: ${e instanceof Error ? e.message : String(e)}`);
        return { dispose() {} };
      }
    });
  }, [caps.ok, quality, scale]);

  useEffect(() => {
    sceneRef.current?.setViews(views);
    gfx.current?.setLevel(maxLevel);
  }, [views, maxLevel]);

  useEffect(() => {
    const id = window.setInterval(() => { setStats(sceneRef.current?.stats() ?? null); setSnap(gfx.current?.snapshot() ?? null); if (sceneRef.current?.error) setError((e) => e || `팩 오류: ${sceneRef.current!.error}`); }, 500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const w = window as unknown as { __yachtlabArtPack?: unknown };
    w.__yachtlabArtPack = { emitFx, stats: () => sceneRef.current?.stats() ?? null, active: () => gfx.current !== null, views: () => viewsRef.current.map((v) => ({ id: dataKey(v), level: v.level })), moment: (k: MomentKind) => sceneRef.current?.triggerMoment(k) };
    return () => { delete w.__yachtlabArtPack; };
  }, []);

  /** Art center buttons: put a pipeline candidate into the compare slots (id of a committed pack: c:<theme>/<pack>). */
  const placeCandidate = (pack: string, how: Place) => {
    const id = `c:${theme.key}/${pack}`;
    if (how === "levels") { setCompare("levels"); setPackA(id); }
    else if (how === "old") { setCompare("old"); setPackA(id); }
    else { setCompare("packs3"); if (how === "left") setPackA(id); else if (how === "middle") setPackB(id); else setPackC(id); }
  };

  const onFiles = async (list: FileList | null, folder: boolean) => {
    if (!list || !list.length) return;
    const files = [...list];
    const first = files[0] as File & { webkitRelativePath?: string };
    const label = folder && first.webkitRelativePath ? first.webkitRelativePath.split("/")[0] : "내 파일";
    try {
      const data = await loadPackFromFiles(files, theme.key, label);
      const id = `m:${data.key}`;
      setMine((m) => [...m, { id, label: `내 에셋: ${label}`, kind: "mine", theme: theme.key, data }]);
      if (compare === "packs") setPackB(id); else setPackA(id);
    } catch (e) {
      setError(`불러오기 실패: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const shown = [...new Map(views.flatMap((v) => (v.data ? [[v.data.key, v.data] as const] : []))).values()];
  const totalMB = shown.reduce((s, d) => s + packTextureMB(d), 0);
  const copyTemplate = () => { void navigator.clipboard?.writeText(JSON.stringify({ ...MANIFEST_TEMPLATE, theme: theme.key, id: `${theme.key}.my-pack` }, null, 2)).catch(() => undefined); };

  return (
    <section className="ngx-lab" aria-labelledby="apl-title" data-testid="apl-lab">
      <h2 id="apl-title">아트 팩 연구실 <small>(완성된 그림을 움직이고 반응시키는 틀 · 연구용)</small></h2>
      <p className="ngx-hint">{theme.note}. 그림은 직접 고른 것만 쓰고, 엔진은 움직임·빛·주사위 반응만 더해요(Lv.1 정지 · Lv.2 환경 움직임 · Lv.3 주사위 반응).</p>

      <div className="row chips" role="group" aria-label="테마">
        {THEMES.map((t) => <button key={t.key} type="button" aria-pressed={t.key === themeKey} onClick={() => { setThemeKey(t.key); setPackA("diag-a"); setPackB("diag-b"); }}>{t.name}</button>)}
      </div>
      <div className="ngx-controls">
        <div className="row chips" role="group" aria-label="비교 방식">
          {(Object.keys(COMPARE_LABEL) as Compare[]).map((c) => <button key={c} type="button" aria-pressed={compare === c} onClick={() => setCompare(c)}>{COMPARE_LABEL[c]}</button>)}
        </div>
        <div className="row chips" role="group" aria-label="단계">
          {([1, 2, 3] as const).map((l) => <button key={l} type="button" aria-pressed={level === l} disabled={compare === "levels"} onClick={() => setLevel(l)}>Lv.{l}</button>)}
        </div>
        <div className="row chips" role="group" aria-label="보드 크기">
          {SIZES.map((z) => <button key={z.id} type="button" aria-pressed={size === z.id} onClick={() => setSize(z.id)}>{z.label}</button>)}
        </div>
        <div className="row chips" role="group" aria-label="그래픽 품질">
          {(Object.keys(QUALITY) as QualityName[]).map((q) => <button key={q} type="button" aria-pressed={quality === q} onClick={() => setQuality(q)}>품질 {QUALITY_LABEL[q]}</button>)}
        </div>
        <div className="row chips" role="group" aria-label="해상도">
          {SCALES.map((s) => <button key={s} type="button" aria-pressed={scale === s} onClick={() => setScale(s)}>해상도 ×{s}</button>)}
        </div>
      </div>
      <div className="apl-pick">
        <label>{compare === "packs" || compare === "packs3" ? "왼쪽 팩" : "팩"}
          <select value={optA?.id} onChange={(e) => setPackA(e.target.value)} data-testid="apl-pack-a">{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
        </label>
        {compare === "packs3" && (
          <label>가운데 팩
            <select value={optB?.id} onChange={(e) => setPackB(e.target.value)} data-testid="apl-pack-b">{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
          </label>
        )}
        {(compare === "packs3") && (
          <label>오른쪽 팩
            <select value={optC?.id} onChange={(e) => setPackC(e.target.value)} data-testid="apl-pack-c">{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
          </label>
        )}
        {compare === "packs" && (
          <label>오른쪽 팩
            <select value={optB?.id} onChange={(e) => setPackB(e.target.value)} data-testid="apl-pack-b">{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
          </label>
        )}
        <label className="apl-file">에셋 폴더 불러오기
          <input type="file" multiple data-testid="apl-folder" onChange={(e) => { void onFiles(e.target.files, true); e.target.value = ""; }} {...({ webkitdirectory: "" } as Record<string, string>)} />
        </label>
        <label className="apl-file">파일 여러 개 불러오기
          <input type="file" multiple accept="image/*,.json,application/json" data-testid="apl-files" onChange={(e) => { void onFiles(e.target.files, false); e.target.value = ""; }} />
        </label>
        <label>주사위
          <select value={diceId} onChange={(e) => setDiceId(e.target.value)} data-testid="apl-dice">
            <option value="">기본 주사위</option>
            {ITEMS.filter((i) => i.category === "dice" && !i.retired && !i.id.endsWith(".none")).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>
        <label>주사위 강화
          <select value={diceLevel} onChange={(e) => setDiceLevel(Number(e.target.value))} data-testid="apl-dice-level">{[1, 2, 3].map((l) => <option key={l} value={l}>Lv.{l}</option>)}</select>
        </label>
        <button type="button" onClick={copyTemplate}>manifest 견본 복사</button>
      </div>

      <ArtCenter theme={theme.key} themeName={theme.name} available={(pack) => options.some((o) => o.id === `c:${theme.key}/${pack}`)} onPlace={placeCandidate} />

      {!caps.ok && <p className="ngx-note" role="status" data-testid="apl-fallback">이 기기에서는 차세대 그래픽을 켤 수 없어요 — {caps.reason}</p>}
      {error && <p className="ngx-note" role="alert" data-testid="apl-error">{error} <button type="button" onClick={() => setError("")}>닫기</button></p>}

      <div className="ngx-stage" ref={wrap} data-mode={nextOn ? "next" : "legacy"} data-testid="apl-stage" style={stageSize ? { width: stageSize.w, maxWidth: "100%", height: stageSize.h, margin: "0 auto" } : undefined}>
        <FxPreview ref={preview} legacyBoard board={theme.board} boardLevel={1} dice={diceId || undefined} diceLevel={diceLevel} autoRoll={false} className="ngx-board" label={`${theme.name} 보드판`} />
        {compare !== "one" && views.length > 1 && (
          <div className="apl-tags" aria-hidden="true">
            {views.map((v, i) => <span key={i} style={{ left: `${(100 * (i + 0.5)) / views.length}%` }}>{compare === "levels" ? `Lv.${v.level}` : v.data ? v.data.manifest.name : "기존 보드판"}</span>)}
          </div>
        )}
        {!dataA && <p className="apl-loading" role="status">그림을 불러오는 중…</p>}
      </div>
      <div className="row">
        <button type="button" className="primary" onClick={() => { unlockAudio(); preview.current?.roll(); }} data-testid="apl-roll">주사위 굴리기</button>
        <button type="button" onClick={() => { unlockAudio(); preview.current?.reset(); }}>되돌리기</button>
      </div>
      <div className="row chips" role="group" aria-label="주요 연출 시험(Lv.3)">
        {MOMENTS.map((m) => <button key={m.kind} type="button" data-testid={`apl-moment-${m.kind}`} disabled={maxLevel < 3} onClick={() => { unlockAudio(); preview.current?.moment(m.kind); }}>{m.label}</button>)}
        <button type="button" data-testid="apl-moment-keep" disabled={maxLevel < 3} onClick={() => { unlockAudio(); emitFx({ type: "hold" }); }}>킵(주사위 고정)</button>
        <button type="button" data-testid="apl-score-yacht" disabled={maxLevel < 3} onClick={() => { unlockAudio(); preview.current?.scoreFx("yacht"); }}>요트 점수 기입</button>
      </div>

      <div className="ngx-metrics" data-testid="apl-info" role="group" aria-label="팩 정보(연구실 전용)">
        <strong>팩 점검 <small>(이 연구실에서만 보여요)</small></strong>
        {shown.map((d) => (
          <div key={d.key} className="apl-pack" data-testid="apl-pack">
            <b>{d.manifest.name}</b> <small>{d.manifest.id}</small>
            <div className="apl-meta">출처·이용 조건: {d.manifest.license}{d.manifest.credit ? ` · ${d.manifest.credit}` : ""}</div>
            <div className="apl-meta">구성: 그림 {d.images.size}장{d.maps ? ` · 맵 ${(["depth", "roughness", "emissive", "interact"] as const).filter((k) => d.maps!.has[k]).join("/")}` : ""} · 오브젝트 {d.manifest.sprites?.length ?? 0} · 입자 {d.manifest.emitters?.length ?? 0} · 오버레이 {d.manifest.overlays?.length ?? 0} (한도 {LIMITS.sprites}/{LIMITS.emitterInstances}/{LIMITS.overlays})</div>
            {d.issues.length > 0 && <ul className="apl-issues">{d.issues.map((i, k) => <li key={k} data-level={i.level}>{i.level === "error" ? "오류" : "주의"}: {i.msg}</li>)}</ul>}
          </div>
        ))}
        <dl>
          <dt>텍스처(추정)</dt><dd data-testid="apl-mb">{totalMB.toFixed(1)} MB <small>(제안 상한 {BUDGET.textureMB} MB · 실기기 미측정)</small>{totalMB > BUDGET.textureMB ? " — 상한 초과" : ""}</dd>
          <dt>그리기 호출</dt><dd data-testid="apl-calls">{stats ? `${stats.drawCalls}회/프레임(전체 구역 합) · 오브젝트 ${stats.sprites} · 입자 ${stats.emitters} · 오버레이 ${stats.overlays}` : "–"}{stats && stats.drawCalls > BUDGET.drawCalls * Math.max(1, views.length) ? " — 제안 상한 초과" : ""}</dd>
          <dt>생물 등장(측정)</dt><dd data-testid="apl-actors">{actorLine(stats)}</dd>
          <dt>CPU(그리기 명령)</dt><dd>{snap ? `평균 ${snap.cpuMs.mean.toFixed(2)}ms · p95 ${snap.cpuMs.p95.toFixed(2)}ms` : "–"}</dd>
          <dt>GPU 시간</dt><dd>{snap ? (snap.gpuMs ? `평균 ${snap.gpuMs.mean.toFixed(2)}ms · p95 ${snap.gpuMs.p95.toFixed(2)}ms` : snap.gpuTimer ? "측정 중…" : "이 브라우저는 GPU 타이머를 주지 않아요") : "–"}</dd>
          <dt>그래픽 장치</dt><dd>{caps.renderer || "알 수 없음"}{caps.software ? " — 소프트웨어 렌더링: 수치가 실제 GPU를 대표하지 않아요" : ""}</dd>
        </dl>
      </div>
    </section>
  );
}

/** The creatures' measured schedule: how often they are on the board, for how long, and the longest empty stretch. */
function actorLine(st: ArtPackStats | null): string {
  if (!st || st.actorDefs === 0) return st ? "이 팩에는 생물이 없어요" : "–";
  const a = st.actorStats;
  if (!a) return `생물 ${st.actorDefs}종 정의됨 · Lv.1은 움직이지 않아요(Lv.2부터 등장)`;
  const per = Object.entries(a.actors).map(([id, v]) => `${id} ${v.spawns}회${v.dwellMean ? ` · 체류 평균 ${v.dwellMean.toFixed(1)}초(최대 ${v.dwellMax.toFixed(1)}초)` : ""}`).join(" / ");
  return `지금 ${st.actorsNow}마리 · 화면에 하나 이상 있는 비율 ${(a.anyVisible * 100).toFixed(0)}% · 가장 긴 빈 시간 ${a.longestEmpty.toFixed(1)}초 (${a.seconds.toFixed(0)}초 관측) · ${per}`;
}
