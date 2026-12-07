import { beforeEach, describe, expect, it, vi } from "vitest";
import { routes, labTools } from "../src/routes";
import { LAB_ROUTES } from "../src/lab/lab-gate";
import { LAB_ROUTES as WORKER_LAB_ROUTES } from "../worker/src/admin/lab-gate";
import { readTutorialState, reproduceFirstVisit, resetTutorialMarkers } from "../src/lab/tutorial-lab-state";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
};
let ls: ReturnType<typeof mem>, ss: ReturnType<typeof mem>;
beforeEach(() => {
  ls = mem(); ss = mem();
  vi.stubGlobal("localStorage", ls);
  vi.stubGlobal("sessionStorage", ss);
});

describe("ADMIN-TEST-CENTER-1 tutorial lab", () => {
  it("is a lab-tier route known to the client gate, the Worker gate and the lab menu", () => {
    expect(routes["tutorial-lab"]).toMatchObject({ shell: "lab", tier: "lab" });
    expect(labTools).toContain("tutorial-lab");
    expect(LAB_ROUTES).toContain("tutorial-lab");
    expect([...WORKER_LAB_ROUTES]).toEqual([...LAB_ROUTES]);
  });
  it("reads the finished/skipped markers of this browser", () => {
    ls.setItem("yachtlab.tutorial-outcome.v1", "skipped");
    ls.setItem("yachtlab.coach.v1", JSON.stringify({ shop: 1 }));
    ls.setItem("yachtlab.review-tour.v1", JSON.stringify({ solo: "done" }));
    ss.setItem("yachtlab.onboarding-step.v1", "3");
    expect(readTutorialState(ls, ss)).toMatchObject({ outcome: "skipped", coach: { shop: 1 }, reviewTour: { solo: "done" }, lessonStep: "3" });
  });
  it("reset removes tutorial markers only, keeping records, session and settings", () => {
    for (const k of ["yachtlab.tutorial-outcome.v1", "yachtlab.tutorial-auto.v1", "yachtlab.coach.v1", "yachtlab.review-tour.v1", "yachtlab.first-score.v1"]) ls.setItem(k, "x");
    ls.setItem("yachtlab.records.v1", "[1]"); ls.setItem("yachtlab.session.v1", "s"); ls.setItem("yachtlab.settings.v1", "{}");
    ss.setItem("yachtlab.onboarding-step.v1", "2");
    resetTutorialMarkers(ls, ss);
    expect(ls.getItem("yachtlab.tutorial-outcome.v1")).toBeNull();
    expect(ls.getItem("yachtlab.coach.v1")).toBeNull();
    expect(ss.getItem("yachtlab.onboarding-step.v1")).toBeNull();
    expect(ls.getItem("yachtlab.records.v1")).toBe("[1]");
    expect(ls.getItem("yachtlab.session.v1")).toBe("s");
    expect(ls.getItem("yachtlab.settings.v1")).toBe("{}");
  });
  it("first-visit reproduction makes the welcome show again and leaves settings alone", () => {
    ls.setItem("yachtlab.visited.v1", "1");
    ls.setItem("yachtlab.tutorial-outcome.v1", "completed");
    ls.setItem("yachtlab.records.v1", "[1]");
    ls.setItem("yachtlab.session.v1", "s");
    ls.setItem("yachtlab.settings.v1", "{}");
    expect(readTutorialState(ls, ss).welcomeWouldShow).toBe(false);
    const removed = reproduceFirstVisit(ls, ss);
    expect(removed).toEqual(expect.arrayContaining(["yachtlab.records.v1", "yachtlab.session.v1"]));
    expect(ls.getItem("yachtlab.visited.v1")).toBe("new");
    expect(ls.getItem("yachtlab.settings.v1")).toBe("{}");
    expect(readTutorialState(ls, ss).welcomeWouldShow).toBe(true);
  });
});
