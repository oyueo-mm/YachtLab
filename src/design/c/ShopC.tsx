import { useMemo, useRef, useState } from "react";
import { Check, Coins, Gem, Sparkles } from "lucide-react";
import { CATEGORIES, ITEMS, itemById, sellableOn, isDefaultItem, isOnSale, type ItemCategory, type ItemDef } from "../../economy/live/catalog";
import { TIERS } from "../../economy/live/config";
import { shopPrice } from "../../economy/live/price-sheet";
import { ItemStage, ItemThumb, LevelTabs, tierLabel } from "../../shell/ItemViews";
import type { Snapshot } from "../../identity/economy-client";
import type { Route } from "../../routes";
import { tr } from "../../i18n/tm";

import { localeTag } from "../../i18n/locale";
const RANK = new Map(TIERS.map((t, i) => [t.id, i]));

/**
 * Shop, candidate C: a fitting room. The live preview is the page, not a dialog behind a card: touching a piece puts it on the table at
 * once, next to its price, and the shelf stays where it is. The shelf is sorted by rarity and each tier is one coloured band, so what is
 * rare is seen before a word is read. Prices and items are the live ones; on this comparison page a purchase only marks the piece.
 */
export default function ShopC({ snapshot, navigate }: { snapshot: Snapshot | null; navigate: (route: Route) => void }) {
  const [category, setCategory] = useState<ItemCategory>("dice");
  const shelf = useMemo(() => ITEMS.filter((i) => i.category === category && isOnSale(i) && !isDefaultItem(i) && sellableOn(i, Infinity) && (shopPrice(i, "coins") !== null || shopPrice(i, "gems") !== null)), [category]);
  const tiers = useMemo(() => [...new Set(shelf.map((i) => i.tier))].sort((a, b) => RANK.get(b)! - RANK.get(a)!), [shelf]);
  const [picked, setPicked] = useState<string | null>(null);
  const item = (picked && itemById(picked)?.category === category ? itemById(picked) : null) ?? shelf.find((i) => i.tier === tiers[0]) ?? null;
  const [level, setLevel] = useState(1);
  const [replay, setReplay] = useState(0);
  const [bought, setBought] = useState<ReadonlySet<string>>(() => new Set(snapshot?.inventory.map((i) => i.id)));
  const stage = useRef<HTMLDivElement>(null);
  const choose = (i: ItemDef) => { setPicked(i.id); setLevel(1); };
  const owned = (i: ItemDef) => bought.has(i.id) || !!snapshot?.inventory.some((o) => o.id === i.id);
  const pay = (i: ItemDef, currency: "coins" | "gems") => {
    const price = shopPrice(i, currency);
    return price === null || price === 0 ? null : (
      <button type="button" className={currency} onClick={() => setBought((s) => new Set(s).add(i.id))}>
        {currency === "coins" ? <Coins size={20} aria-hidden="true" /> : <Gem size={20} aria-hidden="true" />}<b>{price.toLocaleString(localeTag())}</b><span>{currency === "coins" ? tr("코인") : tr("보석")}</span>
      </button>
    );
  };
  return (
    <section className="shop-c" aria-label={tr("상점")}>
      {item && (
        <div className="sp-room" data-tier={item.tier} ref={stage}>
          <div className="sp-stage"><ItemStage key={item.id} item={item} level={level} replay={replay} levels={null} /></div>
          <div className="sp-plate">
            <p className="sp-tier">{tierLabel(item.tier)}</p>
            <h1>{item.name}</h1>
            <LevelTabs item={item} level={level} setLevel={setLevel} onReplay={() => setReplay((n) => n + 1)} />
            <div className="sp-buy">{owned(item) ? <p><Check size={20} aria-hidden="true" /> {tr("보유")}</p> : <>{pay(item, "coins")}{pay(item, "gems")}</>}</div>
          </div>
        </div>
      )}
      <div className="sp-shelf">
        <nav className="sp-cats" aria-label={tr("상품군")}>
          {CATEGORIES.map((c) => <button key={c.id} type="button" aria-pressed={c.id === category} onClick={() => { setCategory(c.id); setPicked(null); setLevel(1); }}>{c.label}</button>)}
          <button type="button" className="sp-draw" onClick={() => navigate("draw")}><Sparkles size={16} aria-hidden="true" /> {tr("뽑기")}</button>
        </nav>
        {tiers.map((tier) => (
          <section key={tier} className="sp-band" data-tier={tier} aria-label={tierLabel(tier)}>
            <h2>{tierLabel(tier)}</h2>
            <ul>
              {shelf.filter((i) => i.tier === tier).map((i) => (
                <li key={i.id}>
                  <button type="button" aria-pressed={i.id === item?.id} onClick={() => choose(i)}>
                    <span className="sp-thumb"><ItemThumb item={i} size={84} /></span>
                    <span className="sp-name">{i.name}</span>
                    {owned(i) ? <span className="sp-price"><Check size={13} aria-hidden="true" /> {tr("보유")}</span> : <Price item={i} />}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}

function Price({ item }: { item: ItemDef }) {
  const coins = shopPrice(item, "coins"), gems = shopPrice(item, "gems");
  return coins !== null ? <span className="sp-price"><Coins size={13} aria-hidden="true" /> {coins.toLocaleString(localeTag())}</span> : gems !== null ? <span className="sp-price"><Gem size={13} aria-hidden="true" /> {gems.toLocaleString(localeTag())}</span> : null;
}
