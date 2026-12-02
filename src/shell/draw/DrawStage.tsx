/**
 * Draw stage overlays (NEXT-1 1-A): tier ladder, reveal burst, item showcase and the idle table.
 * Presentation only: everything shown comes from the server receipt that DrawPanel already holds.
 */
import type { CSSProperties } from "react";
import { Coins, RotateCcw, Sparkles } from "lucide-react";
import { t } from "../../i18n";
import { DieIcon } from "../../Dice";
import type { ItemDef } from "../../economy/live/catalog";
import { DRAW_TIERS, HANDS, type DrawReceipt, type DrawTier } from "../../economy/live/draw";
import { ItemThumb, tierLabel } from "../ItemViews";
import { burstParticles, handDice, type TierShow } from "./draw-show";

/** The five tiers as a ladder; `step` tiers are lit (0 = only 일반). */
export function DrawLadder({ step, active, final }: { step: number; active: boolean; final: boolean }) {
  return (
    <ol className={"draw-ladder" + (active ? " climbing" : "") + (final ? " final" : "")} aria-label="등급 단계">
      {DRAW_TIERS.map((tier, i) => (
        <li key={tier} className={"tier-" + tier + (i <= step ? " lit" : "") + (i === step ? " current" : "")} aria-current={i === step && final ? "step" : undefined}>
          <span>{tierLabel(tier)}</span>
        </li>
      ))}
    </ol>
  );
}

/** Five resting dice before the first draw, so the table is never an empty dark box. */
export function IdleDice({ shaking }: { shaking: boolean }) {
  return (
    <div className={"draw-idle" + (shaking ? " shaking" : "")} aria-hidden="true">
      <div className="draw-idle-dice">
        {[6, 3, 5, 1, 4].map((v, i) => (
          <span key={i} style={{ "--i": i } as CSSProperties}>
            <DieIcon value={v} />
          </span>
        ))}
      </div>
    </div>
  );
}

/** Particle look follows the item: mini dice for dice, tiles for boards, the glyph for emotes / text. */
function particleStyle(item: ItemDef | null, i: number): { className: string; style: CSSProperties; text?: string } {
  const look = item?.look;
  if (item?.category === "dice" && look?.dice) {
    return { className: "p-die", style: { "--pc": look.dice.face, "--pe": look.dice.pip } as CSSProperties };
  }
  if (item?.category === "board" && look?.board) return { className: "p-tile", style: { "--pc": look.board } as CSSProperties };
  if (look?.fx?.colors?.length) return { className: "p-dot", style: { "--pc": look.fx.colors[i % look.fx.colors.length] } as CSSProperties };
  if (look?.text && [...look.text].length <= 2 && i % 3 === 0) return { className: "p-glyph", style: {}, text: look.text };
  return { className: "p-spark", style: {} };
}

/** The tier's own moment. `hush` = darkness and heartbeat before the burst (신화). */
export function DrawBurst({ show, tier, hand, item, hushing, seed, budget }: { show: TierShow; tier: DrawTier; hand: keyof typeof HANDS; item: ItemDef | null; hushing: boolean; seed: number; budget: number }) {
  if (hushing) return <div className="draw-hush" aria-hidden="true"><i /><i /></div>;
  const count = Math.max(4, Math.round(show.particles * budget));
  const parts = burstParticles(count, seed);
  return (
    <div className={`draw-burst burst-${show.burst} tier-${tier}`} style={{ "--dim": show.dim, "--reveal": `${show.reveal}ms` } as CSSProperties} aria-hidden="true">
      <div className="draw-burst-core" />
      {show.burst === "sigil" && <div className="draw-sigil"><i /><i /><i /><i /><i /><i /></div>}
      {(show.burst === "rays" || show.burst === "nova") && <div className="draw-rays" />}
      {show.burst === "nova" && <><div className="draw-wave" /><div className="draw-wave second" /><div className="draw-flash" /></>}
      {show.burst !== "puff" && show.burst !== "nova" && <div className="draw-wave" />}
      <div className="draw-particles">
        {parts.map((p, i) => {
          const look = particleStyle(item, i);
          return (
            <i key={i} className={look.className}
              style={{ ...look.style, "--a": `${p.angle}deg`, "--d": p.distance, "--s": p.size, "--delay": `${p.delay}ms`, "--spin": `${p.spin}deg`, "--fall": p.fall } as CSSProperties}>
              {look.text}
            </i>
          );
        })}
      </div>
      <div className="draw-callout">
        <strong>{HANDS[hand].title}</strong>
        <span className={"tier-chip tier-" + tier}>{tierLabel(tier)}</span>
      </div>
    </div>
  );
}

/** Dice of the receipt with the dice that make the hand marked. */
export function ReceiptDice({ receipt }: { receipt: DrawReceipt }) {
  const lit = new Set(handDice(receipt.dice, receipt.hand));
  return (
    <span className="draw-receipt-dice" aria-label={"주사위 " + receipt.dice.join(" · ")}>
      {receipt.dice.map((v, i) => <DieIcon key={i} value={v} className={lit.has(i) ? "in-hand" : ""} aria-hidden="true" />)}
    </span>
  );
}

/**
 * The result: the item itself is the hero (large art on a tier stage), with new / duplicate stated
 * plainly. `compact` is the same record shown under the table once the showcase is closed.
 */
export function DrawShowcase({ receipt, item, compact, canRepeat, repeatLabel, onRepeat, onClose, animate }: {
  receipt: DrawReceipt; item: ItemDef; compact: boolean; canRepeat: boolean; repeatLabel: string; onRepeat: () => void; onClose: () => void; animate: boolean;
}) {
  const duplicate = receipt.duplicateCoins > 0;
  const tier = item.tier as DrawTier;
  return (
    <div className={`draw-result tier-${tier} ${duplicate ? "duplicate" : "fresh"} ${compact ? "compact" : "showcase"}${animate ? " reveal" : ""}`} role={compact ? "status" : "group"} aria-label={compact ? undefined : "뽑기 결과"}>
      {!compact && <div className="draw-showcase-stage" aria-hidden="true"><div className="draw-rays soft" /></div>}
      <span className="draw-result-art">
        <ItemThumb item={item} size={compact ? 72 : 128} />
        {!duplicate && !compact && <span className="draw-new-badge"><Sparkles size={12} aria-hidden="true" /> NEW</span>}
        {duplicate && !compact && <span className="draw-dup-stamp">{t("draw.dup.stamp")}</span>}
        {duplicate && !compact && animate && <span className="draw-coin-fly" aria-hidden="true">{Array.from({ length: 3 + DRAW_TIERS.indexOf(tier) }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</span>}
      </span>
      <div className="draw-result-body">
        <span className={"draw-result-tag" + (duplicate ? " dup" : "")}>
          {duplicate ? <><Coins size={13} aria-hidden="true" /> 이미 보유 · {receipt.duplicateCoins}코인으로 지급</> : "새 상품 획득"}
        </span>
        <strong>{item.name}</strong>
        <p>
          <span className={"tier-chip tier-" + tier}>{tierLabel(tier)}</span> {HANDS[receipt.hand].title} <ReceiptDice receipt={receipt} />
          <span className="sr-only"> {receipt.dice.join(" · ")}</span>
        </p>
        <small>{duplicate ? "같은 상품은 두 개 가질 수 없어 코인으로 바꿔 드렸어요." : "인벤토리에서 바로 장착할 수 있어요."}</small>
        {!compact && (
          <div className="draw-showcase-actions">
            <button type="button" className="primary" disabled={!canRepeat} onClick={onRepeat}><RotateCcw size={15} aria-hidden="true" /> {repeatLabel}</button>
            <button type="button" className="secondary" onClick={onClose} autoFocus>확인</button>
          </div>
        )}
      </div>
    </div>
  );
}
