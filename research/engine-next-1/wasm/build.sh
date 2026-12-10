#!/usr/bin/env bash
# Builds the research particle kernel twice: scalar and simd128. Output: wasm/out/particles-{scalar,simd}.wasm
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out
RUSTFLAGS="" cargo build --release --target wasm32-unknown-unknown --target-dir target-scalar
cp target-scalar/wasm32-unknown-unknown/release/particles.wasm out/particles-scalar.wasm
RUSTFLAGS="-C target-feature=+simd128" cargo build --release --target wasm32-unknown-unknown --target-dir target-simd
cp target-simd/wasm32-unknown-unknown/release/particles.wasm out/particles-simd.wasm
ls -l out
