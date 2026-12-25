import { localeTag } from "../i18n/locale";
import { useBackDismiss } from "./nav-history";
import { useActivityDialog } from "./activity-visible";
import { Select } from "../ui/kit";
import ShopRail from "./ShopRail";
import DrawPanel from "./DrawPanel";
import { DrawOddsCard } from "./draw/DrawOddsViews";
import { COLLECTIONS, collectionProgress, collectionsOf, synergyOf } from "../economy/live/collections";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Award, Backpack, Check, CircleHelp, Coins, Compass, Dices, Gem, Grid2x2, MessageCircle, MessageSquareText, Signature, Smile, UserRound, RotateCcw, Star, Search, SlidersHorizontal, Sparkles, Store, Trash2, X } from "lucide-react";
import { Coach, useCoach, type CoachStep } from "../ui/Coach";
import { INVENTORY_STEPS } from "../ui/feature-guides";
import { DUPLICATE_COINS_BY_TIER } from "../economy/live/draw";
import { shopDrawCost, shopPrice, shopSlotPrice, shopSlotRange, shopUpgradeCost } from "../economy/live/price-sheet";
import { ACHIEVEMENTS, ECONOMY, SLOTS, TIERS, type TierId } from "../economy/live/config";
import { QUICK_DEFAULT, normalizeQuick, replaceQuick, splitByKind } from "../social/quick";
import { t } from "../i18n";
import { CATEGORIES, DEFAULT_LOADOUT, ITEMS, SINGLE_SLOTS, isOnSale, itemById, lookAt, publicLook, sellableOn, slotPool, upgradeSupportedOn, type ItemCategory, type ItemDef, type Loadout } from "../economy/live/catalog";
import { createAutosaver, type Autosaver, type AutosaveStatus } from "./shop/loadout-autosave";
import { cue } from "../feedback/feedback";
import { EconomyError, buy, buySlot, claimStarter, economy, guestWallet, saveLoadout, setGuestWallet, signedIn, upgrade, walletReady, type Snapshot } from "../identity/economy-client";
import { serverFeatures } from "../online/client";
import { PlayerTag, boardTheme } from "../play/Looks";
import { DieIcon } from "../Dice";
import { ConfirmDialog, ConfirmSummary } from "../ui/ConfirmDialog";
import { SlotExpander } from "./shop/SlotExpander";
import { InvOrder, arrayMove } from "./shop/InvOrder";
import { SwapDialog, type SwapEntry } from "./shop/SwapDialog";
import { EmoteFace } from "../play/EmoteGlyph";
import { BrandMark } from "../ui/BrandLoading";
import { Tooltip } from "../ui/Tooltip";
import { motionLevel, useSettings } from "../settings";
import { useNickname } from "../identity/display-name";
import { nextDieOf } from "../dice3d/next/rollout";
import { bubbleOf } from "../play/next-looks";
import { DiceFace, ItemStage, ItemThumb, LevelTabs, categoryLabel, tierLabel } from "./ItemViews";
import { PromoCarousel } from "./shop/PromoCarousel";
import { EDITOR_PICKS, EMPTY_QUERY, PRICE_BANDS, SORTS, filterItems, isFiltered, matchesText, newRail, promoSlides, sortItems, themeProgress, type OwnFilter, type PriceFilter, type ShopQuery } from "./shop/curation";
import { count, who } from "../analytics/play-stats";
import { statKey } from "../analytics/play-stats-contract";
import { groupCounts, groupsFor, inGroup, isNewItem } from "./shop/social-groups";
import { favoritesFirst, loadFavorites, storeFavorites, toggleFavorite } from "./shop/favorites";
import { MAX_PRESETS, accountOf, applyPreset, loadPresets, storePresets, type Preset } from "./shop/presets";
import { starterChoices } from "../economy/live/starter";
import "./shop/shop.css";
import type { Route } from "../routes";
import "./shop-browse.css";
import "./shop/mobile-shop.css";
import { session, signInAvailable, startSignIn } from "../identity/account-client";
import { clearResume, peekResume, saveResume, type ShopResume } from "./login-resume";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * Phase 5/6 pages: 상점 (shop), 인벤토리 (inventory / equip / upgrade), 퀘스트, 업적. Separate pages,
 * the same quiet page layout as the profile. Everything shown comes from the server snapshot.
 */
type Go = (r: Route) => void;

/** DESIGN-REVIEW-1: shop of candidate C, only on a comparison page of the admin lab. */

export function useEconomy(server: string | null) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Responses can arrive out of order (a slow GET after a newer save). Each request takes a number when it
  // starts; a reply is shown only if no later-started request has already been shown (1-D review M-1).
  const seq = useRef(0);
  const shown = useRef(0);
  // The snapshot shown last, readable before React has re-rendered with it: a tap that lands between a reply
  // and that render must build on the reply, not on the snapshot its handler was drawn with.
  const newest = useRef<Snapshot | null>(null);
  const latestSnap = useCallback(() => newest.current, []);
  const begin = useCallback(() => ++seq.current, []);
  // GUEST-I: whether this server keeps a guest wallet for a signed-out browser (features.guestWallet)
  const [guestOn, setGuestOn] = useState(() => walletReady(server) && !signedIn());
  useEffect(() => {
    if (!server) return;
    let alive = true;
    void serverFeatures(server).then((f) => {
      setGuestWallet(server, !!f.guestWallet);
      if (alive) setGuestOn(!!f.guestWallet);
    });
    return () => {
      alive = false;
    };
  }, [server]);
  const commit = useCallback((n: number, s: Snapshot) => {
    if (n < shown.current) return false;
    shown.current = n;
    newest.current = s;
    setSnap(s);
    return true;
  }, []);
  /** A snapshot another panel already got from the server (draws): the newest one from now on. */
  const replace = useCallback((s: Snapshot) => void commit(begin(), s), [begin, commit]);
  const load = useCallback(async (clearError = true) => {
    if (!server || !walletReady(server)) return;
    const n = begin();
    try {
      commit(n, await economy(server));
      if (clearError) setError("");
    } catch (error) {
      if (clearError) setError(error instanceof Error ? error.message : String(error));
    }
  }, [server, begin, commit, guestOn]);
  useEffect(() => { void load(); }, [load]);
  /** Run one server action; the new snapshot replaces the old one. */
  const act = async (fn: () => Promise<Snapshot>, ok?: string) => {
    setBusy(true);
    setError("");
    const n = begin();
    try {
      commit(n, await fn());
      cue("confirm"); // FEEDBACK-1: only after the server answered (a failed request below plays nothing)
      return ok ?? "";
    } catch (e) {
      setError(e instanceof EconomyError ? e.message : String(e));
      if (e instanceof EconomyError && e.code !== "NETWORK") await load(false);
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { snap, error, busy, act, load, latestSnap, replace, begin, commit };
}

export function Gate({ server, go, children }: { server: string | null; go: Go; children: React.ReactNode }) {
  if (!server)
    return <p className="econ-note">{tr("온라인 서버에 연결되어 있지 않아요.")}</p>;
  if (!walletReady(server))
    return (
      <div className="econ-gate">
        <p>{tr("코인·보석·퀘스트·업적·아이템은 로그인한 회원의 서버 검증 경기로만 쌓여요.")}</p>
        <button type="button" className="primary" onClick={() => go("profile")}>
          {tr("프로필에서 로그인하기")}
        </button>
      </div>
    );
  return <>{guestWallet(server) && <GuestWalletNote server={server} go={go} />}{children}</>;
}

/**
 * GUEST-I (OWNER 2026-11-29, D-192·D-194): what a guest wallet is, how long it is kept and when it can be lost — stated
 * plainly, once per page, with the way to keep it (sign in). No pressure, no "missed" amounts.
 */
export function GuestWalletNote({ server, go }: { server: string | null; go: Go }) {
  if (!guestWallet(server)) return null;
  return (
    <div className="econ-note guest-wallet-note" role="note">
      {/* UX-AUDIT-1 (F-07, D-1291): the two facts a guest must know (where it is kept, when it is deleted) stay in one line;
          the full wording and the privacy notice are one tap away. Nothing was removed. */}
      <p><b>{tr("게스트 지갑")}</b> {tr("· 이 브라우저에만 저장돼요. 180일 동안 활동이 없으면 삭제돼요.")}</p>
      <details className="guest-wallet-privacy">
        <summary>{tr("자세히·개인정보 처리 안내")}</summary>
        <p>{tr("로그인하지 않아도 서버가 확인한 온라인 경기 보상이 이 브라우저의 게스트 지갑에 쌓이고, 상점과 인벤토리를 그대로 쓸 수 있어요.")}</p>
        <p>{tr("게스트 지갑은 이 브라우저에 저장된 열쇠로만 찾을 수 있어요. 브라우저 데이터를 지우거나 다른 기기·브라우저를 쓰면 다시 찾을 수 없고, 마지막 활동 후 180일이 지나면 삭제돼요. 로그인하면 지금까지 모은 재화·아이템·진행도를 계정에 보관하고 다른 기기에서도 이어서 즐길 수 있어요.")}</p>
        <h3 className="guest-wallet-privacy-title">{tr("개인정보 처리 안내")}</h3>
        <GuestWalletPrivacy />
      </details>
      <button type="button" className="secondary" onClick={() => go("profile")}>{tr("로그인하고 계정에 보관하기")}</button>
    </div>
  );
}

/**
 * The privacy notice of the guest wallet (retention policy R21; OWNER 2026-11-29: 180-day retention, tell users
 * about retention and possible loss, reflect it in the privacy policy). Shown wherever the guest wallet is on, and
 * the same text goes into the full privacy policy when that is published.
 */
export function GuestWalletPrivacy() {
  return (
    <dl className="guest-wallet-privacy-body">
      <dt>{tr("저장하는 정보")}</dt>
      <dd>{tr("이 브라우저에서 만든 무작위 게스트 키의 해시(가명 게스트 ID), 게스트 재화 잔액과 지급·사용 내역, 보유 아이템, 퀘스트 진행, 보상을 받은 경기 ID, 오프라인 경기 티켓, 같은 날 같은 상대 보상 상한을 위한 상대의 게스트 ID 또는 회원 ID(지난 날짜분은 다음 이용 때 지워지고, 이용이 없으면 지갑과 함께 삭제돼요). 계정에 연결하면 연결한 계정 ID도 저장해요. 이메일·이름·IP 주소는 게스트 지갑에 저장하지 않아요.")}</dd>
      <dt>{tr("목적")}</dt>
      <dd>{tr("로그인 전 재화 보관, 계정 연결, 중복 지급과 부정 획득 방지.")}</dd>
      <dt>{tr("보존 기간")}</dt>
      <dd>{tr("마지막 적립·사용 후 180일 동안 활동이 없으면 삭제해요(계정으로 옮기는 중에는 삭제하지 않아요). 계정에 연결하면 재화·아이템·늘린 슬롯을 계정으로 옮겨요(장착 조합은 계정의 것을 그대로 써요). 중복 지급을 막기 위한 지급·사용 내역, 경기 ID, 퀘스트 진행, 티켓과 연결한 계정 ID는 게스트 쪽에 남고, 연결한 계정을 탈퇴할 때 함께 삭제돼요. 게스트 기록을 계정으로 가져간 적이 있으면, 다른 계정이 같은 기록을 다시 가져가지 못하게 하는 연결 표시는 180일 삭제 뒤에도 그 계정을 탈퇴할 때까지 남아요.")}</dd>
      <dt>{tr("유실 가능성")}</dt>
      <dd>{tr("게스트 키는 이 브라우저에만 있어요. 브라우저 데이터를 지우거나 다른 기기·브라우저를 쓰면 게스트 재화를 다시 찾을 수 없고, 180일 동안 활동이 없으면 삭제돼요. 로그인하면 계정에 보관돼요.")}</dd>
    </dl>
  );
}

/**
 * Shown only when a guest tries something that changes their items (buy, draw, upgrade, equip).
 * Browsing, previews and odds never ask. `resume` is the view to come back to after signing in.
 */
export function LoginPrompt({ server, action, resume, onClose, go }: { server: string | null; action: string; resume: Omit<ShopResume, "at">; onClose: () => void; go: Go }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  useActivityDialog(dialog);
  useEffect(() => {
    let alive = true;
    void signInAvailable(server).then((ok) => alive && setAvailable(ok));
    return () => {
      alive = false;
    };
  }, [server]);
  const signIn = async () => {
    if (!server) return;
    saveResume(resume);
    try {
      await startSignIn(server);
    } catch (e) {
      clearResume();
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <dialog ref={dialog} className="modal login-prompt" aria-labelledby="login-prompt-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2 id="login-prompt-title">{action}{tr("하려면 로그인이 필요해요")}</h2>
      <p>{tr("코인·보석과 아이템은 계정에 저장돼요. 로그인한 뒤 이 화면으로 돌아오고, 최신 가격과 잔액을 확인한 다음 다시 한 번 확인을 눌러야 구매돼요.")}</p>
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="login-prompt-actions">
        {available ? (
          <button type="button" className="primary" onClick={() => void signIn()}>{tr("Google로 로그인")}</button>
        ) : (
          <button type="button" className="primary" onClick={() => { onClose(); go("account"); }} disabled={available === null}>
            {available === null ? tr("확인 중…") : tr("로그인 화면으로")}
          </button>
        )}
        <button type="button" className="secondary" onClick={onClose}>{tr("계속 둘러보기")}</button>
      </div>
    </dialog>
  );
}

const ownedMap = (snap: Snapshot | null) => new Map((snap?.inventory ?? []).map((i) => [i.id, i.level]));
const fmt = (n: number) => n.toLocaleString(localeTag());
const saleDate = live(() => (new Intl.DateTimeFormat(localeTag(), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" })));
type Owned = ReadonlyMap<string, number>;
const isOwned = (i: ItemDef, owned: Owned) => i.acquisition === "default" || owned.has(i.id);
const listKey = (c: ItemCategory) => (c === "emote" ? "emotes" : "chats") as "emotes" | "chats";
/** Is the item worn in this loadout? (emotes / chats: in the list; others: the single slot) */
function wears(loadout: Loadout | null | undefined, i: ItemDef) {
  if (!loadout) return false;
  if (i.category === "emote") return loadout.emotes.includes(i.id);
  if (i.category === "chat") return loadout.chats.includes(i.id);
  return loadout[i.category as (typeof SINGLE_SLOTS)[number]] === i.id;
}

/**
 * Card in a grid or rail. The look comes first (large static thumbnail — never a renderer); below it only
 * name, tier, level range and price / ownership. Tapping opens the detail with the live preview.
 */
function ItemCard({ item, owned, level, badge, price, equipped, action, onOpen, preparing = false, fresh = false, favorite }: { item: ItemDef; owned: boolean; level: number; badge?: string; price?: React.ReactNode; equipped?: boolean; action?: React.ReactNode; onOpen: () => void; preparing?: boolean; fresh?: boolean; /** Inventory only: undefined = no star, otherwise the toggle. */ favorite?: { on: boolean; toggle: () => void } }) {
  return (
    <li className={"item-card tier-" + item.tier + (owned ? " owned" : "") + (equipped ? " equipped" : "")} data-item={item.id} data-cat={item.category}>
      <button type="button" className="item-card-button" onClick={onOpen} aria-label={tr("{name} 자세히", { name: item.name })}>
        <span className="item-card-art">
          <ItemThumb item={item} level={level} size={76} />
          {equipped && <span className="item-card-flag">{tr("장착 중")}</span>}
          {!equipped && owned && item.acquisition !== "default" && <span className="item-card-flag owned"><Check size={11} aria-hidden="true" /> {tr("보유")}</span>}
        </span>
        <span className="item-card-name">{item.name}</span>
        <span className="item-card-meta">
          <span className={"tier-chip tier-" + item.tier}>{tierLabel(item.tier)}</span>
          {preparing && <span className="lv-chip">{tr("준비 중")}</span>}
          {fresh && <span className="lv-chip new-chip">{t("sgroup.new")}</span>}
          {item.maxLevel > 1 && <span className="lv-chip">Lv.{owned ? level : 1}/{item.maxLevel}</span>}
        </span>
        {badge ? <span className="item-card-badge">{badge}</span> : price}
      </button>
      {favorite && (
        <button type="button" className={"item-fav" + (favorite.on ? " on" : "")} aria-pressed={favorite.on} aria-label={t(favorite.on ? "inv.favToggleOff" : "inv.favToggle", { name: item.name })} onClick={favorite.toggle}>
          <Star size={15} aria-hidden="true" fill={favorite.on ? "currentColor" : "none"} />
        </button>
      )}
      {action}
    </li>
  );
}

/** SOCIAL-INVENTORY-2: sub-groups of the emote / chat categories (display-only filters, see shop/social-groups.ts). */
function GroupChips({ category, value, onChange, counts }: { category: ItemCategory | null; value: string; onChange: (g: string) => void; counts: Record<string, number> }) {
  const groups = groupsFor(category);
  if (groups.length === 0) return null;
  return (
    <div className="social-groups" role="group" aria-label={t(category === "emote" ? "sgroup.label.emote" : "sgroup.label.chat")}>
      {groups.map((g) => (
        <button key={g.id} type="button" className={"social-group" + (value === g.id ? " active" : "")} aria-pressed={value === g.id} onClick={() => onChange(g.id)}>
          {g.label}<small>{counts[g.id] ?? 0}</small>
        </button>
      ))}
    </div>
  );
}

/** SHOP-UX-1: every category has an icon, so a phone shows them as a grid (icon + short name) instead of a hidden sideways row. */
const CATEGORY_ICON: Record<ItemCategory, typeof Dices> = { dice: Dices, board: Grid2x2, emote: Smile, chat: MessageCircle, bubble: MessageSquareText, profile: UserRound, nameFx: Signature, fx: Sparkles, title: Award };

/**
 * SHOP-UX-1: while the category grid is scrolled out of sight on a phone, a slim bar keeps the current category one tap away;
 * it opens the same grid, so changing category never needs a scroll back to the top. It takes no layout space (zero-height sticky host).
 */
function CategoryDock({ watch, value, onChange, counts, all }: { watch: React.RefObject<HTMLElement | null>; value: ItemCategory | null; onChange: (c: ItemCategory) => void; counts: Partial<Record<ItemCategory, number>>; all: () => void }) {
  const [gone, setGone] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = watch.current;
    if (!el || typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver(([e]) => { setGone(!e.isIntersecting); if (e.isIntersecting) setOpen(false); }, { rootMargin: "-56px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [watch]);
  if (!gone) return null;
  const label = value ? categoryLabel(value) : tr("둘러보기");
  const Icon = value ? CATEGORY_ICON[value] : Compass;
  return (
    <div className="cat-dock-host">
      <div className="cat-dock">
        <button type="button" className="cat-dock-bar" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon size={18} aria-hidden="true" /> <b>{label}</b> <span>{tr("카테고리 바꾸기")}</span>
        </button>
        {open && <CategoryTabs value={value} counts={counts} label={tr("상품군 바꾸기")} onChange={(c) => { setOpen(false); onChange(c); }} all={() => { setOpen(false); all(); }} />}
      </div>
    </div>
  );
}

/** Category navigation shared by the shop (with 둘러보기) and the inventory: a vertical sidebar on wide screens, a swipeable chip row on phones. */
function CategoryTabs({ value, onChange, counts, all, label = tr("상품군") }: { value: ItemCategory | null; onChange: (c: ItemCategory) => void; counts?: Partial<Record<ItemCategory, number>>; all?: () => void; label?: string }) {
  const keys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    const next = tabs[(at + step + tabs.length) % tabs.length];
    next.focus();
    next.click();
  };
  return (
    <div className="item-tabs cat-nav" role="tablist" aria-label={label} aria-orientation="vertical" onKeyDown={keys}>
      {all && <button type="button" role="tab" aria-selected={value === null} tabIndex={value === null ? 0 : -1} className={value === null ? "active" : ""} onClick={all}><Compass size={20} aria-hidden="true" /><span className="cat-name">{tr("둘러보기")}</span></button>}
      {CATEGORIES.map((c) => {
        const Icon = CATEGORY_ICON[c.id];
        return (
          <button key={c.id} type="button" role="tab" aria-selected={value === c.id} tabIndex={value === c.id || (!all && value === null) ? 0 : -1} className={value === c.id ? "active" : ""} onClick={() => onChange(c.id)}>
            <Icon size={20} aria-hidden="true" />
            <span className="cat-name">{c.label}</span>
            {counts?.[c.id] !== undefined && <small>{counts[c.id]}</small>}
          </button>
        );
      })}
    </div>
  );
}

/** Search box shared by the shop and the inventory (filters as you type; Esc clears). */
function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="shop-search">
      <Search size={16} aria-hidden="true" />
      <input type="search" value={value} placeholder={label} aria-label={label} onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape" && value) { e.stopPropagation(); onChange(""); } }} />
    </label>
  );
}

/**
 * The detail sheet: large live preview with the level picker under it on the left (the one active stage),
 * facts on the right, and the actions in a footer that stays on screen. Phones stack it as one column
 * (bottom sheet); low landscape screens keep two columns (MOBILE-SHOP, D-240).
 * `status` says whether the player owns / wears the item. Nothing here buys, equips or upgrades by itself.
 */
function ItemDetail({ item, initialLevel, unlocked, onClose, children, status, now = Date.now() }: { item: ItemDef; initialLevel: number; unlocked?: number; onClose: () => void; children: (previewLevel: number) => React.ReactNode; status?: React.ReactNode; now?: number }) {
  const [level, setLevel] = useState(initialLevel);
  // The same Lv. clicked again replays its show; clicks closer than 300 ms count once (no stacked shows).
  const [replay, setReplay] = useState(0);
  const lastReplay = useRef(0);
  const replayLevel = () => {
    const now = performance.now();
    if (now - lastReplay.current < 300) return;
    lastReplay.current = now;
    setReplay((n) => n + 1);
  };
  const comboStage = item.category === "dice" || item.category === "board";
  const dialog = useRef<HTMLDialogElement>(null);
  useActivityDialog(dialog);
  // BUG-NAV (D-317): the browser / phone back closes the detail and keeps the item list.
  useBackDismiss(onClose);
  return (
    <dialog ref={dialog} className="modal item-detail item-detail-v2" aria-label={tr("{name} 상세", { name: item.name })}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      // Esc closes the detail even if a close-watcher rule skips the native cancel event.
      onKeyDown={(event) => { if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); onClose(); } }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
      }}>
        <div className="item-detail-head">
          <div>
            <h2>{item.name}</h2>
            <p>
              <span className={"tier-chip tier-" + item.tier}>{tierLabel(item.tier)}</span> {categoryLabel(item.category)}
              {item.family ? ` · ${item.family}` : ""}
            </p>
          </div>
          <button type="button" className="icon-button" aria-label={tr("닫기")} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="item-detail-body">
          <div className="item-detail-stage">
            {/* Lv.1~3 sit right under the preview, the chosen level's words once below them (D-240). */}
            <ItemStage item={item} level={level} replay={replay} actions={children(level)}
              levels={<LevelTabs item={item} level={level} setLevel={setLevel} unlocked={unlocked} onReplay={replayLevel} />} />
          </div>
          <div className="item-detail-info">
            {status && <p className="item-detail-status">{status}</p>}
            {/* A dice/board collection is already explained by the preview's combo switch; say it once. */}
            {collectionsOf(item.id).filter((c) => !(comboStage && c.dice.length && c.boards.length)).map((c) => <p key={c.id} className="item-level-note item-collection-note" style={{ "--col": c.color } as React.CSSProperties}><b>{c.name} {tr("컬렉션")}</b></p>)}
          </div>
        </div>
        {/* Buy / upgrade / equip stay reachable at the bottom of the sheet while the body scrolls. */}
        <div className="item-detail-actions">{children(level)}</div>
    </dialog>
  );
}

/* ------------------------------------------------------------------ shop ------------------------------------------------------------------ */

type EconomyState = ReturnType<typeof useEconomy>;
type Intent = { collection?: string; item?: string } | null;
type EconomyProps = { server: string | null; go: Go; economyState: EconomyState; active: boolean; intent: Intent; clearIntent: () => void; onIntent: (route: "shop" | "inventory", intent: NonNullable<Intent>) => void };

/** Shop tour: currency, preview, upgrade levels, collections, buying and equipping. Looks only. */
const SHOP_STEPS = (member: boolean): CoachStep[] => [
  { target: member ? ".top-wallet" : ".shop-guest-note", title: tr("코인과 보석"), body: tr("코인은 경기·퀘스트·업적으로, 보석은 업적과 주간 보상 등으로 모아요.") },
  { target: ".shop-page .item-card", title: tr("상품 미리보기"), body: tr("카드를 누르면 실제 게임과 같은 화면으로 굴려 보고 들어 볼 수 있어요.") },
  { target: ".shop-page .item-card .lv-chip", title: tr("강화 단계 비교"), body: tr("Lv.1→Lv.2→Lv.3으로 연출이 커져요.") },
  { target: ".econ-filters", title: tr("검색·필터·테마"), body: tr("이름으로 찾고 등급·가격·테마·보유 여부로 좁혀 볼 수 있어요. 같은 테마의 주사위와 보드판을 함께 장착하면 시너지 연출이 켜져요.") },
  { target: '.items-hub [role="tab"]:nth-child(3)', title: tr("구매 뒤 장착"), body: tr("산 상품은 인벤토리에서 장착하고, 강화한 상품은 보여 줄 단계를 고를 수 있어요.") },
];
/** Draw tour: cost, odds, duplicates, result. It explains; it never encourages repeated draws. */
const DRAW_STEPS = (member: boolean): CoachStep[] => [
  { target: member ? ".draw-panel .stage-board" : ".draw-odds", title: tr("공개 무대"), body: tr("뽑기를 누르면 이 무대에서 등급별 연출과 함께 상품이 공개돼요. 화면을 누르면 건너뛸 수 있어요.") },
  { target: member ? ".draw-controls" : ".draw-odds", title: tr("비용과 횟수"), body: tr("한 번에 {p0}코인이에요.", { p0: shopDrawCost() }) },
  { target: ".draw-odds", title: tr("등급과 확률"), body: tr("등급은 주사위 5개 족보로 정해져요. 7,776가지 경우를 모두 세어 계산한 등급별 확률은 여기 그래프로, 족보별·상품별 확률과 판정 순서는 ‘확률 상세’에서 볼 수 있어요.") },
  { target: member ? ".draw-panel .econ-note" : ".draw-odds", title: tr("중복 상품"), body: tr("이미 가진 상품이 나오면 등급에 따라 코인으로 돌려받아요(일반 {common} · 고급 {rare} · 영웅 {epic} · 전설 {legendary} · 신화 {mythic}). 같은 상품을 두 개 가질 수는 없어요.", { common: DUPLICATE_COINS_BY_TIER.common, rare: DUPLICATE_COINS_BY_TIER.rare, epic: DUPLICATE_COINS_BY_TIER.epic, legendary: DUPLICATE_COINS_BY_TIER.legendary, mythic: DUPLICATE_COINS_BY_TIER.mythic }) },
  { target: member ? ".draw-panel .stage-board" : ".draw-odds", title: tr("결과 확인"), body: tr("공개가 끝나면 받은 상품이 새 상품인지 중복인지 표시되고, 돌려받은 코인과 함께 ‘기록’ 버튼의 최근 뽑기 기록에 남아요.") },
];

const HUB_TITLE = live(() => ({ shop: tr("상점"), draw: tr("뽑기"), inventory: tr("인벤토리") } as const));

export function ItemsPage({ server, go, route }: { server: string | null; go: Go; route: "shop" | "inventory" | "draw" }) {
  const economyState = useEconomy(server);
  const motion = motionLevel(useSettings());
  const member = walletReady(server);
  const shopTour = useCoach("shop", route === "shop");
  const drawTour = useCoach("draw", route === "draw");
  const inventoryTour = useCoach("inventory", route === "inventory" && member);
  const tour = route === "draw" ? drawTour : route === "inventory" ? inventoryTour : shopTour;
  // Cross-links between the shop and the inventory ("컬렉션 보기", "인벤토리에서 관리"): one pending intent.
  const [intent, setIntent] = useState<{ route: "shop" | "inventory"; value: NonNullable<Intent> } | null>(null);
  const onIntent = (to: "shop" | "inventory", value: NonNullable<Intent>) => {
    setIntent({ route: to, value });
    go(to);
  };
  const clearIntent = () => setIntent(null);
  return <section className={"econ-page items-hub hub-" + route} data-preview-motion={motion === "full" ? "full" : "static"} aria-labelledby="items-title">
    <div className="items-head">
      <h1 id="items-title">{HUB_TITLE[route]}</h1>
      <div className="item-tabs hub-tabs" role="tablist" aria-label={tr("상품 관리")}>
        <button type="button" role="tab" aria-selected={route === "shop"} onClick={() => route !== "shop" && go("shop")}><Store size={15} aria-hidden="true" />{tr("상품")}</button>
        <button type="button" role="tab" aria-selected={route === "draw"} onClick={() => route !== "draw" && go("draw")}><Dices size={15} aria-hidden="true" />{tr("뽑기")}</button>
        <button type="button" role="tab" aria-selected={route === "inventory"} onClick={() => route !== "inventory" && go("inventory")}><Backpack size={15} aria-hidden="true" />{tr("인벤토리")}</button>
      </div>
      {(route !== "inventory" || member) && <button type="button" className="text-button items-help" onClick={tour.start} aria-label={route === "draw" ? tr("뽑기 사용법") : route === "inventory" ? tr("인벤토리 사용법") : tr("상점 사용법")}><CircleHelp size={16} /> <span className="items-help-text">{route === "draw" ? tr("뽑기 사용법") : route === "inventory" ? tr("인벤토리 사용법") : tr("상점 사용법")}</span></button>}
    </div>
    <Coach label={tr("상점")} steps={SHOP_STEPS(member)} open={route === "shop" && shopTour.open} onClose={shopTour.close} />
    <Coach label={tr("뽑기")} steps={DRAW_STEPS(member)} open={route === "draw" && drawTour.open} onClose={drawTour.close} />
    <Coach label={tr("인벤토리")} steps={INVENTORY_STEPS} open={route === "inventory" && inventoryTour.open} onClose={inventoryTour.close} />
    <ShopPage server={server} go={go} economyState={economyState} active={route === "shop"} intent={intent?.route === "shop" ? intent.value : null} clearIntent={clearIntent} onIntent={onIntent} />
    {route === "draw" && (server && signedIn()
      ? <DrawPanel server={server} onWallet={economyState.replace} />
      : <GuestDraw server={server} go={go} />)}
    <InventoryPage server={server} go={go} economyState={economyState} active={route === "inventory"} intent={intent?.route === "inventory" ? intent.value : null} clearIntent={clearIntent} onIntent={onIntent} />
  </section>;
}

/** Guests: the odds are public; drawing asks to sign in (the view comes back afterwards). */
function GuestDraw({ server, go }: { server: string | null; go: Go }) {
  const [ask, setAsk] = useState(false);
  return (
    <div className="draw-panel draw-guest" role="tabpanel" aria-label={tr("뽑기 확률")}>
      <DrawOddsCard pool="standard" />
      <p className="login-prompt-actions">
        <button type="button" className="primary" onClick={() => setAsk(true)}>{tr("뽑기")}</button>
      </p>
      {ask && <LoginPrompt server={server} action={tr("뽑기")} resume={{ route: "draw", cat: null, tier: "all", price: "all", item: null, scrollY: window.scrollY }} go={go} onClose={() => setAsk(false)} />}
    </div>
  );
}

/** True on phone-width screens (the detail filters then open as a bottom sheet). */
function useNarrow(query = "(max-width: 760px)") {
  const [narrow, setNarrow] = useState(() => typeof matchMedia === "function" && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const m = matchMedia(query);
    const on = () => setNarrow(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

/** SHOP-FILTER-2: currency, price band, theme and ownership — the filters people use less than grade and sort. */
function ShopDetailFilters({ q, set, member }: { q: ShopQuery; set: <K extends keyof ShopQuery>(key: K) => (value: ShopQuery[K]) => void; member: boolean }) {
  return (
    <div className="shop-detail-grid">
      <Select label={tr("가격")} value={q.price} onChange={set("price")}
        options={[{ value: "all" as PriceFilter, label: tr("모든 가격") }, { value: "coins" as PriceFilter, label: tr("코인으로 구매") }, { value: "gems" as PriceFilter, label: tr("보석으로 구매") }, ...(member ? [{ value: "afford" as PriceFilter, label: tr("지금 살 수 있는 것") }] : [])]} />
      <Select label={tr("가격대")} value={q.band} onChange={set("band")} options={PRICE_BANDS.map((b) => ({ value: b.value, label: b.label }))} />
      <Select label={tr("테마 컬렉션")} value={q.collection} onChange={set("collection")}
        options={[{ value: "all", label: tr("모든 테마") }, ...COLLECTIONS.map((c) => ({ value: c.id, label: tr("{name} 컬렉션", { name: c.name }) }))]} />
      {member && <Select label={tr("보유 상태")} value={q.own} onChange={set("own")} options={[{ value: "all" as OwnFilter, label: tr("보유 무관") }, { value: "unowned" as OwnFilter, label: tr("미보유만") }, { value: "owned" as OwnFilter, label: tr("보유만") }]} />}
    </div>
  );
}

/** Phone bottom sheet for the detail filters. Changes apply live (the list behind updates); nothing scrolls or paginates. */
function ShopFilterSheet({ onClose, count, applied, onReset, children }: { onClose: () => void; count: number; applied: number; onReset: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useActivityDialog(dialog);
  useBackDismiss(onClose);
  return (
    <dialog ref={dialog} className="modal shop-filter-sheet" id="shop-detail-filters" aria-label={tr("상세 필터")}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="shop-filter-sheet-head">
        <h2>{tr("상세 필터")}{applied > 0 && <small> · {applied}{tr("개 적용")}</small>}</h2>
        <button type="button" className="icon-button" aria-label={tr("닫기")} onClick={onClose}><X size={18} /></button>
      </div>
      {children}
      <div className="shop-filter-sheet-foot">
        <button type="button" className="secondary" disabled={applied === 0} onClick={onReset}>{tr("상세 필터 초기화")}</button>
        <button type="button" className="primary" onClick={onClose}>{count}{tr("개 보기")}</button>
      </div>
    </dialog>
  );
}

function ShopPage({ server, go, economyState, active, intent, clearIntent, onIntent }: EconomyProps) {
  const { snap, error, busy, act } = economyState;
  const [q, setQ] = useState<ShopQuery>(EMPTY_QUERY);
  const set = <K extends keyof ShopQuery>(key: K) => (value: ShopQuery[K]) => setQ((current) => ({ ...current, [key]: value }));
  // SOCIAL-INVENTORY-2: sub-group of the emote / chat category (display-only; reset whenever the category changes)
  const [group, setGroup] = useState("all");
  useEffect(() => setGroup("all"), [q.category]);
  const [open, setOpen] = useState<ItemDef | null>(null);
  // SOCIAL-ANALYTICS-1: one counter when a shop detail of an emote / line is opened (no-op while statistics are off)
  useEffect(() => {
    if (active && open && (open.category === "emote" || open.category === "chat")) count(statKey("social.preview", open.id, who()));
    if (active && open && (open.category === "dice" || open.category === "board")) count(statKey("cosmetic.preview", open.id, who())); // GROWTH-ANALYTICS-1
  }, [active, open?.id]);
  const [confirm, setConfirm] = useState<{ item: ItemDef; currency: "coins" | "gems"; amount: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [askLogin, setAskLogin] = useState<string | null>(null);
  const [starter, setStarter] = useState<ItemDef | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLElement>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  // OWNER-FEEDBACK-1216: on a short landscape screen the two panes fill what is left under the header; their height needs the real offset
  // of the layout (it differs with the header height and notes above), so it is measured, not guessed.
  useEffect(() => {
    const el = top.current;
    if (!el || !active) return;
    // A forced layout of the whole shop on every resize event stalls the frame a physics preview is animating in (a turn of the phone while
    // the dice are in the air), so the measurement is debounced and waits while a dialog is open (the page behind it is not visible).
    let timer = 0;
    const measure = () => {
      timer = 0;
      if (document.querySelector("dialog[open]")) { timer = window.setTimeout(measure, 500); return; }
      const top = Math.round(el.getBoundingClientRect().top + window.scrollY);
      el.style.setProperty("--shop-top", `${top}px`);
      // A pixel height, frozen while a dialog is open: a resize under a product preview must not relayout the panes behind it.
      el.style.setProperty("--shop-h", `${Math.max(200, window.innerHeight - top - 4)}px`);
    };
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(measure, 200); };
    measure();
    window.addEventListener("resize", schedule);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    const head = document.querySelector(".items-head");
    if (ro && head) ro.observe(head);
    return () => { window.clearTimeout(timer); window.removeEventListener("resize", schedule); ro?.disconnect(); };
  }, [active]);
  const narrow = useNarrow();
  // SHOP-UX-1: on a phone (portrait) and on a short landscape screen the categories come first and the carousel sits inside the product column.
  const shortLandscape = useNarrow("(orientation: landscape) and (max-height: 520px)");
  const promoInMain = narrow || shortLandscape;
  const member = walletReady(server);
  const owned = ownedMap(snap);
  const wallet = snap?.wallet ?? { coins: 0, gems: 0 };
  // Guests see the catalogue too (seasons by this device's clock until the server's time is known).
  const now = snap?.serverTime ?? Date.now();
  const forSale = useMemo(() => ITEMS.filter((i) => isOnSale(i) && i.acquisition !== "default" && i.acquisition !== "achievement"), []);
  // Items of a newer catalog revision than the server's: preview only until the server sells them.
  const preparing = (i: ItemDef) => !sellableOn(i, snap?.catalogRev);
  // Back from sign-in: the same tab, filters, item and scroll position — never an automatic purchase.
  useEffect(() => {
    if (!active || !member || !snap) return;
    const resume = peekResume();
    if (!resume || resume.route !== "shop") return;
    clearResume();
    setQ({ ...EMPTY_QUERY, category: (resume.cat as ItemCategory | null) ?? null, tier: resume.tier as TierId | "all", price: resume.price as PriceFilter });
    const item = itemById(resume.item);
    if (item) setOpen(item);
    requestAnimationFrame(() => window.scrollTo(0, resume.scrollY));
  }, [active, member, snap]);
  // From the inventory / carousel: a theme or an item to show.
  useEffect(() => {
    if (!active || !intent) return;
    if (intent.collection) setQ({ ...EMPTY_QUERY, collection: intent.collection });
    const item = itemById(intent.item);
    if (item) setOpen(item);
    clearIntent();
  }, [active, intent]);
  const resumeState = (item: ItemDef | null) => ({ route: "shop" as const, cat: q.category, tier: q.tier, price: q.price, item: item?.id ?? null, scrollY: window.scrollY });
  const ctx = { owned, wallet };
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c.id, forSale.filter((i) => i.category === c.id).length])) as Record<ItemCategory, number>;
  const inCategory = filterItems(forSale, { ...q, category: q.category }, ctx);
  const groupTally = groupCounts(inCategory, q.category);
  const results = sortItems(inCategory.filter((i) => inGroup(i, group)), q.sort);
  const browsing = q.category === null && !isFiltered(q);
  // SHOP-FILTER-2: the rails above the toolbar (promo carousel) disappear when a filter turns the page into a
  // result list; keep the toolbar where the player's eyes are instead of letting the page jump.
  const toolbar = useRef<HTMLDivElement>(null);
  const toolbarTop = useRef<{ top: number; scrollY: number; browsing: boolean } | null>(null);
  const page = useRef<HTMLElement>(null);
  // MOBILE-PERF-1 (D-1270): this used to read the toolbar's rect in a layout effect on every render, forcing a full-page layout
  // each time (0.3 s+ on the shop home at 4x CPU). The position is now recorded only when the player acts (pointer, key, change,
  // scroll — the layout is clean by then) and read back in the layout effect only when the page really switches mode.
  const browsingNow = useRef(browsing);
  browsingNow.current = browsing;
  useEffect(() => {
    const record = () => {
      const el = toolbar.current;
      if (el) toolbarTop.current = { top: el.getBoundingClientRect().top, scrollY: window.scrollY, browsing: browsingNow.current };
    };
    let frame = 0;
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; record(); }); };
    const opts = { capture: true, passive: true } as const;
    const events = ["pointerdown", "keydown", "input", "change", "focusin"] as const;
    window.addEventListener("scroll", onScroll, { passive: true });
    for (const name of events) document.addEventListener(name, record, opts);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      for (const name of events) document.removeEventListener(name, record, opts);
    };
  }, []);
  useLayoutEffect(() => {
    const el = toolbar.current;
    if (!el) return;
    const before = toolbarTop.current;
    if (before && before.browsing !== browsing && before.scrollY > 0) {
      // The shorter document has already clamped scrollY (often to 0), so aim from the position recorded
      // before the switch: keep the toolbar at the same viewport offset, padding the page when it is too short.
      const docTop = el.getBoundingClientRect().top + window.scrollY;
      const want = Math.max(0, docTop - before.top);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (want > max && page.current) page.current.style.minHeight = `${page.current.offsetHeight + (want - max)}px`;
      window.scrollTo(0, want);
      toolbarTop.current = { top: el.getBoundingClientRect().top, scrollY: window.scrollY, browsing };
    } else if (before && before.browsing === browsing && page.current?.style.minHeight && !isFiltered(q) && q.category === null) page.current.style.minHeight = "";
    else if (before && before.browsing !== browsing) toolbarTop.current = { ...before, browsing };
  });
  const detailCount = [q.price, q.band, q.collection, q.own].filter((v) => v !== "all").length;
  const appliedCount = detailCount + (q.tier !== "all" ? 1 : 0);
  const showTop = () => top.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const pickCategory = (c: ItemCategory | null) => {
    setQ((current) => ({ ...current, category: c }));
    setGroup("all");
    if (window.scrollY > (top.current?.offsetTop ?? 0)) showTop();
  };
  // PRICE-SNAP: quote exactly the amount the confirmation showed. Re-reading the price here could pick up a
  // newer server sheet adopted meanwhile (another panel's reply) and charge a price the player never saw.
  const purchase = async (i: ItemDef, currency: "coins" | "gems", shown: number) => {
    const r = await act(() => buy(server!, i.id, currency, { expectedPrice: shown, configVersion: snap?.config }), tr("{name}을(를) 샀어요. 인벤토리에서 장착할 수 있어요.", { name: i.name }));
    if (r) setNotice(r);
  };
  const equipNow = async (i: ItemDef) => {
    if (!snap || i.category === "emote" || i.category === "chat") return;
    const next = { ...snap.loadout, [i.category]: i.id };
    if (i.category === "dice" || i.category === "board") count(statKey("cosmetic.equip", i.id, "on")); // GROWTH-ANALYTICS-1
    const r = await act(() => saveLoadout(server!, next), tr("{name}을(를) 장착했어요. 다음 경기부터 상대에게 보여요.", { name: i.name }));
    if (r) setNotice(r);
  };
  const priceLine = (i: ItemDef) => {
    if (owned.has(i.id)) return null;
    // Achievement-only items are never for sale, whatever the server's catalog revision (C5 streak titles).
    if (i.acquisition === "achievement") return <span className="item-card-price">{tr("업적 보상")}</span>;
    if (preparing(i)) return <span className="item-card-price">{tr("판매 준비 중")}</span>;
    const c = shopPrice(i, "coins"),
      g = shopPrice(i, "gems");
    return (
      <span className="item-card-price">
        {c !== null && (
          <span className={member && c > wallet.coins ? "short" : ""}>
            <Coins size={12} /> {fmt(c)}
          </span>
        )}
        {g !== null && (
          <span className={member && g > wallet.gems ? "short" : ""}>
            <Gem size={12} /> {fmt(g)}
          </span>
        )}
      </span>
    );
  };
  const card = (item: ItemDef) => (
    <ItemCard key={item.id} item={item} owned={owned.has(item.id)} level={owned.get(item.id) ?? 1} fresh={(item.category === "emote" || item.category === "chat") && isNewItem(item)} equipped={owned.has(item.id) && wears(snap?.loadout, item)}
      badge={owned.has(item.id) ? tr("보유 중") : undefined} price={priceLine(item)} preparing={item.acquisition !== "achievement" && preparing(item)} onOpen={() => setOpen(item)} />
  );
  // M3i-W30@4 starter pick: members only (never a guest wallet), offered while the server says it is unused
  const starterOpen = member && !guestWallet(server) && snap?.starterUsed === false;
  const starterList = starterOpen ? starterChoices().filter((i) => !owned.has(i.id) && !preparing(i)) : [];
  const takeStarter = async (i: ItemDef) => {
    setStarter(null);
    const r = await act(() => claimStarter(server!, i.id), tr("{name}을(를) 시작 상품으로 받았어요. 인벤토리에서 장착할 수 있어요.", { name: i.name }));
    if (r) setNotice(r);
  };
  const picks = sortItems(forSale.filter((i) => EDITOR_PICKS.includes(i.id)), "recommended");
  const fresh = newRail(forSale);
  const ownedIds = new Set(owned.keys());
  const activeCollection = q.collection !== "all" ? COLLECTIONS.find((x) => x.id === q.collection) : null;
  if (!active) return null;
    const promo = browsing && (
        <PromoCarousel slides={promoSlides()} unavailable={(id) => { const i = itemById(id); return !i || preparing(i); }}
          onCollection={(c) => {
            if (c) {
              setQ({ ...EMPTY_QUERY, collection: c });
              requestAnimationFrame(showTop);
            } else document.getElementById("shop-picks")?.scrollIntoView({ block: "start", behavior: "smooth" });
          }}
          onItem={(id) => setOpen(itemById(id))} />
      );
  return (
    <section className="shop-page" role="tabpanel" aria-label={tr("상품")} ref={page}>
      {guestWallet(server) && <GuestWalletNote server={server} go={go} />}
      {!member && <p className="econ-note shop-guest-note">{tr("구매·뽑기·강화·장착은 로그인 후 이용할 수 있어요.")}</p>}
      {!promoInMain && promo}
      <div className="shop-layout" ref={top}>
        <aside className="shop-side" aria-label={tr("상품 카테고리")} ref={side}>
          <CategoryTabs value={q.category} onChange={pickCategory} counts={counts} all={() => pickCategory(null)} />
        </aside>
        <div className="shop-main">
          {narrow && <CategoryDock watch={side} value={q.category} onChange={pickCategory} counts={counts} all={() => pickCategory(null)} />}
          {promoInMain && promo}
          <div className="shop-toolbar" ref={toolbar}>
            <SearchBox value={q.text} onChange={set("text")} label={tr("상품 이름·테마 검색")} />
            <div className="econ-filters">
              <Select label={tr("등급")} value={q.tier} onChange={set("tier")}
                options={[{ value: "all" as TierId | "all", label: tr("전체 등급") }, ...TIERS.filter((t) => t.id !== "basic").map((t) => ({ value: t.id as TierId | "all", label: t.label }))]} />
              <Select label={tr("정렬")} value={q.sort} onChange={set("sort")} options={SORTS} />
              <button type="button" className={"secondary shop-detail-toggle" + (detailCount ? " has-filters" : "")} aria-expanded={detailOpen} aria-controls="shop-detail-filters" onClick={() => setDetailOpen((v) => !v)}>
                <SlidersHorizontal size={15} aria-hidden="true" /> {tr("상세 필터")}{detailCount > 0 && <b className="shop-filter-count" aria-label={tr("{detailCount}개 적용", { detailCount })}>{detailCount}</b>}
              </button>
            </div>
            {isFiltered(q) && <button type="button" className="text-button shop-reset" onClick={() => { setGroup("all"); setQ({ ...EMPTY_QUERY, category: q.category, sort: q.sort }); }}><RotateCcw size={14} aria-hidden="true" /> {t("shop.filterReset")}</button>}
            {groupsFor(q.category).length > 0 && <GroupChips category={q.category} value={group} onChange={setGroup} counts={groupTally} />}
            {detailOpen && !narrow && (
              <div className="shop-detail-panel" id="shop-detail-filters" role="group" aria-label={tr("상세 필터")}>
                <ShopDetailFilters q={q} set={set} member={member} />
              </div>
            )}
          </div>
          {detailOpen && narrow && (
            <ShopFilterSheet onClose={() => setDetailOpen(false)} count={results.length} applied={detailCount} onReset={() => setQ((c) => ({ ...c, price: "all", band: "all", collection: "all", own: "all" }))}>
              <ShopDetailFilters q={q} set={set} member={member} />
            </ShopFilterSheet>
          )}
          {isFiltered(q) && (
            <p className="shop-result-summary" role="status" aria-live="polite">
              {tr("검색 결과")} <b>{results.length}{tr("개")}</b>{appliedCount > 0 && <> {tr("· 필터")} {appliedCount}{tr("개 적용")}</>}
            </p>
          )}
          {activeCollection && (() => {
            const p = collectionProgress(activeCollection, ownedIds);
            return <p className="collection-banner" style={{ "--col": activeCollection.color } as React.CSSProperties}><b>{activeCollection.name} {tr("컬렉션")}</b> {member ? tr("보유 {have}/{total}", { have: p.have, total: p.total }) : tr("{total}개 상품", { total: p.total })}</p>;
          })()}
          {busy && <p className="econ-note" role="status"><BrandMark /> {tr("처리 중…")}</p>}
          {notice && !open && <p className="econ-ok" role="status">{notice}</p>}
          {error && !open && <p className="error-message" role="alert">{error}</p>}
          {browsing ? <>
            {starterList.length > 0 && (
              <section className="shop-section shop-feature shop-starter" aria-labelledby="shop-section-starter">
                <h2 id="shop-section-starter">{tr("시작 상품 하나 고르기")}</h2>
                <p className="econ-note shop-section-note">{tr("일반·고급 주사위나 보드판 중 하나를 무료로 받을 수 있어요. 계정마다 한 번만 고를 수 있어요.")}</p>
                <ShopRail label={tr("시작 상품")}>
                  {starterList.map((item) => (
                    <ItemCard key={item.id} item={item} owned={false} level={1} badge={tr("무료 선택")} onOpen={() => setOpen(item)}
                      action={<button type="button" className="secondary" disabled={busy} onClick={() => setStarter(item)} aria-label={tr("{name} 시작 상품으로 받기", { name: item.name })}>{tr("받기")}</button>} />
                  ))}
                </ShopRail>
              </section>
            )}
            <section className="shop-section shop-feature" id="shop-picks" aria-labelledby="shop-section-picks">
              <h2 id="shop-section-picks">{tr("에디터 추천")}</h2>
              <ShopRail label={tr("에디터 추천")}>{picks.map(card)}</ShopRail>
            </section>
            <section className="shop-section shop-feature" aria-labelledby="shop-section-themes">
              <h2 id="shop-section-themes">{tr("테마 컬렉션")}</h2>
              <ShopRail label={tr("테마 컬렉션")}>
                {COLLECTIONS.map((c) => {
                  const p = collectionProgress(c, ownedIds);
                  const pieces = [c.dice[0], c.boards[0]].map((id) => itemById(id)).filter((i): i is ItemDef => !!i);
                  return (
                    <li key={c.id} className="theme-card" style={{ "--col": c.color } as React.CSSProperties}>
                      <button type="button" onClick={() => { setQ({ ...EMPTY_QUERY, collection: c.id }); requestAnimationFrame(showTop); }} aria-label={tr("{name} 컬렉션 보기", { name: c.name })}>
                        <span className="theme-card-art">{pieces.map((i) => <ItemThumb key={i.id} item={i} level={1} size={54} />)}</span>
                        <b>{c.name}</b>
                        <small>{member ? tr("보유 {have}/{total}", { have: p.have, total: p.total }) : tr("{total}개 상품", { total: p.total })}</small>
                        {member && <span className="theme-bar" aria-hidden="true"><i style={{ width: `${(p.have / Math.max(1, p.total)) * 100}%` }} /></span>}
                      </button>
                    </li>
                  );
                })}
              </ShopRail>
            </section>
            {fresh.length > 0 && (
              <section className="shop-section shop-feature" aria-labelledby="shop-section-new">
                <h2 id="shop-section-new">{tr("신상품")}</h2>
                <ShopRail label={tr("신상품")}>{fresh.map(card)}</ShopRail>
              </section>
            )}
            {CATEGORIES.map(({ id, label }) => {
              const items = sortItems(forSale.filter((i) => i.category === id), q.sort === "recommended" ? "tier-asc" : q.sort);
              if (!items.length) return null;
              if (id === "emote") {
                // SOCIAL-INVENTORY-2: the YachtDiceLab character emotes (다이) get their own shelf, apart from plain emoji
                const dai = items.filter((i) => inGroup(i, "dai")), emoji = items.filter((i) => inGroup(i, "emoji"));
                return (
                  <section className="shop-section" aria-labelledby={`shop-section-${id}`} key={id}>
                    <h2 id={`shop-section-${id}`}>{label}</h2>
                    <button type="button" className="text-button shop-view-all" onClick={() => pickCategory(id)}>{t("shop.viewAll", { label })}</button>
                    {dai.length > 0 && <><h3 className="shop-subshelf">{t("sgroup.dai")} <small>{dai.length}</small></h3><ShopRail label={t("sgroup.emoteShelf", { name: t("sgroup.dai") })}>{dai.map(card)}</ShopRail></>}
                    {emoji.length > 0 && <><h3 className="shop-subshelf">{t("sgroup.emoji")} <small>{emoji.length}</small></h3><ShopRail label={t("sgroup.emoteShelf", { name: t("sgroup.emoji") })}>{emoji.map(card)}</ShopRail></>}
                  </section>
                );
              }
              return (
                <section className="shop-section" aria-labelledby={`shop-section-${id}`} key={id}>
                  <h2 id={`shop-section-${id}`}>{label}</h2>
                  <button type="button" className="text-button shop-view-all" onClick={() => pickCategory(id)}>{t("shop.viewAll", { label })}</button>
                  <ShopRail label={label}>{items.map(card)}</ShopRail>
                </section>
              );
            })}
          </> : (
            <section className="shop-results" aria-labelledby="shop-results-title">
              <h2 id="shop-results-title">{q.category ? categoryLabel(q.category) : tr("검색 결과")} <small>{results.length}{tr("개")}{q.sort === "recommended" ? tr(" · 편집 추천순") : ""}</small></h2>
              {results.length === 0 ? <p className="econ-note shop-empty">{tr("조건에 맞는 상품이 없어요. 필터를 줄이거나 다른 이름으로 찾아보세요.")}</p>
                : <ul className="item-grid shop-grid-full" aria-label={(q.category ? categoryLabel(q.category) : tr("검색 결과")) + tr(" 상품")}>{results.map(card)}</ul>}
            </section>
          )}
          <h2 className="econ-sub">{tr("장착 슬롯 확장")}</h2>
          <Gate server={server} go={go}>
          <div className="slot-shop">
            {(["emote", "chat"] as const).map((kind) => {
              const have = snap?.slots[kind] ?? shopSlotRange(kind).base;
              return (
                <div key={kind} className="slot-row">
                  <span>
                    <strong>{kind === "emote" ? tr("이모티콘") : tr("채팅")} {tr("슬롯")}</strong> {have} / {shopSlotRange(kind).max}
                  </span>
                  <SlotExpander kind={kind} have={have} wallet={wallet} ready={!!snap} busy={busy}
                    onBuy={(currency, price) => void act(() => buySlot(server!, kind, currency, { expectedPrice: price, configVersion: snap?.config }))} />
                </div>
              );
            })}
          </div>
          </Gate>
        </div>
      </div>
      {askLogin && <LoginPrompt server={server} action={askLogin} resume={resumeState(open)} go={go} onClose={() => setAskLogin(null)} />}
      {active && open && (
        <ItemDetail item={open} initialLevel={owned.get(open.id) ?? 1} now={now} onClose={() => { setOpen(null); setNotice(""); }}
          status={!member ? undefined : owned.has(open.id) ? <><Check size={14} aria-hidden="true" /> {tr("보유 중 · Lv.")}{owned.get(open.id)}{wears(snap?.loadout, open) ? tr(" · 지금 장착 중") : tr(" · 장착하지 않음")}</> : undefined}>
          {() => {
            const i = open;
            if (owned.has(i.id))
              return (
                <>
                  {i.category !== "emote" && i.category !== "chat" && !wears(snap?.loadout, i) && (
                    <button type="button" className="primary" disabled={busy || !snap} onClick={() => void equipNow(i)}>{tr("바로 장착")}</button>
                  )}
                  <button type="button" className="secondary" onClick={() => { setOpen(null); onIntent("inventory", { item: i.id }); }}>
                    {tr("인벤토리에서")} {i.maxLevel > 1 ? tr("강화·") : ""}{tr("장착 관리")}
                  </button>
                  {notice && <p className="econ-ok" role="status">{notice}</p>}
                  {error && <p className="error-message" role="alert">{error}</p>}
                </>
              );
            if (i.acquisition === "achievement") return <span className="shop-owned">{tr("업적으로만 얻을 수 있어요")}</span>;
            if (preparing(i)) return <span className="shop-owned">{tr("판매 준비 중이에요.")}</span>;
            const c = shopPrice(i, "coins"),
              g = shopPrice(i, "gems");
            // A refused purchase (e.g. 409 PRICE_CHANGED / POLICY_CHANGED after a price update) is shown here,
            // above the buttons, with the snapshot already reloaded so the buttons show the current price.
            const refused = error ? <p className="error-message" role="alert">{error}</p> : null;
            if (!member)
              return (
                <>
                  {c !== null && <button type="button" className="primary" onClick={() => setAskLogin(tr("구매"))} aria-label={tr("{name} 코인 {c}으로 구매", { name: i.name, c })}><Coins size={15} /> {fmt(c)} {tr("코인으로 구매")}</button>}
                  {g !== null && <button type="button" className="secondary" onClick={() => setAskLogin(tr("구매"))} aria-label={tr("{name} 보석 {g}으로 구매", { name: i.name, g })}><Gem size={15} /> {fmt(g)} {tr("보석으로 구매")}</button>}
                </>
              );
            return (
              <>
                {refused}
                {c !== null && (
                  <button type="button" className="primary" disabled={busy || !snap || wallet.coins < c} onClick={() => setConfirm({ item: i, currency: "coins", amount: c })} aria-label={tr("{name} 코인 {c}으로 구매", { name: i.name, c })}>
                    <Coins size={15} /> {fmt(c)} {tr("코인으로 구매")}
                  </button>
                )}
                {g !== null && (
                  <button type="button" className="secondary" disabled={busy || !snap || wallet.gems < g} onClick={() => setConfirm({ item: i, currency: "gems", amount: g })} aria-label={tr("{name} 보석 {g}으로 구매", { name: i.name, g })}>
                    <Gem size={15} /> {fmt(g)} {tr("보석으로 구매")}
                  </button>
                )}
                <button type="button" className="text-button" onClick={() => {
                  setQ({ ...EMPTY_QUERY, category: i.category, tier: i.tier });
                  setOpen(null);
                  showTop();
                }}>{tr("같은 등급 상품 보기")}</button>
                {((c !== null && wallet.coins < c) || c === null) && (g === null || wallet.gems < g) && <small className="item-short">{tr("재화가 부족해요.")}</small>}
              </>
            );
          }}
        </ItemDetail>
      )}
      <ConfirmDialog
        open={active && !!starter}
        title={tr("시작 상품으로 받을까요?")}
        message={tr("시작 상품은 계정마다 한 번만 고를 수 있어요. 받은 뒤에는 바꿀 수 없어요.")}
        confirmLabel={tr("받기")}
        cancelLabel={tr("다시 고르기")}
        confirmDisabled={!starter || busy}
        onCancel={() => setStarter(null)}
        onConfirm={() => { if (starter) void takeStarter(starter); }}
      >
        {starter && <ConfirmSummary preview={<ItemThumb item={starter} level={1} size={52} />} name={starter.name} sub={`${categoryLabel(starter.category)} · ${tierLabel(starter.tier)}`} rows={[]} />}
      </ConfirmDialog>
      <ConfirmDialog
        open={active && !!confirm}
        title={tr("구매할까요?")}
        message={confirm ? tr("{p0} {p1}개를 써요.", { p0: confirm.currency === "coins" ? tr("코인") : tr("보석"), p1: fmt(confirm.amount) }) : ""}
        confirmLabel={tr("구매")}
        cancelLabel={tr("취소")}
        confirmDisabled={!confirm || busy || wallet[confirm.currency] < confirm.amount}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          if (c) void purchase(c.item, c.currency, c.amount);
        }}
      >
        {confirm && (() => {
          const unit = confirm.currency === "coins" ? tr("코인") : tr("보석");
          const have = wallet[confirm.currency];
          return <ConfirmSummary preview={<ItemThumb item={confirm.item} level={1} size={52} />} name={confirm.item.name}
            sub={`${categoryLabel(confirm.item.category)} · ${tierLabel(confirm.item.tier)}`}
            rows={[
              { label: tr("가격"), value: `${unit} ${fmt(confirm.amount)}`, tone: "strong" },
              { label: tr("보유 {unit}", { unit }), value: fmt(have) },
              { label: tr("구매 후 잔액"), value: have >= confirm.amount ? `${unit} ${fmt(have - confirm.amount)}` : tr("부족"), tone: have >= confirm.amount ? undefined : "short" },
            ]}
            note={have < confirm.amount ? tr("{unit}가 {p1}개 부족해요.", { unit, p1: fmt(confirm.amount - have) }) : undefined} />;
        })()}
      </ConfirmDialog>
    </section>
  );
}

/* ---------------------------------------------------------------- inventory ---------------------------------------------------------------- */

type InvSort = "recent" | "tier-desc" | "name" | "level";
type InvView = "all" | "equipped" | "unequipped" | "upgradable" | "favorite";
const SLOT_LABEL: Record<(typeof SINGLE_SLOTS)[number], string> = live(() => ({ dice: tr("주사위"), board: tr("보드판"), bubble: tr("말풍선"), profile: tr("프로필"), nameFx: tr("닉네임 효과"), fx: tr("특수 연출"), title: tr("칭호") }));

function InventoryPage({ server, go, economyState, active, intent, clearIntent, onIntent }: EconomyProps) {
  const { snap, error, busy, act, load, latestSnap, begin, commit } = economyState;
  const [changes, setChanges] = useState<Loadout | null>(null);
  const draft = changes ?? snap?.loadout ?? null;
  const [saved, setSaved] = useState("");
  // 1-D autosave: every equip change is saved on its own (no "장착 저장" button). `latest` mirrors `changes`
  // synchronously so two taps between renders still build on each other.
  const latest = useRef<Loadout | null>(null);
  const [autosave, setAutosave] = useState<AutosaveStatus>("idle");
  const [saveError, setSaveError] = useState<{ message: string; attempted: Loadout } | null>(null);
  const saverRef = useRef<Autosaver<Loadout> | null>(null);
  const wire = useRef({ server, load, begin, commit, leaving: false, loadedAt: 0 });
  Object.assign(wire.current, { server, load, begin, commit });
  if (!saverRef.current) saverRef.current = createAutosaver<Loadout, { n: number; snap: Snapshot }>({
    save: async (l) => {
      const n = wire.current.begin();
      return { n, snap: await saveLoadout(wire.current.server!, l, { keepalive: wire.current.leaving }) };
    },
    retryable: (e) => e instanceof EconomyError && e.code === "NETWORK",
    onStatus: setAutosave,
    onSaved: (result, _sent, settled) => {
      // an already-shown later reply wins; when this was the last save, re-read so the screen ends on the server state
      if (!wire.current.commit(result.n, result.snap) && settled) void wire.current.load(false);
      if (settled) { latest.current = null; setChanges(null); }
    },
    onFailed: (e, attempted) => {
      // back to what the server holds, and say so; the player can try the same change again
      latest.current = null;
      setChanges(null);
      setSaveError({ message: e instanceof Error ? e.message : String(e), attempted });
      if (!(e instanceof EconomyError && e.code === "NETWORK")) void wire.current.load(false);
    },
  });
  const saver = saverRef.current;
  /** Apply one change to the newest draft and queue it for saving. */
  const change = (fn: (d: Loadout) => Loadout) => {
    const d = latest.current ?? latestSnap()?.loadout;
    if (!d || !snap) return;
    const next = fn(d);
    if (next === d) return;
    latest.current = next;
    setChanges(next);
    setSaveError(null);
    saver.set(next);
  };
  // unmount (incl. a StrictMode re-mount): send a waiting change now rather than drop it
  useEffect(() => () => saver.flush(), [saver]);
  // leaving the inventory or hiding the page sends a waiting change at once; coming back with nothing
  // waiting re-reads the server, so a change made on another device shows up here
  useEffect(() => {
    if (!active) { saver.flush(); return; }
    // a save sent while the tab is going away uses keepalive so closing the tab does not cancel it
    const leave = () => {
      wire.current.leaving = true;
      saver.flush();
      wire.current.leaving = false;
    };
    const onVisible = () => {
      if (document.visibilityState === "hidden") return leave();
      // tab shown again: re-read at most every 30 s (keeps Workers requests low)
      const now = Date.now();
      if (saver.busy() || latest.current || now - wire.current.loadedAt < 30_000) return;
      wire.current.loadedAt = now;
      void wire.current.load(false);
    };
    wire.current.loadedAt = Date.now();
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active, saver]);
  const [cat, setCat] = useState<ItemCategory>("dice");
  const [open, setOpen] = useState<ItemDef | null>(null);
  const [combo, setCombo] = useState(false);
  const [swapFor, setSwapFor] = useState<ItemDef | null>(null);
  const [confirmUp, setConfirmUp] = useState<{ item: ItemDef; cost: number; to: number } | null>(null);
  const [text, setText] = useState("");
  const [sort, setSort] = useState<InvSort>("recent");
  const [view, setView] = useState<InvView>("all");
  const [group, setGroup] = useState("all");
  const name = useNickname();
  const account = accountOf(session());
  // SOCIAL-INVENTORY-2: favorites live on this device only (no server write)
  const [favs, setFavs] = useState<string[]>(() => loadFavorites(account));
  const favSet = useMemo(() => new Set(favs), [favs]);
  const flipFavorite = (id: string) => setFavs((cur) => { const next = toggleFavorite(cur, id); storeFavorites(account, next); return next; });
  const [presets, setPresets] = useState<Preset[]>(() => loadPresets(account));
  const [presetName, setPresetName] = useState("");
  const [presetNote, setPresetNote] = useState("");
  const grid = useRef<HTMLDivElement>(null);

  const owned = ownedMap(snap);
  const acquired = new Map((snap?.inventory ?? []).map((i) => [i.id, i.at]));
  const mine = ITEMS.filter((i) => !i.retired && isOwned(i, owned));
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c.id, mine.filter((i) => i.category === c.id).length])) as Record<ItemCategory, number>;
  useEffect(() => {
    if (!active || !intent || !snap) return;
    const item = itemById(intent.item);
    if (item && isOwned(item, owned)) {
      setCat(item.category);
      setOpen(item);
    }
    clearIntent();
  }, [active, intent, snap]);
  const isEquipped = (i: ItemDef) => wears(draft, i);
  const toggle = (i: ItemDef) =>
    change((d) => {
      if (!snap) return d;
      if (i.category === "emote" || i.category === "chat") {
        // QUICK-CHAT-1: emotes and lines share ONE pool of slots and one order (see src/social/quick.ts).
        const key = listKey(i.category);
        const order = normalizeQuick(d.quick, d.emotes, d.chats);
        if (d[key].includes(i.id)) {
          if (order.length <= 1) return d;
          count(statKey("social.equip", i.id, "off"));
          return { ...d, [key]: d[key].filter((x) => x !== i.id), quick: order.filter((x) => x !== i.id) };
        }
        if (order.length >= slotPool(snap.slots)) {
          // INVENTORY-SWAP-1: full → choose the slot to take over instead of unequip + equip + re-order
          setSwapFor(i);
          return d;
        }
        count(statKey("social.equip", i.id, "on"));
        return { ...d, [key]: [...d[key], i.id], quick: [...order, i.id] };
      }
      const slot = i.category as (typeof SINGLE_SLOTS)[number];
      // a single slot cannot be empty: unequipping returns it to the free default item
      const on = d[slot] !== i.id;
      if (i.category === "dice" || i.category === "board") count(statKey("cosmetic.equip", i.id, on ? "on" : "off")); // GROWTH-ANALYTICS-1
      if (!on) return { ...d, [slot]: DEFAULT_LOADOUT[slot] };
      return { ...d, [slot]: i.id };
    });
  const swapIn = (outId: string) => {
    const inItem = swapFor;
    setSwapFor(null);
    if (!inItem) return;
    change((d) => {
      const order = normalizeQuick(d.quick, d.emotes, d.chats);
      if (!order.includes(outId) || order.includes(inItem.id)) return d;
      const moved = replaceQuick(order, outId, inItem.id);
      const kinds = splitByKind(moved, (id) => { const c = itemById(id)?.category; return c === "emote" || c === "chat" ? c : null; });
      count(statKey("social.equip", outId, "off"));
      count(statKey("social.equip", inItem.id, "on"));
      return { ...d, quick: moved, emotes: kinds.emotes, chats: kinds.chats };
    });
  };
  const reorder = (from: number, to: number) =>
    change((d) => {
      const order = normalizeQuick(d.quick, d.emotes, d.chats);
      if (from === to || to < 0 || to >= order.length) return d;
      const moved = arrayMove([...order], from, to);
      // the per-kind lists (what the server's say check and the public look read) keep following the one order
      const kinds = splitByKind(moved, (id) => { const c = itemById(id)?.category; return c === "emote" || c === "chat" ? c : null; });
      return { ...d, quick: moved, emotes: kinds.emotes, chats: kinds.chats };
    });
  const shownLevel = (i: ItemDef) => (draft?.levels[i.id] ?? owned.get(i.id) ?? 1);
  const listKind = cat === "emote" || cat === "chat" ? cat : null;
  const upgradeInfo = (i: ItemDef) => {
    const have = owned.get(i.id) ?? 1;
    const cost = shopUpgradeCost(i, have);
    return { have, cost, supported: !!snap && upgradeSupportedOn(i, snap.catalogRev) };
  };
  const tierRank = (i: ItemDef) => TIERS.findIndex((t) => t.id === i.tier);
  const shown = mine
    .filter((i) => i.category === cat && matchesText(i, text))
    .filter((i) => inGroup(i, group))
    .filter((i) => view === "all" || (view === "equipped" ? isEquipped(i) : view === "unequipped" ? !isEquipped(i) : view === "favorite" ? favSet.has(i.id) : upgradeInfo(i).cost !== null))
    .sort((a, b) => sort === "recent" ? (acquired.get(b.id) ?? 0) - (acquired.get(a.id) ?? 0) || tierRank(b) - tierRank(a)
      : sort === "tier-desc" ? tierRank(b) - tierRank(a) : sort === "level" ? (owned.get(b.id) ?? 1) - (owned.get(a.id) ?? 1) || tierRank(b) - tierRank(a)
      : a.name.localeCompare(b.name, localeTag()));
  // 즐겨찾기 first (stable), on top of whichever order was picked
  const shownList = favoritesFirst(shown, favSet);
  const groupTally = groupCounts(mine, cat);
  const focusCategory = (c: ItemCategory) => {
    setCat(c);
    setGroup("all");
    setView("all");
    setText("");
    requestAnimationFrame(() => grid.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  };
  const savePreset = () => {
    if (!draft) return;
    const label = (presetName.trim() || tr("프리셋 {p0}", { p0: presets.length + 1 })).slice(0, 20);
    const next = [...presets, { id: Math.random().toString(36).slice(2, 10), name: label, loadout: draft, at: Date.now() }].slice(0, MAX_PRESETS);
    setPresets(next);
    setPresetName("");
    setPresetNote(storePresets(account, next) ? tr("‘{label}’ 프리셋을 이 기기에 저장했어요.", { label }) : tr("이 브라우저에는 프리셋을 저장할 수 없어요."));
  };
  const removePreset = (id: string) => {
    const next = presets.filter((p) => p.id !== id);
    setPresets(next);
    storePresets(account, next);
    setPresetNote(tr("프리셋을 지웠어요."));
  };
  const usePreset = (p: Preset) => {
    if (!snap) return;
    const applied = applyPreset(p, owned, snap.slots);
    change(() => applied.loadout);
    setSaved("");
    setPresetNote(applied.message);
  };
  if (!active) return null;
  const synergy = draft ? synergyOf(draft.dice, draft.board) : null;
  const diceItem = draft ? itemById(draft.dice) : null;
  const boardItem = draft ? itemById(draft.board) : null;
  const bubble = bubbleOf(draft ? lookAt(itemById(draft.bubble), shownLevel(itemById(draft.bubble)!)).css ?? "" : "");
  return (
    <section className="inventory-page" role="tabpanel" aria-label={tr("인벤토리")}>
      <Gate server={server} go={go}>
        {!snap || !draft ? (
          <p className="econ-note" role="status">
            <BrandMark /> {tr("불러오는 중…")}
          </p>
        ) : (
          <>
            <div className="inv-top">
              <section className="loadout-preview" aria-label={tr("장착 미리보기")}>
                <div className="loadout-stage">
                  {(() => {
                    const theme = boardTheme(boardItem, shownLevel(boardItem!), false);
                    const look = diceItem ? lookAt(diceItem, shownLevel(diceItem)).dice : null;
                    return (
                      <div className={"loadout-board board-sample" + theme.className} style={theme.style} data-synergy={synergy?.kind}>
                        {[5, 3, 6].map((v) => look ? (nextDieOf(look) ? <ItemThumb key={v} item={diceItem!} level={shownLevel(diceItem!)} size={54} /> : <DiceFace key={v} item={diceItem!} level={shownLevel(diceItem!)} size={44} value={v} />) : <DieIcon key={v} value={v} />)}
                      </div>
                    );
                  })()}
                  <div className="loadout-card">
                    <PlayerTag name={name} look={publicLook(draft, owned)} me />
                    <span className={"feed-msg chat sample " + bubble.className} style={bubble.style}><b className="feed-from">{name}</b> {tr("좋은 경기 해요!")}</span>
                    <span className="loadout-emotes">{draft.emotes.map((id) => <span key={id} className="loadout-emote"><EmoteFace id={id} text={itemById(id)?.look.text ?? ""} /></span>)}</span>
                  </div>
                  <button type="button" className="secondary loadout-roll" onClick={() => setCombo(true)}><Dices size={15} aria-hidden="true" /> {tr("이 조합으로 굴려 보기")}</button>
                </div>
                <ul className="loadout-slots" aria-label={tr("장착한 아이템")}>
                  {SINGLE_SLOTS.map((slot) => {
                    const item = itemById(draft[slot]);
                    if (!item) return null;
                    const changed = snap.loadout[slot] !== draft[slot] || snap.loadout.levels[item.id] !== draft.levels[item.id];
                    return (
                      <li key={slot}>
                        <button type="button" className={"loadout-slot" + (cat === slot ? " active" : "") + (changed ? " changed" : "")} onClick={() => focusCategory(slot)} aria-label={tr("{p0}: {name}{p2} — 바꾸기", { p0: SLOT_LABEL[slot], name: item.name, p2: changed ? tr(" (저장 중)") : "" })}>
                          <ItemThumb item={item} level={shownLevel(item)} size={40} />
                          <span><small>{SLOT_LABEL[slot]}</small><b>{item.name}</b>{item.maxLevel > 1 && <em>Lv.{shownLevel(item)}</em>}</span>
                        </button>
                      </li>
                    );
                  })}
                  {(["emote", "chat"] as const).map((kind) => (
                    <li key={kind}>
                      <button type="button" className={"loadout-slot" + (cat === kind ? " active" : "")} onClick={() => focusCategory(kind)} aria-label={tr("{p0} {p1}개 — 바꾸기", { p0: kind === "emote" ? tr("이모티콘") : tr("채팅"), p1: draft[listKey(kind)].length })}>
                        <span className="loadout-slot-count">{draft[listKey(kind)].length}</span>
                        <span><small>{kind === "emote" ? tr("이모티콘") : tr("채팅")}</small><b>{kind === "emote" ? draft.emotes.map((id) => <span key={id} className="loadout-emote"><EmoteFace id={id} text={itemById(id)?.look.text ?? ""} /></span>) : tr("{p0}개 문구", { p0: draft.chats.length })}</b></span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="loadout-save" data-autosave={autosave}>
                  <small role="status" className="autosave-state">
                    {autosave === "waiting" || autosave === "saving" ? tr("저장 중…") : autosave === "failed" ? tr("저장하지 못했어요") : autosave === "saved" ? <><Check size={12} aria-hidden="true" /> {tr("저장됨")}</> : tr("바꾸면 바로 저장돼요")}
                  </small>
                  {saveError && <button type="button" className="text-button" onClick={() => change(() => saveError.attempted)}>{tr("다시 시도")}</button>}
                </div>
              </section>
              {synergy ? <p className="collection-banner active" style={{ "--col": synergy.color } as React.CSSProperties}><b>{synergy.name} {tr("시너지 켜짐")}</b></p>
                : (() => {
                  const hint = COLLECTIONS.find((c) => c.dice.includes(draft.dice) || c.boards.includes(draft.board));
                  return hint ? <p className="collection-banner" style={{ "--col": hint.color } as React.CSSProperties}><b>{hint.name} {tr("컬렉션")}</b> {tr("· 같은 테마의")} {hint.dice.includes(draft.dice) ? tr("보드판") : tr("주사위")}{tr("을 함께 장착하면 시너지 연출이 켜져요.")}</p> : null;
                })()}
            </div>
            {busy && <p className="econ-note" role="status"><BrandMark /> {tr("저장 중…")}</p>}
            {saved && !open && <p className="econ-ok" role="status">{saved}</p>}
            {error && !open && <p className="error-message" role="alert">{error}</p>}
            {saveError && !open && <p className="error-message" role="alert">{tr("장착을 저장하지 못해 마지막으로 저장된 장착으로 되돌렸어요.")} {saveError.message}</p>}
            <div className="inv-layout" ref={grid}>
              <aside className="shop-side inv-side">
                <CategoryTabs value={cat} onChange={(c) => { setCat(c); setView("all"); setGroup("all"); }} counts={counts} />
              </aside>
              <div className="inv-main">
                <div className="shop-toolbar">
                  <SearchBox value={text} onChange={setText} label={tr("보유 상품 검색")} />
                  <div className="econ-filters">
                    <Select label={tr("보기")} value={view} onChange={setView} options={(["all", "equipped", "unequipped", "upgradable", "favorite"] as const).map((v) => ({ value: v as InvView, label: t(v === "favorite" ? "inv.fav" : `inv.view.${v}` as const) }))} />
                    <Select label={tr("정렬")} value={sort} onChange={setSort} options={[{ value: "recent" as InvSort, label: tr("최근 획득순") }, { value: "tier-desc" as InvSort, label: tr("등급 높은순") }, { value: "level" as InvSort, label: tr("강화 단계순") }, { value: "name" as InvSort, label: tr("이름순") }]} />
                  </div>
                </div>
                {groupsFor(cat).length > 0 && <GroupChips category={cat} value={group} onChange={setGroup} counts={groupTally} />}
                {listKind && (() => {
                  const order = normalizeQuick(draft.quick, draft.emotes, draft.chats);
                  const pool = slotPool(snap.slots);
                  return (
                    <div className="inv-order-box">
                      <strong>{t("inv.quick.title")} · {t("inv.quick.count", { n: order.length, max: pool })}</strong>
                      <small className="inv-order-hint">{t("inv.quick.hint", { n: QUICK_DEFAULT })} {order.length >= pool && t("inv.quick.full")}</small>
                      <InvOrder label={t("inv.quick.title")} barCount={QUICK_DEFAULT} barLabel={t("inv.quick.bar", { n: QUICK_DEFAULT })} restLabel={t("inv.quick.rest")}
                        entries={order.map((id) => ({ id, text: itemById(id)?.look.text ?? "", name: itemById(id)?.name ?? tr("항목"), kind: itemById(id)?.category === "emote" ? "emote" as const : "chat" as const }))}
                        onReorder={reorder} />
                      <small className="inv-order-hint">{t("inv.quick.pool")}</small>
                      <SlotExpander kind={listKind} have={snap.slots[listKind]} wallet={snap.wallet} ready busy={busy} confirm
                        onBuy={(currency, price) => void act(() => buySlot(server!, listKind, currency, { expectedPrice: price, configVersion: snap.config }), tr("{p0} 슬롯을 늘렸어요", { p0: listKind === "emote" ? tr("이모티콘") : tr("채팅") })).then((r) => r && setSaved(r))} />
                    </div>
                  );
                })()}
                {shownList.length === 0 ? <p className="econ-note shop-empty">{t(text || view !== "all" || group !== "all" ? "inv.noMatch" : "inv.noneInCategory")} <button type="button" className="text-button" onClick={() => go("shop")}>{t("inv.findInShop")}</button></p> : (
                  <ul className="item-grid" aria-label={tr("보유 아이템")}>
                    {shownList.map((i) => {
                      const up = upgradeInfo(i);
                      return (
                        <ItemCard key={i.id} item={i} owned equipped={isEquipped(i)} level={shownLevel(i)} onOpen={() => setOpen(i)}
                          favorite={listKind ? { on: favSet.has(i.id), toggle: () => flipFavorite(i.id) } : undefined}
                          action={<span className="item-card-actions">
                            <button type="button" className={"item-equip " + (isEquipped(i) ? "primary" : "secondary")}
                              aria-pressed={isEquipped(i)} aria-label={`${i.name} ${isEquipped(i) ? (listKind ? tr("해제") : tr("장착됨")) : tr("장착")}`} onClick={() => toggle(i)}>
                              {isEquipped(i) ? (listKind ? tr("해제") : tr("장착 중")) : tr("장착")}
                            </button>
                            {up.cost !== null && up.supported && (
                              <Tooltip text={tr("Lv.{p0} 강화 · {p1}코인", { p0: up.have + 1, p1: fmt(up.cost) })}>
                              <button type="button" className="item-up secondary" disabled={busy || snap.wallet.coins < up.cost}
                                aria-label={tr("{name} 목록에서 Lv.{p1}로 강화, {p2}코인", { name: i.name, p1: up.have + 1, p2: fmt(up.cost) })} onClick={() => { setSaved(""); setConfirmUp({ item: i, cost: up.cost!, to: up.have + 1 }); }}>
                                <Sparkles size={13} aria-hidden="true" /> {fmt(up.cost)}
                              </button>
                              </Tooltip>
                            )}
                          </span>} />
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
            <div className="inv-panels">
              <section className="inv-presets" aria-labelledby="inv-presets-title">
                <h2 id="inv-presets-title">{tr("장착 프리셋")} <small>{tr("이 기기에 저장돼요")}</small></h2>
                {presets.length > 0 && (
                  <ul className="preset-list">
                    {presets.map((p) => {
                      const pd = itemById(p.loadout.dice), pb = itemById(p.loadout.board);
                      return (
                        <li key={p.id}>
                          <span className="preset-art" aria-hidden="true">{pd && <ItemThumb item={pd} size={30} />}{pb && <ItemThumb item={pb} size={30} />}</span>
                          <b>{p.name}</b>
                          <button type="button" className="secondary" onClick={() => usePreset(p)} aria-label={tr("{name} 프리셋 불러오기", { name: p.name })}>{tr("불러오기")}</button>
                          <button type="button" className="icon-button" onClick={() => removePreset(p.id)} aria-label={tr("{name} 프리셋 지우기", { name: p.name })}><Trash2 size={15} /></button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <div className="preset-new">
                  <input type="text" maxLength={20} value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder={tr("프리셋 {p0}", { p0: presets.length + 1 })} aria-label={tr("새 프리셋 이름")} disabled={presets.length >= MAX_PRESETS} />
                  <button type="button" className="secondary" onClick={savePreset} disabled={presets.length >= MAX_PRESETS}>{tr("프리셋으로 저장")}</button>
                </div>
                {presets.length >= MAX_PRESETS && <small className="econ-note">{tr("프리셋은")} {MAX_PRESETS}{tr("개까지 저장할 수 있어요.")}</small>}
                {presetNote && <p className="econ-note" role="status">{presetNote}</p>}
              </section>
              <section className="inv-collections" aria-labelledby="inv-collections-title">
                <h2 id="inv-collections-title">{tr("컬렉션 진행도")}</h2>
                <ul className="collection-progress">
                  {themeProgress(new Set(owned.keys())).map(({ collection: c, have, total }) => (
                    <li key={c.id} style={{ "--col": c.color } as React.CSSProperties} className={have === total ? "complete" : ""}>
                      <span className="cp-name"><b>{c.name}</b> <small>{have}/{total}</small>{synergy?.id === c.id && <em>{tr("시너지 켜짐")}</em>}</span>
                      <span className="theme-bar" aria-hidden="true"><i style={{ width: `${(have / Math.max(1, total)) * 100}%` }} /></span>
                      <button type="button" className="text-button" onClick={() => onIntent("shop", { collection: c.id })} aria-label={tr("{name} 컬렉션 상점에서 보기", { name: c.name })}>{tr("상점")}</button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </>
        )}
      </Gate>
      {active && open && snap && draft && (
        <ItemDetail item={open} initialLevel={shownLevel(open)} unlocked={owned.get(open.id) ?? 1} onClose={() => setOpen(null)}
          status={<><Check size={14} aria-hidden="true" /> {isEquipped(open) ? tr("지금 장착 중") : tr("보유 중 · 장착하지 않음")}</>}>
          {(previewLevel) => {
            const i = open;
            const have = owned.get(i.id) ?? 1;
            const cost = shopUpgradeCost(i, have);
            const upgradeSupported = upgradeSupportedOn(i, snap.catalogRev);
            const pickable = previewLevel <= have && (previewLevel === 1 || upgradeSupported);
            return (
              <>
                <p className="item-short">{tr("보유 Lv.")}{have} {tr("· 선택 Lv.")}{shownLevel(i)}</p>
                {saved && <p className="econ-ok" role="status">{saved}</p>}
                {error && <p className="error-message" role="alert">{error}</p>}
                {saveError && <p className="error-message" role="alert">{tr("장착을 저장하지 못해 되돌렸어요.")} {saveError.message}</p>}
                <button type="button" className={isEquipped(i) ? "secondary" : "primary"} onClick={() => toggle(i)}>
                  {isEquipped(i) ? tr("장착 해제") : tr("장착")}
                </button>
                {i.maxLevel > 1 && (
                  <button type="button" className="secondary" disabled={!pickable || shownLevel(i) === previewLevel} onClick={() => change((d) => ({ ...d, levels: { ...d.levels, [i.id]: previewLevel } }))}>
                    {pickable ? tr("Lv.{previewLevel} 모습으로 표시", { previewLevel }) : !upgradeSupported ? tr("Lv.{previewLevel} 서버 지원 준비 중", { previewLevel }) : tr("Lv.{previewLevel}은 강화 후 사용", { previewLevel })}
                  </button>
                )}
                {cost !== null && (!upgradeSupported ? (
                  <p className="item-short" role="status">{tr("현재 서버에서는 이 단계의 강화를 준비 중이에요.")}</p>
                ) : (
                  <button type="button" className="secondary" disabled={busy || snap.wallet.coins < cost} onClick={() => {
                    setSaved("");
                    setConfirmUp({ item: i, cost, to: have + 1 });
                  }} aria-label={tr("{name} Lv.{p1} 강화", { name: i.name, p1: have + 1 })}>
                    <Sparkles size={15} /> Lv.{have + 1} {tr("강화 ·")} <Coins size={13} /> {fmt(cost)}
                  </button>
                ))}
                <small className="item-short">{tr("장착·단계 변경은 바로 저장되고 다음 경기부터 상대에게 보여요.")}</small>
              </>
            );
          }}
        </ItemDetail>
      )}
      {active && combo && draft && diceItem && <ComboDialog dice={diceItem} board={boardItem} level={shownLevel(diceItem)} onClose={() => setCombo(false)} />}
      {(() => {
        const toEntry = (id: string): SwapEntry => { const it = itemById(id); return { id, text: it?.look.text ?? "", name: it?.name ?? tr("항목"), kind: it?.category === "emote" ? "emote" : "chat" }; };
        const order = draft ? normalizeQuick(draft.quick, draft.emotes, draft.chats) : [];
        return <SwapDialog open={active && !!swapFor && !!draft} incoming={swapFor ? toEntry(swapFor.id) : null} entries={order.map(toEntry)} barCount={QUICK_DEFAULT} onPick={swapIn} onCancel={() => setSwapFor(null)} />;
      })()}
      <ConfirmDialog
        open={active && !!confirmUp}
        title={tr("강화할까요?")}
        message={confirmUp ? tr("코인 {p0}개로 Lv.{to}가 돼요. 가격은 서버에서 한 번 더 확인해요.", { p0: fmt(confirmUp.cost), to: confirmUp.to }) : ""}
        confirmLabel={tr("강화")}
        cancelLabel={tr("취소")}
        confirmDisabled={!confirmUp || busy || !snap || snap.wallet.coins < confirmUp.cost}
        onCancel={() => setConfirmUp(null)}
        onConfirm={() => {
          const c = confirmUp;
          setConfirmUp(null);
          if (!c || !snap || !upgradeSupportedOn(c.item, snap.catalogRev)) return;
          void act(async () => {
            // SEC-08: the level the player confirmed from; a second tab or a late retry cannot upgrade twice
            const updated = await upgrade(server!, c.item.id, { expectedLevel: c.to - 1, expectedPrice: c.cost, configVersion: snap.config });
            if (!updated.inventory.some((entry) => entry.id === c.item.id && entry.level >= c.to)) {
              throw new EconomyError("UPGRADE_UNCONFIRMED", tr("강화 결과를 확인하지 못했어요. 보유 단계와 지갑(상단 코인·보석)의 재화 내역을 확인해 주세요."));
            }
            return updated;
          }, tr("{name} Lv.{to} 강화 완료", { name: c.item.name, to: c.to })).then((r) => r && setSaved(r));
        }}
      >
        {confirmUp && snap && (() => {
          const have = snap.wallet.coins;
          return <ConfirmSummary preview={<ItemThumb item={confirmUp.item} level={confirmUp.to} size={52} />} name={confirmUp.item.name}
            sub={`${categoryLabel(confirmUp.item.category)} · ${tierLabel(confirmUp.item.tier)}`}
            rows={[
              { label: tr("강화 단계"), value: `Lv.${confirmUp.to - 1} → Lv.${confirmUp.to}`, tone: "strong" },
              { label: tr("필요 코인"), value: `코인 ${fmt(confirmUp.cost)}` },
              { label: tr("보유 코인"), value: fmt(have) },
              { label: tr("강화 후 잔액"), value: have >= confirmUp.cost ? tr("코인 {p0}", { p0: fmt(have - confirmUp.cost) }) : tr("부족"), tone: have >= confirmUp.cost ? undefined : "short" },
            ]}
            note={have < confirmUp.cost ? tr("코인이 {p0}개 부족해요.", { p0: fmt(confirmUp.cost - have) }) : undefined} />;
        })()}
      </ConfirmDialog>
    </section>
  );
}

/** The equipped die on the equipped board, live (the single active stage while open). Nothing is saved. */
function ComboDialog({ dice, board, level, onClose }: { dice: ItemDef; board: ItemDef | null; level: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useActivityDialog(dialog);
  return (
    <dialog ref={dialog} className="modal item-detail combo-dialog" aria-label={tr("장착 조합 미리보기")} onCancel={(e) => { e.preventDefault(); onClose(); }} onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); onClose(); } }}>
      <div className="item-detail-head">
        <div><h2>{tr("장착 조합 미리보기")}</h2><p>{dice.name}{board ? ` + ${board.name}` : ""}</p></div>
        <button type="button" className="icon-button" aria-label={tr("닫기")} onClick={onClose}><X size={18} /></button>
      </div>
      <ItemStage item={dice} level={level} partnerId={board && board.acquisition !== "default" ? board.id : null} />
    </dialog>
  );
}
