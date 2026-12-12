import { useMemo, useState } from "react";
import { CHECK_LABEL, VIEWPORT_LABEL, adoptText, viewOfRuns, type CandidateView, type CenterView } from "./art-center";

/**
 * ART-PIPELINE-1 (admin lab): the art production center. Shows what the art pipeline made for the chosen theme (art-packs/<theme>/runs.json): the
 * directions, the candidate packs with their measured scores and costs, and the history of runs. A candidate is put into the lab's compare slots
 * with one button, so the OWNER only looks and chooses. The scores are measurements that catch broken pictures; they say nothing about taste.
 */
const RUNS = import.meta.glob("../../../art-packs/*/runs.json", { eager: true, import: "default" }) as Record<string, unknown>;

export function centerFor(theme: string): CenterView | null {
  for (const [p, raw] of Object.entries(RUNS)) if (p.includes(`/art-packs/${theme}/`)) return viewOfRuns(raw);
  return null;
}

export type Place = "levels" | "old" | "left" | "middle" | "right";
const pct = (v: number) => `${Math.round(v * 100)}`;
const when = (iso: string) => (iso ? new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

export default function ArtCenter({ theme, themeName, view, available, onPlace }: { theme: string; themeName: string; view?: CenterView | null; available: (pack: string) => boolean; onPlace: (pack: string, how: Place) => void }) {
  const data = useMemo(() => (view !== undefined ? view : centerFor(theme)), [theme, view]);
  const [copied, setCopied] = useState("");
  const latest = data?.runs[0];
  const copy = (pack: string) => { void navigator.clipboard?.writeText(adoptText(theme, pack)).catch(() => undefined); setCopied(pack); };

  return (
    <details className="apc" data-testid="apc" open>
      <summary><strong>아트 제작 센터</strong> <small>({themeName}{data?.adopted ? ` · 채택: ${data.adopted}` : ""})</small></summary>
      {!latest ? (
        <p className="ngx-hint" data-testid="apc-empty">아직 만든 후보가 없어요. “{themeName} 아트 후보 만들어 줘”라고 요청하면 후보 3개가 여기에 올라와요.</p>
      ) : (
        <>
          <div className="apc-dirs" data-testid="apc-dirs">
            {latest.candidates.length === 0 && <p className="ngx-note">통과한 후보가 없어요{latest.note ? ` — ${latest.note}` : ""}.</p>}
            {[...new Map(latest.candidates.map((c) => [c.direction, c])).values()].map((c) => (
              <div key={c.direction} className="apc-dir"><b>{c.direction} · {c.directionName}</b> <span className="apc-chips">{c.palette.map((h) => <i key={h} style={{ background: h }} title={h} />)}</span><small>{c.directionSummary}</small></div>
            ))}
          </div>
          <ul className="apc-cands" data-testid="apc-cands">
            {latest.candidates.map((c) => <Card key={c.pack} c={c} ok={available(c.pack)} copied={copied === c.pack} onPlace={onPlace} onCopy={copy} />)}
          </ul>
          <p className="apc-meta">점검 점수는 깨진 그림(비어 있음·배경색 남음·가운데 복잡함·색 어긋남)을 걸러 내는 측정이에요. 보기 좋은지는 직접 보고 골라 주세요.</p>
          <details className="apc-history">
            <summary>생성 이력 {data!.runs.length}회</summary>
            <ul data-testid="apc-history">
              {data!.runs.map((r) => (
                <li key={r.id}><b>{r.id}</b> {when(r.at)} · {r.provider} · 그림 {r.images}장(재시도 {r.retries}, 실패 {r.failedCalls}) · {r.usd > 0 ? `$${r.usd}` : "유료 사용 없음"} · 후보 {r.candidates.map((c) => `${c.pack}${c.status === "adopted" ? "(채택)" : c.status === "pruned" ? "(정리)" : ""}`).join(", ") || "없음"}{r.note ? ` · ${r.note}` : ""}</li>
              ))}
            </ul>
          </details>
        </>
      )}
    </details>
  );
}

function Card({ c, ok, copied, onPlace, onCopy }: { c: CandidateView; ok: boolean; copied: boolean; onPlace: (pack: string, how: Place) => void; onCopy: (pack: string) => void }) {
  const dim = c.status === "pruned";
  return (
    <li className="apc-card" data-testid="apc-card" data-status={c.status}>
      <div><b>{c.pack}</b> <small>{c.directionName}{c.status === "adopted" ? " · 채택됨" : dim ? " · 정리됨" : ""}</small></div>
      <div className="apc-score" data-testid="apc-score">점검 {pct(c.score)}점 · 같은 색감 {pct(c.consistency)}%{c.judge ? ` · 눈 점검 ${c.judge.score}/10` : ""} · 텍스처 {c.textureMB.toFixed(1)}MB · 파일 {c.mb}MB</div>
      {c.render && (
        <div className={c.render.ok ? "apc-score" : "apc-fail"} data-testid="apc-render" data-ok={c.render.ok}>
          자동 렌더 점검 {c.render.ok ? "통과" : "문제 있음"}: {c.render.viewports.map((p) => `${VIEWPORT_LABEL[p.name] ?? p.name} ${p.ok ? "정상" : p.overflow ? "화면 넘침" : `오류 ${p.errors}`}`).join(" · ")}
          {c.render.drawCalls !== null ? ` · 호출 ${c.render.drawCalls}회` : ""}{c.render.software ? " · 소프트웨어 렌더(시간 값은 폰과 무관)" : ""}
        </div>
      )}
      {c.failed.length > 0 && <div className="apc-fail" data-testid="apc-fail">낮은 항목: {c.failed.map((k) => CHECK_LABEL[k.id] ?? k.id).join(", ")}</div>}
      {c.judge?.notes && <div className="apc-fail">{c.judge.notes}</div>}
      <div className="row chips">
        <button type="button" disabled={!ok || dim} onClick={() => onPlace(c.pack, "levels")}>Lv.1~3 보기</button>
        <button type="button" disabled={!ok || dim} onClick={() => onPlace(c.pack, "old")}>기존 보드판과 비교</button>
        <button type="button" disabled={!ok || dim} onClick={() => onPlace(c.pack, "left")}>왼쪽에</button>
        <button type="button" disabled={!ok || dim} onClick={() => onPlace(c.pack, "middle")}>가운데에</button>
        <button type="button" disabled={!ok || dim} onClick={() => onPlace(c.pack, "right")}>오른쪽에</button>
        <button type="button" disabled={dim || c.status === "adopted"} onClick={() => onCopy(c.pack)}>{copied ? "복사됨" : "채택 문구 복사"}</button>
      </div>
    </li>
  );
}
