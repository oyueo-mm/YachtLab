import type { Rt } from "../../core";
import type { Splats } from "../../kit";
import { UPDATE_HEAD } from "../sim";

/**
 * CELESTIAL-INFERNAL-7 (OWNER 12-23: "광원만 살짝 바꾼 게 아니라 장면 자체를 새로 그려 달라"): the shared parts of the redrawn heaven and hell boards.
 * The field is the same small wave / blessing / burst field the product boards use (r wave height, g velocity, b blessing under a resting die, a burst of a landing),
 * so the dice, the moments and the dice-collection synergy reach the new pictures exactly as they reach the product ones.
 */
export const UPDATE5 = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  float h = c.r, v = c.g, bless = c.b, burst = c.a;
  v += (l + r + d + u - 4. * h) * .4;
  v *= .985;
  h = (h + v) * .9985;
  bless = max(0., bless - .003);
  burst = max(0., burst - .008);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float dd = dot(q, q);
    h += sa.w * exp(-dd * 2.2);
    burst = max(burst, sb.x * exp(-dd * .35));
    bless = max(bless, sb.y * exp(-dd * .8));
  }
  o = vec4(clamp(h, -1., 1.), clamp(v, -1., 1.), clamp(bless, 0., 1.), clamp(burst, 0., 1.2));
}`;

export const gather5 = (rt: Rt, sp: Splats) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.05 + 0.03 * im.s, (im.kind === "land" ? 0.5 : 0.28) * im.s, 0.55 + 0.4 * im.s, 0);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.075, 0, 0, 0.8);
};

/** Small drawing helpers shared by both pictures (after KIT2: `solid`, `ramp3/4`, `cov`, `sdBox`, `sdSeg`, `sdEll`, `smin`, `rot`). */
export const KIT5 = `
// a soft round-bottomed puff cloud row: bumps from jittered cells drifting at speed spd; returns the signed distance and a light value in lt (1 on the top)
float puffRow(vec2 q, float y0, float hgt, float seed, float wdt, float spd, out float lt){
  float x = q.x + uT * spd;
  float id = floor(x / wdt);
  float d = 9.; lt = 0.;
  for (int i = -1; i <= 1; i++) {
    float k = id + float(i);
    float h1 = hash11(k * 7.13 + seed), h2 = hash11(k * 3.77 + seed * 2.1);
    vec2 c = vec2((k + .25 + .5 * h1) * wdt - uT * spd, y0 + hgt * .32 * h2);
    float r = hgt * (.55 + .45 * h2);
    vec2 pp = q - c;
    float d1 = length(pp) - r;
    float d2 = length(pp - vec2(r * .75, -r * .12)) - r * .72;
    float d3 = length(pp + vec2(r * .85, r * .1)) - r * .66;
    float dd = smin(smin(d1, d2, r * .45), d3, r * .45);
    if (dd < d) { d = dd; lt = clamp(.55 + pp.y / r * .55, 0., 1.); }
  }
  return max(d, y0 - hgt * .32 - q.y);
}
// a triangle with its base on y=0 (half width w, height h) as a true distance (sdTri's is stretched)
float triN(vec2 p, float w, float h){ return max((abs(p.x) * h + p.y * w - w * h) / length(vec2(w, h)), -p.y); }
// a feather: an ellipse along direction dir from root, length len
float featherD(vec2 p, vec2 root, vec2 dir, float len, float wd){
  vec2 c = root + dir * len * .5;
  vec2 pe = p - c;
  vec2 loc = vec2(dot(pe, vec2(dir.y, -dir.x)), dot(pe, dir));
  return sdEll(loc, vec2(wd, len * .5));
}
`;
