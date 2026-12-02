import { expect, test } from "@playwright/test";
import { collectLayout, attachEvidence } from "./layout/measure";
import { judge, KNOWN, scenarioKey } from "./layout/known";
import { budgetFor, evaluateLayout, formatViolations } from "./layout/rules";
import { assertScenario, measureScenario, rotationViolations, settle } from "./layout/run";
import { openScenario, VIEWPORTS, type Mode } from "./layout/scenarios";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { returningVisitorState } from "./visitor";

/**
 * VISUAL-QA-1 — layout quality (offline modes), the part that runs in every full CI run (D-855~, docs/operations/UI-QUALITY-POLICY.md).
 *
 * A passing functional test says the button works; these say the screen is usable: nothing cut off or covered, no sideways scroll, the
 * dice tray got its share of the board, no empty hole, labels on one line, the layout holds still when only the turn changes, the
 * canvas follows a rotation. The measuring and the rules are in tests/ui/layout/; the budgets (with the reason for each number) in
 * rules.ts. Known defects found on the first run are in layout/known-issues.json (a ratchet: it may only shrink).
 *
 * Only a handful of viewports run here. The full matrix (17 sizes × 7 modes, popups, long names) is a separate stage:
 * tests/visual-qa/matrix.spec.ts via .github/workflows/visual-qa-matrix.yml, chosen by scripts/ci/visual-qa-plan.mjs.
 */
const core = VIEWPORTS.filter((v) => v.tier === "core");
const CORE_MODES: { mode: Mode; only?: string[] }[] = [
  { mode: "solo-ai" },
  { mode: "local-4", only: ["phone-390x844", "desktop-1440x900"] },
];
for (const { mode, only } of CORE_MODES)
  for (const vp of core.filter((v) => !only || only.includes(v.name)))
    test(`레이아웃 ${mode} ${vp.name}`, async ({ browser }, testInfo) => {
      test.skip(testInfo.project.name === "mobile", "뷰포트별 브라우저 컨텍스트를 직접 만든다");
      test.setTimeout(60_000);
      await assertScenario(await measureScenario(browser, mode, vp, testInfo), testInfo);
    });

/** Top navigation on the pages a player opens first: nothing cut off or overlapping at any core size (S21 report). */
const PAGES = ["#home", "#play-setup", "#online", "#shop", "#profile"];
for (const vp of core)
  test(`상단 내비게이션 ${vp.name}`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "뷰포트별 브라우저 컨텍스트를 직접 만든다");
    const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: vp.w, height: vp.h }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: vp.mobile ? 2 : 1, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
    try {
      const page = await ctx.newPage();
      const rules = new Set<string>();
      const details: string[] = [];
      for (const hash of PAGES) {
        await page.goto(hash);
        await settle(page);
        const snapshot = await collectLayout(page, { boardless: true });
        const vs = evaluateLayout(snapshot, budgetFor(vp.w, vp.h)).filter((v) => v.severity === "fail" && /^(header|overflow)/.test(v.rule));
        for (const v of vs) { rules.add(v.rule); details.push(`${hash} ${formatViolations([v])}`); }
        if (vs.length) await attachEvidence(page, testInfo, `nav-${vp.name}-${hash.slice(1)}`, snapshot, vs);
      }
      const key = scenarioKey("nav", vp.name);
      const j = judge(rules, KNOWN.scenarios[key]);
      if (process.env.VQA_RECORD_DIR) {
        await mkdir(process.env.VQA_RECORD_DIR, { recursive: true });
        await writeFile(join(process.env.VQA_RECORD_DIR, `${key.replace(/[^\w.-]+/g, "_")}.json`), JSON.stringify({ key, rules: [...rules].sort() }));
        return;
      }
      expect(j.unexpected, `navigation violations in ${key}:\n${details.join("\n")}`).toEqual([]);
      expect(j.stale, `known-issues.json lists rules that no longer fire in ${key}: delete them`).toEqual([]);
    } finally {
      await ctx.close();
    }
  });

/** Rotation: the dice canvas must have its tray's size in both orientations and when it comes back (no stale size, no sideways scroll). */
for (const mode of ["solo-ai"] as const)
  test(`회전 후 캔버스 크기 ${mode}`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "뷰포트별 브라우저 컨텍스트를 직접 만든다");
    test.setTimeout(120_000);
    const vp = VIEWPORTS.find((v) => v.name === "phone-390x844")!;
    const s = await openScenario(browser, mode, vp);
    try {
      await s.myIdle();
      const rounds = await rotationViolations(s.page, { w: vp.w, h: vp.h });
      const bad = rounds.flatMap((r) => r.violations.map((v) => `[${r.at}] ${formatViolations([v])}`));
      if (bad.length) await attachEvidence(s.page, testInfo, `rotation-${mode}`, rounds[rounds.length - 1].snapshot, rounds.flatMap((r) => r.violations));
      expect(bad, bad.join("\n")).toEqual([]);
      // coming back gives the first size again
      const [first, , again] = rounds;
      expect(Math.abs((again.snapshot.board?.tray?.h ?? 0) - (first.snapshot.board?.tray?.h ?? 0)), "tray height after the round trip").toBeLessThanOrEqual(2);
    } finally {
      await s.close();
    }
  });
