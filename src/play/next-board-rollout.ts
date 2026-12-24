/**
 * ENGINE-NEXT-3 rollout of the boards rebuilt on the WebGL2 base (src/play/nextgfx). Presentation only.
 *
 * A board is "next" when its id is in NEXT_BOARD_ROLLOUT (the production flag: a board is added here after its technical checks pass) and nothing has
 * failed for it in this tab. Anything that goes wrong (no WebGL2, a software renderer, a shader error, a lost context) marks the board failed for the
 * session and the Canvas2D scene of the same board takes over (BoardFxLayer), so a player never ends up with an empty tray.
 *
 * Browser-local override for checks: localStorage `yachtlab.nextgfx` = "off" (never use the WebGL2 boards) or "all" (every board that has a scene).
 */
const PILOT = ["board.deep_sea", "board.zen_garden", "board.sakura", "board.meadow", "board.ink_landscape"];
const BUNDLE1 = ["board.ice", "board.desert", "board.volcano"];
const BUNDLE2 = ["board.ocean", "board.forest", "board.flower_field"];
const BUNDLE4 = ["board.marble", "board.cafe", "board.arcade_screen", "board.sea_chart"];
const BUNDLE5 = ["board.felt", "board.felt_blue", "board.felt_purple", "board.felt_red", "board.felt_sand", "board.navy", "board.christmas", "board.wood_oak", "board.wood_walnut", "board.leather_brown", "board.leather_black"];
const BUNDLE6 = ["board.gold_vault", "board.neon_grid", "board.silver_plate", "board.bronze_plate"];
/** CELESTIAL-INFERNAL-3: the heaven and hell boards (always on sale, mythic). Their scenes are the lying gate and the keep over the lava (scenes/courts, D-1694). */
const BUNDLE7 = ["board.heaven", "board.hell"];
const BUNDLE3 = ["board.space", "board.neon", "board.aurora", "board.storm", "board.gold_table"];

/** Every board that has a WebGL2 scene (kept in step with src/play/nextgfx/scenes by a test). */
export const NEXT_BOARD_SCENES: readonly string[] = [...PILOT, ...BUNDLE1, ...BUNDLE2, ...BUNDLE3, ...BUNDLE4, ...BUNDLE5, ...BUNDLE6, ...BUNDLE7];

/** The production flag: boards whose technical checks passed (pilot boards of the admin lab, then ENGINE-NEXT-3 bundles in order). */
export const NEXT_BOARD_ROLLOUT: ReadonlySet<string> = new Set<string>([...PILOT, ...BUNDLE1, ...BUNDLE2, ...BUNDLE3, ...BUNDLE4, ...BUNDLE5, ...BUNDLE6, ...BUNDLE7]);

const failed = new Map<string, string>();
const override = (): string => {
  try { return localStorage.getItem("yachtlab.nextgfx") ?? ""; } catch { return ""; }
};

/** The "all" override also lets a software renderer run the WebGL2 boards (CI and local checks have no GPU). */
export const nextBoardForced = () => override() === "all";

export function nextBoardWanted(id?: string | null): boolean {
  if (!id || typeof WebGL2RenderingContext === "undefined") return false;
  const o = override();
  if (o === "off") return false;
  if (o === "all") return NEXT_BOARD_SCENES.includes(id);
  return NEXT_BOARD_ROLLOUT.has(id);
}
/**
 * A failure is permanent for the tab when the device cannot do it (no WebGL2, no half-float targets, a software renderer, a shader that does not
 * compile) and temporary when the browser merely took the context away (too many contexts at once, a lost context after a rotation or a background
 * visit). A temporary failure ends after RETRY_MS, so the next preview of the board gets its WebGL2 scene again instead of the static fallback for the
 * rest of the session (OWNER-FEEDBACK-1216 §3).
 */
export const NEXT_BOARD_RETRY_MS = 8000;
export const isTransientBoardFailure = (why: string) => /context was lost|context could not be created|too many (active )?(webgl )?contexts/i.test(why);
const failedAt = new Map<string, number>();
export const nextBoardFailed = (id?: string | null) => {
  if (!id || !failed.has(id)) return false;
  if (!isTransientBoardFailure(failed.get(id) ?? "") || performance.now() - (failedAt.get(id) ?? 0) < NEXT_BOARD_RETRY_MS) return true;
  failed.delete(id);
  failedAt.delete(id);
  publish();
  return false;
};
export const nextBoardFailure = (id: string) => failed.get(id);
function publish() {
  if (typeof window !== "undefined") (window as unknown as { __yachtlabNextBoardFailed?: Record<string, string> }).__yachtlabNextBoardFailed = Object.fromEntries(failed);
}
export function markNextBoardFailed(id: string, why: string) {
  failed.set(id, why);
  failedAt.set(id, performance.now());
  publish();
}
/** The board may try its WebGL2 scene again (a temporary failure that has not expired yet, retried by the layer itself). */
export function clearNextBoardFailure(id: string) {
  failed.delete(id);
  failedAt.delete(id);
  publish();
}
