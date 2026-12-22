import { mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseManifest } from "../src/play/nextgfx/artpack/manifest";
import { pngCodec } from "../scripts/art/lib/codec";
import { candidateScore, evaluateAsset } from "../scripts/art/lib/evaluate";
import { fixtureMaker } from "../scripts/art/lib/fixture";
import { judgeSheet } from "../scripts/art/lib/judge";
import { conditionLayer, layerOptionsFor } from "../scripts/art/lib/lightlayer";
import { DEFAULT_LIMITS, LimitError, Meter, parseLimits, QuotaExhaustedError, usedToday } from "../scripts/art/lib/limits";
import { packSheet, pingPong } from "../scripts/art/lib/pack";
import { adopt, genDims, nextRunId, readRuns, Runner, writeRuns } from "../scripts/art/lib/pipeline";
import { calibration, usageReport } from "../scripts/art/lib/usage";
import { alphaStats, blankRgba, boxBlur, centreCalm, chromaKey, colorTransfer, coverCrop, deriveMaps, dominantPalette, fitBox, grayOf, makeSeamless, paletteDistance, resize, seamRatio } from "../scripts/art/lib/pixels";
import { decodePng, encodePng } from "../scripts/art/lib/png";
import { borderOpaque, cutBackground } from "../scripts/art/lib/bg";
import { doctor } from "../scripts/art/lib/doctor";
import { alphaCentroid, dissolve, evaluateFrames, loopFrames, registerFrames } from "../scripts/art/lib/frames";
import { buildPrompt, learnedHints, refineHints, seedFor } from "../scripts/art/lib/prompts";
import { cfFlux1Schnell, cfFlux2Klein4b, estimate, fixtureProvider, folderProvider, neuronsSchnell, openaiImage } from "../scripts/art/lib/providers";
import { insideArtPacks } from "../scripts/art/lib/paths";
import { parseTheme } from "../scripts/art/lib/theme";
import { validatePack } from "../scripts/art/lib/validate";
import type { ProviderCaps, Rgba, RunsFile } from "../scripts/art/lib/types";

/**
 * ART-PIPELINE-1: the art asset pipeline (scripts/art). Pure steps are tested on small synthetic pictures; the whole run uses the test-chart provider
 * (NOT art) and the built-in PNG codec, so nothing here needs an image library, a key or the network.
 */
const THEME = parseTheme(JSON.parse(readFileSync(new URL("../art-pipeline/themes/deep_sea.json", import.meta.url), "utf8")));
const LIMITS = parseLimits(JSON.parse(readFileSync(new URL("../art-pipeline/limits.json", import.meta.url), "utf8")));
const tmp = () => mkdtempSync(join(tmpdir(), "art-pipeline-"));

function disc(w: number, h: number, bg: [number, number, number], fg: [number, number, number], r: number): Rgba {
  const img = blankRgba(w, h, [...bg, 255]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - w / 2, y - h / 2);
    if (d < r) { const i = (y * w + x) * 4; img.data[i] = fg[0]; img.data[i + 1] = fg[1]; img.data[i + 2] = fg[2]; }
    else if (d < r + 1.2) { const t = (d - r) / 1.2, i = (y * w + x) * 4; for (let c = 0; c < 3; c++) img.data[i + c] = Math.round(fg[c] * (1 - t) + bg[c] * t); }
  }
  return img;
}

describe("theme and prompts", () => {
  it("the deep sea theme file passes its own checks and fits the engine's limits", () => {
    expect(THEME.directions.length).toBeGreaterThanOrEqual(2);
    expect(THEME.assets.filter((a) => a.kind === "actor").length).toBeLessThanOrEqual(12);
    for (const a of THEME.assets.filter((x) => x.kind === "actor")) expect(a.frames!.cols * Math.ceil(a.frames!.count / a.frames!.cols) * a.size[0] / a.frames!.cols).toBeLessThanOrEqual(2048 * 2);
    expect(() => parseTheme({ ...THEME, directions: [THEME.directions[0]] })).toThrow(/two directions/);
    expect(() => parseTheme({ ...THEME, assets: [...THEME.assets, { ...THEME.assets[1] }] })).toThrow(/unique/);
  });

  it("prompts carry the style lock, palette, key colour rules and stay inside the model's length limit", () => {
    const d = THEME.directions[0];
    const base = buildPrompt(THEME, d, THEME.assets[0]);
    expect(base).toContain(d.style);
    for (const c of d.palette) expect(base).toContain(c);
    expect(base).toMatch(/calm quiet open centre/);
    const sprite = buildPrompt(THEME, d, THEME.assets.find((a) => a.id === "coral-a")!);
    expect(sprite).toMatch(/flat solid pure green background \(#00FF00\)/);
    const pose = buildPrompt(THEME, d, THEME.assets.find((a) => a.id === "fish-small-a")!, "tail swept to the upper side");
    expect(pose).toContain("tail swept to the upper side");
    expect(pose).toMatch(/\(#FF00FF\)/);
    for (const a of THEME.assets) for (const dir of THEME.directions) expect(buildPrompt(THEME, dir, a).length).toBeLessThanOrEqual(2048);
  });

  it("seeds are repeatable and differ per asset and attempt", () => {
    expect(seedFor("r001", "a", 0)).toBe(seedFor("r001", "a", 0));
    expect(new Set([seedFor("r001", "a", 0), seedFor("r001", "a", 1), seedFor("r001", "b", 0), seedFor("r002", "a", 0)]).size).toBe(4);
  });
});

describe("limits and cost", () => {
  const free: ProviderCaps = { id: "f", label: "f", billing: "free-quota", paid: false, references: 0, aspectControl: false, nativeSide: 1024, license: "", env: [] };
  const paid: ProviderCaps = { ...free, id: "p", billing: "paid", paid: true };
  const zero = { images: 0, neurons: 0, usd: 0 };

  it("a paid provider is refused while the limits allow no spending, and again without the approval flag", () => {
    expect(() => new Meter(LIMITS, zero).charge(paid, { neurons: 0, usd: 0.05 }, false)).toThrow(LimitError);
    const L = { ...LIMITS, maxUsdPerRun: 1, maxUsdPerDay: 1 };
    delete process.env.ART_PIPELINE_PAID_APPROVED;
    expect(() => new Meter(L, zero).charge(paid, { neurons: 0, usd: 0.05 }, false)).toThrow(/OWNER approved/);
    process.env.ART_PIPELINE_PAID_APPROVED = "1";
    try { new Meter(L, zero).charge(paid, { neurons: 0, usd: 0.05 }, false); } finally { delete process.env.ART_PIPELINE_PAID_APPROVED; }
  });

  it("stops at the per-run image limit, the daily limit and the free-quota guard", () => {
    const m = new Meter({ ...LIMITS, maxImagesPerRun: 2 }, zero);
    m.charge(free, { neurons: 58, usd: 0 }, false); m.charge(free, { neurons: 58, usd: 0 }, true);
    expect(() => m.charge(free, { neurons: 58, usd: 0 }, false)).toThrow(/Run limit/);
    expect(m.record().counts).toMatchObject({ generated: 1, retries: 1 });
    expect(() => new Meter({ ...LIMITS, maxImagesPerDay: 10 }, { images: 10, neurons: 0, usd: 0 }).charge(free, { neurons: 1, usd: 0 }, false)).toThrow(/Daily/);
    expect(() => new Meter(LIMITS, { images: 0, neurons: 8990, usd: 0 }).charge(free, { neurons: 58, usd: 0 }, false)).toThrow(/Free quota/);
  });

  it("the daily total counts only the last 24 hours across themes", () => {
    const run = (at: string) => ({ id: "r", at, theme: "t", provider: { concept: "", assets: "", fallbackUsed: false }, stage: "candidates" as const, directions: [], counts: { generated: 10, retries: 2, failed: 0, judgeCalls: 0 }, neurons: 500, usd: 0, candidates: [] });
    const now = Date.parse("2026-12-12T12:00:00Z");
    const files: RunsFile[] = [{ format: "yachtlab-art-runs/1", theme: "a", runs: [run("2026-12-12T01:00:00Z"), run("2026-12-11T23:59:00Z")] }, { format: "yachtlab-art-runs/1", theme: "b", runs: [run("2026-12-12T11:00:00Z")] }];
    expect(usedToday(files, now)).toEqual({ images: 24, neurons: 1000, usd: 0 }); // a run from 23:59 UTC the day before is a fresh quota
  });

  it("free-quota providers pass the committed limits with their real cost estimates (usd limits are 0), and spending stays locked for paid ones", () => {
    const req = { prompt: "x", width: 1024, height: 1024, seed: 1 };
    for (const p of [cfFlux1Schnell(), cfFlux2Klein4b()]) {
      const est = estimate(p, { ...req, references: [new Uint8Array(1)] });
      expect(est.usd).toBeGreaterThan(0);
      const m = new Meter(LIMITS, zero);
      m.charge(p.caps, est, false);
      m.settle(p.caps, est, { neurons: est.neurons * 1.2, usd: est.usd * 1.2 });
      expect(m.record().usd).toBe(0);
      expect(m.record().neurons).toBeCloseTo(est.neurons * 1.2, 1);
    }
    delete process.env.OPENAI_API_KEY;
    expect(() => new Meter(LIMITS, zero).charge(openaiImage().caps, { neurons: 0, usd: 0.06 }, false)).toThrow(/OWNER/);
  });

  it("test charts are refused anywhere under art-packs, including sub folders and ../ tricks", () => {
    expect(insideArtPacks("/repo", "/repo/art-packs")).toBe(true);
    expect(insideArtPacks("/repo", "/repo/art-packs/deep_sea/x")).toBe(true);
    expect(insideArtPacks("/repo", "/repo/art-packs/../art-packs/a")).toBe(true);
    expect(insideArtPacks("/repo", "/repo/art-packs2")).toBe(false);
    expect(insideArtPacks("/repo", "/tmp/out")).toBe(false);
    expect(insideArtPacks("/repo", "/repo/art-packs/../x")).toBe(false);
  });

  it("the committed limits file keeps paid use and the judge off", () => {
    expect(LIMITS.maxUsdPerRun).toBe(0);
    expect(LIMITS.maxUsdPerDay).toBe(0);
    expect(LIMITS.judge.enabled).toBe(false);
    expect(LIMITS.maxNeuronsPerDay).toBeLessThan(10000);
    expect(parseLimits({ maxUsdPerRun: -4, maxRetriesPerAsset: 99 })).toMatchObject({ maxUsdPerRun: 0, maxRetriesPerAsset: 5 });
    expect(DEFAULT_LIMITS.maxUsdPerDay).toBe(0);
  });
});

describe("pixel steps", () => {
  it("the PNG codec round-trips", () => {
    const img = disc(20, 14, [10, 20, 30], [200, 100, 50], 5);
    const back = decodePng(encodePng(img));
    expect(back.w).toBe(20);
    expect(Array.from(back.data)).toEqual(Array.from(img.data));
  });

  it("the key colour is removed with a soft edge and without a coloured halo", () => {
    const img = disc(64, 64, [255, 0, 255], [40, 140, 90], 18);
    const out = chromaKey(img, "#FF00FF");
    const a = (x: number, y: number) => out.data[(y * 64 + x) * 4 + 3];
    expect(a(2, 2)).toBe(0);
    expect(a(32, 32)).toBe(255);
    const st = alphaStats(out, "#FF00FF");
    expect(st.keyResidue).toBeLessThan(0.01);
    // pixels in the edge band carry the object's colour, not magenta
    let pink = 0;
    for (let i = 0; i < 64 * 64; i++) if (out.data[i * 4 + 3] > 10 && out.data[i * 4] > out.data[i * 4 + 1] + 60 && out.data[i * 4 + 2] > out.data[i * 4 + 1] + 60) pink++;
    expect(pink).toBe(0);
  });

  it("specks the key leaves behind are dropped", () => {
    const img = disc(80, 80, [255, 0, 255], [40, 140, 90], 20);
    for (const [x, y] of [[5, 5], [6, 5], [5, 6]]) { const i = (y * 80 + x) * 4; img.data[i] = 90; img.data[i + 1] = 90; img.data[i + 2] = 90; }
    const out = chromaKey(img, "#FF00FF");
    expect(out.data[(5 * 80 + 5) * 4 + 3]).toBe(0);
    expect(alphaStats(out).islands).toBe(1);
  });

  it("colours are pulled towards the reference, not past it", () => {
    const src = disc(32, 32, [0, 0, 0], [200, 60, 60], 14); src.data.forEach((_, i) => { if (i % 4 === 3) src.data[i] = 255; });
    const ref = blankRgba(32, 32, [30, 70, 160, 255]);
    const out = colorTransfer(src, ref, 0.6);
    const mean = (im: Rgba, c: number) => { let s = 0; for (let i = 0; i < 32 * 32; i++) s += im.data[i * 4 + c]; return s / (32 * 32); };
    expect(mean(out, 2)).toBeGreaterThan(mean(src, 2));
    expect(mean(out, 0)).toBeLessThan(mean(src, 0));
    expect(colorTransfer(src, ref, 0)).toBe(src);
  });

  it("a wrapped tile has less seam after making it seamless", () => {
    const t = blankRgba(64, 64, [0, 0, 0, 255]);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const v = Math.round(255 * (x / 63)); const i = (y * 64 + x) * 4; t.data[i] = t.data[i + 1] = t.data[i + 2] = v; }
    expect(seamRatio(makeSeamless(t))).toBeLessThan(seamRatio(t) * 0.35);
  });

  it("support maps follow the rule: interact all/none, emissive only on bright saturated spots", () => {
    const img = blankRgba(64, 40, [20, 30, 50, 255]);
    for (let y = 18; y < 24; y++) for (let x = 40; x < 48; x++) { const i = (y * 64 + x) * 4; img.data[i] = 20; img.data[i + 1] = 255; img.data[i + 2] = 230; }
    const m = deriveMaps(img, { interact: "all", emissiveThreshold: 40, roughness: 0.5 });
    expect(m.interact.data.every((v) => v === 255)).toBe(true);
    expect(deriveMaps(img, { interact: "none", emissiveThreshold: 40, roughness: 0.5 }).interact.data.every((v) => v === 0)).toBe(true);
    expect(m.emissive.data[20 * 64 + 44]).toBeGreaterThan(150);
    expect(m.emissive.data[5 * 64 + 5]).toBe(0);
    expect(m.depth.w).toBe(64);
  });

  it("geometry helpers: cover crop, fit box, resize, blur", () => {
    expect(coverCrop(1000, 1000, 16, 10)).toEqual([0, 188, 1000, 625]);
    expect(coverCrop(2000, 800, 16, 10)).toEqual([360, 0, 1280, 800]);
    expect(fitBox(400, 200, 100, 100)).toEqual([100, 50]);
    const r = resize(blankRgba(10, 10, [10, 20, 30, 255]), 25, 17);
    expect([r.w, r.h]).toEqual([25, 17]);
    expect(Array.from(r.data.slice(0, 4))).toEqual([10, 20, 30, 255]);
    expect(boxBlur(grayOf(blankRgba(8, 8, [50, 50, 50, 255])), 2).data[27]).toBe(50);
  });

  it("palette distance sees a colour the picture does not contain", () => {
    const pal = dominantPalette(blankRgba(32, 32, [10, 40, 90, 255]));
    expect(paletteDistance(pal, ["#0a285a"])).toBeLessThan(8);
    expect(paletteDistance(pal, ["#f0a000"])).toBeGreaterThan(40);
  });
});

describe("sheets", () => {
  it("a loop made of a few poses runs back through them so the last frame leads into the first", () => {
    expect(pingPong(2, 8)).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    expect(pingPong(3, 8)).toEqual([0, 1, 2, 1, 0, 1, 2, 1]);
    expect(pingPong(1, 3)).toEqual([0, 0, 0]);
  });
  it("frames are packed left to right in a grid", () => {
    const f = [0, 1, 2, 3, 4].map((v) => blankRgba(4, 3, [v * 10, 0, 0, 255]));
    const s = packSheet(f, 3);
    expect([s.image.w, s.image.h, s.cols, s.rows, s.frames]).toEqual([12, 6, 3, 2, 5]);
    expect(s.image.data[((3 * 12) + 0) * 4]).toBe(30);
    expect(() => packSheet([blankRgba(4, 3), blankRgba(5, 3)], 2)).toThrow(/same size/);
  });
});

describe("evaluation", () => {
  const dir = THEME.directions[0];
  it("a flat picture is a hard fail, a varied one with a calm middle passes the base checks", () => {
    expect(evaluateAsset("base", blankRgba(64, 40, [20, 30, 50, 255]), { direction: dir }).hardFail).toBe(true);
    const img = blankRgba(128, 80, [6, 20, 43, 255]);
    for (let y = 0; y < 80; y++) for (let x = 0; x < 128; x++) { const edge = Math.hypot((x / 128 - 0.5) / 0.5, (y / 80 - 0.5) / 0.5); if (edge > 0.7) { const i = (y * 128 + x) * 4, v = (x * 7 + y * 13) % 90; img.data[i] = 12 + v / 3; img.data[i + 1] = 47 + v; img.data[i + 2] = 85 + v; } }
    const ev = evaluateAsset("base", img, { direction: dir });
    expect(ev.hardFail).toBe(false);
    expect(ev.checks.find((c) => c.id === "centre-calm")!.pass).toBe(true);
    expect(centreCalm(img)).toBeLessThan(1);
  });
  it("a cut-out with key colour left in or no margin is caught", () => {
    const good = chromaKey(disc(64, 64, [255, 0, 255], [40, 140, 90], 14), "#FF00FF");
    expect(evaluateAsset("sprite", good, { direction: dir, keyHex: "#FF00FF" }).checks.find((c) => c.id === "key-clean")!.pass).toBe(true);
    const leftover = disc(64, 64, [255, 0, 255], [40, 140, 90], 14);
    expect(evaluateAsset("sprite", leftover, { direction: dir, keyHex: "#FF00FF" }).hardFail).toBe(true);
    const full = chromaKey(disc(32, 32, [255, 0, 255], [40, 140, 90], 40), "#FF00FF");
    expect(evaluateAsset("sprite", full, { direction: dir, keyHex: "#FF00FF" }).hardFail).toBe(true);
  });
  it("a candidate with a failed asset ranks below one without", () => {
    const ok = { score: 0.9, checks: [], hardFail: false }, bad = { score: 0.3, checks: [], hardFail: true };
    expect(candidateScore([ok, ok])).toBeGreaterThan(candidateScore([ok, bad]));
    expect(candidateScore([ok], { score: 10 })).toBeGreaterThan(candidateScore([ok], { score: 2 }));
  });
});

describe("providers (no network: fetch is replaced)", () => {
  const img = Buffer.from(encodePng(blankRgba(4, 4, [1, 2, 3, 255]))).toString("base64");
  const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

  it("Workers AI FLUX.1 schnell: JSON request with the prompt, bearer token from the environment, cost estimate", async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "acc"; process.env.CLOUDFLARE_API_TOKEN = "sekret-token";
    let seen: { url: string; init: RequestInit } | null = null;
    const p = cfFlux1Schnell(((url: string, init: RequestInit) => { seen = { url, init }; return reply({ result: { image: img }, success: true }); }) as never);
    const out = await p.generate({ prompt: "hello", width: 1024, height: 640, seed: 7 });
    expect(seen!.url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/black-forest-labs/flux-1-schnell");
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe("Bearer sekret-token");
    expect(JSON.parse(String(seen!.init.body))).toEqual({ prompt: "hello", steps: 4 }); // the live API rejects a seed input for schnell (first real call, 12-13)
    expect(out.image.length).toBeGreaterThan(10);
    expect(out.neurons).toBeCloseTo(neuronsSchnell(1024, 1024, 4), 5);
    expect(estimate(p, { prompt: "", width: 1, height: 1, seed: 1 }).neurons).toBeCloseTo(out.neurons, 5);
    expect(p.caps.paid).toBe(false);
  });

  it("without a token variable no Authorization header is sent (the environment's proxy adds the Network secret)", async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "acc"; const saved = process.env.CLOUDFLARE_API_TOKEN; delete process.env.CLOUDFLARE_API_TOKEN;
    try {
      let seen: RequestInit | null = null;
      const p = cfFlux1Schnell(((_u: string, init: RequestInit) => { seen = init; return reply({ result: { image: img }, success: true }); }) as never);
      await p.generate({ prompt: "x", width: 1, height: 1, seed: 1 });
      expect((seen!.headers as Record<string, string>).Authorization).toBeUndefined();
    } finally { if (saved) process.env.CLOUDFLARE_API_TOKEN = saved; }
  });

  it("an error answer never echoes the token", async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "acc"; process.env.CLOUDFLARE_API_TOKEN = "sekret-token";
    const p = cfFlux1Schnell((() => Promise.resolve(new Response("denied for sekret-token", { status: 403 }))) as never);
    await expect(p.generate({ prompt: "x", width: 1, height: 1, seed: 1 })).rejects.toThrow(/403/);
    await p.generate({ prompt: "x", width: 1, height: 1, seed: 1 }).catch((e: Error) => expect(e.message).not.toContain("sekret-token"));
  });

  it("FLUX.2 klein 4B: multipart with the reference pictures and a size rounded to 16", async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "acc"; process.env.CLOUDFLARE_API_TOKEN = "t";
    let form: FormData | null = null;
    const p = cfFlux2Klein4b(((_u: string, init: RequestInit) => { form = init.body as FormData; return reply({ result: { image: img } }); }) as never);
    await p.generate({ prompt: "x", width: 2048, height: 1285, seed: 3, references: [new Uint8Array([1]), new Uint8Array([2])] });
    expect(form!.get("prompt")).toBe("x");
    expect(form!.get("width")).toBe("2048");
    expect(form!.get("height")).toBe("1280");
    expect(form!.get("input_image_0")).toBeInstanceOf(Blob);
    expect(form!.get("input_image_1")).toBeInstanceOf(Blob);
    expect(form!.get("input_image_2")).toBeNull();
  });

  it("the paid provider needs its own environment and is marked paid", async () => {
    delete process.env.OPENAI_API_KEY;
    const p = openaiImage();
    expect(p.caps.paid).toBe(true);
    await expect(p.generate({ prompt: "x", width: 1, height: 1, seed: 1 })).rejects.toThrow(/OPENAI_API_KEY/);
  });

  it("the import provider reads a file by asset id and says what is missing", async () => {
    const p = folderProvider("/in", (path) => (path === "/in/base.png" ? new Uint8Array([1, 2]) : null));
    expect((await p.generate({ prompt: "", width: 1, height: 1, seed: 1, tag: "base" })).image.length).toBe(2);
    await expect(p.generate({ prompt: "", width: 1, height: 1, seed: 1, tag: "coral-a" })).rejects.toThrow(/coral-a/);
  });

  it("the judge parses the vision model's JSON answer and needs a key", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    await expect(judgeSheet(new Uint8Array([1]), "m")).rejects.toThrow(/ANTHROPIC_API_KEY/);
    process.env.ANTHROPIC_API_KEY = "k";
    try {
      const r = await judgeSheet(new Uint8Array([1]), "claude-haiku-5-5", (() => reply({ content: [{ type: "text", text: 'ok {"score": 7, "notes": "해파리 촉수가 뭉개짐"}' }] })) as never);
      expect(r).toEqual({ score: 7, notes: "해파리 촉수가 뭉개짐" });
    } finally { delete process.env.ANTHROPIC_API_KEY; }
  });
});

describe("a whole run with test charts", () => {
  const make = (out: string, over: Partial<ConstructorParameters<typeof Runner>[0]> = {}, limits = LIMITS) => {
    const p = fixtureProvider(async (r) => fixtureMaker(r));
    return new Runner({ theme: THEME, limits, codec: pngCodec, concept: p, assets: p, outRoot: out, runId: "r001", now: () => new Date("2026-12-12T00:00:00Z"), usage: { images: 0, neurons: 0, usd: 0 }, log: () => undefined, ...over });
  };

  it("builds ranked candidate packs that the engine's own manifest parser and the pack validator accept", async () => {
    const out = tmp();
    try {
      const rec = await make(out).run();
      expect(rec.candidates).toHaveLength(LIMITS.candidatesPerRun);
      // neutral overlays and particles are generated once per run and shared by every candidate
      const sharedN = THEME.assets.filter((a) => (a.kind === "overlay" || a.kind === "particle") && a.share !== false).length;
      expect(rec.counts.generated).toBe(LIMITS.seedsPerDirection * THEME.directions.length + LIMITS.candidatesPerRun * 16 - (LIMITS.candidatesPerRun - 1) * sharedN);
      expect(rec.calls!.length).toBe(rec.counts.generated + rec.counts.retries);
      expect(rec.usd).toBe(0);
      expect(rec.candidates.map((c) => c.score)).toEqual([...rec.candidates.map((c) => c.score)].sort((a, b) => b - a));
      for (const c of rec.candidates) {
        const dir = join(out, "deep_sea", c.pack);
        const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
        const parsed = parseManifest(manifest);
        expect(parsed.issues.filter((i) => i.level === "error")).toEqual([]);
        expect(manifest.license).toMatch(/OWNER 선택 전 후보/);
        expect(manifest.actors.map((a: { id: string }) => a.id)).toEqual(["fish-small-a", "jelly-a", "whale"]);
        expect(manifest.actors[0].sheet).toEqual({ cols: 4, rows: 2, frames: 8, fps: 9 });
        expect(manifest.moments.yacht.overlay).toBe("shafts");
        for (const f of Object.values(manifest.images) as string[]) expect(existsSync(join(dir, f))).toBe(true);
        const v = await validatePack(dir, pngCodec, LIMITS);
        expect(v.errors).toEqual([]);
        expect(c.textureMB).toBeCloseTo(v.textureMB, 5);
        expect(c.textureMB).toBeLessThan(LIMITS.budget.textureMB);
        // actor sheet size: 4 columns x 2 rows of equal frames
        const sheet = decodePng(new Uint8Array(readFileSync(join(dir, "whale.png"))));
        expect(sheet.w % 4).toBe(0);
        expect(sheet.h % 2).toBe(0);
        // sprites keep a transparent margin
        const spr = decodePng(new Uint8Array(readFileSync(join(dir, "coral-a.png"))));
        expect(alphaStats(spr).margin).toBeGreaterThanOrEqual(2);
      }
    } finally { rmSync(out, { recursive: true, force: true }); }
  });

  it("stops cleanly at the image limit and records why", async () => {
    const out = tmp();
    try {
      const rec = await make(out, {}, { ...LIMITS, qualityTarget: 0, maxImagesPerRun: 10 }).run();
      expect(rec.counts.generated).toBe(10);
      expect(rec.note).toMatch(/Run limit/);
    } finally { rmSync(out, { recursive: true, force: true }); }
  });

  it("a failing call is retried with a new seed within the retry limit, and every attempt counts", async () => {
    const out = tmp();
    let calls = 0; const seeds: number[] = [];
    const flaky = fixtureProvider(async (r) => { calls++; seeds.push(r.seed); if (calls === 1) throw new Error("boom"); return fixtureMaker(r); });
    try {
      const r = make(out, { concept: flaky, assets: flaky }, { ...LIMITS, qualityTarget: 0, candidatesPerRun: 1, seedsPerDirection: 1, maxRetriesPerAsset: 2 });
      const rec = await r.run();
      expect(rec.counts.retries).toBe(1);
      expect(rec.counts.failed).toBe(1);
      expect(seeds[0]).not.toBe(seeds[1]);
      expect(rec.candidates).toHaveLength(1);
    } finally { rmSync(out, { recursive: true, force: true }); }
  });

  it("a picture under the quality target is retried with the failed checks in the prompt, within the improvement budget", async () => {
    const out = tmp();
    const prompts: string[] = [];
    const prov = fixtureProvider(async (r) => { prompts.push(r.prompt); return fixtureMaker(r); });
    try {
      // target 1 can never be met by a test chart, so every asset retries until the budget or the retry limit ends it
      const r = make(out, { concept: prov, assets: prov }, { ...LIMITS, qualityTarget: 1, maxImproveRetriesPerRun: 3, candidatesPerRun: 1, seedsPerDirection: 1, maxRetriesPerAsset: 2 });
      const rec = await r.run();
      expect(r.improved).toBe(3);
      expect(rec.counts.retries).toBeGreaterThanOrEqual(3);
      expect(prompts.some((p) => /Perfectly flat uniform background|centre of the picture is completely empty|Strictly follow the palette|Crisp/.test(p))).toBe(true);
      expect(rec.candidates).toHaveLength(1);
    } finally { rmSync(out, { recursive: true, force: true }); }
  });

  it("hints are plain words for the failed checks only", () => {
    expect(refineHints([{ id: "key-clean" }, { id: "nope" }, { id: "key-clean" }])).toMatch(/flat uniform background/);
    expect(refineHints([{ id: "nope" }])).toBe("");
    expect(refineHints([{ id: "palette" }, { id: "sharpness" }, { id: "exposure" }, { id: "seamless" }]).split(". ").length).toBeLessThanOrEqual(3);
  });

  it("a run stopped by the daily limit is resumed from its saved answers without asking the provider again, and leaves no half-made pack", async () => {
    const out = tmp(), work = tmp();
    let calls = 0;
    const counting = fixtureProvider(async (r) => { calls++; return fixtureMaker(r); });
    const lim = { ...LIMITS, qualityTarget: 0, candidatesPerRun: 1, seedsPerDirection: 1 };
    try {
      const first = make(out, { concept: counting, assets: counting, cacheDir: work }, { ...lim, maxImagesPerRun: 12 });
      const r1 = await first.run();
      expect(r1.note).toMatch(/Run limit/);
      const stopped = calls;
      expect(stopped).toBe(12);
      expect(r1.candidates).toHaveLength(0);
      expect(existsSync(join(out, THEME.theme, "r001-A1")) || existsSync(join(out, THEME.theme, "r001-B1")) || existsSync(join(out, THEME.theme, "r001-C1"))).toBe(false);
      const second = make(out, { concept: counting, assets: counting, cacheDir: work }, lim);
      const r2 = await second.run();
      expect(second.replayed).toBe(12);
      expect(r2.counts.generated).toBe(THEME.directions.length + 16 - 12);
      expect(calls).toBe(THEME.directions.length + 16);
      expect(r2.candidates).toHaveLength(1);
    } finally { rmSync(out, { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); }
  });

  it("an import folder goes through the same cut-out, sheets, maps and manifest", async () => {
    const out = tmp(), inDir = tmp();
    try {
      const files: Record<string, Uint8Array> = { "base.png": fixtureMaker({ prompt: "base", width: 512, height: 320, seed: 1 }) };
      for (const a of THEME.assets) {
        if (a.kind === "base") continue;
        const key = a.key ?? "#FF00FF";
        const poses = a.kind === "actor" ? a.frames!.poses.length : 1;
        for (let p = 0; p < poses; p++) files[a.kind === "actor" ? `${a.id}-${p + 1}.png` : `${a.id}.png`] = fixtureMaker({ prompt: a.kind === "overlay" ? "atmospheric layer" : `x (${key})`, width: 256, height: 256, seed: p });
      }
      for (const [n, b] of Object.entries(files)) writeFileSync(join(inDir, n), b);
      const read = (p: string) => (existsSync(p) ? new Uint8Array(readFileSync(p)) : null);
      const prov = folderProvider(inDir, read);
      const rec = await make(out, { concept: prov, assets: prov, importDir: inDir }).run();
      expect(rec.candidates).toHaveLength(1);
      expect(rec.counts.retries).toBe(0);
      const manifest = JSON.parse(readFileSync(join(out, "deep_sea", rec.candidates[0].pack, "manifest.json"), "utf8"));
      expect(manifest.credit).toMatch(/ART-PIPELINE-1/);
      expect(manifest.license).toMatch(/OWNER 제공 파일/);
    } finally { rmSync(out, { recursive: true, force: true }); rmSync(inDir, { recursive: true, force: true }); }
  });

  it("history and adoption: the chosen pack stays, the others are removed and recorded as pruned", async () => {
    const out = tmp();
    try {
      const runs = readRuns(out, "deep_sea");
      expect(nextRunId(runs)).toBe("r001");
      runs.runs.push(await make(out).run());
      writeRuns(out, runs);
      expect(nextRunId(readRuns(out, "deep_sea"))).toBe("r002");
      const keep = runs.runs[0].candidates[1].pack;
      adopt(out, "deep_sea", keep, new Date("2026-12-12T01:00:00Z"));
      const after = readRuns(out, "deep_sea");
      expect(after.adopted?.pack).toBe(keep);
      expect(readdirSync(join(out, "deep_sea")).filter((n) => n !== "runs.json")).toEqual([keep]);
      expect(after.runs[0].candidates.map((c) => c.status).sort()).toEqual(["adopted", "pruned", "pruned"]);
      expect(() => adopt(out, "deep_sea", "r009-Z1", new Date())).toThrow(/No candidate/);
    } finally { rmSync(out, { recursive: true, force: true }); }
  });
});

describe("animation automation", () => {
  const blob = (w: number, h: number, cx: number, cy: number, r: number, col: [number, number, number]): Rgba => {
    const img = blankRgba(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) { const i = (y * w + x) * 4; img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255; }
    return img;
  };

  it("registration moves the bodies onto one centre of mass", () => {
    const a = blob(80, 60, 30, 30, 12, [200, 50, 50]), b = blob(80, 60, 36, 33, 12, [200, 50, 50]);
    const [ra, rb] = registerFrames([a, b]);
    const ca = alphaCentroid(ra)!, cb = alphaCentroid(rb)!;
    expect(Math.abs(ca.x - cb.x)).toBeLessThan(1);
    expect(Math.abs(ca.y - cb.y)).toBeLessThan(1);
  });

  it("the loop has the asked number of frames, passes through every pose and the seam is as smooth as any step", () => {
    const poses = [blob(60, 40, 30, 20, 8, [255, 0, 0]), blob(60, 40, 30, 20, 14, [0, 0, 255]), blob(60, 40, 30, 20, 11, [0, 255, 0])];
    const loop = loopFrames(poses, 8);
    expect(loop).toHaveLength(8);
    expect(loop[0]).toBe(poses[0]);
    const ev = evaluateFrames(poses, loop);
    expect(ev.checks.find((c) => c.id === "loop-seam")!.pass).toBe(true);
    // without in-between frames the same poses jump
    expect(loopFrames(poses, 8, false).every((f) => poses.includes(f))).toBe(true);
    expect(loopFrames([poses[0]], 4)).toHaveLength(4);
  });

  it("dissolve mixes by alpha and a jumping loop is caught", () => {
    const a = blob(20, 20, 10, 10, 6, [255, 0, 0]), b = blob(20, 20, 10, 10, 6, [0, 0, 255]);
    const m = dissolve(a, b, 0.5);
    const i = (10 * 20 + 10) * 4;
    expect(m.data[i]).toBeGreaterThan(100); expect(m.data[i + 2]).toBeGreaterThan(100); expect(m.data[i + 3]).toBe(255);
    const still = [a, a, a, a, a, b];
    expect(evaluateFrames([a, b], still).checks.find((c) => c.id === "loop-seam")!.pass).toBe(false);
    const drifting = evaluateFrames([blob(100, 60, 20, 30, 10, [1, 1, 1]), blob(100, 60, 70, 30, 10, [1, 1, 1])], [a, a, a]);
    expect(drifting.checks.find((c) => c.id === "frame-drift")!.pass).toBe(false);
  });
});

describe("doctor", () => {
  const ok = (body: unknown = {}) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;
  it("names what is missing without printing a secret", async () => {
    const lines = await doctor({}, (async () => ok()) as typeof fetch, null);
    expect(lines.filter((l) => !l.ok).map((l) => l.id)).toEqual(["account", "verify"]);
    expect(lines.every((l) => !/secret-token/.test(JSON.stringify(l)))).toBe(true);
  });
  it("a blocked host and a rejected token are told apart, and the token never appears", async () => {
    const blocked = await doctor({ CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_API_TOKEN: "secret-token" }, (async () => { throw new Error("Host not in allowlist secret-token"); }) as typeof fetch, null);
    expect(blocked.find((l) => l.id === "network")!.ok).toBe(false);
    expect(JSON.stringify(blocked)).not.toContain("secret-token");
    const bad = await doctor({ CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_API_TOKEN: "secret-token" }, (async (u: string) => (String(u).includes("verify") ? ({ ok: false, status: 401, json: async () => ({ success: false }) } as unknown as Response) : ok())) as typeof fetch, null);
    expect(bad.find((l) => l.id === "verify")!.ok).toBe(false);
  });
  it("a token added by the environment's proxy (no variable) counts when the verify call accepts it", async () => {
    let sentAuth = false;
    const f = (async (u: string, init?: RequestInit) => { if (String(u).includes("verify")) { sentAuth = !!(init?.headers); return ok({ success: true, result: { status: "active" } }); } return ok(); }) as typeof fetch;
    const lines = await doctor({ CLOUDFLARE_ACCOUNT_ID: "acc" }, f, null);
    expect(lines.every((l) => l.ok)).toBe(true);
    expect(sentAuth).toBe(false);
    expect(lines.find((l) => l.id === "verify")!.text).toMatch(/Network secret/);
  });
  it("everything fine, with one live picture", async () => {
    const f = (async (u: string) => (String(u).includes("verify") ? ok({ success: true, result: { status: "active" } }) : ok())) as typeof fetch;
    const lines = await doctor({ CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_API_TOKEN: "t" }, f, { generate: async () => ({ bytes: 40000, neurons: 29 }) });
    expect(lines.every((l) => l.ok)).toBe(true);
    expect(lines.at(-1)!.id).toBe("live");
  });
});

describe("background removal that does not trust the model's key colour", () => {
  const scene = (w: number, h: number, bg: (x: number, y: number) => [number, number, number], obj: [number, number, number]): Rgba => {
    const img = blankRgba(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const inside = Math.hypot(x - w / 2, y - h / 2) < Math.min(w, h) * 0.22;
      const c = inside ? obj : bg(x, y), i = (y * w + x) * 4;
      img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    }
    return img;
  };
  it("removes a flat background of any colour and keeps the object", () => {
    const out = cutBackground(scene(120, 120, () => [150, 100, 70], [40, 140, 90]));
    expect(borderOpaque(out)).toBe(0);
    const a = alphaStats(out);
    expect(a.coverage).toBeGreaterThan(0.1);
    expect(a.coverage).toBeLessThan(0.3);
  });
  it("crosses a mottled, grainy background (second pass) without eating the object", () => {
    let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const out = cutBackground(scene(120, 120, (x, y) => { const m = Math.sin(x / 9) * 25 + Math.cos(y / 7) * 25 + (rnd() - 0.5) * 40; return [200 + m, 120 + m, 160 + m]; }, [30, 60, 120]));
    expect(borderOpaque(out)).toBeLessThan(0.05);
    const a = alphaStats(out);
    expect(a.coverage).toBeGreaterThan(0.08);
    expect(a.coverage).toBeLessThan(0.35);
  });
  it("a picture that already has a transparent border is left alone", () => {
    expect(borderOpaque(blankRgba(10, 10))).toBe(0);
  });
});

describe("ART-PIPELINE-1 efficiency and queue", () => {
  const spec = (w: number, h: number) => ({ id: "x", kind: "sprite", size: [w, h] } as unknown as Parameters<typeof genDims>[0]);
  it("asks for the smallest picture that still gives twice the final size", () => {
    expect(genDims(spec(128, 128), true)).toEqual([512, 512]);
    const [w, h] = genDims(spec(200, 100), true);
    expect(Math.max(w, h)).toBeGreaterThanOrEqual(400);
    expect(Math.max(w, h)).toBeLessThanOrEqual(1024);
    expect(w / h).toBeCloseTo(2, 0);
    expect(genDims(spec(2000, 1000), true)[0]).toBe(1024);
    expect(genDims(spec(100, 100), false)).toEqual([1024, 1024]);
  });
  const runs = (calls: unknown[]): RunsFile[] => [{ theme: "t", runs: [{ calls } as never] } as never];
  it("reports neuron use by model and calibrates against the dashboard", () => {
    const f = runs([["klein", 512, 512, 1, "base-1", 100, "ok"], ["klein", 512, 512, 1, "base-1", 100, "retry"], ["schnell", 1024, 1024, 0, "concept-A", 40, "ok"]]);
    const rows = usageReport(f, "model");
    expect(rows[0]).toMatchObject({ key: "klein", calls: 2, retries: 1, neurons: 200 });
    expect(usageReport(f, "asset").map((r) => r.key)).toContain("base");
    expect(calibration(f, "klein", 300)).toBe(1.5);
    expect(calibration(f, "missing", 300)).toBeNull();
  });
  it("learns hints only from checks that fail often enough over enough attempts", () => {
    const mk = (attempts: number, n: number) => [{ runs: [{ failures: { sprite: { attempts, checks: { "key-clean": n } } } }] }];
    expect(learnedHints(mk(3, 3))).toEqual({});
    expect(learnedHints(mk(10, 1))).toEqual({});
    const h = learnedHints(mk(10, 6));
    expect(Object.keys(h)).toContain("sprite");
  });
  it("every theme file parses and the queue lists exactly the theme files", () => {
    const dir = new URL("../art-pipeline/themes/", import.meta.url);
    const files = readdirSync(dir).filter((n) => n.endsWith(".json")).map((n) => n.replace(/\.json$/, "")).sort();
    const queue = JSON.parse(readFileSync(new URL("../art-pipeline/queue.json", import.meta.url), "utf8")) as { themes: string[] };
    expect([...queue.themes].sort()).toEqual(files);
    for (const n of files) {
      const t = parseTheme(JSON.parse(readFileSync(new URL(`${n}.json`, dir), "utf8")));
      expect(t.directions.length).toBe(3);
      expect(t.assets.length).toBeGreaterThanOrEqual(6);
    }
  });
});

describe("ART-PIPELINE-1 the provider's own refusal", () => {
  it("a 429 'free allocation used up' answer is a quota stop, not a retryable error", async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "acc"; process.env.CLOUDFLARE_API_TOKEN = "t";
    const p = cfFlux1Schnell((() => Promise.resolve(new Response(JSON.stringify({ errors: [{ message: "you have used up your daily free allocation of 10,000 neurons" }] }), { status: 429 }))) as never);
    await expect(p.generate({ prompt: "x", width: 512, height: 512, seed: 1 })).rejects.toBeInstanceOf(QuotaExhaustedError);
    const other = cfFlux1Schnell((() => Promise.resolve(new Response("slow down", { status: 429 }))) as never);
    await expect(other.generate({ prompt: "x", width: 512, height: 512, seed: 1 })).rejects.not.toBeInstanceOf(QuotaExhaustedError);
  });
  it("a refused call is taken back from the run's count", () => {
    const m = new Meter(LIMITS, { images: 0, neurons: 0, usd: 0 });
    const caps = { id: "x", billing: "free-quota", paid: false } as unknown as ProviderCaps;
    m.charge(caps, { neurons: 100, usd: 0 }, false); m.charge(caps, { neurons: 50, usd: 0 }, true);
    m.refund(caps, { neurons: 50, usd: 0 }, true);
    expect(m.record().counts).toMatchObject({ generated: 1, retries: 0 });
    expect(m.neurons).toBe(100);
  });
  it("a run stops at the refusal, charges nothing for it, records the time and keeps no half-made pack", async () => {
    const out = tmp();
    try {
      let n = 0;
      const p = fixtureProvider(async (r) => { if (++n > 9) throw new QuotaExhaustedError("used up"); return fixtureMaker(r); });
      const run = new Runner({ theme: THEME, limits: LIMITS, codec: pngCodec, concept: p, assets: p, outRoot: out, runId: "r001", now: () => new Date("2026-12-14T00:18:00Z"), usage: { images: 0, neurons: 0, usd: 0 }, log: () => undefined });
      const rec = await run.run();
      expect(rec.quotaHitAt).toBe("2026-12-14T00:18:00.000Z");
      expect(rec.note).toMatch(/stopped at a limit/);
      expect(rec.counts.generated + rec.counts.retries).toBe(9); // the 10th call was refused and is not counted
      expect(rec.candidates.every((c) => !c.missing?.length)).toBe(true);
      expect(existsSync(join(out, "deep_sea", "r001-A1"))).toBe(false);
    } finally { rmSync(out, { recursive: true, force: true }); }
  });
});

describe("light layers (design review 12-22)", () => {
  // a pastel "scene" with a big flat body, as the model draws it: the layer must keep only fine light and drop the body
  const scene = (): Rgba => {
    const img = blankRgba(128, 80);
    for (let y = 0; y < 80; y++) for (let x = 0; x < 128; x++) {
      const i = (y * 128 + x) * 4, body = x > 40 && x < 90 && y > 20 && y < 60, spark = (x * 7 + y * 13) % 29 === 0;
      const v = spark ? 250 : body ? 200 : 150;
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = Math.min(255, v + 10); img.data[i + 3] = 255;
    }
    return img;
  };
  const mean = (img: Rgba, c: number) => { let s = 0; for (let i = 0; i < img.w * img.h; i++) s += img.data[i * 4 + c]; return s / (img.w * img.h); };

  it("maps the engine blend to a layer kind", () => {
    expect(layerOptionsFor({ subject: "caustic light", tile: true, use: { blend: "add" } })).toEqual({ mode: "add", polarity: "light", tile: true });
    expect(layerOptionsFor({ subject: "leaf shadow", use: { blend: "multiply" } })).toEqual({ mode: "multiply", polarity: "dark", tile: false });
    expect(layerOptionsFor({ subject: "drifting smoke", use: { blend: "normal" } }).polarity).toBe("dark");
    expect(layerOptionsFor({ subject: "sea foam", use: { blend: "normal" } })).toMatchObject({ mode: "alpha", polarity: "light" });
  });

  it("an additive layer is sparse light on black and fades to nothing at the edges", () => {
    const out = conditionLayer(scene(), { mode: "add", polarity: "light", tile: false });
    expect(mean(out, 0)).toBeLessThan(60);
    for (let x = 0; x < out.w; x++) { expect(out.data[x * 4]).toBe(0); expect(out.data[((out.h - 1) * out.w + x) * 4]).toBe(0); }
  });

  it("a multiply layer is shade on white (never darker than the picture's own contrast) and keeps full alpha", () => {
    const out = conditionLayer(scene(), { mode: "multiply", polarity: "dark", tile: true });
    expect(mean(out, 0)).toBeGreaterThan(200);
    expect(out.data[3]).toBe(255);
  });

  it("an alpha layer carries the pattern in alpha over one flat tint", () => {
    const out = conditionLayer(scene(), { mode: "alpha", polarity: "light", tile: true });
    expect(out.data[0]).toBe(out.data[4]);
    let a = 0; for (let i = 0; i < out.w * out.h; i++) a += out.data[i * 4 + 3];
    expect(a / (out.w * out.h)).toBeLessThan(110);
  });

  it("a tiling layer wraps: the left and right edge columns are as alike as neighbouring columns", () => {
    const out = conditionLayer(scene(), { mode: "add", polarity: "light", tile: true });
    expect(seamRatio(out)).toBeLessThan(2.5);
  });
});
