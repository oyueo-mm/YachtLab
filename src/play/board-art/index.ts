/**
 * Boards redrawn in BOARD-ART-1 (legendary / mythic). They paint a still life at Lv.1 (also under reduced motion),
 * an environment at Lv.2 and reactions at Lv.3; the floor of some is a baked bitmap (bake.ts).
 */
const ART = new Set(["board.sakura", "board.deep_sea", "board.volcano", "board.neon", "board.gold_table", "board.space", "board.aurora", "board.storm"]);
export const isArtBoard = (id?: string | null) => !!id && ART.has(id);
