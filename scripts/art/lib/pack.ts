import { blankRgba, paste } from "./pixels";
import type { AssetSpec, Direction, Rgba, ThemeFile } from "./types";

/** ART-PIPELINE-1: sprite sheets and manifest assembly. */

/** Frame order of a loop made from a few poses: forward, then back through the middle ones (ping-pong), so the last frame leads into the first. */
export function pingPong(poses: number, count: number): number[] {
  if (poses <= 1) return Array.from({ length: count }, () => 0);
  const cycle: number[] = [];
  for (let i = 0; i < poses; i++) cycle.push(i);
  for (let i = poses - 2; i >= 1; i--) cycle.push(i);
  return Array.from({ length: count }, (_, i) => cycle[i % cycle.length]);
}

export type Sheet = { image: Rgba; cols: number; rows: number; frames: number; fw: number; fh: number };
/** Packs equal-sized frames into a grid, left to right and top to bottom. */
export function packSheet(frames: Rgba[], cols: number): Sheet {
  const fw = frames[0].w, fh = frames[0].h, c = Math.min(cols, frames.length), rows = Math.ceil(frames.length / c);
  if (frames.some((f) => f.w !== fw || f.h !== fh)) throw new Error("Sheet frames must all have the same size.");
  const image = blankRgba(fw * c, fh * rows);
  frames.forEach((f, i) => paste(image, f, (i % c) * fw, Math.floor(i / c) * fh));
  return { image, cols: c, rows, frames: frames.length, fw, fh };
}

export type Produced = {
  spec: AssetSpec;
  /** File name inside the pack folder. */
  file: string;
  w: number;
  h: number;
  sheet?: { cols: number; rows: number; frames: number; fps: number };
};

export type MapFiles = { depth: string; roughness: string; emissive: string; interact: string };

export type PackMeta = { runId: string; direction: Direction; provider: string; providerLicense: string; date: string; seed: number; derivedMaps: boolean };

/** The manifest of a finished candidate. Only parts whose pictures exist are written, and `moments` are cut down to actors that exist. */
export function buildManifest(theme: ThemeFile, packName: string, items: Produced[], maps: MapFiles | null, meta: PackMeta): Record<string, unknown> {
  const images: Record<string, string> = {};
  const sprites: Record<string, unknown>[] = [], actors: Record<string, unknown>[] = [], emitters: Record<string, unknown>[] = [], overlays: Record<string, unknown>[] = [];
  let base = "";
  for (const it of items) {
    images[it.spec.id] = it.file;
    const use = { ...(it.spec.use ?? {}) };
    if (it.spec.kind === "base") base = it.spec.id;
    else if (it.spec.kind === "sprite") sprites.push({ x: 0.5, y: 0.8, w: 0.1, ...use, id: it.spec.id, image: it.spec.id, ...(it.sheet ? { sheet: it.sheet } : {}) });
    else if (it.spec.kind === "actor") actors.push({ size: 0.08, every: [12, 20], speed: [0.05, 0.1], ...use, id: it.spec.id, image: it.spec.id, ...(it.sheet ? { sheet: it.sheet } : {}) });
    else if (it.spec.kind === "particle") emitters.push({ kind: "drift", count: 20, size: 0.02, speed: 0.08, area: [0, 0, 1, 1], ...use, id: it.spec.id, image: it.spec.id });
    else overlays.push({ blend: "normal", opacity: 0.5, ...use, id: it.spec.id, image: it.spec.id, ...(it.spec.tile ? { tile: true } : {}) });
  }
  if (maps) Object.assign(images, { depth: maps.depth, roughness: maps.roughness, emissive: maps.emissive, interact: maps.interact });
  const own = (theme.manifest ?? {}) as Record<string, unknown>;
  const actorIds = new Set(actors.map((a) => a.id as string)), overlayIds = new Set(overlays.map((o) => o.id as string));
  const moments = Object.fromEntries(Object.entries((own.moments ?? {}) as Record<string, { spawn?: string[]; overlay?: string }>).map(([k, v]) => [k, { ...v, ...(v.spawn ? { spawn: v.spawn.filter((s) => actorIds.has(s)) } : {}), ...(v.overlay && !overlayIds.has(v.overlay) ? { overlay: undefined } : {}) }]));
  const manifest: Record<string, unknown> = {
    ...own,
    format: "yachtlab-art-pack/1",
    id: `${theme.theme}.${packName}`,
    theme: theme.theme,
    name: `${theme.name} ${meta.direction.name} (${packName})`,
    license: `AI 생성 시안(${meta.provider}, ${meta.date}). ${meta.providerLicense}. OWNER 선택 전 후보이며 운영 보드판에는 연결하지 않음`,
    credit: `ART-PIPELINE-1 ${meta.runId} 방향 ${meta.direction.id} 시드 ${meta.seed}${meta.derivedMaps ? " · 맵은 그림에서 자동 계산" : ""}`,
    aspect: Math.round((theme.baseSize[0] / theme.baseSize[1]) * 1000) / 1000,
    images,
    base,
    ...(maps ? { maps: { depth: "depth", roughness: "roughness", emissive: "emissive", interact: "interact", interactDefault: 0 } } : {}),
    ...(sprites.length ? { sprites } : {}),
    ...(actors.length ? { actors } : {}),
    ...(emitters.length ? { emitters } : {}),
    ...(overlays.length ? { overlays } : {}),
    ...(Object.keys(moments).length ? { moments } : {}),
  };
  // JSON drops the undefined overlay refs
  return JSON.parse(JSON.stringify(manifest));
}
