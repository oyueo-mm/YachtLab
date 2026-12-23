/**
 * Polished things (places 12 and up): metal, glass and glaze show the room around them, so the room is what is drawn: a dim hall, one tall window at the upper
 * left where the sun of every board stands, a warm lamp behind the viewer. `vU.w` says what a surface is: over .97 metal, over .87 cut stone.
 */
export const METAL = `
vec3 room(vec3 r, float rough){
  float w = .05 + rough * .5; vec3 c = mix(vec3(.62, .40, .19), vec3(.40, .29, .19), smoothstep(-.2, .95, r.z));   // low down it is the hoard itself that shines back
  vec2 q = r.xy / max(.25, r.z + .35); float pane = smoothstep(w, -w, abs(q.x + .42) - .30) * smoothstep(w, -w, abs(q.y - .40) - .34); pane *= 1. - .6 * smoothstep(.05, .02, min(abs(q.x + .42), abs(q.y - .40))) * smoothstep(.2, .05, rough);
  c += vec3(2.3, 2.0, 1.6) * pane; c += vec3(.85, .52, .25) * smoothstep(.55 + w, .1, length(q - vec2(.62, -.55))); c += vec3(.22, .27, .36) * smoothstep(.25, .9, -r.y) * .7;
  return c;
}
vec3 bump(vec3 n, vec3 p, float h){ vec3 a = dFdx(p), b = dFdy(p), u = cross(b, n), v = cross(n, a); float d = dot(a, u); return normalize(abs(d) * n - sign(d) * (dFdx(h) * u + dFdy(h) * v)); }
// the yacht struck on every coin, inside a ring of beads: height of the relief at (radius, angle)
float struck(vec2 q){
  float r = length(q), a = atan(q.y, q.x), px = .03; float bead = smoothstep(.30, .15, length(vec2((fract(a * 6.3662) - .5) * r * .157 / .05, (r - .79) / .05)) - .15);
  float hull = smoothstep(px, -px, max(abs(q.y + .30 - .22 * q.x * q.x) - .10, abs(q.x) - .46 + .55 * max(0., -q.y - .30))), jib = smoothstep(px, -px, max(max(-q.y - .13, q.x + .05), (q.y - .52) * .55 - q.x * .83 - .02)), sail = smoothstep(px, -px, max(max(-q.y - .13, .03 - q.x), (q.y - .60) * .52 + q.x * .85)), sea = smoothstep(.06, .02, abs(q.y + .52 + .03 * sin(q.x * 17.))) * step(r, .68);
  return max(max(bead * step(.5, r), hull), max(max(jib, sail), sea * .7));
}`;
