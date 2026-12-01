#!/usr/bin/env bash
# AI-MULTI-1 follow-up: last-k sweep (rollout-win only when <= k categories remain). usage: run-sweep.sh <bin> <table> <out.jsonl> <seed> <games>
set -euo pipefail
BIN=$1 TABLE=$2 OUT=$3 SEED=$4 GAMES=$5
for n in 3 4; do for k in 1 2 3 4 5 6 7 8 9 10 12; do
  "$BIN" sim "$TABLE" seed=$SEED label=sweep n=$n mode=seq cand=lastk k=$k base=dp opp=dp games=$GAMES >> "$OUT"
done; done
