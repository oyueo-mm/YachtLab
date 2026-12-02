import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script
import { collect, summarize } from "../scripts/visual-qa/report.mjs";
// @ts-expect-error plain .mjs script
import { merge } from "../scripts/visual-qa/known-issues.mjs";
// @ts-expect-error plain .mjs script
import { impact } from "../scripts/ci/impact.mjs";
// @ts-expect-error plain .mjs script
import { CLASSES, MODES, plan } from "../scripts/ci/visual-qa-plan.mjs";

describe("visual-qa-plan (VISUAL-QA-1): which part of the full layout matrix a change needs", () => {
  it("docs, server and unrelated code need nothing beyond the core checks", () => {
    expect(plan(["docs/context/STATUS.md", "worker/src/limits.ts", "src/economy/shop.ts", "tests/economy.test.ts"]).scope).toBe("none");
  });

  it("shared layout CSS and the layout tests themselves run the full matrix", () => {
    expect(plan(["src/styles.css"]).scope).toBe("full");
    expect(plan(["src/ui/layout-base.css", "docs/x.md"]).scope).toBe("full");
    expect(plan(["tests/ui/layout/rules.ts"]).scope).toBe("full");
    expect(plan(["scripts/ci/visual-qa-plan.mjs"]).scope).toBe("full");
  });

  it("an online board change runs the online modes at every screen class, not the offline ones", () => {
    const r = plan(["src/online.css"]);
    expect(r.scope).toBe("slice");
    expect(r.modes).toEqual(["online-1v1", "online-3p", "online-4p", "spectate"]);
    expect(r.classes).toEqual(CLASSES);
  });

  it("portrait CSS runs every mode on phone portrait only; landscape CSS on landscape and tablets", () => {
    expect(plan(["src/ui/portrait.css"])).toMatchObject({ scope: "slice", modes: MODES, classes: ["phone-portrait"] });
    expect(plan(["src/ui/landscape-sheet.css"]).classes).toEqual(["phone-landscape", "tablet"]);
  });

  it("several changes combine their slices", () => {
    const r = plan(["src/social/quick-bar.css", "src/play/solo.css"]);
    expect(r.modes).toEqual(["solo-ai", "local-2", "local-4", "online-1v1", "online-3p", "online-4p"]);
  });

  it("an unknown stylesheet gets a smoke slice; an unknown code file nothing", () => {
    expect(plan(["src/brand-new-panel.css"])).toMatchObject({ scope: "slice", modes: ["solo-ai", "online-1v1"], classes: ["phone-portrait", "desktop"] });
    expect(plan(["src/brand-new-panel.tsx"]).scope).toBe("none");
  });

  it("an empty or unreadable change list is the full matrix (fail towards checking)", () => {
    expect(plan([]).scope).toBe("full");
  });

  it("a full-matrix path wins over slices", () => {
    expect(plan(["src/online.css", "src/styles.css"]).scope).toBe("full");
  });
});

describe("visual-qa report", () => {
  const report = {
    suites: [
      { title: "matrix.spec.ts", specs: [], suites: [] },
      {
        title: "matrix.spec.ts",
        specs: [
          { title: "online-1v1 phone-390x844", tests: [{ status: "expected", annotations: [{ type: "known-layout-issue", description: "tray-share (owner: MOBILE-REGRESSION-2)" }, { type: "layout-warning", description: '[myIdle] touch-size: "홈으로" (header) is 38×44 px; 44 is the target' }], results: [{ status: "passed" }] }] },
          { title: "solo-ai phone-320x568", tests: [{ status: "unexpected", annotations: [], results: [{ status: "failed", error: { message: "new layout violations in solo-ai|phone-320x568:\n[myIdle] ✘ overflow-x: the page scrolls sideways by 12 px" } }] }] },
        ],
      },
    ],
  };
  it("counts, lists failures with the reason, and groups known defects by rule and owner", () => {
    const md = summarize(collect(report));
    expect(md).toContain("Scenarios: **2** · failed: **1**");
    expect(md).toContain("overflow-x: the page scrolls sideways by 12 px");
    expect(md).toContain("| tray-share (owner: MOBILE-REGRESSION-2) | 1 |");
    expect(md).toContain("Layout warnings");
  });
});

describe("known-issues ratchet script", () => {
  const known = { owners: { "tray-share": "MOBILE-REGRESSION-2" }, scenarios: { "online-1v1|phone-390x844": ["tray-share"] } };
  it("removing a fixed rule works and drops the unused owner", () => {
    const r = merge(known, [{ key: "online-1v1|phone-390x844", rules: [] }]);
    expect(r.next.scenarios).toEqual({});
    expect(r.next.owners).toEqual({});
    expect(r.removed).toEqual(["online-1v1|phone-390x844: -tray-share"]);
  });
  it("adding a rule needs --allow-add and an owner", () => {
    expect(() => merge(known, [{ key: "solo-ai|phone-390x844", rules: ["overflow-x"] }])).toThrow(/may only shrink/);
    expect(() => merge(known, [{ key: "solo-ai|phone-390x844", rules: ["overflow-x"] }], { allowAdd: true })).toThrow(/no owner/);
    const r = merge(known, [{ key: "solo-ai|phone-390x844", rules: ["overflow-x"] }], { allowAdd: true, owners: { "overflow-x": "S21" } });
    expect(r.next.scenarios["solo-ai|phone-390x844"]).toEqual(["overflow-x"]);
  });
});

describe("impact.mjs knows the layout checks", () => {
  it("a change to the layout library runs the layout specs in a draft's fast lane", () => {
    const specs = ["solo.spec.ts", "visual-qa.spec.ts", "visual-qa-online.spec.ts", "chat.spec.ts"];
    const r = impact(["tests/ui/layout/rules.ts"], specs);
    expect([...r.quick].sort()).toEqual(expect.arrayContaining(["visual-qa-online.spec.ts", "visual-qa.spec.ts"]));
  });
  it("an online board change includes the online layout spec", () => {
    const specs = ["online.spec.ts", "visual-qa.spec.ts", "visual-qa-online.spec.ts"];
    expect([...impact(["src/play/OnlineGame.tsx"], specs).quick]).toContain("visual-qa-online.spec.ts");
  });
});
