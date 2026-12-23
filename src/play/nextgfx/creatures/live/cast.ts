import type { Kind } from "./sim";
import { MOT, SKIN } from "./shader";

type RGB = [number, number, number];
/** What a body is made of: motion, skin, pattern and four colours (back, flank, belly, fins). Colours are those of the animal in white light; the water does the rest. */
export type Look = { mesh: string; mot: number; skin: number; pat?: number; c: [RGB, RGB, RGB, RGB] };
const look = (mesh: string, mot: number, skin: number, c: Look["c"], pat = 0): Look => ({ mesh, mot, skin, pat, c });

export const LOOKS: Record<string, Look> = {
  sergeant: look("sergeant", MOT.fish, SKIN.fish, [[0.34, 0.4, 0.38], [0.6, 0.68, 0.66], [0.78, 0.8, 0.76], [0.4, 0.45, 0.45]], 1),
  clown: look("sergeant", MOT.fish, SKIN.fish, [[0.42, 0.13, 0.035], [0.6, 0.26, 0.09], [0.68, 0.4, 0.2], [0.58, 0.23, 0.06]], 2),
  tang: look("tang", MOT.fish, SKIN.fish, [[0.045, 0.1, 0.24], [0.07, 0.18, 0.38], [0.12, 0.25, 0.43], [0.66, 0.54, 0.1]], 3),
  parrot: look("parrot", MOT.fish, SKIN.fish, [[0.1, 0.27, 0.25], [0.17, 0.42, 0.38], [0.36, 0.5, 0.42], [0.46, 0.33, 0.3]], 4),
  bfly: look("sergeant", MOT.fish, SKIN.fish, [[0.6, 0.5, 0.17], [0.76, 0.68, 0.32], [0.82, 0.8, 0.66], [0.66, 0.54, 0.16]], 8),
  silver: look("silver", MOT.fish, SKIN.fish, [[0.11, 0.19, 0.2], [0.42, 0.52, 0.54], [0.72, 0.78, 0.78], [0.3, 0.38, 0.38]], 5),
  tuna: look("tuna", MOT.fish, SKIN.fish, [[0.05, 0.09, 0.15], [0.36, 0.44, 0.5], [0.72, 0.76, 0.77], [0.34, 0.34, 0.2]], 6),
  lantern: look("lantern", MOT.fish, SKIN.fish, [[0.05, 0.08, 0.1], [0.17, 0.25, 0.28], [0.22, 0.32, 0.34], [0.16, 0.22, 0.24]], 7),
  shark: look("shark", MOT.fish, SKIN.shark, [[0.25, 0.27, 0.27], [0.36, 0.37, 0.35], [0.76, 0.77, 0.73], [0.07, 0.08, 0.08]]),
  dolphin: look("dolphin", MOT.whale, SKIN.dolphin, [[0.12, 0.15, 0.18], [0.35, 0.4, 0.43], [0.72, 0.74, 0.73], [0.12, 0.15, 0.18]]),
  whale: look("whale", MOT.whale, SKIN.whale, [[0.085, 0.11, 0.13], [0.15, 0.19, 0.21], [0.6, 0.64, 0.64], [0.1, 0.12, 0.13]]),
  manta: look("manta", MOT.ray, SKIN.manta, [[0.055, 0.065, 0.075], [0.03, 0.035, 0.04], [0.74, 0.76, 0.74], [0.1, 0.1, 0.1]]),
  turtle: look("turtle", MOT.turtle, SKIN.turtle, [[0.11, 0.085, 0.04], [0.42, 0.3, 0.12], [0.58, 0.54, 0.36], [0.17, 0.16, 0.1]]),
  jellyc: look("jelly", MOT.jelly, SKIN.jelly, [[0.35, 0.78, 0.88], [0.62, 0.9, 0.95], [0.85, 1, 1], [0.75, 0.95, 0.95]]),
  jellyp: look("jelly2", MOT.jelly, SKIN.jelly, [[0.78, 0.46, 0.6], [0.92, 0.66, 0.74], [1, 0.86, 0.9], [0.98, 0.7, 0.72]]),
  kelp: look("kelp", MOT.kelp, SKIN.kelp, [[0.05, 0.075, 0.035], [0.13, 0.17, 0.08], [0.2, 0.2, 0.1], [0.2, 0.2, 0.1]]),
  swallow: look("swallow", MOT.bird, SKIN.bird, [[0.075, 0.115, 0.235], [0.42, 0.14, 0.06], [0.78, 0.72, 0.62], [0.13, 0.125, 0.135]], 2),
  redstart: look("songbird", MOT.bird, SKIN.bird, [[0.19, 0.15, 0.125], [0.6, 0.22, 0.055], [0.66, 0.29, 0.1], [0.15, 0.12, 0.1]], 5),
  tit: look("songbird", MOT.bird, SKIN.bird, [[0.27, 0.31, 0.14], [0.2, 0.26, 0.33], [0.78, 0.71, 0.32], [0.13, 0.16, 0.2]], 4),
  sparrow: look("songbird", MOT.bird, SKIN.bird, [[0.36, 0.24, 0.14], [0.07, 0.045, 0.03], [0.68, 0.62, 0.53], [0.2, 0.145, 0.1]], 0),
  dove: look("dove", MOT.bird, SKIN.bird, [[0.4, 0.43, 0.48], [0.16, 0.18, 0.2], [0.5, 0.52, 0.56], [0.27, 0.29, 0.33]], 3),
  monarch: look("butterfly", MOT.butterfly, SKIN.butterfly, [[0.74, 0.28, 0.04], [0.62, 0.22, 0.04], [0.035, 0.022, 0.018], [0.86, 0.83, 0.76]], 0),
  blue: look("butterfly", MOT.butterfly, SKIN.butterfly, [[0.17, 0.32, 0.68], [0.28, 0.4, 0.62], [0.05, 0.05, 0.08], [0.3, 0.45, 0.9]], 1),
  white: look("butterfly", MOT.butterfly, SKIN.butterfly, [[0.82, 0.82, 0.74], [0.68, 0.7, 0.58], [0.1, 0.1, 0.1], [0.7, 0.7, 0.5]], 2),
  yellow: look("butterfly", MOT.butterfly, SKIN.butterfly, [[0.8, 0.64, 0.12], [0.7, 0.56, 0.14], [0.09, 0.06, 0.03], [0.78, 0.36, 0.08]], 2),
  tiger: look("butterfly", MOT.butterfly, SKIN.butterfly, [[0.8, 0.68, 0.3], [0.74, 0.62, 0.3], [0.035, 0.03, 0.03], [0.8, 0.68, 0.3]], 3),
  bee: look("bee", MOT.insect, SKIN.bee, [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]),
  ladybird: look("ladybird", MOT.insect, SKIN.ladybird, [[0.62, 0.075, 0.025], [0.42, 0.03, 0.015], [0, 0, 0], [0, 0, 0]]),
  hopper: look("grasshopper", MOT.insect, SKIN.grasshopper, [[0.25, 0.38, 0.09], [0.36, 0.48, 0.14], [0.52, 0.56, 0.26], [0.24, 0.19, 0.08]]),
  cricket: look("grasshopper", MOT.insect, SKIN.grasshopper, [[0.24, 0.16, 0.08], [0.36, 0.25, 0.13], [0.46, 0.36, 0.2], [0.1, 0.06, 0.03]]),
};

const swim = (id: string, body: string, o: Partial<Kind> & Pick<Kind, "size" | "groups">): Kind => ({ id, body, gait: "swim", speed: 0.85, turn: 1.5, height: [0.055, 0.09], depth: [0.05, 0.45], shy: 0.26, ...o });
const glide = (id: string, body: string, o: Partial<Kind> & Pick<Kind, "size" | "groups">): Kind => ({ id, body, gait: "glide", speed: 0.32, turn: 0.42, height: [0.09, 0.13], depth: [0.05, 0.3], shy: 0.3, rest: [4, 12], ...o });
const air = (id: string, body: string, gait: Kind["gait"], o: Partial<Kind> & Pick<Kind, "size" | "groups" | "speed" | "turn" | "height">): Kind => ({ id, body, gait, shy: 0.24, ...o });

const bird = (id: string, body: string, size: number, groups: [number, number], n: [number, number], wing: Kind["wing"], o: Partial<Kind> = {}) => air(id, body, "bird", { size, groups, wing, speed: 3.1, turn: 1.7, height: [0.15, 0.21], n, gap: 3.6, rest: [3, 8], ...o });
const fly = (body: string, size: number, groups: [number, number]) => air(body, body, "flutter", { size, groups, speed: 1.15, turn: 3.4, height: [0.05, 0.1], rim: 0.9 });
const beeK = (groups: [number, number]) => air("bee", "bee", "buzz", { size: 0.052, groups, speed: 3, turn: 5, height: [0.04, 0.07] });
const lady = air("ladybird", "ladybird", "crawl", { size: 0.044, groups: [1, 2], speed: 0.6, turn: 1.3, height: [0, 0], shy: 0.14 });
const hop = (body: string, groups: [number, number]) => air(body, body, "hop", { size: 0.105, groups, speed: 3.1, turn: 2.6, height: [0, 0.085], shy: 0.2 });

export type Cast = { world: number; kinds: Kind[]; shadow: { tint: RGB; k: number; soft: number; wob: number }; kelp?: { x: number; y: number; h: number; lean: number }[] };
export const CASTS: Record<string, Cast> = {
  ocean: { world: 0, shadow: { tint: [0.03, 0.15, 0.17], k: 0.8, soft: 1, wob: 1 }, kinds: [
    glide("manta", "manta", { size: 0.36, groups: [1, 1], turn: 0.5, height: [0.2, 0.24], rim: 2.4 }),
    glide("turtle", "turtle", { size: 0.25, groups: [1, 1], speed: 0.26 }),
    swim("sergeant", "sergeant", { size: 0.125, groups: [1, 1], n: [5, 8], gap: 1.15 }),
    swim("tang", "tang", { size: 0.135, groups: [1, 1], n: [2, 4], gap: 1.7, speed: 0.7 }),
    swim("parrot", "parrot", { size: 0.185, groups: [1, 1], n: [1, 2], gap: 1.4, speed: 0.6, turn: 1.1 }),
    swim("silver", "silver", { size: 0.082, groups: [1, 2], n: [14, 22], gap: 0.95, speed: 1.25, turn: 1.9, height: [0.08, 0.12], shy: 0.34 }),
    swim("tuna", "tuna", { size: 0.21, groups: [0, 1], n: [2, 4], gap: 1.3, speed: 1.35, turn: 1, height: [0.18, 0.22], rest: [5, 14] }),
    swim("dolphin", "dolphin", { size: 0.38, groups: [0, 1], n: [1, 2], gap: 1.1, speed: 0.85, turn: 0.75, height: [0.22, 0.26], depth: [0, 0.12], rest: [14, 30] }),
  ] },
  deep: { world: 1, shadow: { tint: [0, 0.02, 0.03], k: 0.5, soft: 2, wob: 0.5 }, kinds: [
    glide("whale", "whale", { size: 0.86, groups: [0, 1], speed: 0.11, turn: 0.14, depth: [0.5, 0.62], height: [0.3, 0.3], shy: 0, rest: [10, 24] }),
    glide("manta", "manta", { size: 0.38, groups: [1, 1], turn: 0.5, depth: [0.08, 0.25], rim: 2.4 }),
    glide("turtle", "turtle", { size: 0.25, groups: [1, 1], speed: 0.24, depth: [0.1, 0.3] }),
    swim("shark", "shark", { size: 0.46, groups: [0, 1], speed: 0.42, turn: 0.7, depth: [0.08, 0.25], rim: 2.4, height: [0.2, 0.25], rest: [8, 18] }),
    { id: "jellyc", body: "jellyc", gait: "drift", size: 0.27, vary: 0.25, speed: 0.13, turn: 0.35, groups: [2, 3], depth: [0, 0.45], height: [0.2, 0.3], shy: 0.24 },
    { id: "jellyp", body: "jellyp", gait: "drift", size: 0.2, vary: 0.25, speed: 0.14, turn: 0.35, groups: [1, 2], depth: [0.1, 0.55], height: [0.2, 0.3], shy: 0.24 },
    swim("silver", "silver", { size: 0.08, groups: [1, 2], n: [14, 24], gap: 0.95, speed: 1.15, turn: 1.8, depth: [0.15, 0.6], shy: 0.34 }),
    swim("lantern", "lantern", { size: 0.085, groups: [1, 1], n: [6, 10], gap: 1.3, speed: 0.75, depth: [0.2, 0.6] }),
  ], kelp: [{ x: 0.035, y: -0.05, h: 0.5, lean: -0.12 }, { x: 0.085, y: -0.07, h: 0.36, lean: 0.06 }, { x: 0.955, y: -0.05, h: 0.46, lean: 0.12 }, { x: 0.905, y: -0.07, h: 0.3, lean: -0.05 }] },
  forest: { world: 2, shadow: { tint: [0.015, 0.03, 0.01], k: 0.55, soft: 1.1, wob: 0 }, kinds: [
    bird("redstart", "redstart", 0.17, [1, 1], [1, 2], "bound"), bird("tit", "tit", 0.155, [0, 1], [2, 4], "bound"),
    fly("monarch", 0.115, [1, 2]), fly("blue", 0.095, [1, 2]), fly("tiger", 0.13, [1, 1]), hop("cricket", [1, 2]), lady,
  ] },
  meadow: { world: 3, shadow: { tint: [0.02, 0.05, 0.01], k: 0.5, soft: 1.1, wob: 0 }, kinds: [
    bird("swallow", "swallow", 0.175, [1, 1], [2, 4], "sweep", { speed: 3.5, turn: 2.1 }), bird("dove", "dove", 0.215, [0, 1], [1, 2], "row", { speed: 2.4, turn: 1.1, height: [0.19, 0.24] }),
    fly("yellow", 0.12, [2, 2]), fly("white", 0.115, [2, 3]), fly("tiger", 0.145, [1, 1]), beeK([2, 3]), hop("hopper", [2, 2]), lady,
  ] },
  flowers: { world: 3, shadow: { tint: [0.03, 0.04, 0.02], k: 0.5, soft: 1.1, wob: 0 }, kinds: [
    bird("sparrow", "sparrow", 0.16, [0, 1], [1, 3], "bound"),
    fly("monarch", 0.145, [2, 2]), fly("blue", 0.125, [1, 2]), fly("yellow", 0.12, [1, 1]), fly("tiger", 0.155, [1, 1]), beeK([3, 4]), hop("hopper", [1, 1]), lady,
  ] },
};
