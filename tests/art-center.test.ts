import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ArtCenter from "../src/lab/nextgfx/ArtCenter";
import { adoptText, viewOfRuns } from "../src/lab/nextgfx/art-center";

/** ART-PIPELINE-1 (admin lab): the 아트 제작 센터 reads the run history file the pipeline writes. Technical checks only; how the candidates look is the OWNER's call. */
const RUNS = {
  format: "yachtlab-art-runs/1", theme: "deep_sea", adopted: null,
  runs: [
    { id: "r001", at: "2026-12-12T01:00:00Z", theme: "deep_sea", provider: { concept: "cf-flux1-schnell", assets: "cf-flux2-klein-4b", fallbackUsed: false }, stage: "candidates",
      directions: [{ id: "A", name: "발광 심해", summary: "어두운 남색 바다", palette: ["#06142b", "#4fd6d0"] }, { id: "B", name: "맑은 청록 암초", summary: "청록빛 물", palette: ["#0b2f3f"] }],
      counts: { generated: 54, retries: 3, failed: 1, judgeCalls: 0 }, neurons: 3300, usd: 0,
      candidates: [
        { pack: "r001-B1", direction: "B", concept: { seed: 0, score: 0.8 }, seed: 1, score: 0.81, consistency: 0.7, judge: null, checks: [{ id: "centre-calm", pass: false, value: 1.4, score: 0.3 }, { id: "palette", pass: true, value: 20, score: 0.9 }], textureMB: 25.4, bytes: 3145728, images: 16, usd: 0, status: "candidate", render: { at: "2026-12-12T02:00:00Z", ok: true, software: true, errors: 0, textureMB: 25.4, drawCalls: 22, viewports: [{ name: "pc", ok: true, overflow: false, errors: 0 }, { name: "phone", ok: false, overflow: true, errors: 0 }] } },
        { pack: "r001-A1", direction: "A", concept: { seed: 0, score: 0.9 }, seed: 2, score: 0.9, consistency: 0.95, judge: { score: 8, notes: "no defects" }, checks: [], textureMB: 25.4, bytes: 2097152, images: 16, usd: 0, status: "pruned" },
      ] },
    { id: "r000", at: "2026-12-11T01:00:00Z", provider: {}, counts: {}, candidates: [] },
  ],
};

describe("art center data", () => {
  it("reads a run history into directions, candidates with their low checks, and newest-first runs", () => {
    const v = viewOfRuns(RUNS)!;
    expect(v.theme).toBe("deep_sea");
    expect(v.runs.map((r) => r.id)).toEqual(["r001", "r000"]);
    const r = v.runs[0];
    expect(r.provider).toBe("cf-flux1-schnell → cf-flux2-klein-4b");
    expect(r.images).toBe(54);
    expect(r.candidates[0]).toMatchObject({ pack: "r001-B1", directionName: "맑은 청록 암초", mb: 3, status: "candidate" });
    expect(r.candidates[0].failed.map((k) => k.id)).toEqual(["centre-calm"]);
    expect(r.candidates[1].judge).toEqual({ score: 8, notes: "no defects" });
  });
  it("the automatic render check is read defensively and shown on the card", () => {
    const v = viewOfRuns(RUNS)!;
    expect(v.runs[0].candidates[0].render).toMatchObject({ ok: true, drawCalls: 22, software: true });
    expect(v.runs[0].candidates[1].render).toBeNull();
    expect(viewOfRuns({ format: "yachtlab-art-runs/1", theme: "x", runs: [{ id: "r", candidates: [{ pack: "p", render: { ok: "yes" } }] }] })!.runs[0].candidates[0].render).toBeNull();
    const html = renderToStaticMarkup(createElement(ArtCenter, { theme: "deep_sea", themeName: "심해", view: v, available: () => true, onPlace: () => undefined }));
    expect(html).toContain("apc-render");
    expect(html).toContain("폰 세로 화면 넘침");
  });
  it("a broken or foreign file shows nothing instead of failing the lab", () => {
    expect(viewOfRuns(null)).toBeNull();
    expect(viewOfRuns({ format: "other" })).toBeNull();
    expect(viewOfRuns({ format: "yachtlab-art-runs/1", theme: "x", runs: [{ id: 5 }, { id: "r1", candidates: [{ pack: 3 }, { pack: "p", score: "high" }] }] })!.runs[0].candidates[0]).toMatchObject({ pack: "p", score: 0 });
  });
  it("the adoption text names theme and pack", () => { expect(adoptText("deep_sea", "r001-A1")).toBe("아트 팩 채택: deep_sea r001-A1"); });
});

describe("art center screen", () => {
  const html = (view: ReturnType<typeof viewOfRuns>, available = (_: string) => true) => renderToStaticMarkup(createElement(ArtCenter, { theme: "deep_sea", themeName: "심해", view, available, onPlace: () => undefined }));
  it("with no history it says how to ask for candidates", () => {
    const h = html(null);
    expect(h).toContain('data-testid="apc-empty"');
    expect(h).toContain("아트 후보 만들어 줘");
  });
  it("shows each candidate with scores and the low checks, disables ones that are not in the build, and dims pruned ones", () => {
    const v = viewOfRuns(RUNS);
    const h = html(v, (p) => p === "r001-B1");
    expect(h).toContain("점검 81점");
    expect(h).toContain("가운데 비움(주사위 자리)");
    expect(h).toContain("발광 심해");
    expect(h).toContain('data-status="pruned"');
    expect(h).toContain("보기 좋은지는 직접 보고 골라 주세요");
    expect((h.match(/data-testid="apc-card"/g) ?? []).length).toBe(2);
    // the candidate that is available has enabled placement buttons, the other has them disabled
    const cards = h.split('data-testid="apc-card"').slice(1);
    expect(cards[0]).not.toMatch(/disabled=""[^>]*>Lv\.1~3/);
    expect(cards[1]).toMatch(/disabled=""[^>]*>Lv\.1~3/);
  });
});
