import type { SceneFactory } from "../core";
import { arcadeScene } from "./arcade";
import { VolcanoScene } from "./volcano";
import { goldScene } from "./gold";
import { spaceScene } from "./space";
import { auroraScene } from "./aurora";
import { gridScene } from "./grid";
import { bronzeScene } from "./metal";
import { WORLD_BOARDS } from "./world3d";
import { COURT_BOARDS } from "./courts";

export type NextBoard = {
  id: string;
  factory: SceneFactory;
  /** Drawing-buffer pixels per CSS pixel by effect tier (0 best) and device pixel ratio, for a board whose pictures need more than the usual (src/play/next-board-mount.ts). */
  density?: (tier: number, dpr: number) => number;
};
/** The boards that have a WebGL2 scene (names and notes for the admin lab: src/lab/nextgfx/labtext.ts). */
export const NEXT_BOARDS: NextBoard[] = [
  // NATURE-WORLD-8 (D-1734): real-time 3D places; the scenes they replaced are in ./prior (lab only)
  ...WORLD_BOARDS,
  // D-1735: back to the earlier pictures; their 3D places are in the lab
  { id: "board.arcade_screen", factory: arcadeScene },
  { id: "board.volcano", factory: () => new VolcanoScene() },
  { id: "board.gold_table", factory: goldScene },
  { id: "board.space", factory: spaceScene },
  { id: "board.aurora", factory: auroraScene },
  { id: "board.neon_grid", factory: gridScene },
  { id: "board.bronze_plate", factory: bronzeScene },
  // CELESTIAL-INFERNAL-3: 천국·지옥 (mythic, always on sale)
  ...COURT_BOARDS,
];
