/**
 * Draw stage overlays (NEXT-1 1-A): tier ladder, reveal burst, item showcase and the idle table.
 * Presentation only: everything shown comes from the server receipt that DrawPanel already holds.
 */
import { useEffect, type CSSProperties } from "react";
import { Coins, Package, RotateCcw, Sparkles } from "lucide-react";
import { t } from "../../i18n";
import { DieIcon } from "../../Dice";
import type { ItemDef } from "../../economy/live/catalog";
import { DRAW_TIERS, HANDS, type DrawReceipt, type DrawTier } from "../../economy/live/draw";
import { ItemStage, ItemThumb, LevelTabs, tierLabel } from "../ItemViews";
import { boardTheme } from "../../play/Looks";
import { playSfx } from "../../sound";
import { burstParticles, handDice, tierRank, type TierShow } from "./draw-show";
import { tr } from "../../i18n/tm";

import { localeTag } from "../../i18n/locale";
/** The five tiers as a meter; tiers up to `step` are lit. It only ever shows the result the dice already made (never climbs ahead of it). */
export function DrawLadder({ step, final }: { step: number; final: boolean }) {
  return (
    <ol className={"draw-ladder" + (final ? " final" : "")} aria-label={t("draw.ladder.aria")}>
      {DRAW_TIERS.map((tier, i) => (
        <li key={tier} className={"tier-" + tier + (i <= step ? " lit" : "") + (i === step ? " current" : "")} aria-current={i === step && final ? "step" : undefined}>
          <span>{tierLabel(tier)}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Hand name and its tier, shown while the dice that made the hand are ringed (GACHA-UX-3 stage 2). `best` marks a
 * 10-draw, where the one thrown set stands for the best of the ten.
 */
export function DrawCombo({ hand, tier, best }: { hand: keyof typeof HANDS; tier: DrawTier; best?: boolean }) {
  return (
    <div className={`draw-combo tier-${tier}`} role="status">
      {best && <small>{t("draw.combo.best")}</small>}
      <strong>{HANDS[hand].title}</strong>
      <span className={"tier-chip tier-" + tier}>{t("draw.combo.tier", { tier: tierLabel(tier) })}</span>
      <DrawLadder step={tierRank(tier)} final />
    </div>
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

/** The tier's own moment. `hush` = darkness and heartbeat before the burst (mythic). */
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
        <strong>{tierLabel(tier)}</strong>
        <span>{HANDS[hand].title}</span>
      </div>
    </div>
  );
}

/** Dice of the receipt with the dice that make the hand marked. */
export function ReceiptDice({ receipt }: { receipt: DrawReceipt }) {
  const lit = new Set(handDice(receipt.dice, receipt.hand));
  return (
    <span className="draw-receipt-dice" aria-label={t("draw.dice.aria", { dice: receipt.dice.join(" · ") })}>
      {receipt.dice.map((v, i) => <DieIcon key={i} value={v} className={lit.has(i) ? "in-hand" : ""} aria-hidden="true" />)}
    </span>
  );
}

/**
 * The item as it is used, not a card picture (GACHA-UX-3 stage 4): a die's real skin (the stage's own dice wear it), a
 * board's surface, an emote / chat line as it plays in a match. Levels 1~3 can be tried here; nothing is saved.
 */
function RevealArt({ item, level, setLevel, animate }: { item: ItemDef; level: number; setLevel: (lv: number) => void; animate: boolean }) {
  const levels = item.maxLevel > 1 ? <LevelTabs item={item} level={level} setLevel={setLevel} /> : null;
  switch (item.category) {
    case "dice":
      // shown without the 3D stage (reduced motion, 2D dice, no WebGL): the die's own picture is the only place it can be seen
      return <span className="draw-art art-dice"><ItemThumb item={item} level={level} size={128} />{levels}</span>;
    case "board": {
      const theme = boardTheme(item, level, animate);
      return (
        <span className="draw-art art-board">
          <span className={"draw-board-sample board-sample" + theme.className} style={theme.style} aria-label={t("draw.board.aria", { name: item.name })}>
            {[5, 3, 6, 1, 4].map((v, i) => <DieIcon key={i} value={v} />)}
          </span>
          {levels}
        </span>
      );
    }
    case "emote": case "chat": case "bubble": case "fx": case "profile": case "nameFx": case "title":
      return <span className={"draw-art art-" + item.category}><ItemStage item={item} level={level} levels={levels} /></span>;
    default:
      return <span className="draw-art"><ItemThumb item={item} level={level} size={128} /></span>;
  }
}

/** Sound of the product appearing (a die lands, a board unrolls, a chat line pops); emotes play their own sound in the stage. */
function useItemSound(item: ItemDef, on: boolean) {
  useEffect(() => {
    if (!on) return;
    if (item.category === "dice") playSfx("clack", { intensity: 0.7, delay: 0.1 });
    else if (item.category === "board") playSfx("fxWhoosh", { intensity: 0.5, delay: 0.05 });
    else if (item.category === "chat" || item.category === "bubble") playSfx("chat", { intensity: 0.6, delay: 0.1 });
    else if (item.category !== "emote") playSfx("fxSparkle", { intensity: 0.45, delay: 0.1 });
  }, [item.id, on]);
}

/**
 * The result: the item itself is the hero, with new / duplicate stated plainly. `compact` is the same record shown under
 * the table once the showcase is closed.
 */
export function DrawShowcase({ receipt, item, compact, canRepeat, repeatLabel, onRepeat, onClose, animate, level = 1, setLevel, wallet, stage3d = false }: {
  receipt: DrawReceipt; item: ItemDef; compact: boolean; canRepeat: boolean; repeatLabel: string; onRepeat: () => void; onClose: () => void; animate: boolean;
  level?: number; setLevel?: (lv: number) => void; wallet?: number;
  /** The item itself is on the 3D stage behind this panel (GACHA-ART-FINAL): no 2D hero, no second sound. */
  stage3d?: boolean;
}) {
  const duplicate = receipt.duplicateCoins > 0;
  const tier = item.tier as DrawTier;
  useItemSound(item, !compact && animate && !stage3d);
  if (stage3d && !compact) {
    // GACHA-ART-REFINE-2: no card over the item. Name, tier and type sit under the plinth on the stage itself; new / duplicate
    // is said once; Lv.1~3 is a small aside; the internal hand stays out of the main result (screen readers still get it).
    const kind = item.category === "dice" ? tr("주사위") : item.category === "board" ? tr("보드판") : "";
    return (
      <div className={`draw-result draw-result-stage tier-${tier} ${duplicate ? "duplicate" : "fresh"}`} role="group" aria-label={t("draw.result.aria")}>
        <p className="drs-meta"><span className="drs-tier">{tierLabel(tier)}</span>{kind && <> · {kind}</>}</p>
        <strong className="drs-name">{item.name}</strong>
        <p className={"drs-status" + (duplicate ? " dup" : "")}>
          <span className={"drs-pill " + (duplicate ? "dup" : "new")}>{duplicate ? t("draw.result.dup", { coins: receipt.duplicateCoins }) : t("draw.result.new")}</span>
          {duplicate && <span className="drs-coins" aria-hidden="true">{Array.from({ length: Math.min(5, Math.max(2, Math.ceil(receipt.duplicateCoins / 10))) }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</span>}
          {wallet !== undefined && <span className="drs-balance"> {t("draw.result.balance", { coins: wallet.toLocaleString(localeTag()) })}</span>}
        </p>
        <span className="sr-only">{HANDS[receipt.hand].title} {receipt.dice.join(" · ")}</span>
        {item.maxLevel > 1 && <div className="drs-levels"><LevelTabs item={item} level={level} setLevel={setLevel ?? (() => {})} /></div>}
        <div className="drs-actions">
          <button type="button" className="primary" disabled={!canRepeat} onClick={onRepeat}><RotateCcw size={15} aria-hidden="true" /> {repeatLabel}</button>
          <button type="button" className="ghost" onClick={onClose} autoFocus>{t("draw.batch.ok")}</button>
          {!duplicate && <a className="drs-equip" href="#inventory">{t("draw.result.equip")}</a>}
        </div>
      </div>
    );
  }
  return (
    <div className={`draw-result tier-${tier} cat-${item.category} ${duplicate ? "duplicate" : "fresh"} ${compact ? "compact" : "showcase"}${animate ? " reveal" : ""}${stage3d && !compact ? " on-stage" : ""}`} role={compact ? "status" : "group"} aria-label={compact ? undefined : t("draw.result.aria")}>
      {!compact && <div className="draw-showcase-stage" aria-hidden="true"><div className="draw-rays soft" /></div>}
      {!compact && !duplicate && <span className="draw-new-badge"><Sparkles size={12} aria-hidden="true" /> NEW</span>}
      {!compact && duplicate && <span className="draw-new-badge draw-dup-badge"><Coins size={12} aria-hidden="true" /> {t("draw.dup.stamp")}</span>}
      {compact ? (
        <span className="draw-result-art"><ItemThumb item={item} size={72} /></span>
      ) : (
        <span className={"draw-result-art big" + (stage3d ? " is-stage" : "")}>
          {stage3d ? (item.maxLevel > 1 ? <LevelTabs item={item} level={level} setLevel={setLevel ?? (() => {})} /> : null) : <RevealArt item={item} level={level} setLevel={setLevel ?? (() => {})} animate={animate} />}
          {duplicate && animate && <span className="draw-coin-fly" aria-hidden="true">{Array.from({ length: 3 + DRAW_TIERS.indexOf(tier) }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</span>}
        </span>
      )}
      <div className="draw-result-body">
        <span className={"draw-result-tag" + (duplicate ? " dup" : "")}>
          {duplicate ? <><Coins size={13} aria-hidden="true" /> {t("draw.result.dup", { coins: receipt.duplicateCoins })}</> : t("draw.result.new")}
        </span>
        <strong>{item.name}</strong>
        <p>
          <span className={"tier-chip tier-" + tier}>{tierLabel(tier)}</span> {HANDS[receipt.hand].title} <ReceiptDice receipt={receipt} />
          <span className="sr-only"> {receipt.dice.join(" · ")}</span>
        </p>
        <small>
          {duplicate ? t("draw.result.dupNote") : t("draw.result.newNote")}
          {wallet !== undefined && <> · {t("draw.result.balance", { coins: wallet.toLocaleString(localeTag()) })}</>}
        </small>
        {!compact && (
          <div className="draw-showcase-actions">
            <button type="button" className="primary" disabled={!canRepeat} onClick={onRepeat}><RotateCcw size={15} aria-hidden="true" /> {repeatLabel}</button>
            {!duplicate && <a className="secondary button-link" href="#inventory"><Package size={15} aria-hidden="true" /> {t("draw.result.equip")}</a>}
            <button type="button" className="secondary" onClick={onClose} autoFocus>{t("draw.batch.ok")}</button>
          </div>
        )}
      </div>
    </div>
  );
}
