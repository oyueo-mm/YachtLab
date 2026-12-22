import { useState } from "react";
import { Check, Store } from "lucide-react";
import { CATEGORIES, ITEMS, itemById, isDefaultItem, type ItemCategory, type ItemDef } from "../../economy/live/catalog";
import type { Snapshot } from "../../identity/economy-client";
import { ItemStage, ItemThumb, LevelTabs, tierLabel } from "../../shell/ItemViews";
import type { Route } from "../../routes";
import { tr } from "../../i18n/tm";

const MANY = { emote: "emotes", chat: "chats" } as const;

/**
 * Inventory, candidate C: a locker. Nine hooks show what is worn now, all at once; touching a hook shows that piece large and lays the owned
 * pieces of the same kind next to it. Touching one of those wears it. No tabs, filters or second page. Changes stay on this comparison page.
 */
export default function LockerC({ snapshot, navigate }: { snapshot: Snapshot; navigate: (route: Route) => void }) {
  const [worn, setWorn] = useState(snapshot.loadout);
  const [slot, setSlot] = useState<ItemCategory>("dice");
  const [shown, setShown] = useState<string | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const ids = (c: ItemCategory): string[] => c === "emote" || c === "chat" ? worn[MANY[c]] : [worn[c]];
  const level0 = (i: ItemDef) => snapshot.inventory.find((o) => o.id === i.id)?.level ?? 1;
  const owned = ITEMS.filter((i) => i.category === slot && (isDefaultItem(i) || snapshot.inventory.some((o) => o.id === i.id) || ids(slot).includes(i.id)));
  const item = (shown && itemById(shown)?.category === slot ? itemById(shown) : itemById(ids(slot)[0])) ?? owned[0];
  const pick = (c: ItemCategory) => { setSlot(c); setShown(null); setLevel(null); };
  const wear = (i: ItemDef) => {
    setShown(i.id);
    setLevel(null);
    setWorn((w) => {
      if (slot !== "emote" && slot !== "chat") return { ...w, [slot]: i.id };
      const key = MANY[slot], list = w[key];
      return { ...w, [key]: list.includes(i.id) ? (list.length > 1 ? list.filter((x) => x !== i.id) : list) : [...list, i.id].slice(-snapshot.slots[slot]) };
    });
  };
  return (
    <section className="locker-c" aria-label={tr("인벤토리")}>
      <nav className="lk-hooks" aria-label={tr("장착 중")}>
        {CATEGORIES.map((c) => {
          const first = itemById(ids(c.id)[0]);
          return (
            <button key={c.id} type="button" aria-pressed={c.id === slot} data-tier={first?.tier} onClick={() => pick(c.id)}>
              <span className="lk-piece">{first && <ItemThumb item={first} size={58} />}</span><b>{c.label}</b>
              {(c.id === "emote" || c.id === "chat") && <small>{ids(c.id).length}/{snapshot.slots[c.id]}</small>}
            </button>
          );
        })}
      </nav>
      {item && (
        <div className="lk-stage" data-tier={item.tier}>
          <ItemStage key={item.id} item={item} level={level ?? level0(item)} levels={null} />
          <div className="lk-plate"><span>{tierLabel(item.tier)}</span><h1>{item.name}</h1><LevelTabs item={item} level={level ?? level0(item)} setLevel={setLevel} unlocked={level0(item)} /></div>
        </div>
      )}
      <ul className="lk-rack" aria-label={tr("보유")}>
        {owned.map((i) => (
          <li key={i.id}><button type="button" data-tier={i.tier} aria-pressed={ids(slot).includes(i.id)} onClick={() => wear(i)}>
            <span className="lk-piece"><ItemThumb item={i} size={72} /></span><b>{i.name}</b>{ids(slot).includes(i.id) && <Check size={18} aria-hidden="true" />}
          </button></li>
        ))}
        <li><button type="button" className="lk-more" onClick={() => navigate("shop")}><Store size={28} aria-hidden="true" /><b>{tr("상점")}</b></button></li>
      </ul>
    </section>
  );
}
