import type { ActorDef } from "../artpack/manifest";
import type { CreatureSet, PlantDef } from "./layer";

/**
 * NATURE-CREATURES-1: who lives on which nature board. Sizes are fractions of the tray width at depth 1; speeds are tray widths per second; `every` is the
 * seconds between two appearances. Lv.2 shows the minLevel-2 creatures, Lv.3 adds the rest (and every creature with `avoid` veers away from the dice).
 */
const a = (id: string, image: string, d: Omit<ActorDef, "id" | "image">): ActorDef => ({ id, image, ...d });
const sheet = (fps: number) => ({ cols: 1, rows: 1, frames: 1, fps });

// ───────── 심해: fish schools, jellyfish drifting up, a turtle, and at Lv.3 whales, sharks, dolphins passing through the dark
const deepActors: ActorDef[] = [
  a("sardines-l", "fish_sardine", { size: 0.05, every: [14, 24], delay: 3, maxConcurrent: 2, group: { count: [7, 11], spread: 0.06, gap: 0.032 }, path: { from: "left", curve: 0.75 }, speed: [0.05, 0.075], speedVar: 0.3, depth: [0.2, 0.75], opacityByDepth: [0.88, 1], sheet: sheet(14), avoid: { radius: 0.3, strength: 1.5 }, turn: 3.2 }),
  a("sardines-r", "fish_sardine", { size: 0.05, every: [20, 34], delay: 9, maxConcurrent: 1, group: { count: [6, 9], spread: 0.06, gap: 0.032 }, path: { from: "right", curve: 0.75 }, speed: [0.05, 0.075], speedVar: 0.3, depth: [0.2, 0.75], opacityByDepth: [0.88, 1], sheet: sheet(14), avoid: { radius: 0.3, strength: 1.5 }, turn: 3.2 }),
  a("lantern", "fish_deep", { size: 0.085, every: [24, 38], delay: 6, group: { count: [2, 3], spread: 0.05, gap: 0.09 }, path: { from: "any", curve: 0.8 }, speed: [0.03, 0.045], depth: [0.3, 0.8], opacityByDepth: [0.88, 1], sheet: sheet(9), avoid: { radius: 0.3, strength: 1.2 } }),
  a("jelly-c", "jelly_cyan", { size: 0.13, every: [14, 24], delay: 2, maxConcurrent: 2, path: { from: "bottom", curve: 0.5 }, speed: [0.02, 0.032], speedVar: 0.5, depth: [0.35, 0.95], opacityByDepth: [0.88, 1], sheet: sheet(7), facing: "heading", turn: 0.7, avoid: { radius: 0.3, strength: 1 } }),
  a("jelly-p", "jelly_pink", { size: 0.095, every: [30, 48], delay: 8, group: { count: [2, 3], spread: 0.1, gap: 0.12 }, path: { from: "bottom", curve: 0.6 }, speed: [0.018, 0.028], speedVar: 0.5, depth: [0.25, 0.8], opacityByDepth: [0.88, 1], sheet: sheet(7), facing: "heading", turn: 0.7, avoid: { radius: 0.3, strength: 1 } }),
  a("turtle", "turtle", { size: 0.115, every: [30, 44], delay: 14, path: { from: "any", curve: 0.7 }, speed: [0.03, 0.042], speedVar: 0.25, depth: [0.4, 0.8], opacityByDepth: [0.88, 1], sheet: sheet(6), facing: "heading", turn: 0.9, avoid: { radius: 0.28, strength: 0.8 } }),
  a("lantern-swarm", "fish_deep", { minLevel: 3, size: 0.06, every: [16, 26], delay: 4, group: { count: [8, 12], spread: 0.08, gap: 0.045 }, path: { from: "any", curve: 0.9 }, speed: [0.04, 0.06], speedVar: 0.35, depth: [0.3, 0.8], sheet: sheet(11), avoid: { radius: 0.34, strength: 1.8 }, turn: 3.2 }),
  a("whale", "whale", { minLevel: 3, size: 0.34, every: [26, 38], delay: 2, path: { from: "any", curve: 0.35 }, speed: [0.02, 0.03], speedVar: 0.2, depth: [0.12, 0.3], opacityByDepth: [0.6, 0.8], scaleByDepth: [0.8, 1], sheet: sheet(4), facing: "heading", turn: 0.4 }),
  a("shark", "shark", { minLevel: 3, size: 0.22, every: [22, 34], delay: 12, path: { from: "any", curve: 0.6 }, speed: [0.05, 0.07], speedVar: 0.3, depth: [0.3, 0.6], opacityByDepth: [0.88, 1], sheet: sheet(6), facing: "heading", turn: 1.2, avoid: { radius: 0.2, strength: 0.4 } }),
  a("dolphins", "dolphin", { minLevel: 3, size: 0.13, every: [28, 44], delay: 18, group: { count: [2, 4], spread: 0.08, gap: 0.14 }, path: { from: "any", curve: 0.9 }, speed: [0.1, 0.14], speedVar: 0.4, depth: [0.4, 0.85], opacityByDepth: [0.88, 1], sheet: sheet(8), facing: "heading", turn: 2, avoid: { radius: 0.25, strength: 0.6 } }),
];
const kelp = (id: string, image: string, x: number, w: number, sway: number, phase: number): PlantDef => ({ id, image, x, y: -0.01, w, sway, speed: 0.7 + sway * 6, phase });

// ───────── 바다: a shallow tropical sea seen from above; creatures cast a soft shadow on the sand
const sh = { dx: 0.02, dy: 0.05, blur: 2, opacity: 0.26 };
const seaFish = (id: string, image: string, o: { n: [number, number]; size: number; every: [number, number]; delay: number; from: "left" | "right" }): ActorDef =>
  a(id, image, { size: o.size, every: o.every, delay: o.delay, maxConcurrent: 2, group: { count: o.n, spread: 0.05, gap: 0.075 }, path: { from: o.from, curve: 0.8 }, speed: [0.035, 0.055], speedVar: 0.35, depth: [0.4, 1], opacityByDepth: [0.88, 1], sheet: sheet(10), shadow: sh, avoid: { radius: 0.28, strength: 1.3 }, turn: 3 });
const oceanActors: ActorDef[] = [
  seaFish("clown", "fish_clown", { n: [2, 4], size: 0.055, every: [12, 20], delay: 2, from: "left" }),
  seaFish("tang", "fish_tang", { n: [3, 5], size: 0.06, every: [16, 26], delay: 6, from: "right" }),
  seaFish("bfly", "fish_butterfly", { n: [2, 3], size: 0.058, every: [18, 30], delay: 10, from: "left" }),
  seaFish("parrot", "fish_parrot", { n: [1, 2], size: 0.075, every: [24, 36], delay: 14, from: "right" }),
  seaFish("angel", "fish_angel", { n: [1, 2], size: 0.07, every: [28, 40], delay: 18, from: "left" }),
  a("silver", "fish_sardine", { size: 0.038, every: [20, 30], delay: 8, group: { count: [6, 9], spread: 0.06, gap: 0.032 }, path: { from: "any", curve: 0.9 }, speed: [0.06, 0.085], depth: [0.5, 1], sheet: sheet(14), shadow: sh, avoid: { radius: 0.32, strength: 1.6 }, turn: 3.4 }),
  a("turtle", "turtle", { size: 0.11, every: [26, 40], delay: 10, path: { from: "any", curve: 0.7 }, speed: [0.028, 0.04], speedVar: 0.25, depth: [0.5, 0.9], opacityByDepth: [0.88, 1], sheet: sheet(6), facing: "heading", turn: 0.9, shadow: { ...sh, dx: 0.015, dy: 0.04, opacity: 0.3 }, avoid: { radius: 0.28, strength: 0.8 } }),
  a("manta", "manta", { size: 0.17, every: [30, 44], delay: 16, path: { from: "any", curve: 0.6 }, speed: [0.03, 0.045], speedVar: 0.3, depth: [0.4, 0.8], opacityByDepth: [0.88, 1], sheet: sheet(5), facing: "heading", turn: 0.7, shadow: { ...sh, dx: 0.02, dy: 0.05, opacity: 0.3 }, avoid: { radius: 0.3, strength: 0.7 } }),
  a("sardine-ball", "fish_sardine", { minLevel: 3, size: 0.045, every: [14, 22], delay: 3, group: { count: [7, 10], spread: 0.07, gap: 0.028 }, path: { from: "any", curve: 1 }, speed: [0.07, 0.1], depth: [0.6, 1], sheet: sheet(14), shadow: sh, avoid: { radius: 0.4, strength: 2.2 }, turn: 3.6 }),
  a("tuna", "fish_tuna", { minLevel: 3, size: 0.08, every: [22, 36], delay: 7, group: { count: [2, 3], spread: 0.06, gap: 0.1 }, path: { from: "any", curve: 0.8 }, speed: [0.09, 0.12], depth: [0.5, 1], sheet: sheet(14), shadow: sh, avoid: { radius: 0.3, strength: 1 }, turn: 3 }),
  a("dolphins", "dolphin", { minLevel: 3, size: 0.14, every: [26, 40], delay: 12, group: { count: [2, 4], spread: 0.08, gap: 0.15 }, path: { from: "any", curve: 0.9 }, speed: [0.1, 0.14], speedVar: 0.4, depth: [0.5, 1], sheet: sheet(8), facing: "heading", turn: 2, shadow: { ...sh, dx: 0.02, dy: 0.06, opacity: 0.3 }, avoid: { radius: 0.25, strength: 0.6 } }),
];

// ───────── land boards: birds crossing above (with a ground shadow), butterflies, bees, hopping and crawling insects
const LAND = 1.7;   // creatures on the land boards read small against a busy ground, so they are drawn larger
// NATURE-CREATURES-2: the insects came out too big next to the dice, so each kind has its own factor on top of LAND (birds stay, butterflies -25%, bees -35%, grasshoppers/crickets -40%, ladybirds -35%)
const K = { bird: 0.97, fly: 0.75, bee: 0.65, hop: 0.6, lady: 0.65 };
const gs = { dx: 0.035, dy: 0.06, blur: 2.5, opacity: 0.24 };
const bird = (id: string, image: string, o: { n: [number, number]; size: number; every: [number, number]; delay: number; minLevel?: 2 | 3 }): ActorDef =>
  a(id, image, { minLevel: o.minLevel, size: o.size * LAND * K.bird, every: o.every, delay: o.delay, group: { count: o.n, spread: 0.09, gap: 0.09 }, path: { from: "any", curve: 0.9 }, speed: [0.1, 0.15], speedVar: 0.35, depth: [0.5, 1], opacityByDepth: [0.9, 1], sheet: sheet(14), facing: "heading", turn: 1.8, shadow: gs, avoid: { radius: 0.3, strength: 1.2 } });
const fly = (id: string, image: string, o: { size: number; every: [number, number]; delay: number; n?: [number, number]; minLevel?: 2 | 3 }): ActorDef =>
  a(id, image, { minLevel: o.minLevel, size: o.size * LAND * K.fly, every: o.every, delay: o.delay, maxConcurrent: 3, group: o.n ? { count: o.n, spread: 0.1, gap: 0.12 } : undefined, path: { from: "any", curve: 1 }, speed: [0.028, 0.05], speedVar: 0.6, depth: [0.5, 1], opacityByDepth: [0.85, 1], sheet: sheet(11), facing: "heading", turn: 2.4, flutter: { amp: 0.012, freq: 2.2 }, shadow: { ...gs, dx: 0.02, dy: 0.035, opacity: 0.2 }, avoid: { radius: 0.24, strength: 1.4 } });
const bees = (id: string, o: { every: [number, number]; delay: number; minLevel?: 2 | 3 }): ActorDef =>
  a(id, "bee", { minLevel: o.minLevel, size: 0.03 * LAND * K.bee, every: o.every, delay: o.delay, maxConcurrent: 2, group: { count: [1, 2], spread: 0.05, gap: 0.06 }, path: { from: "any", curve: 1.2 }, speed: [0.06, 0.1], speedVar: 0.7, depth: [0.6, 1], sheet: sheet(30), facing: "heading", turn: 4, flutter: { amp: 0.008, freq: 5 }, shadow: { ...gs, dx: 0.012, dy: 0.02, opacity: 0.18 }, avoid: { radius: 0.2, strength: 1.5 } });
const hopper = (id: string, o: { every: [number, number]; delay: number }): ActorDef =>
  a(id, "grasshopper", { size: 0.05 * LAND * K.hop, every: o.every, delay: o.delay, path: { from: "any", curve: 0.35 }, speed: [0.045, 0.07], speedVar: 0.1, depth: [0.7, 1], opacityByDepth: [0.9, 1], sheet: sheet(6), facing: "side", turn: 3, hop: { height: 0.035, duration: 0.38, rest: [0.8, 2.2] }, shadow: { dx: 0.01, dy: 0.015, blur: 1.5, opacity: 0.25 }, avoid: { radius: 0.22, strength: 2 } });
const crawler = (id: string, o: { every: [number, number]; delay: number }): ActorDef =>
  a(id, "ladybird", { size: 0.028 * LAND * K.lady, every: o.every, delay: o.delay, maxConcurrent: 2, path: { from: "any", curve: 0.8 }, speed: [0.007, 0.012], speedVar: 0.4, depth: [0.8, 1], sheet: sheet(8), facing: "heading", turn: 1.2, shadow: { dx: 0.004, dy: 0.006, blur: 1, opacity: 0.3 } });

const forestActors: ActorDef[] = [
  bird("robin", "bird_robin", { n: [1, 2], size: 0.052, every: [18, 30], delay: 4 }),
  bird("sparrow", "bird_sparrow", { n: [2, 4], size: 0.045, every: [26, 40], delay: 14, minLevel: 3 }),
  fly("monarch", "butterfly_monarch", { size: 0.04, every: [18, 30], delay: 3 }),
  fly("blue", "butterfly_blue", { size: 0.036, every: [26, 40], delay: 10, minLevel: 3 }),
  hopper("cricket", { every: [20, 32], delay: 6 }),
  crawler("ladybird", { every: [30, 46], delay: 8 }),
];
const meadowActors: ActorDef[] = [
  bird("swallow", "bird_swallow", { n: [2, 4], size: 0.046, every: [18, 30], delay: 5 }),
  bird("dove", "bird_dove", { n: [1, 2], size: 0.058, every: [34, 50], delay: 16, minLevel: 3 }),
  fly("yellow", "butterfly_yellow", { size: 0.04, every: [14, 24], delay: 3 }),
  fly("white", "butterfly_white", { size: 0.036, every: [20, 32], delay: 9, n: [2, 3] }),
  bees("bees", { every: [10, 18], delay: 2 }),
  hopper("hopper", { every: [14, 24], delay: 4 }),
  hopper("hopper2", { every: [26, 40], delay: 14 }),
  crawler("ladybird", { every: [30, 46], delay: 8 }),
];
const flowerActors: ActorDef[] = [
  fly("monarch", "butterfly_monarch", { size: 0.045, every: [10, 18], delay: 2 }),
  fly("pink", "butterfly_pink", { size: 0.04, every: [14, 22], delay: 6 }),
  fly("blue", "butterfly_blue", { size: 0.036, every: [18, 28], delay: 10, n: [2, 3] }),
  fly("yellow", "butterfly_yellow", { size: 0.036, every: [22, 34], delay: 14, minLevel: 3 }),
  bees("bees", { every: [8, 14], delay: 2 }),
  bees("bees3", { every: [14, 22], delay: 8, minLevel: 3 }),
  bird("sparrow", "bird_sparrow", { n: [1, 3], size: 0.046, every: [30, 46], delay: 16 }),
  hopper("hopper", { every: [20, 32], delay: 8 }),
  crawler("ladybird", { every: [26, 40], delay: 5 }),
];

export const CREATURE_SETS: Record<string, CreatureSet> = {
  deep: { seed: "deep", rate: 0.9, fog: { color: [0.02, 0.1, 0.15], amount: 0.3 }, tint: [0.78, 0.95, 1.05], actors: deepActors, plants: [kelp("k1", "kelp_a", 0.05, 0.12, 0.05, 0.4), kelp("k2", "kelp_b", 0.17, 0.09, 0.04, 2.1), kelp("k3", "kelp_a", 0.86, 0.1, 0.045, 3.3), kelp("k4", "kelp_b", 0.95, 0.12, 0.05, 1.2)] },
  ocean: { seed: "ocean", rate: 0.9, scale: 0.82, fog: { color: [0.05, 0.4, 0.5], amount: 0.05 }, tint: [1, 1.02, 1], actors: oceanActors },
  forest: { seed: "forest", rate: 1.3, fog: { color: [0.06, 0.12, 0.05], amount: 0.1 }, tint: [0.92, 0.98, 0.86], actors: forestActors },
  meadow: { seed: "meadow", rate: 1.6, fog: { color: [0.4, 0.55, 0.3], amount: 0.05 }, tint: [1.02, 1, 0.94], actors: meadowActors },
  flowers: { seed: "flowers", rate: 1.6, fog: { color: [0.45, 0.55, 0.35], amount: 0.04 }, tint: [1.02, 1, 0.95], actors: flowerActors },
};
