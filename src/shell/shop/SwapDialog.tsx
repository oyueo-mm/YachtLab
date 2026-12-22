import { useContext, useEffect, useRef } from "react";
import { ActivityVisible } from "../activity-visible";
import { EmoteFace } from "../../play/EmoteGlyph";
import { tr } from "../../i18n/tm";

export type SwapEntry = { id: string; text: string; name: string; kind: "emote" | "chat" };

/**
 * INVENTORY-SWAP-1: slots are full and a new emote/line was tapped "장착": pick the slot it takes over. One tap
 * replaces in place (other slots keep their order). Same pictures as the equipped list and the in-match bar.
 */
export function SwapDialog({ open, incoming, entries, barCount, onPick, onCancel }: { open: boolean; incoming: SwapEntry | null; entries: SwapEntry[]; barCount: number; onPick: (outId: string) => void; onCancel: () => void }) {
  const visible = useContext(ActivityVisible);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && visible && !dialog.open) dialog.showModal?.();
    if ((!open || !visible) && dialog.open) dialog.close();
  }, [open, visible]);
  const face = (e: SwapEntry) => (e.kind === "emote" ? <EmoteFace id={e.id} text={e.text} /> : <span className="swap-line">{e.text}</span>);
  return (
    <dialog ref={ref} className="confirm-dialog swap-dialog" aria-label={tr("바꿀 슬롯 고르기")} onCancel={(e) => { e.preventDefault(); onCancel(); }}>
      {incoming && (
        <>
          <h2>{tr("어느 슬롯과 바꿀까요?")}</h2>
          <p className="swap-incoming"><span className="swap-face" aria-hidden="true">{face(incoming)}</span> <strong>{incoming.name}</strong> {tr("장착")}</p>
          <ol className="swap-slots">
            {entries.map((e, n) => (
              <li key={e.id}>
                <button type="button" className={"swap-slot kind-" + e.kind + (n < barCount ? " in-bar" : "")} data-swap-out={e.id} aria-label={tr("{p0}번 {name}과 바꾸기", { p0: n + 1, name: e.name })} onClick={() => onPick(e.id)}>
                  <span className="swap-no" aria-hidden="true">{n + 1}</span>
                  <span className="swap-face" aria-hidden="true">{face(e)}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="confirm-actions">
            <button type="button" className="secondary" onClick={onCancel} autoFocus={open}>{tr("취소")}</button>
          </div>
        </>
      )}
    </dialog>
  );
}
