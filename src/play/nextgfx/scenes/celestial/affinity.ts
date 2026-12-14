/**
 * Dice affinity of the heaven and hell boards: the store lives in src/play/board-affinity.ts (outside the lazy scene chunk, so the table can set it
 * without loading a shader). The admin lab sets it for its prototype dice; the game sets it from the equipped die (BoardFx / SynergyFx).
 */
export { affinity, onAffinity } from "../../../board-affinity";
