# ENGINE-NEXT-1 research workspace

Research code and raw results for [docs/research/ENGINE-NEXT-1.md](../../docs/research/ENGINE-NEXT-1.md). **Nothing here is imported by `src/` or bundled by the production build** (separate `package.json`; the root `package.json`, `vite.config.ts`, `tsconfig.json` are untouched). Do not deploy `lab-dist/` to the production Pages site.

## What is here
| path | content |
|---|---|
| `physics/` | engine-independent scenarios + adapters for cannon-es / Rapier / Jolt, Node benchmark, raw results (`results/*.json`) |
| `wasm/` | Rust particle kernel (scalar and `simd128` builds), `build.sh`, built `out/*.wasm` (small, committed for reproducibility) |
| `bench/` | JS reference kernel, Node CPU bench, Playwright drivers (`browser-run.cjs`, `app-baseline.cjs`, `shots.cjs`), `matrices.cjs`, bundle-size script, `make-results.mjs`, raw results |
| `lab/` | Vite page used by the browser benchmarks: `particles.ts` (Canvas2D / WebGL2 / WASM-SIMD / transform feedback), `scenes.ts` (water, grass, ink/sand prototypes), `baseline.ts` (production board scenes as the same-loop baseline), `physics-browser.ts` |
| `RESULTS.md` | every table, generated from the raw JSON |

## Reproduce
Requires Node 22, Chromium (Playwright's), Rust with the `wasm32-unknown-unknown` target for the kernel. The root dependencies must be installed (`npm ci` in the repository root) because `lab/` imports production board scenes.

```bash
cd research/engine-next-1 && npm install
bash wasm/build.sh                                   # particles-{scalar,simd}.wasm
node --expose-gc physics/bench.mjs cannon            # also: rapier, jolt  (physics/results/<engine>.json)
node bench/particles.mjs                             # Node CPU kernel bench
npx vite build -c vite.config.ts                     # builds lab-dist/ (git-ignored)
# the browser benchmarks need a Chromium; point at yours:
export PW_PATH=/path/to/node_modules/playwright PW_CHROMIUM_PATH=/path/to/chrome
node bench/browser-run.cjs env        # production board scenes vs prototypes (156 runs)
node bench/browser-run.cjs particles  # 120 runs
node bench/browser-run.cjs physics    # in-browser physics (18 runs)
node bench/bundle-size.mjs
# production app baseline: build the app in the repo root (LEGAL_PREVIEW=1 npm run build), `npx vite preview --port 4173`, then
node bench/app-baseline.cjs http://127.0.0.1:4173/ plain   # or heavy
node bench/make-results.mjs                          # regenerates RESULTS.md
node bench/shots.cjs <outdir>                        # screenshots for visual review
```

## Environment of the recorded results
4-core x86 cloud VM, Node 22.23, Chromium 158, **SwiftShader software WebGL, no GPU, no phone**. CPU throttling is CDP `Emulation.setCPUThrottlingRate` (an emulation). Anything GPU-bound in these results is a CPU rasteriser; real-device GPU, power and thermal behaviour are **not measured**. WebGPU was unavailable here (no adapter) and is **not measured**.

## Known limits
Prototypes are research grade (ink = spreading only; ice, marble, desert, forest, zen, chart, volcano reactions are analysed in the report but not implemented). Physics material mapping differs by engine, so settle time and feel are not identical across engines.
