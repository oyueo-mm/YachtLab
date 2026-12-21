/**
 * Display hook for shared (engine/server) modules: they may not import the client catalogue (the Worker bundle shares
 * them), so they call `display.tr`, which src/i18n/tm.ts points at the real `tr` once the client loads.
 */
export const display: { tr: (source: string) => string } = { tr: (s) => s };
