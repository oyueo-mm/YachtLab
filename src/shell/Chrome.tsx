import { LANGUAGE_PICKER_PUBLIC, LOCALE_NAMES, SELECTABLE_LOCALES, chooseLocale, getLocale, localeTag, type Locale } from "../i18n/locale";
import { t } from "../i18n";
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useCountUp } from "../feedback/feedback";
import { Backpack, Coins, Dices, Gem, Globe, History, ListChecks, LogIn, LogOut, Maximize, Menu, Minimize, Settings, Store, UserRound, UsersRound, X } from "lucide-react";
import { WalletSheet } from "./wallet/WalletSheet";
import { diceRenderer, sfxAudible, updateSettings, useSettings, webglAvailable, type DiceQuality, type FxQuality, type Settings as AppSettings } from "../settings";
import { clearAttribution } from "../analytics/attribution";
import { statsSwitchOn, writeConsent } from "../analytics/consent";
import { readAdConsent, subscribeAdConsent, writeAdConsent } from "../ads/consent";
import { adManager } from "../ads/runtime";
import { Segmented, Select, Sheet, Slider, Switch } from "../ui/kit";
import { openShortcutHelp } from "../ui/shortcuts";
import { resetAllSplits } from "../ui/board-split";
import { playSfx, unlockAudio } from "../sound";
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
import { LegalNav } from "../legal/LegalNav";
import { FriendsButton, FriendsPanel } from "./FriendsPanel";
import { asRoute, mailboxAvailable, useServerFeatures, visibleEntries, type Entry } from "./entries";
import { useMailboxBadge } from "../engagement/mailbox-client";
import { Bell, CalendarCheck, Download, Inbox, Lightbulb, Sun } from "lucide-react";
import { requestInstall } from "../pwa/install";
import { OPEN_SERVICE_INTRO_EVENT } from "../play/service-intro-event";
import { requestGuide } from "../ui/Coach";
import { HELP_GUIDES } from "../ui/help-guides";
import { resumePlayStats, setServerEnabled } from "../analytics/play-stats";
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

const qualityLabel = (): Record<DiceQuality, string> => ({ auto: t("shell.opt.auto"), "3d-high": t("shell.quality.high"), "3d": t("shell.quality.perf"), "2.5d": t("shell.quality.simple") });
const fxLabel = (): Record<FxQuality, string> => ({ auto: t("shell.opt.auto"), high: t("shell.fx.high"), low: t("shell.fx.low") });
const percent = (v: number) => `${Math.round(v)}%`;

function Row({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="settings-row">
      <span>
        <strong>{title}</strong>
        {note && <small>{note}</small>}
      </span>
      {children}
    </div>
  );
}

/**
 * Settings (2026-11-26): a centred modal on PC, a bottom sheet on phones. Changes save at once (this
 * browser only). Sound effects and music have separate switches and volumes under one master mute.
 */
export function SettingsDialog({ open, onClose, inGame = false }: { open: boolean; onClose: () => void; inGame?: boolean }) {
  const settings = useSettings();
  const adsOn = useSyncExternalStore(subscribeAdConsent, () => readAdConsent() === "granted", () => false);
  const systemReduced = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const canRender3d = !open || webglAvailable();
  const [splitReset, setSplitReset] = useState(false);
  const renderer = diceRenderer(settings);
  const installOffer = useInstallOffer();
  const coarse = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches && !window.matchMedia?.("(any-pointer: fine)").matches;
  const set = (patch: Partial<AppSettings>) => {
    updateSettings(patch);
    unlockAudio();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("shell.settings")} className="settings-dialog">
      <div className="settings-content" role="region" aria-label={t("shell.settings.items")} tabIndex={0} data-select-viewport>
        <section className="settings-group" aria-labelledby="settings-sound">
          <h3 id="settings-sound">{t("shell.sound")}</h3>
          <Row title={t("shell.mute")} note={t("shell.mute.note")}>
            <Switch label={t("shell.mute")} checked={settings.muted} onChange={(v) => set({ muted: v })} />
          </Row>
          <Row title={t("shell.sfx")}>
            <Switch label={t("shell.sfx")} checked={settings.sfx} disabled={settings.muted} onChange={(v) => set({ sfx: v })} />
          </Row>
          <Row title={t("shell.sfx.volume")}>
            <Slider label={t("shell.sfx.volume")} value={Math.round(settings.volume * 100)} step={5} format={percent}
              disabled={settings.muted || !settings.sfx} onChange={(v) => set({ volume: v / 100 })} />
          </Row>
          <Row title={t("shell.bgm")} note={t("shell.bgm.note")}>
            <Switch label={t("shell.bgm")} checked={settings.bgm} disabled={settings.muted} onChange={(v) => set({ bgm: v })} />
          </Row>
          <Row title={t("shell.bgm.volume")}>
            <Slider label={t("shell.bgm.volume")} value={Math.round(settings.bgmVolume * 100)} step={5} format={percent}
              disabled={settings.muted || !settings.bgm} onChange={(v) => set({ bgmVolume: v / 100 })} />
          </Row>
          <button type="button" className="secondary settings-preview" disabled={!sfxAudible(settings)}
            onClick={() => {
              unlockAudio();
              playSfx("throw");
              playSfx("impact", { delay: 0.16, intensity: 0.9 });
              playSfx("impact", { delay: 0.3, intensity: 0.45 });
              playSfx("settle", { delay: 0.42, intensity: 0.4 });
            }}>
            {t("shell.sfx.preview")}
          </button>
        </section>
        <section className="settings-group" aria-labelledby="settings-screen">
          <h3 id="settings-screen">{t("shell.screen")}</h3>
          <Row title={t("shell.dice.quality")} note={canRender3d ? undefined : t("shell.dice.no3d")}>
            <Select label={t("shell.dice.quality")} value={settings.diceQuality} onChange={(v) => updateSettings({ diceQuality: v })}
              options={(Object.keys(qualityLabel()) as DiceQuality[]).map((q) => ({ value: q, label: qualityLabel()[q], disabled: q.startsWith("3d") && !canRender3d }))} />
          </Row>
          <Row title={t("shell.fx.quality")} note={t("shell.fx.note")}>
            <Segmented label={t("shell.fx.quality")} value={settings.fxQuality} onChange={(v) => updateSettings({ fxQuality: v })}
              options={(Object.keys(fxLabel()) as FxQuality[]).map((q) => ({ value: q, label: fxLabel()[q] }))} />
          </Row>
          <Row title={t("shell.motion")} note={t("shell.motion.note")}>
            <Switch label={t("shell.motion")} checked={settings.reducedEffects} onChange={(v) => updateSettings({ reducedEffects: v })} />
          </Row>
          <Row title={t("shell.portrait")} note={t("shell.portrait.note")}>
            <Segmented label={t("shell.portrait")} value={settings.portraitLayout} onChange={(v) => updateSettings({ portraitLayout: v })}
              options={[{ value: "sheet", label: t("shell.portrait.sheet") }, { value: "dice", label: t("shell.portrait.dice") }]} />
          </Row>
          {(LANGUAGE_PICKER_PUBLIC || getLocale() !== "ko") && (
            <Row title={t("settings.language.title")}>
              <Select label={t("settings.language.title")} value={getLocale()} onChange={(v) => void chooseLocale(v as Locale)}
                options={SELECTABLE_LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l] }))} />
            </Row>
          )}
          <Row title={t("settings.aiReactions.title")} note={t("settings.aiReactions.note")}>
            <Segmented label={t("settings.aiReactions.title")} value={settings.aiReactions} onChange={(v) => updateSettings({ aiReactions: v })}
              options={[{ value: "off", label: t("settings.aiReactions.off") }, { value: "few", label: t("settings.aiReactions.few") }, { value: "normal", label: t("settings.aiReactions.normal") }]} />
          </Row>
          <Row title={t("split.reset.title")} note={t("split.reset.note")}>
            <button type="button" className="secondary" onClick={() => { resetAllSplits(); setSplitReset(true); }}>
              {splitReset ? t("split.reset.done") : t("split.reset.button")}
            </button>
          </Row>
          <Row title={t("shell.opponentFx")} note={t("shell.opponentFx.note")}>
            <Switch label={t("shell.opponentFx")} checked={settings.opponentFx} onChange={(v) => updateSettings({ opponentFx: v })} />
          </Row>
          <p className="settings-note" data-renderer={renderer}>
            {systemReduced
              ? t("shell.render.sysReduced")
              : renderer === "2.5d"
                ? t("shell.render.25d")
                : renderer === "3d-high"
                  ? settings.diceQuality === "auto"
                    ? t("shell.render.autoHigh")
                    : t("shell.render.high")
                  : t("shell.render.perf")}
          </p>
        </section>
        <section className="settings-group" aria-labelledby="settings-privacy">
          <h3 id="settings-privacy">{t("shell.privacy")}</h3>
          <Row title={t("shell.stats")} note={t("shell.stats.note")}>
            <Switch label={t("shell.stats")} checked={statsSwitchOn(settings.usageStats)} onChange={(v) => { writeConsent(v ? "granted" : "declined"); updateSettings({ usageStats: v }); if (!v) { setServerEnabled(false); clearAttribution(); } else void resumePlayStats(); }} />
          </Row>
          {adManager.configured && (
            <Row title={t("ads.settings.title")} note={t("ads.settings.note")}>
              <Switch label={t("ads.settings.title")} checked={adsOn} onChange={(v) => writeAdConsent(v ? "granted" : "declined")} />
            </Row>
          )}
          <LegalNav className="settings-legal" onNavigate={onClose} />
        </section>
        {!coarse && (
          <section className="settings-group" aria-labelledby="settings-keys">
            <h3 id="settings-keys">{t("shell.controls")}</h3>
            <Row title={t("shell.shortcuts")} note={t("shell.shortcuts.note")}>
              <Switch label={t("shell.shortcuts")} checked={settings.shortcuts} onChange={(v) => updateSettings({ shortcuts: v })} />
            </Row>
          </section>
        )}
        {installOffer && (
          <section className="settings-group" aria-labelledby="settings-app">
            <h3 id="settings-app">{t("shell.app")}</h3>
            <Row title={t("shell.app.install")} note={t("shell.app.note")}>
              <button type="button" className="secondary" onClick={() => { onClose(); requestInstall(); }}>
                <Download size={16} aria-hidden="true" /> {t("shell.install")}
              </button>
            </Row>
          </section>
        )}
        <section className="settings-group" aria-labelledby="settings-help">
          <h3 id="settings-help">{t("shell.help")}</h3>
          {/* ONBOARDING-2: the rules lesson (goal, turn, keep, 12 categories, bonus, winning) with a practice turn. */}
          <button type="button" className="text-button" onClick={() => { onClose(); window.dispatchEvent(new Event(OPEN_SERVICE_INTRO_EVENT)); }}>{t("help.intro")}</button>
          <button type="button" className="text-button" onClick={() => { onClose(); location.hash = "learn"; }}>{t("help.learn")}</button>
          {/* ONBOARDING-3: each page's 사용법 again (the page opens its own guide; nothing is forced on anyone) */}
          {!inGame && <>
            <p className="settings-note">{t("help.pages")}</p>
            <div className="settings-help-guides">
              {HELP_GUIDES.map((guide) => (
                <button key={guide.id} type="button" className="secondary" onClick={() => { requestGuide(guide.id); onClose(); location.hash = guide.route; }}>{t(guide.title)}</button>
              ))}
            </div>
          </>}
          {!coarse && <button type="button" className="text-button" onClick={() => { onClose(); openShortcutHelp(); }}>{t("shell.shortcuts.all")}</button>}
          {inGame && <>
            <p className="settings-note settings-game-note">{t("shell.game.note")}</p>
            <FullscreenToggle />
          </>}
          <p className="settings-footnote">{t("shell.footnote")}</p>
        </section>
      </div>
    </Sheet>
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
