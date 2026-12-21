import { ActivityVisible } from "../shell/activity-visible";
import { useContext, useEffect, useId, useRef, type ReactNode } from "react";
import { tr } from "../i18n/tm";

/**
 * The app's one confirmation modal: purchase, upgrade, draw, forfeit, leaving a game, friend removal/block,
 * quest replacement, account actions. A native modal <dialog> in the top layer, so no parent's transform,
 * overflow or z-index can move or clip it.
 *
 * D-329: it opened in the top-left corner on every screen. Tailwind's reset (`* { margin: 0 }`) removed the
 * browser's `margin: auto` that centres a modal dialog, and `.confirm-dialog` never set its own margin. Fixed
 * for every dialog at once in styles.css (`dialog:modal { margin: auto }` in the base layer) and here
 * explicitly. The confirm button runs once per opening (a double tap or Enter repeat cannot send twice; the
 * server's idempotency keys stay the real guard).
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = tr("계속 플레이"),
  onConfirm,
  onCancel,
  children,
  confirmDisabled = false,
}: {
  /** e.g. not enough coins: the button stays visible but cannot be pressed. */
  confirmDisabled?: boolean;
  /** Extra content under the message (e.g. an option such as "don't ask again"). */
  children?: React.ReactNode;
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const visible = useContext(ActivityVisible);
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const fired = useRef(false);
  useEffect(() => {
    if (open) fired.current = false;
    const dialog = ref.current;
    if (!dialog) return;
    if (open && visible && !dialog.open) dialog.showModal?.();
    if ((!open || !visible) && dialog.open) dialog.close();
  }, [open, visible]);
  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby={id + "t"}
      aria-describedby={id + "m"}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h2 id={id + "t"}>{title}</h2>
      <p id={id + "m"}>{message}</p>
      {children}
      <div className="confirm-actions">
        {/* MOBILE-PERF-1 (D-1270): autoFocus only for a dialog that mounts open. A closed one calling focus() at mount forced a full-page layout (~0.7-1 s on the shop at 4x CPU); showModal() focuses the first button itself. */}
        <button type="button" className="secondary" onClick={onCancel} autoFocus={open}>
          {cancelLabel}
        </button>
        <button type="button" className="primary" disabled={confirmDisabled} onClick={() => {
          if (fired.current || confirmDisabled) return;
          fired.current = true;
          onConfirm();
        }}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

/** Small helper: run `action` directly when nothing is at stake, otherwise ask first. */
export type PendingAction = { title: string; message: string; confirmLabel: string; run: () => void; /** Extra content under the message (e.g. what finishing a match could still add). */ details?: ReactNode } | null;

/**
 * D-329: what a purchase or upgrade will do, in one glance: the item (icon + name), then labelled rows such as
 * current → next level, the price and the balance afterwards. Amounts come from the caller, which takes them from
 * the server's price table (the server re-checks the price on the request: PRICE-SNAP).
 */
export function ConfirmSummary({ preview, name, sub, rows, note }: {
  preview?: ReactNode;
  name: string;
  sub?: string;
  rows: { label: string; value: ReactNode; tone?: "short" | "strong" }[];
  /** e.g. 재화가 부족해요 */
  note?: ReactNode;
}) {
  return <div className="confirm-summary">
    <div className="confirm-item">
      {preview && <span className="confirm-preview" aria-hidden="true">{preview}</span>}
      <span><strong>{name}</strong>{sub && <small>{sub}</small>}</span>
    </div>
    <dl className="confirm-rows">
      {rows.map((row) => <div key={row.label} className={row.tone ? "is-" + row.tone : undefined}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
    </dl>
    {note && <p className="confirm-note" role="alert">{note}</p>}
  </div>;
}
