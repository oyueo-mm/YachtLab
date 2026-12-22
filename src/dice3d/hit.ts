/**
 * The invisible tap target of a die is never smaller than `DIE_HIT_MIN` px. A die that rests against a wall has its centre only
 * half a die edge from it — on the smallest trays (die 22 px) that is less than half the target, so the table's `overflow: hidden`
 * cut the target to 24×23. The target is moved in until it lies wholly inside the table (the drawn die does not move).
 */
export const DIE_HIT_MIN = 24;

export const hitSize = (dieSize: number) => Math.max(dieSize, DIE_HIT_MIN);

/** Left (or top) offset of a target centred on `center` along an axis of length `extent`, kept wholly inside [0, extent]. */
export function hitOffset(center: number, hit: number, extent: number): number {
  return Math.min(Math.max(center - hit / 2, 0), Math.max(0, extent - hit));
}

/**
 * Two dice that rest against each other (centres 1 edge apart) have tap targets of `hit` px; on the smallest trays (die 21 px, target 24)
 * those squares overlap. Each target is moved away from its touching neighbours along the axis with the smaller overlap, by at most the
 * slack it has around the drawn die ((hit − die) / 2), so the die stays inside its own target. Positions are in die edges; returns px.
 */
export function hitSpread(me: { x: number; z: number }, others: { x: number; z: number }[], dieSize: number, hit: number): { x: number; z: number } {
  const slack = Math.max(0, (hit - dieSize) / 2);
  const out = { x: 0, z: 0 };
  if (slack <= 0) return out;
  for (const o of others) {
    const dx = (me.x - o.x) * dieSize, dz = (me.z - o.z) * dieSize;
    const ox = hit - Math.abs(dx), oz = hit - Math.abs(dz);
    if (ox <= 0 || oz <= 0) continue;
    if (ox <= oz) out.x += Math.sign(dx || 1) * Math.min(slack, ox / 2);
    else out.z += Math.sign(dz || 1) * Math.min(slack, oz / 2);
  }
  out.x = Math.max(-slack, Math.min(slack, out.x));
  out.z = Math.max(-slack, Math.min(slack, out.z));
  return out;
}
