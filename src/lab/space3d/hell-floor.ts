/** Play floor of the hell zone, drawn in screen space under the dice (one pixel = one floor position; the dice camera looks straight down). Near the player it is black cracked stone laid in slabs, farther up it turns into glass over the world. Same contract as the common base: a GLSL `shadeFloor(vec2 p)`. */
export const HELL_FLOOR_BODY = /* glsl */ `
vec3 shadeFloor(vec2 p){
  vec2 uv = vUv; vec3 rp = ripple(p);
  float near = smoothstep(.3, 1., p.y / uSize.y);
  float stone = smoothstep(.66, .92, p.y / uSize.y);                 // black stone below, glass above
  // slabs: irregular tiles, each a little different; joints are dark, edges catch the lava light
  vec2 c = p * vec2(.62, .78) + vec2(0., 3.1); vec2 id = floor(c + vec2(.5 * mod(floor(c.y), 2.), 0.)), f = fract(c + vec2(.5 * mod(floor(c.y), 2.), 0.)) - .5;
  float ed = min(.5 - abs(f.x), .5 - abs(f.y));
  float tone = h13(vec3(id, 3.));
  float grain = fbm3(vec3(p * 2.6, tone * 9.)), mott = fbm3(vec3(p * .8, 2.));
  vec3 slab = mix(vec3(.010, .009, .012), vec3(.040, .036, .042), grain * .8 + tone * .35) * (.7 + .6 * mott);
  float joint = 1. - smoothstep(.0, .035, ed);
  slab *= mix(1., .25, joint);
  // cracks: thin molten seams on the near floor, brighter where the slab is hot
  float w = fbm3(vec3(p * .95, 9.) + fbm3(vec3(p * 2.2, 1.)) * 1.2);
  float crack = 1. - smoothstep(0., .014, abs(w - .5));
  float hot = smoothstep(.5, .85, fbm3(vec3(p * .45, 13.)));
  vec3 s = scene(uv + (vec2(h13(vec3(id, 1.)), h13(vec3(id, 5.))) - .5) * .006 + rp.xy * .04);
  float sh = diceShadow(p);
  // polished top: a faint mirror of the glow on the horizon, stronger toward the far edge of the stone
  vec3 sheen = vec3(.30, .10, .04) * smoothstep(.0, .5, 1. - abs(p.y / uSize.y - .62) * 3.) * .35 * (.5 + grain);
  vec3 stoneCol = (slab + sheen * .6) * mix(1., sh, .85) + vec3(1.5, .34, .06) * crack * (.05 + 1.2 * hot) * stone * mix(1., .4, 1. - sh);
  stoneCol += vec3(.7, .12, .03) * joint * hot * .25;
  vec3 glass = s * mix(.82, .6, near) * mix(1., sh, .75) + vec3(.03, .028, .03) * (.5 + mott) * near * sh;
  vec3 col = mix(glass, stoneCol, stone * .96);
  col += diceGlow(p, vec3(1.4, .45, .12)) + rp.z * vec3(1.6, .6, .2);
  return col;
}`;
