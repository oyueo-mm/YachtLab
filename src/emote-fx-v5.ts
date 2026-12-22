import type { Emitter } from "./dice3d/dice-fx";
import { t, type MessageKey } from "./i18n/messages";
import type { EmoteFx } from "./emote-fx";
import { live } from "./i18n/live";


/**
 * Lv.3 particles and sound names of the 2026-12 emotes (EMOTE-CATALOG-2). Lv.2 motion lives in the artwork itself
 * (src/emote-art/die-art.css). Sounds are synthesized in src/sound.ts (EMOTE_VOICES, same names).
 * Particle counts are small and scale with the effect budget (COSMETIC-PERF): a rare emote bursts ≈ 6–10 particles,
 * a mythic one at most ≈ 30, and the canvas is freed ≈ 1.6 s later like every other emote.
 */
const p = (shape: Emitter["shape"], colors: string[], n: number, o: Partial<Emitter> = {}): Emitter => ({ shape, colors, n, speed: [30, 70], life: [0.5, 0.9], size: [2.5, 5], ...o });
const confetti = ["#ff6b6b", "#ffd43b", "#4dabf7", "#69db7c", "#f783ac", "#9775fa"];
const gold = ["#ffd43b", "#fff3bf", "#fcc419"];
/** `anim` is the emote's own name: its motion is part of the artwork (no wrapper keyframe), but every emote keeps a distinct design key. */
const fx = (burst: Emitter[], voice: string): EmoteFx => ({ anim: voice, burst, voice });

export const EMOTE_FX_V5: Record<string, EmoteFx> = {
  // free (Lv.2 look only, no Lv.3): a sigh-like voice for the sound setting
  "emote.pensive": { anim: "pensive", voice: "pensive" },
  "emote.hope_hands": fx([p("glow", ["#fff3bf", "#ffffff"], 6, { speed: [10, 30], gravity: -30, glow: true, size: [4, 7] }), p("star", ["#ffd43b"], 3, { speed: [20, 50], glow: true })], "hope_hands"),
  "emote.glitter_eyes": fx([p("star", ["#fff3bf", "#ffffff", "#ffd43b"], 10, { speed: [30, 80], glow: true })], "glitter_eyes"),
  "emote.banzai": fx([p("chip", confetti, 16, { speed: [60, 140], gravity: 170, spin: 9 })], "banzai"),
  "emote.heart_die": fx([p("heart", ["#ff8fab", "#ffd6e0", "#ff5d83"], 7, { gravity: -50, speed: [15, 45] })], "heart_die"),
  "emote.wave_hi": fx([p("star", ["#fff3bf", "#ffffff"], 6, { speed: [30, 70], glow: true })], "wave_hi"),
  "emote.sigh_puff": fx([p("cloud", ["#e9ecef", "#ffffff"], 5, { speed: [10, 25], grow: 2.2, alpha: 0.6, size: [4, 7] })], "sigh_puff"),
  "emote.teary": fx([p("drop", ["#74c0fc", "#a5d8ff"], 9, { speed: [10, 30], gravity: 260, life: [0.6, 0.9] })], "teary"),
  "emote.steaming": fx([p("smoke", ["#ffffff", "#e9ecef"], 6, { gravity: -90, speed: [20, 45], grow: 2.2, alpha: 0.65 })], "steaming"),
  "emote.mull_over": fx([p("bubble", ["#adb5bd", "#dee2e6"], 4, { gravity: -60, speed: [10, 20], size: [2, 5], life: [0.8, 1.1] })], "mull_over"),
  "emote.wait_tap": fx([p("dot", ["#f2c443", "#ffe08a"], 7, { speed: [10, 25], gravity: 120, life: [0.6, 0.9], size: [1.5, 3] })], "wait_tap"),
  "emote.tongue_out": fx([p("star", ["#ff8fab", "#fff3bf"], 5, { speed: [30, 70], glow: true })], "tongue_out"),
  "emote.wink_pose": fx([p("star", ["#fff3bf", "#ffffff"], 6, { speed: [30, 75], glow: true })], "wink_pose"),
  "emote.star_struck": fx([p("star", ["#ffd43b", "#fff3bf", "#ffffff"], 12, { speed: [40, 100], glow: true })], "star_struck"),
  "emote.v_sign": fx([p("star", ["#ffd43b", "#ffffff"], 8, { speed: [40, 90], glow: true }), p("chip", confetti, 5, { speed: [50, 100], gravity: 160, spin: 8 })], "v_sign"),
  "emote.jaw_drop": fx([p("dot", ["#ffffff", "#ffe066"], 8, { speed: [60, 120], life: [0.25, 0.45] })], "jaw_drop"),
  "emote.knocked_out": fx([p("star", ["#ffd43b", "#ffffff"], 6, { speed: [15, 40], glow: true, spin: 5 })], "knocked_out"),
  "emote.rain_cloud": fx([p("drop", ["#74c0fc", "#a5d8ff"], 12, { speed: [10, 25], gravity: 320, life: [0.5, 0.8] })], "rain_cloud"),
  "emote.cold_sweat": fx([p("drop", ["#74c0fc", "#d0ebff"], 7, { speed: [30, 60], gravity: 240, life: [0.4, 0.7] })], "cold_sweat"),
  "emote.flex_die": fx([p("spark", ["#ffe066", "#ffffff"], 8, { speed: [60, 110], life: [0.25, 0.4], glow: true })], "flex_die"),
  "emote.dizzy_spin": fx([p("star", ["#ffd43b", "#74c0fc", "#f783ac"], 8, { speed: [20, 50], spin: 7, glow: true })], "dizzy_spin"),
  "emote.bow_nod": fx([p("glow", ["#fff3bf", "#ffffff"], 5, { speed: [10, 30], gravity: -30, glow: true, size: [4, 7] })], "bow_nod"),
  "emote.siren_alert": fx([p("spark", ["#ff6b6b", "#ffffff"], 8, { speed: [60, 120], life: [0.2, 0.35], glow: true })], "siren_alert"),
  "emote.head_pop": fx([p("shard", ["#ffffff", "#dee2e6", "#ffe066"], 12, { speed: [90, 170], life: [0.4, 0.7], spin: 10, gravity: 140 }), p("smoke", ["#ffffff"], 5, { speed: [20, 40], grow: 2.4, alpha: 0.6 })], "head_pop"),
  "emote.magma_die": fx([p("ember", ["#ff922b", "#ffd43b", "#fa5252"], 10, { gravity: -70, speed: [20, 50], glow: true, life: [0.5, 0.9] }), p("smoke", ["#ffc9c9", "#ffffff"], 5, { gravity: -100, speed: [20, 40], grow: 2.2, alpha: 0.6 })], "magma_die"),
  "emote.heart_pound": fx([p("heart", ["#ff4770", "#ff8fab"], 6, { speed: [30, 60], gravity: -20, life: [0.5, 0.8] }), p("dot", ["#ff4770"], 6, { speed: [50, 90], life: [0.25, 0.4] })], "heart_pound"),
  "emote.gold_medal": fx([p("star", gold, 10, { speed: [40, 90], glow: true }), p("flake", ["#fcc419"], 6, { speed: [40, 90], gravity: 200, spin: 10 })], "gold_medal"),
  "emote.standing_ovation": fx([p("chip", confetti, 16, { speed: [60, 130], gravity: 170, spin: 9 }), p("spark", ["#ffe066", "#ffffff"], 6, { speed: [60, 110], life: [0.25, 0.4], glow: true })], "standing_ovation"),
  "emote.comeback_flame": fx([p("flame", ["#ff922b", "#ffd43b", "#fa5252"], 12, { gravity: -150, speed: [20, 50], life: [0.4, 0.8], size: [4, 8], glow: true }), p("ember", ["#ffd43b"], 8, { gravity: -100, speed: [30, 60], glow: true })], "comeback_flame"),
  "emote.ghost_die": fx([p("glow", ["#9ad7ff", "#c3b6ff", "#ffffff"], 8, { speed: [10, 30], gravity: -50, glow: true, size: [4, 8], life: [0.8, 1.2] })], "ghost_die"),
  "emote.hug_die": fx([p("heart", ["#ff8fab", "#ffd6e0", "#ff5d83"], 9, { gravity: -45, speed: [20, 55] })], "hug_die"),
  "emote.yacht_row": fx([p("star", gold, 12, { speed: [60, 130], glow: true }), p("chip", ["#fff7d6", "#ffd43b", "#ff6b6b"], 14, { speed: [70, 150], gravity: 170, spin: 10 })], "yacht_row"),
  "emote.golden_six": fx([p("star", ["#fff3bf", "#ffd43b", "#ffffff"], 14, { speed: [40, 110], glow: true }), p("prism", gold, 6, { speed: [30, 70], spin: 6, glow: true })], "golden_six"),
  "emote.reversal_bolt": fx([p("spark", ["#ffe066", "#ffffff", "#74c0fc"], 14, { speed: [90, 170], life: [0.15, 0.3], glow: true }), p("star", ["#ffe066"], 6, { speed: [40, 90], glow: true })], "reversal_bolt"),
  "emote.lucky_halo": fx([p("leaf", ["#51cf66", "#94d82d"], 9, { speed: [30, 70], spin: 6, gravity: 40 }), p("star", ["#fff3bf", "#ffd43b"], 8, { speed: [30, 80], glow: true })], "lucky_halo"),
  "emote.challenge_flame": fx([p("flame", ["#ff922b", "#ffd43b", "#fa5252"], 12, { gravity: -130, speed: [20, 50], life: [0.4, 0.7], size: [4, 7], glow: true }), p("spark", ["#ffd43b", "#ffffff"], 8, { speed: [70, 130], life: [0.2, 0.35], glow: true })], "challenge_flame"),
  "emote.yacht_voyage": fx([p("drop", ["#74c0fc", "#d0ebff", "#ffffff"], 14, { speed: [50, 110], gravity: 220 }), p("bubble", ["#d0ebff"], 6, { gravity: -50 }), p("star", ["#fff3bf", "#ffd43b"], 6, { speed: [30, 70], glow: true })], "yacht_voyage"),
  "emote.dice_galaxy": fx([p("star", ["#fff3bf", "#ffffff", "#d0bfff", "#99e9f2"], 18, { speed: [40, 120], glow: true, life: [0.6, 1.1] }), p("prism", ["#d0bfff", "#99e9f2"], 6, { speed: [30, 70], spin: 6, glow: true, hue: true })], "dice_galaxy"),
  "emote.champion_crown": fx([p("star", gold, 14, { speed: [50, 120], glow: true }), p("chip", confetti, 14, { speed: [70, 140], gravity: 170, spin: 9 }), p("spark", ["#ffe066", "#ffffff"], 8, { speed: [70, 130], life: [0.25, 0.4], glow: true })], "champion_crown"),
};

/** What Lv.2 / Lv.3 add, from the i18n catalogue (LANG-1 keys `social.emote.<slug>.lv2|lv3`). */
export const EMOTE_LEVEL_TEXT_V5: Record<string, [string, string]> = live(() => (Object.fromEntries(
  Object.keys(EMOTE_FX_V5).map((id) => {
    const slug = id.slice("emote.".length);
    return [id, [t(`social.emote.${slug}.lv2` as MessageKey), t(`social.emote.${slug}.lv3` as MessageKey)]];
  }),
)));
