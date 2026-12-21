/**
 * CELESTIAL-INFERNAL-6 (OWNER 12-22 brief §8): light, material and depth candidates for the product boards "천국" and "지옥".
 *
 * The artwork, composition, palette, objects and the fx layer of CELESTIAL-INFERNAL-5 are the product's own: these are three grading passes that run on the finished picture and
 * only change how it is lit (candidate 1), what it is made of (2) and how deep the space reads (3). `uVar` picks the candidate in the lab; 0 returns the colour untouched, so the
 * same board in the lab can be flipped between "운영(현재)" and a candidate on the same frame. Nothing here draws a new object: every term is a function of the colour that is
 * already there, the screen position, the sun / the glow of the chasm and the dice field. Declared before `main` of each scene, after the CELESTIAL-INFERNAL-5 fx layer (its `sparkAt` is used here; the scene's globals are in scope).
 * Cost: no extra scene evaluation (the picture is composed once), at most one `vnoise` per layer and a handful of hashes; the lab reports the measured frame cost per candidate.
 */
export const HEAVEN_GRADE = `
float lumOf(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
vec3 heavenGrade(vec3 col, vec2 q, vec2 grad){
  int m = int(uVar + .5);
  if (m < 1) return col;
  float lum = lumOf(col);
  bool up = q.y >= FL;
  vec2 d = q - sunP; float r = length(d);
  vec3 warm = mix(cGold, vec3(1., .96, .85), .5);
  float mv = uLv > 1.5 ? 1. : 0.;
  float dl = max(FL - q.y, 0.);
  float heat = clamp(fld.b * 1.3 + abs(fld.r) * 3. + fld.a * .6, 0., 1.) * (uLv > 2.5 ? 1. : 0.);
  if (m == 1) {
    // light and atmosphere: one key light. Warm highlights and cool shade, a sun-side veil, haze that lifts the far sea, a pool of light at the sun's foot on the terrace
    col = mix(col, col * vec3(.88, .94, 1.1), smoothstep(.7, .15, lum) * .4);
    col = mix(col, col * vec3(1.07, 1., .88) + vec3(.025, .014, 0.), smoothstep(.5, .95, lum) * .4);
    col *= .93 + .11 * exp(-r * .8);
    col += warm * exp(-r * 1.5) * .11;
    float hz = exp(-pow((q.y - HZ) / .17, 2.)) * (up ? 1. : 0.);
    col = mix(col, mix(cCL, warm, .3 + .3 * exp(-r * 1.2)), hz * .17);
    if (!up) {
      col = mix(col, col * vec3(.84, .9, 1.05), smoothstep(0., .3, dl) * .4);
      col += warm * exp(-pow((q.x - sunP.x * .9) / (.35 + .9 * dl), 2.)) * exp(-dl * 5.) * .14;
    }
    col *= 1. + .02 * sin(uT * .4) * mv;
    col += warm * heat * .1;
  } else if (m == 2) {
    // material: the marble is polished stone that mirrors more at a grazing angle, the gold reads as metal with a highlight that travels, the base of the rail is in contact shadow
    float gold = smoothstep(.3, .55, (max(col.r, col.g) - col.b) / max(max(col.r, col.g), .01)) * smoothstep(.04, .15, col.r - col.g + .1) * smoothstep(.35, .6, lum) * (1. - smoothstep(.85, .97, lum));
    float s = fract(q.x * .6 + q.y * .45 - uT * .06 * mv - .1 * sunP.x);
    float band = exp(-pow((s - .5) / .035, 2.));
    col += warm * gold * (band * .5 + .06) * (1. + heat * 1.2);
    if (!up) {
      float z = 1. / (HY - q.y);
      vec2 tp = vec2(q.x * z * 1.3, z * 2.6);
      float pol = .55 + .45 * vnoise(tp * 3.);
      float fres = pow(1. - clamp(dl / .3, 0., 1.), 2.);
      col = mix(col, warm, fres * .1 * pol);
      float streak = exp(-pow((q.x - sunP.x * .9) / (.1 + .35 * dl), 2.)) * smoothstep(0., .05, dl);
      col += warm * streak * pol * pol * .3;
      col *= .97 + .06 * vnoise(tp * 24.);
      col *= 1. - .12 * exp(-dl * 45.);
    }
  } else {
    // depth: aerial perspective on the far sea, contrast and colour in front, soft light dust at three distances (the near one out of focus), crepuscular shafts from the sun
    float far = exp(-pow((q.y - HZ + .01) / .13, 2.)) * (up ? 1. : 0.);
    col = mix(col, mix(cCL, cMid, .35), far * .15);
    float near = smoothstep(0., .3, dl) * (up ? 0. : 1.);
    col = mix(col, col * col * 1.2, near * .28);
    col *= 1. - smoothstep(.16, 0., q.y) * .18;
    float ang = atan(d.y, d.x);
    float sh = vnoise(vec2(ang * 11. + uT * .03 * mv, 3.)) * .6 + vnoise(vec2(ang * 29. - uT * .02 * mv, 9.)) * .4;
    col += warm * pow(smoothstep(.45, .9, sh), 1.6) * exp(-r * 1.1) * (up ? .12 : .035);
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      vec2 cs = vec2(.11 + .1 * fk, .15 + .12 * fk);
      vec2 uv = vec2(q.x + uA * .5 + uT * (.006 + .01 * fk) * mv, q.y - uT * (.004 + .006 * fk) * mv + fk * 3.);
      vec2 cid = floor(uv / cs);
      float h = hash21(cid + fk * 17.);
      if (h < .8) continue;
      vec2 c = (cid + .2 + .6 * hash22(cid + 5.)) * cs;
      float rad = .0035 + .011 * fk * fk * .5 + .004 * fk;
      float soft = fk > 1.5 ? .85 : .35;
      float tw = .6 + .4 * sin(uT * (.8 + h) + h * 40.);
      col += warm * smoothstep(rad, rad * (1. - soft), length(uv - c)) * tw * (fk > 1.5 ? .1 : .3) * smoothstep(.0, .12, q.y);
    }
  }
  return col;
}
`;

export const HELL_GRADE = `
vec3 hellGrade(vec3 col, vec2 q, vec3 H, float lipY){
  int m = int(uVar + .5);
  if (m < 1) return col;
  float lum = dot(col, vec3(.299, .587, .114));
  bool fl = q.y < lipY;
  float mv = uLv > 1.5 ? 1. : 0.;
  float dd = max(lipY - q.y, 0.);
  float act = uLv > 2.5 ? clamp(fld.b + fld.r * .8, 0., 1.) : 0.;
  float crack = smoothstep(.18, .55, col.r - max(col.g, col.b) * 1.5);
  vec2 door = H.xy + vec2(0., .28 * H.z);
  if (m == 1) {
    // lava light: the chasm is the key light. Everything above the lip is lit from below and falls off with height, the shade goes violet, the fortress door throws a warm halo, cracks run hotter
    float lit = exp(-(q.y - lipY) * 2.6) * (fl ? 0. : 1.);
    col = mix(col, col * vec3(.8, .76, 1.04), smoothstep(.5, 0., lum) * .35);
    col += cGlow * lit * (.1 + .1 * lum);
    col += mix(cEmber, vec3(1., .85, .55), .4) * exp(-length(q - door) * 7.) * .16 * (.9 + .1 * sin(uT * 1.3) * mv);
    if (fl) {
      col += cGlow * exp(-dd * 9.) * .22;
      col += (cCrack * .3 + vec3(.5, .3, .1) * crack) * crack * (.85 + .15 * sin(uT * .8 + q.x * 5.) * mv);
    }
    col += cEmber * crack * act * .45;
  } else if (m == 2) {
    // material: obsidian is glass-hard, so it mirrors the glow at the lip and carries mica glints; the cracks are a crust over molten rock and breathe; the stone above has grain and is edge-lit from below
    if (fl) {
      vec2 tp = fworld(q);
      float sheen = pow(1. - clamp(dd / .26, 0., 1.), 3.);
      col += cGlow * sheen * (.55 + .45 * vnoise(tp * 2.2)) * .28;
      vec2 gc = tp * 16.;
      float hs = hash21(floor(gc));
      col += mix(cGlow, vec3(1., .9, .75), .5) * sparkAt(gc, .975) * pow(.5 + .5 * sin(uT * 2.2 * mv + hs * 50.), 6.) * (.4 + sheen) * .9;
      float br = .5 + .5 * sin(uT * .9 * mv + vnoise(tp * 1.7) * 7.);
      col += (cCrack * (.25 + .35 * br) + vec3(1., .75, .4) * crack * crack * (.15 + .2 * br)) * crack;
      col += vec3(1., .6, .25) * crack * act * .7;
    } else {
      float lit = exp(-(q.y - lipY) * 2.2);
      col *= .95 + .1 * vnoise(q * vec2(95., 60.));
      col += cGlow * lit * (1. - crack) * .07 * smoothstep(.55, .1, lum);
    }
  } else {
    // depth: three layers of ash haze at their own distances (the far one lifts the silhouettes), a dark foreground, big out-of-focus embers in front
    float hazeY = exp(-pow((q.y - H.y - .03) / .1, 2.));
    col = mix(col, mix(cMist, cGlow, .35) * .9, hazeY * .14);
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float yb = H.y + .04 + .09 * fk;
      float w = exp(-pow((q.y - yb) / (.035 + .012 * fk), 2.)) * (fl ? 0. : 1.);
      if (w < .02) continue;                                  // the noise only where the band is
      float n = fbm3(vec2(q.x * (1.4 + .5 * fk) + uT * (.012 + .008 * fk) * mv + fk * 9., (q.y - yb) * (7. + 3. * fk)));
      col = mix(col, mix(cMist, cGlow, .4 - .1 * fk) * (.9 - .12 * fk), smoothstep(.5, .78, n) * w * .2);
    }
    col *= 1. - smoothstep(.34, 0., q.y) * .22;
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      vec2 cs = vec2(.3 + .12 * fk, .4);
      vec2 uv = vec2(q.x + uA * .5 + sin(uT * .3 + fk) * .02 * mv, q.y - uT * (.012 + .008 * fk) * mv + fk * 4.);
      vec2 cid = floor(uv / cs);
      float h = hash21(cid + fk * 31.);
      if (h < .68) continue;
      vec2 c = (cid + .2 + .6 * hash22(cid + 8.)) * cs;
      float rad = .026 + .014 * fk;
      col += mix(cEmber, cGlow, h) * smoothstep(rad, rad * .35, length(uv - c)) * (.12 + .06 * sin(uT * .9 + h * 30.) * mv) * smoothstep(.5, .05, q.y);
    }
    col += cEmber * crack * (fl ? .12 : 0.) * (1. + act);
  }
  return col;
}
`;
