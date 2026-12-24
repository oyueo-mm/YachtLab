import type { SceneFactory } from "../core";
import { DeepScene } from "./deep";
import { zenScene } from "./zen";
import { ZenSceneV1 } from "./zen-v1";
import { SakuraScene } from "./sakura";
import { MeadowScene } from "./meadow";
import { InkScene } from "./ink";
import { IceScene } from "./ice";
import { DesertScene } from "./desert";
import { VolcanoScene } from "./volcano";
import { OceanScene } from "./ocean";
import { ForestScene } from "./forest";
import { FlowersScene } from "./flowers";
import { spaceScene } from "./space";
import { neonScene } from "./neon";
import { neonSceneV1 } from "./neon-v1";
import { auroraScene } from "./aurora";
import { stormScene } from "./storm";
import { goldScene } from "./gold";
import { marbleScene } from "./marble";
import { cafeScene, cafeScene1 } from "./cafe";
import { arcadeScene } from "./arcade";
import { arcadeV1Scene } from "./arcade-v1";
import { chartSceneV1 } from "./chart-v1";
import { chartScene } from "./chart";
import { vaultScene } from "./vault";
import { gridScene } from "./grid";
import { silverScene, bronzeScene } from "./metal";
import { silverSceneV1, bronzeSceneV1 } from "./metal-v1";
import { MATERIALS, materialScene } from "./material";
import { CELESTIAL2_BOARDS } from "./celestial2";

export type NextBoard = {
  id: string;
  factory: SceneFactory;
  /** Drawing-buffer pixels per CSS pixel by effect tier (0 best) and device pixel ratio, for a board whose pictures need more than the usual (src/play/next-board-mount.ts). */
  density?: (tier: number, dpr: number) => number;
};
/** The boards that have a WebGL2 scene (names and notes for the admin lab: src/lab/nextgfx/labtext.ts). */
export const NEXT_BOARDS: NextBoard[] = [
  { id: "board.deep_sea", factory: () => new DeepScene() },
  { id: "board.zen_garden", factory: zenScene },
  { id: "board.sakura", factory: () => new SakuraScene() },
  { id: "board.meadow", factory: () => new MeadowScene() },
  { id: "board.ink_landscape", factory: () => new InkScene() },
  { id: "board.ice", factory: () => new IceScene() },
  { id: "board.desert", factory: () => new DesertScene() },
  { id: "board.volcano", factory: () => new VolcanoScene() },
  { id: "board.ocean", factory: () => new OceanScene() },
  { id: "board.forest", factory: () => new ForestScene() },
  { id: "board.flower_field", factory: () => new FlowersScene() },
  { id: "board.space", factory: spaceScene },
  { id: "board.neon", factory: neonScene },
  { id: "board.aurora", factory: auroraScene },
  { id: "board.storm", factory: stormScene },
  { id: "board.gold_table", factory: goldScene },
  { id: "board.marble", factory: marbleScene },
  { id: "board.cafe", factory: cafeScene },
  { id: "board.arcade_screen", factory: arcadeScene },
  { id: "board.sea_chart", factory: chartScene },
  { id: "board.gold_vault", factory: vaultScene },
  { id: "board.neon_grid", factory: gridScene },
  { id: "board.silver_plate", factory: silverScene },
  { id: "board.bronze_plate", factory: bronzeScene },
  ...MATERIALS.map((m) => ({ id: m.id, factory: () => materialScene(m) })),
  // CELESTIAL-INFERNAL-3: 천국·지옥 (mythic, always on sale)
  ...CELESTIAL2_BOARDS,
];

/** Lab-only first drafts kept for before/after comparison (never mounted by the game, never in NEXT_BOARDS). */
export const LAB_COMPARE_BOARDS: NextBoard[] = [
  { id: "board.arcade_screen.v1", factory: arcadeV1Scene },
  { id: "board.sea_chart.v1", factory: chartSceneV1 },
  { id: "board.silver_plate.v1", factory: silverSceneV1 },
  { id: "board.bronze_plate.v1", factory: bronzeSceneV1 },
  { id: "board.cafe_v1", factory: cafeScene1 },
  { id: "board.neon.v1", factory: neonSceneV1 },
  { id: "board.zen_garden.v1", factory: () => new ZenSceneV1() },
];
