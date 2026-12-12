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
  overlay: (a) => `Full-frame atmospheric layer, soft and low contrast${a.tile ? ", perfectly seamless and tileable in every direction with no visible edges or centre" : ""}, no objects with hard outlines, no text.`,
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
