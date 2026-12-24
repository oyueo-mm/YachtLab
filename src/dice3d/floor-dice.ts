import type { Pose } from "./table";

/**
 * Lets a board that draws its own ground also draw the dice's shadows on it, from the dice's true outlines (CELESTIAL-INFERNAL-9). The dice table and the board are
 * two canvases that do not know each other: the table announces itself here, a board claims the floor of its tray, and while the claim stands the table leaves out
 * its own round shadows over that floor. When the board goes (another board, a lost context) the table has its shadows back at once. Presentation only.
 */
export interface FloorTable {
  readonly host: HTMLElement;
  /** Pixels per die edge, how high the camera stands over the dice's upper faces, and the point under it (die edges). */
  view(): { size: number; distance: number; cx: number; cz: number };
  /** The dice in view: centre (y = 0.5 at rest) and turn, in die edges from the host's upper left corner. */
  each(f: (id: number, pose: Pose) => void): void;
  /** The board draws the shadows down to this depth of the tray (die edges); null: the table draws them all. */
  setBoardFloor(depth: number | null): void;
}
type Claim = { tray: HTMLElement; moved: () => void; table: FloorTable | null; depth: number };
const tables = new Set<FloorTable>();
const claims = new Set<Claim>();
const together = (t: FloorTable, tray: HTMLElement) => t.host === tray || !!t.host.parentElement?.contains(tray);

function match() {
  for (const c of claims) {
    const t = [...tables].find((x) => together(x, c.tray)) ?? null;
    if (t !== c.table) { c.table = t; c.moved(); }
  }
  for (const t of tables) { const c = [...claims].find((x) => x.table === t); t.setBoardFloor(c && c.depth > 0 ? c.depth : null); }
}
/** A dice table is on the page; returns how to take it off again. */
export function addFloorTable(t: FloorTable): () => void { tables.add(t); match(); return () => { tables.delete(t); match(); }; }
/** The table has drawn its dice anew. */
export function floorTableMoved(t: FloorTable) { for (const c of claims) if (c.table === t) c.moved(); }
/** A board takes over the dice's shadows on `tray`. `moved` is called whenever a die has moved; a still board redraws then. */
export function claimFloor(tray: HTMLElement, moved: () => void) {
  const c: Claim = { tray, moved, table: null, depth: 0 };
  claims.add(c);
  match();
  return {
    table: () => c.table,
    /** How deep the tray is, in die edges. Until this is known the table keeps its own shadows. */
    setDepth(d: number) { if (Math.abs(d - c.depth) > 0.01) { c.depth = d; match(); } },
    release() { claims.delete(c); match(); },
  };
}
