import type { DieSpec, SceneId } from "./die-art";
import type { SymbolKind } from "./symbol-art";

/**
 * The artwork of every emote that is drawn by YachtDiceLab instead of using a Unicode emoji
 * (EMOTE-CATALOG-2). Keyed by emote id. A rarity shows in the staging: common = a face and one gesture,
 * rare = a character design with a simple prop, epic = a stronger prop and its own motion, legendary =
 * original designs with effects, mythic = a whole scene.
 */
export type EmoteArtDef = { spec?: DieSpec; scene?: SceneId; /** EMOTE-SYMBOL-1: one of the red mark emotes (symbol-art.tsx) instead of a die character. */ symbol?: SymbolKind; /** DIE-DESIGN-2: the emote is drawn by the original-C character engine (src/emote-art/die-c) instead of a die spec. */ dieC?: string };

export const EMOTE_ART: Record<string, EmoteArtDef> = {
  // free
  "emote.pensive": { spec: { eyes: "lid", brows: "worried", mouth: "dip", motion: "dl-sag" } },
  // common
  "emote.hope_hands": { spec: { eyes: "wideUp", brows: "worried", mouth: "tiny", extras: ["blush", "pray"], motion: "dl-bob" } },
  "emote.glitter_eyes": { spec: { eyes: "sparkle", mouth: "omega", extras: ["blush", "twinkles"] } },
  "emote.banzai": { spec: { body: "cream", eyes: "happy", mouth: "grin", extras: ["armsUp", "confetti"], motion: "dl-hop" } },
  "emote.heart_die": { spec: { body: "pink", eyes: "heart", mouth: "smile", extras: ["blush", "hearts"], motion: "dl-beat" } },
  "emote.wave_hi": { spec: { eyes: "dot", mouth: "smile", extras: ["blush", "waveHand"], motion: "dl-bob" } },
  "emote.sigh_puff": { spec: { body: "pale", eyes: "closed", brows: "worried", mouth: "tiny", extras: ["puff"], motion: "dl-sag" } },
  "emote.teary": { spec: { eyes: "teary", brows: "worried", mouth: "quiver", extras: ["tears"], motion: "dl-quiver" } },
  "emote.steaming": { spec: { body: "pink", eyes: "glare", brows: "angry", mouth: "grit", extras: ["steam"], motion: "dl-quiver" } },
  "emote.mull_over": { spec: { eyes: "side", mouth: "flat", extras: ["thinkBubble", "chinHand"], motion: "dl-tilt" } },
  "emote.wait_tap": { spec: { body: "cream", eyes: "dot", mouth: "flat", extras: ["hourglass", "tapFoot"], motion: "dl-sway" } },
  "emote.tongue_out": { spec: { eyes: "wink", mouth: "tongue", extras: ["blush"], motion: "dl-sway" } },
  "emote.wink_pose": { spec: { eyes: "wink", mouth: "smile", extras: ["twinkleOne", "blush"], motion: "dl-bob" } },
  // rare
  "emote.star_struck": { spec: { body: "cream", eyes: "star", mouth: "grin", extras: ["stars"], motion: "dl-bob" } },
  "emote.v_sign": { spec: { body: "mint", eyes: "happy", mouth: "smile", extras: ["blush", "vHand", "twinkles"], motion: "dl-hop" } },
  "emote.jaw_drop": { spec: { eyes: "wide", brows: "raised", mouth: "bigopen", extras: ["shockLines"], motion: "dl-jolt" } },
  "emote.knocked_out": { spec: { body: "pale", eyes: "x", mouth: "wavy", extras: ["orbitStars"], motion: "dl-topple" } },
  "emote.rain_cloud": { spec: { body: "sky", eyes: "lid", brows: "worried", mouth: "frown", extras: ["rainCloud"], motion: "dl-sag" } },
  "emote.cold_sweat": { spec: { body: "sky", eyes: "wide", brows: "worried", mouth: "wavy", extras: ["sweatMany"], motion: "dl-quiver" } },
  "emote.flex_die": { spec: { eyes: "glare", brows: "angry", mouth: "grin", extras: ["flexArms", "glints"], motion: "dl-flexpuff" } },
  "emote.dizzy_spin": { spec: { body: "mint", eyes: "spiral", mouth: "wavy", extras: ["orbitStars"], motion: "dl-spinbody" } },
  "emote.bow_nod": { spec: { eyes: "closed", mouth: "smile", extras: ["blush", "twinkles"], motion: "dl-nod" } },
  "emote.siren_alert": { spec: { body: "pink", eyes: "wide", brows: "worried", mouth: "open", extras: ["siren"], motion: "dl-quiver" } },
  // epic
  "emote.head_pop": { spec: { eyes: "wide", brows: "raised", mouth: "open", extras: ["cracks", "pieces", "shockLines"], motion: "dl-swell" } },
  "emote.magma_die": { spec: { body: "red", eyes: "glare", brows: "angry", mouth: "grit", extras: ["lava", "steam"], motion: "dl-boil" } },
  "emote.heart_pound": { spec: { eyes: "wide", brows: "worried", mouth: "tiny", extras: ["pulse", "heartMini"], motion: "dl-beat" } },
  "emote.gold_medal": { spec: { eyes: "happy", mouth: "grin", extras: ["medal", "twinkles"], motion: "dl-hop" } },
  "emote.standing_ovation": { spec: { body: "cream", eyes: "happy", mouth: "grin", extras: ["clapHands", "confetti"], motion: "dl-hop" } },
  "emote.comeback_flame": { spec: { eyes: "glare", brows: "angry", mouth: "grin", behind: ["auraFire"], extras: ["chevrons"], motion: "dl-rise-up" } },
  "emote.ghost_die": { spec: { body: "ghost", eyes: "dot", mouth: "tiny", noPips: true, behind: ["ghostTail"], extras: ["wisps"], motion: "dl-float" } },
  "emote.hug_die": { spec: { body: "pink", eyes: "happy", mouth: "smile", extras: ["blush", "hugArms", "hearts"], motion: "dl-sway" } },
  // legendary
  "emote.yacht_row": { scene: "yacht_row" },
  "emote.golden_six": { scene: "golden_six" },
  "emote.reversal_bolt": { spec: { eyes: "glare", brows: "angry", mouth: "grin", behind: ["boltBig"], extras: ["vs", "glints"], motion: "dl-flip" } },
  "emote.lucky_halo": { spec: { body: "cream", eyes: "happy", mouth: "smile", behind: ["wings"], extras: ["halo", "clovers", "twinkles", "blush"], motion: "dl-float" } },
  "emote.challenge_flame": { spec: { body: "dark", eyes: "flame", brows: "angry", mouth: "grit", behind: ["auraFire"], extras: ["fistUp", "vs"], motion: "dl-flexpuff" } },
  // mythic
  "emote.yacht_voyage": { scene: "yacht_voyage" },
  "emote.dice_galaxy": { scene: "dice_galaxy" },
  "emote.champion_crown": { spec: { body: "gold", eyes: "happy", mouth: "grin", extras: ["crown", "trophyMini", "fireworks", "twinkles"], motion: "dl-hop" } },
};
/** EMOTE-SYMBOL-1: the five mark emotes, one red outlined family (ids, tiers and levels unchanged). Kept apart from the die artwork. */
export const SYMBOL_ART: Record<string, SymbolKind> = {
  "emote.question": "question",
  "emote.double_question": "double_question",
  "emote.exclaim": "exclaim",
  "emote.double_exclaim": "double_exclaim",
  "emote.interrobang": "interrobang",
};
/** DIE-DESIGN-2: these 14 are drawn and acted in the original C style; the entries above stay as the fallback (ids, tiers, levels unchanged). */
import { isDieC } from "./die-c/play";
export const emoteArt = (id: string): EmoteArtDef | null => {
  const slug = id.startsWith("emote.") ? id.slice(6) : "";
  if (slug && isDieC(slug)) return { dieC: slug };
  return EMOTE_ART[id] ?? (SYMBOL_ART[id] ? { symbol: SYMBOL_ART[id] } : null);
};
