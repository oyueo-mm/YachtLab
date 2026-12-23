/** Play floor of the hell zone. The ground is the zone's own plaza mesh (perspective, cracked obsidian slabs); this last pass only lays the dice's contact shadows, their heat and the landing ripples over it. Same contract as the common base: a GLSL `shadeFloor(vec2 p)`. */
export const HELL_FLOOR_BODY = /* glsl */ `
vec3 shadeFloor(vec2 p){
  vec3 rp = ripple(p);
  vec3 s = scene(vUv + rp.xy * .02);
  float sh = diceShadow(p);
  float near = smoothstep(.3, 1., p.y / uSize.y);
  vec3 col = s * mix(1., sh, mix(.7, .9, near));
  // a dark lip under every die so it sits on the ground, with a red reflection in the polished stone on the near floor
  col += vec3(.5, .09, .03) * (1. - sh) * near * .06;
  col += diceGlow(p, vec3(1.4, .45, .12)) + rp.z * vec3(1.6, .6, .2);
  return col;
}`;
