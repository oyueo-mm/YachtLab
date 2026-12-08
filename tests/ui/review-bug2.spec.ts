import { expect, type Page } from "@playwright/test";
import { test } from "./warm-profile";
import { aiReplay, seedReplays, soloReplay } from "./review-fixtures";

// NEXT-2 BUG-REVIEW (D-325~D-328): help icon shape, one scroll surface, stable stepping, no engine names,
// landscape header, tutorial card placement.
test.use({ serviceWorkers: "block" });

async function openReview(page: Page, seed: Parameters<typeof seedReplays>[1], tour = "done") {
  await seedReplays(page, seed);
  if (tour) await page.evaluate((v) => localStorage.setItem("yachtlab.review-tour.v1", JSON.stringify({ solo: v, match: v })), tour);
  await page.getByRole("button", { name: "게임 리뷰" }).click();
  const review = page.getByRole("dialog", { name: "게임 리뷰" });
  await waitForAnalysis(review);
  return review;
}

// Analysis time scales with runner load, so a fixed deadline flakes on saturated CI shards. Wait for the real ready
// signal ("분석 완료" chip) and fail only when the analysis fails or its progress stalls (no progress for STALL_MS).
const STALL_MS = 45_000;
async function waitForAnalysis(review: ReturnType<Page["getByRole"]>) {
  const done = review.getByText("분석 완료");
  const progress = review.getByRole("status").filter({ hasText: /분석 (중|모델)/ });
  const failed = review.getByRole("alert");
  let last = "";
  let since = Date.now();
  for (;;) {
    if (await done.isVisible()) return;
    if (await failed.count()) throw new Error("review analysis failed: " + (await failed.first().textContent()));
    const now = (await progress.first().textContent({ timeout: 1000 }).catch(() => "")) ?? "";
    if (now !== last) { last = now; since = Date.now(); }
    else if (Date.now() - since > STALL_MS) throw new Error(`review analysis stalled at "${last}" for ${STALL_MS}ms`);
    await done.waitFor({ state: "visible", timeout: 500 }).catch(() => undefined);
  }
}

for (const [w, h] of [[1440, 900], [390, 844], [844, 390], [568, 320]] as const) {
  test(`${w}x${h}: 도움말 ?는 18px 원이고 페이지 뒤 스크롤이 없다`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const review = await openReview(page, { ai: [aiReplay()] });
    await review.getByRole("radiogroup", { name: "리뷰 보기" }).getByRole("radio", { name: "상세 분석" }).click();
    const sizes = await review.locator(".term-help-button").evaluateAll((all) => all.map((b) => {
      const r = b.getBoundingClientRect();
      return [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10];
    }));
    expect(sizes.length).toBeGreaterThan(5);
    for (const [bw, bh] of sizes) { expect(bw).toBe(18); expect(bh).toBe(18); }
    // the page behind the full-screen review does not scroll (one scrollbar)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).toBe("hidden");
    // no horizontal overflow
    expect(await review.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
    // research engine names stay in 기술 정보 only
    const visible = await review.evaluate((d) => {
      const tech = d.querySelector(".review-model");
      const walker = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
      const out: string[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!tech?.contains(n) && /DP Expert|Win DP|v5-R/.test(n.textContent ?? "")) out.push(n.textContent!);
      return out;
    });
    expect(visible).toEqual([]);
  });
}

test("리뷰를 닫으면 페이지 스크롤이 돌아온다", async ({ page }) => {
  const review = await openReview(page, { multi: [soloReplay()] });
  await review.getByRole("button", { name: "돌아가기" }).click();
  await expect(review).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).not.toBe("hidden");
});

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`${w}x${h}: 장면을 넘겨도 복기 아래 내용이 움직이지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const review = await openReview(page, { ai: [aiReplay()] });
    await review.getByRole("radiogroup", { name: "리뷰 보기" }).getByRole("radio", { name: "상세 분석" }).click();
    const next = review.getByRole("group", { name: "행동 탐색" }).getByRole("button", { name: "다음", exact: true });
    await next.scrollIntoViewIfNeeded();
    const where = () => page.evaluate(() => {
      const c = document.querySelector(".review-scene-controls")!.getBoundingClientRect().top;
      const below = document.querySelector('[data-review-slot="detail"]')!.getBoundingClientRect().top;
      return [Math.round(c), Math.round(below)];
    });
    const first = await where();
    const seen = new Set<number>();
    for (let i = 0; i < 9; i++) {
      await next.click();
      const [c, below] = await where();
      expect(c).toBe(first[0]);
      seen.add(below);
    }
    // the content below only moves down (a taller scene) and never jumps back up
    const tops = [...seen];
    expect(Math.min(...tops)).toBeGreaterThanOrEqual(first[1] - 1);
  });
}

test("가로 휴대폰: 상단 한 줄에 돌아가기·제목·보기 전환·사용법이 있다", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  const review = await openReview(page, { ai: [aiReplay()] });
  const boxes = await Promise.all([
    review.getByRole("button", { name: "돌아가기" }), review.locator("#review-title"),
    review.getByRole("radiogroup", { name: "리뷰 보기" }), review.getByRole("button", { name: "사용법" }),
  ].map((l) => l.boundingBox()));
  const tops = boxes.map((b) => b!.y + b!.height / 2);
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(12);
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.x).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width - 1);
});

for (const [w, h] of [[568, 320], [844, 390], [390, 844]] as const) {
  test(`${w}x${h}: 튜토리얼 카드는 화면 안에 있고 버튼이 모두 보인다`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const review = await openReview(page, { ai: [aiReplay()] });
    await review.getByRole("button", { name: "사용법" }).click();
    const card = page.locator(".coach-card");
    for (let i = 0; i < 8; i++) {
      await expect(card).toBeVisible();
      // wait for the card's entrance animation to settle (same box on two consecutive frames) instead of a fixed sleep
      await expect.poll(() => card.evaluate((c) => new Promise<string>((res) => {
        const key = () => { const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].join(); };
        const a = key();
        requestAnimationFrame(() => requestAnimationFrame(() => { const b = key(); res(a === b ? "stable" : "moving"); }));
      }))).toBe("stable");
      const ok = await card.evaluate((c) => [...c.querySelectorAll<HTMLElement>(".coach-actions button, .coach-skip")].every((b) => {
        const r = b.getBoundingClientRect();
        return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
      }));
      expect(ok).toBe(true);
      const primary = card.locator(".coach-actions .primary");
      if ((await primary.textContent())?.includes("확인")) { await primary.click(); break; }
      await primary.click();
    }
    await expect(card).toBeHidden();
  });
}
