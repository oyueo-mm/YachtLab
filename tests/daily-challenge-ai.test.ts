import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { setDPTable } from "../src/dp";
import manifest from "../src/dp-manifest.json";
import { playChallengeWithDp } from "../src/daily/challenge-ai";
import { newChallengeId } from "../src/daily/challenge";

const bytes = gunzipSync(readFileSync("public/ai/" + manifest.asset));
setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

describe("challenge AI score (X06c)", () => {
  it("is deterministic for a challenge id and a legal total", () => {
    const a = playChallengeWithDp("abcd2345"), b = playChallengeWithDp("abcd2345");
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(380);
  });
  it("plays the expected-score strategy: the mean over many ids is near the DP expectation (hold-mask mapping is right)", () => {
    const n = 300;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += playChallengeWithDp(newChallengeId());
    const mean = sum / n;
    // The DP value table's expected final total for an empty card (src/dp.ts bounds it to 100..323); the strategy is optimal for that
    // objective, so a wrong slot mapping would fall far below it.
    const expected = new Float64Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))[4095 * 64];
    expect(Math.abs(mean - expected)).toBeLessThan(10);
  });
});
