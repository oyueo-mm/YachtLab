import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Browser, type Page, type TestInfo } from "@playwright/test";
import { attachEvidence, collectLayout } from "./measure";
import { judge, KNOWN, ownerOf, scenarioKey } from "./known";
import { anchorsOf, budgetFor, canvasSyncViolations, evaluateLayout, formatViolations, turnShift, type LayoutSnapshot, type Violation } from "./rules";
import { openScenario, ScoreUnreachable, scoreReachable, type Mode, type Scenario, type Viewport } from "./scenarios";

export type StateName = "opponent" | "myIdle" | "myRolled" | "morePopup";
export type StateResult = { state: StateName; snapshot: LayoutSnapshot; violations: Violation[] };
export type ScenarioResult = { mode: Mode; viewport: string; states: StateResult[]; shift: Violation[]; rules: string[] };

/** Boards that scroll on a phone (3–4 players) need not keep the roll button on the first screen. */
const ROLL_ON_FIRST_SCREEN: Record<Mode, boolean> = { "solo-ai": true, "local-2": true, "local-4": false, "online-1v1": true, "online-3p": false, "online-4p": false, spectate: false };

const UNREACHABLE: Violation = { rule: "score-unreachable", severity: "fail", message: "after the first roll nothing on screen records a score (no quick picks, score cell or score-sheet button is visible)" };

export const settle = async (page: Page) => {
  await page.waitForTimeout(600);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
};

async function enter(s: Scenario, state: StateName) {
  if (state === "opponent") return s.opponent();
  if (state === "myIdle") return s.myIdle();
  if (state === "myRolled") return s.myRolled();
  const more = s.page.getByRole("button", { name: /^빠른 반응/ });
  if (!(await more.isVisible().catch(() => false))) return;
  await more.click();
  await expect(s.page.getByRole("dialog", { name: "빠른 반응", exact: true })).toBeVisible();
}

/** The turn sequence of a mode: the first state is compared with every later one for layout shifts. */
export function sequenceOf(mode: Mode, withPopup: boolean): StateName[] {
  const online = mode.startsWith("online");
  const base: StateName[] = mode === "spectate" ? ["myIdle"] : online ? ["opponent", "myIdle", "myRolled", "opponent"] : ["myIdle", "myRolled", "opponent", "myIdle"];
  return withPopup && online ? [...base, "morePopup"] : base;
}

export async function measureScenario(browser: Browser, mode: Mode, vp: Viewport, testInfo: TestInfo, opts: { popup?: boolean; keep?: boolean; longNames?: boolean; visual?: (page: Page, name: string) => Promise<void> } = {}): Promise<ScenarioResult> {
  const s = await openScenario(browser, mode, vp, { longNames: opts.longNames });
  const states: StateResult[] = [];
  let blocked = false;
  try {
    for (const state of sequenceOf(mode, opts.popup ?? false)) {
      await enter(s, state);
      await settle(s.page);
      const snapshot = await collectLayout(s.page);
      const violations = evaluateLayout(snapshot, budgetFor(vp.w, vp.h), { rollOnFirstScreen: ROLL_ON_FIRST_SCREEN[mode], judgeEmpty: state === "myRolled" || mode === "spectate" });
      if (state === "myRolled" && !(await scoreReachable(s.page))) violations.push(UNREACHABLE);
      states.push({ state, snapshot, violations });
      if (opts.keep || violations.some((v) => v.severity === "fail")) await attachEvidence(s.page, testInfo, `${mode}-${vp.name}-${states.length}-${state}`, snapshot, violations);
      if (opts.visual) await opts.visual(s.page, `${mode}-${vp.name}-${state}`);
      if (state === "morePopup") await s.page.keyboard.press("Escape");
    }
  } catch (error) {
    if (!(error instanceof ScoreUnreachable)) throw error;
    blocked = true; // the table cannot be played on from here: what was measured so far is the result
  } finally {
    await s.close();
  }
  // layout shift between the turn states: nothing may move when only the turn changes
  const shift: Violation[] = [];
  const turn = states.filter((x) => x.state !== "morePopup");
  const budget = budgetFor(vp.w, vp.h);
  for (let i = 1; i < turn.length; i++) {
    const r = turnShift(anchorsOf(turn[0].snapshot), anchorsOf(turn[i].snapshot));
    if (r.max > budget.turnShiftMax) shift.push({ rule: "turn-shift", severity: "fail", message: `layout moves by ${Math.round(r.max)} px between "${turn[0].state}" and "${turn[i].state}" (${r.worst}): ${r.detail.join("; ")}` });
  }
  const rules = new Set<string>();
  if (blocked) rules.add(UNREACHABLE.rule);
  for (const st of states) for (const v of st.violations) if (v.severity === "fail") rules.add(v.rule);
  for (const v of shift) rules.add(v.rule);
  return { mode, viewport: vp.name, states, shift, rules: [...rules].sort() };
}

/** Judge a result against known-issues.json (see known.ts) and record it for the report. */
export async function assertScenario(r: ScenarioResult, testInfo: TestInfo) {
  const key = scenarioKey(r.mode, r.viewport);
  const listed = KNOWN.scenarios[key];
  const j = judge(r.rules, listed);
  const warns = r.states.flatMap((x) => x.violations.filter((v) => v.severity === "warn").map((v) => `[${x.state}] ${v.rule}: ${v.message}`));
  for (const w of new Set(warns)) testInfo.annotations.push({ type: "layout-warning", description: w });
  for (const rule of j.known) testInfo.annotations.push({ type: "known-layout-issue", description: `${rule} (owner: ${ownerOf(rule)})` });
  if (process.env.VQA_VERBOSE) {
    const all = [...r.states.flatMap((x) => x.violations.map((v) => `[${x.state}] ${formatViolations([v])}`)), ...r.shift.map((v) => `[turn] ${formatViolations([v])}`)];
    console.log(`VQA ${key}\n  ${[...new Set(all)].join("\n  ") || "(clean)"}`);
  }
  // What fired is always written next to the results (CI uploads test-results/**/*.json as the run's evidence), because fonts and
  // rendering differ between machines: known-issues.json is recorded from a CI run (`known-issues.mjs <downloaded evidence>`), not
  // from a laptop. With VQA_RECORD_DIR the run only records and asserts nothing.
  const recordDir = process.env.VQA_RECORD_DIR ?? "test-results/vqa-records";
  await mkdir(recordDir, { recursive: true });
  await writeFile(join(recordDir, `${key.replace(/[^\w.-]+/g, "_")}.json`), JSON.stringify({ key, rules: r.rules }));
  console.log(`VQA-RECORD ${JSON.stringify({ key, rules: r.rules })}`); // readable from the job log too (artifact downloads can be blocked)
  if (process.env.VQA_RECORD_DIR) return;
  const detail = [...r.states.flatMap((x) => x.violations.filter((v) => v.severity === "fail" && j.unexpected.includes(v.rule)).map((v) => ({ state: x.state, v }))), ...r.shift.filter((v) => j.unexpected.includes(v.rule)).map((v) => ({ state: "turn", v }))]
    .map(({ state, v }) => `[${state}] ${formatViolations([v])}`)
    .join("\n");
  expect(j.unexpected, `new layout violations in ${key}:\n${detail}`).toEqual([]);
  expect(j.stale, `known-issues.json lists rules that no longer fire in ${key}: delete them (the fix landed, the rule is now a hard gate)`).toEqual([]);
}

/** Rotation: swap the viewport's width and height and back; the dice canvas must follow the tray each time. */
export async function rotationViolations(page: Page, portrait: { w: number; h: number }) {
  const out: { at: string; violations: Violation[]; snapshot: LayoutSnapshot }[] = [];
  for (const [at, w, h] of [["portrait", portrait.w, portrait.h], ["landscape", portrait.h, portrait.w], ["portrait again", portrait.w, portrait.h]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await settle(page);
    const snapshot = await collectLayout(page);
    out.push({ at, snapshot, violations: [...canvasSyncViolations(snapshot), ...evaluateLayout(snapshot, undefined, { rollOnFirstScreen: false }).filter((v) => v.severity === "fail" && (v.rule === "overflow-x" || v.rule === "header-clipped"))] });
  }
  return out;
}
