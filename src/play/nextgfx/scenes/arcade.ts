import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 아케이드 (ENGINE-NEXT-3). A CRT cabinet screen: pixel art on a dark screen, scanlines, phosphor glow, a HI-SCORE blink and marching invaders.
 *  - Lv.1 a still frame of the screen. Lv.2 scanlines roll, the invader rows march, the picture flickers like a tube.
 *  - Lv.3 a pixel-explosion field: a hit bursts into blocks that fall away and fade, the screen flashes at the hit; a die at rest leaves a lit cell.
 *  - Big moments: straight/small = a laser line sweeps across and hits invaders; full house/bonus = rows of invaders flash in sequence;
 *    yacht/win = "game clear": the whole screen cycles its palette, the scanline flares and every invader explodes into pixels.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float burst = max(0., c.r - .012);
  float flash = max(0., c.g - .035);
  float lit = max(0., c.b - .003);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float d2 = dot(q, q);
    burst = max(burst, sa.w * smoothstep(1.2, .2, sqrt(d2)));
    flash = max(flash, sb.x * exp(-d2 * .4));
    lit = max(lit, sb.y * smoothstep(.9, .3, sqrt(d2)));
  }
  o = vec4(clamp(burst, 0., 1.), clamp(flash, 0., 1.), clamp(lit, 0., 1.), 1.);
}`;
const DRAW = `${DRAW_HEAD}
// a classic 11x8 invader as bit rows
float invader(vec2 c, float frame){
  // c in cell units 0..11 x 0..8
  if (c.x < 0. || c.x >= 11. || c.y < 0. || c.y >= 8.) return 0.;
  int y = int(c.y), x = int(c.x);
  int row = 0;
  if (y == 7) row = 0x0A0; else if (y == 6) row = 0x110; else if (y == 5) row = 0x1F0; else if (y == 4) row = 0x2EE; else if (y == 3) row = 0x7FF; else if (y == 2) row = 0x5FA; else if (y == 1) row = 0x5 << 5 | 0x11; else row = frame > .5 ? 0x1B0 : 0x0D8;
  int sx = (x < 6) ? x : 10 - x;
  return float((row >> (10 - sx - (10 - 2 * sx > 0 ? 0 : 0))) & 1) ;
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  float px = 7.;
  vec2 f = p * 560.;
  vec2 cell = floor(f / px);
  vec2 inC = fract(f / px);
  // pixel mask: each pixel a lit square with a gap, as on a screen
  float pm = smoothstep(.0, .18, inC.x) * smoothstep(1., .82, inC.x) * smoothstep(.0, .18, inC.y) * smoothstep(1., .82, inC.y);
  vec3 col = vec3(.015, .02, .04);
  // invader rows marching: 4 rows x 8 columns of 11x8 sprites with gaps
  float step_ = floor(t * 1.2);
  float marchX = mod(step_, 24.) < 12. ? mod(step_, 24.) : 24. - mod(step_, 24.);
  vec2 g = cell - vec2(6. + marchX * 1.5, 10. + floor(step_ / 24.) * 0.);
  vec2 sprite = vec2(mod(g.x, 15.), mod(g.y, 13.));
  vec2 id = floor(vec2(g.x / 15., g.y / 13.));
  float inField = step(0., g.x) * step(g.x, 15. * 8. - 5.) * step(0., g.y) * step(g.y, 13. * 4. - 5.);
  float inv = invader(sprite, mod(step_, 2.)) * inField;
  float alive = step(.0, id.y) ;
  vec3 rowCol = id.y < .5 ? vec3(.3, 1., .5) : id.y < 1.5 ? vec3(.3, .85, 1.) : id.y < 2.5 ? vec3(1., .4, .8) : vec3(1., .85, .3);
  float kill = (uBig > 0. && uBigKind > 4.5) ? step(hash21(id + 4.), uBig) * 0. + smoothstep(.1, 1., uBigAge) : 0.;
  col += rowCol * inv * pm * (1. - kill);
  // exploding pixels when the invaders die (yacht): blocks flying out
  if (uBig > 0. && uBigKind > 4.5) {
    vec2 dir = normalize(hash22(floor(cell / 3.)) - .5 + 1e-3);
    vec2 src = cell - dir * uBigAge * 14.;
    float blk = invader(vec2(mod(floor(src.x) - 6., 15.), mod(floor(src.y) - 10., 13.)), 0.) * step(0., src.x - 6.) * step(src.x - 6., 118.) * step(0., src.y - 10.) * step(src.y - 10., 47.);
    col += rowCol * blk * pm * uBig * step(.3, hash21(floor(cell / 3.)));
  }
  // a player ship and HI-SCORE blink
  float ship = step(abs(cell.x - (50. + 30. * sin(t * .6))), 3.) * step(abs(cell.y - 4.), 1.5) + step(abs(cell.x - (50. + 30. * sin(t * .6))), 1.) * step(abs(cell.y - 6.), 1.5);
  col += vec3(.5, 1., .6) * ship * pm * .9;
  float hs = step(.5, fract(t * .8)) * step(abs(cell.y - 74.), 2.) * step(abs(cell.x - 40.), 14.) * step(.35, hash21(cell));
  col += vec3(1., .3, .35) * hs * pm * (.4 + .6 * uMove);
  // explosions from the dice: pixel blocks falling and fading
  vec2 bc = floor(f / (px * 2.));
  float bh = hash21(bc);
  float burst = s.r;
  vec2 fall = vec2(0., -(1. - burst) * 3.);
  float blocks = step(1. - burst * 1.1, bh) * smoothstep(.1, .5, burst);
  col += mix(vec3(1., .85, .3), vec3(1., .3, .2), bh) * blocks * pm * 1.2;
  col += vec3(.6, .9, 1.) * s.g * .35 * pm;
  col += vec3(.4, 1., .6) * smoothstep(.2, .8, s.b) * pm * (.15 + .1 * step(.5, hash21(cell)));
  // big sweeps
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind < 2.5) col += vec3(.5, 1., 1.) * smoothstep(px * 2.4 / 560., 0., abs(p.x - (uBigAge * (uA + .6) * .7 - .2))) * k * 1.4;
    else if (uBigKind < 4.5) col += rowCol * inv * pm * step(.5, fract(uBigAge * 6. - id.y * .25)) * k;
    else col = mix(col, col.gbr + vec3(.2), .5 * step(.5, fract(uBigAge * 8.)) * k);
  }
  // CRT: scanlines that roll, phosphor glow around bright pixels, curvature vignette, flicker
  float scan = .78 + .22 * sin(f.y * 1.6 - t * 3.);
  float roll = smoothstep(.04, .0, abs(fract(vUv.y - t * .06) - .5) - .45) * .06;
  col *= scan;
  col += roll;
  col *= .96 + .04 * sin(t * 90.) * uMove;
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.4, 1., length(vq)) * .5;
  o = vec4(max(col, 0.), 1.);
}`;
export const arcadeScene = () => new SimScene("board.arcade_screen", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.06 + 0.04 * im.s, 0.8 + 0.3 * im.s, 0.6 * im.s, 0);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.05, 0, 0, 0.7);
});
