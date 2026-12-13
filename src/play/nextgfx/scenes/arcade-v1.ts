import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 아케이드 (ARCADE-REBUILD-1, OWNER 12-13). A small original pixel-game world at dusk, drawn on a 90-row pixel grid with a fixed 16-colour feel:
 * banded dithered sky, a ringed planet, stepped mountains, pine hills and a brick ground, with the board's own cast of original sprites
 * (Pip the explorer robot, Blobbo the jelly, Comet the rocket, Flutter the moth, spinning gems). No grid, no glow: hard pixels and flat colour,
 * which is what keeps it apart from the neon boards.
 *  - Lv.1 a still frame of the world. Lv.2 the same world moves: the ground scrolls, Pip walks, Blobbo hops, Comet flies a wave, Flutter flaps, stars twinkle.
 *  - Lv.3 the world answers the dice: a hit pops a pixel burst of sparks, the jellies and Pip jump with a "!" over their heads, a die at rest lights
 *    star blocks around it.
 *  - Big moments: straight/small = Comet dashes across and fires a laser (impact sparks on the ridge); full house/bonus = a shower of spinning gems;
 *    yacht/win = "stage clear": the sky palette cycles, fireworks burst in pixel rings and everyone jumps.
 */

// ── sprite sheet ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// 12 x 12 sprites, letters pick a colour of the shared 7-colour sprite palette. A 6-char row is a left half that is mirrored; a 12-char row is full.
const LETTER = ".kwocygp";
const SPRITE_RGB = ["000000", "1a1030", "f6f1ff", "ff7a3d", "5ee6ff", "ffd84a", "5fe07a", "ff5fa8"];
type Rows = string[];
const sym = (r: Rows): Rows => r.map((s) => (s.length === 6 ? s + [...s].reverse().join("") : s));
const pad = (rows: Rows, top = 0): Rows => [...Array(top).fill("............"), ...rows, ...Array(12).fill("............")].slice(0, 12);

const PIP_A = sym(["...kkk", "..kwww", ".kwccc", ".kwckc", ".kwccc", "..kwww", "..kkoo", ".kwooo", ".kwoyy", "..kkoo", "..kwk.", "..kkk."]);
const PIP_B = sym(["...kkk", "..kwww", ".kwccc", ".kwckc", ".kwccc", "..kwww", "..kkoo", ".kwooo", ".kwoyy", "..kkoo", "...kwk", "...kkk"]);
const PIP_J = sym(["...kkk", "..kwww", ".kwccc", ".kwckc", ".kwccc", "..kwww", ".wkkoo", ".wkooo", "..kkoy", "..kkoo", ".kwk..", ".kkk.."]);
const BLOB_R = sym(pad(["...ggg", "..gggg", ".gwwgg", ".gwkgg", ".ggggg", ".gggkk", ".ggggg", ".kkkkk"], 4));
const BLOB_A = sym(["...ggg", "..gggg", ".gwwgg", ".gwkgg", ".ggggg", ".gggkk", "..gggg", "..gggg", "...ggg", "...kkk", "......", "......"]);
const MOTH_U = sym(["....k.", ".pp..k", "pppp.k", "pyppyk", ".pppwk", "..ppwk", "....kk", "......", "......", "......", "......", "......"]);
const MOTH_D = sym(["....k.", ".....k", ".pp..k", "pyppyk", "pppppk", ".pppwk", "..ppwk", "...p.k", "......", "......", "......", "......"]);
const ROCKET_A = ["............", "............", "...o........", "...okkkkkk..", "...kwwwwwwkk", ".y.kwwwwccwk", "yyokwwwwccwk", ".y.kwwwwwwkk", "...okkkkkk..", "...o........", "............", "............"];
const ROCKET_B = ["............", "............", "...o........", "...okkkkkk..", "...kwwwwwwkk", "...kwwwwccwk", ".yokwwwwccwk", "...kwwwwwwkk", "...okkkkkk..", "...o........", "............", "............"];
const gemRows = (rows: Rows): Rows => sym(pad(rows, 2));
const GEM0 = gemRows([".....k", "....kc", "...kcw", "..kccw", "..kccc", "...kcc", "....kc", ".....k"]);
const GEM1 = gemRows([".....k", ".....c", "....kc", "...kcw", "...kcc", "....kc", ".....c", ".....k"]);
const GEM2 = gemRows([".....k", ".....c", ".....c", ".....c", ".....c", ".....c", ".....c", ".....k"]);
const ALERT = sym(["....kk", "....ky", "....ky", "....ky", "....ky", "....ky", "....kk", "......", "....kk", "....ky", "....kk", "......"]);
const FRAMES: Rows[] = [PIP_A, PIP_B, PIP_J, BLOB_R, BLOB_A, MOTH_U, MOTH_D, ROCKET_A, ROCKET_B, GEM0, GEM1, GEM2, GEM1, ALERT];
const F = { pipA: 0, pipB: 1, pipJ: 2, blobR: 3, blobA: 4, mothU: 5, mothD: 6, rocketA: 7, rocketB: 8, gem0: 9, alert: 13 };

/** Packs the frames into ints (3 bits per pixel, two ints per row: x 0..5 and x 6..11), row 0 = the sprite's bottom. */
function atlasGlsl(): string {
  const ints: number[] = [];
  for (const rows of FRAMES) {
    if (rows.length !== 12 || rows.some((r) => r.length !== 12)) throw new Error("arcade sprite must be 12 x 12");
    for (let y = 0; y < 12; y++) {
      const row = rows[11 - y];
      for (let half = 0; half < 2; half++) {
        let v = 0;
        for (let i = 0; i < 6; i++) v |= (LETTER.indexOf(row[half * 6 + i]) & 7) << (3 * i);
        ints.push(v);
      }
    }
  }
  const pal = SPRITE_RGB.map((h) => `vec3(${[0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(",")})`);
  return `const int ATLAS[${ints.length}] = int[${ints.length}](${ints.join(",")});
const vec3 SPAL[8] = vec3[8](${pal.join(",")});
vec4 spr(int f, vec2 c, vec2 org, bool flip){
  vec2 q = floor(c - org);
  if (q.x < 0. || q.x > 11. || q.y < 0. || q.y > 11.) return vec4(0.);
  int x = int(q.x); if (flip) x = 11 - x;
  int w = ATLAS[(f * 12 + int(q.y)) * 2 + (x >= 6 ? 1 : 0)];
  int ci = (w >> (3 * (x >= 6 ? x - 6 : x))) & 7;
  return ci == 0 ? vec4(0.) : vec4(SPAL[ci], 1.);
}`;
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
float bayer(vec2 c){
  const float B[16] = float[16](0.,8.,2.,10., 12.,4.,14.,6., 3.,11.,1.,9., 15.,7.,13.,5.);
  ivec2 i = ivec2(mod(c, 4.));
  return (B[i.y * 4 + i.x] + .5) / 16.;
}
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
float ridgeFar(float x){ return 30. + floor(9. * sin(x * .045 + 1.3) + 6. * sin(x * .113 + .4) + 3. * sin(x * .29)); }
float ridgeMid(float x){ return 19. + floor(5. * sin(x * .06 + 3.) + 3. * sin(x * .17 + 1.)); }
void over(inout vec3 col, vec4 s){ col = mix(col, s.rgb, s.a); }
// 4-point pixel sparkle centred on c
float spark(vec2 cell, vec2 c, float r){ vec2 d = abs(cell - c); return step(d.x + d.y, r) * step(min(d.x, d.y), .5) + step(max(d.x, d.y), .5); }

void main(){
  vec2 res = vec2(H * uA, H);
  vec2 cell = floor(vUv * res);
  float cx = cell.x, cy = cell.y, W = res.x;
  vec4 s = texture(uS, vUv);
  float t = uT;
  float scroll = t * 5.;
  float big = uBig, age = uBigAge, kind = uBigKind;
  bool clear = big > 0. && kind > 4.5;
  bool shower = big > 0. && kind > 2.5 && kind < 4.5;
  bool dash = big > 0. && kind < 2.5;
  float party = clear ? big : 0.;

  // ── sky: eight dithered bands, a ringed planet, stars, clouds ──
  float yy = cy / H;
  float bf = clamp((yy - .2) / .72, 0., 1.) * 7.;
  float shift = clear ? floor(age * 6.) : 0.;
  int band = int(clamp(floor(bf + bayer(cell) - .5 + .5), 0., 7.));
  vec3 col = skyBand(int(mod(float(band) + shift, 8.)));
  float sh = hash21(cell);
  float tw = fract(t * .35 + sh * 7.);
  float starOn = step(.985, sh) * step(.18, yy) * (uMove > 0. ? step(.25, tw) : 1.);
  col = mix(col, vec3(1., .96, .85), starOn * smoothstep(.3, .75, yy));
  // planet
  vec2 pc = vec2(W * .8, H * .74);
  vec2 pd = cell - pc;
  float pr = length(pd);
  float ringY = pd.y / .28;
  float ringR = length(vec2(pd.x, ringY));
  float ring = step(19., ringR) * step(ringR, 26.) * step(.5, mod(floor(ringR * .5), 2.) + .5);
  bool ringFront = pd.y < 0.;
  vec3 planetCol = pr < 11. ? (mod(floor(pd.y * .5 + 8.), 3.) < 1. ? hx(255., 206., 150.) : mod(floor(pd.y * .5 + 8.), 3.) < 2. ? hx(240., 166., 130.) : hx(214., 124., 120.)) : vec3(0.);
  if (ring > .5 && !ringFront) col = hx(255., 214., 170.);
  if (pr < 11.) col = pd.x + pd.y * .6 > 5. ? planetCol * .72 : planetCol;
  if (ring > .5 && ringFront) col = hx(255., 226., 190.);
  // two moons
  vec2 mm = cell - vec2(W * .34, H * .84);
  if (dot(mm, mm) < 20.) col = dot(mm, mm + vec2(4., -3.)) < 16. ? hx(236., 230., 255.) : hx(176., 166., 222.);
  // clouds: flat pixel bars that drift
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float cxw = mod(W * (.15 + .33 * fi) + t * (1.6 + fi * .5) + 30., W + 60.) - 30.;
    float cyy = H * (.58 + .06 * fi) + fi * 4.;
    float dx = cx - cxw, dy = cy - cyy;
    float w = 12. + fi * 3.;
    float c0 = step(abs(dx), w) * step(abs(dy), 1.) + step(abs(dx), w * .55) * step(dy, 3.) * step(-1., dy) * step(abs(dy - 2.), 1.5);
    col = mix(col, hx(255., 166., 170.), clamp(c0, 0., 1.) * .8 * smoothstep(.45, .62, yy));
  }
  // far mountains (stepped, deep violet) with a lit ridge row
  float fx = cx + scroll * .12;
  float rf = ridgeFar(fx);
  if (cy < rf) col = cy >= rf - 1. ? hx(96., 70., 160.) : (mod(floor(fx * .3) + floor(cy * .25), 5.) < 1. && cy > rf - 6. ? hx(70., 50., 130.) : hx(58., 42., 112.));
  // mid hills with pines
  float mx = cx + scroll * .35;
  float rm = ridgeMid(mx);
  if (cy < rm) col = cy >= rm - 1. ? hx(44., 120., 118.) : hx(28., 70., 96.);
  float pid = floor(mx / 11.);
  float ph = 7. + floor(hash11(pid) * 6.);
  float plocal = mx - pid * 11. - 5.;
  float pbase = ridgeMid(pid * 11. + 5.);
  float pdy = cy - pbase;
  float pine = step(.4, hash11(pid + 9.)) * step(0., pdy) * step(pdy, ph) * step(abs(plocal), (ph - pdy) * .42 + .5) + step(.4, hash11(pid + 9.)) * step(-1., pdy) * step(pdy, 0.) * step(abs(plocal), .5);
  if (pine > .5) col = mod(plocal + pdy, 4.) < 1.2 ? hx(78., 168., 110.) : hx(26., 94., 84.);

  // ── ground: grass edge, brick earth ──
  float gx = cx + scroll;
  if (cy < GROUND) {
    float row = floor(cy / 4.);
    float bx = mod(gx + mod(row, 2.) * 4., 8.);
    bool mortar = mod(cy, 4.) < 1. || bx < 1.;
    col = mortar ? hx(70., 44., 70.) : (hash21(vec2(floor((gx + mod(row, 2.) * 4.) / 8.), row)) > .8 ? hx(150., 96., 92.) : hx(124., 76., 86.));
    if (cy >= GROUND - 3.) col = cy >= GROUND - 1. ? hx(120., 224., 120.) : hx(58., 168., 96.);
    if (cy == GROUND - 1. && hash21(vec2(floor(gx), 3.)) > .7) col = hx(200., 250., 150.);
  }
  // crystals and bushes standing on the ground (world objects, they scroll with it)
  float oid = floor((gx + 6.) / 53.);
  float olocal = gx + 6. - oid * 53. - 6.;
  if (hash11(oid + 4.) > .3) {
    float cdy = cy - GROUND;
    float ch = 5. + floor(hash11(oid + 2.) * 5.);
    float on = step(0., cdy) * step(cdy, ch);
    float wpx = (ch - cdy) * .32;
    float body = on * step(abs(olocal - 20.), wpx + .6);
    if (body > .5) col = olocal < 20. ? hx(94., 230., 255.) : hx(40., 170., 220.);
    float body2 = step(0., cdy) * step(cdy, ch * .6) * step(abs(olocal - 25.), (ch * .6 - cdy) * .32 + .6);
    if (body2 > .5) col = hx(150., 120., 255.);
  }
  float bid = floor((gx + 9.) / 37.);
  float blocal = gx + 9. - bid * 37. - 9.;
  float bdy = cy - GROUND;
  if (hash11(bid + 7.) > .35 && bdy >= 0. && bdy < 4.) {
    float rr = 5. - bdy * 1.3;
    if (abs(blocal - 14.) < rr && dot(vec2(blocal - 14., bdy - .5), vec2(blocal - 14., bdy - .5)) < 22.) col = bdy > 2. ? hx(120., 224., 130.) : hx(58., 160., 100.);
    if (bdy == 3. && blocal == 15. && hash11(bid) > .5) col = hx(255., 120., 160.);
  }

  // ── the cast ──
  float cyc = clear ? abs(sin(age * 9.)) * 9. * big : 0.;
  // alarm sampled where each character stands: they jump and show a "!"
  vec2 homePip = vec2(W * .3 / res.x, (GROUND + 6.) / H);
  float alarmPip = texture(uS, homePip).g;
  float jPip = smoothstep(.12, .5, alarmPip) * abs(sin(t * 12.)) * 7.;
  // gems
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float wx = mod(W * .2 + fi * 64. - scroll + 40., max(W, 200.) + 60.) - 30.;
    float wy = 36. + 4. * sin(t * 1.6 + fi * 1.7) + 8. * mod(fi, 2.);
    int gf = int(mod(floor(t * 5. + fi), 4.));
    over(col, spr(${F.gem0} + gf, cell, vec2(floor(wx), floor(wy)), false));
  }
  // jellies hop along the ground
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float period = max(W, 200.) + 60.;
    float wx = mod(W * (.55 + .31 * fi) + fi * 17. - scroll + 30., period) - 30.;
    float ph = fract(t * (.5 + .13 * fi));
    float hop = ph < .5 ? 4. * ph * 2. * (1. - ph * 2.) * 16. : 0.;
    float scared = texture(uS, vec2(clamp((wx + 6.) / W, 0., 1.), (GROUND + 6.) / H)).g;
    float hopA = hop + smoothstep(.1, .5, scared) * (4. + abs(sin(t * 10. + fi * 2.)) * 8.) + cyc;
    over(col, spr(hopA > 1.5 ? ${F.blobA} : ${F.blobR}, cell, vec2(floor(wx), GROUND - 1. + floor(hopA)), mod(fi, 2.) > .5));
    if (scared > .35) over(col, spr(${F.alert}, cell, vec2(floor(wx), GROUND + 12. + floor(hopA)), false));
  }
  // Pip walks along the ground (a two-frame walk cycle) and bounces on the beat of the world
  int pf = int(mod(floor(t * 6.), 2.));
  float pipY = GROUND - 1. + floor(jPip + cyc) + (uMove > 0. ? floor(abs(sin(t * 6.)) * 1.2) : 0.);
  int pipFrame = (jPip + cyc) > 1.5 ? ${F.pipJ} : (pf == 0 ? ${F.pipA} : ${F.pipB});
  over(col, spr(pipFrame, cell, vec2(floor(W * .3), pipY), false));
  if (alarmPip > .35) over(col, spr(${F.alert}, cell, vec2(floor(W * .3), GROUND + 12. + floor(jPip)), false));
  // moths flutter
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float mx2 = W * (.3 + .35 * fi) + 14. * sin(t * .6 + fi * 2.) ;
    float my = H * .56 + fi * 9. + 6. * sin(t * 1.1 + fi);
    int wf = int(mod(floor(t * 8. + fi), 2.));
    over(col, spr(wf == 0 ? ${F.mothU} : ${F.mothD}, cell, vec2(floor(mx2), floor(my)), cos(t * .6 + fi * 2.) < 0.));
  }
  // Comet the rocket flies a wave across the sky (a laser dash replaces it during a straight)
  float rx = mod(t * 13. + 14., W + 50.) - 30.;
  float ry = H * .8 + 7. * sin(t * 1.1) + (uMove > 0. ? 0. : 0.);
  if (dash) { rx = age * (W + 60.) * .6 - 24.; ry = H * .66; }
  int rkf = int(mod(floor(t * 14.), 2.));
  over(col, spr(rkf == 0 ? ${F.rocketA} : ${F.rocketB}, cell, vec2(floor(rx), floor(ry)), false));
  if (dash) {
    float beam = step(cy, floor(ry) + 6.) * step(floor(ry) + 5., cy) * step(floor(rx) + 12., cx);
    col = mix(col, hx(255., 250., 190.), beam * big * step(.5, fract(cx * .25 + age * 14.)));
  }

  // ── Lv.3: the dice ──
  // star blocks light up around a die at rest
  float star = step(.2, s.b) * step(.5, hash21(floor(cell / 6.))) ;
  vec2 sc = mod(cell, 6.) - 3.;
  col = mix(col, hx(255., 214., 90.), star * step(abs(sc.x) + abs(sc.y), 2.5) * .9 * step(.3, s.b));
  // spark burst of a hit: coloured pixel blocks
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
    // fireworks: three bursts of pixel rings, staggered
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

  // HUD: three hearts and a gem counter
  {
    const int HEART[6] = int[6](0x1B, 0x7F, 0x7F, 0x3E, 0x1C, 0x08);
    for (int i = 0; i < 3; i++) {
      vec2 hq = cell - vec2(4. + float(i) * 9., H - 10.);
      if (hq.x >= 0. && hq.x < 7. && hq.y >= 0. && hq.y < 6.) {
        int rowBits = HEART[5 - int(hq.y)];
        if (((rowBits >> (6 - int(hq.x))) & 1) == 1) col = (hq.x < 3. && hq.y > 3.5) ? hx(255., 200., 214.) : hx(255., 70., 110.);
      }
    }
    over(col, spr(${F.gem0}, cell, vec2(W - 22., H - 14.), false));
    vec2 cq = cell - vec2(W - 10., H - 9.);
    if (cq.x >= 0. && cq.x < 7. && cq.y >= 0. && cq.y < 5. && mod(cq.x, 2.) < 1.) col = hx(255., 244., 220.);
  }
  // arcade monitor hint: faint scanlines every third row, a soft corner falloff
  col *= 1. - .07 * step(2., mod(cy, 3.));
  vec2 vq = vUv - .5;
  col *= 1. - smoothstep(.5, 1.05, length(vq * vec2(1.15, 1.))) * .35;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
export const arcadeV1Scene = () => new SimScene("board.arcade_screen", UPDATE, DRAW, (rt, sp) => {
  // a hit: sparks at the point, the cast jumps near it (the alarm is wide)
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.1 + 0.05 * im.s, 0.9 + 0.1 * im.s, 0.9, 0, 0);
  // a die at rest lights star blocks around it
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.08, 0, 0, 0.8, 0);
});
