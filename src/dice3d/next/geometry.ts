/**
 * GRAPHICS-METHOD-1: a die whose pips are really hollowed out. Built once at start (no file): flat faces with round holes, a small rolled lip, a shallow
 * bowl, and rolled edges/corners. Normals are exact, so highlights run cleanly over edges and into the bowls. Same outer size, face order and picture
 * directions as BoxGeometry / RoundedBoxGeometry, so physics, values and the existing painted faces fit unchanged.
 */
import * as THREE from "three";

export const DIE_RADIUS = 0.105, PIP_RADIUS = 0.078;
const LIP = 0.011, DEPTH = 0.036;
type V3 = [number, number, number];
/** value, normal, picture right, picture up: +x −x +y −y +z −z, as in MATERIAL_ORDER */
const FACES: [number, V3, V3, V3][] = [
  [2, [1, 0, 0], [0, 0, -1], [0, 1, 0]], [5, [-1, 0, 0], [0, 0, 1], [0, 1, 0]], [1, [0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [6, [0, -1, 0], [1, 0, 0], [0, 0, 1]], [3, [0, 0, 1], [1, 0, 0], [0, 1, 0]], [4, [0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
const PIPS: Record<number, number[][]> = {
  1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[28, 28], [50, 50], [72, 72]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]], 6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]],
};

/** uv = one picture per face; uv1 = the 3×2 sheet of the baked sets; color = soft occlusion; aPip = 1 in a bowl. One material group per face. */
export function dieGeometry(detail: "high" | "low" = "high"): THREE.BufferGeometry {
  const seg = detail === "high" ? 28 : 14, arc = detail === "high" ? 5 : 3; const h = 0.5 - DIE_RADIUS;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], uv1: number[] = [], col: number[] = [], pip: number[] = [], idx: number[] = [];
  const g = new THREE.BufferGeometry();
  FACES.forEach(([value, N, U, W], f) => {
    const start = idx.length; const n = new THREE.Vector3(...N), u = new THREE.Vector3(...U), w = new THREE.Vector3(...W), p = new THREE.Vector3(), q = new THREE.Vector3();
    /** a, b = picture position from the middle; z = height over the face; nr = normal in picture space */
    const add = (a: number, b: number, z: number, nr: V3 | null, ao: number, isPip: number) => {
      if (nr) { p.copy(n).multiplyScalar(0.5 + z).addScaledVector(u, a).addScaledVector(w, b); q.set(0, 0, 0).addScaledVector(u, nr[0]).addScaledVector(w, nr[1]).addScaledVector(n, nr[2]).normalize(); }
      else { p.copy(n).multiplyScalar(0.5).addScaledVector(u, a).addScaledVector(w, b); const c = p.clone().clampScalar(-h, h); q.copy(p).sub(c).normalize(); p.copy(c).addScaledVector(q, DIE_RADIUS); }
      pos.push(p.x, p.y, p.z); nor.push(q.x, q.y, q.z); uv.push(a + 0.5, b + 0.5); col.push(ao, ao, ao); pip.push(isPip);
      const e = 0.0016; const cu = Math.min(1 - e, Math.max(e, a + 0.5)), cv = Math.min(1 - e, Math.max(e, b + 0.5));
      uv1.push(((f % 3) + cu) / 3, ((f < 3 ? 1 : 0) + cv) / 2); return pos.length / 3 - 1;
    };
    // the flat, with a hole per pip
    const holes = PIPS[value].map(([x, y]) => [x / 100 - 0.5, 0.5 - y / 100]); const rim = PIP_RADIUS + LIP;
    const outer = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([a, b]) => new THREE.Vector2(a, b));
    const rings = holes.map(([a, b]) => Array.from({ length: seg }, (_, i) => new THREE.Vector2(a + rim * Math.cos((-i / seg) * Math.PI * 2), b + rim * Math.sin((-i / seg) * Math.PI * 2))));
    const flat = [...outer, ...rings.flat()].map((v) => add(v.x, v.y, 0, [0, 0, 1], 1, 0));
    for (const t of THREE.ShapeUtils.triangulateShape(outer, rings)) idx.push(flat[t[0]], flat[t[1]], flat[t[2]]);
    // lip and bowl: [radius, height, slope angle, occlusion, bowl]
    const R = (PIP_RADIUS * PIP_RADIUS + DEPTH * DEPTH) / (2 * DEPTH), wall = Math.asin(PIP_RADIUS / R);
    const prof: [number, number, number, number, number][] = [[rim, 0, 0, 1, 0], [PIP_RADIUS + LIP * 0.45, -LIP * 0.16, wall * 0.5, 0.94, 0], [PIP_RADIUS, -LIP * 0.5, wall, 0.84, 0], [PIP_RADIUS, -LIP * 0.5, wall, 0.86, 1]];
    const inner = detail === "high" ? 5 : 3;
    for (let k = 1; k <= inner; k++) { const t = wall * (1 - k / inner); prof.push([R * Math.sin(t), -LIP * 0.5 - DEPTH + R * (1 - Math.cos(t)), t, 0.86 + 0.12 * (k / inner), 1]); }
    for (const [a0, b0] of holes) {
      let prev: number[] | null = null;
      for (const [r, z, s, ao, isPip] of prof) {
        const ring = r < 1e-6 ? [add(a0, b0, z, [0, 0, 1], ao, isPip)] : Array.from({ length: seg }, (_, i) => { const c = Math.cos((i / seg) * Math.PI * 2), d = Math.sin((i / seg) * Math.PI * 2); return add(a0 + r * c, b0 + r * d, z, [-c * Math.sin(s), -d * Math.sin(s), Math.cos(s)], ao, isPip); });
        if (prev && !(isPip === 1 && r === PIP_RADIUS)) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; if (ring.length === 1) idx.push(prev[i], prev[j], ring[0]); else idx.push(prev[i], prev[j], ring[i], ring[i], prev[j], ring[j]); }
        prev = ring;
      }
    }
    // rolled edges and corners belonging to this face
    const e = Array.from({ length: arc + 1 }, (_, i) => h + DIE_RADIUS * Math.tan((i / arc) * (Math.PI / 4)));
    const patch = (as: number[], bs: number[]) => {
      const m = as.map((a) => bs.map((b) => add(a, b, 0, null, 1, 0)));
      for (let i = 0; i + 1 < as.length; i++) for (let j = 0; j + 1 < bs.length; j++) idx.push(m[i][j], m[i + 1][j], m[i][j + 1], m[i][j + 1], m[i + 1][j], m[i + 1][j + 1]);
    };
    const lo = e.map((x) => -x).reverse(), mid = [-h, h];
    patch(e, mid); patch(lo, mid); patch(mid, e); patch(mid, lo); patch(e, e); patch(e, lo); patch(lo, e); patch(lo, lo);
    g.addGroup(start, idx.length - start, f);
  });
  const F = (a: number[], k: number) => new THREE.Float32BufferAttribute(a, k);
  g.setAttribute("position", F(pos, 3)); g.setAttribute("normal", F(nor, 3)); g.setAttribute("uv", F(uv, 2)); g.setAttribute("uv1", F(uv1, 2)); g.setAttribute("color", F(col, 3)); g.setAttribute("aPip", F(pip, 1)); g.setIndex(idx);
  return g;
}
