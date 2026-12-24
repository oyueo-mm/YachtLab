import * as THREE from "three";
import type { DiceTable } from "../../dice3d/table";
import { onFx } from "../../fx-bus";
import { Composite } from "./base/composite";
import { createCourt } from "./courts";

/** The heaven candidate that was not chosen, as it was shown to the OWNER: three.js, one canvas under the dice. Lab only. */
export function mountTemple(host: HTMLElement, w: number, h: number, dpr: number, level: 1 | 2 | 3, table: () => DiceTable | null) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px`;
  host.prepend(canvas);
  const world = createCourt(w, h, dpr), r = new THREE.WebGLRenderer({ canvas, antialias: false }), comp = new Composite(world.floor, true, 4);
  r.setPixelRatio(1); r.setSize(w * dpr, h * dpr, false); r.outputColorSpace = THREE.LinearSRGBColorSpace;
  comp.resize(w * dpr, h * dpr, world.W, world.H); comp.u.uExp.value = world.exposure; comp.u.uBloomK.value = world.bloom;
  let raf = 0, lv = level, energy = 0, t = 3.2, last = performance.now();
  const off = onFx((e) => { if (e.type === "impact" || e.type === "land") energy = Math.min(1, energy + 0.35); });
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; energy = Math.max(0, energy - dt * 0.8);
    world.prepare(r, lv >= 2 ? t : 3.2, lv >= 2 ? dt : 0, lv, energy);
    for (let i = 0; i < 5; i++) { const p = table()?.pose(i); if (p) comp.setDie(i, p.x, p.z, Math.max(0, p.y - 0.5), 0, p.quat); }
    comp.render(r, world.scene, world.camera);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return { setLevel(l: 1 | 2 | 3) { lv = l; }, dispose() { cancelAnimationFrame(raf); off(); comp.dispose(); world.dispose(); r.dispose(); canvas.remove(); } };
}
