/**
 * ART-PIPELINE-1: optional second opinion from a vision model on a contact sheet of the candidate. Off by default (limits.judge.enabled): it needs an
 * ANTHROPIC_API_KEY, which is a paid API, so it is only used after the OWNER approves the spending. It looks for defects (deformed shapes, stray text,
 * a busy centre, a style mismatch between assets), never for taste.
 */
export type JudgeResult = { score: number; notes: string };
type Fetch = typeof fetch;

export const RUBRIC = `You review a contact sheet of game art assets for one candidate theme (a board background and the objects, creatures and overlays that go with it).
Check only for defects, not for taste: deformed or unreadable shapes, stray text or letters, leftover background colour around cut-out objects, assets that do not share one consistent style and colour palette, a busy or bright centre of the background (dice land there), obviously mismatched scale.
Answer with JSON only: {"score": <0-10 integer, 10 = no defects>, "notes": "<one or two short sentences in Korean naming the worst defect, or 'no defects'>"}`;

export async function judgeSheet(png: Uint8Array, model: string, f: Fetch = fetch): Promise<JudgeResult> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set.");
  const base = (process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com").replace(/\/$/, "");
  const res = await f(`${base}/v1/messages`, {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 300, messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: Buffer.from(png).toString("base64") } }, { type: "text", text: RUBRIC }] }] }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`judge ${res.status}: ${text.slice(0, 160).replace(key, "***")}`);
  const j = JSON.parse(text) as { content?: { type: string; text?: string }[] };
  const out = j.content?.find((c) => c.type === "text")?.text ?? "";
  const m = out.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("judge answer has no JSON.");
  const p = JSON.parse(m[0]) as { score?: unknown; notes?: unknown };
  const score = typeof p.score === "number" ? Math.max(0, Math.min(10, p.score)) : NaN;
  if (!Number.isFinite(score)) throw new Error("judge answer has no score.");
  return { score, notes: typeof p.notes === "string" ? p.notes.slice(0, 200) : "" };
}
