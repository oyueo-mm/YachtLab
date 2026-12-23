import { ArtPackScene, type PackView } from "../play/nextgfx/artpack/scene";
import { attachToTray } from "../play/tray-attach";
import { NextGfx } from "../play/nextgfx/core";
import { probeCaps } from "../play/nextgfx/gl";
import { loadArt } from "../play/nextgfx/art";
import { NEXT_BOARDS } from "../play/nextgfx/scenes";
import { committedPacks, loadCommittedPack } from "../lab/nextgfx/artpack-loader";

/**
 * `?pack=<theme>/<candidate>`: a board art candidate (art-packs/) on the tray of the real game of a comparison page, so it is judged while
 * playing. The game, its dice and its layout are untouched: the pack is one canvas behind the dice, like a live board's effects.
 */
export async function showPack(id: string): Promise<void> {
  const found = committedPacks(id.split("/")[0]).find((p) => p.id === id);
  if (!found || !probeCaps().ok) return;
  const data = await loadCommittedPack(found.manifestPath);
  const views: PackView[] = [{ data, level: 3 }];
  let shown: HTMLElement | null = null;
  const attach = () => {
    const board = document.querySelector<HTMLElement>("section.game-board");
    if (!board || board === shown) return;
    shown = board;
    attachToTray(board, (tray) => {
      const gfx = new NextGfx({ tray, level: 3, quality: "high", scale: 1, art: loadArt, factory: () => { const s = new ArtPackScene(() => NEXT_BOARDS[0].factory()); s.setViews(views); return s; }, onLost: () => undefined });
      board.dataset.pack = id;
      return gfx;
    });
  };
  new MutationObserver(attach).observe(document.getElementById("root")!, { childList: true, subtree: true });
  attach();
}
