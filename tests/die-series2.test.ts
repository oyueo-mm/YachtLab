import { describe, expect, it } from "vitest";
import { DIE_C_IDS, DIE_C_SERIES2_IDS, durationOf, frameInner, frameSvg, viewBoxFor } from "../src/emote-art/die-c/play";
import { TL, STILL_T } from "../src/emote-art/die-c/timelines";
import { DIE_C_EVENTS, makeDieCVoices, type Kit } from "../src/emote-art/die-c/voices";
import { emoteArt } from "../src/emote-art/specs";
import { socialItem } from "../src/social/catalog";
import { DIE_SERIES2_ITEMS, DIE_SERIES2_LEVEL_TEXT, DIE_SERIES2_REV } from "../src/social/catalog-v6";
import { CATALOG_REV, ITEMS, itemById, priceOf } from "../src/economy/live/catalog";
import { drawItems, DRAW_TIERS } from "../src/economy/live/draw";

const LEVELS = [1, 2, 3] as const;

describe("DIE-DESIGN-3: 다이 신규 시리즈 12종", () => {
  it("12종이 샵 전용(뽑기 제외) 신규 상품이고, 기존 14종·가격·등급은 그대로다", () => {
    expect(DIE_C_SERIES2_IDS).toHaveLength(12);
    expect(DIE_SERIES2_ITEMS).toHaveLength(12);
    expect(CATALOG_REV).toBeGreaterThanOrEqual(DIE_SERIES2_REV); // rev 7+ = later cosmetic collections
    const first = new Set<string>(DIE_C_IDS);
    for (const slug of DIE_C_SERIES2_IDS) {
      expect(first.has(slug), `${slug}는 1차 14종과 id가 겹치지 않는다`).toBe(false);
      const item = socialItem("emote." + slug);
      expect(item?.kind, slug).toBe("emote");
      expect(item?.acquisition, slug).toBe("shop");
      expect(item?.rev, slug).toBe(DIE_SERIES2_REV);
      expect(emoteArt("emote." + slug)?.dieC, slug).toBe(slug);
      const def = itemById("emote." + slug)!;
      expect(def.drawExcluded, slug).toBe(true);
      expect(def.maxLevel, slug).toBe(3);
      expect(def.levels, slug).toHaveLength(3);
      expect(priceOf(def, "coins"), slug).toBeGreaterThan(0);
      expect(DIE_SERIES2_LEVEL_TEXT["emote." + slug].every((s) => s.length > 3), slug).toBe(true);
    }
    // 뽑기 풀에는 하나도 없다(확률표 불변)
    for (const tier of DRAW_TIERS) for (const i of drawItems("standard", tier)) expect(i.rev === DIE_SERIES2_REV, i.id).toBe(false);
    // 1차 14종은 등급·소유 방식이 그대로다
    expect(itemById("emote.head_pop")?.tier).toBe("epic");
    expect(itemById("emote.pensive")?.acquisition).toBe("default");
    expect(ITEMS.filter((i) => i.rev === DIE_SERIES2_REV)).toHaveLength(12);
  });

  it("각 감정은 Lv.1·2·3 타임라인이 있고, 단계가 오를수록 동작이 늘어난다(색·크기만 바꾸지 않는다)", () => {
    for (const slug of DIE_C_SERIES2_IDS) {
      for (const l of LEVELS) {
        const tl = TL[slug][l];
        expect(tl.length, `${slug} Lv${l}`).toBeGreaterThan(2);
        for (let i = 1; i < tl.length; i++) expect(tl[i][0], `${slug} Lv${l} key ${i}`).toBeGreaterThan(tl[i - 1][0]);
        const d = durationOf(slug, l);
        expect(d, `${slug} Lv${l}`).toBeGreaterThan(0.7);
        expect(d, `${slug} Lv${l}`).toBeLessThan(l === 1 ? 2.6 : l === 2 ? 3.6 : 5.2);
      }
      expect(durationOf(slug, 3), slug).toBeGreaterThan(durationOf(slug, 1));
      expect(durationOf(slug, 2), slug).toBeGreaterThan(durationOf(slug, 1));
      expect(STILL_T[slug], slug).toBeGreaterThan(0);
      // Lv.2·3는 몸짓이 실제로 움직인다: 몸 위치·기울기·손발 중 하나가 크게 변한다
      for (const l of [2, 3] as const) {
        const keys = TL[slug][l].map((k) => k[1]);
        const span = (get: (p: any) => number) => Math.max(...keys.map(get)) - Math.min(...keys.map(get));
        const moved = Math.max(span((p) => p.body.x), span((p) => p.body.y), span((p) => p.body.r) / 4, span((p) => p.hL.y), span((p) => p.hR.y), span((p) => p.face.lx * 8), span((p) => p.face.mo * 14), span((p) => p.body.h));
        expect(moved, `${slug} Lv${l}`).toBeGreaterThan(4);
      }
    }
  });

  it("모든 프레임이 NaN 없이 그려지고, 광택·그라데이션·필터가 없다(손그림 평면 채색 유지)", () => {
    for (const slug of DIE_C_SERIES2_IDS) {
      for (const l of LEVELS) {
        const d = durationOf(slug, l);
        for (let i = 0; i <= 30; i++) {
          const svg = frameInner(slug, l, (d * i) / 30, 7);
          expect(svg, `${slug} Lv${l} @${i}`).not.toMatch(/NaN|undefined|Infinity/);
          expect(svg, `${slug} Lv${l}`).not.toMatch(/Gradient|<filter|filter=|blur|<animate|<script/i);
        }
        expect(frameInner(slug, l, 0, 1, { still: true }), slug).toContain("<path");
      }
      expect(viewBoxFor(slug, true)).not.toBe(viewBoxFor(slug, false));
    }
  });

  it("단계마다 장면이 다르다: Lv.1·2·3의 같은 시각 화면이 서로 다르고, Lv.3에는 전용 소품·효과가 붙는다", () => {
    for (const slug of DIE_C_SERIES2_IDS) {
      const sizes = LEVELS.map((l) => {
        const d = durationOf(slug, l);
        let total = 0;
        for (let i = 0; i < 12; i++) total += frameInner(slug, l, (d * i) / 12, 3).length;
        return total / 12;
      });
      expect(sizes[2], `${slug} Lv3 장면이 Lv1보다 단순하면 안 된다`).toBeGreaterThanOrEqual(sizes[0] * 0.95);
      const sig = (l: 1 | 2 | 3) => Array.from({ length: 16 }, (_, i) => frameInner(slug, l, (durationOf(slug, l) * i) / 16, 3)).join("|");
      expect(sig(1), slug).not.toBe(sig(2));
      expect(sig(2), slug).not.toBe(sig(3));
      // 같은 길이로 맞춘 화면 열이 단계마다 다르다(Lv.3는 Lv.2의 늘린 복사본이 아니다)
      const late = (l: 2 | 3) => frameInner(slug, l, durationOf(slug, 2) * 0.9, 3);
      expect(late(2), slug).not.toBe(late(3));
    }
  });

  it("한 프레임의 크기와 그리는 비용이 예산 안이다(1차 14종과 같은 기준)", () => {
    let bytes = 0, n = 0;
    const t0 = performance.now();
    for (const slug of DIE_C_SERIES2_IDS) for (const l of LEVELS) { const d = durationOf(slug, l); for (let i = 0; i < 12; i++) { const s = frameInner(slug, l, (d * i) / 12, 3); bytes = Math.max(bytes, s.length); n++; } }
    const ms = (performance.now() - t0) / n;
    expect(bytes).toBeLessThan(32 * 1024);
    expect(ms).toBeLessThan(8);
    const full = frameSvg("luck_burst", 3, 1.5, 1), small = frameSvg("luck_burst", 3, 1.5, 1, { compact: true });
    expect(full.replace(/viewBox="[^"]*"/, "")).toBe(small.replace(/viewBox="[^"]*"/, ""));
  });

  it("효과음: 12종×3단계가 모두 있고, 연기 박자 안에서 끝나며, 모든 소리 이름이 구현돼 있다", () => {
    const calls: string[] = [];
    const rec = (n: string) => () => { calls.push(n); };
    const kit: Kit = { tone: rec("tone"), burst: rec("burst"), bell: rec("bell"), notes: () => { calls.push("notes"); }, syllable: rec("syl"), dieOnDie: rec("die") };
    const voices = makeDieCVoices(kit);
    for (const slug of DIE_C_SERIES2_IDS) {
      const seen = new Set<string>();
      for (const l of LEVELS) {
        const evs = DIE_C_EVENTS[slug][l];
        expect(evs.length, `${slug} Lv${l}`).toBeGreaterThan(0);
        expect(Math.max(...evs.map((e) => e[0])), `${slug} Lv${l}`).toBeLessThanOrEqual(durationOf(slug, l) + 0.2);
        calls.length = 0;
        voices[`${slug}.${l}`]({} as BaseAudioContext, {} as AudioNode, 0);
        expect(calls.length, `${slug} Lv${l}: 알 수 없는 소리 이름이 있다`).toBeGreaterThanOrEqual(evs.length);
        evs.forEach((e) => seen.add(e[1]));
      }
      expect(DIE_C_EVENTS[slug][3].length, slug).toBeGreaterThan(DIE_C_EVENTS[slug][1].length);
      expect(seen.size, `${slug}는 자기만의 소리 구성을 가진다`).toBeGreaterThanOrEqual(2);
    }
  });
});
