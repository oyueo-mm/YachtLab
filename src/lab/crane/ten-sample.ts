import { drawItems, DRAW_TIERS, duplicateCoins, type DrawTier } from "../../economy/live/draw";
import type { TenResult } from "./tenstage";

/** Ten made-up results for the lab: the chosen rarity is the best of them, the rest are the usual mix. Which ones are duplicates is part of the sample. */
export function sampleTen(top: DrawTier): TenResult[] {
  const topRank = DRAW_TIERS.indexOf(top);
  const ranks = [0, 0, 1, 0, 0, 1, 0, 0, 2, 0].map((r) => Math.min(r, topRank));
  ranks[6] = topRank; if (topRank >= 3) ranks[9] = Math.max(ranks[9], 1);
  const dupAt = new Set([1, 5, 8]); let seed = 17;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const used = new Set<string>();
  return ranks.map((rank, i) => {
    const tier = DRAW_TIERS[rank]; const pool = drawItems("standard", tier).filter((x) => x.category === "dice" || x.category === "board");
    let item = pool[Math.floor(rnd() * pool.length)]; for (let k = 0; used.has(item.id) && k < 8; k++) item = pool[Math.floor(rnd() * pool.length)]; used.add(item.id);
    return { item, tier, rank, dup: dupAt.has(i), refund: dupAt.has(i) ? duplicateCoins(tier) : 0, colorIndex: (i * 3 + 1) % 8 };
  });
}

