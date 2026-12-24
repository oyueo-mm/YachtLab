import type { NextScene, Rt } from "../../play/nextgfx/core";
import type { NextBoard } from "../../play/nextgfx/scenes";
import { ArtPackScene } from "../../play/nextgfx/artpack/scene";
import type { ArtPackData } from "../../play/nextgfx/artpack/data";
import { momentVariant, onMomentVariant } from "../../play/nextgfx/variants";
import { committedPacks, loadCommittedPack } from "./artpack-loader";

/**
 * CELESTIAL-INFERNAL-7 (r6): the heaven and hell boards as finished pictures (AI-drawn scenes, art-packs/heaven and art-packs/hell) brought to life by the
 * art-pack engine: light, mist, embers, lava flow, feathers, ripples under the dice. Lab only (like the other proposals): not in NEXT_BOARDS, no rollout,
 * no catalogue entry, nothing a game screen reads. The lab's variant row picks the picture (variant 0 is the first).
 */
const PACKS: Record<string, string[]> = {
  "board.heaven.r6": ["heaven/r6-A0", "heaven/r6-A2", "heaven/r6-C0"],
  "board.hell.r6": ["hell/r6-A1", "hell/r6-A3", "hell/r6-B1", "hell/r6-C1"],
};

class PackBoard implements NextScene {
  private art = new ArtPackScene();
  private rt: Rt | null = null;
  private shown = "";
  private cache = new Map<string, ArtPackData>();
  private pending = new Set<string>();
  private off: (() => void) | null = null;
  private dead = false;
  constructor(readonly id: string) {}

  init(rt: Rt) {
    this.rt = rt;
    this.art.init(rt);
    this.off = onMomentVariant((id) => { if (id === this.id) this.sync(); });
    this.sync();
  }
  private sync() {
    const rt = this.rt;
    if (!rt || this.dead) return;
    const list = PACKS[this.id];
    const pack = list[Math.min(momentVariant(this.id), list.length - 1)];
    const key = `${pack}@${rt.level}`;
    if (key === this.shown) return;
    const data = this.cache.get(pack);
    if (data) { this.shown = key; this.art.setViews([{ data, level: rt.level }]); return; }
    if (this.pending.has(pack)) return;
    const found = committedPacks(pack.split("/")[0]).find((p) => p.id === pack);
    if (!found) return;
    this.pending.add(pack);
    void loadCommittedPack(found.manifestPath).then((d) => { this.cache.set(pack, d); this.pending.delete(pack); this.sync(); }).catch(() => this.pending.delete(pack));
  }
  resize(rt: Rt) { this.art.resize(rt); }
  update(rt: Rt, dt: number, n: number) { this.sync(); this.art.update(rt, dt, n); }
  draw(rt: Rt) { this.art.draw(rt); }
  dispose() { this.dead = true; this.off?.(); this.art.dispose(); }
}

export const CELESTIAL_PACK_BOARDS: NextBoard[] = Object.keys(PACKS).map((id) => ({ id, factory: () => new PackBoard(id) }));
export const CELESTIAL_PACK_VARIANTS: Record<string, number[]> = Object.fromEntries(Object.entries(PACKS).map(([id, l]) => [id, l.map((_, i) => i)]));
