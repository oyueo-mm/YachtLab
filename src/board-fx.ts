import type { Emitter, Lines, Ring } from "./dice3d/dice-fx";
import type { LandSound } from "./dice3d/dice-fx";
import { tr } from "./i18n/tm";

/**
 * Board upgrade effects (2026-11-26), one profile per board item. Data only (also read by the catalog).
 *
 *  Lv.1  the board's own surface (CSS).
 *  Lv.2  a living environment — src/play/board-scene.ts (each board its own procedural motion).
 *  Lv.3  Lv.2 plus local reactions at the real collision point and strength (board-scene.ts), and the
 *        big moments here: holding a die, a large straight, a yacht and a win (`react`), with quiet
 *        accent sounds.
 *
 * The layer sits under the dice canvas, never over pips, buttons or the score sheet, keeps a low
 * contrast, and is scaled by the effect budget (none for reduced motion; paused off screen / hidden).
 */
export type BoardReaction = { burst?: Emitter[]; ring?: Ring[]; lines?: Lines[]; sound?: LandSound };
import { BOARD_FX_TEXT as TEXT } from "./fx-texts";
import { live } from "./i18n/live";

export type BoardFxProfile = {
  lv2: string;
  lv3: string;
  /** Lv.2 environment and Lv.3 local reactions: procedural, per board, in src/play/board-scene.ts. */
  react: {
    /** Only the accent sound (once per throw); the visual landing reaction is the board's scene. */
    land?: BoardReaction;
    hold?: BoardReaction;
    grand: BoardReaction;
    /** Full house (NEXT-2 §5); without it the layer uses a lighter `grand`. */
    full?: BoardReaction;
    /** Upper bonus (FX-2 §5.1); without it the layer uses `grand` at the top of the board. */
    bonus?: BoardReaction;
    win: BoardReaction;
  };
};

const e = (shape: Emitter["shape"], colors: string[], n: number, o: Partial<Emitter> = {}): Emitter => ({ shape, colors, n, speed: [10, 30], life: [0.5, 0.9], size: [2, 4], ...o });
const ring = (color: string, radius: number, o: Partial<Ring> = {}): Ring => ({ color, radius, width: 1.5, life: 0.7, ...o });

const feltDust = (color: string) => e("dot", [color, "#ffffff"], 1, { speed: [2, 6], life: [3, 5], size: [1, 1.8], alpha: 0.25, drag: 0.1 });
const felt = (id: string, color: string, accent: string): BoardFxProfile => ({
  lv2: TEXT[id][0],
  lv3: TEXT[id][1],
  react: {
    hold: { burst: [e("dot", [accent], 3, { speed: [10, 30], life: [0.3, 0.5], alpha: 0.6 })] },
    grand: { burst: [e("star", [accent, "#ffffff"], 10, { speed: [40, 120], glow: true, life: [0.6, 1] })], ring: [ring(accent, 80, { width: 2, glow: true, life: 1 })], sound: "chime" },
    win: { burst: [e("star", [accent, "#ffffff", color], 18, { speed: [60, 160], glow: true, life: [0.8, 1.3] })], sound: "bell" },
  },
});

export const BOARD_FX: Record<string, BoardFxProfile> = live(() => ({
  "board.felt": felt("board.felt", "#1f4a36", "#b7f0cf"),
  "board.navy": {
    lv2: tr("달빛이 수면에서 반짝이며 길을 만들어요"), lv3: tr("떨어진 자리에서 물결이 퍼지고 물결이 지나간 달빛이 반짝여요"),
    react: {
      hold: { ring: [ring("#a6c7ff", 10, { life: 0.4 })] },
      grand: { ring: [ring("#cfe0ff", 90, { width: 2, glow: true, life: 1.1 }), ring("#a6c7ff", 60, { delay: 0.15, life: 1 })], sound: "chime" },
      win: { burst: [e("star", ["#cfe0ff", "#ffffff"], 16, { speed: [60, 150], glow: true, life: [0.8, 1.3] })], sound: "bell" },
    },
  },
  "board.christmas": {
    lv2: tr("눈이 내리고 위쪽 전구가 차례로 반짝여요"), lv3: tr("착지하면 눈이 튀고 작은 눈더미가 남아요. 세게 치면 전구가 번쩍여요"),
    react: {
      hold: { burst: [e("star", ["#ffe6a0"], 2, { speed: [10, 30], glow: true })] },
      grand: { burst: [e("snow", ["#ffffff", "#ffe6a0", "#e05a74"], 16, { speed: [50, 140], spin: 3, life: [0.8, 1.2] })], sound: "bell" },
      win: { burst: [e("snow", ["#ffffff", "#ffe6a0", "#7fd3a0", "#e05a74"], 26, { speed: [60, 180], spin: 3, life: [1, 1.6] })], sound: "bell" },
    },
  },
  "board.felt_red": felt("board.felt_red", "#5a1d1d", "#ffc4b5"),
  "board.felt_blue": felt("board.felt_blue", "#1d2f5a", "#bcd2ff"),
  "board.felt_purple": felt("board.felt_purple", "#3b2152", "#e2c6ff"),
  "board.felt_sand": felt("board.felt_sand", "#6b5a3e", "#ffe9c2"),
  "board.wood_oak": {
    lv2: tr("비스듬한 햇살 속에서 먼지가 떠다녀요"), lv3: tr("부딪힌 자리에서 나뭇결을 따라 울림이 퍼져요"),
    react: {
      land: { sound: "thud" },
      hold: { burst: [e("dot", ["#ffd9a0"], 3, { speed: [10, 25], life: [0.3, 0.5] })] },
      grand: { burst: [e("leaf", ["#e8a23c", "#c4632a", "#a9dd67"], 14, { speed: [50, 130], spin: 5, gravity: 40, life: [0.9, 1.3] })], sound: "whoosh" },
      win: { burst: [e("leaf", ["#e8a23c", "#c4632a", "#a9dd67", "#f2d06b"], 22, { speed: [60, 160], spin: 5, gravity: 40, life: [1, 1.6] })], sound: "chime" },
    },
  },
  "board.wood_walnut": {
    lv2: tr("촛불 빛이 일렁이고 가끔 불씨가 올라가요"), lv3: tr("부딪히면 나뭇결로 울림이 퍼지고 촛불이 흔들려요"),
    react: {
      land: { sound: "thud" },
      hold: { burst: [e("ember", ["#ffb870"], 2, { speed: [10, 25], glow: true })] },
      grand: { burst: [e("ember", ["#ffb870", "#ffe0b8"], 14, { speed: [40, 120], glow: true, gravity: -40, life: [0.8, 1.2] })], sound: "fire" },
      win: { burst: [e("ember", ["#ffb870", "#ffe0b8", "#ffffff"], 22, { speed: [60, 160], glow: true, gravity: -40, life: [1, 1.6] })], sound: "chime" },
    },
  },
  "board.leather_brown": {
    lv2: tr("광택이 오가고 바느질을 따라 빛이 돌아요"), lv3: tr("부딪힌 자리가 눌리고 가까운 바느질이 빛나요"),
    react: {
      hold: { ring: [ring("#f3d1a8", 9, { life: 0.35, dashed: true })] },
      grand: { ring: [ring("#f3d1a8", 70, { dashed: true, width: 2, glow: true, life: 1, square: true })], sound: "chime" },
      win: { ring: [ring("#f3d1a8", 110, { dashed: true, width: 2, glow: true, life: 1.4, square: true }), ring("#ffffff", 80, { delay: 0.15, dashed: true, glow: true, square: true })], burst: [e("star", ["#f3d1a8", "#ffffff"], 12, { speed: [60, 140], glow: true })], sound: "bell" },
    },
  },
  "board.leather_black": {
    lv2: tr("은빛 광택이 흐르고 바느질을 따라 은빛이 돌아요"), lv3: tr("부딪힌 자리가 눌리고 가까운 은빛 바느질이 빛나요"),
    react: {
      hold: { ring: [ring("#d8dde6", 9, { life: 0.35, dashed: true })] },
      grand: { ring: [ring("#d8dde6", 70, { dashed: true, width: 2, glow: true, life: 1, square: true })], sound: "coin" },
      win: { burst: [e("star", ["#ffffff", "#d8dde6"], 16, { speed: [60, 150], glow: true })], ring: [ring("#d8dde6", 110, { dashed: true, glow: true, square: true, life: 1.3 })], sound: "bell" },
    },
  },
  "board.marble": {
    lv2: tr("윤이 나는 돌 위로 빛이 천천히 지나며 결이 드러나요"), lv3: tr("부딪힌 자리에서 가까운 결을 따라 빛이 번져요"),
    // the scene (board-art/marble.ts) draws every visual; the profile only carries the accent sounds
    react: {
      grand: { sound: "crack" },
      win: { sound: "chime" },
    },
  },
  "board.ocean": {
    lv2: tr("얕은 물 밑에서 물결 빛 무늬가 일렁여요"), lv3: tr("떨어진 자리에 물보라가 튀고 물결이 빛 무늬를 흔들어요"),
    react: {
      hold: { ring: [ring("#9ff0ff", 10, { life: 0.4 })] },
      grand: { ring: [ring("#9ff0ff", 120, { width: 2.5, life: 1.3, glow: true }), ring("#72e0ff", 90, { delay: 0.2, width: 2, life: 1.2 })], sound: "whoosh" },
      win: { burst: [e("bubble", ["#bff3ff", "#ffffff"], 24, { speed: [30, 90], gravity: -60, life: [1, 1.6], size: [2, 5] })], ring: [ring("#9ff0ff", 150, { width: 2, glow: true, life: 1.5 })], sound: "whoosh" },
    },
  },
  "board.desert": {
    lv2: tr("모래 물결이 움직이고 모래바람이 지나가요"), lv3: tr("떨어진 자리가 패이고 모래가 튀며 주변 모래 물결이 밀려나요"),
    react: {
      hold: { burst: [e("dot", ["#ffd99a"], 3, { speed: [10, 30] })] },
      grand: { burst: [e("smoke", ["#ffd99a", "#e8b86a"], 10, { speed: [40, 100], grow: 2.5, alpha: 0.25, size: [8, 12], life: [0.9, 1.3] })], sound: "whoosh" },
      win: { burst: [e("star", ["#fff0c2", "#ffd99a"], 16, { speed: [60, 150], glow: true })], sound: "chime" },
    },
  },
  "board.ice": {
    lv2: tr("가장자리 서리가 자랐다 줄어들고 냉기가 흘러요"), lv3: tr("세게 부딪히면 얼음에 금이 가고 착지한 자리에 결정이 피어요"),
    react: {
      land: { sound: "ice" },
      hold: { burst: [e("crystal", ["#dafbff"], 2, { speed: [10, 25], glow: true })] },
      grand: { burst: [e("snow", ["#ffffff", "#c7f8ff"], 14, { speed: [50, 130], spin: 2 })], lines: [{ kind: "crack", color: "#c7f8ff", n: 8, length: 90, life: 1.3, width: 1.4, glow: true }], sound: "ice" },
      win: { burst: [e("snow", ["#ffffff", "#c7f8ff"], 24, { speed: [60, 170], spin: 2, life: [1, 1.5] })], sound: "ice" },
    },
  },
  "board.space": {
    lv2: tr("행성이 궤도를 돌고 별이 반짝이며 가끔 유성이 지나가요"), lv3: tr("부딪힌 자리가 중력원이 되어 별빛이 휘고, 한 번에 던진 점들이 별자리로 이어져요"),
    // the scene (board-art/space.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "orbit" },
      grand: { sound: "cosmic" },
      win: { sound: "cosmic" },
    },
  },
  "board.neon": {
    lv2: tr("신호가 배선을 따라 흐르고 접점이 차례로 켜져요"), lv3: tr("부딪힌 접점이 켜지고 신호가 이웃 회로로 번져요. 족보는 회로 전체를 밝혀요"),
    // the scene (board-art/neon.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "relay" },
      grand: { sound: "zap" },
      win: { sound: "zap" },
    },
  },
  "board.aurora": {
    lv2: tr("빛 커튼이 유체처럼 일렁이고 얼음 위에 반사돼요"), lv3: tr("부딪힌 자리로 빛 커튼이 휘어 당겨지고 무지갯빛 고리가 퍼져요. 큰 족보는 하늘 전체의 색이 바뀌어요"),
    // the scene (board-art/aurora.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "shimmer" },
      grand: { sound: "cosmic" },
      win: { sound: "cosmic" },
    },
  },
  "board.gold_table": {
    lv2: tr("반사광이 금속 위를 지나가고 세공 문양이 반짝여요"), lv3: tr("부딪힌 자리가 눌렸다 올라오고, 족보를 만들면 문양이 열리며 금빛이 퍼져요"),
    // the scene (board-art/gold.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "gild" },
      grand: { sound: "coin" },
      win: { sound: "bell" },
    },
  },
  "board.deep_sea": {
    lv2: tr("물빛이 천천히 일렁이고 해파리가 떠다니며 물고기 떼가 지나가요"), lv3: tr("부딪힌 자리에서 빛의 물결이 번져 플랑크톤과 해파리가 빛나고 물고기가 흩어졌다 모여요"),
    // the scene (board-art/deep.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "bubble" },
      grand: { sound: "bubble" },
      win: { sound: "whoosh" },
    },
  },
  /* ---------------- nature & element collection (2026-11-27) ---------------- */
  "board.storm": {
    lv2: tr("구름 그림자가 지나가고 비가 내리며 먼 번개가 바닥을 밝혀요"), lv3: tr("부딪힌 자리에 전하가 모였다 번개로 갈라지고, 가까운 충돌끼리는 방전선으로 이어져요"),
    // the scene (board-art/storm.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "zap" },
      grand: { sound: "zap" },
      win: { sound: "zap" },
    },
  },
  "board.meadow": {
    lv2: tr("보드 가득한 풀이 바람결에 물결쳐요"), lv3: tr("부딪힌 자리의 풀이 눕고 다시 일어나요"),
    react: {
      hold: { burst: [e("glow", ["#f4ffd6"], 2, { speed: [10, 25] })] },
      grand: { burst: [e("petal", ["#ffe36b", "#ffffff", "#ffb3c8"], 14, { speed: [40, 120], spin: 6, gravity: -10, life: [0.9, 1.4] })], sound: "whoosh" },
      win: { burst: [e("petal", ["#ffe36b", "#ffffff", "#ffb3c8", "#b7e07c"], 24, { speed: [50, 160], spin: 6, gravity: -14, life: [1.1, 1.7] })], sound: "chime" },
    },
  },
  "board.flower_field": {
    lv2: tr("꽃들이 흔들리고 꽃가루가 날려요"), lv3: tr("멈춘 자리에 꽃이 피고 부딪힌 주변 꽃이 흔들려요"),
    react: {
      hold: { burst: [e("flower", ["#ffb3c8"], 1, { speed: [5, 10], life: [0.5, 0.7], size: [4, 6] })] },
      grand: { burst: [e("flower", ["#ff8fb0", "#ffd36b", "#c9a0ff"], 10, { speed: [40, 120], spin: 2, life: [0.9, 1.3], size: [5, 8] })], sound: "chime" },
      win: { burst: [e("petal", ["#ff8fb0", "#ffd36b", "#ffffff", "#c9a0ff"], 30, { speed: [50, 170], spin: 6, gravity: 20, life: [1.2, 1.8] })], sound: "bell" },
    },
  },
  "board.sakura": {
    lv2: tr("돌풍이 지나가며 꽃잎이 떨어져 쌓이고 꽃가지가 흔들려요"), lv3: tr("부딪힌 자리에서 꽃잎이 소용돌이로 모였다 주사위 둘레로 퍼지고 착지한 자리에 꽃이 피어요"),
    // the scene (board-art/sakura.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "petal" },
      grand: { sound: "petal" },
      win: { sound: "bell" },
    },
  },
  "board.forest": {
    lv2: tr("나뭇잎 사이 햇살이 흔들리고 반딧불이가 날아다녀요"), lv3: tr("착지한 자리에 새싹이 돋고 빛이 퍼지며 반딧불이가 흩어져요"),
    react: {
      hold: { burst: [e("glow", ["#eaff9e"], 2, { speed: [8, 20], glow: true })] },
      grand: { burst: [e("glow", ["#eaff9e", "#fff6b0"], 16, { speed: [20, 80], glow: true, gravity: -20, life: [1.2, 1.8], size: [2, 3.5] })], sound: "chime" },
      win: { burst: [e("glow", ["#eaff9e", "#fff6b0"], 26, { speed: [30, 120], glow: true, gravity: -25, life: [1.4, 2.2], size: [2, 4] }), e("leaf", ["#6fae6a", "#a9dd67", "#d0b15a"], 12, { speed: [60, 150], spin: 6, gravity: 40 })], sound: "bell" },
    },
  },
  /* ---------------- COSMETIC-COLLECTION-2 (2026-12-03): 디저트 카페 · 고요한 정원 ---------------- */
  "board.cafe": {
    lv2: TEXT["board.cafe"][0], lv3: TEXT["board.cafe"][1],
    react: {
      land: { sound: "pop" },
      hold: { burst: [e("dot", ["#ffffff", "#ffd3de"], 3, { speed: [10, 30], life: [0.3, 0.5], alpha: 0.7 })] },
      grand: { burst: [e("chip", ["#ff7aa2", "#7ad0ff", "#ffd24d", "#8be28b", "#c79bff"], 14, { speed: [50, 130], spin: 8, gravity: 160, life: [0.7, 1.1] })], ring: [ring("#ffd3de", 80, { width: 2, glow: true, life: 1 })], sound: "chime" },
      win: { burst: [e("chip", ["#ff7aa2", "#7ad0ff", "#ffd24d", "#8be28b", "#c79bff"], 26, { speed: [60, 170], spin: 9, gravity: 180, life: [0.9, 1.4] }), e("heart", ["#ffb7c9", "#ffffff"], 8, { speed: [30, 90], gravity: -30, life: [1, 1.5] })], sound: "bell" },
    },
  },
  "board.zen_garden": {
    lv2: TEXT["board.zen_garden"][0], lv3: TEXT["board.zen_garden"][1],
    // the scene (board-art/zen.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "thud" },
      grand: { sound: "thud" },
      win: { sound: "bell" },
    },
  },
  "board.volcano": {
    lv2: tr("균열 속 용암과 아래쪽 용암 강의 지각 조각이 흐름을 타고 흘러요"), lv3: tr("부딪힌 자리에 분화구가 열려 용암 폭탄이 튀고, 강이 솟구쳐 지각이 깨져요"),
    react: {
      land: { sound: "fire" },
      hold: { burst: [e("ember", ["#ffb067"], 2, { speed: [15, 30], glow: true })] },
      grand: { burst: [e("flame", ["#ff6a1a", "#ffb067", "#ffe0a8"], 14, { speed: [80, 200], gravity: 220, glow: true, life: [0.6, 1] })], lines: [{ kind: "crack", color: "#ff7a2a", n: 8, length: 90, life: 1.3, width: 1.8, glow: true }], sound: "fire" },
      win: { burst: [e("flame", ["#ff6a1a", "#ffb067", "#ffe0a8"], 24, { speed: [100, 240], gravity: 240, glow: true, life: [0.7, 1.2] }), e("smoke", ["#4a2a20"], 8, { speed: [20, 50], grow: 2.5, alpha: 0.3, size: [8, 12], life: [1, 1.5] })], sound: "fire" },
    },
  },
  /* ---------------- COSMETIC-COLLECTION-2 (catalog rev 7) ---------------- */
  "board.arcade_screen": {
    lv2: TEXT["board.arcade_screen"][0], lv3: TEXT["board.arcade_screen"][1],
    react: {
      land: { sound: "spark" },
      hold: { burst: [e("spark", ["#35f0ff"], 2, { speed: [15, 30], glow: true, size: [2, 3] })] },
      grand: { burst: [e("spark", ["#35f0ff", "#ff2e93", "#ffe36e"], 14, { speed: [80, 200], gravity: 120, glow: true, life: [0.4, 0.7], size: [2, 4] })], ring: [ring("#35f0ff", 110, { square: true, width: 2.5, glow: true, life: 1 })], sound: "spark" },
      win: { burst: [e("spark", ["#35f0ff", "#ff2e93", "#ffe36e", "#7dff8a"], 26, { speed: [90, 240], gravity: 140, glow: true, life: [0.5, 0.9], size: [2, 4] })], ring: [ring("#ff2e93", 150, { square: true, width: 2.5, glow: true, life: 1.3 })], sound: "coin" },
    },
  },
  "board.ink_landscape": {
    lv2: TEXT["board.ink_landscape"][0], lv3: TEXT["board.ink_landscape"][1],
    // the scene (board-art/ink.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "whoosh" },
      grand: { sound: "whoosh" },
      win: { sound: "bell" },
    },
  },
  "board.gold_vault": {
    lv2: TEXT["board.gold_vault"][0], lv3: TEXT["board.gold_vault"][1],
    // the scene (board-art/vault.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "gild" },
      grand: { sound: "coin" },
      win: { sound: "coin" },
    },
  },
  "board.silver_plate": {
    lv2: TEXT["board.silver_plate"][0], lv3: TEXT["board.silver_plate"][1],
    // the scene (board-art/metal.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "glass" },
      grand: { sound: "shimmer" },
      win: { sound: "bell" },
    },
  },
  "board.bronze_plate": {
    lv2: TEXT["board.bronze_plate"][0], lv3: TEXT["board.bronze_plate"][1],
    react: {
      land: { sound: "gild" },
      grand: { sound: "coin" },
      win: { sound: "bell" },
    },
  },
  "board.neon_grid": {
    lv2: TEXT["board.neon_grid"][0], lv3: TEXT["board.neon_grid"][1],
    // the scene (board-art/grid.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "relay" },
      grand: { sound: "zap" },
      win: { sound: "zap" },
    },
  },
  "board.sea_chart": {
    lv2: TEXT["board.sea_chart"][0], lv3: TEXT["board.sea_chart"][1],
    // the scene (board-art/chart.ts) draws every visual; the profile only carries the accent sounds
    react: {
      land: { sound: "whoosh" },
      grand: { sound: "whoosh" },
      win: { sound: "bell" },
    },
  },
  "board.heaven": {
    lv2: TEXT["board.heaven"][0], lv3: TEXT["board.heaven"][1],
    // the WebGL2 scene (src/play/nextgfx/scenes/celestial2) and its Canvas2D twin (celestial-overlay.ts) draw every visual; the profile carries the accent sounds and a soft gold glow of the big moments
    react: {
      land: { sound: "chime" },
      grand: { burst: [e("petal", ["#ffffff", "#fff3c4", "#ffe9a0"], 14, { speed: [30, 90], gravity: 30, life: [0.9, 1.5], size: [2, 4], spin: 5, drag: 0.4 })], ring: [ring("#ffe9a0", 70, { width: 2, life: 1.1, glow: true })], sound: "chime" },
      win: { burst: [e("petal", ["#ffffff", "#ffe9a0"], 24, { speed: [40, 120], gravity: 30, life: [1, 1.8], size: [2, 4.4], spin: 5, drag: 0.4 })], ring: [ring("#ffe9a0", 90, { width: 2.4, life: 1.3, glow: true })], sound: "bell" },
    },
  },
  "board.hell": {
    lv2: TEXT["board.hell"][0], lv3: TEXT["board.hell"][1],
    react: {
      land: { sound: "fire" },
      grand: { burst: [e("ember", ["#ffcf45", "#ff6a29", "#dc3725"], 16, { speed: [30, 100], gravity: -40, life: [0.7, 1.2], size: [1.8, 3.4], glow: true })], ring: [ring("#ff6a2a", 70, { width: 2, life: 1, glow: true })], sound: "fire" },
      win: { burst: [e("ember", ["#ffd27a", "#ff6a29"], 26, { speed: [40, 130], gravity: -30, life: [0.9, 1.6], size: [1.8, 4], glow: true })], ring: [ring("#ff6a2a", 90, { width: 2.4, life: 1.2, glow: true })], sound: "bell" },
    },
  },
}));

export const boardFx = (id: string | undefined | null): BoardFxProfile | null => (id ? BOARD_FX[id] ?? null : null);
