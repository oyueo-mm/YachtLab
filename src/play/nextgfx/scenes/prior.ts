import type { NextBoard } from "./index";
import { DeepScene } from "./deep";
import { zenScene } from "./zen";
import { SakuraScene } from "./sakura";
import { VolcanoScene } from "./volcano";
import { goldScene } from "./gold";
import { MeadowScene } from "./meadow";
import { InkScene } from "./ink";
import { IceScene } from "./ice";
import { DesertScene } from "./desert";
import { OceanScene } from "./ocean";
import { ForestScene } from "./forest";
import { FlowersScene } from "./flowers";
import { neonScene } from "./neon";
import { stormScene } from "./storm";
import { marbleScene } from "./marble";
import { chartScene } from "./chart";
import { vaultScene } from "./vault";
import { silverScene } from "./metal";
import { MATERIALS, materialScene } from "./material";
import { cafeScene, cafeScene1 } from "./cafe";
import { ZenSceneV1 } from "./zen-v1";
import { neonSceneV1 } from "./neon-v1";
import { arcadeV1Scene } from "./arcade-v1";
import { chartSceneV1 } from "./chart-v1";
import { silverSceneV1, bronzeSceneV1 } from "./metal-v1";

/**
 * NATURE-WORLD-8 (D-1734): the scenes the game drew before the real-time 3D places took over, as ".v2". Kept so that the lab can put the earlier picture next to
 * the board in use; only the lab imports this file, so the game's board chunk does not carry them.
 */
export const PRIOR_BOARDS: NextBoard[] = [
  { id: "board.deep_sea.v2", factory: () => new DeepScene() },
  { id: "board.zen_garden.v2", factory: zenScene },
  { id: "board.sakura.v2", factory: () => new SakuraScene() },
  { id: "board.meadow.v2", factory: () => new MeadowScene() },
  { id: "board.ink_landscape.v2", factory: () => new InkScene() },
  { id: "board.ice.v2", factory: () => new IceScene() },
  { id: "board.desert.v2", factory: () => new DesertScene() },
  { id: "board.ocean.v2", factory: () => new OceanScene() },
  { id: "board.forest.v2", factory: () => new ForestScene() },
  { id: "board.flower_field.v2", factory: () => new FlowersScene() },
  { id: "board.neon.v2", factory: neonScene },
  { id: "board.storm.v2", factory: stormScene },
  { id: "board.volcano.v2", factory: () => new VolcanoScene() },
  { id: "board.gold_table.v2", factory: goldScene },
  { id: "board.marble.v2", factory: marbleScene },
  { id: "board.cafe.v2", factory: cafeScene },
  { id: "board.sea_chart.v2", factory: chartScene },
  { id: "board.gold_vault.v2", factory: vaultScene },
  { id: "board.silver_plate.v2", factory: silverScene },
  ...MATERIALS.map((m) => ({ id: `${m.id}.v2`, factory: () => materialScene(m) })),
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
