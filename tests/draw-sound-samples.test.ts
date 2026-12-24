import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLES, clipName, markerAt } from "../src/lab/crane/samples";

const all = { ...TABLES.machine, ...TABLES.arrival };
/** Every key `CraneAudio` asks for, read from its source so that a renamed sound cannot quietly fall back to the synthesised one. */
const src = readFileSync("src/lab/crane/audio.ts", "utf8");

describe("draw sounds: recorded clips", () => {
  it("has a recording for every sound the machine plays", () => {
    const plain = [...src.matchAll(/shot(?:Now)?\("([A-Za-z]+)"/g)].map((m) => m[1]);
    expect(plain).toEqual(expect.arrayContaining(["power", "endStop", "stop", "buttonDown", "buttonUp", "clawOpen", "clawClamp", "winchStart", "winchEnd", "approach", "capsulePress", "capsuleOpen", "tile"]));
    const keys = [...plain, "coins14", "coins46", "loop-x", "loop-z", "loop-down", "loop-up", ...[0, 1, 2].flatMap((v) => [`stick${v}`, `stickS${v}`, `shell${v}`]), ...[0, 1, 2, 3, 4].map((r) => `appear${r}`),
      ...["capsule", "floor", "wall", "ramp", "tray", "claw"].flatMap((k) => [0, 1, 2, 3, 4, 5].map((v) => `hit-${k}-${v}`))];
    expect(keys.filter((k) => !all[clipName(k)])).toEqual([]);
  });
  it("clips do not overlap, and an arrival's chord sits inside it after a build-up that grows with the rank", () => {
    for (const t of Object.values(TABLES)) {
      const rows = Object.values(t).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < rows.length; i++) expect(rows[i][0]).toBeGreaterThan(rows[i - 1][0] + rows[i - 1][1]);
    }
    const hits = [0, 1, 2, 3, 4].map((r) => all[`appear${r}`]);
    hits.forEach(([, length, hit], r) => { expect(hit!).toBeLessThan(length - 1); if (r) expect(hit!).toBeGreaterThan(hits[r - 1][2]!); });
  });
  it("finds the marker whatever silence the decoder left in front, and refuses a file without one", () => {
    for (const pad of [0, 1105, 2257]) { const d = new Float32Array(44100); d[pad + 2205] = 0.9; d[pad + 13000] = 1; expect(markerAt(d, 44100)).toBe(pad + 2205); }
    expect(() => markerAt(new Float32Array(44100), 44100)).toThrow();
  });
});
