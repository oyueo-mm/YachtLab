import type { SceneFactory } from "../core";
import { DeepScene } from "./deep";
import { ZenScene } from "./zen";
import { SakuraScene } from "./sakura";
import { MeadowScene } from "./meadow";
import { InkScene } from "./ink";
import { IceScene } from "./ice";
import { DesertScene } from "./desert";
import { VolcanoScene } from "./volcano";
import { OceanScene } from "./ocean";
import { ForestScene } from "./forest";
import { FlowersScene } from "./flowers";

export type NextBoard = { id: string; factory: SceneFactory };
/** The boards that have a WebGL2 scene (names and notes for the admin lab: src/lab/nextgfx/labtext.ts). */
export const NEXT_BOARDS: NextBoard[] = [
  { id: "board.deep_sea", factory: () => new DeepScene() },
  { id: "board.zen_garden", factory: () => new ZenScene() },
  { id: "board.sakura", factory: () => new SakuraScene() },
  { id: "board.meadow", factory: () => new MeadowScene() },
  { id: "board.ink_landscape", factory: () => new InkScene() },
  { id: "board.ice", factory: () => new IceScene() },
  { id: "board.desert", factory: () => new DesertScene() },
  { id: "board.volcano", factory: () => new VolcanoScene() },
  { id: "board.ocean", factory: () => new OceanScene() },
  { id: "board.forest", factory: () => new ForestScene() },
  { id: "board.flower_field", factory: () => new FlowersScene() },
];
