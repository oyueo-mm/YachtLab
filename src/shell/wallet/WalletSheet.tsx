import { localeTag } from "../../i18n/locale";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Coins, Gem, Store } from "lucide-react";
import { Sheet } from "../../ui/kit";
import { BrandMark } from "../../ui/BrandLoading";
import { LEDGER_HISTORY, economy, economyHistory, type Snapshot } from "../../identity/economy-client";
import type { Route } from "../../routes";
import "./wallet.css";
import { tr } from "../../i18n/tm";
import { live } from "../../i18n/live";


/**
 * QUEST-WALLET (NEXT-1 §6, D-273~274): the header balance opens this wallet sheet — balances, the recent coin and gem
 * history (moved here from the quest page), and the longer history on request. A right-hand drawer on PC and a bottom
 * sheet on phones (the shared `Sheet`). Display only: every row is a server ledger row; nothing is computed or deleted
 * here. Works the same for a member and for the guest wallet (GUEST-I), because both read the same snapshot shape.
 */
export type LedgerRow = Snapshot["ledger"][number];
export type LedgerFilter = "all" | "earn" | "spend";
/** Rows shown before "전체 내역 보기". */
export const RECENT_ROWS = 10;

export const isSpend = (row: LedgerRow) => row.coins < 0 || row.gems < 0;
export function filterLedger(rows: readonly LedgerRow[], filter: LedgerFilter) {
  return filter === "all" ? [...rows] : rows.filter((row) => (filter === "spend" ? isSpend(row) : !isSpend(row) && (row.coins > 0 || row.gems > 0)));
}
const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toLocaleString(localeTag());
const stamp = live(() => (new Intl.DateTimeFormat(localeTag(), { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })));
/** "11. 29. 17:05" in Korean time (the economy day is KST). */
export const ledgerTime = (at: number) => (at > 1e11 ? stamp.format(at) : "");

const FILTERS: [LedgerFilter, string][] = live(() => ([["all", tr("전체")], ["earn", tr("획득")], ["spend", tr("사용")]]));

export function WalletSheet({ open, onClose, server, snapshot, guest, navigate }: {
  open: boolean; onClose: () => void; server: string | null; snapshot: Snapshot | null; guest: boolean; navigate: (route: Route) => void;
}) {
  const [fresh, setFresh] = useState<Snapshot | null>(null);
  const [full, setFull] = useState<LedgerRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<LedgerFilter>("all");
  const listRef = useRef<HTMLUListElement>(null);
  // each opening reads the balance again (a match reward may have arrived since the header loaded it)
  useEffect(() => {
    if (!open || !server) return;
    let alive = true;
    setError("");
    void economy(server).then((s) => { if (alive) setFresh(s); }).catch(() => undefined);
    return () => { alive = false; };
  }, [open, server]);
  useEffect(() => {
    if (open) return;
    setFull(null);
    setFilter("all");
    setLoading(false);
  }, [open]);
  const snap = fresh ?? snapshot;
  const rows = useMemo(() => filterLedger(full ?? snap?.ledger ?? [], filter), [full, snap, filter]);
  const shown = full ? rows : rows.slice(0, RECENT_ROWS);
  const loadAll = async () => {
    if (!server) return;
    setLoading(true);
    setError("");
    try {
      const s = await economyHistory(server);
      setFresh(s);
      setFull(s.ledger);
      requestAnimationFrame(() => listRef.current?.focus());
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("내역을 불러오지 못했어요."));
    } finally {
      setLoading(false);
    }
  };
  const go = (route: Route) => { onClose(); navigate(route); };
  const wallet = snap?.wallet;
  return (
    <Sheet open={open} onClose={onClose} title={guest ? tr("게스트 지갑") : tr("내 지갑")} className="wallet-sheet">
      {open && <div className="wallet-body">
        <div className="wallet-balances" role="group" aria-label={tr("보유 재화")}>
          <div className="wallet-balance coin">
            <Coins size={22} aria-hidden="true" />
            <span>{tr("코인")}</span>
            <b data-testid="wallet-coins">{wallet ? wallet.coins.toLocaleString(localeTag()) : "–"}</b>
          </div>
          <div className="wallet-balance gem">
            <Gem size={22} aria-hidden="true" />
            <span>{tr("보석")}</span>
            <b data-testid="wallet-gems">{wallet ? wallet.gems.toLocaleString(localeTag()) : "–"}</b>
          </div>
        </div>
        {guest && <p className="wallet-guest">{tr("이 브라우저에 저장된 게스트 지갑이에요. 마지막 활동 후 180일이 지나면 삭제되니, 로그인해서 계정에 보관하세요.")}</p>}
        <div className="wallet-history-head">
          <h3 id="wallet-history-title">{full ? tr("전체 내역") : tr("최근 내역")}</h3>
          <div className="wallet-filter" role="radiogroup" aria-label={tr("내역 종류")}>
            {FILTERS.map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={filter === id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </div>
        </div>
        {!snap ? (
          <p className="econ-note" role="status"><BrandMark /> {tr("불러오는 중…")}</p>
        ) : (
          <ul ref={listRef} tabIndex={-1} className="wallet-ledger" aria-labelledby="wallet-history-title">
            {shown.length === 0 && <li className="wallet-empty">{filter === "all" ? tr("아직 내역이 없어요.") : filter === "earn" ? tr("획득 내역이 없어요.") : tr("사용 내역이 없어요.")}</li>}
            {shown.map((row) => {
              const spend = isSpend(row);
              return (
                <li key={row.id} className={spend ? "spend" : "earn"}>
                  <span className="wallet-kind" aria-hidden="true">{spend ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />}</span>
                  <span className="wallet-what">
                    <strong>{row.label}</strong>
                    <small>
                      <span className="sr-only">{spend ? tr("사용") : tr("획득")} · </span>
                      {ledgerTime(row.at) && <span className="wallet-time">{ledgerTime(row.at)}</span>}
                      <span className="wallet-after">{tr("잔액")} {[row.coins !== 0 || row.gems === 0 ? tr("{p0}코인", { p0: row.coinsAfter.toLocaleString(localeTag()) }) : "", row.gems !== 0 ? tr("{p0}보석", { p0: row.gemsAfter.toLocaleString(localeTag()) }) : ""].filter(Boolean).join(" · ")}</span>
                    </small>
                  </span>
                  <span className="wallet-amount">
                    {row.coins !== 0 && <span className="coin"><Coins size={14} aria-hidden="true" />{signed(row.coins)}<span className="sr-only">{tr("코인")}</span></span>}
                    {row.gems !== 0 && <span className="gem"><Gem size={14} aria-hidden="true" />{signed(row.gems)}<span className="sr-only">{tr("보석")}</span></span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {error && <p className="error-message" role="alert">{error}</p>}
        {snap && !full && <button type="button" className="secondary wallet-more" disabled={loading} onClick={() => void loadAll()}>
          {loading ? tr("불러오는 중…") : tr("전체 내역 보기")}
        </button>}
        {full && <p className="wallet-foot">{full.length >= LEDGER_HISTORY ? tr("가장 최근 {LEDGER_HISTORY}건까지 보여요.", { LEDGER_HISTORY }) : tr("내역 {p0}건", { p0: full.length })}</p>}
        <button type="button" className="text-button wallet-shop" onClick={() => go("shop")}><Store size={16} aria-hidden="true" /> {tr("상점 가기")}</button>
      </div>}
    </Sheet>
  );
}
