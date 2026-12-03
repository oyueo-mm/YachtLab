/** Calibration run for the duel pre-screen (PUZZLE-PVP-1): prints (open, projDiff, value) rows. Not part of the build. */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import manifest from "../../src/dp-manifest.json";
import { setDPTable } from "../../src/dp";
import { DuelContext, duelGame, DEFAULT_DUEL_OPTIONS } from "../../src/daily/puzzles/duel-generate";

const from = Number(process.argv[2]), to = Number(process.argv[3]);
const bytes = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const ctx = new DuelContext();
const rows: unknown[] = [];
ctx.trace = (r) => rows.push(r);
for (let g = from; g < to; g++) duelGame(ctx, DEFAULT_DUEL_OPTIONS, g);
console.log(JSON.stringify(rows));
