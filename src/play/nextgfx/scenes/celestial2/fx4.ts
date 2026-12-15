/**
 * CELESTIAL-INFERNAL-5 (OWNER 12-15 final direction): effect-only layers of the product boards "천국" and "지옥".
 *
 * The artwork, composition, colours, background and main objects of the product boards are NOT touched: every function here runs after the picture is composed and
 * returns the colour unchanged at Lv.1 (`uLv`, bound by the common scene shell), so the still at Lv.1 stays exactly what it was. Lv.2 adds the environment's own motion
 * (light scattering, drifting mist, glints on the stone / the flow in the cracks, smoke and sparks); Lv.3 adds what the dice do to it (wave crests that catch the light,
 * and, for the dice collections, columns of light or flame that rise from a die at rest). Fewer, softer layers rather than more of them: each one is one noise lookup or a
 * handful of texture taps and is weighted by what is already there.
 * Declared before `main` of each scene, so the scene's globals (sunP, cGold, fld, V, uAff ...) are in scope.
 */
export const COLUMNS = `
// a column rising from the things that lie on the floor: the field's channel sampled on four rows of the floor under this x, weighted upward from each row
// a round soft spark in a grid of cells (not a square): 1 at the centre of a cell picked by the hash threshold
float sparkAt(vec2 p, float thr){
  vec2 c = floor(p), f = fract(p) - .5;
  float h = hash21(c);
  vec2 j = (hash22(c + 7.) - .5) * .4;
  return step(thr, h) * smoothstep(.2, .0, length(f - j));
}
float columnOf(vec2 q, bool brand){
  float s = 0.;
  for (int i = 0; i < 4; i++) {
    float y0 = .07 + .085 * float(i);
    vec4 f = texture(uS, vec2(vUv.x, y0));
    float v = brand ? max(f.b, f.r * .8) : f.b;
    s += v * smoothstep(y0 - .03, y0 + .02, q.y) * exp(-(q.y - y0) * 2.2);
  }
  return clamp(s, 0., 1.);
}
`;

export const HEAVEN_FX = `${COLUMNS}
vec3 heavenFx(vec3 col, vec2 q, vec2 grad){
  if (uLv < 1.5) return col;
  vec3 warm = mix(cGold, vec3(1., .96, .85), .5);
  vec2 d = q - sunP; float r = length(d), ang = atan(d.y, d.x);
  bool up = q.y >= FL;
  // light scattering: soft shafts that wander and thin out where the cloud above them thickens, and a sun that breathes
  float sh = vnoise(vec2(ang * 9. + uT * .045, 2.)) * .6 + vnoise(vec2(ang * 23. - uT * .03, 7.)) * .4;
  float shaft = pow(smoothstep(.42, .88, sh), 1.8) * exp(-r * 1.25);
  float drift = .6 + .4 * vnoise(vec2(q.x * 3. + uT * .04, q.y * 7. - uT * .02));
  col += warm * shaft * drift * (up ? .13 : .04);
  col += warm * exp(-r * 6.) * .045 * (.5 + .5 * sin(uT * .55)) * (up ? 1. : .3);
  if (up) {
    // mist between the cloud rows, each band drifting at its own pace so the sea has depth
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float yb = HZ - .02 - .05 * fk;
      float m = fbm3(vec2(q.x * (1.6 + fk * .7) + uT * (.02 + .012 * fk) + fk * 5., (q.y - yb) * (10. + 4. * fk)));
      float w = exp(-pow((q.y - yb) / (.03 + .01 * fk), 2.));
      col = mix(col, mix(cCL, warm, .3), smoothstep(.5, .8, m) * w * .11);
    }
  } else {
    // the polished floor: the sun's path glitters, and sparks run along the stone and the gold where the light is
    float dl = FL - q.y;
    float z = 1. / (HY - q.y);
    vec2 tp = vec2(q.x * z * 1.3, z * 2.6);
    float path = exp(-pow((q.x - sunP.x * .9) / (.13 + .6 * dl), 2.)) * smoothstep(.0, .15, dl + .03);
    float wide = exp(-pow((q.x - sunP.x * .9) / (.5 + .8 * dl), 2.));
    float sp = vnoise(tp * 9. + vec2(uT * .35, uT * .2));
    col += warm * path * (.035 + .1 * sp * sp);
    float hs = hash21(floor(tp * 14.));
    col += warm * sparkAt(tp * 14., .985) * pow(.5 + .5 * sin(uT * 3. + hs * 60.), 6.) * wide * .6;
  }
  if (uLv > 2.5) {
    // Lv.3: the crest of a wave catches the light (clouds and the polished floor alike)
    col += warm * smoothstep(.012, .06, length(grad)) * .2;
    if (uAff > .5) {
      float pil = columnOf(q, false) * (.65 + .35 * vnoise(vec2(q.x * 45. + uT * .3, q.y * 7. - uT * .9)));
      float spark = sparkAt(vec2(q.x * 70., q.y * 35. - uT * 3.), .93) * pil;
      if (uAff < 1.5) col += warm * pil * .3 + vec3(1.) * pil * pil * .1 + warm * spark * .9;                          // angel dice: a column of light and rising motes
      else col = mix(col, col * vec3(.66, .54, .54), pil * .5) + vec3(1., .42, .12) * pil * pil * .45 + vec3(1., .55, .2) * spark * .8;   // devil dice: the light goes to ash and sparks
    }
  }
  return col;
}
`;

export const HELL_FX = `${COLUMNS}
vec3 hellFx(vec3 col, vec2 q){
  if (uLv < 1.5) return col;
  // smoke wisps climbing out of the abyss, lit red from below, thinning with height
  if (q.y > FL && q.y < .8) for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float sx = q.x * (2.2 + fk) + sin(q.y * 3. + uT * .2 + fk) * .25;
    float n = fbm3(vec2(sx + fk * 7., q.y * 2.4 - uT * (.045 + .02 * fk)));
    float w = smoothstep(FL, FL + .05, q.y) * (1. - smoothstep(.45, .8, q.y));
    vec3 sc = mix(cOS * 1.4, mix(cMist, cGlow, .5), exp(-(q.y - FL) * 4.5));
    col = mix(col, sc, smoothstep(.52, .78, n) * w * .26);
  }
  // sparks that drift with the air: a few larger ones over the small embers of the picture
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    vec2 cs = vec2(.09, .14);
    vec2 uv = vec2(q.x + uA * .5 + sin(uT * .5 + q.y * 6. + fk * 3.) * .03, q.y - uT * (.03 + .014 * fk));
    vec2 cid = floor(uv / cs);
    float h = hash21(cid + fk * 21.);
    if (h < .86) continue;
    vec2 c = (cid + .2 + .6 * hash22(cid + 5.)) * cs;
    float tw = .5 + .5 * sin(uT * (2. + h * 3.) + h * 50.);
    col += mix(cEmber, vec3(1., .85, .55), h) * smoothstep(.0055, 0., length(uv - c)) * tw * smoothstep(.0, .12, q.y) * smoothstep(.9, .45, q.y) * .8;
  }
  // the lip of the chasm breathes: the terrain glows from the heat under it
  col += cGlow * smoothstep(.05, .0, abs(q.y - (FL + .008))) * .1 * (.5 + .5 * sin(uT * .7 + q.x * 4.));
  if (uLv > 2.5 && uAff != 0.) {
    float pil = columnOf(q, true);
    float tg = smoothstep(.35, .7, fbm3(vec2(q.x * 26., q.y * 9. - uT * 2.6)));
    if (uAff < 1.5) col += (vec3(1., .9, .6) * pil * .25 + vec3(1.) * pil * pil * .1) * (.65 + .35 * tg);                          // angel dice: light rises out of the cracks
    else col += cCrack * pil * .14 + mix(vec3(1., .35, .08), vec3(1., .8, .4), tg) * tg * pil * .7;                                // devil dice: flame tongues
  }
  return col;
}
`;
