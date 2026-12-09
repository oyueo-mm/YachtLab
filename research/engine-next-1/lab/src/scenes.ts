// Environment prototypes (research only) + the production board scenes as the same-loop baseline.
import { register } from "./main";
import { buffer, createGL, FULLSCREEN_VS, program, texture } from "./gl";
import { RATIO as R, W, H } from "./particles";
import { deepFloor } from "@src/play/board-art/deep";

const PX = new Uint8Array(4);
export const mkCanvas = (stage: HTMLElement, ratio = R) => {
  const c = document.createElement("canvas");
  c.width = Math.round(W * ratio); c.height = Math.round(H * ratio); c.style.width = W + "px"; c.style.height = H + "px";
  stage.appendChild(c); return c;
};
const DICE = [[100, 150], [190, 120], [280, 170], [150, 220], [240, 90]];
/** A pseudo-random impact every ~450 ms (position, strength) — the Lv.3 reaction load of a roll. */
export const impactAt = (i: number): [number, number, number] => { const a = Math.sin(i * 12.9898) * 43758.5453; const b = Math.sin(i * 78.233) * 12345.678; return [40 + (a - Math.floor(a)) * (W - 80), 40 + (b - Math.floor(b)) * (H - 80), 0.5 + ((a * 7) % 1 + 1) % 1 * 0.8]; };
export const IMPACT_MS = 450;

/* ------------------------------------------------------------------ prototype: underwater (fragment shader) ------------------------------------------------------------------ */
const WATER_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform float uT; uniform vec2 uRes; uniform sampler2D uFloor; uniform vec4 uHit[4]; uniform float uQ; uniform float uHybrid;
float wave(vec2 p, float t){ // 2-octave warped height (analytic -> cheap normals via finite difference)
  float a = sin(p.x*1.7 + t*0.6 + sin(p.y*1.3 - t*0.4)*1.2);
  float b = sin(p.y*2.3 - t*0.8 + sin(p.x*1.9 + t*0.5)*1.1);
  return a*0.5 + b*0.5; }
vec3 caustic(vec2 uv, float t){ // tileable water caustics (iterative sin warp), 3 or 5 iterations by quality
  vec2 p = mod(uv*6.2831853, 6.2831853) - 250.0; vec2 i = p; float c = 1.0; float inten = 0.005;
  for(int n=0;n<5;n++){ if(float(n) >= uQ) break; float tt = t*(1.0 - 3.5/float(n+1)); i = p + vec2(cos(tt-i.x)+sin(tt+i.y), sin(tt-i.y)+cos(tt+i.x)); c += 1.0/length(vec2(p.x/(sin(i.x+tt)/inten), p.y/(cos(i.y+tt)/inten))); }
  c /= uQ; c = 1.17 - pow(c, 1.4); return vec3(pow(abs(c), 8.0)); }
void main(){
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y); vec2 asp = vec2(uRes.x/uRes.y, 1.0); vec2 p = uv*asp*3.2;
  float e = 0.02; float h = wave(p, uT); vec2 n = vec2(wave(p+vec2(e,0.), uT)-h, wave(p+vec2(0.,e), uT)-h)/e;
  float rings = 0.0; vec2 hitN = vec2(0.0);
  for(int k=0;k<4;k++){ vec4 hh = uHit[k]; float age = uT - hh.z; if(hh.z < 0.0 || age > 2.2) continue; vec2 d = (uv - hh.xy/uRes)*asp; float r = length(d); float ph = (r - age*0.55)*26.0; float env = exp(-age*1.6) * exp(-pow((r-age*0.55)*5.0, 2.0)) * hh.w; hitN += normalize(d+1e-4) * cos(ph) * env * 0.9; rings += sin(ph)*env; }
  vec2 ruv = uv + (n*0.006 + hitN*0.012);
  vec3 floorCol = uHybrid > 0.5 ? texture(uFloor, vec2(ruv.x, 1.0-ruv.y)).rgb : mix(vec3(0.04,0.22,0.30), vec3(0.01,0.07,0.12), uv.y);
  vec3 cau = caustic(ruv*1.5, uT*0.5) * mix(vec3(0.35,0.9,0.85), vec3(0.6,1.0,0.9), 0.5) * (0.5 + 0.5*smoothstep(0.0,1.0,1.0-uv.y));
  float shafts = 0.0; for(int k=0;k<3;k++){ float fk=float(k); float x = uv.x + uv.y*0.35 + sin(uT*0.15+fk*2.1)*0.05; shafts += pow(max(0.0, sin(x*(6.0+fk*3.1) + fk*1.7 + uT*0.1)), 6.0) * (1.0-uv.y); }
  vec3 col = floorCol + cau*0.55*uHybrid + cau*0.9*(1.0-uHybrid) + vec3(0.25,0.8,0.75)*shafts*0.07 + vec3(0.5,0.9,1.0)*max(rings,0.0)*0.22;
  float vg = smoothstep(0.95, 0.25, length((uv-0.5)*vec2(1.1,1.3))); col *= mix(0.55, 1.0, vg);
  o = vec4(col, 1.0); }`;
const SNOW_VS = `#version 300 es
in float aSeed; uniform float uT; uniform vec2 uRes; out float vA;
void main(){ float s = aSeed; vec2 base = vec2(fract(s*91.7), fract(s*37.3)); float sp = 0.01 + 0.02*fract(s*13.1);
  vec2 p = vec2(fract(base.x + sin(uT*0.2 + s*40.0)*0.02 + uT*sp*0.4), fract(base.y - uT*sp)); gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); gl_PointSize = 1.5 + 2.5*fract(s*7.7); vA = 0.25 + 0.5*fract(s*3.3); }`;
const SNOW_FS = `#version 300 es
precision mediump float; in float vA; out vec4 o; void main(){ vec2 c = gl_PointCoord*2.0-1.0; float a = smoothstep(1.0, 0.2, length(c))*vA; o = vec4(vec3(0.7,1.0,0.95)*a, a); }`;
register("water", async (stage, cfg) => {
  const t0 = performance.now();
  const ratio = (cfg.ratio as number) ?? R;
  const c = mkCanvas(stage, ratio); const gl = createGL(c, { alpha: false });
  const prog = program(gl, FULLSCREEN_VS, WATER_FS);
  const floorSrc = deepFloor(); const tex = texture(gl, floorSrc, gl.CLAMP_TO_EDGE);
  const nSnow = (cfg.snow as number) ?? 300; const snowProg = program(gl, SNOW_VS, SNOW_FS);
  const seeds = new Float32Array(nSnow); for (let i = 0; i < nSnow; i++) seeds[i] = (i + 1) / (nSnow + 1) + 0.37; const sb = buffer(gl, seeds, gl.STATIC_DRAW);
  const vao = gl.createVertexArray()!; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, sb); const loc = gl.getAttribLocation(snowProg.p, "aSeed"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 1, gl.FLOAT, false, 0, 0);
  const hits = new Float32Array(16).fill(-1); for (let k = 0; k < 4; k++) hits[k * 4 + 2] = -10; let nextHit = 0, hitN = 0; const start = performance.now();
  gl.viewport(0, 0, c.width, c.height);
  return {
    initMs: performance.now() - t0, everyMs: cfg.fps30 ? 32 : 0,
    frame: (_dt, t) => {
      const now = performance.now() - start;
      if (cfg.hits !== false && now > nextHit) { const [x, y, s] = impactAt(hitN); const k = hitN++ % 4; hits.set([x, y, t, s], k * 4); nextHit = now + IMPACT_MS; }
      gl.useProgram(prog.p); gl.uniform1f(prog.u("uT"), t); gl.uniform2f(prog.u("uRes"), W, H); gl.uniform4fv(prog.u("uHit"), hits);
      gl.uniform1f(prog.u("uQ"), (cfg.iter as number) ?? 3); gl.uniform1f(prog.u("uHybrid"), cfg.hybrid === false ? 0 : 1);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(prog.u("uFloor"), 0);
      gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (nSnow > 0) { gl.useProgram(snowProg.p); gl.uniform1f(snowProg.u("uT"), t); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(vao); gl.drawArrays(gl.POINTS, 0, nSnow); }
    },
    flush: () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PX),
    dispose: () => { gl.deleteTexture(tex); gl.deleteBuffer(sb); gl.deleteProgram(prog.p); gl.deleteProgram(snowProg.p); gl.getExtension("WEBGL_lose_context")?.loseContext(); c.remove(); },
    extra: () => ({ canvasPx: [c.width, c.height] }),
  };
});

/* ------------------------------------------------------------------ prototype: grass that bends around the dice ------------------------------------------------------------------ */
const GRASS_VS = `#version 300 es
in vec4 aBase; // x, y (tray px), height px, phase
in float aHue;
uniform float uT; uniform vec2 uRes; uniform vec4 uDice[5]; uniform vec4 uHit[4];
out vec3 vCol;
void main(){
  int seg = gl_VertexID >> 1; float side = float(gl_VertexID & 1)*2.0 - 1.0; float s = float(seg)/3.0; // 4 rows of 2 verts
  float width = (1.0 - s*0.85) * 1.6;
  float wind = sin(uT*1.6 + aBase.x*0.03 + aBase.y*0.02 + aBase.w)*0.5 + sin(uT*0.7 + aBase.x*0.011)*0.5;
  vec2 bend = vec2(wind*7.0, wind*1.5) * s*s;
  for(int k=0;k<5;k++){ vec2 d = aBase.xy - uDice[k].xy; float r = length(d); float f = smoothstep(uDice[k].z, 0.0, r); bend += normalize(d+1e-3) * f * 16.0 * s*s; }
  for(int k=0;k<4;k++){ vec4 hh = uHit[k]; float age = uT - hh.z; if(age<0.0||age>1.6) continue; vec2 d = aBase.xy - hh.xy; float r = length(d); float ring = exp(-pow((r-age*140.0)/22.0, 2.0))*exp(-age*2.0)*hh.w; bend += normalize(d+1e-3)*ring*14.0*s*s; }
  vec2 p = aBase.xy + bend + vec2(side*width, -s*aBase.z*(1.0 - 0.0*s));
  p.y += length(bend)*0.0; gl_Position = vec4(p.x/uRes.x*2.0-1.0, 1.0-p.y/uRes.y*2.0, 0.0, 1.0);
  vCol = mix(vec3(0.05,0.22,0.08), mix(vec3(0.35,0.7,0.2), vec3(0.65,0.85,0.3), aHue), s) * (0.8 + 0.2*wind) ; }`;
const GRASS_FS = `#version 300 es
precision mediump float; in vec3 vCol; out vec4 o; void main(){ o = vec4(vCol, 1.0); }`;
register("grass", async (stage, cfg) => {
  const t0 = performance.now(); const n = cfg.n as number;
  const c = mkCanvas(stage); const gl = createGL(c, { alpha: false });
  const prog = program(gl, GRASS_VS, GRASS_FS);
  const data = new Float32Array(n * 5); let sd = 99; const r = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < n; i++) data.set([r() * W, 20 + r() * (H - 10), 14 + r() * 12, r() * 6.28, r()], i * 5);
  const b = buffer(gl, data, gl.STATIC_DRAW); const vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
  const l0 = gl.getAttribLocation(prog.p, "aBase"), l1 = gl.getAttribLocation(prog.p, "aHue");
  gl.enableVertexAttribArray(l0); gl.vertexAttribPointer(l0, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribDivisor(l0, 1); gl.enableVertexAttribArray(l1); gl.vertexAttribPointer(l1, 1, gl.FLOAT, false, 20, 16); gl.vertexAttribDivisor(l1, 1);
  const dice = new Float32Array(20); DICE.forEach(([x, y], k) => dice.set([x, y, 44, 0], k * 4));
  const hits = new Float32Array(16); for (let k = 0; k < 4; k++) hits[k * 4 + 2] = -10; let nextHit = 0, hitN = 0; const start = performance.now();
  gl.viewport(0, 0, c.width, c.height); gl.clearColor(0.06, 0.16, 0.07, 1); gl.depthFunc(gl.LEQUAL);
  return {
    initMs: performance.now() - t0,
    frame: (_dt, t) => {
      const now = performance.now() - start; if (now > nextHit) { const [x, y, s] = impactAt(hitN); hits.set([x, y, t, s], (hitN++ % 4) * 4); nextHit = now + IMPACT_MS; }
      gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(prog.p); gl.uniform1f(prog.u("uT"), t); gl.uniform2f(prog.u("uRes"), W, H); gl.uniform4fv(prog.u("uDice"), dice); gl.uniform4fv(prog.u("uHit"), hits);
      gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 8, n);
    },
    flush: () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PX),
    dispose: () => { gl.deleteBuffer(b); gl.deleteProgram(prog.p); gl.getExtension("WEBGL_lose_context")?.loseContext(); c.remove(); },
    extra: () => ({ blades: n, trianglesPerFrame: n * 6 }),
  };
});

/* ------------------------------------------------------------------ prototype: ink / sand grid reaction (GPU ping-pong vs CPU grid) ------------------------------------------------------------------ */
const GW = 256, GH = 192;
const INK_STEP_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uS; uniform vec2 uTexel; uniform float uDt; uniform vec4 uSplat[4]; uniform float uT;
void main(){ vec2 uv = vUv; vec4 c = texture(uS, uv); vec2 vel = c.gb; // r = density, gb = velocity
  vec4 back = texture(uS, uv - vel*uDt*uTexel*40.0); float d = back.r;
  float lap = texture(uS, uv+vec2(uTexel.x,0.)).r + texture(uS, uv-vec2(uTexel.x,0.)).r + texture(uS, uv+vec2(0.,uTexel.y)).r + texture(uS, uv-vec2(0.,uTexel.y)).r - 4.0*d;
  d = d + lap*0.12; d *= 0.9985; vel = back.gb*0.985;
  for(int k=0;k<4;k++){ vec4 s = uSplat[k]; if(s.w<=0.0) continue; vec2 dd = (uv - s.xy)*vec2(${GW}.0, ${GH}.0); float g = exp(-dot(dd,dd)/(s.z*s.z)); d += g*s.w; vel += normalize(dd+1e-3)*g*s.w*0.6; }
  o = vec4(clamp(d,0.0,1.5), clamp(vel,-1.0,1.0), 1.0); }`;
const INK_SHOW_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uS; uniform vec2 uTexel; uniform float uMode;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
void main(){ vec2 uv = vec2(vUv.x, vUv.y); float d = texture(uS, uv).r; float dx = texture(uS, uv+vec2(uTexel.x,0.)).r - texture(uS, uv-vec2(uTexel.x,0.)).r; float dy = texture(uS, uv+vec2(0.,uTexel.y)).r - texture(uS, uv-vec2(0.,uTexel.y)).r;
  float grain = hash(floor(uv*vec2(${GW}.0,${GH}.0)*2.0))*0.06;
  if(uMode < 0.5){ // ink on washi paper: soft body, darker bleeding rim
    vec3 paper = vec3(0.93,0.9,0.82) - grain; float body = smoothstep(0.02, 0.6, d); float rim = smoothstep(0.0, 0.08, length(vec2(dx,dy)))*smoothstep(0.02,0.2,d);
    vec3 ink = mix(vec3(0.5,0.52,0.5), vec3(0.06,0.07,0.08), body); o = vec4(mix(paper, ink, smoothstep(0.01,0.2,d)) - rim*0.12, 1.0);
  } else { // sand: density is a height field lit from the upper left -> dents and ridges
    vec3 n = normalize(vec3(-dx*6.0, -dy*6.0, 1.0)); float l = clamp(dot(n, normalize(vec3(-0.5,-0.6,0.8))), 0.0, 1.0); vec3 sand = vec3(0.86,0.78,0.6)*(0.55+0.55*l) - grain*0.6; o = vec4(sand, 1.0); }
}`;
register("ink-gpu", async (stage, cfg) => {
  const t0 = performance.now(); const c = mkCanvas(stage); const gl = createGL(c, { alpha: false });
  const floatOK = !!gl.getExtension("EXT_color_buffer_float"); const fmt = floatOK ? gl.RGBA16F : gl.RGBA8;
  const tex = [0, 1].map(() => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, fmt, GW, GH, 0, gl.RGBA, floatOK ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; });
  const fbo = tex.map((t) => { const f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; });
  const step = program(gl, FULLSCREEN_VS, INK_STEP_FS), show = program(gl, FULLSCREEN_VS, INK_SHOW_FS);
  const splat = new Float32Array(16); let cur = 0, nextHit = 0, hitN = 0; const start = performance.now(); const vao = gl.createVertexArray()!;
  return {
    initMs: performance.now() - t0,
    frame: (dt, t) => {
      const now = performance.now() - start; splat.fill(0);
      if (now > nextHit) { const [x, y, s] = impactAt(hitN++); splat.set([x / W, 1 - y / H, 4 + 6 * s, 0.9 * s], 0); nextHit = now + IMPACT_MS; }
      gl.bindVertexArray(vao); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[1 - cur]); gl.viewport(0, 0, GW, GH); gl.useProgram(step.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[cur]); gl.uniform1i(step.u("uS"), 0); gl.uniform2f(step.u("uTexel"), 1 / GW, 1 / GH); gl.uniform1f(step.u("uDt"), Math.min(dt, 0.05)); gl.uniform4fv(step.u("uSplat"), splat); gl.uniform1f(step.u("uT"), t);
      gl.drawArrays(gl.TRIANGLES, 0, 3); cur = 1 - cur;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, c.width, c.height); gl.useProgram(show.p); gl.bindTexture(gl.TEXTURE_2D, tex[cur]); gl.uniform1i(show.u("uS"), 0); gl.uniform2f(show.u("uTexel"), 1 / GW, 1 / GH); gl.uniform1f(show.u("uMode"), cfg.sand ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    flush: () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PX),
    dispose: () => { tex.forEach((t) => gl.deleteTexture(t)); fbo.forEach((f) => gl.deleteFramebuffer(f)); gl.deleteProgram(step.p); gl.deleteProgram(show.p); gl.getExtension("WEBGL_lose_context")?.loseContext(); c.remove(); },
    extra: () => ({ floatTarget: floatOK, grid: [GW, GH] }),
  };
});
// CPU variant of the same grid: JS stencil on Float32Array, uploaded each frame (R8) and drawn by a tiny shader / or Canvas2D putImageData-style.
register("ink-cpu", async (stage, cfg) => {
  const t0 = performance.now(); const c = mkCanvas(stage); const gl = createGL(c, { alpha: false });
  let d = new Float32Array(GW * GH), d2 = new Float32Array(GW * GH), vx = new Float32Array(GW * GH), vy = new Float32Array(GW * GH), vx2 = new Float32Array(GW * GH), vy2 = new Float32Array(GW * GH);
  const px = new Uint8Array(GW * GH);
  const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, GW, GH, 0, gl.RED, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const show = program(gl, FULLSCREEN_VS, INK_SHOW_FS.replace("float d = texture(uS, uv).r;", "float d = texture(uS, uv).r*1.5;").replace(/texture\(uS, uv\+vec2\(uTexel.x,0.\)\).r - texture\(uS, uv-vec2\(uTexel.x,0.\)\).r/, "(texture(uS, uv+vec2(uTexel.x,0.)).r - texture(uS, uv-vec2(uTexel.x,0.)).r)*1.5").replace(/texture\(uS, uv\+vec2\(0.,uTexel.y\)\).r - texture\(uS, uv-vec2\(0.,uTexel.y\)\).r/, "(texture(uS, uv+vec2(0.,uTexel.y)).r - texture(uS, uv-vec2(0.,uTexel.y)).r)*1.5"));
  let nextHit = 0, hitN = 0; const start = performance.now(); const vao = gl.createVertexArray()!;
  return {
    initMs: performance.now() - t0,
    frame: (dt) => {
      const now = performance.now() - start; const step = Math.min(dt, 0.05) * 40;
      if (now > nextHit) { const [x, y, s] = impactAt(hitN++); const cx = (x / W) * GW, cy = (y / H) * GH, rad = 4 + 6 * s; for (let j = Math.max(1, Math.floor(cy - 3 * rad)); j < Math.min(GH - 1, cy + 3 * rad); j++) for (let i = Math.max(1, Math.floor(cx - 3 * rad)); i < Math.min(GW - 1, cx + 3 * rad); i++) { const ddx = i - cx, ddy = j - cy, g = Math.exp(-(ddx * ddx + ddy * ddy) / (rad * rad)), l = Math.hypot(ddx, ddy) + 1e-3; d[j * GW + i] += g * 0.9 * s; vx[j * GW + i] += (ddx / l) * g * 0.54 * s; vy[j * GW + i] += (ddy / l) * g * 0.54 * s; } nextHit = now + IMPACT_MS; }
      for (let j = 1; j < GH - 1; j++) for (let i = 1; i < GW - 1; i++) {
        const k = j * GW + i; const sx = Math.min(GW - 1.01, Math.max(0, i - vx[k] * step)), sy = Math.min(GH - 1.01, Math.max(0, j - vy[k] * step));
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, a = y0 * GW + x0;
        const bd = (d[a] * (1 - fx) + d[a + 1] * fx) * (1 - fy) + (d[a + GW] * (1 - fx) + d[a + GW + 1] * fx) * fy;
        vx2[k] = ((vx[a] * (1 - fx) + vx[a + 1] * fx) * (1 - fy) + (vx[a + GW] * (1 - fx) + vx[a + GW + 1] * fx) * fy) * 0.985; vy2[k] = ((vy[a] * (1 - fx) + vy[a + 1] * fx) * (1 - fy) + (vy[a + GW] * (1 - fx) + vy[a + GW + 1] * fx) * fy) * 0.985;
        d2[k] = (bd + (d[k - 1] + d[k + 1] + d[k - GW] + d[k + GW] - 4 * d[k]) * 0.12) * 0.9985;
      }
      [d, d2] = [d2, d]; [vx, vx2] = [vx2, vx]; [vy, vy2] = [vy2, vy];
      for (let k = 0; k < GW * GH; k++) { const v = d[k] * 170; px[k] = v > 255 ? 255 : v; }
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GW, GH, gl.RED, gl.UNSIGNED_BYTE, px);
      gl.viewport(0, 0, c.width, c.height); gl.useProgram(show.p); gl.bindVertexArray(vao); gl.uniform1i(show.u("uS"), 0); gl.uniform2f(show.u("uTexel"), 1 / GW, 1 / GH); gl.uniform1f(show.u("uMode"), cfg.sand ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    flush: () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PX),
    dispose: () => { gl.deleteTexture(t); gl.deleteProgram(show.p); gl.getExtension("WEBGL_lose_context")?.loseContext(); c.remove(); },
    extra: () => ({ grid: [GW, GH], uploadBytesPerFrame: GW * GH }),
  };
});
