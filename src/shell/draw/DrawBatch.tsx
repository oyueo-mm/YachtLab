/**
 * 10-draw playback and summary (GACHA-FUN-1 C). Presentation only: the ten receipts were already decided by the
 * server (ten ordinary single draws, same price, same odds, same duplicate refund) before this view mounts.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { t } from "../../i18n";
import { Coins, RotateCcw, Sparkles } from "lucide-react";
import { itemById } from "../../economy/live/catalog";
import { DRAW_TIERS, HANDS, type DrawReceipt, type DrawTier } from "../../economy/live/draw";
import { playSfx } from "../../sound";
import { ItemThumb, tierLabel } from "../ItemViews";
import { batchSummary, flipDelay, flipCues, hapticPattern, handTier } from "./draw-show";

import { localeTag } from "../../i18n/locale";
export function DrawBatch({ receipts, still, canRepeat, repeatLabel, onRepeat, onClose }: {
  receipts: DrawReceipt[]; still: boolean; canRepeat: boolean; repeatLabel: string; onRepeat: () => void; onClose: () => void;
}) {
  const summary = useMemo(() => batchSummary(receipts), [receipts]);
  const [shown, setShown] = useState(still ? receipts.length : 0);
  const [done, setDone] = useState(still);
  const timers = useRef<number[]>([]);
  const clear = () => { timers.current.forEach((t) => window.clearTimeout(t)); timers.current = []; };

  useEffect(() => {
    if (still) return;
    let at = 350;
    receipts.forEach((receipt, i) => {
      const tier = handTier(receipt.hand);
      timers.current.push(window.setTimeout(() => {
        setShown(i + 1);
        flipCues(tier, receipt.duplicateCoins > 0).forEach((c) => playSfx(c.sfx, { delay: c.delay, intensity: c.intensity }));
        const pattern = hapticPattern(tier);
        if (pattern.length) { try { navigator.vibrate?.(pattern); } catch { /* no vibration support */ } }
      }, at));
      at += flipDelay(tier);
    });
    timers.current.push(window.setTimeout(() => setDone(true), at + 300));
    return clear;
  }, [receipts, still]);

  const skip = () => { clear(); setShown(receipts.length); setDone(true); };
  const spent = receipts.reduce((sum, r) => sum + r.cost, 0);
  const bestTier = DRAW_TIERS[summary.bestRank];
  const bestItem = itemById(receipts[summary.bestIndex]?.itemId);

  return (
    <section className={"draw-batch" + (done ? " done" : "")} data-best={bestTier} aria-label={t("draw.batch.aria")} onClick={() => { if (!done) skip(); }}>
      {!done && <p className="draw-batch-hint"><span aria-hidden="true">{shown} / {receipts.length}</span> <button type="button" className="draw-batch-skip" onClick={(e) => { e.stopPropagation(); skip(); }}>{t("draw.skipAll")}</button></p>}
      <ol className="draw-batch-grid">
        {receipts.map((receipt, i) => {
          const item = itemById(receipt.itemId);
          const tier: DrawTier = handTier(receipt.hand);
          const flipped = i < shown;
          return (
            <li key={receipt.requestId} className={`draw-card tier-${tier}${flipped ? " flip" : ""}${i === summary.bestIndex ? " best" : ""}${receipt.duplicateCoins > 0 ? " dup" : " new"}`} style={{ "--i": i } as CSSProperties}>
              <span className="draw-card-back" aria-hidden="true" />
              <span className="draw-card-face">
                {item ? <ItemThumb item={item} size={52} /> : <span className="sr-only">{t("draw.batch.unknown")}</span>}
                <em>{HANDS[receipt.hand].title}</em>
                <small className={receipt.duplicateCoins > 0 ? "dup" : "new"}>{receipt.duplicateCoins > 0 ? `+${receipt.duplicateCoins}` : "NEW"}</small>
                {i === summary.bestIndex && <span className="draw-card-star" aria-hidden="true">★</span>}
              </span>
              <span className="sr-only">{flipped ? `${tierLabel(tier)} ${item?.name ?? ""} ${receipt.duplicateCoins > 0 ? t("draw.batch.dup") : t("draw.batch.new")}` : ""}</span>
            </li>
          );
        })}
      </ol>
      {done && (
        <div className="draw-batch-summary" onClick={(e) => e.stopPropagation()} role="group" aria-label={t("draw.batch.summary")}>
          <h3>{t("draw.batch.title")}</h3>
          <p className="draw-batch-tiers">
            {DRAW_TIERS.map((tier, rank) => summary.byTier[rank] > 0 && <span key={tier} className={"tier-chip tier-" + tier}>{tierLabel(tier)} {summary.byTier[rank]}</span>)}
          </p>
          <p className="draw-batch-line"><Sparkles size={14} aria-hidden="true" /> {t("draw.batch.counts", { fresh: summary.fresh, dup: summary.duplicates })}</p>
          <p className="draw-batch-line"><Coins size={14} aria-hidden="true" /> {t("draw.batch.spent", { spent: spent.toLocaleString(localeTag()) })} · <span className="draw-batch-refund">{t("draw.batch.refund", { coins: summary.refund.toLocaleString(localeTag()) })}{summary.refund > 0 && <span className="drs-coins" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</span>}</span></p>
          {bestItem && <p className="draw-batch-best">{t("draw.batch.best")} <span className={"tier-chip tier-" + bestTier}>{tierLabel(bestTier)}</span> {bestItem.name} · {HANDS[receipts[summary.bestIndex].hand].title}</p>}
          <details className="draw-batch-detail">
            <summary>{t("draw.batch.detail")}</summary>
            <ol>
              {receipts.map((receipt) => {
                const item = itemById(receipt.itemId);
                const tier = handTier(receipt.hand);
                return <li key={receipt.requestId} data-tier={tier}>
                  <span className={"tier-chip tier-" + tier}>{tierLabel(tier)}</span>
                  <b>{item?.name ?? receipt.itemId}</b>
                  <small>{HANDS[receipt.hand].title} · {receipt.dice.join(" ")}</small>
                  <span className={"draw-result-tag" + (receipt.duplicateCoins > 0 ? " dup" : "")}>{receipt.duplicateCoins > 0 ? t("draw.batch.dupPlus", { coins: receipt.duplicateCoins }) : t("draw.batch.new")}</span>
                </li>;
              })}
            </ol>
          </details>
          <div className="draw-showcase-actions">
            <button type="button" className="primary" disabled={!canRepeat} onClick={onRepeat}><RotateCcw size={15} aria-hidden="true" /> {repeatLabel}</button>
            <button type="button" className="secondary" onClick={onClose} autoFocus>{t("draw.batch.ok")}</button>
          </div>
        </div>
      )}
    </section>
  );
}
