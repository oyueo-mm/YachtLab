#!/usr/bin/env bash
# AI-MULTI-1 final evaluation suite. usage: run-suite.sh <multi binary> <table.bin> <out.jsonl> [scale]
# Final (holdout) seed block 5700; development used seed blocks 11-12 only.
set -euo pipefail
BIN=$1 TABLE=$2 OUT=$3 SCALE=${4:-1}
SEED=5700
g() { echo $(( $1 * SCALE )); }
run() { "$BIN" sim "$TABLE" seed=$SEED "$@" >> "$OUT"; }
# A. candidates vs DP Expert opponents (baseline: DP Expert in the same seat, same dice)
for n in 3 4; do for mode in seq sim; do for c in rwin rshare rrank rmix gwin grank last1 last3; do
  run label=A n=$n mode=$mode cand=$c base=dp opp=dp games=$(g 200000)
done; done; done
# B. two-turn lookahead vs one-turn (headroom check), paired directly
for n in 3 4; do run label=B n=$n mode=seq cand=rwin2t base=rwin opp=dp two=12 games=$(g 50000); done
run label=B n=4 mode=sim cand=rwin2t base=rwin opp=dp two=12 games=$(g 50000)
# C. robustness: weaker human-like opponents (softmax tau=0.75 ~ 179 pts), and rank-aware opponents
for n in 3 4; do run label=C n=$n mode=seq cand=rwin base=dp opp=noisy tau=0.75 games=$(g 200000); done
for n in 3 4; do run label=C n=$n mode=seq cand=rmix base=dp opp=noisy tau=0.75 games=$(g 200000); done
for n in 3 4; do run label=C n=$n mode=seq cand=rwin base=dp opp=rwin games=$(g 200000); done
# D. 1:1 calibration (not a product change; compare with Win DP v2 / v4-D history)
run label=D n=2 mode=seq cand=rwin base=dp opp=dp games=$(g 400000)
# E. light (Gaussian) vs exact, paired directly
for n in 3 4; do run label=E n=$n mode=seq cand=gwin base=rwin opp=dp games=$(g 200000); done
