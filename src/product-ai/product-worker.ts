import type { Decision } from "../ai";
import { analyzeProductOpening, analyzeProductSituation } from "../review/product-analysis";
import type { Assessment, OpeningAssessment, ReviewInput, ReviewResults } from "../review/model";
import type { Game } from "../engine";
import { winDPv5Decision } from "../research-v5/apex";
import { productV5 } from "./models";
import { initialize, type InitPhase, type Runtime } from "./runtime";
import { analyzeMulti } from "../review/multi/analyze";
import type { MultiReport, MultiReviewMatch } from "../review/multi/model";
import { tr } from "../i18n/tm";

export type Request =
  | { id: number; type: "decide"; position: Game }
  | ({ id: number; type: "review" } & ReviewInput)
  | { id: number; type: "reviewMulti"; match: MultiReviewMatch }
  | { id: number; type: "cancel" };
export type Response =
  | { id: number; phase: InitPhase }
  | { id: number; completed: number }
  | ({ id: number } & ReviewResults)
  | { id: number; multi: MultiReport }
  | { id: number; decision: Decision; diagnostics: Runtime["diagnostics"] }
  | { id: number; error: string };

const send = (response: Response) => self.postMessage(response);
const reviewJobs = new Map<number, AbortController>();

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  if (data.type === "cancel") {
    reviewJobs.get(data.id)?.abort();
    return;
  }
  const review = data.type === "review" || data.type === "reviewMulti" ? new AbortController() : null;
  if (review) reviewJobs.set(data.id, review);
  try {
    const { config, diagnostics } = await initialize((phase) => send({ id: data.id, phase }));
    if (data.type === "reviewMulti") {
      // Exact N-seat review on the bank this worker already holds (MULTI-REVIEW-2). Cancelling stops between decisions.
      const bank = { get: (mask: number, upper: number) => config.bank.get(mask, upper) };
      const multi = await analyzeMulti(data.match, bank, async (completed) => {
        if (review!.signal.aborted) throw new DOMException("aborted", "AbortError");
        send({ id: data.id, completed });
        if (completed % 16 === 0) await new Promise<void>((resume) => setTimeout(resume, 0));
      }).catch((error) => { if (error instanceof DOMException && error.name === "AbortError") return undefined; throw error; });
      if (multi && !review!.signal.aborted) send({ id: data.id, multi });
      return;
    }
    if (data.type === "review") {
      const positions = data.unpairedFirstRolls ?? [];
      const total = data.steps.length + positions.length;
      if (!total || total > 72) throw Error(tr("분석할 수 있는 1:1 기보가 필요해요."));
      const values: Assessment[] = [];
      for (const situation of data.steps) {
        if (review!.signal.aborted) return;
        values.push(analyzeProductSituation(situation, values.length, config));
        send({ id: data.id, completed: values.length });
        await new Promise<void>((resume) => setTimeout(resume, 0));
      }
      const openings: OpeningAssessment[] = [];
      for (const position of positions) {
        if (review!.signal.aborted) return;
        openings.push(analyzeProductOpening(position, config));
        send({ id: data.id, completed: values.length + openings.length });
        await new Promise<void>((resume) => setTimeout(resume, 0));
      }
      if (!review!.signal.aborted) send({ id: data.id, values, openings });
      return;
    }
    const result = winDPv5Decision(data.position, config);
    // Keep analysis banks and additional research diagnostics inside the worker.
    const base = { value: result.value, candidates: result.candidates, note: result.note, execution: productV5 };
    const decision: Decision = result.type === "score" ? { ...base, type: "score", category: result.category } :
      { ...base, type: "reroll", ids: result.ids };
    send({ id: data.id, decision, diagnostics });
  } catch (error) {
    send({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  } finally {
    reviewJobs.delete(data.id);
  }
};
