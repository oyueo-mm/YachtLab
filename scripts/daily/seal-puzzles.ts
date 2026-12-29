/**
 * New daily puzzles, sealed to the server's public key (PUZZLE-SEAL-1).
 *   npx tsx scripts/daily/seal-puzzles.ts [--from YYYY-MM-DD] [--days 84] [--duel-games 160] [--workers 4]
 *        (--key-url https://api.yachtdicelab.app/api/daily/puzzle-key | --public-key <base64>) [--out src/daily/puzzles/sealed-bank.json]
 * Same generators, solvers, levels and daily shape as the plain banks (쉬움·보통·보통·어려움, duel puzzles in the comeback/protect
 * slots), but drawn from the system's secure random source: there is no seed to repeat. The puzzles exist only in this process's
 * memory; the file, stdout and stderr get ciphertext and counts, never a question or an answer. A run adds one batch
 * and keeps every sealed day already in the file; without --from it continues after the last sealed day.
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";
import manifest from "../../src/dp-manifest.json";
import { setDPTable } from "../../src/dp";
import { categories } from "../../src/engine";
import { addDays, isDailyDate, kstDate, DAILY_RULES } from "../../src/daily/calendar";
import { buildBank, collectCandidates, DEFAULT_OPTIONS } from "../../src/daily/puzzles/generate";
import { buildDuelBank, collectDuelCandidates, DEFAULT_DUEL_OPTIONS, DuelContext, finalizeDuelPuzzle } from "../../src/daily/puzzles/duel-generate";
import { keepOptions } from "../../src/daily/puzzles/solver";
import { addBatch, fromB64, sealBatch, sealedDatesOf, SEAL_SCHEME, type SealedBank } from "../../src/daily/puzzles/sealed";
import { grade, type Puzzle } from "../../src/daily/puzzles/types";

const argv = process.argv.slice(2);
const arg = (n: string) => (argv.includes("--" + n) ? argv[argv.indexOf("--" + n) + 1] : undefined);
/** Uniform in [0, 1) with 48 random bits, from the operating system. */
const secureRng = () => {
  let buf = Buffer.alloc(0), at = 0;
  return () => {
    if (at + 6 > buf.length) [buf, at] = [randomBytes(6 * 4096), 0];
    return buf.readUIntBE((at += 6) - 6, 6) / 2 ** 48;
  };
};
const bytes = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
if (createHash("sha256").update(bytes).digest("hex") !== manifest.sha256) throw Error("DP table hash mismatch");
setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const rng = secureRng();

if (arg("duel-shard")) {
  // worker mode: candidates go to the parent through the pipe only
  const text = JSON.stringify(collectDuelCandidates({ ...DEFAULT_DUEL_OPTIONS, rng }, 0, Number(arg("duel-shard"))));
  await new Promise<void>((done) => process.stdout.write(text, () => done()));
  process.exit(0);
}

const BANK = "src/daily/puzzles/sealed-bank.json";
const current = JSON.parse(readFileSync(BANK, "utf8")) as SealedBank, lastSealed = sealedDatesOf(current).pop();
const from = arg("from") ?? (lastSealed ? addDays(lastSealed, 1) : ""), days = Number(arg("days") ?? 84), out = arg("out") ?? BANK;
if (!isDailyDate(from) || from <= kstDate(Date.now())) throw Error("--from must be a future date (KST)");
if (lastSealed && from !== addDays(lastSealed, 1)) throw Error(`sealed days end on ${lastSealed}: --from must be the next day`);
if (!(days >= 1 && days <= 400)) throw Error("--days 1..400");
const workers = Number(arg("workers") ?? 4), duelGames = Number(arg("duel-games") ?? 160);
let publicKey = arg("public-key");
if (!publicKey) {
  const r = await fetch(arg("key-url") ?? "https://api.yachtdicelab.app/api/daily/puzzle-key");
  const body = (await r.json()) as { scheme?: string; publicKey?: string };
  if (!r.ok || body.scheme !== SEAL_SCHEME || !body.publicKey) throw Error(`server key unavailable (HTTP ${r.status})`);
  publicKey = body.publicKey;
}

const started = performance.now();
const seen = new Set<string>();
for (const f of ["bank", "duel-bank", "slot4-bank"]) for (const p of Object.values<Puzzle>(JSON.parse(readFileSync(`src/daily/puzzles/${f}.json`, "utf8")).puzzles)) seen.add(p.fingerprint);

const duelShard = () => new Promise<Puzzle[]>((resolve, reject) => {
  const child = spawn(process.execPath, [...process.execArgv, process.argv[1], "--duel-shard", String(Math.ceil(duelGames / workers))], { stdio: ["ignore", "pipe", "inherit"] });
  const parts: Buffer[] = [];
  child.stdout.on("data", (b) => parts.push(b));
  child.on("error", reject);
  child.on("close", (code) => (code === 0 ? resolve(JSON.parse(Buffer.concat(parts).toString("utf8"))) : reject(Error(`duel shard failed (${code})`))));
});
const duelJob = Promise.all(Array.from({ length: workers }, duelShard));

const scale = Math.max(1, days / 84);
const size = { solitaireGames: Math.ceil(DEFAULT_OPTIONS.solitaireGames * scale), endgameGames: Math.ceil(DEFAULT_OPTIONS.endgameGames * scale), replayGames: Math.ceil(DEFAULT_OPTIONS.replayGames * scale * 5) };
const options = { ...DEFAULT_OPTIONS, ...size, epoch: from, days, reservePerLevel: 0, probabilityQuestions: 0, noProbabilityFrom: from, rng, taken: seen };
const main = buildBank(options);
for (const p of Object.values(main.puzzles)) seen.add(p.fingerprint);

const duelSeen = new Set(seen);
const duelCandidates = (await duelJob).flat().filter((c) => !duelSeen.has(c.fingerprint) && !!duelSeen.add(c.fingerprint));
const duel = buildDuelBank(main, duelCandidates, { seed: 0, from, mainBankFingerprint: "", rng });
const ctx = new DuelContext();
for (const [id, p] of Object.entries(duel.puzzles)) {
  duel.puzzles[id] = finalizeDuelPuzzle(ctx, p);
  seen.add(p.fingerprint);
}

const extras = collectCandidates({ ...options, taken: seen }).filter((c) => c.level === "normal" && c.kind !== "probability")
  .map((c) => ({ c, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.c);
const result: Record<string, Puzzle[]> = {};
for (let d = 0; d < days; d++) {
  const date = addDays(from, d);
  const base = (duel.schedule[date] ?? main.schedule[date]).map((id) => duel.puzzles[id] ?? main.puzzles[id]);
  const at = extras.findIndex((c) => !base.some((p) => p.kind === c.kind));
  const extra = extras.splice(at < 0 ? 0 : at, 1)[0];
  if (!extra) throw Error("not enough 보통 puzzles");
  const list = [base[0], base[1], extra, base[2]];
  if (list.map((p) => p.level).join() !== "intro,normal,normal,advanced") throw Error("unexpected levels");
  // the source of a sealed puzzle names its kind only: a shared game number would link puzzles of different days
  result[date] = list.map((p, i) => ({ ...p, id: `${date}-${i === 2 ? "normal2" : p.level}-s`, source: p.source.replace(/#\d+$/, "") }));
}

/* checks that would otherwise need the plain text in a test */
const all = Object.values(result).flat();
if (new Set(all.map((p) => p.fingerprint)).size !== all.length || new Set(all.map((p) => p.id)).size !== all.length) throw Error("duplicate puzzles");
for (const p of all) {
  const { best, values } = p.key, { card, dice, rollsLeft } = p.position!;
  const legal = categories.filter((c) => card[c] === undefined).length + (rollsLeft > 0 ? keepOptions(dice).length : 0);
  if (p.method !== "exact" || p.kind === "probability" || best.length < 1 || best.length > 3 || values.length !== legal) throw Error("puzzle check failed");
  if (!best.every((k) => grade(p.key, k)?.correct) || !values.some((v) => !grade(p.key, v.key)!.correct)) throw Error("key check failed");
}

const batch = await sealBatch(DAILY_RULES, result, fromB64(publicKey));
const sealed = addBatch(current, batch);
const text = JSON.stringify(sealed) + "\n";
for (const p of all.slice(0, 50)) if (text.includes(p.fingerprint) || text.includes(p.prompt)) throw Error("plain text in the sealed file");
writeFileSync(out, text);
const byKind: Record<string, number> = {};
for (const p of all) byKind[p.kind] = (byKind[p.kind] ?? 0) + 1;
console.log(JSON.stringify({ from, last: addDays(from, days - 1), days, puzzles: all.length, duel: Object.keys(duel.puzzles).length, byKind, kid: batch.kid, bytes: text.length, seconds: Math.round((performance.now() - started) / 1000) }));
