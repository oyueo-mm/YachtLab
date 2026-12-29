// TEST-LAB-1: first, so a lab seat page has its own storage before any other module is evaluated.
import { labBoot, labFailureText } from "./testlab/boot";
// DESIGN-REVIEW-1: a design comparison page of the admin lab gets its own storage and no network, also before any other module.
import { designFailure } from "./design/boot";
// LANG-EN-1: the language and its catalogues are settled (top-level await) before App and the translating modules evaluate.
import "./i18n/boot";
import { getLocale } from "./i18n/locale";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import LiveLocale from "./i18n/LiveLocale";
import "./ui/layout-base.css";
import "./ui/tokens.css";
import "./styles.css";
import "./shell.css";
import "./game-flow.css";
import "./play-table.css";
import "./matte.css";
import "./mobile-play.css";
import "./online.css";
import "./responsive.css";
import "./mobile-play-v2.css";
import "./profile.css";
import "./items.css";
import "./items-content.css";
import "./board-fallback.css";
import "./cosmetics-a2.css";
import "./onboarding.css";
import "./table-v4.css";
import "./mobile-2026-11.css";
import "./mobile-a4.css";
import "./ui/ui1-common.css";
import "./feedback/feedback.css";
// NEXT-2 FX-2: in-match emote / chat sizes and the Lv.2–3 bubble and nickname effects.
import "./cosmetics-fx2.css";
// MOBILE-HOME: home layout (loaded last so it wins over the earlier lobby passes).
import "./shell/lobby-home.css";
// MOBILE-LAND: landscape phones (short landscape query, game screens and header).
import "./ui/game-align.css";
import "./ui/landscape.css";
import "./ui/landscape-sheet.css";
import "./ui/landscape-shell.css";
import "./ui/landscape-pages.css";
import "./ui/portrait.css";
// MULTI-UX: the 3+ seat table (scoped to .online-multi / .multi-local-game); last so it wins over the older layers.
import "./ui/score-align.css";
import "./play/multi-table.css";
import "./social/feed-scale.css";
import "./ui/board-split.css";
import "./ui/touch-targets.css";
import "./ui/notice-space.css";
// UI-UX-1 P2: two-column waiting room from 1000px wide.
import "./ui/lobby-wide.css";
// DESIGN-REVIEW-1 final B (adopted by the OWNER 2026-12-23): the look of each player screen, one sheet per screen; last so it wins over the older layers.
import "./design/table.css";
import "./design/score-sheet.css";
import "./design/result.css";
import "./design/shop.css";
import "./design/pages.css";
import "./design/profile.css";
import "./design/room.css";
import "./design/review.css";
import "./design/notices.css";
import "./design/settings.css";
import "./design/long-names.css";
import { startNoticeDock } from "./design/notice-dock";
import { captureAttribution, parseTouch } from "./analytics/attribution";
import { registerVisit } from "./play/tutorial-progress";
import { watchInstall } from "./pwa/install";
import { setOptOutSource, startPlayStats, trackFeature } from "./analytics/play-stats";
import { statsOptedOut } from "./analytics/consent";
import { captureTrafficClass, excludedFromStats } from "./analytics/traffic-class";
import { getSettings } from "./settings";
import { onlineServerUrl, serverFeatures } from "./online/client";
import { preboot } from "./move/preboot";
import { DESIGN_FRAME, DESIGN_ON } from "./design/variant";

startNoticeDock();

// LANG-EN-1: shared catalogue data (item names, achievements, ...) is translated once for non-Korean languages.
if (getLocale() !== "ko") (await import("./i18n/localize-data")).localizeData();

if (labBoot) {
  // TEST-LAB-1: a lab seat page is only the game: no old-address move, service worker, install offer, campaign
  // attribution or statistics (none of them belongs to a test seat). A failed storage isolation starts nothing.
  const failure = labBoot.failure;
  const mount = () =>
    ReactDOM.createRoot(document.getElementById("root")!).render(
      failure ? (
        <p role="alert" style={{ padding: 16 }}>
          {labFailureText(failure)}
        </p>
      ) : (
        <React.StrictMode>
          <LiveLocale render={() => <App />} />
        </React.StrictMode>
      ),
    );
  // TEST-LAB-2 (D-946): the network-fault wrapper is loaded only here (its own chunk, never part of a normal page's code) and
  // installed before the app starts, so the first socket of the seat page already goes through it.
  if (failure) mount();
  else void import("./testlab/faults").then((m) => m.installFaults()).catch(() => undefined).finally(mount);
} else if (DESIGN_FRAME) {
  // DESIGN-REVIEW-1: only the screen itself, like a seat page: no address move, service worker, attribution or statistics.
  const root = ReactDOM.createRoot(document.getElementById("root")!);
  if (designFailure) root.render(<p role="alert" style={{ padding: 16 }}>{labFailureText(designFailure)}</p>);
  else {
    if (DESIGN_ON.length) {
      document.documentElement.dataset.design = DESIGN_ON.join(" ");
      await import("./design/candidates");
    }
    const scene = new URLSearchParams(location.search).get("scene");
    const Screen = scene ? scene === "room" ? (await import("./design/RoomScene")).default : scene === "notices" ? (await import("./lab/NoticeScene")).default : scene === "settings" ? (await import("./lab/SettingsScene")).default : scene === "review" ? (await import("./design/ReviewScene")).default : (await import("./design/ResultScene")).default : null;
    root.render(<React.StrictMode><LiveLocale render={() => (Screen ? <Screen id={scene!} /> : <App />)} /></React.StrictMode>);
    const pack = new URLSearchParams(location.search).get("pack");
    if (pack) void import("./design/pack").then((m) => m.showPack(pack)).catch(() => undefined);
  }
} else
// DOMAIN-2: a handed-over `#move=` is taken, or an old-address build moves away, BEFORE anything below writes to storage.
void preboot().then(() => {
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: "none" }).catch(() => undefined);
  }

  // Catch the browser's install offer even if it fires before the first render (MOBILE-PWA).
  watchInstall();
  // Classify the visit before campaign attribution writes its first storage entry.
  registerVisit();
  // Campaign links: remember first/latest utm_* on this device and tidy the address bar (D-065).
  const landing = parseTouch(location.search);
  captureAttribution();
  // ANALYTICS-2 (D-614): anonymous counters, only while the server's PLAY_STATS flag is on and the player has not opted out.
  // D-1171: the operator's own devices (?traffic=internal) and automated browsers (navigator.webdriver) report nothing.
  captureTrafficClass();
  setOptOutSource(() => statsOptedOut(getSettings().usageStats) || excludedFromStats());
  {
    const statsServer = onlineServerUrl();
    if (statsServer) void serverFeatures(statsServer).then((f) => {
      startPlayStats(statsServer, f.playStats === true);
      // GROWTH-EXECUTION-1: the invite funnel's "opened" step (invite.sent → invite.opened → game.first); only a link carrying utm_source=invite, counted once per page load.
      if (landing?.source === "invite") trackFeature("invite.opened");
    }, () => startPlayStats(statsServer, false));
  }
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <LiveLocale render={() => <App />} />
    </React.StrictMode>,
  );
});
