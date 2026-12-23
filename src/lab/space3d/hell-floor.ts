/** Play floor of the hell zone: cracked obsidian glass, drawn in screen space under the dice (one pixel = one floor position). Same contract as the shared board-space composite: a GLSL `shadeFloor(vec2 p)`. */
export const HELL_FLOOR_BODY = /* glsl */ `
vec3 shadeFloor(vec2 p){
  vec2 uv = vUv; vec3 rp = ripple(p);
  float n = fbm3(vec3(p * .9, 2.)), m = fbm3(vec3(p * 3.1, 5.));
  // glassy facets: each patch refracts the space a little differently
  vec2 cell = floor(p * .9); vec2 tilt = (vec2(h13(vec3(cell, 1.)), h13(vec3(cell, 4.))) - .5) * .01;
  vec3 s = scene(uv + tilt + rp.xy * .04);
  // cracks: thin ridges of a warped noise, hot where wide
  float w = fbm3(vec3(p * .95, 9.) + fbm3(vec3(p * 2.2, 1.)) * 1.2);
  float crack = 1. - smoothstep(0., .012 + .014 * m, abs(w - .5));
  float hot = smoothstep(.55, .85, fbm3(vec3(p * .45, 13.)));
  float front = smoothstep(.55, .95, p.y / uSize.y);                  // cracks belong to the near floor: none against the sky and the walls
  float sh = diceShadow(p);
  // dark glass: mostly clear so the space reads through it, with a cool sheen toward the player and a faint depth tint
  float near = smoothstep(.2, 1., p.y / uSize.y);
  vec3 col = s * mix(.82, .55, near) * mix(1., sh, .75) + vec3(.036, .032, .034) * (.55 + m) * mix(.6, 1., near) * sh;
  col += vec3(.06, .055, .06) * smoothstep(.45, .8, n) * .25 * near;
  col += vec3(1.5, .34, .06) * crack * (.04 + 1.3 * hot) * front * mix(1., .4, 1. - sh) * uFloor;
  col += diceGlow(p, vec3(1.4, .45, .12)) + rp.z * vec3(1.6, .6, .2);
  return col;
}`;

