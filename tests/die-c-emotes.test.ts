import { describe, expect, it } from "vitest";
import { DIE_C_IDS, durationOf, frameInner, frameIndex, frameSvg, FPS, viewBoxFor } from "../src/emote-art/die-c/play";
import { TL, STILL_T } from "../src/emote-art/die-c/timelines";
import { DIE_C_EVENTS, makeDieCVoices, type Kit } from "../src/emote-art/die-c/voices";
import { emoteArt } from "../src/emote-art/specs";
import { socialItem } from "../src/social/catalog";

const LEVELS = [1, 2, 3] as const;

describe("DIE-DESIGN-2: 기존 C안 다이 이모티콘 14종", () => {
  it("14종이 모두 기존 카탈로그 상품이고 ID는 그대로다", () => {
    expect(DIE_C_IDS).toHaveLength(14);
    for (const slug of DIE_C_IDS) {
      const item = socialItem("emote." + slug);
      expect(item?.kind, slug).toBe("emote");
      expect(emoteArt("emote." + slug)?.dieC, slug).toBe(slug);
    }
    // 대상이 아닌 이모티콘의 그림은 바뀌지 않는다
    expect(emoteArt("emote.glitter_eyes")?.spec).toBeTruthy();
    expect(emoteArt("emote.glitter_eyes")?.dieC).toBeUndefined();
  });

  it("모든 감정에 Lv.1·2·3 타임라인이 있고 시간이 늘어나며 길이가 정해진 범위 안이다", () => {
    for (const slug of DIE_C_IDS) {
      for (const l of LEVELS) {
        const tl = TL[slug][l];
        expect(tl.length, `${slug} Lv${l}`).toBeGreaterThan(2);
        for (let i = 1; i < tl.length; i++) expect(tl[i][0], `${slug} Lv${l} key ${i}`).toBeGreaterThan(tl[i - 1][0]);
        const d = durationOf(slug, l);
        expect(d, `${slug} Lv${l}`).toBeGreaterThan(0.7);
        expect(d, `${slug} Lv${l}`).toBeLessThan(l === 1 ? 2.6 : l === 2 ? 3.6 : 5.2);
      }
      expect(durationOf(slug, 3), slug).toBeGreaterThanOrEqual(durationOf(slug, 2) - 0.01); // 단계가 올라가면 더 길거나 같다
      expect(STILL_T[slug], slug).toBeGreaterThan(0);
    }
  });

  it("모든 프레임이 NaN 없이 그려지고, 광택·그라데이션·필터가 없다(손그림 평면 채색 유지)", () => {
    for (const slug of DIE_C_IDS) {
      for (const l of LEVELS) {
        const d = durationOf(slug, l);
        for (let i = 0; i <= 24; i++) {
          const svg = frameInner(slug, l, (d * i) / 24, 7);
          expect(svg, `${slug} Lv${l} @${i}`).not.toMatch(/NaN|undefined|Infinity/);
          expect(svg, `${slug} Lv${l}`).not.toMatch(/Gradient|<filter|filter=|blur/i);
        }
        expect(frameInner(slug, l, 0, 1, { still: true }), slug).toContain("<path");
      }
    }
  });

  it("같은 시각·같은 프레임이면 결과가 같고, 12fps 단위로만 바뀐다(선 떨림 포함)", () => {
    expect(FPS).toBe(12);
    const a = frameInner("banzai", 2, 0.5, 1), b = frameInner("banzai", 2, 0.5 + 0.01, 1);
    expect(a).toBe(b);
    expect(frameInner("banzai", 2, 0.5, 1)).not.toBe(frameInner("banzai", 2, 0.5 + 1 / FPS, 1));
    expect(frameIndex(0.99)).toBe(11);
  });

  it("작은 크기는 얼굴 중심 구도로 자르되 같은 그림이다", () => {
    for (const slug of DIE_C_IDS) {
      expect(viewBoxFor(slug, false)).toBe("2 -2 96 98");
      expect(viewBoxFor(slug, true)).not.toBe(viewBoxFor(slug, false));
    }
    const full = frameSvg("jaw_drop", 2, 0.5, 1), small = frameSvg("jaw_drop", 2, 0.5, 1, { compact: true });
    expect(full.replace(/viewBox="[^"]*"/, "")).toBe(small.replace(/viewBox="[^"]*"/, ""));
  });

  it("한 프레임의 크기와 그리는 비용이 예산 안이다(모바일 12fps 다인전 기준)", () => {
    let bytes = 0, n = 0;
    const t0 = performance.now();
    for (const slug of DIE_C_IDS) for (const l of LEVELS) { const d = durationOf(slug, l); for (let i = 0; i < 10; i++) { const s = frameInner(slug, l, (d * i) / 10, 3); bytes = Math.max(bytes, s.length); n++; } }
    const ms = (performance.now() - t0) / n;
    expect(bytes).toBeLessThan(32 * 1024);
    expect(ms).toBeLessThan(8); // 느린 CI에서도 프레임당 8 ms 미만(실측은 PR 설명)
  });

  it("효과음: 14종×3단계가 모두 있고, 연기 박자 안에서 끝나며, 모든 소리 이름이 구현돼 있다", () => {
    const calls: string[] = [];
    const rec = (n: string) => () => { calls.push(n); };
    const kit: Kit = { tone: rec("tone"), burst: rec("burst"), bell: rec("bell"), notes: (a, o, t, f) => { calls.push("notes"); void f; }, syllable: rec("syl"), dieOnDie: rec("die") };
    const voices = makeDieCVoices(kit);
    for (const slug of DIE_C_IDS) {
      for (const l of LEVELS) {
        const evs = DIE_C_EVENTS[slug][l];
        expect(evs.length, `${slug} Lv${l}`).toBeGreaterThan(0);
        expect(Math.max(...evs.map((e) => e[0])), `${slug} Lv${l}`).toBeLessThanOrEqual(durationOf(slug, l) + 0.2);
        calls.length = 0;
        voices[`${slug}.${l}`]({} as BaseAudioContext, {} as AudioNode, 0);
        expect(calls.length, `${slug} Lv${l}`).toBeGreaterThanOrEqual(evs.length); // 알 수 없는 이름은 아무 소리도 내지 않는다
      }
    }
  });
});
