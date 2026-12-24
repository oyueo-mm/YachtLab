import { localeTag } from "../i18n/locale";
import { t } from "../i18n";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useCountUp } from "../feedback/feedback";
import { Backpack, Coins, Dices, Gem, Globe, History, ListChecks, LogIn, LogOut, Maximize, Menu, Minimize, Settings, Store, UserRound, UsersRound, X } from "lucide-react";
import { WalletSheet } from "./wallet/WalletSheet";
import { labTools, routes, type Route } from "../routes";
import { signOut } from "../identity/account-client";
import { useNickname } from "../identity/display-name";
import { GUEST_LOOK } from "../economy/live/catalog";
import { PlayerTag } from "../play/Looks";
import type { useProfileEconomy } from "./profile-economy";
import "./navigation.css";
import "./header-ui1.css";
import "./header-ui3.css";
import "./header-fit.css";
import { useHeaderFit } from "./header-fit";
import { useInbox } from "./Friends";
import { FriendsButton, FriendsPanel } from "./FriendsPanel";
import { asRoute, mailboxAvailable, useServerFeatures, visibleEntries, type Entry } from "./entries";
import { useMailboxBadge } from "../engagement/mailbox-client";
import { Bell, CalendarCheck, Download, Inbox, Lightbulb, Sun } from "lucide-react";
import { requestInstall } from "../pwa/install";
import { useInstallOffer } from "../pwa/InstallGuide";

export function FullscreenToggle() {
  const supported = typeof document !== "undefined" && !!document.fullscreenEnabled && !!document.documentElement.requestFullscreen;
  const [active, setActive] = useState(() => supported && !!document.fullscreenElement);
  useEffect(() => {
    if (!supported) return;
    const sync = () => setActive(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [supported]);
  if (!supported) return null;
  return (
    <button
      type="button"
      className="icon-button shell-icon shell-fullscreen"
      aria-label={active ? t("shell.fullscreen.exit") : t("shell.fullscreen")}
      title={active ? t("shell.fullscreen.exit") : t("shell.fullscreen")}
      onClick={() => {
        if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
        else void document.documentElement.requestFullscreen().catch(() => undefined);
      }}
    >
      {active ? <Minimize size={19} /> : <Maximize size={19} />}
    </button>
  );
}

const groups = () => [
  // D-316: no offline chooser any more; the AI match is the offline entry the home cards also open first.
  { label: t("shell.nav.game"), items: [["online", t("shell.nav.online"), Globe], ["play-setup", t("shell.nav.ai"), Dices]] },
  { label: t("shell.nav.activity"), items: [["friends", t("shell.nav.friends"), UsersRound], ["records", t("shell.nav.records"), History], ["quests", t("shell.nav.quests"), ListChecks]] },
] as const;
// MOBILE-S21-1 (D-861): the header icons that step aside on a narrow or enlarged-text phone stay reachable here.
const shopGroup = () => ({ label: t("nav.group.shop"), items: [["shop", t("nav.shop"), Store], ["inventory", t("nav.inventory"), Backpack]] as const });

type HeaderProfile = ReturnType<typeof useProfileEconomy>;

function Sidebar({ route, navigate, profile, server }: { route: Route; navigate: (r: Route) => void; profile: HeaderProfile; server: string | null }) {
  // Other tracks' screens appear only with their route merged AND their server flag on (shell/entries.ts).
  const extra = visibleEntries(useServerFeatures(server), profile.signedIn);
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [phase, setPhase] = useState<"closed" | "open" | "closing">("closed");
  const target = useRef<Route | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const box = useInbox();
  const alerts = profile.signedIn ? box.requests + box.invites.filter((invite) => invite.expires > Date.now()).length : 0;
  const quests = profile.snapshot?.state;
  const installOffer = useInstallOffer();
  const current = route === "online-room" || route === "spectate" ? "online" :
    route === "play" ? "play-setup" : route === "achievements" ? "quests" : route === "draw" ? "shop" : route;

  useLayoutEffect(() => {
    if (!dialog.current?.open) return;
    dialog.current.close();
    target.current = null;
    pointer.current = null;
    setPhase("closed");
  }, [route]);

  const close = (next?: Route) => {
    if (phase !== "open") return;
    target.current = next && next !== route ? next : null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) finish();
    else setPhase("closing");
  };
  const finish = () => {
    if (!dialog.current?.open) return;
    dialog.current.close();
    setPhase("closed");
    const next = target.current;
    target.current = null;
    if (next) navigate(next);
  };
  useEffect(() => {
    if (phase !== "closing") return;
    const timer = window.setTimeout(finish, 260);
    return () => clearTimeout(timer);
  }, [phase, route]);

  return <>
    <button type="button" className="icon-button shell-icon header-menu" aria-label={t("shell.menu")} aria-controls={id} aria-expanded={phase === "open"} aria-haspopup="dialog" onClick={() => {
      if (dialog.current?.open) return;
      setPhase("open");
      dialog.current?.showModal();
    }}><Menu size={20} aria-hidden="true" />{alerts > 0 && <b className="header-badge menu-alert-dot" aria-hidden="true" />}</button>
    <dialog id={id} ref={dialog} className="mobile-nav-dialog" data-phase={phase} aria-label={t("shell.menu")}
      onAnimationEnd={(event) => { if (event.target === event.currentTarget && phase === "closing") finish(); }}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      onPointerDown={(event) => { if (event.pointerType === "touch" && event.target !== event.currentTarget) pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY }; }}
      onPointerCancel={() => { pointer.current = null; }}
      onPointerUp={(event) => {
        const start = pointer.current;
        pointer.current = null;
        if (start?.id !== event.pointerId) return;
        const left = start.x - event.clientX;
        if (left > 55 && left > 1.4 * Math.abs(event.clientY - start.y)) close();
      }}>
      <div className="mobile-nav-heading">
        <strong>{t("shell.menu")}</strong>
        <button type="button" className="icon-button" aria-label={t("shell.menu.close")} autoFocus onClick={() => close()}><X size={20} aria-hidden="true" /></button>
      </div>
      <nav className="mobile-nav-links" aria-label={t("shell.menu.main")}>
        {[...groups(), shopGroup()].map(({ label, items }) => <section className="sidebar-group" aria-label={label} key={label}>
          <h2>{label}</h2>
          {items.map(([item, title, Icon]) => <button type="button" key={item} aria-current={current === item ? "page" : undefined} onClick={() => close(item)}>
            <Icon size={18} aria-hidden="true" />{title}
            {item === "friends" && alerts > 0 && <b className="menu-badge" aria-label={t("shell.alerts.count", { n: alerts })}>{alerts}</b>}
            {item === "quests" && (quests?.dailyAll || quests?.weeklyAll) && <b className="menu-badge" aria-label={t("shell.quests.done")}>✓</b>}
          </button>)}
          {extra.filter((e) => e.group === label).map((e) => <EntryButton key={e.id} entry={e} current={current} close={close} />)}
        </section>)}
        {extra.some((e) => e.group === "소식") && <section className="sidebar-group" aria-label={t("shell.news")}>
          <h2>{t("shell.news")}</h2>
          {extra.filter((e) => e.group === "소식").map((e) => <EntryButton key={e.id} entry={e} current={current} close={close} />)}
        </section>}
        {installOffer && <section className="sidebar-group" aria-label={t("shell.app")}>
          <h2>{t("shell.app")}</h2>
          <button type="button" onClick={() => {
            // The native dialog needs this click; the menu closes behind it.
            requestInstall();
            close();
          }}><Download size={18} aria-hidden="true" />{t("shell.app.install")}</button>
        </section>}
      </nav>
    </dialog>
  </>;
}

const ENTRY_ICON = { daily: Sun, rewards: CalendarCheck, mailbox: Bell, suggestions: Lightbulb } as const;
function EntryButton({ entry, current, close }: { entry: Entry; current: string; close: (r?: Route) => void }) {
  const Icon = ENTRY_ICON[entry.id];
  return <button type="button" aria-current={current === entry.id ? "page" : undefined} onClick={() => close(asRoute(entry.id))}>
    <Icon size={18} aria-hidden="true" />{entry.title}
  </button>;
}

function ProfileMenu({ route, server, profile, navigate, openSettings }: { route: Route; server: string | null; profile: HeaderProfile; navigate: (route: Route) => void; openSettings: () => void }) {
  const [open, setOpen] = useState(false);
  const name = useNickname();
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const look = profile.snapshot?.look ?? GUEST_LOOK;
  useEffect(() => { setOpen(false); }, [route, profile.signedIn]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [open]);
  const choose = (target: Route) => {
    setOpen(false);
    trigger.current?.focus();
    if (target !== route) navigate(target);
  };
  return <div ref={anchor} className="top-profile" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <button ref={trigger} type="button" className="icon-button shell-icon top-profile-button" aria-label={t("shell.profileMenu")} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <PlayerTag name={name} look={look} me compact />
    </button>
    <div id={id} className="top-profile-panel" hidden={!open}>
      <div className="top-profile-name"><PlayerTag name={name || t("shell.guest")} look={look} me /></div>
      <button type="button" onClick={() => choose("profile")}><UserRound size={17} aria-hidden="true" /> {t("shell.profile")}</button>
      {/* UI-3 (D-381): settings moved here from the header — sound, screen, controls, app, help */}
      <button type="button" onClick={() => { setOpen(false); openSettings(); }}><Settings size={17} aria-hidden="true" /> {t("shell.settings")}</button>
      <button type="button" onClick={() => choose("account")}>
        {profile.signedIn ? <UserRound size={17} aria-hidden="true" /> : <LogIn size={17} aria-hidden="true" />}
        {profile.signedIn ? t("shell.account") : t("shell.signIn")}
      </button>
      {profile.signedIn && server && <button type="button" onClick={() => {
        setOpen(false);
        trigger.current?.focus();
        void signOut(server).catch(() => undefined);
      }}><LogOut size={17} aria-hidden="true" /> {t("shell.signOut")}</button>}
    </div>
  </div>;
}

/** FEEDBACK-1: a balance that counts up to a server-confirmed gain. Labels and test ids always carry the real value. */
function BalanceChip({ kind, label, value, Icon, compact }: { kind: "coin" | "gem"; label: string; value: number | undefined; Icon: typeof Coins; compact: Intl.NumberFormat }) {
  const { shown, gain, key } = useCountUp(value);
  return (
    <span className={kind + (gain ? " fb-balance-up" : "")} title={`${label} ${value?.toLocaleString(localeTag()) ?? "–"}`}>
      <Icon size={15} aria-hidden="true" />
      <b aria-hidden="true" className="balance-full" data-testid={kind === "coin" ? "coins" : "gems"} data-value={value}>{shown?.toLocaleString(localeTag()) ?? "–"}</b>
      <b aria-hidden="true" className="balance-compact">{shown === undefined ? "–" : compact.format(shown)}</b>
      {gain > 0 && <i key={key} className="fb-gain" aria-hidden="true">+{gain.toLocaleString(localeTag())}</i>}
    </span>
  );
}

export function TopBar({ route, server, profile, navigate, openSettings }: {
  route: Route; server: string | null; profile: HeaderProfile; navigate: (r: Route) => void; openSettings: () => void;
}) {
  const info = routes[route];
  const wallet = profile.snapshot?.wallet;
  const shopLinks = [{ route: "shop", title: t("nav.shop"), Icon: Store }, { route: "inventory", title: t("nav.inventory"), Icon: Backpack }] as const;
  const compactBalance = new Intl.NumberFormat(localeTag(), { notation: "compact", maximumFractionDigits: 1 });
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  useEffect(() => { setFriendsOpen(false); setWalletOpen(false); }, [route]);
  const header = useHeaderFit();
  return (
    <header ref={header} className={`shell-top shell-top-${info.shell}`} inert={route === "tutorial"}>
      <div className="shell-top-left">
        <Sidebar route={route} navigate={navigate} profile={profile} server={server} />
        <button type="button" className="wordmark" aria-label={t("shell.home")} onClick={() => route !== "home" && navigate("home")}>
          <img src={`${import.meta.env.BASE_URL}icons/yachtdicelab.svg`} width="32" height="32" alt="" />
          <span>Yacht<b>Dice</b>Lab</span>
        </button>
      </div>
      <div className="shell-top-right">
        {shopLinks.map(({ route: target, title, Icon }) => (
          <button type="button" key={target} className="header-shop icon-button shell-icon" data-header-item={target} aria-label={title}
            aria-current={target === route || (target === "shop" && route === "draw") ? "page" : undefined} title={title} onClick={() => target !== route && navigate(target)}>
            <Icon size={19} aria-hidden="true" /><span>{title}</span>
          </button>
        ))}
        <FriendsButton open={friendsOpen} current={route === "friends"} signedIn={profile.signedIn} onOpen={() => setFriendsOpen(true)} />
        {(profile.signedIn || profile.guestWallet) && <button type="button" className="top-wallet" aria-haspopup="dialog" aria-expanded={walletOpen}
          aria-label={t(profile.guestWallet ? "shell.wallet.openGuest" : "shell.wallet.open", { coins: wallet?.coins.toLocaleString(localeTag()) ?? "–", gems: wallet?.gems.toLocaleString(localeTag()) ?? "–" })}
          title={t("shell.wallet.title")} onClick={() => setWalletOpen(true)}>
          {([{ label: t("shell.coin"), value: wallet?.coins, Icon: Coins, kind: "coin" }, { label: t("shell.gem"), value: wallet?.gems, Icon: Gem, kind: "gem" }] as const).map(({ label, value, Icon, kind }) => (
            <BalanceChip key={kind} kind={kind} label={label} value={value} Icon={Icon} compact={compactBalance} />
          ))}
        </button>}
        {/* UI-3 (D-380·D-381): the header gear became 보관함; during a game the gear stays (sound / screen at hand) */}
        {info.shell === "game"
          ? <button type="button" className="icon-button shell-icon header-settings" aria-label={t("shell.settings")} title={t("shell.settings")} aria-haspopup="dialog" onClick={openSettings}><Settings size={20} /></button>
          : <MailboxButton route={route} server={server} signedIn={profile.signedIn} navigate={navigate} />}
        <ProfileMenu route={route} server={server} profile={profile} navigate={navigate} openSettings={openSettings} />
      </div>
      <FriendsPanel open={friendsOpen} onClose={() => setFriendsOpen(false)} server={server} navigate={navigate} />
      {(profile.signedIn || profile.guestWallet) && <WalletSheet open={walletOpen} onClose={() => setWalletOpen(false)} server={server} snapshot={profile.snapshot} guest={profile.guestWallet} navigate={navigate} />}
    </header>
  );
}

/** UI-3 보관함 entry: shown only when the server has something for it; the badge is real unread / unclaimed state. */
function MailboxButton({ route, server, signedIn, navigate }: { route: Route; server: string | null; signedIn: boolean; navigate: (r: Route) => void }) {
  const features = useServerFeatures(server);
  const on = mailboxAvailable(features, signedIn);
  const notices = (features as { notices?: unknown } | null)?.notices === true;
  const count = useMailboxBadge(on ? server : null, { notices, member: on && signedIn }, route);
  if (!on) return null;
  const label = count > 0 ? t("shell.mailbox.new", { n: count }) : t("shell.mailbox");
  return (
    <button type="button" className="icon-button shell-icon header-mailbox" aria-label={label} title={t("shell.mailbox")}
      aria-current={route === "mailbox" ? "page" : undefined} onClick={() => route !== "mailbox" && navigate("mailbox")}>
      <Inbox size={20} aria-hidden="true" />
      {count > 0 && <b className="header-badge" aria-hidden="true">{count > 9 ? "9+" : count}</b>}
    </button>
  );
}

export function LabNav({ route, navigate }: { route: Route; navigate: (r: Route) => void }) {
  const items: Route[] = ["lab", ...labTools];
  return (
    <nav className="lab-nav" aria-label={t("shell.lab.menu")}>
      <div className="lab-nav-inner">
        <span className="lab-badge">{t("shell.lab.badge")}</span>
        {items.map((id) => (
          <a
            key={id}
            href={`#${id}`}
            className={route === id ? "active" : ""}
            aria-current={route === id ? "page" : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate(id);
            }}
          >
            {id === "lab" ? t("shell.lab.overview") : routes[id].title}
          </a>
        ))}
      </div>
    </nav>
  );
}
