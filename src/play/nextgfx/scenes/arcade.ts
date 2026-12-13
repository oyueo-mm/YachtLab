import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 아케이드 (ARCADE-REBUILD-1, 2차 아트 디렉션). A small original pixel-game world at dusk on a 90-row pixel grid. The first draft is kept as "아케이드 (1차 시안)" in the lab.
 * Second pass: no regular dither (noisy band seams, jittered trees, irregular stone slabs), a lit-from-the-planet shading rule, a castle on the far ridge, a floating
 * island, more cast (Pip who stops and waves, three jelly colours, Slowpoke the snail, Skylark birds, a UFO with a tractor beam, Flutter moths, Comet the rocket, gems),
 * contact shadows, and no HUD (nothing here can be mistaken for the real score UI).
 *  - Lv.1 a still frame. Lv.2 the same world moves. Lv.3 the cast answers the dice (sparks, "!" and jumps, birds flee, star blocks around a die at rest).
 *  - Big moments: straight/small = Comet dashes and fires a laser; full house/bonus = a gem shower; yacht/win = stage clear (sky palette cycle, fireworks, everyone jumps).
 */

// ── sprite sheet ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// 12 x 12 sprites; letters pick a colour of the shared 7-colour sprite palette. A 6-char row is a left half that is mirrored; a 12-char row is full.
const LETTER = ".kwocygp";
const SPRITE_RGB = ["000000", "1a1030", "f6f1ff", "ff7a3d", "5ee6ff", "ffd84a", "5fe07a", "ff5fa8"];
type Rows = string[];
const sym = (r: Rows): Rows => r.map((s) => (s.length === 6 ? s + [...s].reverse().join("") : s));
const pad = (rows: Rows, top = 0): Rows => [...Array(top).fill("............"), ...rows, ...Array(12).fill("............")].slice(0, 12);
const halves = (l: Rows, r: Rows): Rows => l.map((s, i) => s.slice(0, 6) + r[i].slice(6));

const PIP_A = sym(["...kkk", "..kwww", ".kwccc", ".kwckc", ".kwccc", "..kwww", "..kkoo", ".kwooo", ".kwoyy", "..kkoo", "..kwk.", "..kkk."]);
const PIP_B = sym(["...kkk", "..kwww", ".kwccc", ".kwckc", ".kwccc", "..kwww", "..kkoo", ".kwooo", ".kwoyy", "..kkoo", "...kwk", "...kkk"]);
const PIP_J = sym(["...kkk", "..kwww", ".kwccc", ".kwckc", ".kwccc", "..kwww", ".wkkoo", ".wkooo", "..kkoy", "..kkoo", ".kwk..", ".kkk.."]);
const PIP_W = halves(PIP_J, PIP_A);
const BLOB_R = sym(pad(["...ggg", "..gggg", ".gwwgg", ".gwkgg", ".ggggg", ".gggkk", ".ggggg", ".kkkkk"], 4));
const BLOB_A = sym(["...ggg", "..gggg", ".gwwgg", ".gwkgg", ".ggggg", ".gggkk", "..gggg", "..gggg", "...ggg", "...kkk", "......", "......"]);
const SNAIL_A = ["............", "............", "............", "............", "........w.w.", "..kkkkk.k.k.", ".kooooookyk.", ".koyyyookyyk", ".kooyyookyyk", ".kooooookyyk", "..kkkkkkkkkk", "............"];
const SNAIL_B = ["............", "............", "............", "............", ".........w.w", "..kkkkk..k.k", ".kooooookyk.", ".koyyyookyyk", ".kooyyookyyk", ".kooooookyyk", "..kkkkkkkkk.", "............"];
const BIRD_U = ["............", "............", "............", "............", ".kk......kk.", "..kkk..kkk..", "...kkwwkk...", "....kwwwwo..", ".....kkk....", "............", "............", "............"];
const BIRD_D = ["............", "............", "............", "............", "............", "....kwwk....", "...kkwwkko..", "..kk.wwww...", ".kk...kk.kk.", "............", "............", "............"];
const UFO_A = ["............", "............", "............", "....kkkk....", "...kcccck...", "...kcwwck...", ".kkkkkkkkkk.", "kwwwwwwwwwwk", "kwywwywwywwk", ".kkkkkkkkkk.", "....k..k....", "............"];
const UFO_B = [...UFO_A];
UFO_B[8] = "kwowwowwowwk";
const MOTH_U = sym(["....k.", ".pp..k", "pppp.k", "pyppyk", ".pppwk", "..ppwk", "....kk", "......", "......", "......", "......", "......"]);
const MOTH_D = sym(["....k.", ".....k", ".pp..k", "pyppyk", "pppppk", ".pppwk", "..ppwk", "...p.k", "......", "......", "......", "......"]);
const ROCKET_A = ["............", "............", "...o........", "...okkkkkk..", "...kwwwwwwkk", ".y.kwwwwccwk", "yyokwwwwccwk", ".y.kwwwwwwkk", "...okkkkkk..", "...o........", "............", "............"];
const ROCKET_B = ["............", "............", "...o........", "...okkkkkk..", "...kwwwwwwkk", "...kwwwwccwk", ".yokwwwwccwk", "...kwwwwwwkk", "...okkkkkk..", "...o........", "............", "............"];
const gemRows = (rows: Rows): Rows => sym(pad(rows, 2));
const GEM0 = gemRows([".....k", "....kc", "...kcw", "..kccw", "..kccc", "...kcc", "....kc", ".....k"]);
const GEM1 = gemRows([".....k", ".....c", "....kc", "...kcw", "...kcc", "....kc", ".....c", ".....k"]);
const GEM2 = gemRows([".....k", ".....c", ".....c", ".....c", ".....c", ".....c", ".....c", ".....k"]);
const ALERT = sym(["....kk", "....ky", "....ky", "....ky", "....ky", "....ky", "....kk", "......", "....kk", "....ky", "....kk", "......"]);
const NAMES = ["pipA", "pipB", "pipJ", "pipW", "blobR", "blobA", "snailA", "snailB", "birdU", "birdD", "ufoA", "ufoB", "mothU", "mothD", "rocketA", "rocketB", "gem0", "gem1", "gem2", "gem3", "alert"] as const;
const SHEET: Record<(typeof NAMES)[number], Rows> = { pipA: PIP_A, pipB: PIP_B, pipJ: PIP_J, pipW: PIP_W, blobR: BLOB_R, blobA: BLOB_A, snailA: SNAIL_A, snailB: SNAIL_B, birdU: BIRD_U, birdD: BIRD_D, ufoA: UFO_A, ufoB: UFO_B, mothU: MOTH_U, mothD: MOTH_D, rocketA: ROCKET_A, rocketB: ROCKET_B, gem0: GEM0, gem1: GEM1, gem2: GEM2, gem3: GEM1, alert: ALERT };
const FRAMES: Rows[] = NAMES.map((n) => SHEET[n]);
const F = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<(typeof NAMES)[number], number>;

/** Packs the frames into ints (3 bits per pixel, two ints per row: x 0..5 and x 6..11), row 0 = the sprite's bottom. */
function atlasGlsl(): string {
  const ints: number[] = [];
  NAMES.forEach((name, fi) => {
    const rows = FRAMES[fi];
    if (rows.length !== 12 || rows.some((r) => r.length !== 12)) throw new Error(`arcade sprite ${name} must be 12 x 12`);
    for (let y = 0; y < 12; y++) {
      const row = rows[11 - y];
      for (let half = 0; half < 2; half++) {
        let v = 0;
        for (let i = 0; i < 6; i++) v |= (LETTER.indexOf(row[half * 6 + i]) & 7) << (3 * i);
        ints.push(v);
      }
    }
  });
  const pal = SPRITE_RGB.map((h) => `vec3(${[0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(",")})`);
  return `const int ATLAS[${ints.length}] = int[${ints.length}](${ints.join(",")});
const vec3 SPAL[8] = vec3[8](${pal.join(",")});
// a sprite pixel at cell c for a sprite whose bottom-left is org; the "green" slot takes the instance tint (the jellies come in three colours)
vec4 sprT(int f, vec2 c, vec2 org, bool flip, vec3 tint){
  vec2 q = floor(c - org);
  if (q.x < 0. || q.x > 11. || q.y < 0. || q.y > 11.) return vec4(0.);
  int x = int(q.x); if (flip) x = 11 - x;
  int w = ATLAS[(f * 12 + int(q.y)) * 2 + (x >= 6 ? 1 : 0)];
  int ci = (w >> (3 * (x >= 6 ? x - 6 : x))) & 7;
  return ci == 0 ? vec4(0.) : vec4(ci == 6 ? tint : SPAL[ci], 1.);
}
vec4 spr(int f, vec2 c, vec2 org, bool flip){ return sprT(f, c, org, flip, SPAL[6]); }`;
}

const UPDATE = `${UPDATE_HEAD}
// r = spark burst (a hit), g = alarm that makes the cast jump, b = lit star blocks around a die at rest
void main(){
  vec4 c = texture(uS, vUv);
  float burst = max(0., c.r - .02);
  float alarm = max(0., c.g - .012);
  float lit = max(0., c.b - .004);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float d = length(q);
    burst = max(burst, sa.w * smoothstep(1.3, .3, d));
    alarm = max(alarm, sb.x * smoothstep(5., 1., d));
    lit = max(lit, sb.y * smoothstep(1.6, .6, d));
  }
  o = vec4(clamp(burst, 0., 1.), clamp(alarm, 0., 1.), clamp(lit, 0., 1.), 1.);
}`;

const DRAW = `${DRAW_HEAD}
${atlasGlsl()}
const float H = 90.;
const float GROUND = 12.;
vec3 hx(float r, float g, float b){ return vec3(r, g, b) / 255.; }
float n1(float x, float k){ return vnoise(vec2(x, k)); }
vec3 skyBand(int i){
  if (i <= 0) return hx(22., 18., 58.);
  if (i == 1) return hx(36., 28., 88.);
  if (i == 2) return hx(58., 40., 116.);
  if (i == 3) return hx(94., 54., 132.);
  if (i == 4) return hx(150., 68., 140.);
  if (i == 5) return hx(206., 88., 138.);
  if (i == 6) return hx(244., 130., 128.);
  return hx(255., 190., 124.);
}
// terrain heights are whole pixels from layered noise, so no two peaks repeat
float ridgeFar(float x){ return floor(24. + 15. * n1(x * .03, 1.) + 8. * n1(x * .085, 5.) + 3. * n1(x * .23, 9.)); }
float ridgeMid(float x){ return floor(15. + 7. * n1(x * .045, 21.) + 3. * n1(x * .13, 27.)); }
void over(inout vec3 col, vec4 s){ col = mix(col, s.rgb, s.a); }
void shadow(inout vec3 col, vec2 cell, float x0, float w, float lift){
  float k = step(abs(cell.x - x0), w * (1. - clamp(lift / 22., 0., .6))) * step(abs(cell.y - (GROUND - 2.)), .5);
  col *= 1. - .38 * k;
}
// accumulated moving time: the world pauses while Pip waves (every 9 s, 1.5 s long)
float moving(float t){ return floor(t / 9.) * 7.5 + min(mod(t, 9.), 7.5); }

void main(){
  vec2 res = vec2(H * uA, H);
  vec2 cell = floor(vUv * res);
  float cx = cell.x, cy = cell.y, W = res.x;
  vec4 s = texture(uS, vUv);
  float t = uT;
  float mt = moving(t);
  float scroll = mt * 5.;
  float big = uBig, age = uBigAge, kind = uBigKind;
  bool clear = big > 0. && kind > 4.5;
  bool shower = big > 0. && kind > 2.5 && kind < 4.5;
  bool dash = big > 0. && kind < 2.5;

  // ── sky: eight bands with wavy seams and a thin noisy transition (no regular dither), a ringed planet, moons, stars, clouds ──
  float yy = cy / H;
  float bf = clamp((yy - .2) / .72 + (n1(cx * .05, 40. + cy * .06) - .5) * .05, 0., 1.) * 7.;
  float fb = fract(bf);
  float bi = floor(bf) + step(hash21(cell), smoothstep(.55, 1., fb) * .85);
  float shift = clear ? floor(age * 6.) : 0.;
  vec3 col = skyBand(int(mod(clamp(bi, 0., 7.) + shift, 8.)));
  float sh = hash21(cell + 17.);
  float tw = fract(t * .35 + sh * 7.);
  float starOn = step(.984, sh) * smoothstep(.45, .8, yy) * (uMove > 0. ? step(.25, tw) : 1.);
  col = mix(col, hash21(cell + 5.) > .8 ? hx(255., 214., 170.) : vec3(1., .96, .85), starOn);
  // the planet: banded, lit from the upper right, with a tilted ring
  vec2 pc = vec2(W * .8, H * .74);
  vec2 pd = cell - pc;
  float pr = length(pd);
  float ringR = length(vec2(pd.x, pd.y / .28));
  bool ringOn = ringR > 19. && ringR < 26. && mod(floor(ringR), 3.) < 2.;
  float pb = mod(floor(pd.y * .5 + 8.), 3.);
  vec3 planetCol = pb < 1. ? hx(255., 206., 150.) : pb < 2. ? hx(240., 166., 130.) : hx(214., 124., 120.);
  if (ringOn && pd.y >= 0.) col = hx(255., 214., 170.);
  if (pr < 11.) col = (pd.x * .6 + pd.y * .5 < -3.) ? planetCol * .6 : planetCol * (pd.x + pd.y > 8. ? 1.12 : 1.);
  if (ringOn && pd.y < 0.) col = hx(255., 226., 190.);
  vec2 mm = cell - vec2(W * .34, H * .84);
  if (dot(mm, mm) < 20.) col = dot(mm, mm + vec2(4., -3.)) < 16. ? hx(236., 230., 255.) : hx(176., 166., 222.);
  // a floating island with one tree, bobbing
  vec2 isl = cell - vec2(floor(W * .16), floor(H * .66 + 2. * sin(t * .5)));
  if (abs(isl.x) < 11. && isl.y < 2. && isl.y > -9. + abs(isl.x) * .55 + 1.) col = isl.y > -2. ? hx(98., 200., 110.) : (hash21(floor(isl)) > .7 ? hx(96., 62., 92.) : hx(128., 82., 98.));
  if (abs(isl.x - 3.) < 1. && isl.y >= 2. && isl.y < 6.) col = hx(110., 70., 80.);
  if (length(vec2(isl.x - 3., (isl.y - 8.) * 1.2)) < 4.2) col = hash21(cell) > .85 ? hx(120., 224., 130.) : hx(52., 150., 100.);
  // clouds: flat pixel puffs with a darker underside, drifting
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float cxw = mod(W * (.15 + .33 * fi) + t * (1.6 + fi * .5) + 30., W + 60.) - 30.;
    float cyy = H * (.56 + .07 * fi) + fi * 3.;
    float dx = cx - cxw, dy = cy - cyy;
    float w = 12. + fi * 3.;
    float body = step(abs(dx), w) * step(abs(dy), 1.) + step(abs(dx - 2.), w * .5) * step(abs(dy - 2.), 1.5);
    if (body > .5) col = mix(col, dy < -.5 ? hx(214., 110., 160.) : hx(255., 190., 190.), .85 * smoothstep(.42, .6, yy));
  }
  // far mountains: lit on the side that faces the planet, snow on the tall peaks, a castle on the ridge
  float fx = cx + scroll * .12;
  float rf = ridgeFar(fx);
  if (cy < rf) {
    bool lit = ridgeFar(fx + 3.) < rf && cy > rf - 7.;
    col = cy >= rf - 1. ? hx(104., 78., 172.) : lit ? hx(86., 62., 148.) : hx(56., 40., 108.);
    if (rf > 41. && ridgeFar(fx - 4.) < rf + 1. && ridgeFar(fx + 4.) < rf + 1. && cy > rf - 3. - floor(hash11(floor(fx)) * 2.)) col = lit || cy >= rf - 1. ? hx(238., 226., 255.) : hx(190., 178., 230.);
  }
  float cax = mod(fx + 50., 420.) - 50.;
  float cl = cax - 210.;
  if (abs(cl) < 10.) {
    float cdy = cy - ridgeFar(210. + (fx - cax));
    float aa = abs(cl);
    bool body = cdy > -7. && cdy < 8. && aa <= 8.;
    bool tower = aa >= 6. && aa <= 8. && cdy < 12.;
    bool keep = aa <= 3. && cdy < 14.;
    bool roof = aa <= 4. - (cdy - 14.) * 1.6 && cdy >= 14. && cdy < 17.;
    bool merl = (cdy >= 8. && cdy < 9.) && mod(aa, 2.) < 1. && aa <= 8.;
    if (cdy > -7. && (body || tower || keep || roof || merl)) {
      col = roof ? hx(120., 70., 130.) : hx(40., 28., 86.);
      float win = (abs(cl + 4.) < .5 && cdy == 4.) || (abs(cl) < .5 && cdy == 9.) || (abs(cl - 4.) < .5 && cdy == 4.) ? 1. : 0.;
      col = mix(col, hx(255., 214., 110.), win * step(.25, fract(t * .15 + hash11(cl) * 3.)));
    }
  }
  // mist between the far and the mid layers
  float mist = smoothstep(.0, 1., 1. - abs(yy - .28) * 5.5) * .22;
  col = mix(col, hx(255., 170., 150.), mist * (.6 + .4 * n1(cx * .03 + t * .2, 70.)));
  // mid hills with jittered trees of three kinds
  float mx = cx + scroll * .35;
  float rm = ridgeMid(mx);
  if (cy < rm) col = cy >= rm - 1. ? hx(60., 150., 122.) : (hash21(floor(vec2(mx, cy) * .5)) > .86 ? hx(36., 96., 100.) : hx(26., 66., 94.));
  float tc = floor(mx / 13.);
  float tj = (hash11(tc + .5) - .5) * 4.;
  float tl = mx - (tc * 13. + 6.5 + tj);
  float th = 6. + floor(hash11(tc + 9.) * 8.);
  float kindT = hash11(tc + 31.);
  if (hash11(tc + 3.) > .35 && abs(tl) < 6. && cy < 34.) {
    float tdy = cy - ridgeMid(tc * 13. + 6.5 + tj);
   if (tdy >= -1.) {
    bool hit = false;
    vec3 tcol = hx(26., 94., 84.);
    if (kindT < .5) { // pine: layered skirts
      float lay = mod(tdy, 4.);
      hit = tdy < th && abs(tl) <= (th - tdy) * .45 + .5 + lay * .12;
      tcol = tl > 0. ? hx(30., 110., 92.) : (mod(tl + tdy, 5.) < 1.2 ? hx(78., 168., 110.) : hx(24., 86., 80.));
    } else if (kindT < .8) { // round broadleaf
      vec2 cq = vec2(tl, (tdy - th * .55) * 1.15);
      hit = length(cq) < th * .38 + 1. || (abs(tl) < .6 && tdy < th * .4);
      tcol = (abs(tl) < .6 && tdy < th * .4) ? hx(96., 62., 70.) : (dot(cq, vec2(-.7, .7)) > th * .15 ? hx(120., 214., 120.) : hx(44., 134., 98.));
    } else { // tall poplar
      hit = tdy < th + 3. && abs(tl) <= 1.2 + 1.2 * smoothstep(th + 3., 3., tdy) * .0 + (tdy > 3. && tdy < th ? 1. : 0.);
      tcol = tl > 0. ? hx(60., 150., 110.) : hx(30., 100., 90.);
    }
    if (hit) col = tcol;
   }
  }

  // ── ground: irregular stone slabs, strata, grass tufts and flowers ──
  float gx = cx + scroll;
  if (cy < GROUND) {
    float row = floor(cy / 4.);
    float slabW = 6. + floor(hash11(row + 3.) * 6.);
    float off = hash11(row) * 20.;
    float sid = floor((gx + off) / slabW);
    float sl = mod(gx + off, slabW);
    bool mortar = mod(cy, 4.) < 1. || sl < 1.;
    float tone = hash21(vec2(sid, row));
    col = tone > .8 ? hx(150., 98., 96.) : tone > .35 ? hx(124., 78., 88.) : hx(102., 64., 82.);
    if (!mortar && sl < 2. && mod(cy, 4.) > 2.) col *= 1.12;
    if (mortar) col = hx(66., 42., 68.);
    float depth = (GROUND - cy) / GROUND;
    col *= 1. - .28 * depth;
    if (cy >= GROUND - 3.) col = cy >= GROUND - 1. ? hx(120., 224., 120.) : hx(58., 168., 96.);
    if (cy == GROUND - 1. && hash21(vec2(floor(gx), 3.)) > .72) col = hx(204., 250., 150.);
  }
  float tuft = hash21(vec2(floor(gx), 8.));
  if (cy == GROUND && tuft > .62) col = tuft > .94 ? hx(255., 120., 168.) : hx(96., 200., 110.);
  if (cy == GROUND + 1. && tuft > .9) col = tuft > .97 ? hx(255., 226., 110.) : hx(120., 224., 130.);
  if (cy == GROUND + 1. && tuft > .94 && tuft < .96) col = hx(255., 120., 168.);
  // things standing on the ground (they scroll with it): crystals, a signpost, a lantern, rocks
  float oid = floor((gx + 6.) / 61.);
  float ol = gx + 6. - oid * 61. - 6.;
  float oh = hash11(oid + 4.);
  float odY = cy - GROUND;
  if (oh > .25) {
    float ch = 5. + floor(hash11(oid + 2.) * 6.);
    float wpx = (ch - odY) * .32;
    if (odY >= 0. && odY <= ch && abs(ol - 20.) <= wpx + .6) col = ol < 20. ? hx(94., 230., 255.) : hx(40., 170., 220.);
    float ch2 = ch * .6;
    if (odY >= 0. && odY <= ch2 && abs(ol - 25.) <= (ch2 - odY) * .32 + .6) col = hx(150., 120., 255.);
  }
  if (oh > .55) { // wooden signpost with an arrow
    if (abs(ol - 44.) < .6 && odY >= 0. && odY < 9.) col = hx(110., 72., 74.);
    if (odY >= 6. && odY < 9. && ol > 41. && ol < 49. && (49. - ol) > abs(odY - 7.5) - .5) col = hx(214., 160., 100.);
  }
  float rid = floor((gx + 3.) / 29.);
  float rl = gx + 3. - rid * 29. - 3.;
  if (hash11(rid + 12.) > .4 && odY >= 0. && odY < 3. && abs(rl - 10.) < 3. - odY * 1.1 + .5) col = odY > 1. ? hx(176., 150., 190.) : hx(110., 92., 130.);
  float lid = floor((gx + 2.) / 97.);
  float ll = gx + 2. - lid * 97. - 2.;
  if (hash11(lid + 41.) > .4) { // lantern post
    if (abs(ll - 60.) < .6 && odY >= 0. && odY < 12.) col = hx(70., 50., 80.);
    if (abs(ll - 60.) < 2. && odY >= 12. && odY < 15.) col = mod(floor(t * 3. + lid), 7.) < 6. ? hx(255., 220., 120.) : hx(255., 170., 90.);
  }

  // ── the cast ──
  float cyc = clear ? abs(sin(age * 9.)) * 9. * big : 0.;
  float tw2 = mod(t, 9.);
  bool waving = tw2 > 7.5;
  vec2 homePip = vec2(W * .3 / res.x, (GROUND + 6.) / H);
  float alarmPip = texture(uS, homePip).g;
  float jPip = smoothstep(.12, .5, alarmPip) * abs(sin(t * 12.)) * 7.;
  float pipLift = jPip + cyc;
  // UFO with a tractor beam (also decides which jelly gets lifted)
  float ufoX = W * (.5 + .22 * sin(t * .21)) ;
  float ufoY = H * .5 + 4. * sin(t * .8);
  bool beamOn = mod(t, 12.) > 6.5 && mod(t, 12.) < 10.5 && !clear;
  // contact shadows first (the ground cast lives in the lower two thirds, the sky cast in the upper: each half skips the other's sprites)
  if (cy < 60.) {
  shadow(col, cell, floor(W * .3) + 6., 5., pipLift);
  // gems
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float wx = mod(W * .2 + fi * 64. - scroll + 40., max(W, 200.) + 60.) - 30.;
    float wy = 34. + 4. * sin(t * 1.6 + fi * 1.7) + 8. * mod(fi, 2.);
    int gf = int(mod(floor(t * 5. + fi), 4.));
    over(col, spr(${F.gem0} + gf, cell, vec2(floor(wx), floor(wy)), false));
  }
  // jellies hop along the ground, in three colours; one near the UFO beam rises
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float period = max(W, 200.) + 60.;
    float wx = mod(W * (.55 + .31 * fi) + fi * 17. - scroll + 30., period) - 30.;
    float ph = fract(t * (.5 + .13 * fi));
    float hop = ph < .5 ? 4. * ph * 2. * (1. - ph * 2.) * 16. : 0.;
    float scared = texture(uS, vec2(clamp((wx + 6.) / W, 0., 1.), (GROUND + 6.) / H)).g;
    float inBeam = beamOn && abs(wx + 6. - ufoX) < 9. ? 1. : 0.;
    float hopA = hop + smoothstep(.1, .5, scared) * (4. + abs(sin(t * 10. + fi * 2.)) * 8.) + cyc + inBeam * (10. + 6. * sin(t * 3.));
    vec3 tint = fi < .5 ? hx(95., 224., 122.) : fi < 1.5 ? hx(255., 120., 190.) : hx(110., 170., 255.);
    shadow(col, cell, floor(wx) + 6., 5., hopA);
    over(col, sprT(hopA > 1.5 ? ${F.blobA} : ${F.blobR}, cell, vec2(floor(wx), GROUND - 1. + floor(hopA)), mod(fi, 2.) > .5, tint));
    if (scared > .35) over(col, spr(${F.alert}, cell, vec2(floor(wx), GROUND + 12. + floor(hopA)), false));
  }
  // Slowpoke the snail crawls the other way round, one slow frame at a time
  {
    float period = max(W, 200.) + 60.;
    float sx = mod(W * .42 + 20. - scroll + t * 1.5 + 30., period) - 30.;
    int sf = int(mod(floor(t * 1.4), 2.));
    shadow(col, cell, floor(sx) + 6., 5., 0.);
    over(col, spr(sf == 0 ? ${F.snailA} : ${F.snailB}, cell, vec2(floor(sx), GROUND - 1.), false));
  }
  // Pip walks, stops to wave now and then, jumps when the dice hit
  int pf = int(mod(floor(mt * 6.), 2.));
  float pipY = GROUND - 1. + floor(pipLift) + (!waving && pipLift < 1.5 ? floor(abs(sin(mt * 6.)) * 1.2) : 0.);
  int pipFrame = pipLift > 1.5 ? ${F.pipJ} : waving ? (mod(floor(t * 4.), 2.) < 1. ? ${F.pipW} : ${F.pipA}) : (pf == 0 ? ${F.pipA} : ${F.pipB});
  over(col, spr(pipFrame, cell, vec2(floor(W * .3), pipY), false));
  if (alarmPip > .35) over(col, spr(${F.alert}, cell, vec2(floor(W * .3), GROUND + 12. + floor(jPip)), false));
  }
  // the UFO and its beam
  if (beamOn) {
    float bw = (cy - (GROUND + 1.)) / (ufoY - GROUND) ;
    if (cy < ufoY && cy > GROUND && abs(cx - ufoX - 6.) < 3. + (1. - bw) * 6. && hash21(cell + floor(t * 6.)) > .45) col = mix(col, hx(255., 244., 170.), .45);
  }
  if (cy > 28.) {
  over(col, spr(mod(floor(t * 3.), 2.) < 1. ? ${F.ufoA} : ${F.ufoB}, cell, vec2(floor(ufoX), floor(ufoY)), false));
  // Skylark birds glide in a loose flock; a hit sends them up
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float bx = mod(t * (7. + fi * .8) + fi * 15. + W * .1, W + 40.) - 20.;
    float by = H * .62 + fi * 4. + 3. * sin(t * .9 + fi * 2.) + (mod(fi, 2.) < 1. ? 8. : 0.);
    float flee = texture(uS, vec2(clamp(bx / W, 0., 1.), clamp(by / H, 0., 1.))).g;
    by += smoothstep(.1, .5, flee) * 12.;
    over(col, spr(mod(floor(t * 5. + fi), 2.) < 1. ? ${F.birdU} : ${F.birdD}, cell, vec2(floor(bx), floor(by)), false));
  }
  // Flutter the moth loops and darts
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float lx = W * (.3 + .35 * fi) + 16. * sin(t * .6 + fi * 2.) + 6. * sin(t * 1.9 + fi);
    float ly = H * .5 + fi * 8. + 7. * sin(t * 1.1 + fi) + 3. * cos(t * 2.3);
    over(col, spr(mod(floor(t * 8. + fi), 2.) < 1. ? ${F.mothU} : ${F.mothD}, cell, vec2(floor(lx), floor(ly)), cos(t * .6 + fi * 2.) < 0.));
  }
  // Comet the rocket flies a wave across the sky (a laser dash replaces it during a straight)
  float rx = mod(t * 13. + 14., W + 50.) - 30.;
  float ry = H * .8 + 7. * sin(t * 1.1);
  if (dash) { rx = age * (W + 60.) * .6 - 24.; ry = H * .66; }
  over(col, spr(mod(floor(t * 14.), 2.) < 1. ? ${F.rocketA} : ${F.rocketB}, cell, vec2(floor(rx), floor(ry)), false));
  if (dash) {
    float beam = step(cy, floor(ry) + 6.) * step(floor(ry) + 5., cy) * step(floor(rx) + 12., cx);
    col = mix(col, hx(255., 250., 190.), beam * big * step(.5, fract(cx * .25 + age * 14.)));
  }
  }

  // ── Lv.3: the dice ──
  float star = step(.2, s.b) * step(.5, hash21(floor(cell / 6.)));
  vec2 sc = mod(cell, 6.) - 3.;
  col = mix(col, hx(255., 214., 90.), star * step(abs(sc.x) + abs(sc.y), 2.5) * .9 * step(.3, s.b));
  vec2 bc = floor(cell / 2.);
  float bh = hash21(bc + 3.);
  float rFall = max(s.r, texture(uS, vUv + vec2(0., .04)).r * .9);
  float bk = step(1. - rFall * 1.3, bh) * step(.08, rFall);
  vec3 sparkCol = bh < .25 ? hx(255., 216., 74.) : bh < .5 ? hx(255., 122., 61.) : bh < .75 ? hx(94., 230., 255.) : hx(255., 255., 255.);
  col = mix(col, sparkCol, bk);

  // ── big moments ──
  if (shower) {
    float colId = floor(cx / 14.);
    float hs = hash11(colId + 11.);
    float gy = H + 10. - (age * (46. + hs * 30.) - hs * 80.);
    int gf2 = int(mod(floor(age * 8. + hs * 4.), 4.));
    over(col, spr(${F.gem0} + gf2, cell, vec2(colId * 14. + 1., floor(gy)), false) * vec4(1., 1., 1., step(.15, hs) * clamp(big * 3., 0., 1.)));
  }
  if (clear) {
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float a2 = age - fi * .55;
      if (a2 > 0. && a2 < 1.6) {
        vec2 fc = vec2(W * (.2 + .3 * fi), H * (.6 + .12 * mod(fi * 2., 3.)));
        vec2 d = cell - fc;
        float r = length(d);
        float rr = a2 * 26.;
        float ang = atan(d.y, d.x);
        float sect = step(.35, fract(ang * 1.5915));
        float dots = sect * step(abs(r - rr), 2.2) + step(abs(r - rr * .62), 1.6) * step(.5, fract(ang * 1.2732 + .3)) + step(r, 2.5 * (1.6 - a2) * 2.);
        col = mix(col, mod(fi, 3.) < 1. ? hx(255., 216., 74.) : mod(fi, 3.) < 2. ? hx(94., 230., 255.) : hx(255., 122., 168.), clamp(dots, 0., 1.) * (1. - a2 / 1.9));
      }
    }
  }
  // a soft corner falloff only: no scanlines, no overlay that could pass for interface
  vec2 vq = vUv - .5;
  col *= 1. - smoothstep(.55, 1.1, length(vq * vec2(1.1, 1.))) * .28;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
export const arcadeScene = () => new SimScene("board.arcade_screen", UPDATE, DRAW, (rt, sp) => {
  // a hit: sparks at the point, the cast jumps near it (the alarm is wide)
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.1 + 0.05 * im.s, 0.9 + 0.1 * im.s, 0.9, 0, 0);
  // a die at rest lights star blocks around it
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.08, 0, 0, 0.8, 0);
});
