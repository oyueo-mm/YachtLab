/** Play floor of the hell zone. The ground is the zone's own plaza mesh (perspective, cracked obsidian slabs); this last pass only lays the dice's contact shadows, their heat and the landing ripples over it. Same contract as the common base: a GLSL `shadeFloor(vec2 p)`. */
export const HELL_FLOOR_BODY = /* glsl */ `
vec3 shadeFloor(vec2 p){
  vec3 rp = ripple(p);
  vec3 s = scene(vUv + rp.xy * .02);
  float sh = diceShadow(p); sh *= sh;                                   // narrow, dense contact shadow
  float near = smoothstep(.3, 1., p.y / uSize.y);
  vec3 col = s * mix(1., sh, mix(.88, .97, near));
  // a dark lip under every die so it sits on the ground, with a red reflection in the polished stone on the near floor
    // a short, faint mirror image of each die under it: the strongest sign that it stands on a polished floor
  float dr = 0.;
  for (int i = 0; i < 6; i++) { vec4 D = uDice[i]; if (D.z > .35) continue; vec2 q = p - D.xy - vec2(0., .62); float m = (1. - smoothstep(.34, .54, max(abs(q.x), abs(q.y)))) * (1. - smoothstep(.0, .75, q.y + .45)); dr = max(dr, m * (1. - D.z * 2.5)); }
  col += vec3(.42, .38, .38) * dr * .14 * near;
  col += diceGlow(p, vec3(1.4, .45, .12)) + rp.z * vec3(1.6, .6, .2);
  return col;
}`;
