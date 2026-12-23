import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { DiceTable } from "../../dice3d/table";
import { simulateThrow } from "../../dice3d/physics";
import { Composite } from "./base/composite";
import { HellWorld } from "./hell-world";
import { createHellCurved } from "./hell-curved";

/**
 * SPACE-3D-1: the hell zone as a real-time three.js space under the real dice table.
 * The space is drawn by one WebGL canvas (scene, bloom, glass floor in a single last pass); the dice stay on their own transparent canvas above it.
 * Admin lab only. Nothing is saved or sent. Frame times are software-GL numbers, not device numbers.
 */
type Preset = "pc" | "phone";
type Variant = "r15" | "curved";
const PRESETS: Record<Preset, { w: number; h: number }> = { pc: { w: 960, h: 300 }, phone: { w: 360, h: 380 } };
const DICE = [0, 1, 2, 3, 4];
const REST: [number, number][] = [[0.2, 0.3], [0.4, 0.62], [0.62, 0.36], [0.8, 0.7], [0.3, 0.8]];

export default function HellSpaceLab() {
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<Preset>("pc");
  const [variant, setVariant] = useState<Variant>("curved");
  const [level, setLevel] = useState<1 | 2 | 3>(2);
  const [info, setInfo] = useState("");
  const hostRef = useRef<HTMLDivElement>(null);
  const api = useRef<{ roll: () => void; setLevel: (l: 1 | 2 | 3) => void } | null>(null);

  useEffect(() => {
    if (!open || !hostRef.current) return;
    const P = PRESETS[preset];
    const host = hostRef.current;
    const w = P.w, h = P.h, size = Math.floor(Math.min(112, w / 6.2, h / 3.9)), W = w / size, H = h / size;
    host.innerHTML = "";
    host.style.cssText = `position:relative;width:${w}px;height:${h}px;max-width:100%;background:#000;overflow:hidden`;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `width:${w}px;height:${h}px`;
    host.appendChild(canvas);
    let dead = false, raf = 0, rolling = false, lv: 1 | 2 | 3 = level, stopPlay: (() => void) | null = null, table: DiceTable | null = null;
    const curved = variant === "curved" ? createHellCurved(preset) : null;     // the curved floor is baked for these two layouts at pixel ratio 1
    const dpr = curved ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
    const r = new THREE.WebGLRenderer({ canvas, antialias: false });
    r.setPixelRatio(1); r.setSize(w * dpr, h * dpr, false); r.outputColorSpace = THREE.LinearSRGBColorSpace;
    const world = curved ? null : new HellWorld();
    world?.frame(w / h, dpr);
    const comp = new Composite(curved ? curved.floor : world!.floor, true, 4);
    comp.resize(w * dpr, h * dpr, W, H); comp.u.uExp.value = curved ? curved.exposure : world!.exposure; comp.u.uBloomK.value = curved ? curved.bloom : 0.6;
    if (curved) {   // a faint red wash over dice and floor, as the moon and the lava would give
      const g = document.createElement("div");
      g.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:soft-light;background:linear-gradient(to bottom, rgba(255,70,25,0) 0, rgba(255,70,25,0) 25%, rgba(255,70,25,.2) 40%, rgba(255,70,25,.05) 100%)";
      host.appendChild(g);
    }
    let energy = 0;
    let t = 3.2, last = performance.now(), frames = 0, acc = 0, worst = 0, tick0 = last;

    const syncDice = () => {
      if (!table) return;
      DICE.forEach((id, i) => { const p = table!.pose(id); if (p) comp.u.uDice.value[i].set(p.x, p.z, Math.max(0, p.y - 0.5), 0.12); });
    };
    const frame = (now: number) => {
      if (dead) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      energy = Math.max(0, energy - dt * 0.8);
      if (curved) curved.prepare(r, lv >= 2 ? t : 3.2, lv >= 2 ? dt : 0, lv, lv >= 3 ? energy : 0); else world!.update(lv >= 2 ? t : 3.2, lv >= 3 ? energy : 0, 0);
      syncDice();
      comp.render(r, curved ? curved.scene : world!.scene, curved ? curved.camera : world!.camera);
      frames++; acc += dt * 1000; worst = Math.max(worst, dt * 1000);
      if (now - tick0 > 2000) { setInfo(`평균 ${(acc / frames).toFixed(1)}ms, 최악 ${worst.toFixed(0)}ms (소프트웨어 렌더)`); frames = 0; acc = 0; worst = 0; tick0 = now; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    void import("../../dice3d/table").then(({ DiceTable: Table }) => {
      if (dead) return;
      const tb = new Table(host, "3d-high");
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
    return () => { dead = true; cancelAnimationFrame(raf); stopPlay?.(); table?.dispose(); comp.dispose(); world?.dispose(); curved?.dispose(); r.dispose(); host.innerHTML = ""; api.current = null; };
    // level changes are applied through the handle, not by rebuilding the space
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preset, variant]);

  useEffect(() => { api.current?.setLevel(level); }, [level]);
  const roll = useCallback(() => api.current?.roll(), []);

  return (
    <section className="space3d-lab" data-testid="space3d-lab" style={{ margin: "16px 0", padding: 12, border: "1px solid #333", borderRadius: 8 }}>
      <h3 style={{ margin: "0 0 8px" }}>실시간 3D 공간 · 지옥 A (시제품)</h3>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <button type="button" data-testid="s3d-toggle" onClick={() => setOpen((v) => !v)}>{open ? "끄기" : "켜기"}</button>
        {open && (["pc", "phone"] as Preset[]).map((p) => <button key={p} type="button" aria-pressed={preset === p} onClick={() => setPreset(p)}>{p === "pc" ? "PC 가로" : "폰 세로"}</button>)}
        {open && (["curved", "r15"] as Variant[]).map((v) => <button key={v} type="button" data-testid={`s3d-var-${v}`} aria-pressed={variant === v} onClick={() => setVariant(v)}>{v === "curved" ? "휘는 바닥 (다듬는 중 후보)" : "원안 15회차"}</button>)}
        {open && ([1, 2, 3] as const).map((l) => <button key={l} type="button" data-testid={`s3d-lv-${l}`} aria-pressed={level === l} onClick={() => setLevel(l)}>Lv.{l}</button>)}
        {open && <button type="button" data-testid="s3d-roll" onClick={roll}>굴리기</button>}
        {open && <span style={{ opacity: 0.7, alignSelf: "center" }}>{info}</span>}
      </div>
      <div ref={hostRef} data-testid="s3d-host" />
    </section>
  );
}
