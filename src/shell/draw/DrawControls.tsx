/**
 * The draw's controls (GACHA-UX-3): count (1 / 10), method (throw by hand / quick), ONE main button with the real cost,
 * the wallet before and after, and the reason when it cannot run. Presentation of choices only: the request, price
 * quote and idempotency live in DrawPanel / the server exactly as before.
 */
import type { ReactNode } from "react";
import { Coins } from "lucide-react";
import { t } from "../../i18n";
import { Segmented, Select } from "../../ui/kit";
import { type DrawCount, type Quote, blockedText } from "./draw-flow";

import { localeTag } from "../../i18n/locale";
export function DrawControls({ pool, pools, onPool, count, onCount, quote, season, locked, label, onGo, goDisabled, legacy, hint, extra, children }: {
  pool: string; pools: { value: string; label: string }[]; onPool: (value: string) => void;
  count: DrawCount; onCount: (count: DrawCount) => void;
  
  quote: Quote; season: string | null;
  /** A run is going on: the choices wait (the main button may still act, e.g. "skip"). */
  locked: boolean;
  label: ReactNode; onGo: () => void; goDisabled: boolean;
  legacy?: ReactNode; hint?: ReactNode; extra?: ReactNode; children?: ReactNode;
}) {
  const reason = blockedText(quote, season);
  return (
    <section className="draw-controls-card" aria-label={t("draw.ctl.aria")}>
      <div className="draw-controls">
        {pools.length > 1 && <Select label={t("draw.ctl.pool")} value={pool} onChange={onPool} options={pools} />}
        {legacy}
      </div>
      <Segmented label={t("draw.ctl.count")} className="draw-count" value={String(count) as "1" | "10"} onChange={(v) => onCount(v === "10" ? 10 : 1)}
        options={[{ value: "1" as const, label: t("draw.ctl.count1"), disabled: locked }, { value: "10" as const, label: t("draw.ctl.count10"), disabled: locked }]} />
      <dl className="draw-wallet" aria-label={t("draw.ctl.coins")}>
        <div><dt>{t("draw.ctl.have")}</dt><dd><Coins size={14} aria-hidden="true" /> {quote.coins.toLocaleString(localeTag())}</dd></div>
        <div className={quote.shortfall ? "short" : ""}><dt>{t("draw.ctl.after")}</dt><dd>{quote.shortfall ? "—" : quote.after.toLocaleString(localeTag())}</dd></div>
      </dl>
      <button type="button" className="primary draw-go draw-main" disabled={goDisabled} onClick={onGo} data-count={count}>
        {label}
      </button>
      {reason && <p className="draw-reason" role="status">{reason}</p>}
      {hint && <p className="draw-hint">{hint}</p>}
      {extra}
      {children}
    </section>
  );
}
