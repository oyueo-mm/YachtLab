import { describe, expect, it } from "vitest";
import { CHALLENGE_ID_LENGTH, challengeDriver, challengeKey, challengeOutcome, challengeShareText, challengeUrl, newChallengeId, parseChallenge } from "../src/daily/challenge";
import { tapeFaces } from "../src/daily/tape";
import { categories } from "../src/engine";

/** X06b 도전장: same dice for the same number, no secret, no server, the link carries only a number and a score. */
describe("도전장 번호와 링크", () => {
  it("번호는 8자, 헷갈리는 글자 없이 만들어지고 서로 다르다", () => {
    const ids = new Set(Array.from({ length: 200 }, () => newChallengeId()));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(new RegExp(`^[a-z2-9]{${CHALLENGE_ID_LENGTH}}$`));
    expect([...ids].join("")).not.toMatch(/[ilo01]/);
  });
  it("난수 공급이 거부 구간(248 이상)만 줄 때도 균등하게 이어서 뽑는다", () => {
    let calls = 0;
    const id = newChallengeId((n) => { calls++; return new Uint8Array(n).fill(calls === 1 ? 255 : 7); });
    expect(id).toHaveLength(CHALLENGE_ID_LENGTH);
    expect(calls).toBe(2);
  });
  it("링크는 번호와 점수만 담고, 되돌려 읽으면 같은 값이다", () => {
    const url = new URL(challengeUrl("abcd2345", 187));
    expect(url.hash).toBe("#daily");
    expect([...url.searchParams.keys()].sort()).toEqual(["ch", "t", "utm_campaign", "utm_content", "utm_medium", "utm_source"]);
    expect(parseChallenge(url.search)).toEqual({ id: "abcd2345", target: 187 });
  });
  it("공식 사이트 링크는 /c/<번호>/<점수>/ 경로이고, 다른 주소는 쿼리형을 유지한다", () => {
    expect(challengeUrl("abcd2345", 187, "https://yachtdicelab.app/")).toBe("https://yachtdicelab.app/c/abcd2345/187/");
    expect(challengeUrl("abcd2345", 5000, "https://yachtdicelab.app/")).toBe("https://yachtdicelab.app/c/abcd2345/999/");
    expect(challengeUrl("abcd2345", 187, "https://oyueo-mm.github.io/YachtLab/")).toContain("?ch=abcd2345&t=187");
  });
  it("잘못된 번호·점수는 무시한다", () => {
    expect(parseChallenge("")).toBeNull();
    expect(parseChallenge("?ch=abc")).toBeNull();
    expect(parseChallenge("?ch=ABCD2345")).toEqual({ id: "abcd2345", target: null });
    expect(parseChallenge("?ch=abcd2345&t=-1")).toEqual({ id: "abcd2345", target: null });
    expect(parseChallenge("?ch=abcd2345&t=1000")).toEqual({ id: "abcd2345", target: null });
    expect(parseChallenge("?ch=abcd2345&t=12.5")).toEqual({ id: "abcd2345", target: null });
    expect(parseChallenge("?ch=abcd2345&t=<script>")).toEqual({ id: "abcd2345", target: null });
    expect(parseChallenge("?ch=ab%20cd2345")).toBeNull();
  });
  it("이긴·진·비긴 결과와 문구", () => {
    expect(challengeOutcome(200, 180)).toBe("win");
    expect(challengeOutcome(150, 180)).toBe("lose");
    expect(challengeOutcome(180, 180)).toBe("draw");
    expect(challengeOutcome(180, null)).toBe("none");
    const url = challengeUrl("abcd2345", 200);
    expect(challengeShareText(200, 180, url)).toContain("이겼어요");
    expect(challengeShareText(150, 180, url)).toContain("졌어요");
    expect(challengeShareText(180, 180, url)).toContain("동점");
    expect(challengeShareText(90, null, url).endsWith(url)).toBe(true);
  });
});

describe("도전장 주사위", () => {
  it("같은 번호는 같은 주사위, 다른 번호는 다른 주사위", () => {
    const a = tapeFaces(challengeKey("abcd2345"), 1, 1);
    expect(tapeFaces(challengeKey("abcd2345"), 1, 1)).toEqual(a);
    const others = Array.from({ length: 20 }, (_, i) => tapeFaces(challengeKey("zzzz" + String(2000 + i)), 1, 1).join(""));
    expect(new Set(others).size).toBeGreaterThan(10);
  });
  it("다시 굴리거나 칸을 어떻게 골라도 라운드 첫 굴림의 눈은 같다", () => {
    const firstRolls = (extraRoll: boolean, order: readonly (typeof categories)[number][]) => {
      const d = challengeDriver("abcd2345");
      const seen: number[][] = [d.view().dice];
      for (let round = 0; round < 11; round++) {
        if (extraRoll) d.step({ t: "roll", keep: 0b11000 });
        seen.push(d.step({ t: "score", c: order[round] }).dice);
      }
      return seen;
    };
    expect(firstRolls(true, [...categories].reverse())).toEqual(firstRolls(false, categories));
  });
  it("12라운드를 마치면 끝나고 점수가 나온다", () => {
    const d = challengeDriver("abcd2345");
    let v = d.view();
    for (let i = 0; i < 12; i++) v = d.step({ t: "score", c: categories[i] });
    expect(v.done).toBe(true);
    expect(v.score).toBeGreaterThanOrEqual(0);
  });
});
