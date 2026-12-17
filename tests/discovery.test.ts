import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM module
import * as d from "../scripts/discovery/discover.mjs";

const opps = () => structuredClone(d.loadOpportunities());
const first = (data: { opportunities: Record<string, any>[] }, id: string) => data.opportunities.find((o) => o.id === id)!;
const problems = (data: unknown) => d.validate(data, { experimentIds: new Set(["X10"]), taskIds: null }).join("\n");

describe("discovery registers", () => {
  it("ship valid opportunity and assumption registers", () => {
    expect(d.validate(d.loadOpportunities())).toEqual([]);
    expect(d.validateAssumptions(d.loadAssumptions())).toEqual([]);
  });

  it("cover every lens in the sweep log with a known method, so a lens is never silently skipped", () => {
    const lenses = new Set(d.LENSES);
    for (const s of d.loadOpportunities().sweeps) expect(lenses.has(s.lens)).toBe(true);
    expect(d.LENSES).toHaveLength(9);
  });

  it("has an experiment-linked item only when the experiment exists", () => {
    const x = opps();
    first(x, "O-004").links = { experiment: "X999" };
    expect(problems(x)).toContain("links.experiment X999");
  });
});

describe("discovery rules", () => {
  it("demands openable references for trusted evidence and unknowns below grade A", () => {
    const x = opps();
    const o = first(x, "O-004");
    o.evidence = { grade: "B", refs: ["trust me"], unknowns: [] };
    const bad = problems(x);
    expect(bad).toContain("O-004: grade B needs openable refs");
    expect(bad).toContain("O-004: evidence below A must list unknowns");
  });

  it("gates anything irreversible, paid or touching personal data", () => {
    const x = opps();
    const o = first(x, "O-004");
    o.reversible = false;
    o.cost = { cash: "30000", hours: "1" };
    o.touches_personal_data = true;
    const bad = problems(x);
    expect(bad).toContain("irreversible work needs a gate");
    expect(bad).toContain("non-zero cost needs gate owner-cost");
    expect(bad).toContain("personal data needs gate owner-privacy");
  });

  it("makes rejected ideas leave a learning, shipped ones a measured result, and open ones a review date", () => {
    const x = opps();
    const a = first(x, "O-004");
    a.status = "rejected";
    const b = first(x, "O-007");
    b.status = "shipped";
    const c = first(x, "O-008");
    delete c.review_by;
    const bad = problems(x);
    expect(bad).toContain("O-004: rejected needs outcome.learning");
    expect(bad).toContain("O-007: shipped needs outcome.result");
    expect(bad).toContain("O-008: open item needs review_by");
  });

  it("refuses a result written before the item ended", () => {
    const x = opps();
    first(x, "O-004").outcome = { result: "worked" };
    expect(problems(x)).toContain("outcome is written only after the item ends");
  });

  it("requires a novelty check on every item", () => {
    const x = opps();
    delete first(x, "O-004").novelty;
    expect(problems(x)).toContain("novelty must be one of");
  });

  it("only lets an OWNER decision be challenged, never acted on, and demands a falsifier", () => {
    const a = structuredClone(d.loadAssumptions());
    a.assumptions[0].owner_decision = true;
    a.assumptions[0].action = "replace";
    a.assumptions[1].falsifier = "";
    const bad = d.validateAssumptions(a).join("\n");
    expect(bad).toContain("A-001: an OWNER decision may only be challenged");
    expect(bad).toContain("A-002: falsifier missing");
  });
});

describe("ranking and cadence", () => {
  it("uses the same score formula as the experiment register", () => {
    expect(d.score({ value: 4, confidence: 2, effort: 4, risk: 2, measurability: 3 })).toBe(4);
    expect(d.score({ value: 3, confidence: 5, effort: 1, risk: 1, measurability: 4 })).toBe(30);
  });

  it("puts only ungated, reversible, free, low-risk items in the autonomous list", () => {
    const r = d.rank(d.loadOpportunities());
    for (const o of r.autonomous) {
      expect(o.gate).toBe("none");
      expect(o.reversible).toBe(true);
      expect(o.cost.cash).toBe("0");
      expect(o.scores.risk).toBeLessThanOrEqual(2);
    }
    expect(r.owner.some((o: { id: string }) => o.id === "O-003")).toBe(true); // personal data gate
    expect(r.owner.some((o: { id: string }) => o.id === "O-002")).toBe(true); // irreversible
  });

  it("calls a lens stale once it passes its cadence and a never-swept lens stale too", () => {
    const data = { sweeps: [{ lens: "tech-tools", date: "2026-12-01", method: "x" }], opportunities: [] };
    const at = (iso: string) => Object.fromEntries(d.lensStatus(data, new Date(iso)).map((l: { lens: string; stale: boolean }) => [l.lens, l.stale]));
    expect(at("2026-12-15")["tech-tools"]).toBe(false); // 14 days, cadence 21
    expect(at("2026-12-30")["tech-tools"]).toBe(true); // 29 days
    expect(at("2026-12-15")["monetization"]).toBe(true); // never swept
    expect(d.lensStatus(data, new Date("2026-12-15"))[0].age).toBeNull(); // never-swept lenses sort first
  });

  it("reports activity counts and refuses to call them value", () => {
    const r = d.report(d.loadOpportunities(), new Date("2026-12-17"));
    expect(r.total).toBe(d.loadOpportunities().opportunities.length);
    expect(r.shipped).toBe(0);
    expect(r.note).toContain("실측");
    expect((Object.values(r.byNovelty) as number[]).reduce((a, b) => a + b, 0)).toBe(r.total);
  });

  it("lists items past their review date", () => {
    const s = d.stale(d.loadOpportunities(), d.loadAssumptions(), new Date("2027-02-01"));
    expect(s.opportunities).toContain("O-001");
    expect(s.assumptions).toContain("A-001");
  });
});

describe("probes", () => {
  const repo = () => {
    const root = mkdtempSync(join(tmpdir(), "disc-"));
    mkdirSync(join(root, "src"), { recursive: true });
    mkdirSync(join(root, "docs"), { recursive: true });
    return root;
  };

  it("separates capabilities nobody has looked at from ones that were considered and deferred", () => {
    const root = repo();
    writeFileSync(join(root, "docs", "NOTE.md"), "웹 푸시는 다음 범위에서 본다");
    const g = Object.fromEntries(d.gaps(root).map((x: { id: string }) => [x.id, x]));
    expect(g["re-engagement-push"].state).toBe("no-trace");
    expect(g["re-engagement-push"].unexplored).toBe(false); // documented as deferred
    expect(g["error-monitoring"].unexplored).toBe(true); // no code, no docs
  });

  it("finds an existing implementation so it is not reported as a gap", () => {
    const root = repo();
    for (const n of ["a", "b", "c"]) writeFileSync(join(root, "src", `${n}.ts`), "navigator.serviceWorker; pushManager.subscribe");
    const g = Object.fromEntries(d.gaps(root).map((x: { id: string }) => [x.id, x]));
    expect(g["re-engagement-push"].state).toBe("present");
  });

  it("novelty requires every term by default and any term on request", () => {
    const root = repo();
    writeFileSync(join(root, "docs", "a.md"), "web push alpha");
    writeFileSync(join(root, "docs", "b.md"), "web beta");
    expect(d.novelty(["web", "push"], { root }).hits.map((h: { file: string }) => h.file)).toEqual([join("docs", "a.md")]);
    expect(d.novelty(["push", "beta"], { root, any: true }).total).toBe(2);
    expect(d.novelty(["telegram"], { root }).verdict).toBe("new");
  });

  it("splits audit findings into production and development-only", () => {
    const all = { vulnerabilities: { vite: { severity: "critical", isDirect: true, via: [{ url: "https://github.com/advisories/x" }] }, ws: { severity: "high", isDirect: false, via: ["miniflare"] } } };
    const prod = { vulnerabilities: {} };
    const s = d.auditSummary(all, prod);
    expect(s.production).toBe(0);
    expect(s.worst).toBe("critical");
    expect(s.vulns[0].name).toBe("vite");
    expect(s.vulns.every((v: { inProduction: boolean }) => v.inProduction === false)).toBe(true);
  });

  it("classifies task records into buckets once and states that it is a heuristic", () => {
    const root = repo();
    const dir = join(root, "tasks");
    mkdirSync(dir);
    const rec = (id: string, goal: string, status = "in_progress", updated_at = "2026-12-15T00:00:00Z") => writeFileSync(join(dir, `${id}.json`), JSON.stringify({ id, track: id, goal, status, updated_at }));
    rec("SEO-X", "SEO 유입 늘리기");
    rec("ART-Y", "보드판 아트");
    rec("OLD-Z", "보드판 아트", "done", "2026-11-01T00:00:00Z");
    const all = d.allocation(dir);
    expect(all.total).toBe(3);
    expect(all.buckets.acquisition.all).toBe(1);
    expect(all.buckets.cosmetics.all).toBe(2);
    expect(all.buckets.cosmetics.open).toBe(1);
    expect(d.allocation(dir, "2026-12-01").total).toBe(2);
    expect(all.note).toContain("추정");
  });
});
