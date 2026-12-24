import { conditionLayer, layerOptionsFor } from "./lightlayer";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Codec } from "./codec";
import { candidateScore, consistencyScore, evaluateAsset } from "./evaluate";
import type { JudgeResult } from "./judge";
import { LimitError, Meter, QuotaExhaustedError, type Limits } from "./limits";
import { borderOpaque, cutBackground } from "./bg";
import { evaluateFrames, loopFrames, registerFrames } from "./frames";
import { buildManifest, packSheet, type MapFiles, type Produced } from "./pack";
import { alphaBounds, blankRgba, chromaKey, colorTransfer, coverCrop, crop, deriveMaps, dominantPalette, fitBox, hexToRgb, MAP_SIDE, paste, unionTrim } from "./pixels";
import { buildPrompt, keyOf, posePrompt, recommendDirections, refineHints, seedFor } from "./prompts";
import { estimate } from "./providers";
import { validatePack } from "./validate";
import type { AssetSpec, CallLog, CandidateRecord, Direction, Evaluation, Provider, Rgba, RunRecord, RunsFile, ThemeFile } from "./types";

/**
 * ART-PIPELINE-1: the orchestrator. Stage 1 asks for one concept picture of the empty board per art direction (a few seeds each) and ranks them by
 * measurement. Stage 2 builds a complete candidate pack for the best few: every asset is generated in the concept's style (as a reference picture when the
 * provider takes one, otherwise by the same style text plus a palette transfer), cut out, fitted, packed into sheets, the support maps are derived, the
 * manifest is written, and the pack is validated and scored. The result is written under art-packs/<theme>/<run>-<direction><n>/ with the run recorded in
 * art-packs/<theme>/runs.json (history, scores, cost). Nothing here touches a game screen.
 */
export type Deps = {
  theme: ThemeFile;
  limits: Limits;
  codec: Codec;
  concept: Provider;
  assets: Provider;
  /** Used when `assets` answers with errors for an asset (not for a failed quality check). */
  fallback?: Provider;
  outRoot: string;
  runId: string;
  now: () => Date;
  usage: { images: number; neurons: number; usd: number };
  judge?: (png: Uint8Array) => Promise<JudgeResult>;
  /** Import mode: one direction named by the caller, no concept stage, no retries. */
  importDir?: string;
  /** Prompt sentences learned from earlier runs' failures, by asset kind (concept, base, sprite, actor, particle, overlay), applied to the first attempt. */
  learned?: Record<string, string>;
  /** Raw provider answers are kept here by key and attempt; a stopped run (free quota used up) is resumed with the same run id and replays them for free. */
  cacheDir?: string;
  log: (s: string) => void;
};

const MARGIN = 2;
const a0Hints = (learned: Record<string, string> | undefined, kind: string) => learned?.[kind] ?? "";

/** Generation size for an asset: twice the final size on the long side (rounded up to 256, within 512..1024), in the asset's own aspect when the provider controls it. Fewer 512-px tiles = fewer neurons. */
export function genDims(spec: AssetSpec, aspectControl: boolean): [number, number] {
  if (!aspectControl) return [1024, 1024];
  const [w, h] = spec.size, long = Math.min(1024, Math.max(512, Math.ceil((Math.max(w, h) * 2) / 256) * 256));
  const k = long / Math.max(w, h), gw = Math.round((w * k) / 64) * 64, gh = Math.round((h * k) / 64) * 64;
  return [Math.max(256, Math.min(1024, gw)), Math.max(256, Math.min(1024, gh))];
}
type Concept = { direction: Direction; seed: number; image: Rgba; ev: Evaluation; score: number };

export class Runner {
  readonly meter: Meter;
  /** Improvement-only retries spent so far in this run. */
  improved = 0;
  /** Compact log of every provider call (see CallLog) and the failed checks per asset kind: both go into the run record. */
  readonly calls: CallLog[] = [];
  readonly failures: Record<string, { attempts: number; checks: Record<string, number> }> = {};
  /** Pictures generated once for the whole run and used by every candidate (neutral overlays and particles). */
  private readonly shared = new Map<string, Rgba>();
  /** Calls answered from the cache of an earlier, stopped run (not charged). */
  replayed = 0;
  /** When the provider said its free allocation was used up (ISO time), if it did. */
  quotaHit: string | null = null;
  constructor(private readonly d: Deps) { this.meter = new Meter(d.limits, d.usage); }

  /**
   * One provider call with the retry rule: errors and failed quality gates are retried with a new seed, up to maxRetriesPerAsset; every attempt is charged.
   * Auto-improvement: a picture that passes the gates but scores under `qualityTarget` is also retried (while the run's improvement budget lasts), and the
   * failed measurements of the previous attempt are added to the prompt. The best attempt is kept.
   */
  private async gen<T>(p: Provider, key: string, tag: string, req: { prompt: string; width: number; height: number; references?: Uint8Array[]; kind?: string }, accept: (img: Rgba) => { value: T; ok: boolean; q: number; ev?: Evaluation }): Promise<T> {
    const tries = this.d.importDir ? 1 : 1 + this.d.limits.maxRetriesPerAsset;
    const target = this.d.importDir || key.startsWith("concept-") ? 0 : this.d.limits.qualityTarget; // concepts already get several seeds per direction
    const kind = req.kind ?? "base";
    let best: { value: T; q: number } | null = null, lastErr: unknown = null, hints = a0Hints(this.d.learned, kind);
    for (let a = 0; a < tries; a++) {
      const { kind: _k, ...rest } = req; void _k;
      const full = { ...rest, prompt: hints ? `${req.prompt} ${hints}` : req.prompt, seed: seedFor(this.d.runId, key, a), steps: undefined as number | undefined, tag };
      const cacheFile = this.d.cacheDir ? join(this.d.cacheDir, `${p.caps.id}__${key}.${a}.img`) : null;
      const est = estimate(p, full);
      let charged = false;
      try {
        let out: { image: Uint8Array; neurons: number; usd: number };
        if (cacheFile && existsSync(cacheFile)) { out = { image: new Uint8Array(readFileSync(cacheFile)), neurons: 0, usd: 0 }; this.replayed++; }
        else {
          this.meter.charge(p.caps, est, a > 0);
          charged = true;
          out = await p.generate(full);
          this.calls.push([p.caps.id, full.width, full.height, full.references?.length ?? 0, tag, Math.round(est.neurons * 10) / 10, "ok"]);
          this.meter.settle(p.caps, est, out);
          if (cacheFile) { mkdirSync(this.d.cacheDir!, { recursive: true }); writeFileSync(cacheFile, out.image); }
        }
        const r = accept(await this.d.codec.decode(out.image));
        if (!best || r.q > best.q) best = { value: r.value, q: r.q };
        const good = r.ok && r.q >= target;
        const f = (this.failures[kind] ??= { attempts: 0, checks: {} }); f.attempts++;
        for (const c of r.ev?.checks ?? []) if (c.score < 0.6) f.checks[c.id] = (f.checks[c.id] ?? 0) + 1;
        if (!good) { const l = this.calls[this.calls.length - 1]; if (l && l[4] === tag) l[6] = "retry"; }
        if (good) return r.value;
        if (r.ok && a + 1 < tries) {
          // only quality is short: spend from the improvement budget, or stop here with the best attempt
          if (this.improved >= this.d.limits.maxImproveRetriesPerRun) return best.value;
          this.improved++;
        }
        hints = refineHints((r.ev?.checks ?? []).filter((c) => c.score < 0.6).sort((x, y) => x.score - y.score));
        this.d.log(`  retry ${key}: ${r.ok ? `score ${r.q} under target ${target}` : "quality check failed"} (attempt ${a + 1}/${tries})${hints ? " with hints" : ""}`);
      } catch (e) {
        if (e instanceof QuotaExhaustedError) { if (charged) this.meter.refund(p.caps, est, a > 0); this.quotaHit = this.d.now().toISOString(); throw e; }
        if (e instanceof LimitError) throw e;
        lastErr = e; this.meter.failed++;
        { const l = this.calls[this.calls.length - 1]; if (l && l[4] === tag && l[6] === "ok") l[6] = "error"; }
        this.d.log(`  retry ${key}: ${(e as Error).message}`);
      }
    }
    if (best) return best.value;
    throw lastErr instanceof Error ? lastErr : new Error(`generation of ${key} failed`);
  }

  private async genWithFallback<T>(key: string, tag: string, req: Parameters<Runner["gen"]>[3], accept: Parameters<Runner["gen"]>[4] & ((img: Rgba) => { value: T; ok: boolean; q: number })): Promise<T> {
    try { return await this.gen(this.d.assets, key, tag, req, accept as never) as T; }
    catch (e) {
      if (e instanceof LimitError || !this.d.fallback || this.d.fallback === this.d.assets) throw e;
      this.d.log(`  ${this.d.assets.caps.id} failed for ${key}, using ${this.d.fallback.caps.id}`);
      return await this.gen(this.d.fallback, key, tag, { ...req, references: [] }, accept as never) as T;
    }
  }

  // ---------- stage 1 ----------
  async concepts(): Promise<Concept[]> {
    const { theme, limits } = this.d;
    const spec = theme.assets.find((a) => a.kind === "base")!;
    const [bw, bh] = theme.baseSize;
    const out: Concept[] = [];
    const dirs = this.d.importDir ? [theme.directions[0]] : theme.directions;
    for (const dir of dirs) {
      for (let s = 0; s < (this.d.importDir ? 1 : limits.seedsPerDirection); s++) {
        const key = `concept-${dir.id}${s}`;
        this.d.log(`concept ${dir.id}${s + 1}`);
        const long = 1024, w = bw >= bh ? long : Math.round((long * bw) / bh), h = bw >= bh ? Math.round((long * bh) / bw) : long;
        const c = await this.gen(this.d.concept, key, this.d.importDir ? "base" : key, { prompt: buildPrompt(theme, dir, spec), width: w, height: h, kind: "concept" }, (img) => {
          const [x, y, cw, ch] = coverCrop(img.w, img.h, bw, bh);
          const cropped = crop(img, x, y, cw, ch);
          const ev = evaluateAsset("base", cropped, { direction: dir, upscale: bw / cw });
          return { value: { image: cropped, ev }, ok: !ev.hardFail, q: ev.score, ev };
        });
        out.push({ direction: dir, seed: s, image: c.image, ev: c.ev, score: c.ev.score });
      }
    }
    return out;
  }

  /** Best concept per direction, best first, at most `n`. */
  pick(concepts: Concept[], n: number): Concept[] {
    const best = new Map<string, Concept>();
    for (const c of concepts) { const b = best.get(c.direction.id); if (!b || c.score > b.score) best.set(c.direction.id, c); }
    return [...best.values()].sort((a, b) => b.score - a.score).slice(0, n);
  }

  // ---------- stage 2 ----------
  private async finishSingle(spec: AssetSpec, img: Rgba, anchor: Rgba, refs: boolean): Promise<Rgba> {
    const keyed = this.cutOut(spec, img);
    const b = alphaBounds(keyed);
    if (!b) return keyed;
    const trimmed = unionTrim([keyed], MARGIN)[0];
    return this.fit(spec, trimmed, anchor, refs);
  }

  /** Removes the key colour, or keeps the file's own transparency when the picture already has some (hand-made or import). */
  private cutOut(spec: AssetSpec, img: Rgba): Rgba {
    let clear = 0;
    for (let i = 0; i < img.w * img.h; i += 5) if (img.data[i * 4 + 3] < 8) clear++;
    if (clear / (img.w * img.h / 5) > 0.05) return img;
    // the key colour first; models often ignore it, so what still touches the border afterwards is removed by the background flood
    const keyed = chromaKey(img, keyOf(spec));
    return borderOpaque(keyed) > 0.4 ? cutBackground(keyed) : keyed;
  }

  /**
   * Recovery without paying for another picture: tries the key colour, the border flood fill and both together on the SAME generated picture and keeps
   * the cut-out the measurements like best. Only when none of them works does the caller ask the provider again.
   */
  private cutOutBest(spec: AssetSpec, raw: Rgba, direction: Direction, anchor: ReturnType<typeof dominantPalette>): Rgba {
    const first = this.cutOut(spec, raw);
    if (borderOpaque(first) < 0.05 && !this.suspect(first)) return first;
    const keyed = chromaKey(raw, keyOf(spec));
    const variants = [first, cutBackground(raw), keyed];
    let best = first, bestScore = -1;
    for (const v of variants) {
      const t = alphaBounds(v) ? unionTrim([v], MARGIN)[0] : v;
      const ev = evaluateAsset(spec.kind, t, { direction, keyHex: keyOf(spec), anchor });
      const q = ev.hardFail ? Math.min(ev.score, 0.3) : ev.score;
      if (q > bestScore) { best = v; bestScore = q; }
    }
    return best;
  }

  /** A cut-out that left (nearly) the whole picture standing, or took (nearly) everything, did not work. */
  private suspect(img: Rgba): boolean {
    let c = 0; for (let i = 0; i < img.w * img.h; i += 3) if (img.data[i * 4 + 3] > 8) c++;
    const cov = c / (img.w * img.h / 3);
    return cov > 0.85 || cov < 0.005;
  }

  private async fit(spec: AssetSpec, img: Rgba, anchor: Rgba, refs: boolean): Promise<Rgba> {
    const inner: [number, number] = [spec.size[0] - MARGIN * 2, spec.size[1] - MARGIN * 2];
    const [w, h] = fitBox(img.w - MARGIN * 2, img.h - MARGIN * 2, inner[0], inner[1]);
    const body = await this.d.codec.resize(crop(img, MARGIN, MARGIN, img.w - MARGIN * 2, img.h - MARGIN * 2), w, h);
    const out = blankRgba(w + MARGIN * 2, h + MARGIN * 2);
    paste(out, body, MARGIN, MARGIN);
    return colorTransfer(out, anchor, refs ? 0.3 : 0.55);
  }

  async candidate(c: Concept, n: number): Promise<{ record: CandidateRecord; dir: string } | null> {
    const dir = join(this.d.outRoot, this.d.theme.theme, `${this.d.runId}-${c.direction.id}${n}`);
    try { return await this.candidateInner(c, n); }
    catch (e) { if (e instanceof LimitError) rmSync(dir, { recursive: true, force: true }); throw e; } // a half-made pack is never left behind
  }

  private async candidateInner(c: Concept, n: number): Promise<{ record: CandidateRecord; dir: string } | null> {
    const missing: string[] = [];
    const { theme, outRoot, limits, codec } = this.d;
    const name = `${this.d.runId}-${c.direction.id}${n}`;
    const dir = join(outRoot, theme.theme, name);
    mkdirSync(dir, { recursive: true });
    const refsOk = this.d.assets.caps.references > 0 && !this.d.importDir;
    const anchorPng = await codec.png(await codec.resize(c.image, 512, Math.max(1, Math.round((512 * c.image.h) / c.image.w))));
    const anchorPal = dominantPalette(c.image);
    const [bw, bh] = theme.baseSize;
    const items: Produced[] = [], evals: Evaluation[] = [], thumbs: Rgba[] = [];
    const usd0 = this.meter.usd, files: { name: string; bytes: Uint8Array }[] = [];
    const save = async (id: string, img: Rgba, kind: "art" | "mask") => { const e = await codec.encode(img, kind); const file = `${id}.${e.ext}`; files.push({ name: file, bytes: e.bytes }); return file; };

    // base: regenerate in the concept's style at full size when the provider controls the aspect and takes a reference, otherwise enlarge the concept
    let base = c.image.w === bw && c.image.h === bh ? c.image : await codec.resize(c.image, bw, bh);
    let baseEv = evaluateAsset("base", base, { direction: c.direction, upscale: bw / c.image.w });
    const baseSpec = theme.assets.find((a) => a.kind === "base")!;
    if (this.d.assets.caps.aspectControl && refsOk && bw / c.image.w > 1.3) {
      try {
        const g = await this.gen(this.d.assets, `base-${name}`, "base", { prompt: posePrompt(buildPrompt(theme, c.direction, baseSpec), "same scene composition at higher detail", true), width: bw, height: bh, references: [anchorPng], kind: "base" }, (img) => {
          const [x, y, cw, ch] = coverCrop(img.w, img.h, bw, bh); const cr = crop(img, x, y, cw, ch);
          const ev = evaluateAsset("base", cr, { direction: c.direction, upscale: bw / cw });
          return { value: { image: cr, ev }, ok: !ev.hardFail, q: ev.score, ev };
        });
        if (g.ev.score >= baseEv.score - 0.05) { base = g.image.w === bw ? g.image : await codec.resize(g.image, bw, bh); baseEv = g.ev; }
      } catch (e) { if (e instanceof LimitError) throw e; this.d.log(`  base regeneration skipped: ${(e as Error).message}`); }
    }
    items.push({ spec: baseSpec, file: await save("base", base, "art"), w: bw, h: bh });
    evals.push(baseEv);
    thumbs.push(base);

    for (const spec of this.d.theme.assets) {
      if (spec.kind === "base") continue;
      this.d.log(`${name}: ${spec.id}`);
      const prompt0 = buildPrompt(theme, c.direction, spec);
      try {
        if (spec.kind === "overlay") {
          const shareOverlay = spec.share !== false;
          const img = (shareOverlay ? this.shared.get(spec.id) : undefined) ?? await this.genWithFallback(`${name}-${spec.id}`, spec.id, { prompt: prompt0, width: spec.size[0], height: spec.size[1], references: refsOk ? [anchorPng] : [], kind: "overlay" }, (raw) => {
            const [x, y, cw, ch] = coverCrop(raw.w, raw.h, spec.size[0], spec.size[1]);
            const ev = evaluateAsset("overlay", crop(raw, x, y, cw, ch), { direction: c.direction, tile: spec.tile });
            return { value: crop(raw, x, y, cw, ch), ok: !ev.hardFail, q: ev.score, ev };
          });
          if (shareOverlay) this.shared.set(spec.id, img);
          let o = await codec.resize(img, spec.size[0], spec.size[1]);
          // a layer carries only light, shade or wisps (design review 12-22): the model's whole picture would bleach the board and show its own edges
          o = conditionLayer(o, layerOptionsFor(spec));
          evals.push(evaluateAsset("overlay", o, { direction: c.direction, tile: spec.tile }));
          items.push({ spec, file: await save(spec.id, o, "art"), w: o.w, h: o.h });
          thumbs.push(o);
        } else if (spec.kind === "actor") {
          const fr = spec.frames!;
          const poseImgs: Rgba[] = [];
          const [gw, gh] = genDims(spec, this.d.assets.caps.aspectControl);
          for (let p = 0; p < fr.poses.length; p++) {
            const refs = refsOk ? [anchorPng, ...(poseImgs[0] ? [await codec.png(poseImgs[0])] : [])] : [];
            const prompt = posePrompt(buildPrompt(theme, c.direction, spec, fr.poses[p]), fr.poses[p], refs.length > 1);
            const keyed = await this.genWithFallback(`${name}-${spec.id}-${p}`, `${spec.id}-${p + 1}`, { prompt, width: gw, height: gh, references: refs, kind: "actor" }, (raw) => {
              const k = this.cutOutBest(spec, raw, c.direction, anchorPal);
              const t = alphaBounds(k) ? unionTrim([k], MARGIN)[0] : k;
              const ev = evaluateAsset("actor", t, { direction: c.direction, keyHex: keyOf(spec), anchor: anchorPal });
              return { value: k, ok: !ev.hardFail, q: ev.score, ev };
            });
            poseImgs.push(keyed);
          }
          // registration: align the bodies, trim to one common box, fit, centre on a common canvas, then fill the loop with in-between frames
          const same = unionTrim(registerFrames(poseImgs.map((f) => (alphaBounds(f) ? unionTrim([f], MARGIN)[0] : f))), MARGIN);
          const fitted = await Promise.all(same.map((f) => this.fit(spec, f, c.image, refsOk)));
          const fw = Math.max(...fitted.map((f) => f.w)), fh = Math.max(...fitted.map((f) => f.h));
          const frames = fitted.map((f) => { const o = blankRgba(fw, fh); paste(o, f, Math.floor((fw - f.w) / 2), Math.floor((fh - f.h) / 2)); return o; });
          const loop = loopFrames(frames, fr.count, fr.tween !== false);
          const sheet = packSheet(loop, fr.cols);
          const ae = evaluateAsset("actor", frames[0], { direction: c.direction, keyHex: keyOf(spec), anchor: anchorPal }), fe = evaluateFrames(frames, loop);
          const all = [...ae.checks, ...fe.checks], mean = all.reduce((t, k) => t + k.score, 0) / all.length;
          evals.push({ score: Math.round((ae.hardFail ? Math.min(mean, 0.3) : mean) * 1000) / 1000, checks: all, hardFail: ae.hardFail });
          items.push({ spec, file: await save(spec.id, sheet.image, "art"), w: sheet.image.w, h: sheet.image.h, sheet: { cols: sheet.cols, rows: sheet.rows, frames: sheet.frames, fps: fr.fps } });
          thumbs.push(frames[0]);
        } else {
          const shareThis = spec.kind === "particle" && spec.share !== false;
          const [gw, gh] = genDims(spec, this.d.assets.caps.aspectControl);
          const res = (shareThis ? this.shared.get(spec.id) : undefined) ?? await this.genWithFallback(`${name}-${spec.id}`, spec.id, { prompt: prompt0, width: gw, height: gh, references: refsOk ? [anchorPng] : [], kind: spec.kind }, (raw) => {
            const k = this.cutOutBest(spec, raw, c.direction, anchorPal);
            const t = alphaBounds(k) ? unionTrim([k], MARGIN)[0] : k;
            const ev = evaluateAsset(spec.kind, t, { direction: c.direction, keyHex: keyOf(spec), anchor: anchorPal });
            return { value: k, ok: !ev.hardFail, q: ev.score, ev };
          });
          if (shareThis) this.shared.set(spec.id, res);
          const done = await this.finishSingle(spec, res, c.image, refsOk);
          evals.push(evaluateAsset(spec.kind, done, { direction: c.direction, keyHex: keyOf(spec), anchor: anchorPal }));
          items.push({ spec, file: await save(spec.id, done, "art"), w: done.w, h: done.h });
          thumbs.push(done);
        }
      } catch (e) {
        if (e instanceof LimitError) throw e;
        this.meter.failed++;
        missing.push(spec.id);
        this.d.log(`  ${spec.id} could not be made: ${(e as Error).message}`);
      }
    }

    // support maps from the finished base
    const k = Math.min(1, MAP_SIDE / Math.max(bw, bh));
    const small = await codec.resize(base, Math.round(bw * k), Math.round(bh * k));
    const dm = deriveMaps(small, theme.maps);
    const maps: MapFiles = { depth: "", roughness: "", emissive: "", interact: "" };
    for (const key of ["depth", "roughness", "emissive", "interact"] as const) {
      const g = dm[key], rgba: Rgba = { w: g.w, h: g.h, data: new Uint8Array(g.w * g.h * 4) };
      for (let i = 0; i < g.data.length; i++) { rgba.data[i * 4] = rgba.data[i * 4 + 1] = rgba.data[i * 4 + 2] = g.data[i]; rgba.data[i * 4 + 3] = 255; }
      maps[key] = await save(key, rgba, "mask");
    }

    const date = this.d.now().toISOString().slice(0, 10);
    const manifest = buildManifest(theme, name, items, maps, { runId: this.d.runId, direction: c.direction, provider: this.d.importDir ? "OWNER 제공 파일" : this.d.assets.caps.label, providerLicense: this.d.assets.caps.license, date, seed: seedFor(this.d.runId, name), derivedMaps: true });
    for (const f of files) writeFileSync(join(dir, f.name), f.bytes);
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    const v = await validatePack(dir, codec, limits);
    if (!v.ok) {
      this.d.log(`${name}: pack rejected: ${v.errors.join("; ")}`);
      rmSync(dir, { recursive: true, force: true });
      return null;
    }
    let judge: { score: number; notes: string } | null = null;
    if (limits.judge.enabled && this.d.judge && this.meter.judgeCalls < limits.judge.maxCallsPerRun) {
      try { this.meter.judgeCalls++; judge = await this.d.judge(await codec.png(await this.contact(thumbs))); } catch (e) { this.d.log(`${name}: judge skipped: ${(e as Error).message}`); }
    }
    const aggregate = new Map<string, { id: string; pass: boolean; value: number | string; score: number }>();
    for (const e of evals) for (const ck of e.checks) { const cur = aggregate.get(ck.id); if (!cur || ck.score < cur.score) aggregate.set(ck.id, { id: ck.id, pass: ck.pass, value: ck.value, score: ck.score }); }
    const record: CandidateRecord = {
      pack: name, direction: c.direction.id, concept: { seed: c.seed, score: c.score }, seed: seedFor(this.d.runId, name),
      score: candidateScore(evals, judge), consistency: consistencyScore(evals), judge, checks: [...aggregate.values()],
      textureMB: v.textureMB, bytes: v.bytes, images: v.images, usd: Math.round((this.meter.usd - usd0) * 1e6) / 1e6, status: "candidate", ...(missing.length ? { missing } : {}),
    };
    writeFileSync(join(dir, "report.json"), JSON.stringify({ evaluation: evals.map((e, i) => ({ asset: items[i]?.spec.id, score: e.score, hardFail: e.hardFail, checks: e.checks })), validation: v, judge }, null, 2) + "\n");
    return { record, dir };
  }

  private async contact(thumbs: Rgba[]): Promise<Rgba> {
    const W = 1024, base = await this.d.codec.resize(thumbs[0], W, Math.round((W * thumbs[0].h) / thumbs[0].w));
    const row = 160, rest = thumbs.slice(1, 9);
    const sheet = blankRgba(W, base.h + (rest.length ? row : 0), [24, 24, 24, 255]);
    paste(sheet, base, 0, 0);
    let x = 0;
    for (const t of rest) { const [w, h] = fitBox(t.w, t.h, 120, row - 8); const r = await this.d.codec.resize(t, w, h); for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) { const s = (j * r.w + i) * 4, a = r.data[s + 3] / 255, d = ((base.h + 4 + j) * W + x + i) * 4; for (let c = 0; c < 3; c++) sheet.data[d + c] = Math.round(r.data[s + c] * a + sheet.data[d + c] * (1 - a)); } x += 124; }
    return sheet;
  }

  /** The whole run. */
  async run(): Promise<RunRecord> {
    const { theme, limits } = this.d;
    const concepts = await this.concepts();
    const chosen = this.pick(concepts, this.d.importDir ? 1 : limits.candidatesPerRun);
    const candidates: CandidateRecord[] = [];
    const counts = new Map<string, number>();
    let note: string | undefined;
    try {
      for (const c of chosen) {
        const n = (counts.get(c.direction.id) ?? 0) + 1; counts.set(c.direction.id, n);
        const r = await this.candidate(c, n);
        if (r) candidates.push(r.record);
      }
    } catch (e) {
      if (!(e instanceof LimitError)) throw e;
      note = `run stopped at a limit: ${e.message}`;
      this.d.log(note);
    }
    candidates.sort((a, b) => b.score - a.score);
    const used = this.meter.record();
    return {
      id: this.d.runId, at: this.d.now().toISOString(), theme: theme.theme,
      provider: { concept: this.d.concept.caps.id, assets: this.d.assets.caps.id, fallbackUsed: false },
      stage: "candidates", directions: recommendDirections(theme).filter((d) => chosen.some((c) => c.direction.id === d.id)),
      ...used, candidates, ...(note ? { note } : {}), ...(this.quotaHit ? { quotaHitAt: this.quotaHit } : {}), calls: this.calls, failures: this.failures,
    };
  }
}

// ---------- history ----------
export function readRuns(outRoot: string, theme: string): RunsFile {
  const p = join(outRoot, theme, "runs.json");
  if (existsSync(p)) { try { return JSON.parse(readFileSync(p, "utf8")) as RunsFile; } catch { /* start over */ } }
  return { format: "yachtlab-art-runs/1", theme, runs: [], adopted: null };
}
export function writeRuns(outRoot: string, f: RunsFile) {
  mkdirSync(join(outRoot, f.theme), { recursive: true });
  writeFileSync(join(outRoot, f.theme, "runs.json"), JSON.stringify(f, null, 2) + "\n");
}
export function readAllRuns(outRoot: string): RunsFile[] {
  if (!existsSync(outRoot)) return [];
  return readdirSync(outRoot, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => readRuns(outRoot, e.name)).filter((f) => f.runs.length);
}
export function nextRunId(f: RunsFile): string {
  const n = f.runs.reduce((m, r) => Math.max(m, Number(r.id.replace(/^r/, "")) || 0), 0) + 1;
  return `r${String(n).padStart(3, "0")}`;
}
/** Marks the other candidates pruned and removes their pictures; the chosen pack stays. History keeps every record. */
export function adopt(outRoot: string, theme: string, pack: string, now: Date): RunsFile {
  const f = readRuns(outRoot, theme);
  let found = false;
  for (const r of f.runs) for (const c of r.candidates) {
    if (c.pack === pack) { c.status = "adopted"; found = true; }
    else if (c.status === "candidate") { c.status = "pruned"; rmSync(join(outRoot, theme, c.pack), { recursive: true, force: true }); }
  }
  if (!found) throw new Error(`No candidate "${pack}" in ${theme}/runs.json.`);
  f.adopted = { pack, at: now.toISOString() };
  writeRuns(outRoot, f);
  return f;
}
export { hexToRgb };
