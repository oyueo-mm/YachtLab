import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// VOC-1: the "already solved" claims used in growth messaging must stay true in code. If a refactor removes one, the claim must change.
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("VOC-1 claims that marketing may rely on", () => {
  it("a score pick can be cancelled before it is committed (two-step select, then confirm)", () => {
    const s = src("src/Scoreboard.tsx");
    expect(s).toContain("score-confirm-cancel");
    expect(s).toContain("onConfirm");
  });
  it("players can block and unblock other players", () => {
    expect(src("src/identity/friends-client.ts")).toMatch(/"block"\s*\|\s*"unblock"/);
  });
  it("a guest wallet can be linked to an account and the device-bound risk is stated to the player", () => {
    expect(src("src/identity/guest-link.ts")).toContain("GUEST_ALREADY_MERGED");
    expect(src("src/shell/EconomyPages.tsx")).toContain("게스트 지갑은 이 브라우저에 저장된 열쇠로만");
  });
  it("dice come from a seeded pseudo-random function, so public wording must say so", () => {
    expect(src("src/engine.ts")).toMatch(/export function random\(seed: number\)/);
  });
});
