// Experiment matrices. `throttle` = CDP CPU throttling factor (emulation). ms/warmMs in ms.
const m = {};
const R = (n, f) => Array.from({ length: n }, (_, i) => f(i));
m.smoke = [
  { scene: "board-prod", board: "board.deep_sea", ms: 2000, warmMs: 800 },
  { scene: "water", ms: 2000, warmMs: 800 },
  { scene: "grass", n: 5000, ms: 2000, warmMs: 800 },
  { scene: "ink-gpu", ms: 2000, warmMs: 800 },
  { scene: "ink-cpu", ms: 2000, warmMs: 800 },
  { scene: "particles", tech: "canvas2d", n: 500, ms: 1500, warmMs: 500 },
  { scene: "particles", tech: "gl-js", n: 500, ms: 1500, warmMs: 500 },
  { scene: "particles", tech: "gl-wasm-simd", n: 500, ms: 1500, warmMs: 500 },
  { scene: "particles", tech: "gl-tf", n: 500, ms: 1500, warmMs: 500 },
];
m.particles = [];
for (const throttle of [1, 4]) for (const n of [100, 500, 1000, 5000, 10000]) for (const tech of ["canvas2d-calls", "canvas2d", "gl-js", "gl-wasm-scalar", "gl-wasm-simd", "gl-tf"]) for (const rep of [1, 2]) m.particles.push({ scene: "particles", tech, n, throttle, rep, ms: 3000, warmMs: 800 });
m.env = [];
for (const throttle of [1, 4]) for (const rep of [1, 2, 3]) {
  for (const board of ["board.deep_sea", "board.sakura", "board.meadow", "board.flower_field", "board.ink_landscape", "board.zen_garden", "board.marble", "board.sea_chart", "board.ice", "board.desert", "board.forest", "board.volcano", "board.ocean"]) m.env.push({ scene: "board-prod", board, throttle, rep, ms: 4000, warmMs: 1200 });
  m.env.push({ scene: "water", hybrid: true, iter: 3, snow: 300, throttle, rep, ms: 3000, warmMs: 800 });
  m.env.push({ scene: "water", hybrid: true, iter: 3, snow: 300, fps30: true, throttle, rep, ms: 3000, warmMs: 800 });
  m.env.push({ scene: "water", hybrid: true, iter: 5, snow: 300, throttle, rep, ms: 3000, warmMs: 800 });
  m.env.push({ scene: "water", hybrid: false, iter: 3, snow: 300, throttle, rep, ms: 3000, warmMs: 800 });
  m.env.push({ scene: "water", hybrid: true, iter: 3, snow: 300, ratio: 2, throttle, rep, ms: 3000, warmMs: 800 });
  m.env.push({ scene: "water", hybrid: true, iter: 3, snow: 300, ratio: 0.75, throttle, rep, ms: 3000, warmMs: 800 });
  for (const n of [2000, 5000, 20000]) m.env.push({ scene: "grass", n, throttle, rep, ms: 3000, warmMs: 800 });
  for (const sand of [false, true]) { m.env.push({ scene: "ink-gpu", sand, throttle, rep, ms: 3000, warmMs: 800 }); m.env.push({ scene: "ink-cpu", sand, throttle, rep, ms: 3000, warmMs: 800 }); }
}
m.physics = [];
for (const throttle of [1, 4]) for (const rep of [1, 2, 3]) for (const engine of ["cannon", "rapier", "jolt"]) m.physics.push({ scene: "physics", engine, throttle, rep, ms: 200, warmMs: 0, flush: false });
module.exports = m;
