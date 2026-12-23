import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM scripts without types
import { classify, resolve, compare, modelMetrics, check } from "../scripts/harness/models.mjs";
// @ts-expect-error plain ESM scripts without types
import { loadPolicy } from "../scripts/harness/engine.mjs";
// @ts-expect-error plain ESM scripts without types
import { checkAll } from "../scripts/context/task-state.mjs";

/** D-1610 (OWNER 12-21): model-independent assignment. A new model must need ONE registry entry, not a code or rule change. */
const live = loadPolicy(); // the shipped registry: since OWNER 12-23 the 5.6 models are the defaults, 5.5 is the fallback
// The mechanics of a trial (scope, exposure share, rollback, promotion) are pinned on the trial-phase registry the system shipped with on 12-21: same registry, 5.6 as "trial".
const policy = (() => {
  const p = structuredClone(live), r = p.models.registry;
  Object.assign(r["claude-sonnet-5-6"], { status: "trial", rank: 2, since: "2026-12-21", trial: { classes: ["efficient"], maxRisk: "low", sharePct: 50, minTasks: 8 } });
  Object.assign(r["claude-opus-5-6"], { status: "trial", rank: 2, since: "2026-12-21", trial: { classes: ["deep"], maxRisk: "medium", sharePct: 50, minTasks: 8 } });
  return p;
})();
const clone = () => structuredClone(policy);

describe("capability classes, not model names", () => {
  it.each([
    [{ risk: "high", kind: "marketing" }, "deep"],
    [{ risk: "low", kind: "security" }, "deep"],
    [{ risk: "low", kind: "auth" }, "deep"],
    [{ risk: "low", kind: "economy" }, "deep"],
    [{ risk: "low", kind: "online-server" }, "deep"],
    [{ difficulty: "high", risk: "low", kind: "translation" }, "deep"],
    [{ risk: "low", kind: "translation" }, "efficient"],
    [{ risk: "low", kind: "marketing" }, "efficient"],
    [{ risk: "low", kind: "data-analysis" }, "efficient"],
    [{ risk: "low", kind: "repetitive" }, "efficient"],
    [{ risk: "low", kind: "log" }, "light"],
    [{ risk: "medium", kind: "translation" }, "standard"],
    [{ risk: "medium", difficulty: "medium", kind: "" }, "standard"],
  ])("%j → %s", (task, cls) => { expect(classify(task, policy).class).toBe(cls); });
  it("no rule or code names a model: every model id lives only in the registry", () => {
    const { registry, ...rest } = policy.models;
    const text = JSON.stringify(rest.selection) + JSON.stringify(rest.classes) + JSON.stringify(rest.evaluation);
    expect(text).not.toMatch(/claude-|opus|sonnet|haiku|fable/i);
    expect(Object.keys(registry).length).toBeGreaterThan(3);
  });
});

describe("resolve: default, limited trial, rollback", () => {
  it("high-risk work (security, auth, economy, online server) never lands on a trial model, whatever its id", () => {
    for (let i = 0; i < 300; i++) for (const kind of ["security", "auth", "economy", "online-server"]) {
      const r = resolve({ kind, risk: "high", taskId: `T${i}` }, policy);
      expect(r.trial).toBe(false); expect(r.class).toBe("deep"); expect(r.model).toBe("claude-opus-5-5");
    }
  });
  it("the trial reaches only the configured share of eligible tasks (deterministic per task id) and never other classes", () => {
    const half = clone(); half.models.registry["claude-sonnet-5-6"].trial.sharePct = 50; // the shipped registry uses 100 since OWNER 12-23; the share mechanic is pinned at 50
    let trials = 0; const N = 400;
    for (let i = 0; i < N; i++) { const r = resolve({ kind: "translation", risk: "low", taskId: `X${i}` }, half); if (r.trial) { trials++; expect(r.model).toBe("claude-sonnet-5-6"); } else expect(r.model).toBe("claude-sonnet-5-5"); }
    expect(trials / N).toBeGreaterThan(0.35); expect(trials / N).toBeLessThan(0.65);
    expect(resolve({ kind: "translation", risk: "low", taskId: "X1" }, half)).toEqual(resolve({ kind: "translation", risk: "low", taskId: "X1" }, half));
    for (let i = 0; i < 100; i++) expect(resolve({ risk: "medium", taskId: `S${i}`, kind: "feature" }, policy).class).toBe("standard");
  });
  it("OWNER 12-23: 5.6 is the default of every class it serves, also for high-risk work; 5.5 is only the fallback", () => {
    expect(check(live)).toEqual([]);
    for (let i = 0; i < 100; i++) {
      expect(resolve({ risk: "medium", kind: "feature", taskId: `G${i}` }, live)).toMatchObject({ class: "standard", model: "claude-sonnet-5-6", trial: false, fallback: "claude-sonnet-5-5", effort: "medium" });
      expect(resolve({ risk: "low", kind: "translation", taskId: `E${i}` }, live)).toMatchObject({ class: "efficient", model: "claude-sonnet-5-6", trial: false, effort: "low" });
      for (const kind of ["security", "auth", "economy", "online-server", "login", "wallet", "보안"]) expect(resolve({ risk: "medium", difficulty: "high", kind, taskId: `H${i}` }, live)).toMatchObject({ class: "deep", model: "claude-opus-5-6", trial: false, fallback: "claude-opus-5-5", effort: "high" });
      expect(resolve({ risk: "high", taskId: `R${i}` }, live)).toMatchObject({ model: "claude-opus-5-6", trial: false });
    }
    expect(resolve({ risk: "medium", kind: "feature" }, live).model).toBe("claude-sonnet-5-6"); // no task id needed any more
    expect(resolve({ kind: "log", risk: "low" }, live).model).toBe("claude-haiku-5-5");
    expect(live.models.registry["claude-opus-5-6"].note).toContain("OWNER");
  });
  it("a still-unproven NEW model keeps the high-risk exclusion: the rule stays for future releases", () => {
    const f = structuredClone(live), r = f.models.registry;
    r["claude-opus-6-0"] = { family: "opus", classes: ["deep"], status: "trial", rank: 3, fallback: "claude-opus-5-6", since: "2027-03-01", sources: ["https://a.example/models", "https://a.example/notes"], trial: { classes: ["deep"], maxRisk: "medium", sharePct: 100, minTasks: 8 } };
    expect(check(f)).toEqual([]);
    for (let i = 0; i < 100; i++) {
      expect(resolve({ risk: "medium", difficulty: "high", kind: "ui-design", taskId: `F${i}` }, f)).toMatchObject({ model: "claude-opus-6-0", trial: true });
      for (const kind of ["security", "login", "economy", "online-server"]) expect(resolve({ risk: "low", kind, taskId: `F${i}` }, f)).toMatchObject({ model: "claude-opus-5-6", trial: false });
    }
  });
  it("a promoted default is still monitored against its fallback: compare can say rollback, and never claims a measured promotion", () => {
    const rec = (model: string, i: number, o: Record<string, any>) => ({ id: `${model}-${i}`, status: "done", model_assignment: { tier: "standard", model, effort: "medium", rationale: "r", verified: "confirmed", ...o } });
    const out = (v: number) => ({ outcome: { verify_failures: v, rework_rounds: 0, minutes: 20 } });
    expect(compare([], "claude-sonnet-5-6", undefined, live).verdict).toBe("insufficient-data");
    expect(compare([], "claude-sonnet-5-6", undefined, live).why).toContain("OWNER 결정");
    expect(compare([], "claude-sonnet-5-5", undefined, live).verdict).toBe("continue-default");
    const base = Array.from({ length: 10 }, (_, i) => rec("claude-sonnet-5-5", i, out(0)));
    const bad = Array.from({ length: 5 }, (_, i) => rec("claude-sonnet-5-6", i, out(2)));
    expect(compare([...base, ...bad], "claude-sonnet-5-6", undefined, live).verdict).toBe("rollback");
    const good = Array.from({ length: 8 }, (_, i) => rec("claude-sonnet-5-6", i, out(0)));
    expect(compare([...base, ...good], "claude-sonnet-5-6", undefined, live).verdict).toBe("continue-default");
  });
  it("a task without an id stays on the default model", () => { const r = resolve({ kind: "translation", risk: "low" }, policy); expect(r.trial).toBe(false); expect(r.model).toBe("claude-sonnet-5-5"); });
  it("a future model is ONE registry entry: it gets used within its scope with no code change, and 'hold' removes it again", () => {
    const p = clone();
    p.models.registry["claude-sonnet-5-7"] = { family: "sonnet", classes: ["standard", "efficient"], status: "trial", rank: 3, fallback: "claude-sonnet-5-5", since: "2027-01-10", sources: ["https://a.example/models", "https://b.example/release-notes"], trial: { classes: ["efficient"], maxRisk: "low", sharePct: 100, minTasks: 8 } };
    p.models.registry["claude-sonnet-5-6"].status = "hold";
    expect(check(p)).toEqual([]);
    expect(resolve({ kind: "translation", risk: "low", taskId: "A" }, p).model).toBe("claude-sonnet-5-7");
    p.models.registry["claude-sonnet-5-7"].status = "hold";
    expect(resolve({ kind: "translation", risk: "low", taskId: "A" }, p).model).toBe("claude-sonnet-5-5");
  });
  it("promotion is flipping status: a promoted newer model with a better rank replaces the old default", () => {
    const p = clone();
    p.models.registry["claude-sonnet-5-6"].status = "default"; // status only: the newest default of the class wins, no rank edit
    expect(resolve({ risk: "medium" }, policy).model).toBe("claude-sonnet-5-5"); // the original policy object is unchanged
    expect(resolve({ risk: "medium" }, p).model).toBe("claude-sonnet-5-6");
  });
  it("usage: a warning lowers effort one step and trims parallel work, except for high-risk or deep work; limit keeps only P0", () => {
    expect(resolve({ risk: "medium", usage: "ok" }, policy).effort).toBe("medium");
    const w = resolve({ risk: "medium", usage: "warning" }, policy); expect(w.effort).toBe("low"); expect(w.parallel).toContain("줄임");
    expect(resolve({ risk: "high", kind: "security", usage: "warning" }, policy).effort).toBe("high");
    expect(resolve({ risk: "medium", usage: "limit" }, policy).parallel).toContain("P0");
  });
  it("a registry problem is reported, not silently routed around", () => {
    const p = clone(); delete p.models.registry["claude-haiku-5-5"]; expect(check(p).join()).toContain("light");
    const q = clone(); delete q.models.registry["claude-opus-5-6"].fallback; delete q.models.registry["claude-opus-5-6"].sources; expect(check(q).join()).toMatch(/fallback[\s\S]*공식 출처/);
  });
});

describe("evaluation uses this project's own records and says what it cannot measure", () => {
  const rec = (model: string, i: number, o: Record<string, any> = {}) => ({ id: `${model}-${i}`, status: "done", model_assignment: { tier: "efficient", model, effort: "low", rationale: "r", verified: "confirmed", ...o } });
  const many = (model: string, n: number, f: (i: number) => any) => Array.from({ length: n }, (_, i) => rec(model, i, f(i)));
  const base = (n = 10, failEvery = 5) => many("claude-sonnet-5-5", n, (i) => ({ outcome: { verify_failures: i % failEvery === 0 ? 1 : 0, rework_rounds: 0, minutes: 30 } }));
  it("no 5.6 data yet (today): insufficient-data, trial scope unchanged, nothing claimed", () => {
    const r = compare(base(), "claude-sonnet-5-6", undefined, policy);
    expect(r.verdict).toBe("insufficient-data"); expect(r.candidate.tasks).toBe(0); expect(r.diffs.verify_failure_rate).toBe("미측정");
  });
  it("enough tasks and no worse than the baseline → promote", () => {
    const recs = [...base(), ...many("claude-sonnet-5-6", 8, (i) => ({ outcome: { verify_failures: i === 0 ? 1 : 0, rework_rounds: 0, minutes: 25 } }))];
    const r = compare(recs, "claude-sonnet-5-6", undefined, policy); expect(r.verdict).toBe("promote"); expect(r.candidate.minutes_median).toBe(25);
  });
  it("clearly worse with the rollback minimum of tasks → rollback, without waiting for the full sample", () => {
    const recs = [...base(), ...many("claude-sonnet-5-6", 4, () => ({ outcome: { verify_failures: 2, rework_rounds: 1, minutes: 40 } }))];
    const r = compare(recs, "claude-sonnet-5-6", undefined, policy); expect(r.verdict).toBe("rollback"); expect(r.why).toContain("verify_failure_rate");
  });
  it("tasks whose model was not confirmed against the served model are not attributed to any model", () => {
    const recs = many("claude-sonnet-5-6", 20, () => ({ verified: "unverifiable", outcome: { verify_failures: 0 } }));
    expect(modelMetrics(recs, "claude-sonnet-5-6").tasks).toBe(0);
    expect(compare(recs, "claude-sonnet-5-6", undefined, policy).verdict).toBe("insufficient-data");
  });
  it("a model missing from the registry and the default itself are reported as such", () => {
    expect(compare([], "claude-nope", undefined, policy).verdict).toBe("unknown-model");
    expect(compare([], "claude-sonnet-5-5", undefined, policy).verdict).toBe("continue-default");
  });
  it("task records accept the new classes and an outcome of non-negative numbers, and reject anything else", () => {
    const mk = (a: any) => ({ schema: 1, id: "T", goal: "g", cycle: "c", track: "t", status: "in_progress", thread: "x", branch: "b", prs: [], head: null, last_success_step: "s", tests: {}, depends_on: [], remaining: [], decisions: [], approvals: [], next_steps: ["n"], metrics: { owner_questions: 0, manual_interventions: 0 }, updated_at: "2026-12-21T00:00:00Z", model_assignment: { tier: "efficient", model: "claude-sonnet-5-6", effort: "low", rationale: "r", verified: "confirmed", ...a } });
    const problems = (r: any) => (checkAll([{ file: "T.json", record: r }]) as string[]).join("\n");
    expect(problems(mk({ outcome: { verify_failures: 0, rework_rounds: 1, minutes: 12, tokens: 90000 } }))).not.toMatch(/model_assignment/);
    expect(problems(mk({ outcome: { verify_failures: -1 } }))).toMatch(/outcome/);
    expect(problems(mk({ outcome: { speed: 3 } }))).toMatch(/outcome/);
  });
});

// Findings of the Opus 5.6 second-opinion review (12-21) on the first version: each reproduced against the real functions, now pinned.
describe("second-opinion findings (Opus 5.6 review of this change)", () => {
  const rec = (model: string, i: number, o: Record<string, any> = {}, status = "done") => ({ id: `${model}-${i}`, status, model_assignment: { tier: "efficient", model, effort: "low", rationale: "r", verified: "confirmed", ...o } });
  const out = (v = 0, r = 0) => ({ outcome: { verify_failures: v, rework_rounds: r, minutes: 20 } });
  const goodBase = () => Array.from({ length: 10 }, (_, i) => rec("claude-sonnet-5-5", i, out(i % 5 === 0 ? 1 : 0)));
  it("1. security/auth/economy by KIND never reach a trial model, whatever risk label (or none) is given", () => {
    for (let i = 0; i < 400; i++) for (const t of [{ kind: "security", risk: "low" }, { kind: "auth", risk: "medium" }, { kind: "economy" }, { kind: "online-server", risk: "low" }]) {
      const r = resolve({ ...t, taskId: `Z${i}` }, policy); expect(r.trial).toBe(false); expect(r.model).toBe("claude-opus-5-5");
    }
    for (let i = 0; i < 100; i++) expect(resolve({ kind: "translation", taskId: `N${i}` }, policy).trial).toBe(false); // no risk label → no trial
  });
  it("1b. (verifier #776) odd risk labels and kind spellings fail closed: never a trial model, always deep", () => {
    const risks = ["High", "HIGH", " high ", "critical", "urgent", "", "hi", 3, null];
    const kinds = ["auth-admin", "Online Server", "payments", "Economy", "user-privacy", "Security Audit", "admin-write", "reward-ledger"];
    for (let i = 0; i < 100; i++) {
      for (const risk of risks) { const r = resolve({ risk, difficulty: "high", kind: "feature", taskId: `V${i}` }, policy); expect(r.trial).toBe(false); expect(r.class).toBe("deep"); }
      for (const kind of kinds) for (const risk of ["low", "Low", "medium"]) { const r = resolve({ risk, kind, taskId: `K${i}` }, policy); expect(r.trial).toBe(false); expect(r.class).toBe("deep"); }
    }
    expect(classify({ risk: "critical", kind: "translation" }, policy).highRisk).toBe(true);
    // verifier #854: plain lower-case words for auth/economy/server work
    for (const kind of ["login", "server", "wallet", "session", "token", "coin", "account", "credential", "password", "oauth", "refund", "Login Flow", "game-server"]) for (const risk of ["low", "medium"]) for (const difficulty of ["medium", "high"]) for (let i = 0; i < 20; i++) { const r = resolve({ risk, difficulty, kind, taskId: `W${i}` }, policy); expect(r.trial).toBe(false); expect(r.class).toBe("deep"); expect(r.model).toBe("claude-opus-5-5"); }
    for (const kind of ["보안", "경제 정책", "온라인 서버 검증", "인증·로그인", "재화 지급", "관리자 쓰기", "개인정보"]) for (let i = 0; i < 50; i++) { const r = resolve({ risk: "medium", difficulty: "high", kind, taskId: `KR${i}` }, policy); expect(r.trial).toBe(false); expect(r.class).toBe("deep"); }
    // normalisation must not close the trial path for ordinary work
    let trials = 0; for (let i = 0; i < 200; i++) if (resolve({ risk: " Low ", kind: "Translation", taskId: `T${i}` }, policy).trial) trials++;
    expect(trials).toBeGreaterThan(40);
  });
  it("2. promote needs every quality metric measured on both sides, enough baseline data, and like-for-like classes", () => {
    const noBase = Array.from({ length: 8 }, (_, i) => rec("claude-sonnet-5-6", i, out()));
    expect(compare(noBase, "claude-sonnet-5-6", undefined, policy).verdict).toBe("insufficient-data");
    const onlyMinutes = [...goodBase(), ...Array.from({ length: 8 }, (_, i) => rec("claude-sonnet-5-6", i, { outcome: { minutes: 5 } }))];
    const r = compare(onlyMinutes, "claude-sonnet-5-6", undefined, policy); expect(r.verdict).toBe("insufficient-data"); expect(r.why).toMatch(/verify_failure_rate|outcome/);
    const standardBase = Array.from({ length: 10 }, (_, i) => rec("claude-sonnet-5-5", i, { tier: "light", ...out() })); // other class: not a comparison group
    const cand = Array.from({ length: 8 }, (_, i) => rec("claude-sonnet-5-6", i, out()));
    expect(compare([...standardBase, ...cand], "claude-sonnet-5-6", undefined, policy).verdict).toBe("insufficient-data");
  });
  it("3. abandoned or unfinished tasks are not a promotion sample", () => {
    const aband = [...goodBase(), ...Array.from({ length: 8 }, (_, i) => rec("claude-sonnet-5-6", i, out(), "abandoned"))];
    expect(compare(aband, "claude-sonnet-5-6", undefined, policy).verdict).not.toBe("promote");
    const wip = [...goodBase(), ...Array.from({ length: 8 }, (_, i) => rec("claude-sonnet-5-6", i, out(), "in_progress"))];
    expect(compare(wip, "claude-sonnet-5-6", undefined, policy).verdict).toBe("insufficient-data");
  });
  it("4. rollback needs outcomes (not just task count); a critical incident holds regardless of sample size", () => {
    const one = [...goodBase(), rec("claude-sonnet-5-6", 0, { outcome: { verify_failures: 1, rework_rounds: 0 } }), ...[1, 2, 3].map((i) => rec("claude-sonnet-5-6", i))];
    expect(compare(one, "claude-sonnet-5-6", undefined, policy).verdict).not.toBe("rollback");
    const crit = [...goodBase(), rec("claude-sonnet-5-6", 0, { outcome: { critical_incidents: 1 } })];
    const r = compare(crit, "claude-sonnet-5-6", undefined, policy); expect(r.verdict).toBe("hold"); expect(r.why).toContain("사건");
  });
  it("5. check rejects a trial that could reach high-risk work, a missing share, and an unusable fallback; promotion works by status alone", () => {
    const hi = clone(); hi.models.registry["claude-opus-5-6"].trial.maxRisk = "high"; expect(check(hi).join()).toContain("maxRisk");
    const ns = clone(); delete ns.models.registry["claude-sonnet-5-6"].trial.sharePct; expect(check(ns).join()).toContain("sharePct");
    const fb = clone(); fb.models.registry["claude-sonnet-5-5"].status = "hold"; expect(check(fb).join()).toContain("fallback");
    const prom = clone(); prom.models.registry["claude-sonnet-5-6"].status = "default";
    expect(resolve({ risk: "medium" }, prom).model).toBe("claude-sonnet-5-6");
  });
  it("6. the registry makes no unmeasured claim about a baseline", () => { expect(JSON.stringify(policy.models.registry["claude-opus-5-5"])).not.toMatch(/검증됨/); });
});
