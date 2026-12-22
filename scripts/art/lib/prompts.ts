import type { AssetSpec, Direction, ThemeFile } from "./types";

/**
 * ART-PIPELINE-1: prompt building. The art direction (style sentence, palette, lighting, things to avoid) comes from the theme file; the OWNER
 * chooses between the finished pictures, not between prompts. Models used first (FLUX schnell/klein) take no negative prompt, so every constraint is
 * written as a positive sentence. The same direction text is put in front of every asset of a candidate: that is the style lock when the provider
 * cannot take a reference picture.
 */
export const DEFAULT_KEY = "#FF00FF";

const KIND_RULES: Record<AssetSpec["kind"], (a: AssetSpec, key: string) => string> = {
  base: () => "Top-down view of an empty game tray floor, a calm quiet open centre with detail concentrated around the edges, nothing in the middle, no text, no letters, no borders, no frame, no user interface, no creatures in the middle.",
  sprite: (_a, key) => `One single isolated object centred on a perfectly flat solid pure ${keyName(key)} background (${key}), nothing else in the picture, no cast shadow, no ground, no reflection, no text, soft clean edges, full object visible with empty space around it.`,
  actor: (_a, key) => `One single creature in side view facing right, centred on a perfectly flat solid pure ${keyName(key)} background (${key}), no cast shadow, no ground, no text, full body visible with empty space around it.`,
  particle: (_a, key) => `One single small particle shape centred on a perfectly flat solid pure ${keyName(key)} background (${key}), simple soft shape, no text, no shadow.`,
  overlay: (a) => `Full-frame atmospheric layer, soft and low contrast${a.tile ? ", perfectly seamless and tileable in every direction with no visible edges or centre" : ""}, an abstract pattern only: no objects, no rocks, shells, plants, creatures or buildings, no hard outlines, no text.`,
};

function keyName(hex: string): string {
  const h = hex.replace("#", "").toLowerCase();
  const names: Record<string, string> = { ff00ff: "magenta", "00ff00": "green", "00ffff": "cyan", ffff00: "yellow", "0000ff": "blue" };
  return names[h] ?? "colour";
}

export const keyOf = (a: AssetSpec) => (a.key ?? DEFAULT_KEY).toUpperCase();

export function buildPrompt(theme: ThemeFile, d: Direction, a: AssetSpec, pose?: string): string {
  const parts = [
    d.style,
    `Colour palette: ${d.palette.join(", ")}.`,
    `Lighting: ${d.lighting}.`,
    a.kind === "base" ? `Scene: ${a.subject}.` : `Subject: ${a.subject}${pose ? `, ${pose}` : ""}.`,
    KIND_RULES[a.kind](a, keyOf(a)),
    `Keep away from: ${d.avoid}.`,
  ];
  const text = parts.join(" ").replace(/\s+/g, " ").trim();
  // FLUX schnell takes 1..2048 characters
  return text.length > 2000 ? text.slice(0, 1997) + "..." : text;
}

/** The short prompt used to ask for a concept picture of a direction: the base scene only, at the first stage. */
export function conceptSpec(theme: ThemeFile): AssetSpec {
  const base = theme.assets.find((a) => a.kind === "base");
  if (!base) throw new Error(`Theme ${theme.theme} has no base asset.`);
  return base;
}

/**
 * Prompt for a frame of a creature when the provider can take a reference picture: keeps the same animal and changes only the pose.
 * Without a reference the pose phrase is part of the plain prompt.
 */
export function posePrompt(base: string, pose: string, withReference: boolean): string {
  return withReference ? `${base} Same creature as the reference picture, same colours and proportions, only the pose changes: ${pose}.` : base;
}

/**
 * Auto-improvement (ART-PIPELINE-1, full automation): a retry does not only change the seed; the failed measurements are turned into plain words that are
 * added to the prompt. Only checks that fell short are mentioned, in a fixed order, so the same failures always give the same sentence.
 */
const REFINE: Record<string, string> = {
  "key-clean": "Perfectly flat uniform background colour with no shadow, glow or gradient on it, and none of that colour inside the object.",
  "single-object": "One single connected object only, no loose specks, droplets or separate pieces.",
  "coverage": "The object fills a good part of the frame, centred, fully inside the frame.",
  "margin": "Leave a clear empty margin around the object.",
  "soft-edge": "Crisp clean edges, no blur or motion trails.",
  "sharpness": "Crisp fine detail, sharp focus.",
  "centre-calm": "The centre of the picture is completely empty and calm, flat water or floor with no objects; all detail stays near the edges.",
  "palette": "Strictly follow the palette named above and use no other dominant colours.",
  "exposure": "Balanced exposure, no pure black shadows, no blown-out highlights.",
  "not-blank": "Rich visible detail and tonal variation across the whole picture.",
  "low-contrast": "Very soft, low contrast, gentle transparent look.",
  "seamless": "Perfectly tileable texture, the left edge continues into the right edge and the top into the bottom.",
  "style-match": "Same colour palette, lighting and rendering style as the reference picture.",
};
export function refineHints(failed: { id: string }[]): string {
  const seen = new Set<string>(), out: string[] = [];
  for (const f of failed) { const t = REFINE[f.id]; if (t && !seen.has(f.id)) { seen.add(f.id); out.push(t); } }
  return out.slice(0, 3).join(" ");
}

/**
 * Feedback loop: what the measured checks failed on in EARLIER runs (RunRecord.failures, every theme) becomes prompt text for the first attempt of the next
 * run, so the same failure is not paid for again. A check counts when it failed in at least 40% of at least 6 attempts of that asset kind.
 */
export function learnedHints(files: { runs: { failures?: Record<string, { attempts: number; checks: Record<string, number> }> }[] }[]): Record<string, string> {
  const sum: Record<string, { attempts: number; checks: Record<string, number> }> = {};
  for (const f of files) for (const r of f.runs) for (const [kind, v] of Object.entries(r.failures ?? {})) {
    const t = (sum[kind] ??= { attempts: 0, checks: {} });
    t.attempts += v.attempts;
    for (const [id, n] of Object.entries(v.checks)) t.checks[id] = (t.checks[id] ?? 0) + n;
  }
  const out: Record<string, string> = {};
  for (const [kind, t] of Object.entries(sum)) {
    if (t.attempts < 6) continue;
    const bad = Object.entries(t.checks).filter(([, n]) => n / t.attempts >= 0.4).sort((a, b) => b[1] - a[1]).map(([id]) => ({ id }));
    const h = refineHints(bad);
    if (h) out[kind] = h;
  }
  return out;
}

/** Deterministic seeds: the same run id and asset always asks for the same pictures, so a failed run can be repeated. */
export function seedFor(runId: string, key: string, attempt = 0): number {
  let h = 2166136261;
  for (const c of `${runId}|${key}|${attempt}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 2147483647;
}

/** Direction cards for the OWNER: what each candidate group is meant to look like (text only; the pictures decide). */
export function recommendDirections(theme: ThemeFile): { id: string; name: string; summary: string; palette: string[] }[] {
  return theme.directions.map((d) => ({ id: d.id, name: d.name, summary: d.summary, palette: d.palette }));
}
