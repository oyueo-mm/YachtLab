import { test } from "@playwright/test";
import { screenClass } from "../ui/layout/rules";
import { VIEWPORTS, MODES } from "../ui/layout/scenarios";
import { assertScenario, measureScenario } from "../ui/layout/run";
import { visualCompare } from "../ui/layout/visual";

/**
 * VISUAL-QA-1 full matrix: every viewport × mode, with the quick-bar popup open and, for the long-name variant, nicknames at the
 * 12-grapheme limit. Same measuring, same rules, same known-issues ratchet as tests/ui/visual-qa*.spec.ts — only wider.
 * Evidence (screenshot + metrics JSON of every state) is attached to every scenario, not only to failures.
 *
 * VQA_MODES / VQA_VIEWPORTS / VQA_CLASSES (comma lists of modes, viewport names, screen classes; default all) select a slice;
 * scripts/ci/visual-qa-plan.mjs picks it from the changed paths.
 */
const wantMode = new Set((process.env.VQA_MODES ?? "").split(",").filter(Boolean));
const wantVp = new Set((process.env.VQA_VIEWPORTS ?? "").split(",").filter(Boolean));
const wantClass = new Set((process.env.VQA_CLASSES ?? "").split(",").filter(Boolean));
const selected = <T extends { name?: string; mode?: string; w?: number; h?: number }>(x: T, set: Set<string>, key: "name" | "mode") =>
  set.size === 0 || set.has(x[key] as string);
const inClass = (v: { w: number; h: number }) => wantClass.size === 0 || wantClass.has(screenClass(v.w, v.h));

for (const m of MODES)
  if (selected(m, wantMode, "mode"))
    for (const vp of VIEWPORTS)
      if (selected(vp, wantVp, "name") && inClass(vp))
        test(`${m.mode} ${vp.name}`, async ({ browser }, testInfo) => {
          test.setTimeout(m.online ? 150_000 : 90_000);
          // a game with a fixed first roll is not needed for layout; the dice canvas is masked in the screenshot comparison
          const r = await measureScenario(browser, m.mode, vp, testInfo, { popup: m.online && m.mode !== "spectate", keep: true, visual: m.online ? undefined : visualCompare(testInfo) });
          await assertScenario(r, testInfo);
        });

/** Nicknames at the length limit: wrapping or clipped names on the seat chips and the score headers. */
const LONG = ["solo-ai", "local-4", "online-1v1"] as const;
const LONG_SIZES = ["phone-320x568", "s21-360x800", "phone-390x844", "land-844x390", "desktop-1440x900"];
for (const mode of LONG)
  if (selected({ mode }, wantMode, "mode"))
    for (const vp of VIEWPORTS.filter((v) => LONG_SIZES.includes(v.name)))
      if (selected(vp, wantVp, "name") && inClass(vp))
        test(`${mode}+long ${vp.name}`, async ({ browser }, testInfo) => {
          test.setTimeout(150_000);
          const r = await measureScenario(browser, mode, vp, testInfo, { keep: true, longNames: true });
          await assertScenario({ ...r, mode: `${mode}+long` as typeof r.mode }, testInfo);
        });
