import { expect, test } from "@playwright/test";
import { attachEvidence } from "./layout/measure";
import { formatViolations } from "./layout/rules";
import { assertScenario, measureScenario, rotationViolations } from "./layout/run";
import { openScenario, VIEWPORTS } from "./layout/scenarios";

/**
 * VISUAL-QA-1 — layout quality (online 1:1 against the room server), the part that runs in every full CI run (D-855~, docs/operations/UI-QUALITY-POLICY.md).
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

for (const vp of core)
  test(`레이아웃 online-1v1 ${vp.name}`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "뷰포트별 브라우저 컨텍스트를 직접 만든다");
    test.setTimeout(120_000);
    await assertScenario(await measureScenario(browser, "online-1v1", vp, testInfo), testInfo);
  });

/** Rotation: the dice canvas must have its tray's size in both orientations and when it comes back. */
test("회전 후 캔버스 크기 online-1v1", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "뷰포트별 브라우저 컨텍스트를 직접 만든다");
  test.setTimeout(120_000);
  const vp = VIEWPORTS.find((v) => v.name === "phone-390x844")!;
  const s = await openScenario(browser, "online-1v1", vp);
  try {
    await s.myIdle();
    const rounds = await rotationViolations(s.page, { w: vp.w, h: vp.h });
    const bad = rounds.flatMap((r) => r.violations.map((v) => `[${r.at}] ${formatViolations([v])}`));
    if (bad.length) await attachEvidence(s.page, testInfo, "rotation-online-1v1", rounds[rounds.length - 1].snapshot, rounds.flatMap((r) => r.violations));
    expect(bad, bad.join("\n")).toEqual([]);
    const [first, , again] = rounds;
    expect(Math.abs((again.snapshot.board?.tray?.h ?? 0) - (first.snapshot.board?.tray?.h ?? 0)), "tray height after the round trip").toBeLessThanOrEqual(2);
  } finally {
    await s.close();
  }
});
