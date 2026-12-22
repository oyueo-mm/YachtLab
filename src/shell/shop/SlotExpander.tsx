import { useState } from "react";
import { Coins, Gem } from "lucide-react";
import { ConfirmDialog, ConfirmSummary } from "../../ui/ConfirmDialog";
import { shopSlotPrice, shopSlotRange } from "../../economy/live/price-sheet";
import { tr } from "../../i18n/tm";
import { live } from "../../i18n/live";


import { localeTag } from "../../i18n/locale";
export type SlotKind = "emote" | "chat";
const NAME: Record<SlotKind, string> = live(() => ({ emote: tr("이모티콘"), chat: tr("채팅") }));
const fmt = (n: number) => n.toLocaleString(localeTag());

/**
 * INVENTORY-SLOT-1: the one slot-expansion control, used by the shop and by the inventory's 이모티콘·채팅 tabs.
 * It only presents the existing server price sheet (shopSlotPrice / shopSlotRange); the purchase itself is the
 * caller's `onBuy`, which sends expectedPrice + configVersion exactly as the shop always did. Nothing here changes
 * a price or a maximum.
 */
export function SlotExpander({ kind, have, wallet, ready, busy, confirm = false, onBuy }: {
  kind: SlotKind;
  have: number;
  wallet: { coins: number; gems: number };
  /** false until the server snapshot is loaded (prices could be stale) */
  ready: boolean;
  busy: boolean;
  /** ask first (inventory) or buy directly (the shop's established flow) */
  confirm?: boolean;
  onBuy: (currency: "coins" | "gems", price: number) => void;
}) {
  const [pending, setPending] = useState<{ currency: "coins" | "gems"; price: number } | null>(null);
  const { max } = shopSlotRange(kind);
  const coins = shopSlotPrice(kind, have, "coins");
  const gems = shopSlotPrice(kind, have, "gems");
  const label = NAME[kind];
  if (coins === null && gems === null) return <span className="shop-owned">{label} {tr("슬롯 최대 (")}{have}/{max})</span>;
  const request = (currency: "coins" | "gems", price: number) => (confirm ? setPending({ currency, price }) : onBuy(currency, price));
  const balance = pending ? wallet[pending.currency] : 0;
  const unit = pending?.currency === "coins" ? tr("코인") : tr("보석");
  return (
    <span className="slot-expander">
      <span className="slot-change" aria-label={tr("{label} 슬롯 {have}개에서 {p2}개로", { label, have, p2: have + 1 })}>
        {tr("슬롯")} <b>{have}</b> → <b>{have + 1}</b> <small>{tr("(최대")} {max})</small>
      </span>
      <span className="shop-buy">
        {coins !== null && (
          <button type="button" className="secondary" disabled={busy || !ready || wallet.coins < coins} onClick={() => request("coins", coins)} aria-label={tr("{label} 슬롯 코인 구매", { label })}>
            <Coins size={14} aria-hidden="true" /> {fmt(coins)}
          </button>
        )}
        {gems !== null && (
          <button type="button" className="secondary" disabled={busy || !ready || wallet.gems < gems} onClick={() => request("gems", gems)} aria-label={tr("{label} 슬롯 보석 구매", { label })}>
            <Gem size={14} aria-hidden="true" /> {fmt(gems)}
          </button>
        )}
      </span>
      {confirm && (
        <ConfirmDialog
          open={!!pending}
          title={tr("슬롯을 늘릴까요?")}
          message={pending ? tr("{label} 슬롯이 {have}개에서 {p2}개가 돼요. 가격은 서버에서 한 번 더 확인해요.", { label, have, p2: have + 1 }) : ""}
          confirmLabel={tr("슬롯 늘리기")}
          cancelLabel={tr("취소")}
          confirmDisabled={!pending || busy || balance < (pending?.price ?? 0)}
          onCancel={() => setPending(null)}
          onConfirm={() => {
            const p = pending;
            setPending(null);
            if (p) onBuy(p.currency, p.price);
          }}
        >
          {pending && (
            <ConfirmSummary
              name={tr("{label} 슬롯 +1", { label })}
              rows={[
                { label: tr("슬롯 수"), value: `${have}개 → ${have + 1}개 (최대 ${max})`, tone: "strong" },
                { label: tr("필요 {unit}", { unit }), value: `${unit} ${fmt(pending.price)}` },
                { label: tr("보유 {unit}", { unit }), value: fmt(balance) },
                { label: tr("구매 후 잔액"), value: balance >= pending.price ? `${unit} ${fmt(balance - pending.price)}` : tr("부족"), tone: balance >= pending.price ? undefined : "short" },
              ]}
              note={balance < pending.price ? tr("{unit}이 {p1}개 부족해요.", { unit, p1: fmt(pending.price - balance) }) : undefined}
            />
          )}
        </ConfirmDialog>
      )}
    </span>
  );
}
