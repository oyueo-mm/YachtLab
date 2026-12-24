import { useState, type ReactNode } from "react";
import "./lab-nav.css";

/** Settings the lab folds away. The body stays in the page (folded visually and inert), so its controls keep their state and the lab's browser tests still reach them. */
export function Fold({ title, hint, defaultOpen = false, testid, children }: { title: string; hint?: string; defaultOpen?: boolean; testid: string; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="lab-fold" data-open={open} data-testid={testid}>
      <button type="button" className="lab-fold-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span>{title}</span>{hint && <small>{hint}</small>}<i aria-hidden="true">{open ? "▴" : "▾"}</i>
      </button>
      <div className="lab-fold-body" inert={!open}>{children}</div>
    </div>
  );
}
