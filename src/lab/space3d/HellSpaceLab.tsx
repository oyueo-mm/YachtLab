import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { DiceTable } from "../../dice3d/table";
import type { NextGfx } from "../../play/nextgfx/core";
import { simulateThrow } from "../../dice3d/physics";
import { Composite } from "./base/composite";
import { createCourt } from "./courts";
import { createHeavenTerrace } from "./heaven-terrace";
import { trayDie } from "./tray";

/**
 * SPACE-3D-1: hell and heaven as living spaces under the real dice table.
 * The space is drawn by one WebGL canvas (scene, bloom, dice shadows in a single last pass); the dice stay on their own transparent canvas above it.
 * Admin lab only. Nothing is saved or sent. Frame times are software-GL numbers, not device numbers.
 */
type Preset = "pc" | "big" | "phone";
type Theme = "hell" | "heaven";
type Side = "candidate" | "second" | "live";
const SIDES: Record<Theme, [Side, string][]> = {
  hell: [["candidate", "후보: 용암 위 성채"], ["live", "현재 보드"]],
  heaven: [["candidate", "후보 1: 하늘 신전"], ["second", "후보 2: 누운 문"], ["live", "현재 보드"]],
};
/** What the context-free evaluator said about each picture (formal rounds, 12-23). The choice stays with the OWNER. */
const VERDICT: Record<Theme, Record<Preset, string>> = {
  hell: { pc: "독립 평가 통과", phone: "독립 평가 미통과: 성벽 띠의 형태와 공간", big: "따로 평가하지 않음" },
  heaven: { pc: "독립 평가 미통과: 구름 재질", phone: "독립 평가 미통과: 천사 재질, 시점, 움직임", big: "따로 평가하지 않음" },
};
const PRESETS: Record<Preset, { w: number; h: number; name: string }> = { pc: { w: 960, h: 300, name: "PC 가로" }, big: { w: 879, h: 650, name: "PC 큰 창" }, phone: { w: 360, h: 380, name: "폰 세로" } };
const DICE = [0, 1, 2, 3, 4];
const REST: [number, number][] = [[0.2, 0.3], [0.4, 0.62], [0.62, 0.36], [0.8, 0.7], [0.3, 0.8]];
const ignore = () => undefined;

type StageProps = { preset: Preset; theme: Theme; side: Side; level: 1 | 2 | 3; throws: number; testId: string; onInfo: (text: string) => void };

/** One tray with one board under it. `throws` counts the presses of the roll button. */
function Stage({ preset, theme, side, level, throws, testId, onInfo }: StageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const api = useRef<{ roll: () => void; setLevel: (l: 1 | 2 | 3) => void } | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const P = PRESETS[preset];
    const host = hostRef.current;
    const w = P.w, h = P.h, size = trayDie(w, h), W = w / size, H = h / size;
    host.innerHTML = "";
    host.style.cssText = `position:relative;width:${w}px;height:${h}px;max-width:100%;background:#000;overflow:hidden`;
    if (side === "live") {   // the board that players have now, drawn by its own code at the same size
      let gone = false, gfx: NextGfx | null = null;
      void Promise.all([import("../../play/nextgfx/core"), import("../../play/nextgfx/scenes"), import("../../play/nextgfx/art")]).then(([core, scenes, art]) => {
        const board = scenes.NEXT_BOARDS.find((b) => b.id === `board.${theme}`);
        if (gone || !board) return;
        try { gfx = new core.NextGfx({ tray: host, level, quality: "high", scale: 1, art: art.loadArt, factory: board.factory, onLost: () => undefined }); } catch { onInfo("이 기기에서는 현재 보드를 그릴 수 없습니다."); }
      });
      onInfo("");
      api.current = { setLevel: (l) => gfx?.setLevel(l), roll: () => undefined };
      return () => { gone = true; gfx?.dispose(); host.innerHTML = ""; api.current = null; };
    }
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `width:${w}px;height:${h}px`;
    host.appendChild(canvas);
    let dead = false, raf = 0, rolling = false, lv: 1 | 2 | 3 = level, stopPlay: (() => void) | null = null, table: DiceTable | null = null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);                      // the pictures are baked for two pixels per CSS pixel
    const world = theme === "heaven" && side === "second" ? createHeavenTerrace(preset === "phone" ? "phone" : "pc", w, h, dpr) : createCourt(theme, w, h, dpr);
    const r = new THREE.WebGLRenderer({ canvas, antialias: false });
    r.setPixelRatio(1); r.setSize(w * dpr, h * dpr, false); r.outputColorSpace = THREE.LinearSRGBColorSpace;
    const comp = new Composite(world.floor, true, 4);
    comp.resize(w * dpr, h * dpr, W, H); comp.u.uExp.value = world.exposure; comp.u.uBloomK.value = world.bloom;
    if (theme === "hell") {   // a faint red wash over dice and floor, as the moon and the lava would give
      const g = document.createElement("div");
      g.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:soft-light;background:linear-gradient(to bottom, rgba(255,70,25,0) 0, rgba(255,70,25,0) 25%, rgba(255,70,25,.2) 40%, rgba(255,70,25,.05) 100%)";
      host.appendChild(g);
    }
    let energy = 0;
    let t = 3.2, last = performance.now(), frames = 0, acc = 0, worst = 0, tick0 = last;

    const syncDice = () => {
      if (!table) return;
      DICE.forEach((id, i) => { const p = table!.pose(id); if (p) comp.setDie(i, p.x, p.z, Math.max(0, p.y - 0.5), theme === "hell" ? 0.12 : 0, p.quat); });
    };
    const frame = (now: number) => {
      if (dead) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      energy = Math.max(0, energy - dt * 0.8);
      world.prepare(r, lv >= 2 ? t : 3.2, lv >= 2 ? dt : 0, lv, lv >= 3 ? energy : 0);
      syncDice();
      comp.render(r, world.scene, world.camera);
      frames++; acc += dt * 1000; worst = Math.max(worst, dt * 1000);
      if (now - tick0 > 2000) { onInfo(`평균 ${(acc / frames).toFixed(1)}ms, 최악 ${worst.toFixed(0)}ms (소프트웨어 렌더)`); frames = 0; acc = 0; worst = 0; tick0 = now; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    void import("../../dice3d/table").then(({ DiceTable: Table }) => {
      if (dead) return;
      const tb = new Table(host, "3d-high", { floorShadow: false });
      tb.canvas.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%";
      tb.layout(w, h, size);
      const poses = new Map();
      REST.forEach(([x, z], i) => { const a = i * 1.1; poses.set(i, { x: x * W, y: 0.5, z: z * H, quat: [0, Math.sin(a / 2), 0, Math.cos(a / 2)] }); });
      tb.setPoses(poses);
      table = tb;
    });

    api.current = {
      setLevel: (l) => { lv = l; },
      roll: () => {
        if (!table || rolling) return;
        rolling = true;
        const starts: Record<number, { x: number; z: number }> = {};
        DICE.forEach((id) => { const p = table!.pose(id); if (p) starts[id] = { x: p.x, z: p.z }; });
        const res = simulateThrow({ width: W, height: H, direction: 1, seed: (Math.random() * 1e9) | 0, dice: DICE.map((id) => ({ id, value: 1 + ((Math.random() * 6) | 0), held: false, x: starts[id]?.x ?? 1, z: starts[id]?.z ?? 1 })), starts });
        stopPlay = table.play(res, {
          onImpact: (i) => { if (i.kind !== "wall") energy = Math.min(1, energy + 0.35); },
          onDone: () => { rolling = false; },
        });
      },
    };
    return () => { dead = true; cancelAnimationFrame(raf); stopPlay?.(); table?.dispose(); comp.dispose(); world.dispose(); r.dispose(); host.innerHTML = ""; api.current = null; };
    // level changes are applied through the handle, not by rebuilding the space
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, theme, side]);

  useEffect(() => { api.current?.setLevel(level); }, [level]);
  useEffect(() => { if (throws) api.current?.roll(); }, [throws]);
  return <div ref={hostRef} data-testid={testId} />;
}

export default function HellSpaceLab() {
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<Preset>("pc");
  const [theme, setTheme] = useState<Theme>("hell");
  const [side, setSide] = useState<Side>("candidate");
  const [level, setLevel] = useState<1 | 2 | 3>(2);
  const [pair, setPair] = useState(false);
  const [throws, setThrows] = useState(0);
  const [info, setInfo] = useState("");
  const note = side === "candidate" ? `${VERDICT[theme][preset]} · 실기기 성능 미측정` : side === "second" ? "제작 중 · 실기기 성능 미측정" : "";
  const stage = { preset, theme, level };

  return (
    <section className="space3d-lab" data-testid="space3d-lab" style={{ margin: "16px 0", padding: 12, border: "1px solid #333", borderRadius: 8 }}>
      <h3 style={{ margin: "0 0 8px" }}>실시간 3D 공간 · 지옥과 천국 (후보)</h3>
      <div className="row chips" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <button type="button" data-testid="s3d-toggle" onClick={() => setOpen((v) => !v)}>{open ? "끄기" : "켜기"}</button>
        {open && (["hell", "heaven"] as Theme[]).map((v) => <button key={v} type="button" data-testid={`s3d-theme-${v}`} aria-pressed={theme === v} onClick={() => { setTheme(v); setSide("candidate"); }}>{v === "hell" ? "지옥" : "천국"}</button>)}
        {open && SIDES[theme].map(([v, name]) => <button key={v} type="button" data-testid={`s3d-side-${v}`} aria-pressed={side === v} onClick={() => setSide(v)}>{name}</button>)}
        {open && side !== "live" && <button type="button" data-testid="s3d-pair" aria-pressed={pair} onClick={() => setPair((v) => !v)}>현재 보드와 나란히</button>}
        {open && (Object.keys(PRESETS) as Preset[]).map((p) => <button key={p} type="button" aria-pressed={preset === p} onClick={() => setPreset(p)}>{PRESETS[p].name}</button>)}
        {open && ([1, 2, 3] as const).map((l) => <button key={l} type="button" data-testid={`s3d-lv-${l}`} aria-pressed={level === l} onClick={() => setLevel(l)}>Lv.{l}</button>)}
        {open && side !== "live" && <button type="button" data-testid="s3d-roll" onClick={() => setThrows((n) => n + 1)}>굴리기</button>}
        {open && <span style={{ opacity: 0.7, alignSelf: "center" }}>{info}</span>}
      </div>
      {open && note && <p data-testid="s3d-note" style={{ margin: "0 0 8px" }}>{note}</p>}
      {open && <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <Stage {...stage} side={side} throws={throws} testId="s3d-host" onInfo={setInfo} />
        {pair && side !== "live" && <Stage {...stage} side="live" throws={0} testId="s3d-host-live" onInfo={ignore} />}
      </div>}
    </section>
  );
}
