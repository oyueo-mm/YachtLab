/**
 * ADMIN-4 component library (D-491). The only building blocks admin screens use; screens do not add their own
 * colors, spacing or ad-hoc widgets. Contract and examples: docs/admin/ADMIN-4-DESIGN-SYSTEM.md.
 *
 * Accessibility rules every component keeps: native elements where they exist (button, input, table), visible
 * focus, labels tied to controls, Esc closes overlays and focus returns to the opener, keyboard for custom widgets
 * (Select: arrows/Home/End/Enter/Esc/type-ahead; Tabs: arrows), 40px touch targets on coarse pointers.
 * All text is rendered as React text nodes — no HTML strings, ever (operator-entered and member-entered text alike).
 */
import {
  Children, cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useMemo, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type KeyboardEvent, type ReactElement, type ReactNode, type TextareaHTMLAttributes,
} from "react";
import { Icon, type IconName } from "./icons";
import { fromLocalInput, num, relative, toLocalInput, ZONE_LABEL, dateTime, type Zone } from "./format";
import { STATE_TEXT, type BlockState } from "./series";
import { usePrefs, useZone } from "./prefs";
import { normalize, periodLabel, presetRange, PRESETS, type Period, type Preset } from "./period";

const cx = (...c: unknown[]) => c.filter(Boolean).join(" ");
export type Tone = "ok" | "warn" | "danger" | "info" | "neutral" | "accent";
const TONE_ICON: Record<Tone, IconName> = { ok: "success", warn: "alert", danger: "error", info: "info", neutral: "info", accent: "info" };

/* ------------------------------------------------------------------ buttons ------------------------------------------------------------------ */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md"; icon?: IconName; iconRight?: IconName; loading?: boolean };
export function Button({ variant = "secondary", size = "md", icon, iconRight, loading, className, children, disabled, type = "button", ...rest }: BtnProps) {
  return (
    <button type={type} className={cx("ui-btn", `ui-btn-${variant}`, size === "sm" && "ui-btn-sm", className)} disabled={disabled || loading} aria-busy={loading || undefined} data-icon={icon} {...rest}>
      {loading ? <span className="ui-spin" aria-hidden /> : icon && <Icon name={icon} size={16} />}
      {children}
      {iconRight && <Icon name={iconRight} size={16} />}
    </button>
  );
}
/** Icon-only button: `label` is required and becomes the accessible name and the tooltip. */
export function IconButton({ icon, label, className, size = "md", pressed, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; size?: "sm" | "md"; pressed?: boolean }) {
  return (
    <button type="button" className={cx("ui-iconbtn", size === "sm" && "ui-iconbtn-sm", className)} aria-label={label} title={label} aria-pressed={pressed} {...rest}>
      <Icon name={icon} size={size === "sm" ? 16 : 18} />
    </button>
  );
}
export function CopyButton({ value, label = "복사" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      toast({ tone: "danger", title: "복사하지 못했어요", body: "브라우저가 클립보드 접근을 막았어요. 직접 선택해 복사해 주세요." });
    }
  };
  return <IconButton icon={done ? "check" : "copy"} label={done ? "복사했어요" : label} size="sm" onClick={() => void copy()} />;
}

/* --------------------------------------------------------------- status & badges --------------------------------------------------------------- */

export function Badge({ tone = "neutral", icon, dot, children, title }: { tone?: Tone; icon?: IconName | boolean; dot?: boolean; children: ReactNode; title?: string }) {
  return (
    <span className={cx("ui-badge", `ui-tone-${tone}`)} title={title}>
      {dot && <span className="ui-dot" aria-hidden />}
      {icon && <Icon name={icon === true ? TONE_ICON[tone] : (icon as IconName)} size={13} />}
      {children}
    </span>
  );
}
/** Status vocabularies: one place maps a server status string to a label and tone (unknown → neutral raw text). */
export type StatusMap = Record<string, [label: string, tone: Tone]>;
export function StatusBadge({ status, map }: { status: string | null | undefined; map: StatusMap }) {
  if (!status) return <span className="ui-muted">—</span>;
  const [label, tone] = map[status] ?? [status, "neutral"];
  return <Badge tone={tone} dot>{label}</Badge>;
}
/** A count pill for nav items and tabs ("99+" cap; `more` = the server page was full so the count is a lower bound). */
export function Count({ n, more, tone = "neutral" }: { n: number | null | undefined; more?: boolean; tone?: Tone }) {
  if (n === null || n === undefined || n <= 0) return null;
  const text = n > 99 ? "99+" : `${n}${more ? "+" : ""}`;
  return <span className={cx("ui-count", `ui-tone-${tone}`)} aria-label={`${text}건`}>{text}</span>;
}
export function Callout({ tone = "info", title, children, action }: { tone?: Tone; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={cx("ui-callout", `ui-tone-${tone}`)} role={tone === "danger" || tone === "warn" ? "alert" : "note"}>
      <Icon name={TONE_ICON[tone]} size={18} />
      <div className="ui-callout-body">{title && <strong>{title}</strong>}{children && <div>{children}</div>}</div>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------- layout & cards ------------------------------------------------------------- */

export function PageHeader({ title, description, actions, meta }: { title: string; description?: ReactNode; actions?: ReactNode; meta?: ReactNode }) {
  return (
    <header className="ui-page-head">
      <div className="ui-page-titles">
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {meta && <div className="ui-page-meta">{meta}</div>}
      </div>
      {actions && <div className="ui-page-actions">{actions}</div>}
    </header>
  );
}
/** "갱신 14:05 · 집계 기준 UTC 일 단위" line under a page or card title. */
export function UpdatedAt({ at, basis, stale }: { at: number | null | undefined; basis?: ReactNode; stale?: boolean }) {
  const zone = useZone();
  return (
    <span className="ui-updated">
      {stale ? <Badge tone="warn" icon>갱신 지연</Badge> : null}
      <span title={dateTime(at, zone, true) + " " + ZONE_LABEL[zone]}>갱신 {at ? relative(at) : "—"}</span>
      {basis && <><span aria-hidden>·</span><span>{basis}</span></>}
    </span>
  );
}
export function Card({ title, description, actions, children, className, pad = true, as: As = "section" }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; pad?: boolean; as?: "section" | "article" | "div" }) {
  return (
    <As className={cx("ui-card", className)}>
      {(title || actions) && (
        <header className="ui-card-head">
          <div>{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>
          {actions && <div className="ui-card-actions">{actions}</div>}
        </header>
      )}
      <div className={pad ? "ui-card-body" : undefined}>{children}</div>
    </As>
  );
}
export function Grid({ children, min = 280, className }: { children: ReactNode; min?: 160 | 200 | 240 | 280 | 360 | 480; className?: string }) {
  return <div className={cx("ui-grid", `ui-grid-${min}`, className)}>{children}</div>;
}
export function Stack({ children, gap = 4, className }: { children: ReactNode; gap?: 2 | 3 | 4 | 6; className?: string }) {
  return <div className={cx("ui-stack", `ui-gap-${gap}`, className)}>{children}</div>;
}
export function Row({ children, wrap = true, className, justify }: { children: ReactNode; wrap?: boolean; className?: string; justify?: "between" | "end" }) {
  return <div className={cx("ui-row", !wrap && "ui-nowrap", justify && `ui-justify-${justify}`, className)}>{children}</div>;
}

/**
 * KPI tile. `value` null with a `state` shows the reason (미집계 · 집계 시작 전 · 표본 부족) instead of a number;
 * `primary` tiles are the page's headline numbers (bigger), the rest are secondary. `delta` only when comparable.
 */
export function StatCard({ label, value, unit, hint, help, state, primary, delta, tone, icon, onOpen, openLabel }: {
  label: string; value: ReactNode; unit?: string; hint?: ReactNode; help?: ReactNode; state?: BlockState; primary?: boolean; delta?: number | null; tone?: Tone; icon?: IconName;
  /** ADMIN-5 (D-623): the tile opens its detail screen. */
  onOpen?: () => void; openLabel?: string;
}) {
  const missing = value === null || value === undefined || (state && state !== "ok");
  const body = (
    <>
      <div className="ui-stat-label">{icon && <Icon name={icon} size={15} />}<span>{label}</span></div>
      {missing ? (
        <div className="ui-stat-missing">{state === "loading" ? <Skeleton w={80} h={24} /> : STATE_TEXT[state && state !== "ok" && state !== "error" ? state : "unsupported"]}</div>
      ) : (
        <div className="ui-stat-value num">{value}{unit && <span className="ui-stat-unit">{unit}</span>}</div>
      )}
      {(hint || (delta !== undefined && delta !== null)) && (
        <div className="ui-stat-hint">
          {delta !== undefined && delta !== null && <span className={cx("ui-delta", delta > 0 ? "up" : delta < 0 ? "down" : "flat")}>{delta > 0 ? "▲" : delta < 0 ? "▼" : "–"} {Math.abs(delta * 100).toFixed(1)}%</span>}
          {hint && <span>{hint}</span>}
        </div>
      )}
      {onOpen && <Icon name="chevronRight" size={16} className="ui-stat-go" />}
    </>
  );
  const cls = cx("ui-stat", primary && "ui-stat-primary", tone && `ui-stat-${tone}`, onOpen && "ui-stat-link", help && "ui-stat-has-help");
  return (
    <div className={cls}>
      {onOpen ? <button type="button" className="ui-stat-btn" onClick={onOpen} aria-label={openLabel ? `${label}: ${openLabel}` : undefined}>{body}</button> : body}
      {help && <span className="ui-stat-help"><InfoTip label={`${label} 설명`}>{help}</InfoTip></span>}
    </div>
  );
}
export function StatGrid({ children, dense, fill }: { children: ReactNode; dense?: boolean; fill?: boolean }) {
  return <div className={cx("ui-stats", dense && "ui-stats-dense", fill && "ui-stats-fill")}>{children}</div>;
}
/**
 * ADMIN-5 (D-623): metrics the server does not collect, as one compact line of chips (each with its reason on
 * hover/focus) instead of full-size "미집계" tiles.
 */
export function MissingMetrics({ items, title = "미집계" }: { items: { label: string; reason: ReactNode }[]; title?: string }) {
  if (!items.length) return null;
  return (
    <div className="ui-missing" role="note" aria-label={`${title} 지표`}>
      <span className="ui-missing-title"><Icon name="info" size={14} />{title}</span>
      {items.map((m) => <Tooltip key={m.label} content={m.reason}><button type="button" className="ui-missing-chip">{m.label}</button></Tooltip>)}
    </div>
  );
}
/**
 * ADMIN-5 (D-624): a card the operator can fold. The open/closed state is a saved preference per `id`
 * (non-sensitive), so a block that is not useful today stays folded across visits. `summary` shows while folded.
 */
export function CollapsibleCard({ id, title, description, summary, actions, children, defaultOpen = true }: { id: string; title: ReactNode; description?: ReactNode; summary?: ReactNode; actions?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const prefs = usePrefs();
  const saved = prefs.filters[`fold.${id}`];
  const open = typeof saved === "boolean" ? saved : defaultOpen;
  const bodyId = useId();
  return (
    <section className={cx("ui-card", "ui-fold", !open && "ui-fold-closed")}>
      <header className="ui-card-head">
        <button type="button" className="ui-fold-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => prefs.setFilter(`fold.${id}`, !open)}>
          <Icon name={open ? "chevronDown" : "chevronRight"} size={16} />
          <span><h2>{title}</h2>{description && open && <p>{description}</p>}</span>
        </button>
        {!open && summary && <div className="ui-fold-summary">{summary}</div>}
        {open && actions && <div className="ui-card-actions">{actions}</div>}
      </header>
      {open && <div id={bodyId} className="ui-card-body">{children}</div>}
    </section>
  );
}
/** Label/value pairs (member summary, action preview, flag detail). */
export function KeyValue({ items, cols = 2 }: { items: [ReactNode, ReactNode][]; cols?: 1 | 2 | 3 }) {
  return (
    <dl className={cx("ui-kv", `ui-kv-${cols}`)}>
      {items.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

/* ---------------------------------------------------------------- data states ---------------------------------------------------------------- */

export function Skeleton({ w, h = 14, lines, className }: { w?: number | string; h?: number; lines?: number; className?: string }) {
  if (lines) return <div className="ui-stack ui-gap-2" aria-hidden>{Array.from({ length: lines }, (_, i) => <span key={i} className="ui-skel" style={{ height: h, width: i === lines - 1 ? "60%" : "100%" }} />)}</div>;
  return <span className={cx("ui-skel", className)} aria-hidden style={{ width: w ?? "100%", height: h }} />;
}
export function Loading({ label = "불러오는 중…", rows = 3 }: { label?: string; rows?: number }) {
  return <div className="ui-loading" role="status" aria-live="polite"><span className="sr-only">{label}</span><Skeleton lines={rows} h={16} /></div>;
}
export function EmptyState({ icon = "info", title, body, action, compact }: { icon?: IconName; title: string; body?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={cx("ui-empty", compact && "ui-empty-compact")}>
      <span className="ui-empty-icon"><Icon name={icon} size={compact ? 18 : 22} /></span>
      <strong>{title}</strong>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}
export function ErrorState({ message, onRetry, compact }: { message: string; onRetry?: () => void; compact?: boolean }) {
  return (
    <div className={cx("ui-empty ui-error", compact && "ui-empty-compact")} role="alert">
      <span className="ui-empty-icon"><Icon name="error" size={22} /></span>
      <strong>데이터를 불러오지 못했어요</strong>
      <p>{message}</p>
      {onRetry && <Button size="sm" icon="refresh" onClick={onRetry}>다시 시도</Button>}
    </div>
  );
}
const STATE_BODY: Partial<Record<BlockState, [IconName, string, string]>> = {
  unsupported: ["info", "미집계", "서버가 이 항목을 집계하지 않아요. 새 집계는 ANALYTICS-1 후속 과제예요."],
  pre: ["calendar", "집계 시작 전", "선택한 기간은 이 지표의 집계가 시작되기 전이에요. 0이 아니라 기록이 없는 기간이에요."],
  insufficient: ["info", "표본 부족", "비율이나 분위수를 계산하기에는 표본이 너무 적어요."],
  empty: ["info", "기록 없음", "집계는 되고 있지만 이 기간에 기록된 값이 없어요(실제 0)."],
};
/** One block for every non-"ok" state, so screens never improvise the wording. */
export function DataState({ state, error, onRetry, detail, compact }: { state: BlockState; error?: string; onRetry?: () => void; detail?: ReactNode; compact?: boolean }) {
  if (state === "loading") return <Loading />;
  if (state === "error") return <ErrorState message={error || "알 수 없는 오류"} onRetry={onRetry} compact={compact} />;
  const s = STATE_BODY[state];
  if (!s) return null;
  return <EmptyState icon={s[0]} title={s[1]} body={detail ?? s[2]} compact={compact} />;
}
/** Inline note for metrics the server does not collect (lists `missing` / `notes` from the stats API). */
export function NotCollected({ items, title = "미집계 항목" }: { items?: string[] | null; title?: string }) {
  if (!items?.length) return null;
  return (
    <details className="ui-notcollected">
      <summary><Icon name="info" size={15} />{title} {items.length}개</summary>
      <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>
    </details>
  );
}

/* ------------------------------------------------------------------- forms ------------------------------------------------------------------- */

/** Field wrapper: ties the label, hint and error to the single child control (id + aria-describedby). */
export function Field({ label, hint, error, required, children, wide, optional }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; required?: boolean; children: ReactElement; wide?: boolean; optional?: boolean }) {
  const id = useId();
  const hintId = hint ? id + "-h" : undefined, errId = error ? id + "-e" : undefined;
  const child = isValidElement(children) ? cloneElement(children as ReactElement<Record<string, unknown>>, { id, "aria-describedby": [hintId, errId].filter(Boolean).join(" ") || undefined, "aria-invalid": error ? true : undefined, required }) : children;
  return (
    <div className={cx("ui-field", wide && "ui-field-wide", error && "ui-field-invalid")}>
      <label htmlFor={id}>{label}{required && <span className="ui-req" aria-hidden> *</span>}{optional && <span className="ui-opt"> (선택)</span>}</label>
      {child}
      {hint && <p id={hintId} className="ui-hint">{hint}</p>}
      {error && <p id={errId} className="ui-field-error"><Icon name="error" size={14} />{error}</p>}
    </div>
  );
}
/** Form layout: fields flow in columns; `<Field wide>` spans the row; FormSection groups meaning units. */
export function FormGrid({ children, cols = 2 }: { children: ReactNode; cols?: 1 | 2 | 3 }) {
  return <div className={cx("ui-formgrid", `ui-formgrid-${cols}`)}>{children}</div>;
}
export function FormSection({ title, description, children, aside }: { title: string; description?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <fieldset className="ui-formsection">
      <legend>{title}</legend>
      {description && <p className="ui-hint">{description}</p>}
      {children}
      {aside}
    </fieldset>
  );
}
export function TextInput({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx("ui-input", className)} {...p} />;
}
export function TextArea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx("ui-input ui-textarea", className)} {...p} />;
}
/** Non-negative integer input (digits only) with an optional unit and a formatted echo ("12,000 코인"). */
export function NumberInput({ value, onChange, unit, max, disabled, placeholder, ...rest }: { value: string; onChange: (v: string) => void; unit?: string; max?: number; disabled?: boolean; placeholder?: string; id?: string; "aria-describedby"?: string; "aria-label"?: string; required?: boolean }) {
  return (
    <div className={cx("ui-number", disabled && "is-disabled")}>
      <input className="ui-input num" inputMode="numeric" autoComplete="off" value={value} disabled={disabled} placeholder={placeholder}
        onChange={(e) => { const d = e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, ""); onChange(max !== undefined && d && Number(d) > max ? String(max) : d); }} {...rest} />
      {unit && <span className="ui-number-unit">{unit}</span>}
    </div>
  );
}
export function Checkbox({ checked, onChange, label, disabled, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean; hint?: ReactNode }) {
  return (
    <label className={cx("ui-check", disabled && "is-disabled")}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="ui-check-box" aria-hidden><Icon name="check" size={13} /></span>
      <span className="ui-check-text">{label}{hint && <small>{hint}</small>}</span>
    </label>
  );
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx("ui-toggle", disabled && "is-disabled")}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="ui-toggle-track" aria-hidden><span /></span>
      <span>{label}</span>
    </label>
  );
}

export type Option<V extends string = string> = { value: V; label: string; hint?: string; disabled?: boolean };
/**
 * Custom dropdown (listbox pattern). Keyboard: ↑/↓ move, Home/End, Enter/Space choose, Esc closes, typing jumps.
 * `label` is the accessible name when no <Field> wraps it.
 */
export function Select<V extends string>({ value, onChange, options, label, placeholder = "선택", disabled, id, size = "md", "aria-describedby": desc }: { value: V; onChange: (v: V) => void; options: Option<V>[]; label?: string; placeholder?: string; disabled?: boolean; id?: string; size?: "sm" | "md"; "aria-describedby"?: string }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ s: "", t: 0 });
  const uid = useId();
  const current = options.find((o) => o.value === value);
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  const openAt = (i: number) => { setActive(i < 0 ? enabled[0] ?? 0 : i); setOpen(true); };
  const choose = (i: number) => { const o = options[i]; if (!o || o.disabled) return; onChange(o.value); setOpen(false); btn.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!btn.current?.parentElement?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  useEffect(() => { if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [open, active]);
  const step = (d: number) => { const pos = enabled.indexOf(active); setActive(enabled[Math.min(enabled.length - 1, Math.max(0, pos + d))] ?? active); };
  const onKey = (e: KeyboardEvent) => {
    if (disabled) return;
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ")) { e.preventDefault(); return openAt(options.findIndex((o) => o.value === value)); }
    if (!open) return;
    if (e.key === "ArrowDown") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); step(-1); }
    else if (e.key === "Home") { e.preventDefault(); setActive(enabled[0]); }
    else if (e.key === "End") { e.preventDefault(); setActive(enabled[enabled.length - 1]); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(active); }
    else if (e.key === "Escape" || e.key === "Tab") { if (e.key === "Escape") e.preventDefault(); setOpen(false); }
    else if (e.key.length === 1) {
      const now = Date.now();
      typed.current = { s: (now - typed.current.t < 600 ? typed.current.s : "") + e.key.toLowerCase(), t: now };
      const hit = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(typed.current.s));
      if (hit >= 0) setActive(hit);
    }
  };
  return (
    <div className={cx("ui-select", size === "sm" && "ui-select-sm", open && "is-open")}>
      <button ref={btn} id={id} type="button" className="ui-input ui-select-btn" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={uid} aria-label={label} aria-describedby={desc}
        aria-activedescendant={open ? `${uid}-${active}` : undefined} onClick={() => (open ? setOpen(false) : openAt(options.findIndex((o) => o.value === value)))} onKeyDown={onKey}>
        <span className={current ? undefined : "ui-muted"}>{current?.label ?? placeholder}</span>
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <ul ref={list} id={uid} className="ui-pop ui-listbox" role="listbox" aria-label={label} tabIndex={-1}>
          {options.map((o, i) => (
            <li key={o.value} id={`${uid}-${i}`} data-i={i} role="option" aria-selected={o.value === value} aria-disabled={o.disabled || undefined} className={cx(i === active && "is-active")}
              onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(i)}>
              <span>{o.label}{o.hint && <small>{o.hint}</small>}</span>
              {o.value === value && <Icon name="check" size={15} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Segmented control (radiogroup) — periods, view switches. */
export function Segmented<V extends string | number>({ value, onChange, options, label, size = "md" }: { value: V; onChange: (v: V) => void; options: { value: V; label: string }[]; label: string; size?: "sm" | "md" }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = options.findIndex((o) => o.value === value);
  const key = (e: KeyboardEvent) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (idx + d + options.length) % options.length;
    onChange(options[n].value);
    refs.current[n]?.focus();
  };
  return (
    <div className={cx("ui-seg", size === "sm" && "ui-seg-sm")} role="radiogroup" aria-label={label} onKeyDown={key}>
      {options.map((o, i) => <button key={String(o.value)} ref={(el) => void (refs.current[i] = el)} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value || (idx < 0 && i === 0) ? 0 : -1} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}
/**
 * ADMIN-5 common period (D-621): presets 오늘·어제·7·30·90일 or 직접(KST dates). One value shared by every data
 * screen via `usePeriod()`. Native date inputs hold calendar dates, so no browser time zone is involved.
 */
export function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const [draft, setDraft] = useState({ from: value.from, to: value.to });
  useEffect(() => setDraft({ from: value.from, to: value.to }), [value.from, value.to]);
  const pick = (p: Preset) => onChange(p === "custom" ? { preset: "custom", from: value.from, to: value.to } : presetRange(p));
  const apply = (next: { from: string; to: string }) => {
    setDraft(next);
    const n = normalize(next.from, next.to);
    if (n && (n.from !== value.from || n.to !== value.to || value.preset !== "custom")) onChange(n);
  };
  return (
    <div className="ui-period">
      <Segmented label="기간" value={value.preset} onChange={pick} options={PRESETS} />
      {value.preset === "custom" ? (
        <span className="ui-period-range">
          <input type="date" className="ui-input" aria-label="시작일(KST)" value={draft.from} max={draft.to} onChange={(e) => apply({ ...draft, from: e.target.value })} />
          <span aria-hidden>~</span>
          <input type="date" className="ui-input" aria-label="종료일(KST)" value={draft.to} min={draft.from} onChange={(e) => apply({ ...draft, to: e.target.value })} />
        </span>
      ) : <span className="ui-period-label num" aria-live="polite">{periodLabel(value)}</span>}
    </div>
  );
}
/** The older per-screen period filter (7/14/30/90 days) — new screens use PeriodPicker. */
export function PeriodFilter({ value, onChange, options = [7, 14, 30, 90] }: { value: number; onChange: (d: number) => void; options?: number[] }) {
  return <Segmented label="기간" value={value} onChange={onChange} options={options.map((d) => ({ value: d, label: `${d}일` }))} />;
}

export function Tabs<V extends string>({ value, onChange, tabs, label }: { value: V; onChange: (v: V) => void; tabs: { value: V; label: string; count?: number | null; more?: boolean }[]; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = tabs.findIndex((t) => t.value === value);
  const key = (e: KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const n = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (idx + d + tabs.length) % tabs.length;
    onChange(tabs[n].value);
    refs.current[n]?.focus();
  };
  return (
    <div className="ui-tabs" role="tablist" aria-label={label} onKeyDown={key}>
      {tabs.map((t, i) => (
        <button key={t.value} ref={(el) => void (refs.current[i] = el)} type="button" role="tab" aria-selected={t.value === value} tabIndex={t.value === value ? 0 : -1} onClick={() => onChange(t.value)}>
          {t.label}<Count n={t.count} more={t.more} />
        </button>
      ))}
    </div>
  );
}

export function SearchInput({ value, onChange, onSubmit, placeholder = "검색", label = "검색", autoFocus, inputRef }: { value: string; onChange: (v: string) => void; onSubmit?: (v: string) => void; placeholder?: string; label?: string; autoFocus?: boolean; inputRef?: React.Ref<HTMLInputElement> }) {
  return (
    <form className="ui-search" role="search" onSubmit={(e) => { e.preventDefault(); onSubmit?.(value.trim()); }}>
      <Icon name="search" size={16} />
      <input ref={inputRef} type="search" className="ui-input" aria-label={label} placeholder={placeholder} value={value} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />
    </form>
  );
}
/** One row of filters above a list or chart (wraps on narrow screens). */
export function FilterBar({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return <div className="ui-filterbar"><div className="ui-filterbar-main">{children}</div>{end && <div className="ui-filterbar-end">{end}</div>}</div>;
}

/**
 * Date-time input in the operator's zone (KST default), independent of the browser's time zone.
 * value/onChange are epoch ms (undefined = empty). `noneLabel` adds a "없음" checkbox (e.g. 만료 없음) → onNone.
 */
export function DateTimeInput({ value, onChange, disabled, min, id, "aria-describedby": desc }: { value: number | undefined; onChange: (t: number | undefined) => void; disabled?: boolean; min?: number; id?: string; "aria-describedby"?: string }) {
  const zone = useZone();
  const [text, setText] = useState(toLocalInput(value, zone));
  useEffect(() => { if (fromLocalInput(text, zone) !== value) setText(toLocalInput(value, zone)); }, [value, zone]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={cx("ui-datetime", disabled && "is-disabled")}>
      <input id={id} aria-describedby={desc} className="ui-input num" type="datetime-local" value={text} disabled={disabled} min={min ? toLocalInput(min, zone) : undefined}
        onChange={(e) => { setText(e.target.value); onChange(fromLocalInput(e.target.value, zone)); }} />
      <span className="ui-datetime-zone" title="표시·입력 기준 시간대">{ZONE_LABEL[zone]}</span>
    </div>
  );
}
export const dateInputZone = (zone: Zone) => ZONE_LABEL[zone];

/* ------------------------------------------------------------------- table ------------------------------------------------------------------- */

export type Column<R> = { key: string; header: ReactNode; render: (r: R) => ReactNode; align?: "left" | "right" | "center"; sort?: (r: R) => string | number | null; width?: string; hideBelow?: "md" | "lg"; nowrap?: boolean };
/** Phones show a table wider than this as one card per row (ui.css .ui-table-cards). */
export const CARD_COLUMNS = 3;
/**
 * Data table. Sorting is client-side over the rows on screen only (it never fetches more). Rows can open a detail
 * (onRowClick → Enter/Space too). On phones more than CARD_COLUMNS columns become cards labelled by the header text;
 * the explicit roles keep it a table for assistive technology when CSS changes the display.
 */
export function DataTable<R>({ columns, rows, rowKey, empty = "표시할 항목이 없어요.", loading, onRowClick, caption, dense, selected }: { columns: Column<R>[]; rows: R[] | null | undefined; rowKey: (r: R, i: number) => string; empty?: ReactNode; loading?: boolean; onRowClick?: (r: R) => void; caption?: string; dense?: boolean; selected?: string | null }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const sorted = useMemo(() => {
    if (!rows || !sort) return rows ?? [];
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    return [...rows].sort((a, b) => { const x = col.sort!(a), y = col.sort!(b); return (x === y ? 0 : x === null ? 1 : y === null ? -1 : x < y ? -1 : 1) * sort.dir; });
  }, [rows, sort, columns]);
  return (
    <div className="ui-table-wrap" role="region" aria-label={caption} tabIndex={0}>
      <table role="table" className={cx("ui-table", columns.length > CARD_COLUMNS && "ui-table-cards", dense && "ui-table-dense", onRowClick && "ui-table-click")}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead role="rowgroup">
          <tr role="row">{columns.map((c) => (
            <th key={c.key} role="columnheader" scope="col" className={cx(c.sort && "ui-th-sortable", c.align && `ui-a-${c.align}`, c.hideBelow && `ui-hide-${c.hideBelow}`)} style={c.width ? { width: c.width } : undefined} aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
              {c.sort ? <button type="button" className="ui-th-sort" onClick={() => setSort(sort?.key === c.key ? (sort.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 })}>{c.header}<span aria-hidden>{sort?.key === c.key ? (sort.dir === 1 ? "↑" : "↓") : "↕"}</span></button> : c.header}
            </th>
          ))}</tr>
        </thead>
        <tbody role="rowgroup">
          {loading && !rows ? Array.from({ length: 4 }, (_, i) => <tr key={i} role="row">{columns.map((c) => <td key={c.key} role="cell" className={cx(c.hideBelow && `ui-hide-${c.hideBelow}`)}><Skeleton h={12} /></td>)}</tr>)
            : sorted.length ? sorted.map((r, i) => {
              const k = rowKey(r, i);
              return (
                <tr key={k} role="row" aria-selected={selected !== undefined ? selected === k : undefined} tabIndex={onRowClick ? 0 : undefined} onClick={onRowClick ? () => onRowClick(r) : undefined}
                  onKeyDown={onRowClick ? (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); onRowClick(r); } } : undefined}>
                  {columns.map((c) => <td key={c.key} role="cell" data-label={typeof c.header === "string" ? c.header : undefined} className={cx(c.header === "비고" && "ui-td-note", c.align && `ui-a-${c.align}`, c.hideBelow && `ui-hide-${c.hideBelow}`, c.nowrap && "ui-nowrap-cell")}>{c.render(r)}</td>)}
                </tr>
              );
            }) : <tr role="row"><td role="cell" colSpan={columns.length} className="ui-table-empty">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
/** Pager. With `total` it shows pages; without (cursor/unknown total) it enables "다음" only while `hasNext`. */
export function Pagination({ page, pageSize, total, hasNext, onPage }: { page: number; pageSize: number; total?: number | null; hasNext?: boolean; onPage: (p: number) => void }) {
  const pages = total === null || total === undefined ? null : Math.max(1, Math.ceil(total / pageSize));
  const next = pages !== null ? page + 1 < pages : !!hasNext;
  return (
    <nav className="ui-pager" aria-label="페이지">
      <span className="ui-muted num">{pages !== null ? `${num(total)}건 · ${page + 1} / ${pages} 페이지` : `${page + 1} 페이지`}</span>
      <div className="ui-row">
        <IconButton icon="chevronLeft" label="이전 페이지" disabled={page === 0} onClick={() => onPage(page - 1)} />
        <IconButton icon="chevronRight" label="다음 페이지" disabled={!next} onClick={() => onPage(page + 1)} />
      </div>
    </nav>
  );
}

/* ------------------------------------------------------------------ overlays ------------------------------------------------------------------ */

function useOverlay(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () => [...(el?.querySelectorAll<HTMLElement>('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])') ?? [])];
    (focusables()[0] ?? el)?.focus();
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
      if (e.key === "Tab") {
        const f = focusables();
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener("keydown", key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = prev; opener?.focus?.(); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}
/** Centered dialog. */
export function Modal({ open, onClose, title, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" }) {
  const ref = useOverlay(open, onClose);
  const id = useId();
  if (!open) return null;
  return (
    <div className="ui-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={cx("ui-modal", `ui-modal-${size}`)} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
        <header className="ui-modal-head"><h2 id={id}>{title}</h2><IconButton icon="x" label="닫기" onClick={onClose} /></header>
        <div className="ui-modal-body">{children}</div>
        {footer && <footer className="ui-modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}
/** Slide-over detail panel (member detail, report detail, audit entry). Full screen on phones. */
export function Drawer({ open, onClose, title, subtitle, children, footer, width = "md" }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: "md" | "lg" }) {
  const ref = useOverlay(open, onClose);
  const id = useId();
  if (!open) return null;
  return (
    <div className="ui-overlay ui-overlay-side" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={cx("ui-drawer", `ui-drawer-${width}`)} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
        <header className="ui-modal-head"><div><h2 id={id}>{title}</h2>{subtitle && <p className="ui-muted">{subtitle}</p>}</div><IconButton icon="x" label="닫기" onClick={onClose} /></header>
        <div className="ui-modal-body">{children}</div>
        {footer && <footer className="ui-modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}
/**
 * Confirmation for a state change (publish, end, deactivate, reject…). `typed` makes the operator type a phrase
 * first. This is a UI step only: server-side confirmations (total issuance, 무기한 정지, passkey) stay as they are.
 */
export function ConfirmDialog({ open, onClose, onConfirm, title, body, confirmLabel = "확인", tone = "primary", typed, busy }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; body?: ReactNode; confirmLabel?: string; tone?: "primary" | "danger"; typed?: string; busy?: boolean }) {
  const [t, setT] = useState("");
  useEffect(() => { if (!open) setT(""); }, [open]);
  const ok = !typed || t.trim() === typed;
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm" footer={<><Button onClick={onClose}>취소</Button><Button variant={tone} loading={busy} disabled={!ok} onClick={onConfirm}>{confirmLabel}</Button></>}>
      {body}
      {typed && <Field label={<>확인을 위해 <b>{typed}</b> 입력</>}><TextInput value={t} autoComplete="off" onChange={(e) => setT(e.target.value)} /></Field>}
    </Modal>
  );
}

/** Hover/focus tooltip for short explanations (never the only place a value lives). */
export function Tooltip({ content, children }: { content: ReactNode; children: ReactElement }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const only = Children.only(children) as ReactElement<Record<string, unknown>>;
  return (
    <span className="ui-tip-anchor" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      {cloneElement(only, { "aria-describedby": open ? id : undefined, ...(only.props.className === "ui-infotip" ? { "aria-expanded": open } : {}) })}
      {open && <span role="tooltip" id={id} className="ui-tip">{content}</span>}
    </span>
  );
}
export function InfoTip({ children, label = "설명" }: { children: ReactNode; label?: string }) {
  return <Tooltip content={children}><button type="button" className="ui-infotip" aria-label={label}><Icon name="info" size={14} /></button></Tooltip>;
}

/* ------------------------------------------------------------------- toasts ------------------------------------------------------------------- */

type Toast = { id: number; tone: Tone; title: string; body?: string };
const ToastCtx = createContext<(t: Omit<Toast, "id">) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);
/** Success/error notifications for completed actions. Errors stay until closed; others fade after 5 s. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const seq = useRef(0);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = ++seq.current;
    setList((l) => [...l.slice(-3), { ...t, id }]);
    if (t.tone !== "danger") setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 5000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="ui-toasts" aria-live="polite" aria-relevant="additions">
        {list.map((t) => (
          <div key={t.id} className={cx("ui-toast", `ui-tone-${t.tone}`)} role={t.tone === "danger" ? "alert" : "status"}>
            <Icon name={TONE_ICON[t.tone]} size={18} />
            <div><strong>{t.title}</strong>{t.body && <p>{t.body}</p>}</div>
            <IconButton icon="x" label="알림 닫기" size="sm" onClick={() => setList((l) => l.filter((x) => x.id !== t.id))} />
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Warn before leaving the page with unsaved form input (browser prompt on reload/close). */
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
}
