/**
 * The lab page holds several heavy 3D stages at once. Only the one last used keeps drawing: two together slow each other down (on a software renderer the
 * second one stood still for ten seconds and more) and would spoil a frame-time measurement of either. "" = nothing has claimed the page, everything runs.
 */
let owner = "";
const subs = new Set<() => void>();
const tell = () => { for (const f of [...subs]) f(); };
export const stageHeld = (id: string) => owner !== "" && owner !== id;
export function claimStage(id: string) { if (owner !== id) { owner = id; tell(); } }
export function releaseStage(id: string) { if (owner === id) { owner = ""; tell(); } }
export function onStageChange(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }
