import { describe, expect, it } from "vitest";
import { simulateThrow } from "../src/dice3d/physics";
import { SHAPES, shapesOf, throwFor } from "../src/lab/graphics/board-dice";

// the scene leaves the resting spots free before the throw is planned, so the written spots have to be where the throw ends
describe("보드판 결과 장면의 주사위", () => {
  it.each([...SHAPES.map((s, i) => [String(i), s] as const), ...shapesOf("heaven").map((s, i) => [`천국 ${i}`, s] as const)])("모양 %s: 미리 적은 자리에 멈추고 서로 닿지 않는다", (_, shape) => {
    const sim = simulateThrow(throwFor(shape)), o = (sim.frameCount - 1) * 7, end = sim.tracks.map((t) => [t.frames[o], t.frames[o + 2]]);
    end.forEach(([x, z], i) => { expect(Math.hypot(x - shape.rest[i][0], z - shape.rest[i][1])).toBeLessThan(0.02); });
    end.forEach((a, i) => end.slice(i + 1).forEach((b) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(1.42)));
  });
  it("천국: 어느 주사위도 가운데 빛줄기에 걸치지 않는다", () => {
    for (const s of shapesOf("heaven")) for (const [x] of s.rest) expect(Math.abs(x - s.axis!)).toBeGreaterThan(0.9);
  });
});
