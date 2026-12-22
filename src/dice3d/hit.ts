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

/** How far a target may leave its die: the slack around the drawn die plus a quarter of the die, so the die's centre is always its own. */
const reach = (dieSize: number, hit: number) => (hit - dieSize) / 2 + dieSize / 4;

/**
 * Left/top offsets (px) of all tap targets of `hit` px, for dice centres in die edges on a `width` × `height` px table. Dice that rest against
 * each other are closer than the smallest target (die 21 px, target 24), so their targets are pushed apart, half each, along the axis with
 * the smaller overlap. A wall stops a target, and then its neighbour gives way for both; all dice are solved together because
 * the push of one pair can close the next (a row of dice along a wall). The drawn dice do not move.
 */
export function hitLayout(dice: { x: number; z: number }[], dieSize: number, hit: number, width: number, height: number): { x: number; y: number }[] {
  const home = dice.map((d) => ({ x: hitOffset(d.x * dieSize, hit, width), y: hitOffset(d.z * dieSize, hit, height) }));
  if (hit <= dieSize) return home;
  const out = home.map((h) => ({ ...h }));
  const far = reach(dieSize, hit);
  const move = (i: number, axis: "x" | "y", by: number) => {
    const c = (axis === "x" ? dice[i].x : dice[i].z) * dieSize - hit / 2;
    out[i][axis] = Math.min(Math.max(out[i][axis] + by, 0, c - far), Math.max(0, (axis === "x" ? width : height) - hit), c + far);
  };
  for (let pass = 0; pass < 24; pass++) {
    let clear = true;
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const dx = out[i].x - out[j].x, dy = out[i].y - out[j].y;
        const ox = hit - Math.abs(dx), oy = hit - Math.abs(dy);
        if (ox <= 0.01 || oy <= 0.01) continue;
        clear = false;
        const axis = ox <= oy ? "x" : "y";
        const by = (Math.min(ox, oy) / 2) * (Math.sign(axis === "x" ? dice[i].x - dice[j].x : dice[i].z - dice[j].z) || 1);
        move(i, axis, by);
        move(j, axis, -by);
      }
    if (clear) break;
  }
  return out;
}
