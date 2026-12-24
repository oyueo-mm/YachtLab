import type { SceneFactory } from "../core";
import { gridScene } from "./grid";
import { bronzeScene } from "./metal";
import { WORLD_BOARDS } from "./world3d";
import { CELESTIAL2_BOARDS } from "./celestial2";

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
  { id: "board.neon_grid", factory: gridScene },
  { id: "board.bronze_plate", factory: bronzeScene },
  // CELESTIAL-INFERNAL-3: 천국·지옥 (mythic, always on sale)
  ...CELESTIAL2_BOARDS,
];
