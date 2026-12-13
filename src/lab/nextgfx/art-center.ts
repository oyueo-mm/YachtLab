/**
 * ART-PIPELINE-1 (admin lab): reads the run history the art pipeline writes (art-packs/<theme>/runs.json) into what the 아트 제작 센터 shows.
 * Pure and defensive: the file comes from the repository, so every field is checked and a broken file shows nothing rather than failing the lab.
 */
export type CheckView = { id: string; pass: boolean; value: number | string; score: number };
export type CandidateView = {
  pack: string;
  direction: string;
  directionName: string;
  directionSummary: string;
  palette: string[];
  score: number;
  consistency: number;
  judge: { score: number; notes: string } | null;
  failed: CheckView[];
  textureMB: number;
  mb: number;
  usd: number;
  status: "candidate" | "adopted" | "pruned";
  /** Automatic in-game render check (PC / phone / phone landscape), when it has run. */
  render: RenderView | null;
};
export type RenderView = { ok: boolean; software: boolean; errors: number; textureMB: number | null; drawCalls: number | null; viewports: { name: string; ok: boolean; overflow: boolean; errors: number }[] };
export type RunView = { id: string; at: string; provider: string; images: number; retries: number; failedCalls: number; neurons: number; usd: number; note: string; candidates: CandidateView[] };
export type CenterView = { theme: string; runs: RunView[]; adopted: string | null };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);

export const CHECK_LABEL: Record<string, string> = {
  "not-blank": "밋밋하지 않음", exposure: "노출", sharpness: "선명도", "centre-calm": "가운데 비움(주사위 자리)", palette: "방향 색 일치", upscale: "확대 정도",
  coverage: "오브젝트 크기 비율", "key-clean": "배경색 잔여", margin: "투명 여백", "single-object": "조각 수", "soft-edge": "가장자리", "low-contrast": "대비 완만", seamless: "이어 붙임", "style-match": "시안과 색 일치",
  "frame-drift": "동작 프레임 흔들림", "frame-size": "동작 프레임 크기", "loop-seam": "동작 반복 이음새",
};

export const VIEWPORT_LABEL: Record<string, string> = { pc: "PC", phone: "폰 세로", "phone-landscape": "폰 가로" };

function renderOf(v: unknown): RenderView | null {
  if (!isObj(v) || typeof v.ok !== "boolean") return null;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  const vps = (Array.isArray(v.viewports) ? v.viewports : []).filter(isObj).map((p) => ({ name: str(p.name), ok: p.ok === true, overflow: p.overflow === true, errors: num(p.errors) }));
  return { ok: v.ok, software: v.software === true, errors: num(v.errors), textureMB: n(v.textureMB), drawCalls: n(v.drawCalls), viewports: vps };
}

export function viewOfRuns(raw: unknown): CenterView | null {
  if (!isObj(raw) || raw.format !== "yachtlab-art-runs/1" || typeof raw.theme !== "string" || !Array.isArray(raw.runs)) return null;
  const runs: RunView[] = [];
  for (const r of raw.runs) {
    if (!isObj(r) || typeof r.id !== "string") continue;
    const dirs = new Map<string, { name: string; summary: string; palette: string[] }>();
    for (const d of Array.isArray(r.directions) ? r.directions : []) if (isObj(d) && typeof d.id === "string") dirs.set(d.id, { name: str(d.name, d.id), summary: str(d.summary), palette: Array.isArray(d.palette) ? d.palette.filter((c): c is string => typeof c === "string") : [] });
    const cands: CandidateView[] = [];
    for (const c of Array.isArray(r.candidates) ? r.candidates : []) {
      if (!isObj(c) || typeof c.pack !== "string") continue;
      const d = dirs.get(str(c.direction)) ?? { name: str(c.direction), summary: "", palette: [] };
      const checks: CheckView[] = (Array.isArray(c.checks) ? c.checks : []).filter(isObj).map((k) => ({ id: str(k.id), pass: k.pass === true, value: typeof k.value === "number" || typeof k.value === "string" ? k.value : "", score: num(k.score, k.pass === true ? 1 : 0) }));
      const j = isObj(c.judge) ? { score: num(c.judge.score), notes: str(c.judge.notes) } : null;
      cands.push({
        pack: c.pack, direction: str(c.direction), directionName: d.name, directionSummary: d.summary, palette: d.palette, score: num(c.score), consistency: num(c.consistency), judge: j,
        failed: checks.filter((k) => !k.pass), textureMB: num(c.textureMB), mb: Math.round((num(c.bytes) / 1048576) * 10) / 10, usd: num(c.usd),
        status: c.status === "adopted" || c.status === "pruned" ? c.status : "candidate", render: renderOf(c.render),
      });
    }
    const counts = isObj(r.counts) ? r.counts : {};
    const prov = isObj(r.provider) ? r.provider : {};
    runs.push({ id: r.id, at: str(r.at), provider: [str(prov.concept), str(prov.assets)].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" → "), images: num(counts.generated), retries: num(counts.retries), failedCalls: num(counts.failed), neurons: num(r.neurons), usd: num(r.usd), note: str(r.note), candidates: cands });
  }
  runs.sort((a, b) => b.at.localeCompare(a.at));
  const adopted = isObj(raw.adopted) && typeof raw.adopted.pack === "string" ? raw.adopted.pack : null;
  return { theme: raw.theme, runs, adopted };
}

/** The text the OWNER pastes to ask for adoption of a candidate. */
export const adoptText = (theme: string, pack: string) => `아트 팩 채택: ${theme} ${pack}`;
