import { Suspense, lazy, useEffect, useRef, useState, type ComponentType } from "react";
import { installBoardGrain } from "./board-grain";
import { installVolcanoBake } from "./play/volcano-bake";
import { installBoardArt } from "./play/board-art/bake";
import { BrandMark } from "./ui/BrandLoading";
import { type Match } from "./match";
import { type AnalysisSource } from "./ReplayViewer";
import { type Replay } from "./replay";
import { beginFirstGameTutorial, finishTutorial, needsWelcome, saveWelcomeInvite, savedWelcomeInvite, type TutorialOutcome } from "./play/tutorial-progress";
import { ServiceIntroHost } from "./play/ServiceIntroHost";
import { setOwnLook } from "./play/own-look";
import { useNickname } from "./identity/display-name";
import { useBackgroundMatch } from "./online/useBackgroundMatch";
import { countdownFor } from "./online/match-flow";
import { MatchPopup } from "./play/MatchPopup";
import { usePuzzleShell } from "./daily/puzzle-shell";
import { ImportantNotice } from "./shell/ImportantNotice";
import { ActivityVisible } from "./shell/activity-visible";
import { addNotice, dropNotices, noticesFor, type PendingNotice } from "./match-result/reward-notices";
import { completeSignIn, session, upgradeSessionToCookie } from "./identity/account-client";
import { probeCookieSupport } from "./identity/session-mode";
import { captureInvite, claimStoredInvite } from "./economy/referral/invite";
import { linkGuestWallet } from "./identity/guest-link";
import { startRecordSync } from "./records-sync/sync";
import { peekResume } from "./shell/login-resume";
import { syncAccountNickname } from "./identity/display-name";
import { FriendsPage, InviteToasts, refreshInbox, startInbox } from "./shell/Friends";
import { onlineServerUrl, roomFromUrl, setRoomInUrl, watchFromUrl, watchLink } from "./online/client";
import { findResume, type ResumeKind } from "./online/resume";
import { setRouteSource, trackScreen } from "./analytics/screen-stats";
import { currentRoute, researchToolsEnabled, routes, type Route } from "./routes";
import { exchangeTicket, pendingTicket } from "./lab/lab-gate";
import { FRAME_BLOCKED_TEXT, frameAllows } from "./lab/lab-frame";
import LabGuard from "./lab/LabGuard";
import { useProfileEconomy } from "./shell/profile-economy";
import { LabNav, TopBar } from "./shell/Chrome";
import { SettingsDialog } from "./shell/SettingsDialog";
import { OPEN_SETTINGS_EVENT } from "./shell/settings-open";
import InstallBanner from "./shell/InstallBanner";
import InAppNotice from "./shell/InAppNotice";
import StatsConsentCard from "./shell/StatsConsentCard";
import { InstallGuide } from "./pwa/InstallGuide";
import { Lobby, OnlineSoon } from "./shell/Lobby";
import { isOverlayEntry, navIndex, recordEntry, staleOverlayEntry, stepsBack, takeSelfBack } from "./shell/nav-history";
import { AiSetupScreen, LocalSetupScreen } from "./shell/Setup";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import { installAudioUnlock } from "./sound";
import { installBgm, type BgmScene } from "./audio/bgm";
import { useBgmScene } from "./audio/useBgm";
import { ToastHost, toast } from "./ui/kit";
import { installShortcuts, ShortcutHelpHost } from "./ui/shortcuts";
import { useUpdateAvailable } from "./version";
import { LEGAL_VISIBLE, POLICY_ROUTES, type PolicyRoute } from "./legal/release";
import { UpdateNotice } from "./shell/UpdateNotice";
import { preloadScreensWhenIdle } from "./screen-preload";
import { ScreenBoundary, ScreenFailure, holdReload, loadScreen, loadWithRetry, reloadOnceWhenOnline } from "./screen-recovery";
import { diceRenderer } from "./settings";
import { preloadDiceTableWhenIdle } from "./dice3d-loader";
import { rule13Enabled, teamModeEnabled } from "./rules/team-flag";
import { aiMatchConfig, finalizeNames, getAiSetup, getLocalSetup, type AiMatchConfig, type LocalOrder } from "./setup";
import { currentOwner, flushOffline, pageLeaveNote, refillTickets } from "./offline/rewards";
import { savedGame } from "./local-records/resume";
import type { PvpSave, Save13 } from "./local-records/resume-games";
import { tr } from "./i18n/tm";

/**
 * DEVOPS-7 (D-1204): every screen the home page does not need is its own chunk, so the first bundle carries the shell
 * (home, lobby, setup, chrome) and not the games, the profile, the tutorial and everything only they import (the 3D dice
 * physics, the emote art, the analysis views). `screen()` keeps each screen's props and `key` semantics: the wrapper is
 * the keyed element, so a new key remounts it exactly as before. The chunks are fetched in the idle time after the home
 * page is shown (src/screen-preload.ts) and are part of the offline cache (vite.config.ts), so a tap on a screen finds
 * its code already there.
 */
const LoadingNote = () => <p className="econ-note" role="status"><BrandMark /> {tr("불러오는 중…")}</p>;
/**
 * A screen in its own chunk. Not `React.lazy`: a lazy component that suspends keeps its fallback on screen for at least about
 * 300 ms (React's reveal throttle) even when the code is already cached, which delayed entering a room that was just joined.
 * Here a loaded screen renders at once, and `preload` (used by the idle prefetch) makes the first render immediate too.
 */
function screen<P extends object>(load: () => Promise<{ default: (props: P) => React.ReactNode }>, fallback: "note" | "none" = "note") {
  let Loaded: ComponentType<P> | null = null;
  let pending: Promise<void> | null = null;
  // A prefetch that fails stays quiet (no reload): the screen is simply fetched again when it is opened.
  const start = (asked: boolean) => (pending ??= (asked ? loadScreen(load) : loadWithRetry(load)).then(
    (m) => { Loaded = m.default as ComponentType<P>; },
    (error) => { pending = null; throw error; },
  ));
  function LazyScreen(props: P) {
    const [, loaded] = useState(0);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      // Not `if (Loaded) return`: the code can arrive between this render and this effect, and then nothing else would redraw it.
      if (failed) return;
      let live = true;
      start(true).then(() => live && loaded((n) => n + 1), () => { reloadOnceWhenOnline(); if (live) setFailed(true); });
      return () => { live = false; };
    }, [failed]);
    return (
      <ScreenBoundary>
        {Loaded ? <Loaded {...props} /> : failed ? <ScreenFailure onRetry={() => setFailed(false)} /> : fallback === "note" ? <LoadingNote /> : null}
      </ScreenBoundary>
    );
  }
  LazyScreen.preload = () => start(false).catch(() => undefined);
  return LazyScreen;
}
const LocalGame = screen(() => import("./LocalGame"));
const LocalGame13 = screen(() => import("./LocalGame13"));
const MyGames = screen(() => import("./MyGames"));
const Tutorial = screen(() => import("./play/Tutorial"));
const LessonPage = screen<React.ComponentProps<typeof import("./play/Onboarding").LessonPage>>(() => import("./play/Onboarding").then((m) => ({ default: m.LessonPage })));
const WelcomeDialog = screen<React.ComponentProps<typeof import("./play/Onboarding").WelcomeDialog>>(() => import("./play/Onboarding").then((m) => ({ default: m.WelcomeDialog })), "none");
const HumanGame = screen(() => import("./play/HumanGame"));
const SoloGame = screen(() => import("./play/SoloGame"));
const OnlineEntry = screen(() => import("./play/OnlineEntry"));
const OnlineGame = screen(() => import("./play/OnlineGame"));
const OnlineWatch = screen(() => import("./play/OnlineWatch"));
const Profile = screen(() => import("./shell/Profile"));
const MatchRewards = screen(() => import("./shell/MatchRewards"), "none");
/** Idle prefetch order, most likely next screen first. */
const PRELOAD_ORDER = [HumanGame, LessonPage, Profile, LocalGame, SoloGame, Tutorial, OnlineEntry, OnlineGame, MyGames, OnlineWatch, MatchRewards].map((s) => s.preload);

// Research tools are a separate, lazily loaded chunk (see routes.ts "lab" tier).
const LicensesPage = lazy(() => import("./legal/LicensesPage"));
// Draft policy texts: a production build without LEGAL_RELEASED does not contain this chunk at all.
const LegalPage = LEGAL_VISIBLE ? lazy(() => import("./legal/LegalPage")) : null;
const isPolicy = (page: Route): page is PolicyRoute => (POLICY_ROUTES as readonly string[]).includes(page);
/** DESIGN-REVIEW-1: profile and records of candidate C, only on a comparison page of the admin lab. */
const LabScreen = lazy(() => import("./lab/LabScreen"));
const ItemsPage = lazy(() => import("./shell/EconomyPages").then((module) => ({ default: module.ItemsPage })));
// D-451: the admin console is NOT part of this site (shared github.io origin); it lives on the Worker's own /admin/.
const AdminMoved = lazy(() => import("./admin/AdminMoved"));
const SuggestionsPage = lazy(() => import("./engagement/SuggestionsPage").then((module) => ({ default: module.SuggestionsPage })));
const MailboxPage = lazy(() => import("./engagement/MailboxPage"));
const DailyPage = lazy(() => import("./daily/DailyPage"));
const QuestsPage = lazy(() => import("./shell/quests/QuestsPage").then((module) => ({ default: module.QuestsPage })));
const RewardsPage = lazy(() => import("./rewards/RewardsPage"));

type LocalConfig = { players: string[]; order: LocalOrder; team: boolean; rule13: boolean };
const localConfig = (): LocalConfig => {
  // RESUME-1: an unfinished one-device game is opened with its own players and rule, not the setup screen's.
  const saved = savedGame<PvpSave | Save13>("pvp", currentOwner())?.data;
  if (saved?.rule === 13) return { players: saved.names, order: "input", team: false, rule13: true };
  if (saved?.rule === 12) return { players: saved.inputNames, order: saved.order, team: saved.team, rule13: false };
  const setup = getLocalSetup();
  return { players: finalizeNames(setup.names, setup.count), order: setup.order, team: setup.team && setup.count === 4 && teamModeEnabled() && !setup.rule13, rule13: setup.rule13 && setup.count <= 4 && rule13Enabled() };
};

const localAiConfig = () => {
  const setup = getAiSetup();
  return aiMatchConfig({ ...setup, research: setup.research && researchToolsEnabled() });
};

/**
 * BUG-NAV (D-315): screens that only lead into a game (setup, tutorial) and the games themselves. An in-app
 * "뒤로" from a setup screen, or "홈으로" from a game, steps back over these to where the player came from.
 */
const GAME_FLOW: ReadonlySet<Route> = new Set<Route>(["play-setup", "pvp-setup", "play", "pvp", "solo", "tutorial", "practice", "learn", "offline"]);
const inGameFlow = (r: Route) => GAME_FLOW.has(r);
const inOnlineFlow = (r: Route) => r === "online" || r === "online-room" || r === "spectate";

/**
 * ONBOARDING-2 (D-470): screens the first-visit welcome may open over. Not over the lesson/tutorial screens
 * themselves, the lab, the admin console, a spectator link (watching needs no rules first) or the daily page
 * (ONBOARDING-3: a shared-result link or a direct #daily visit keeps its own purpose; 오늘의 요트 has its own guide).
 */
const WELCOME_HIDDEN: ReadonlySet<Route> = new Set<Route>(["tutorial", "practice", "learn", "spectate", "admin", "daily"]);
/** The welcome's last button says where the player goes next (the screen under it). */
function welcomeDestination(page: Route): string {
  if (page === "online" || page === "online-room") return tr("온라인 대전으로");
  if (page === "play" || page === "play-setup") return tr("AI 대전으로");
  if (page === "solo") return tr("1인 플레이로");
  if (page === "pvp" || page === "pvp-setup") return tr("오프라인 대전으로");
  return tr("게임 시작하기");
}

/** Background music by screen (a match, the review and the result dialog ask for their own). */
function sceneOf(page: Route): BgmScene {
  if (routes[page].shell === "lab") return "none";
  if (page === "play" || page === "pvp" || page === "solo") return "game";
  if (page === "online" || page === "online-room" || page === "spectate") return "lobby";
  if (page === "shop" || page === "inventory" || page === "draw") return "shop";
  return "home";
}

export default function App() {
  const tutorialDestination = useRef<"play" | "pvp" | "solo" | null>(null);
  const [page, setPage] = useState<Route>(currentRoute),
    [replay, setReplay] = useState<Match | null>(null),
    [settingsOpen, setSettingsOpen] = useState(false);
  // ANALYTICS-3: screen counters (a closed route list; no-op while statistics are off).
  const pageNow = useRef(page);
  pageNow.current = page;
  useEffect(() => {
    setRouteSource(() => pageNow.current);
    trackScreen(page);
  }, [page]);
  const [arenaSource, setArenaSource] = useState<{ replay: Replay; index: number } | null>(null),
    [analysisSource, setAnalysisSource] = useState<AnalysisSource | null>(null);
  // Game configs are fixed when a game starts (setup "게임 시작" or a #play / #pvp deep link),
  // so editing the setup later never changes a game that is already running.
  const [aiConfig, setAiConfig] = useState<AiMatchConfig>(localAiConfig);
  const [local, setLocal] = useState<LocalConfig>(localConfig);
  const [gameKey, setGameKey] = useState(0);
  // QUICK-START-1: #quick was resolved to a screen by currentRoute; the address shows where we really are (back works).
  useEffect(() => {
    if (location.hash === "#quick") history.replaceState(history.state, "", location.pathname + location.search + "#" + pageRef.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Online play needs a configured server; without one the online screen stays "준비 중".
  const [onlineServer] = useState(onlineServerUrl);
  const profile = useProfileEconomy(onlineServer, page === "home");
  // LAB-ADMIN-1: a lab link from the admin console carries a one-time ticket in the fragment; exchange it, then open that lab.
  const ticketTried = useRef(false);
  useEffect(() => {
    if (ticketTried.current || !pendingTicket()) return;
    ticketTried.current = true;
    void exchangeTicket(onlineServer).then((route) => {
      if (!route) return;
      const url = new URL(location.href);
      url.hash = route;
      history.replaceState({ idx: navIndex.current }, "", url);
      enter(currentRoute());
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Offline screens (AI, local, 1인 플레이) show the player's own equipped dice and board too.
  useEffect(() => setOwnLook(profile.snapshot?.look ?? null), [profile.snapshot]);
  const nickname = useNickname();
  const [onlineCode, setOnlineCode] = useState<string | null>(roomFromUrl);
  // ONBOARDING-2: a brand-new browser is asked once on its first screen whether it knows the rules.
  const [welcome, setWelcome] = useState(needsWelcome);
  const welcomeInvite = useRef<string | null>(welcome ? savedWelcomeInvite() : null);
  const [quickIntro, setQuickIntro] = useState<string | null>(null);
  /** ROOM-RECOVERY: the room entered by itself on start, and what to say while it connects. */
  const [resuming, setResuming] = useState<{ code: string; kind: ResumeKind } | null>(null);
  // H-A3-3: every finished online match keeps its home notice (deduplicated by matchId, per account).
  const [pendingRewards, setPendingRewards] = useState<PendingNotice[]>([]);
  const [onlineNotice, setOnlineNotice] = useState("");
  const [watchTarget, setWatchTarget] = useState(watchFromUrl);
  const [profileNotice, setProfileNotice] = useState("");
  // Members: friend requests and room invites (checked once a minute while the site is visible).
  useEffect(() => startInbox(onlineServer), [onlineServer]);
  useEffect(() => {
    preloadScreensWhenIdle(page === "home", PRELOAD_ORDER);
    // The entry page is where a room is made or joined and the room screen follows at once: load it now, not in idle time.
    if (page === "online") { void OnlineGame.preload(); void OnlineWatch.preload(); }
  }, [page]);
  // REC-SYNC: a member's device games (AI · 1인 · local multi-player) reach the account by themselves.
  useEffect(() => startRecordSync(onlineServer), [onlineServer]);
  // OFFLINE-I: send finished offline games once the server is reachable, and keep a few tickets for the next ones.
  useEffect(() => {
    if (!onlineServer) return;
    const sync = () => void flushOffline(onlineServer).then(() => refillTickets(onlineServer));
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("yachtlab-session", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("yachtlab-session", sync);
    };
  }, [onlineServer]);
  // REFERRAL-1: remember an invite link's code, and attach the account to the inviter once signed in (the server decides).
  useEffect(() => {
    captureInvite(window.location.search);
    if (!onlineServer) return;
    const claim = () => void claimStoredInvite(onlineServer);
    claim();
    window.addEventListener("yachtlab-session", claim);
    return () => window.removeEventListener("yachtlab-session", claim);
  }, [onlineServer]);
  // …and right away when the home menu or the friends page opens (badge / invites without waiting).
  useEffect(() => {
    if (onlineServer && (page === "home" || page === "friends" || page === "online")) void refreshInbox(onlineServer);
  }, [page, onlineServer]);
  // Members: the account nickname is the one used everywhere (copied to this device on start / sign-in).
  useEffect(() => {
    const sync = () => void syncAccountNickname(onlineServer);
    sync();
    window.addEventListener("yachtlab-session", sync);
    return () => window.removeEventListener("yachtlab-session", sync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // D-1482: on the official site an older session (bearer token in localStorage) moves into the HttpOnly cookie once.
  useEffect(() => {
    void probeCookieSupport(onlineServer).then(() => upgradeSessionToCookie(onlineServer));
  }, [onlineServer]);
  // Coming back from Google sign-in (#login=… / #login-error=…): finish it, then show the profile.
  useEffect(() => {
    void completeSignIn(onlineServer).then(async (r) => {
      if (!r) return;
      // GUEST-I: the guest wallet of this browser moves into the account once, right after sign-in.
      // MOBILE-PERF-1 (D-1270): the merge (features lookup + one POST, idempotent on the server) no longer holds the screen back: the
      // profile (or the shop the player came from) opens at once and the "moved" note is added when the merge answers. Same requests, same order.
      const linking = r.ok ? linkGuestWallet(onlineServer) : Promise.resolve(null);
      // A guest who signed in from the shop goes back to the same shop view (nothing is bought).
      const resume = r.ok ? peekResume() : null;
      if (resume) {
        history.replaceState(history.state, "", location.pathname + location.search + "#" + resume.route);
        enter(resume.route);
        return;
      }
      setProfileNotice(r.message);
      enter("profile");
      void linking.then((linked) => { if (linked) setProfileNotice(r.message + " " + linked); });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const inProgress = useRef(false);
  const [, redraw] = useState(0);
  const [leaveTo, setLeaveTo] = useState<Route | null>(null);
  // Browser history: every in-app move pushes an entry tagged with an index, so back/forward can be
  // told apart and undone exactly (no duplicate entries) when the player cancels leaving a game.
  const historyIndex = navIndex;
  const pageRef = useRef(page);
  pageRef.current = page;
  const [suspended, setSuspended] = useState<{ route: Route; scroll: number; inProgress: boolean } | null>(null);
  const suspendedRef = useRef(suspended);
  suspendedRef.current = suspended;
  const preserve = (route: Route) => ["play", "pvp", "solo", "shop", "inventory", "draw", "quests", "achievements", "records", "profile"].includes(route);
  const ignoreNextHash = useRef(false);
  const pendingHistory = useRef<{ idx: number; undo: () => void } | null>(null);
  const historyKey = () => location.href + ":" + history.state?.idx;
  const handledHistory = useRef("");
  const frameLab = useRef<Route>(routes[pageRef.current].tier === "lab" ? pageRef.current : "lab");
  /** Switch screens without touching the URL (the URL already says where we are). */
  const enter = (p: Route) => {
    // LAB-INTEGRATED-1: inside the admin console only the labs and offline practice open; anything else goes back to the lab.
    if (!frameAllows(p)) {
      p = frameLab.current;
      history.replaceState(history.state, "", location.pathname + location.search + "#" + p);
      toast(FRAME_BLOCKED_TEXT, 2400);
    } else if (routes[p].tier === "lab") frameLab.current = p;
    if (p === "online" || p === "online-room") setOnlineCode(roomFromUrl());
    else if (new URLSearchParams(location.search).has("room")) setRoomInUrl(null);
    if (suspendedRef.current?.route === p) {
      inProgress.current = suspendedRef.current.inProgress;
      setSuspended(null);
    } else if ((p === "play" || p === "pvp" || p === "solo") && pageRef.current !== p) {
      // Entering a game screen from elsewhere starts from the latest saved setup.
      if (p === "play") setAiConfig(localAiConfig());
      else setLocal(localConfig());
      setGameKey((k) => k + 1);
      if (suspendedRef.current) setSuspended(null);
    }
    if (p === "spectate") setWatchTarget(watchFromUrl());
    if (p !== "tutorial") tutorialDestination.current = null;
    pageRef.current = p;
    setPage(p);
  };
  const pushRoute = (p: Route, room?: string, replace = false) => {
    const url = new URL(location.href);
    url.hash = p;
    if (p !== "spectate") {
      url.searchParams.delete("watch");
      url.searchParams.delete("k");
    }
    if (room) url.searchParams.set("room", room);
    else url.searchParams.delete("room");
    // A modal's own entry (review, item detail) becomes the new screen's entry: back then returns to the page
    // under the modal, not to a closed modal (nav-history.ts).
    if (replace || isOverlayEntry()) history.replaceState({ idx: historyIndex.current }, "", url);
    else history.pushState({ idx: ++historyIndex.current }, "", url);
    recordEntry(historyIndex.current, p, !replace);
    handledHistory.current = historyKey();
  };
  /**
   * BUG-NAV (D-315): an in-app back goes to the screen the player came from (the real history entry), skipping
   * the screens `skip` names. Opened directly (deep link, invite, reload with no record), it replaces this entry
   * with `fallback` so the browser back does not come back here.
   */
  const stepBack = (skip: (r: Route) => boolean, fallback: Route) => {
    const found = stepsBack(skip);
    if (found) return void history.go(-found.steps);
    pushRoute(fallback, undefined, true);
    enter(fallback);
  };
  /**
   * BUG-NAV (D-317): leaving a room never leaves the room's address behind in the history (going back to it
   * would try to rejoin a room the player left). The room entry becomes the destination; when the same
   * destination is right behind it, the history steps back to it instead of growing.
   */
  const leaveRoom = (destination: Route) => {
    // A room can report its end twice (the leave reply, then the socket closing): move only once.
    if (pageRef.current !== "online-room") return;
    const found = stepsBack((r) => r === "online-room");
    pushRoute(destination, undefined, true);
    enter(destination);
    if (found?.route === destination) history.go(-found.steps);
  };
  /** "홈으로": back to the home entry the player came from when it is right behind the flow, else a new one. */
  const returnHome = (skip: (r: Route) => boolean) => {
    const found = stepsBack(skip);
    if (found?.route === "home") return void history.go(-found.steps);
    go("home");
  };
  const enterRoom = (code: string, quick?: boolean) => {
    setQuickIntro(quick ? code : null);
    setOnlineNotice("");
    // An invite becomes the room entry. Going back cannot reopen and auto-join the same invite.
    if (pendingOnline.current && pendingOnline.current !== code) return;
    const replace = pageRef.current === "online-room" || (pageRef.current === "online" && roomFromUrl() === code);
    pushRoute("online-room", code, replace);
    enter("online-room");
  };
  const pendingOnline = useRef<string | null>(null);
  const match = useBackgroundMatch(onlineServer, (found) => {
    const route = pageRef.current;
    pendingOnline.current = found.code;
    if (preserve(route)) {
      setSuspended({ route, scroll: window.scrollY, inProgress: inProgress.current });
    }
    setLeaveTo(null);
    pendingHistory.current = null;
    inProgress.current = false;
    enterRoom(found.code, true);
  }, () => countdownFor(inProgress.current && preserve(pageRef.current)));
  /**
   * ROOM-RECOVERY (NEXT-2 ADDENDUM-3): opened on the home screen (a new visit, a reopened browser, a typed home
   * address; a reload inside a room keeps its own address and reconnects there), a room this browser still plays in is entered again by itself — the server decides which
   * (src/online/resume.ts). Once per page load; never over an invite or watch link, a sign-in return, a game, or a
   * move the player already made. Several live rooms: none is picked, the "참가 중인 방" list is shown.
   */
  useEffect(() => {
    if (!onlineServer) return;
    const start = pageRef.current;
    if (start !== "home" || roomFromUrl() || watchFromUrl() || /#login/.test(location.hash)) return;
    let live = true;
    void findResume(onlineServer).then((choice) => {
      if (!live || pageRef.current !== start || pendingOnline.current || roomFromUrl()) return;
      if (choice.kind === "one") {
        setResuming({ code: choice.code, kind: choice.resume });
        enterRoom(choice.code);
      } else if (choice.kind === "many") {
        setOnlineNotice(tr("참가 중인 방이 여러 개예요. 돌아갈 방을 골라 주세요."));
        go("online");
      }
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineServer]);
  const enterWatch = (code: string, key: string) => {
    if (pageRef.current !== "online" || pendingOnline.current) return;
    history.pushState({ idx: ++historyIndex.current }, "", watchLink(code, key));
    recordEntry(historyIndex.current, "spectate", true);
    handledHistory.current = historyKey();
    enter("spectate");
  };
  const restoreActivity = () => {
    const previous = suspendedRef.current;
    if (!previous) return false;
    // Keep the same mounted game and its setup, even if the normal route has since changed.
    pushRoute(previous.route, undefined, true);
    pageRef.current = previous.route;
    setPage(previous.route);
    inProgress.current = previous.inProgress;
    setSuspended(null);
    requestAnimationFrame(() => window.scrollTo(0, previous.scroll));
    return true;
  };
  const activity = (route: Route | readonly Route[], children: React.ReactNode) => {
    const matches = (p: Route) => typeof route === "string" ? route === p : route.includes(p);
    const visible = matches(page);
    if (!visible && (!suspended || !matches(suspended.route))) return null;
    return (
      <div className="activity-scope" hidden={!visible} inert={!visible} style={{ display: visible ? "contents" : "none" }}>
        <ActivityVisible.Provider value={visible}>{children}</ActivityVisible.Provider>
      </div>
    );
  };
  const go = (p: Route) => {
    if (p === "watch") {
      setArenaSource(null);
      setReplay(null);
    }
    if (p === "analysis") setAnalysisSource(null);
    if ((p === "play" || p === "pvp" || p === "solo") && suspendedRef.current?.route !== p) setSuspended(null);
    pushRoute(p);
    enter(p);
  };
  const startLocalGame = (destination: "play" | "pvp" | "solo") => {
    if (!beginFirstGameTutorial()) return go(destination);
    pushRoute(destination);
    tutorialDestination.current = destination;
    enter("tutorial");
  };
  /** Leaving a game in progress asks first (top-bar home, settings links). */
  const navigate = (p: Route) => {
    if (pendingOnline.current && p !== page) return;
    if (routes[page].shell === "game" && inProgress.current && p !== page) setLeaveTo(p);
    else go(p);
  };
  const branch = (r: Replay, index: number) => {
    setReplay(null);
    pushRoute("watch");
    enter("watch");
    setArenaSource({ replay: r, index });
  };
  const analyze = (source: AnalysisSource) => {
    pushRoute("analysis");
    enter("analysis");
    setAnalysisSource(source);
  };
  useEffect(() => {
    installAudioUnlock();
    installBoardGrain();
    installVolcanoBake();
    installBoardArt();
    installBgm();
    installShortcuts();
    if (diceRenderer().startsWith("3d")) preloadDiceTableWhenIdle();
    if (typeof history.state?.idx !== "number") history.replaceState({ idx: historyIndex.current }, "");
    // D-316: the old offline chooser duplicated the home mode cards (design E); its links open home.
    if (location.hash === "#offline") history.replaceState(history.state, "", location.pathname + location.search + "#home");
    recordEntry(historyIndex.current, pageRef.current);
    if (pageRef.current !== "online" && pageRef.current !== "online-room" && new URLSearchParams(location.search).has("room")) setRoomInUrl(null);
    handledHistory.current = historyKey();
    // Back / forward / a hash typed in the address bar. Leaving a game in progress asks first;
    // cancelling steps the history back to the game entry instead of adding a new one.
    const fn = () => {
      if (handledHistory.current === historyKey()) return;
      handledHistory.current = historyKey();
      const state = history.state as { idx?: number } | null;
      if (ignoreNextHash.current) {
        ignoreNextHash.current = false;
        if (typeof state?.idx === "number") historyIndex.current = state.idx;
        return;
      }
      if (location.hash === "#offline") history.replaceState(history.state, "", location.pathname + location.search + "#home");
      if (staleOverlayEntry() && typeof state?.idx === "number" && state.idx !== historyIndex.current) {
        // A closed modal's entry (left behind when the page was left by the address bar): step over it in the
        // same direction, so one back is one screen.
        const step = state.idx < historyIndex.current ? -1 : 1;
        historyIndex.current = state.idx;
        history.go(step);
        return;
      }
      const next = currentRoute();
      if (takeSelfBack() && typeof state?.idx === "number" && next === pageRef.current) {
        // The app stepped back over a closed modal's entry: same screen, nothing to enter.
        historyIndex.current = state.idx;
        handledHistory.current = historyKey();
        return;
      }
      let idx: number, undo: () => void;
      if (typeof state?.idx === "number") {
        idx = state.idx;
        undo = idx < historyIndex.current ? () => history.forward() : () => history.back();
      } else {
        idx = historyIndex.current + 1;
        history.replaceState({ idx }, "");
        undo = () => history.back();
      }
      if (pendingOnline.current && next !== pageRef.current) {
        ignoreNextHash.current = true;
        undo();
        return;
      }
      if (routes[pageRef.current].shell === "game" && inProgress.current && next !== pageRef.current) {
        pendingHistory.current = { idx, undo };
        setLeaveTo(next);
        return;
      }
      historyIndex.current = idx;
      recordEntry(idx, next);
      enter(next);
      handledHistory.current = historyKey();
    };
    window.addEventListener("popstate", fn);
    window.addEventListener("hashchange", fn);
    // A hash changed between the first render and these listeners (a deep link or a quick link while the
    // app was still starting) would otherwise be lost: follow it now.
    const early = currentRoute();
    if (early !== pageRef.current) enter(early);
    return () => {
      window.removeEventListener("popstate", fn);
      window.removeEventListener("hashchange", fn);
    };
  }, []);
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [page]);
  useEffect(() => {
    // UI-3: the profile menu, #account and the in-game gear open the one settings dialog
    const open = () => setSettingsOpen(true);
    window.addEventListener(OPEN_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open);
  }, []);
  const puzzleShell = usePuzzleShell();
  const shell = page === "daily" && puzzleShell ? "game" : routes[page].shell;
  const welcomeShown = welcome && shell !== "lab" && !WELCOME_HIDDEN.has(page) && !/^#(login|admin-reauth)/.test(location.hash);
  // An invite (or any online screen) waits under the welcome: nothing joins, connects or starts a turn timer
  // until the player closes it, and the room code stays in the address and in `onlineCode` for afterwards.
  const onlineHeld = welcomeShown && (page === "online" || page === "online-room");
  // D-476: the invite the welcome opened over is remembered, so leaving that screen (back to home) while the
  // welcome is open still ends on the invite's join card when it closes.
  const screenInvite = page === "online" || page === "online-room" ? onlineCode : null;
  if (welcomeShown && screenInvite && welcomeInvite.current !== screenInvite) {
    welcomeInvite.current = screenInvite;
    saveWelcomeInvite(screenInvite);
  }
  const closeWelcome = (outcome: TutorialOutcome) => {
    finishTutorial(outcome);
    setWelcome(false);
    const code = welcomeInvite.current;
    welcomeInvite.current = null;
    saveWelcomeInvite(null);
    const onInvite = (pageRef.current === "online" || pageRef.current === "online-room") && roomFromUrl() === code;
    if (code && !onInvite) {
      pushRoute("online", code);
      enter("online");
    }
  };
  useBgmScene(sceneOf(page));
  // Online screens need the latest page (server protocol); an old cached page asks for a reload.
  const updateAvailable = useUpdateAvailable(page);
  // NEXT-1 1-H: a floating notice, held back while a game runs or a quick match waits (a reload drops it).
  const matchBusy = match.state.phase !== "idle" && match.state.phase !== "error" && match.state.phase !== "elsewhere";
  // A game set aside for a quick match lives only in this page's memory, so a reload anywhere would throw it away.
  const gameHeld = inProgress.current || !!suspended?.inProgress;
  useEffect(() => holdReload(gameHeld), [gameHeld]);
  const updateNoticeVisible = updateAvailable && !matchBusy && !gameHeld && (page === "online" || page === "online-room" || page === "spectate" || page === "home");
  const progress = (value: boolean) => {
    // A game that starts or ends redraws the shell, so the new-version notice leaves (or returns) at once.
    if (inProgress.current !== value) redraw((n) => n + 1);
    inProgress.current = value;
  };
  return (
    <div className={`app-shell shell-${shell}`}>
      <TopBar route={page} server={onlineServer} profile={profile} navigate={navigate} openSettings={() => setSettingsOpen(true)} />
      {shell === "lab" && <LabNav route={page} navigate={navigate} />}
      {/* SPECTATE-2: the spectator screen IS the online match screen, so it also takes every page-online-room layout rule. */}
      <main className={`main page-${page}${page === "spectate" ? " page-online-room" : ""}${page === "daily" && puzzleShell ? " page-solo" : ""}`}>
        {/* Friend invites on any page except during a running game (not to interrupt play). */}
        {page !== "tutorial" && page !== "learn" && !(page === "online-room" && inProgress.current) && page !== "play" && page !== "pvp" && page !== "solo" && (
          <InviteToasts
            server={onlineServer}
            onJoined={enterRoom}
          />
        )}
        <UpdateNotice show={updateNoticeVisible} />
        {/* UI-1 §11: ADMIN-1 important notice (flag features.notices), never during a game. */}
        {(shell === "lobby" || shell === "page") && page !== "tutorial" && page !== "learn" && <ImportantNotice server={onlineServer} />}
        <MatchPopup match={match} onAi={() => navigate("play-setup")} onRoom={(code) => enterRoom(code)} offerAfterMs={30_000} practicePaused={inProgress.current && preserve(page)} />
        {suspended && page !== "online-room" && <button type="button" className="secondary" onClick={restoreActivity}>{tr("이전 활동으로 돌아가기")}</button>}
        <InstallBanner active={page === "home" && !updateNoticeVisible} />
        <InAppNotice active={page === "home" && !updateNoticeVisible} />
        <StatsConsentCard active={page === "home"} />
        {page === "home" && onlineServer && noticesFor(pendingRewards, session()).length > 0 && <MatchRewards
          key={noticesFor(pendingRewards, session()).map((n) => n.matchId).join(",")}
          server={onlineServer}
          pending={noticesFor(pendingRewards, session())}
          consume={(ids) => setPendingRewards((list) => dropNotices(list, ids))}
        />}
        {page === "home" && <Lobby navigate={navigate} server={onlineServer} signedIn={profile.signedIn} match={match} snapshot={profile.snapshot} startSolo={() => startLocalGame("solo")} />}
        {page === "tutorial" && <Tutorial onExit={() => {
          if (tutorialDestination.current) enter(tutorialDestination.current);
          else go("home");
        }} />}
        {page === "practice" && <Tutorial practiceOnly onExit={() => stepBack(inGameFlow, "home")} />}
        {page === "learn" && <LessonPage onExit={() => stepBack(inGameFlow, "home")} />}
        <ServiceIntroHost />
        {welcomeShown && <WelcomeDialog context={{ invite: welcomeInvite.current ?? screenInvite, destination: welcomeDestination(page) }} onFinish={closeWelcome} />}
        {(page === "online" || page === "online-room") && !onlineServer && <OnlineSoon navigate={navigate} />}
        {page === "online" && onlineServer && !onlineHeld && (
          <>
            {onlineNotice && (
              <p className="online-notice" role="status">
                {onlineNotice}
              </p>
            )}
            <OnlineEntry
              key={onlineCode ?? "online"}
              server={onlineServer}
              onBack={() => navigate("home")}
              match={match}
              onWatch={enterWatch}
              onEnter={enterRoom}
            />
          </>
        )}
        {page === "online-room" && onlineServer && onlineCode && !onlineHeld && (
          <OnlineGame
            key={onlineCode}
            server={onlineServer}
            code={onlineCode}
            quickIntro={quickIntro === onlineCode}
            resuming={resuming?.code === onlineCode ? resuming.kind : undefined}
            entryTimeoutMs={pendingOnline.current === onlineCode ? 20_000 : undefined}
            onEntered={() => {
              if (pendingOnline.current !== onlineCode) return;
              pendingOnline.current = null;
              match.entered();
            }}
            onFinished={(matchId) => {
              const account = session();
              if (account) setPendingRewards((list) => addNotice(list, { matchId, account, at: Date.now() }));
            }}
            onProgress={progress}
            onLeave={(message, destination) => {
              inProgress.current = false;
              if (pendingOnline.current === onlineCode) {
                pendingOnline.current = null;
                match.entryFailed(message ?? tr("경기에 입장하지 못했어요."), onlineCode);
              }
              setOnlineNotice(message ?? "");
              setOnlineCode(null);
              setQuickIntro(null);
              setRoomInUrl(null);
              if (!restoreActivity()) leaveRoom(destination ?? "online");
            }}
          />
        )}
        {activity("profile", <Profile key={JSON.stringify([session(), profileNotice])} server={onlineServer} notice={profileNotice} snapshot={profile.snapshot} accountSettings={false} />)}
        {page === "account" && <Profile key={JSON.stringify([session(), profileNotice])} server={onlineServer} notice={profileNotice} snapshot={profile.snapshot} accountSettings />}
        <Suspense fallback={["shop", "inventory", "draw", "quests", "achievements"].includes(page) ? <LoadingNote /> : null}>
          {activity(["shop", "inventory", "draw"], <ItemsPage key={session() ?? "guest"} server={onlineServer} go={navigate}
            route={page === "shop" || page === "inventory" || page === "draw" ? page :
              suspended?.route === "inventory" || suspended?.route === "draw" ? suspended.route : "shop"} />)}
          {activity(["quests", "achievements"], <QuestsPage key={session() ?? "guest"} server={onlineServer} go={navigate}
            achievements={page === "achievements" || (page !== "quests" && suspended?.route === "achievements")} />)}
        </Suspense>
        {page === "rewards" && <Suspense fallback={null}><RewardsPage key={session() ?? "guest"} server={onlineServer} go={navigate} /></Suspense>}
        {page === "friends" && <FriendsPage server={onlineServer} go={navigate} onEnterRoom={(code) => enterRoom(code)} />}
        {(page === "suggestions" || page === "mailbox" || page === "admin") && (
          <Suspense fallback={<LoadingNote />}>
            {page === "suggestions" && <SuggestionsPage server={onlineServer} />}
            {page === "mailbox" && <MailboxPage key={session() ?? "guest"} server={onlineServer} go={navigate} />}
            {page === "admin" && <AdminMoved server={onlineServer} />}
          </Suspense>
        )}
        {page === "daily" && <Suspense fallback={<LoadingNote />}><DailyPage server={onlineServer} go={navigate} /></Suspense>}
        {(page === "licenses" || (LegalPage && isPolicy(page))) && (
          <Suspense fallback={<LoadingNote />}>
            {page === "licenses" && <LicensesPage />}
            {LegalPage && isPolicy(page) && <LegalPage route={page} />}
          </Suspense>
        )}
        {page === "spectate" && !onlineServer && <OnlineSoon navigate={navigate} />}
        {page === "spectate" && onlineServer && (watchTarget ? <OnlineWatch key={watchTarget.code + watchTarget.key} server={onlineServer} code={watchTarget.code} watchKey={watchTarget.key} onLeave={() => returnHome(inOnlineFlow)} /> : (
          <p className="online-connecting" role="alert">
            {tr("관전 링크가 올바르지 않아요.")}
          </p>
        ))}
        {page === "online-room" && onlineServer && !onlineCode && !onlineHeld && <OnlineEntry server={onlineServer} onBack={() => navigate("home")} onEnter={enterRoom} match={match} onWatch={enterWatch} />}
        {page === "play-setup" && <AiSetupScreen onBack={() => stepBack(inGameFlow, "home")} onStart={() => startLocalGame("play")} onResume={() => go("play")} />}
        {page === "pvp-setup" && <LocalSetupScreen onBack={() => stepBack(inGameFlow, "home")} onStart={() => startLocalGame("pvp")} onResume={() => go("pvp")} />}
        {activity("play", <HumanGame key={gameKey} suspended={page !== "play"} config={aiConfig} onBranch={branch} onAnalyze={analyze} onChangeSetup={() => go("play-setup")} onLeave={() => returnHome(inGameFlow)} onProgress={(value) => { if (pageRef.current === "play") progress(value); }} />)}
        {activity("pvp", local.rule13 ? <LocalGame13 key={gameKey} players={local.players} onChangeSetup={() => go("pvp-setup")} onLeave={() => returnHome(inGameFlow)} /> : <LocalGame key={gameKey} players={local.players} order={local.order} team={local.team} onChangeSetup={() => go("pvp-setup")} onLeave={() => returnHome(inGameFlow)} onProgress={(value) => { if (pageRef.current === "pvp") progress(value); }} />)}
        {activity("solo", <SoloGame key={gameKey} name={nickname || getAiSetup().name || tr("나")} server={onlineServer} onLeave={() => returnHome(inGameFlow)} onRecords={() => go("records")} onProgress={(value) => { if (pageRef.current === "solo") progress(value); }} />)}
        {activity("records", <MyGames server={onlineServer} onBranch={branch} onAnalyze={analyze} />)}
        {shell === "lab" && (
          <Suspense
            fallback={
              <p className="lab-loading" role="status">
                <BrandMark /> {tr("연구실을 불러오는 중")}
              </p>
            }
          >
            <LabGuard server={onlineServer} onDenied={() => navigate("home")}>
            <LabScreen
              route={page}
              navigate={navigate}
              replay={replay}
              clearReplay={() => setReplay(null)}
              openReplay={(match) => {
                setArenaSource(null);
                setReplay(match);
                pushRoute("watch");
                enter("watch");
              }}
              arenaSource={arenaSource}
              analysisSource={analysisSource}
              onBranch={branch}
              onAnalyze={analyze}
            />
            </LabGuard>
          </Suspense>
        )}
      </main>
      <ShortcutHelpHost />
      <ToastHost />
      <InstallGuide />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} inGame={shell === "game"} />
      <ConfirmDialog
        open={leaveTo !== null}
        title={tr("게임을 나갈까요?")}
        message={leaveTo === null ? "" : (page === "play" || page === "pvp" || page === "solo") && savedGame(page === "play" ? "ai" : page, currentOwner()) ? tr("하던 경기는 저장돼요. 다시 들어오면 이어서 할 수 있어요.") : tr("진행 중인 경기는 저장되지 않아요.") + pageLeaveNote()}
        confirmLabel={tr("나가기")}
        onCancel={() => {
          setLeaveTo(null);
          const pending = pendingHistory.current;
          pendingHistory.current = null;
          if (pending) {
            ignoreNextHash.current = true;
            pending.undo();
          }
        }}
        onConfirm={() => {
          const target = leaveTo;
          setLeaveTo(null);
          inProgress.current = false;
          const pending = pendingHistory.current;
          pendingHistory.current = null;
          if (!target) return;
          if (pending) {
            historyIndex.current = pending.idx;
            recordEntry(pending.idx, target);
            enter(target);
          } else go(target);
        }}
      />
    </div>
  );
}
