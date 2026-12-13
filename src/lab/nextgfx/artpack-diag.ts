import { loadArt } from "../../play/nextgfx/art";
import type { ArtPackData, PackImage } from "../../play/nextgfx/artpack/data";
import { ART_PACK_FORMAT, parseManifest, type ArtPackManifest } from "../../play/nextgfx/artpack/manifest";
import { nextKey, packMaps } from "./artpack-loader";

/**
 * ART-RESET-1: the lab's built-in packs. None of them is a design. The "진단용 시험 그림" packs are a test chart: a plain grid with a safe zone, grey
 * bodies for the sprites, a few lit and glowing marks, drawn only so that every part of the pipeline (base, maps, sprites, particles, overlays, lights,
 * Lv.1~3) can be seen working before any real art exists. The legacy packs wrap the floors the game already ships, for comparison.
 */
export type ThemeKey = "deep_sea" | "sakura" | "marble" | "sea" | "volcano" | "arcade" | "ink_landscape" | "bronze" | "silver" | "dessert_cafe" | "forest" | "meadow" | "flower_field";
export const THEMES: { key: ThemeKey; name: string; board: string; legacy: string | null; tint: [number, number, number]; note: string }[] = [
  { key: "deep_sea", name: "심해", board: "board.deep_sea", legacy: "deep", tint: [38, 70, 96], note: "물·빛·떠다니는 입자: 해류에 흔들리는 오브젝트, 물결 굴절, 발광 생물" },
  { key: "sakura", name: "벚꽃", board: "board.sakura", legacy: "sakura", tint: [120, 84, 100], note: "나뭇가지·꽃잎: 바람에 흔들리는 가지, 떨어지는 꽃잎, 주사위에 흩날림" },
  { key: "marble", name: "대리석", board: "board.marble", legacy: null, tint: [128, 128, 134], note: "단단한 재질: 정적인 석재, 빛 반사와 결, 거의 움직이지 않는 오브젝트" },
  // ART-PIPELINE-1: themes the art production center makes (art-pipeline/themes/<key>.json). The pictures come from committed packs only.
  { key: "sea", name: "바다", board: "board.ocean", legacy: null, tint: [60, 120, 150], note: "밝은 물·모래·조개: 물결에 흔들리는 해초, 거품, 빛 일렁임" },
  { key: "volcano", name: "화산", board: "board.volcano", legacy: null, tint: [120, 60, 40], note: "용암·현무암: 갈라진 틈의 열기, 튀는 불씨, 연기" },
  { key: "arcade", name: "아케이드", board: "board.arcade_screen", legacy: null, tint: [80, 60, 130], note: "화면·네온: 깜빡이는 픽셀 소품, 스캔라인, 점수 효과" },
  { key: "ink_landscape", name: "수묵 산수", board: "board.ink_landscape", legacy: "ink", tint: [110, 110, 104], note: "먹·여백: 안개에 잠긴 산, 흔들리는 대나무, 번지는 먹물" },
  { key: "bronze", name: "브론즈", board: "board.bronze_plate", legacy: null, tint: [130, 92, 60], note: "금속 재질: 청동 판, 빛 반사, 거의 움직이지 않는 장식" },
  { key: "silver", name: "실버", board: "board.silver_plate", legacy: null, tint: [150, 154, 162], note: "금속 재질: 은판, 차가운 반사, 거의 움직이지 않는 장식" },
  { key: "dessert_cafe", name: "디저트 카페", board: "board.cafe", legacy: null, tint: [150, 110, 80], note: "따뜻한 소품: 김, 크림, 흩날리는 부스러기" },
  { key: "forest", name: "숲", board: "board.forest", legacy: null, tint: [50, 90, 56], note: "이끼·나뭇잎: 바람에 흔들리는 잎, 반딧불, 빛 줄기" },
  { key: "meadow", name: "초원", board: "board.meadow", legacy: null, tint: [96, 140, 70], note: "풀·들꽃: 바람에 눕는 풀, 날아다니는 나비, 햇빛" },
  { key: "flower_field", name: "꽃밭", board: "board.flower_field", legacy: null, tint: [150, 110, 140], note: "꽃·꽃잎: 흔들리는 꽃, 꽃가루, 날리는 꽃잎" },
];

const canvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const asImage = (c: HTMLCanvasElement): PackImage => ({ w: c.width, h: c.height, src: c });

function chartBase(tint: [number, number, number]): HTMLCanvasElement {
  const W = 1280, H = 800, c = canvas(W, H), g = c.getContext("2d")!;
  const lg = g.createLinearGradient(0, 0, 0, H);
  lg.addColorStop(0, `rgb(${tint.map((v) => Math.round(v * 1.25)).join(",")})`);
  lg.addColorStop(1, `rgb(${tint.map((v) => Math.round(v * 0.8)).join(",")})`);
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(255,255,255,.14)"; g.lineWidth = 1;
  for (let i = 1; i < 10; i++) { g.beginPath(); g.moveTo((W * i) / 10, 0); g.lineTo((W * i) / 10, H); g.moveTo(0, (H * i) / 10); g.lineTo(W, (H * i) / 10); g.stroke(); }
  g.setLineDash([10, 8]); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2;
  g.strokeRect(W * 0.1, H * 0.1, W * 0.8, H * 0.8);
  g.setLineDash([]);
  g.fillStyle = "rgba(255,255,255,.7)"; g.font = "600 22px sans-serif"; g.textAlign = "center";
  g.fillText("진단용 시험 그림 — 디자인이 아니에요", W / 2, H * 0.1 - 14);
  g.font = "16px sans-serif"; g.fillStyle = "rgba(255,255,255,.55)";
  g.fillText("점선 안쪽이 모든 화면 비율에서 보이는 안전 영역", W / 2, H * 0.9 + 28);
  return c;
}
function chartDepth(): HTMLCanvasElement {
  const W = 640, H = 400, c = canvas(W, H), g = c.getContext("2d")!;
  g.fillStyle = "#808080"; g.fillRect(0, 0, W, H);
  for (const [x, y, r, v] of [[0.3, 0.45, 0.2, 235], [0.68, 0.55, 0.16, 40], [0.5, 0.25, 0.12, 220]] as const) {
    const rg = g.createRadialGradient(W * x, H * y, 0, W * x, H * y, W * r);
    rg.addColorStop(0, `rgba(${v},${v},${v},1)`); rg.addColorStop(1, "rgba(128,128,128,0)");
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
  }
  return c;
}
function chartEmissive(): HTMLCanvasElement {
  const W = 640, H = 400, c = canvas(W, H), g = c.getContext("2d")!;
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  for (const [x, y, r] of [[0.24, 0.3, 0.05], [0.78, 0.7, 0.07], [0.52, 0.52, 0.035]] as const) {
    const rg = g.createRadialGradient(W * x, H * y, 0, W * x, H * y, W * r);
    rg.addColorStop(0, "#fff"); rg.addColorStop(1, "#000");
    g.fillStyle = rg; g.beginPath(); g.arc(W * x, H * y, W * r, 0, 7); g.fill();
  }
  return c;
}
function chartInteract(): HTMLCanvasElement {
  const W = 640, H = 400, c = canvas(W, H), g = c.getContext("2d")!;
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  const rg = g.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, H * 0.52);
  rg.addColorStop(0, "#fff"); rg.addColorStop(0.7, "#fff"); rg.addColorStop(1, "#000");
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  return c;
}
function stalkSprite(): HTMLCanvasElement {
  const W = 128, H = 256, c = canvas(W, H), g = c.getContext("2d")!;
  g.fillStyle = "#c9ced6"; g.strokeStyle = "#4a5160"; g.lineWidth = 4;
  g.beginPath(); g.roundRect(W / 2 - 8, 70, 16, H - 80, 8); g.fill(); g.stroke();
  g.beginPath(); g.arc(W / 2, 56, 38, 0, 7); g.fill(); g.stroke();
  g.fillStyle = "#4a5160"; g.font = "700 20px sans-serif"; g.textAlign = "center"; g.fillText("S", W / 2, 63);
  return c;
}
function stalkGlow(): HTMLCanvasElement {
  const W = 128, H = 256, c = canvas(W, H), g = c.getContext("2d")!;
  const rg = g.createRadialGradient(W / 2, 56, 0, W / 2, 56, 34);
  rg.addColorStop(0, "rgba(255,230,160,1)"); rg.addColorStop(1, "rgba(255,230,160,0)");
  g.fillStyle = rg; g.beginPath(); g.arc(W / 2, 56, 34, 0, 7); g.fill();
  return c;
}
function dotSprite(color: string): HTMLCanvasElement {
  const c = canvas(64, 64), g = c.getContext("2d")!;
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  rg.addColorStop(0, color); rg.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = rg; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill();
  return c;
}
function raysOverlay(): HTMLCanvasElement {
  const W = 512, H = 320, c = canvas(W, H), g = c.getContext("2d")!;
  g.clearRect(0, 0, W, H);
  for (let i = 0; i < 5; i++) {
    const x = 40 + i * 110;
    const lg = g.createLinearGradient(x, 0, x - 80, H);
    lg.addColorStop(0, "rgba(255,255,255,.55)"); lg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = lg; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 36, 0); g.lineTo(x - 44, H); g.lineTo(x - 80, H); g.fill();
  }
  return c;
}
function vignetteOverlay(): HTMLCanvasElement {
  const W = 256, H = 160, c = canvas(W, H), g = c.getContext("2d")!;
  const rg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.62);
  rg.addColorStop(0, "rgba(255,255,255,1)"); rg.addColorStop(1, "rgba(90,90,100,1)");
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  return c;
}

/** A four-frame sheet of a plain grey fish-like body whose tail beats (a test chart for sprite sheets, not a creature design). */
function creatureSheet(): HTMLCanvasElement {
  const FW = 128, FH = 64, c = canvas(FW * 4, FH), g = c.getContext("2d")!;
  for (let f = 0; f < 4; f++) {
    const ox = f * FW, sw = Math.sin((f / 4) * Math.PI * 2) * 10;
    g.fillStyle = "#d5dae2"; g.strokeStyle = "#4a5160"; g.lineWidth = 3;
    g.beginPath(); g.ellipse(ox + 70, 32, 40, 17, 0, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(ox + 32, 32); g.lineTo(ox + 8, 32 - 16 + sw); g.lineTo(ox + 8, 32 + 16 + sw); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#4a5160"; g.beginPath(); g.arc(ox + 96, 27, 3.5, 0, 7); g.fill();
  }
  return c;
}
function bigCreature(): HTMLCanvasElement {
  const W = 320, H = 110, c = canvas(W, H), g = c.getContext("2d")!;
  g.fillStyle = "#aab2bf"; g.strokeStyle = "#3b4150"; g.lineWidth = 4;
  g.beginPath(); g.ellipse(190, 56, 118, 38, 0, 0, 7); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(80, 56); g.lineTo(18, 14); g.lineTo(30, 56); g.lineTo(18, 98); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#3b4150"; g.beginPath(); g.arc(262, 46, 5, 0, 7); g.fill();
  return c;
}
/** A flow map: a horizontal band flows to the right, the rest stands still (R, G = direction with 128 = still, B = strength). */
function flowChart(): HTMLCanvasElement {
  const W = 320, H = 200, c = canvas(W, H), g = c.getContext("2d")!;
  g.fillStyle = "rgb(128,128,0)"; g.fillRect(0, 0, W, H);
  const lg = g.createLinearGradient(0, H * 0.52, 0, H * 0.82);
  lg.addColorStop(0, "rgb(224,128,0)"); lg.addColorStop(0.3, "rgb(224,128,255)"); lg.addColorStop(0.7, "rgb(224,128,255)"); lg.addColorStop(1, "rgb(224,128,0)");
  g.fillStyle = lg; g.fillRect(0, H * 0.52, W, H * 0.3);
  return c;
}

/** Strength of the test pack's effects: A is subtle (what a finished pack would mostly do), B is exaggerated so the difference is visible. */
export type Variant = "A" | "B";

/** Hard materials: nearly motionless test objects and no refraction. */
const STILL = new Set<ThemeKey>(["marble", "bronze", "silver"]);

export function makeDiagnosticPack(theme: ThemeKey, variant: Variant): ArtPackData {
  const t = THEMES.find((x) => x.key === theme)!;
  const strong = variant === "B";
  const images: Record<string, string> = { base: "base.png", stalk: "sprite-stalk.png", glow: "sprite-stalk-glow.png", dot: "particle-dot.png", warm: "particle-warm.png", rays: "overlay-rays.png", vig: "overlay-vignette.png", fish: "actor-fish-sheet.png", big: "actor-big.png", flow: "map-flow.png" };
  const sprites = [0.22, 0.5, 0.78].map((x, i) => ({
    id: `stalk${i}`, image: "stalk", emissive: "glow", x, y: 0.62 + (i % 2) * 0.08, w: 0.07, z: i,
    sway: { amp: STILL.has(theme) ? 0.4 : strong ? 7 : 3, speed: 1.1 + i * 0.3, phase: i * 2 },
    // the third stalk bends like a plant instead of tilting (Lv.2+); the middle one only exists from Lv.3 (minLevel sample)
    ...(i === 2 ? { bend: { amp: strong ? 0.5 : 0.25, speed: 1.3, phase: 1 } } : {}),
    ...(i === 1 ? { minLevel: 3 as const } : {}),
    react: { push: strong ? 0.12 : 0.06, radius: 0.2, tilt: 3 },
    shadow: { dx: 0.18, dy: -0.12, blur: 2.5, opacity: 0.4 }, glow: { gain: 0.9, pulse: 0.3 },
  }));
  const fall = theme === "sakura" ? "fall" : theme === "deep_sea" ? "rise" : "twinkle";
  const raw: ArtPackManifest = {
    format: ART_PACK_FORMAT, id: `${theme}.diag-${variant.toLowerCase()}`, theme, name: `진단용 시험 ${variant}`, license: "진단용 도형(저장소에서 코드로 그림, 저작권 문제 없음)", credit: "ART-RESET-1 test chart", images, base: "base",
    maps: { depth: "depth", emissive: "emissive", interact: "interact", interactDefault: 0, flow: "flow" },
    flow: { strength: strong ? 0.08 : 0.04, cycle: 6 },
    refraction: STILL.has(theme) ? undefined : { amplitude: strong ? 0.012 : 0.005, speed: 0.4, scale: 7 },
    fog: { color: [t.tint[0] / 255, t.tint[1] / 255, t.tint[2] / 255], amount: 0.5 },
    actors: [
      { id: "school", image: "fish", sheet: { cols: 4, rows: 1, frames: 4, fps: 9 }, size: 0.06, every: strong ? [3, 6] : [7, 12], delay: 1, maxConcurrent: 2, group: { count: [3, 6], spread: 0.04, gap: 0.05 }, path: { from: "any", curve: 0.7 }, speed: [0.05, 0.09], speedVar: 0.5, depth: [0.25, 1], avoid: { radius: 0.3, strength: 1.6 } },
      { id: "giant", image: "big", size: 0.26, minLevel: 3 as const, every: strong ? [12, 20] : [25, 40], delay: 4, path: { from: "left", curve: 0.35 }, speed: [0.022, 0.034], depth: [0.2, 0.5], opacityByDepth: [0.5, 0.8] },
    ],
    moments: { yacht: { duration: 4, glow: 1.4, flow: 2.5, spawn: ["giant"], overlay: "shafts" }, win: { duration: 5, glow: 1.0, spawn: ["school"] }, straight: { duration: 3, flow: 2, spawn: ["school"] }, keep: { duration: 1.6, glow: 0.5 } },
    lighting: { strength: strong ? 0.9 : 0.55, key: { angle: 135, height: 0.7, intensity: 0.55, drift: strong ? 0.6 : 0.25 }, ambient: 0.5, specular: strong ? 0.8 : 0.3, emissive: 1, points: [{ x: 0.5, y: 0.35, radius: 0.5, color: [1, 0.9, 0.7], intensity: strong ? 0.6 : 0.3, flicker: 0.25 }] },
    sprites,
    emitters: [
      { id: "flow", image: "dot", kind: fall, count: strong ? 40 : 18, size: 0.018, speed: 0.1, area: [0.05, 0.05, 0.95, 0.95], sway: 0.03, wind: 0.04, spin: 1, opacity: 0.85 },
      { id: "shine", image: "warm", kind: "drift", count: strong ? 16 : 7, size: 0.03, speed: 0.4, area: [0.1, 0.2, 0.9, 0.8], blend: "add", opacity: 0.7 },
      { id: "burst", image: "warm", kind: "burst", count: 40, size: 0.02, speed: 1, blend: "add", opacity: 0.9, spin: 1 },
    ],
    overlays: [
      { id: "shafts", image: "rays", blend: "add", opacity: strong ? 0.5 : 0.22, scroll: [0.01, 0], sway: { x: 0.01, y: 0, speed: 0.6 } },
      { image: "vig", blend: "multiply", opacity: 0.5 },
    ],
    reactions: { ripple: { amplitude: STILL.has(theme) ? 0.004 : strong ? 0.03 : 0.012, speed: 0.5, wavelength: 0.1, decay: 1.5 }, glow: strong ? 1.6 : 0.8 },
  };
  const { manifest } = parseManifest(raw);
  const m = manifest ?? raw;
  const imgs = new Map<string, PackImage>([
    ["base", asImage(chartBase(t.tint))], ["stalk", asImage(stalkSprite())], ["glow", asImage(stalkGlow())],
    ["dot", asImage(dotSprite("rgba(255,255,255,1)"))], ["warm", asImage(dotSprite("rgba(255,215,140,1)"))],
    ["rays", asImage(raysOverlay())], ["vig", asImage(vignetteOverlay())],
    ["fish", asImage(creatureSheet())], ["big", asImage(bigCreature())], ["flow", asImage(flowChart())],
  ]);
  const maps = packMaps({ depth: asImage(chartDepth()), emissive: asImage(chartEmissive()), interact: asImage(chartInteract()) }, 0);
  return { manifest: m, images: imgs, maps, issues: [], key: nextKey(m.id) };
}

/** The floor the game already ships for the theme, as a one-picture pack (null for a theme that has no painted floor). */
export async function makeLegacyPack(theme: ThemeKey): Promise<ArtPackData | null> {
  const t = THEMES.find((x) => x.key === theme)!;
  if (!t.legacy) return null;
  const c = await loadArt(t.legacy);
  if (!c) return null;
  const manifest: ArtPackManifest = { format: ART_PACK_FORMAT, id: `${theme}.legacy`, theme, name: "기존 그림(참고)", license: "저장소에 이미 있는 보드판 그림(BOARD-ART-1)", credit: "BOARD-ART-1", images: { base: "base.png" }, base: "base" };
  return { manifest, images: new Map([["base", asImage(c)]]), maps: null, issues: [], key: nextKey(manifest.id) };
}

/** The manifest of a new pack, to copy and fill in (the lab's "manifest 견본 복사"). */
export const MANIFEST_TEMPLATE = {
  format: ART_PACK_FORMAT, id: "deep_sea.my-pack", theme: "deep_sea", name: "내 팩 이름", license: "사용한 도구·약관·제작일을 적어 주세요", credit: "",
  images: { base: "base.png", depth: "depth.png", emissive: "emissive.png", interact: "interact.png", coral: "sprite-coral.png" },
  base: "base",
  maps: { depth: "depth", emissive: "emissive", interact: "interact", interactDefault: 0 },
  lighting: { strength: 0.5, key: { angle: 135, height: 0.8, intensity: 0.45, drift: 0.2 }, ambient: 0.55, specular: 0.25, emissive: 1, points: [] },
  sprites: [{ id: "coral1", image: "coral", x: 0.3, y: 0.7, w: 0.12, sway: { amp: 3, speed: 1.1 }, react: { push: 0.06, radius: 0.18, tilt: 3 }, shadow: { dx: 0.12, dy: -0.08, blur: 2, opacity: 0.35 } }],
  emitters: [],
  overlays: [],
  reactions: { ripple: { amplitude: 0.012, speed: 0.5, wavelength: 0.09, decay: 1.6 }, glow: 0.8 },
};
