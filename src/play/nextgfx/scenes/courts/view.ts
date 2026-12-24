import type { Shape } from "./shader";

/** The board's camera, as in the Blender scenes the pictures come from: 24 degrees high, over the middle of the floor, leaning toward the player. Lengths are die edges. */
export type View = { aspect: number; depth: number; cam: V3; right: V3; up: V3; fwd: V3 };
type V3 = [number, number, number];
const TF = Math.tan(Math.PI / 15), add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** aspect: of the picture; depth: how many die edges the picture is high; tilt: the lean, in degrees. `right` and `up` reach from the middle of the picture to its edges. */
export function makeView(aspect: number, depth: number, tilt: number): View {
  const D = 1 + depth / 2 / TF, a = (tilt * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { aspect, depth, cam: [0, D * c, D * s], right: [TF * aspect, 0, 0], up: [0, TF * s, -TF * c], fwd: [0, -c, -s] };
}
/** Where a point of the scene lies in the picture (0..1, y up). */
export function project(v: View, p: V3): [number, number] {
  const q = add(p, v.cam, -1), z = dot(q, v.fwd);
  return [dot(q, v.right) / dot(v.right, v.right) / z / 2 + 0.5, dot(q, v.up) / dot(v.up, v.up) / z / 2 + 0.5];
}
/** A picture is laid out for one shape of tray; the wide one belongs to computers and phones held sideways. */
export const shapeOf = (A: number): Shape => (A > 2.1 ? "wide" : "tall");

/**
 * Which part of the picture a tray of aspect A shows: scale and offset, picture = tray * scale + offset. Dice must not come to rest over the sky or the lava, so the picture
 * is brought closer than it was painted: in a wide tray about its middle, the more the wider the tray is in dice; in a tall one the lower edge of the floor is kept in view
 * and the upper part goes. Measured with 1,200 thrown dice per tray: under 1 % (tall) and about 3 % (wide, most of them on the wings) stop beyond the floor.
 */
export function cropOf(A: number, v: View): [number, number, number, number] {
  let sx = A < v.aspect ? A / v.aspect : 1, sy = A < v.aspect ? 1 : v.aspect / A;
  if (shapeOf(A) === "tall") return [sx, sy, (1 - sx) / 2, Math.min(0.09, 1 - sy)];
  const top = 1 - sy / 2, z = Math.min(1.2, Math.max(1, 1 + (A * 4.35 - 8.4) * 0.055));
  sx /= z; sy /= z;
  return [sx, sy, (1 - sx) / 2, top - (top - 0.5) * (1 - 1 / z) - sy / 2];
}
