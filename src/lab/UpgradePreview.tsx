import { useMemo, useState } from "react";
import { ITEMS, type ItemDef } from "../economy/live/catalog";
import { ItemStage, ItemThumb, LevelTabs, tierLabel } from "../shell/ItemViews";

/**
 * ADMIN-TEST-CENTER-1: dice and boards at every upgrade level, as the shop's item stage plays them (the same ItemStage,
 * LevelTabs and ItemThumb), plus all levels side by side. Nothing is owned, bought, upgraded or saved.
 */
const CATS = [["dice", "주사위"], ["board", "보드판"]] as const;

export function UpgradePreview() {
  const [category, setCategory] = useState<"dice" | "board">("dice");
  const pool = useMemo(() => ITEMS.filter((i) => i.category === category && i.maxLevel > 1), [category]);
  const [itemId, setItemId] = useState("");
  const item: ItemDef | undefined = pool.find((i) => i.id === itemId) ?? pool[0];
  const [level, setLevel] = useState(1);
  const [replay, setReplay] = useState(0);
  return (
    <section aria-label="강화 단계 미리보기" data-testid="upgrade-preview">
      <h2>주사위·보드판 강화 단계 <small>(상점 상세와 같은 무대 · 소유·구매·강화와 무관)</small></h2>
      <div className="row chips" role="group" aria-label="종류">
        {CATS.map(([c, label]) => <button key={c} type="button" aria-pressed={category === c} onClick={() => { setCategory(c); setItemId(""); setLevel(1); }}>{label}</button>)}
      </div>
      <div className="row">
        <label>상품 <select value={item?.id ?? ""} onChange={(e) => { setItemId(e.target.value); setLevel(1); }}>
          {pool.map((i) => <option key={i.id} value={i.id}>{i.name} · {tierLabel(i.tier)}</option>)}
        </select></label>
      </div>
      {item && <>
        <div data-testid="upgrade-stage" style={{ minWidth: 0 }}>
          <ItemStage key={item.id} item={item} level={level} replay={replay}
            levels={<LevelTabs item={item} level={level} setLevel={setLevel} onReplay={() => setReplay((n) => n + 1)} />} />
        </div>
        <div className="row" role="group" aria-label="모든 단계 비교" data-testid="upgrade-compare">
          {Array.from({ length: item.maxLevel }, (_, i) => i + 1).map((lv) => (
            <figure key={lv} style={{ margin: 0, textAlign: "center" }}>
              <ItemThumb item={item} level={lv} size={96} />
              <figcaption>Lv.{lv}</figcaption>
            </figure>
          ))}
        </div>
      </>}
    </section>
  );
}
