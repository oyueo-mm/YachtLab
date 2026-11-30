import { describe, expect, it } from "vitest";
import { HARD_HIT, MAX_THROW_HITS, MIN_HIT_GAP_MS, MAX_VOICES, createThrowHitGate, createVoiceBudget } from "../src/sound";

describe("주사위 충돌음 예산 (겹침·찢어짐 방지)", () => {
  it("같은 종류의 소리는 수 ms 안에 반복되지 않고, 훨씬 강한 충돌만 끼어든다", () => {
    const admit = createVoiceBudget();
    expect(admit("impact", 0, 0.1, 0.1, 0.5)).toBe(true);
    expect(admit("impact", 0, 0.105, 0.1, 0.5)).toBe(false); // 5 ms later, same strength
    expect(admit("impact", 0, 0.108, 0.1, 0.9)).toBe(true); // much harder hit
    expect(admit("impact", 0, 0.14, 0.1, 0.4)).toBe(true); // far enough apart
    expect(admit("clack", 0, 0.141, 0.05, 0.4)).toBe(true); // a different kind is independent
  });
  it("동시에 울리는 충돌음은 최대 개수로 제한되고, 끝난 소리만큼 다시 허용된다", () => {
    const admit = createVoiceBudget();
    let accepted = 0;
    for (let i = 0; i < 40; i++) if (admit(i % 2 ? "impact" : "clack", 0, 0.1 + i * 0.03, 1, 0.9)) accepted++;
    expect(accepted).toBe(MAX_VOICES);
    expect(admit("impact", 5, 5.1, 0.1, 0.5)).toBe(true); // all earlier voices have ended
  });
  it("효과음(점수·요트·입장)은 충돌음 예산에 막히지 않는다", () => {
    const admit = createVoiceBudget(1);
    expect(admit("impact", 0, 0, 5, 1)).toBe(true);
    expect(admit("join", 0, 0, 1, 1)).toBe(true);
    expect(admit("yachtHit", 0, 0, 1, 1)).toBe(true);
  });
  it("한 번 던질 때 충돌음은 충돌이 아무리 많아도 MAX_THROW_HITS개를 넘지 않는다", () => {
    const admit = createThrowHitGate();
    let accepted = 0;
    // 200 hard contacts 50 ms apart (more than any physics run reports)
    for (let i = 0; i < 200; i++) if (admit(i * 50, 9)) accepted++;
    expect(accepted).toBe(MAX_THROW_HITS);
  });
  it("약한 충돌이 MIN_HIT_GAP_MS 안에 이어지면 빠지고, 강한 충돌은 낀다", () => {
    const admit = createThrowHitGate();
    expect(admit(0, 2)).toBe(true);
    expect(admit(MIN_HIT_GAP_MS - 1, HARD_HIT - 0.1)).toBe(false);
    expect(admit(MIN_HIT_GAP_MS - 1, HARD_HIT)).toBe(true);
    expect(admit(MIN_HIT_GAP_MS * 2, 1)).toBe(true);
  });
  it("던질 때마다 새 문지기: 이전 굴림의 개수가 이어지지 않는다", () => {
    const first = createThrowHitGate(2);
    expect([first(0, 9), first(100, 9), first(200, 9)]).toEqual([true, true, false]);
    expect(createThrowHitGate(2)(300, 9)).toBe(true);
  });
});
