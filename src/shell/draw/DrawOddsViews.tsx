import { localeTag } from "../../i18n/locale";
import { t } from "../../i18n";
import { useState } from "react";
import { ChartNoAxesColumn, History } from "lucide-react";
import { shopDrawCost } from "../../economy/live/price-sheet";
import { DUPLICATE_COINS_BY_TIER, HANDS, mergedSeasonsAt, type DrawPool, type DrawReceipt, type DrawTier } from "../../economy/live/draw";
import { itemById } from "../../economy/live/catalog";
import { SEASONS, type SeasonId } from "../../economy/live/seasons";
import { Segmented, Sheet, Tabs } from "../../ui/kit";
import { categoryLabel, tierLabel } from "../ItemViews";
import { formatChance, oddsView } from "./odds-view";
import { tr } from "../../i18n/tm";
import { live } from "../../i18n/live";


const poolName = (pool: DrawPool) => pool === "standard" ? tr("일반 뽑기") : SEASONS[pool as SeasonId].name;
const when = live(() => (new Intl.DateTimeFormat(localeTag(), { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Seoul" })));

/**
 * The draw's main facts: cost, duplicate rule and a bar chart of the chance of each tier. The bar
 * length is the real share of all rolls. Hand odds, the judging order and every product's chance live
 * in the detail sheet ("확률 상세") so the main screen stays about the dice and the prize.
 */
export function DrawOddsCard({ pool, previousPool = false, now }: { pool: DrawPool; previousPool?: boolean | "pool1" | "pool2" | "pool3" | "pool4" | "pool5" | "pool6"; now?: number }) {
  const view = oddsView(pool, previousPool, now);
  const merged = previousPool === true || previousPool === "pool1" || pool !== "standard" ? [] : mergedSeasonsAt(now);
  const [open, setOpen] = useState(false);
  return (
    <section className="draw-intro draw-odds" aria-labelledby="draw-odds-title">
      <ul className="draw-facts">
        <li><b>{shopDrawCost()}{tr("코인")}</b><small>{tr("1회 비용")}</small></li>
        <li><b>{tr("중복")} {DUPLICATE_COINS_BY_TIER.common}~{DUPLICATE_COINS_BY_TIER.mythic.toLocaleString(localeTag())}{tr("코인")}</b><small>{tr("보유 상품이 나오면 등급별로")}</small></li>
      </ul>
      <div className="draw-odds-head">
        <h2 id="draw-odds-title">{tr("등급별 확률")}</h2>
        <button type="button" className="text-button draw-odds-open" onClick={() => setOpen(true)} aria-haspopup="dialog">
          <ChartNoAxesColumn size={15} aria-hidden="true" /> {tr("확률 상세")}
        </button>
      </div>
      <ul className="draw-tier-bars" aria-label={tr("등급별 확률")}>
        {view.tiers.map(({ tier, chance, items }) => (
          <li key={tier} data-tier={tier}>
            <span className={"tier-chip tier-" + tier}>{tierLabel(tier)}</span>
            <span className="draw-bar" aria-hidden="true"><i className={"tier-" + tier} style={{ width: `${(chance * 100).toFixed(3)}%` }} /></span>
            <b>{formatChance(chance)}</b>
            <small>{items.length}{tr("종")}</small>
          </li>
        ))}
      </ul>
      <DrawOddsSheet pool={pool} previousPool={previousPool} now={now} open={open} onClose={() => setOpen(false)} />
    </section>
  );
}

type OddsTab = "items" | "hands";
export function DrawOddsSheet({ pool, previousPool = false, now, open, onClose }: { pool: DrawPool; previousPool?: boolean | "pool1" | "pool2" | "pool3" | "pool4" | "pool5" | "pool6"; now?: number; open: boolean; onClose: () => void }) {
  const view = oddsView(pool, previousPool, now);
  const [tab, setTab] = useState<OddsTab>("items");
  const [tier, setTier] = useState<DrawTier | "all">("all");
  return (
    <Sheet open={open} onClose={onClose} title={tr("뽑기 확률 상세")} className="draw-odds-sheet">
      <p className="draw-odds-lead">{poolName(pool)} {tr("· 주사위 5개를 한 번 굴려 나온 족보가 등급을 정하고, 같은 등급의 상품은 모두 같은 확률이에요.")}{(!previousPool || previousPool === "pool3") && tr(" 주사위와 보드판만 나오고, 다른 상품은 상점에서 살 수 있어요.")}</p>
      <div className="draw-odds-nav">
        <Tabs label={tr("확률 보기")} value={tab} onChange={setTab} className="draw-odds-tabs"
          options={[{ value: "items" as OddsTab, label: tr("상품별 확률") }, { value: "hands" as OddsTab, label: tr("족보·판정 순서") }]} />
        {tab === "items" && <Segmented label={tr("등급")} value={tier} onChange={setTier} className="draw-odds-tiers"
          options={[{ value: "all" as const, label: tr("전체") }, ...view.tiers.map((t) => ({ value: t.tier, label: tierLabel(t.tier) }))]} />}
      </div>
      {tab === "items" ? <div className="draw-odds-panel" role="tabpanel" aria-label={tr("상품별 확률")}>
        {view.tiers.filter((t) => tier === "all" || t.tier === tier).map(({ tier, chance, items }) => (
          <table key={tier} className="draw-odds-table" data-tier={tier}>
            <caption><span className={"tier-chip tier-" + tier}>{tierLabel(tier)}</span> <b>{formatChance(chance)}</b> <small>· {items.length}{tr("종 · 상품당")} {formatChance(items.length ? chance / items.length : 0)}</small></caption>
            <thead><tr><th scope="col">{tr("상품")}</th><th scope="col">{tr("종류")}</th><th scope="col">{tr("획득 확률")}</th></tr></thead>
            <tbody>{items.map((item) => (
              <tr key={item.id} data-item={item.id}><th scope="row">{item.name}</th><td>{categoryLabel(item.category)}</td><td>{formatChance(item.chance)}</td></tr>
            ))}</tbody>
          </table>
        ))}
      </div> : <div className="draw-odds-panel" role="tabpanel" aria-label={tr("족보·판정 순서")}>
        <table className="draw-odds-table draw-hands-table">
          <thead><tr><th scope="col">{tr("판정 순서")}</th><th scope="col">{tr("족보")}</th><th scope="col">{tr("등급")}</th><th scope="col">{tr("확률")}</th><th scope="col">{tr("경우의 수")}</th></tr></thead>
          <tbody>{view.hands.map((h, i) => (
            <tr key={h.hand} data-hand={h.hand}><td>{i + 1}</td><th scope="row">{h.title}</th><td><span className={"tier-chip tier-" + h.tier}>{tierLabel(h.tier)}</span></td><td>{formatChance(h.chance)}<small className="draw-combos-inline">{h.combos.toLocaleString(localeTag())}/{view.combinations.toLocaleString(localeTag())}</small></td><td className="draw-combos">{h.combos.toLocaleString(localeTag())}/{view.combinations.toLocaleString(localeTag())}</td></tr>
          ))}</tbody>
        </table>
        <p className="draw-odds-note">{tr("위에서부터 먼저 맞는 족보 한 가지만 인정해요. 예를 들어 요트는 포카드·풀 하우스로 세지 않아요. 확률은 주사위 5개로 나올 수 있는")} {view.combinations.toLocaleString(localeTag())}{tr("가지 경우를 모두 세어 계산했어요.")}</p>
      </div>}
      <p className="draw-odds-version">{tr("확률표")} {view.version}</p>
    </Sheet>
  );
}

/** "최근 뽑기 기록": a history button that opens the server's recent receipts. */
export function DrawHistoryButton({ history }: { history: readonly DrawReceipt[] }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="secondary draw-history-open" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={tr("최근 뽑기 기록")}>
      <History size={16} aria-hidden="true" /> <span>{tr("기록")}</span>
    </button>
    <Sheet open={open} onClose={() => setOpen(false)} title={tr("최근 뽑기 기록")} className="draw-history-sheet">
      {history.length ? <ol className="draw-history">{history.map((entry) => {
        const tier = HANDS[entry.hand].tier;
        return <li key={entry.requestId} data-tier={tier}>
          <span className={"tier-chip tier-" + tier}>{tierLabel(tier)}</span>
          <span className="draw-history-main"><b>{itemById(entry.itemId)?.name ?? entry.itemId}</b><small>{HANDS[entry.hand].title} · {entry.dice.join(" ")}</small></span>
          <span className="draw-history-side"><span className={"draw-result-tag" + (entry.duplicateCoins ? " dup" : "")}>{entry.duplicateCoins ? tr("중복 +{duplicateCoins}코인", { duplicateCoins: entry.duplicateCoins }) : tr("새 상품")}</span><small><time dateTime={new Date(entry.at).toISOString()}>{when.format(entry.at)}</time></small></span>
        </li>;
      })}</ol> : <p className="draw-history-empty">{tr("아직 뽑기 기록이 없어요.")}</p>}
      {history.length > 0 && <p className="draw-history-note">{tr("최근 기록은 30회까지 보여요.")}</p>}
    </Sheet>
  </>;
}
