import type { Rt } from "../../core";
import type { Prog } from "../../gl";
import { SimScene, type Gather } from "../sim";
import { momentVariant, onMomentVariant } from "../../variants";
import { affinity, onAffinity } from "./affinity";

/**
 * The common shell of the heaven and hell prototype scenes (CELESTIAL-INFERNAL-1): a SimScene that also binds the lab-only dice affinity (`uAff`) and redraws
 * its still frame (Lv.1 draws only on change) when the lab switches the design direction (`uVar`) or the affinity.
 */
class CelScene extends SimScene {
  private unsub: (() => void)[] = [];
  init(rt: Rt) {
    super.init(rt);
    this.unsub = [onMomentVariant((id) => { if (id === this.id) rt.invalidate(); }), onAffinity(() => rt.invalidate())];
  }
  protected bindExtra(p: Prog) { p.f("uAff", affinity.get()); }
  dispose() { this.unsub.forEach((f) => f()); this.unsub = []; super.dispose(); }
}
export const celScene = (id: string, update: string, draw: string, gather: Gather, gridScale = 1) => new CelScene(id, update, draw, gather, gridScale);
export { momentVariant };
