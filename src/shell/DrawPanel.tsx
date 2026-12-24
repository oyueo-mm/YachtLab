import { localeTag } from "../i18n/locale";
import { t } from "../i18n";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { DiceArea } from "../DiceArea";
import { waitForDice } from "../dice-motion";
import { itemById, lookAt, type ItemDef } from "../economy/live/catalog";
import type { EquipControl } from "../lab/crane/CraneLab";
import { HANDS, LEGACY_DRAW_DAILY_LIMIT, clientOdds, drawAvailable, drawPool, separateSeasonPools, type DrawPool, type DrawReceipt, type DrawStatus } from "../economy/live/draw";
import { SEASONS } from "../economy/live/seasons";
import { shopDrawCost } from "../economy/live/price-sheet";
import { session } from "../identity/account-client";
import { drawStatus, EconomyError, economyRequestId, saveLoadout, submitDraw, type Snapshot } from "../identity/economy-client";
import { diceRenderer, fxBudget, motionLevel, useSettings } from "../settings";
import { playSfx } from "../sound";
import { BrandMark } from "../ui/BrandLoading";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { tierLabel } from "./ItemViews";
import { DrawBurst, DrawCombo, DrawShowcase, IdleDice } from "./draw/DrawStage";
import { DrawControls } from "./draw/DrawControls";
import { type DrawCount, type DrawMethod, drawQuote, effectiveMethod, goLabel, readMethod, saveMethod } from "./draw/draw-flow";
import { DrawBatch } from "./draw/DrawBatch";
import { DrawHistoryButton, DrawOddsCard } from "./draw/DrawOddsViews";
import { HUSH_CUES, MIN_CHARGE_MS, RATTLE_MS, batchSummary, handCue, handDice, handTier, hapticPattern, skipShow, rattleCue, revealCues, slowRate, tierShow, type DrawCue, type DrawPhase } from "./draw/draw-show";
import { play } from "./draw/draw-play";
import { mark } from "../lab/crane/perf";
import LoadBoundary from "./draw/crane/LoadBoundary";
import { classicDraw } from "./draw/crane/crane-flow";
import type { CraneShopHandle } from "./draw/crane/CraneShopStage";
import { APPEAR_S, STAGE_MS } from "./draw/reveal3d/reveal-plan";
import "./draw/draw-stage.css";
import "./draw/draw-ux3.css";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/** `cost`: the draw cost shown when the player confirmed (PRICE-SNAP: quoted as is, never re-read at send time). */
type Pending = { pool: DrawPool; requestId: string; cost?: number };
const format = live(() => (new Intl.DateTimeFormat(localeTag(), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" })));
const order = [0, 1, 2, 3, 4];
/** GACHA-FUN-1 C: a 10-draw is ten ordinary single draws (same price, odds and refund), sent one after another. */
const BATCH = 10;
const BATCH_SUFFIX = ":b10";
/** GACHA-ART-FINAL: the 3D reveal stage (leather table, plinth, the item itself) loads on demand and only when 3D dice are on. */
const loadStage = () => import("./draw/reveal3d/RevealStage3D");
const RevealStage3D = lazy(loadStage);
/** GACHA-CRANE-3: the claw machine presents every draw (1 or 10) once the server has decided; `?draw=classic` keeps the earlier reveal as an emergency path. */
const loadCrane = () => import("./draw/crane/CraneShopStage");
const CraneShopStage = lazy(loadCrane);
/** No dice motion at all (reduced motion / "none" renderer): the result is shown without a show. */
const stillMode = () => motionLevel() === "none";

async function pendingKey(server: string) {
  const owner = session();
  if (!owner) return null;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(server + "\n" + owner));
  return "yachtlab.draw.pending:" + Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function DrawPanel({ server, onWallet }: { server: string; onWallet: (snapshot: Snapshot) => void }) {
  const [status, setStatus] = useState<DrawStatus | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [pool, setPool] = useState<DrawPool>("standard");
  const [key, setKey] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  /** The 10-draw asks once before it spends (a mis-tap on "10회" must never cost 2,500 coins). */
  const [confirm10, setConfirm10] = useState(false);
  const [count, setCount] = useState<DrawCount>(1);
  const [methodPref, setMethodPref] = useState<DrawMethod>(readMethod);
  /** Level of the won item shown in the result (look only). */
  const [previewLevel, setPreviewLevel] = useState(1);
  /** Request ids of an unfinished 10-draw (kept in this tab; replaying an id is free, so "continue" cannot charge twice). */
  const [batchIds, setBatchIds] = useState<string[] | null>(null);
  const [batchReceipts, setBatchReceipts] = useState<DrawReceipt[] | null>(null);
  const [batchDone, setBatchDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<DrawReceipt | null>(null);
  /** idle → charge (request in flight) → throw → reveal → result. Presentation only. */
  const [phase, setPhase] = useState<DrawPhase>("idle");
  const [step, setStep] = useState(0);
  const [hushing, setHushing] = useState(false);
  const [showcase, setShowcase] = useState(false);
  /** The receipts the machine is playing (1 or 10). Set only after the server answered; the machine never decides anything. */
  const [craneReceipts, setCraneReceipts] = useState<DrawReceipt[] | null>(null);
  /** The machine failed (WebGL, an item it cannot show): the earlier reveal serves the rest of this visit. */
  const [craneBroken, setCraneBroken] = useState(false);
  // DEVOPS-8: the machine's code can fail while a draw is in flight; the response must then take the earlier result screen (the closure's `crane` is stale)
  const craneBrokenRef = useRef(false);
  const craneHandle = useRef<CraneShopHandle | null>(null);
  const [rollEvent, setRollEvent] = useState(0);
  /** GACHA-FUN-2: the ten results waiting for the one hand throw. */
  const batchHeld = useRef<DrawReceipt[] | null>(null);
  const handReady = useRef(false);
  /** When the hand let go: the click that ends the same gesture must not skip the show it just started. */
  const throwStamp = useRef(0);
  const requestVersion = useRef(0);
  const sending = useRef(false);
  const settings = useSettings();
  // the draw screen opens on the machine: fetch its code as soon as the screen is entered
  useEffect(() => { if (craneAllowed() && !document.hidden) void loadCrane(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const craneAllowed = () => !craneBroken && !classicDraw() && !stillMode() && (diceRenderer(settings) === "3d" || diceRenderer(settings) === "3d-high");
  const stageRef = useRef<HTMLElement>(null);

  const load = async () => {
    const version = ++requestVersion.current;
    setError("");
    try {
      const result = await drawStatus(server);
      if (version !== requestVersion.current) return;
      setStatus(result.draw);
      setSnapshot(result.snapshot);
    } catch (error) {
      if (version === requestVersion.current) setError(error instanceof Error ? error.message : tr("뽑기 정보를 불러오지 못했어요."));
    }
  };
  useEffect(() => {
    void load();
    return () => { requestVersion.current++; };
  }, [server]);
  useEffect(() => {
    let live = true;
    void pendingKey(server).then((key) => {
      if (!live || !key) return;
      const raw = sessionStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) as Partial<Pending> : null;
      if (parsed && drawPool(parsed.pool) && typeof parsed.requestId === "string") setPending(parsed as Pending);
      try {
        const ids = JSON.parse(sessionStorage.getItem(key + BATCH_SUFFIX) ?? "null") as unknown;
        if (Array.isArray(ids) && ids.length === BATCH && ids.every((id) => typeof id === "string")) setBatchIds(ids as string[]);
      } catch { /* no saved 10-draw */ }
      setKey(key);
    }).catch(() => setError(tr("브라우저에 뽑기 요청을 저장할 수 없어요.")));
    return () => { live = false; };
  }, [server]);

  /** Keep the table in view (mobile: the draw button sits below it, under a fixed header). */
  const reveal = () => stageRef.current?.scrollIntoView?.({ block: "nearest", behavior: stillMode() ? "auto" : "smooth" });
  const tier = receipt ? handTier(receipt.hand) : "common";
  const fullShow = useMemo(() => tierShow(tier), [tier]);
  /** The player skipped the throw: the reveal shrinks to a short tier stamp. */
  const [skipped, setSkipped] = useState(false);
  /** GACHA-ART-FINAL: dice and boards are revealed on the 3D stage; any other item, 2.5D / still mode or a failed WebGL keeps the 2D show. */
  const [stageFailed, setStageFailed] = useState(false);
  const [skipSignal, setSkipSignal] = useState(0);
  const stageItem = itemById(receipt?.itemId);
  const renderer3d = diceRenderer(settings);
  const stage3d = !stageFailed && (renderer3d === "3d" || renderer3d === "3d-high") && !stillMode();
  const use3d = stage3d && !!stageItem && (stageItem.category === "dice" || stageItem.category === "board");
  /** The stage shows the item during the reveal and the result; otherwise it is the waiting room (one still frame). */
  const stageOn = use3d && (phase === "reveal" || (phase === "result" && showcase));
  useEffect(() => { setStageFailed(false); setSkipSignal(0); }, [receipt?.requestId]);
  const show = useMemo(() => skipped ? skipShow(fullShow) : fullShow, [skipped, fullShow]);
  const finish = useCallback(() => {
    setHushing(false);
    setStep(show.rank);
    setShowcase(true);
    setPhase("result");
  }, [show.rank]);
  /** Tapping the table: during the throw it jumps to a short tier stamp, during the reveal it ends the show. */
  /** The ten results waiting for the one throw are shown (card flips) instead of a single reveal. */
  const showBatch = useCallback(() => {
    const held = batchHeld.current;
    batchHeld.current = null;
    setHushing(false);
    setBatchReceipts(held);
    setPhase("idle");
  }, []);
  const revealStamp = useRef(0);
  const skip = useCallback(() => {
    if (performance.now() - throwStamp.current < 450) return;
    if (phase === "throw" || phase === "combo") {
      if (batchHeld.current) return showBatch();
      setSkipped(true); setStep(show.rank); setPhase("reveal");
    }
    else if (phase === "reveal" && use3d && performance.now() - revealStamp.current > 250) { setSkipSignal((n) => n + 1); window.setTimeout(finish, 120); }
    else finish();
  }, [phase, show.rank, finish, showBatch, use3d]);

  useEffect(() => { if (phase === "result" && showcase) reveal(); }, [phase, showcase]);

  // Charge: the dice rattle in the cup while the server decides (never a silent, dark wait).
  useEffect(() => {
    if (phase !== "charge" || stillMode()) return;
    let tick = 0;
    const timer = window.setInterval(() => play([rattleCue(tick++)]), RATTLE_MS);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Throw: real physics; nothing about the result is shown until the dice have come to rest (then: the combo).
  useEffect(() => {
    if (phase !== "throw") return;
    const controller = new AbortController();
    const frame = requestAnimationFrame(() => {
      void waitForDice(controller.signal).then(() => setPhase("combo")).catch(() => {});
    });
    const safety = window.setTimeout(() => setPhase("combo"), 9000);
    return () => {
      window.clearTimeout(safety);
      cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [phase]);

  // Combo: the dice that make the hand are ringed (others dim) and the hand is named; then the tier's moment.
  useEffect(() => {
    if (phase !== "combo" || !receipt) return;
    play(handCue(receipt.hand));
    const done = window.setTimeout(() => { if (batchHeld.current) showBatch(); else setPhase("reveal"); }, show.combo);
    return () => window.clearTimeout(done);
  }, [phase, receipt, show.combo, showBatch]);

  // Reveal: on the 3D stage the stage owns the light, camera and sound (reveal3d); otherwise (신화: darkness and a heartbeat
  // first) the tier's burst. Then the showcase.
  useEffect(() => {
    if (phase !== "reveal" || !receipt) return;
    revealStamp.current = performance.now();
    const haptic = () => {
      const pattern = hapticPattern(tier);
      if (pattern.length && !stillMode()) { try { navigator.vibrate?.(pattern); } catch { /* no vibration support */ } }
    };
    if (use3d) {
      const rank = show.rank;
      const buzz = window.setTimeout(haptic, APPEAR_S[rank] * 1000 + 350);
      const done = window.setTimeout(finish, skipped ? 900 : STAGE_MS[rank]);
      return () => { window.clearTimeout(buzz); window.clearTimeout(done); };
    }
    setHushing(show.hush > 0);
    if (show.hush > 0) play(HUSH_CUES);
    const burst = window.setTimeout(() => {
      setHushing(false);
      play(revealCues(tier, receipt.duplicateCoins > 0));
      haptic();
    }, show.hush);
    const done = window.setTimeout(finish, show.hush + show.reveal);
    return () => { window.clearTimeout(burst); window.clearTimeout(done); };
  }, [phase, receipt, show, tier, finish, use3d, skipped]);

  // The stage's code is fetched while the request is in flight / the dice fly, so the reveal never waits for it.
  useEffect(() => { if (phase === "charge" || phase === "grab" || phase === "throw") void loadStage(); }, [phase]);

  // A hidden tab never keeps a show running: the result is shown when the player comes back.
  useEffect(() => {
    // (a hand throw just waits: leaving the tab must keep the saved request, so a reload still replays it for free)
    if (phase !== "throw" && phase !== "combo" && phase !== "reveal") return;
    const visibility = () => {
      if (!document.hidden) return;
      if (batchHeld.current) return showBatch();
      finish();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [phase, finish, showBatch]);

  // A hand throw waits for the player, but never forever on a table that cannot take the gesture (no WebGL).
  useEffect(() => {
    if (phase !== "grab") return;
    const timer = window.setTimeout(() => { if (!handReady.current) releaseRef.current(); }, 2500);
    return () => { window.clearTimeout(timer); handReady.current = false; };
  }, [phase]);

  const skippable = phase === "throw" || phase === "combo" || phase === "reveal";
  useEffect(() => {
    if (!skippable) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" || ((event.key === " " || event.key === "Enter") && stageRef.current?.contains(document.activeElement))) {
        event.preventDefault();
        skip();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [skippable, skip]);

  const clearPending = () => {
    try { if (key) sessionStorage.removeItem(key); } catch { /* 서버 기록에서 다시 조회할 수 있다. */ }
    setPending(null);
  };
  const draw = async (retry = pending, shownCost = shopDrawCost(), byHand = false) => {
    if (!key || sending.current) return;
    sending.current = true;
    requestVersion.current++;
    setBusy(true);
    setError("");
    setShowcase(false);
    setSkipped(false);
    reveal();
    const animated = !retry && !document.hidden && !stillMode();
    const crane = craneAllowed() && !document.hidden; mark("shop:draw-click");
    if (crane) void loadCrane();
    const hand = false && byHand && animated;
    const chargeStart = performance.now();
    if (animated) {
      setStep(0);
      setPhase("charge");
    }
    const request: Pending = retry ?? { requestId: economyRequestId(), pool, cost: shownCost };
    try {
      sessionStorage.setItem(key, JSON.stringify(request));
      setPending(request);
      // SEC-10: the odds shown here are this bundle's table; the server refuses the draw if its own differs
      const response = await submitDraw(server, request.pool, request.requestId, { expectedPrice: request.cost ?? shownCost, oddsVersion: clientOdds(request.pool, status?.odds?.[request.pool], status?.now).version, configVersion: snapshot?.config });
      mark("shop:response"); setSnapshot(response.snapshot);
      onWallet(response.snapshot);
      setStatus(response.draw);
      // a hand throw keeps the saved request until the dice are let go: a reload before that replays the same id for free
      if (!hand) clearPending();
      if (crane && !craneBrokenRef.current) {
        const wait = MIN_CHARGE_MS - (performance.now() - chargeStart);
        if (animated && wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
        setReceipt(response.receipt);
        setStep(tierShow(handTier(response.receipt.hand)).rank);
        setCraneReceipts([response.receipt]);
        setPhase("crane");
      } else if (animated && !document.hidden) {
        // The server has decided; the show only plays it back. A short minimum keeps the shake readable.
        const wait = MIN_CHARGE_MS - (performance.now() - chargeStart);
        if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
        setReceipt(response.receipt);
        setStep(0);
        setStep(tierShow(handTier(response.receipt.hand)).rank);
        setPhase("reveal");
      } else {
        setReceipt(response.receipt);
        setStep(tierShow(handTier(response.receipt.hand)).rank);
        setShowcase(true);
        setPhase("result");
      }
    } catch (error) {
      setPhase(receipt ? "result" : "idle");
      const message = error instanceof Error ? error.message : tr("뽑기 요청을 처리하지 못했어요.");
      if (error instanceof EconomyError && ["DRAW_CLOSED", "DRAW_LIMIT", "INSUFFICIENT", "DRAW_REQUEST", "INVALID", "ODDS_CHANGED", "PRICE_CHANGED", "POLICY_CHANGED", "REQUEST_REUSED", "CLIENT_UPDATE_REQUIRED"].includes(error.code)) {
        clearPending();
        setError(message);
      } else {
        setError(message + tr(" 결과 확인을 누르면 같은 요청을 조회해요."));
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const clearBatch = () => {
    try { if (key) sessionStorage.removeItem(key + BATCH_SUFFIX); } catch { /* server history still has it */ }
    setBatchIds(null);
  };
  /** Ten single draws in a row. Stops at the first failure and keeps the ids, so "continue" replays the finished ones for free. */
  const drawBatch = async (resume = batchIds, shownCost = shopDrawCost(), byHand = false) => {
    if (!key || sending.current) return;
    sending.current = true;
    requestVersion.current++;
    setBusy(true);
    setError("");
    setShowcase(false);
    setBatchReceipts(null);
    setSkipped(false);
    reveal();
    const animated = !document.hidden && !stillMode();
    const crane = craneAllowed() && !document.hidden;
    if (crane) void loadCrane();
    const hand = false && byHand && animated && !resume;
    batchHeld.current = null;
    const chargeStart = performance.now();
    setBatchDone(0);
    if (animated || crane) { setStep(0); setPhase("charge"); }
    const ids = resume ?? Array.from({ length: BATCH }, () => economyRequestId());
    const receipts: DrawReceipt[] = [];
    try {
      sessionStorage.setItem(key + BATCH_SUFFIX, JSON.stringify(ids));
      setBatchIds(ids);
      let config = snapshot?.config;
      let last: Awaited<ReturnType<typeof submitDraw>> | null = null;
      for (const id of ids) {
        last = await submitDraw(server, pool, id, { expectedPrice: shownCost, oddsVersion: clientOdds(pool, status?.odds?.[pool], status?.now).version, configVersion: config });
        config = last.snapshot.config;
        receipts.push(last.receipt);
        setBatchDone(receipts.length);
        setSnapshot(last.snapshot);
        onWallet(last.snapshot);
        setStatus(last.draw);
      }
      if (!hand) clearBatch();
      const wait = MIN_CHARGE_MS - (performance.now() - chargeStart);
      if ((animated || crane) && wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
      if (crane && !craneBrokenRef.current && receipts.length === BATCH) {
        // one operation of the machine, then the capsule tray with the ten server-decided results
        setReceipt(receipts[receipts.length - 1]);
        setCraneReceipts(receipts);
        setPhase("crane");
        return;
      }
      if (hand && receipts.length) {
        // one throw for the whole 10-draw: the best hand's dice, then the cards open
        batchHeld.current = receipts;
        setReceipt(receipts[batchSummary(receipts).bestIndex]);
        setStep(0);
        setPhase("grab");
        return;
      }
      setReceipt(receipts[receipts.length - 1] ?? null);
      setBatchReceipts(receipts);
      setPhase("idle");
    } catch (error) {
      setPhase(receipt ? "result" : "idle");
      const message = error instanceof Error ? error.message : t("draw.fail");
      if (error instanceof EconomyError && ["DRAW_CLOSED", "DRAW_LIMIT", "INSUFFICIENT", "INVALID", "ODDS_CHANGED", "PRICE_CHANGED", "POLICY_CHANGED", "REQUEST_REUSED", "CLIENT_UPDATE_REQUIRED"].includes(error.code)) {
        // finished rounds were paid; the rest is cancelled and the received results are shown
        clearBatch();
        setError(t("draw.batch.partial", { n: receipts.length, message }));
        if (receipts.length) { setReceipt(receipts[receipts.length - 1]); setBatchReceipts(receipts); }
      } else {
        setError(t("draw.batch.failed", { n: receipts.length, message }));
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  /** The one main button. A single draw starts at once (the button already names the cost); a 10-draw asks first. */
  const run = (cost = shopDrawCost()) => {
    if (count === BATCH) { setConfirm10(true); return; }
    void draw(null, cost);
  };

  const active = status !== null && drawAvailable(pool, status.now);
  const season = pool === "standard" ? null : SEASONS[pool];
  const dice = (receipt?.dice ?? [1, 1, 1, 1, 1]).map((value, id) => ({ id, value, held: false }));
  const won = itemById(receipt?.itemId);
  // A server that reports its odds version must match the table shown on this page (older servers report none).
  const serverOdds = status?.odds?.[pool];
  const shownOdds = clientOdds(pool, serverOdds, status?.now);
  const oddsMismatch = !!serverOdds && serverOdds !== shownOdds.version;
  // A Worker released before the limit was removed still reports (and enforces) the daily count.
  const legacyLeft = shownOdds.legacy && typeof status?.remaining === "number" ? status.remaining : null;
  // the machine is the draw screen's default stage (standby), kept through payment, play and result; the pedestal below is only the fallback
  const craneStage = craneAllowed() && !batchReceipts && (phase === "idle" || phase === "charge" || phase === "crane" || phase === "result");
  const showing = phase === "crane" || phase === "charge" || phase === "grab" || phase === "throw" || phase === "combo" || phase === "reveal";
  // Throwing by hand needs the 3D table and motion; otherwise only the quick draw is offered.
  const canThrow = !stillMode() && (diceRenderer(settings) === "3d" || diceRenderer(settings) === "3d-high");
  const method = effectiveMethod(methodPref, canThrow);
  const unit = shopDrawCost();
  const quote = drawQuote({ count, unit, coins: snapshot ? snapshot.wallet.coins : null, ready: !!key, busy: busy || showing, pending: !!pending || (!!batchIds && !batchReceipts), seasonOpen: active, oddsMismatch, legacyLeft });
  const batchCost = unit * BATCH;
  const canBatch = !!snapshot && active && legacyLeft === null && snapshot.wallet.coins >= batchCost && !oddsMismatch && !!key && !busy && !showing && !pending && !batchIds;
  const canDraw = !!snapshot && active && (legacyLeft === null || legacyLeft > 0) && snapshot.wallet.coins >= unit && !oddsMismatch && !!key && !busy && !showing;
  const rateAt = useMemo(() => show.slowFinish > 0 ? (progress: number) => slowRate(progress, show.slowFinish) : undefined, [show.slowFinish]);
  const budget = Math.max(0.35, Math.min(1, fxBudget(settings)));
  const closeBatch = () => { setBatchReceipts(null); setCount(1); };
  // ---- the claw machine's exits (GACHA-CRANE-3). Nothing here sends anything: "한 번 더" goes through the same confirm / request path as the main button.
  const craneTen = (craneReceipts?.length ?? 0) > 1;
  const closeCrane = () => {
    const ten = craneTen; setCraneReceipts(null);
    if (ten) { setBatchReceipts(null); setCount(1); setPhase("idle"); } else { setShowcase(false); setPhase("result"); }
  };
  const readyAgain = !!snapshot && active && !oddsMismatch && !!key && !busy && !pending && !batchIds;
  const craneAgainSingle = () => { setCraneReceipts(null); setPhase("idle"); void draw(null, unit); };
  const craneAgainTen = () => { setCraneReceipts(null); setPhase("idle"); setBatchReceipts(null); setCount(BATCH); setConfirm10(true); };
  /** GACHA-CRANE-6: wear a won die / board right on the result. The same loadout request the inventory sends (only this slot changes, nothing is charged or paid). */
  const equipFor = (item: ItemDef): EquipControl | undefined => {
    if ((item.category !== "dice" && item.category !== "board") || !snapshot) return undefined;
    const on = snapshot.loadout[item.category] === item.id;
    return { on, onEquip: async () => {
      if (!snapshot.inventory.some((e) => e.id === item.id) && item.acquisition !== "default") throw new Error(tr("아직 보유하지 않은 상품이에요."));
      const next = await saveLoadout(server, { ...snapshot.loadout, [item.category]: item.id });
      setSnapshot(next); onWallet(next);
    } };
  };
  const craneFail = useCallback((e?: unknown) => {
    // the machine could not show this (or broke): the earlier reveal shows the very same receipts
    void e; craneBrokenRef.current = true; setCraneBroken(true);
    const list = craneReceipts; setCraneReceipts(null);
    if (!list?.length) { setPhase("idle"); return; }
    if (list.length > 1) { setBatchReceipts(list); setPhase("idle"); }
    else { setReceipt(list[0]); setStep(tierShow(handTier(list[0].hand)).rank); setShowcase(true); setPhase("result"); }
  }, [craneReceipts]);
  // the machine can break after the server answered and before its receipts reach the machine (the shortest charge is still running): they take the same way out
  useEffect(() => { if (phase === "crane" && craneBroken && craneReceipts) craneFail(); }, [phase, craneBroken, craneReceipts, craneFail]);
  /** The hand lets go (or the player chose "throw for me"): the throw starts and the pending request is no longer needed. */
  const release = () => {
    if (phase !== "grab") return;
    throwStamp.current = performance.now();
    clearPending();
    if (batchHeld.current) clearBatch();
    setStep(0);
    setRollEvent((current) => current + 1);
    setPhase("throw");
  };
  const releaseRef = useRef(release);
  releaseRef.current = release;
  const hand = useMemo(() => phase === "grab" ? { label: t("draw.grab.aria"), onReady: () => { handReady.current = true; }, onThrow: () => releaseRef.current() } : null, [phase]);
  const camera = phase === "reveal" && !hushing ? { "--push": show.push, "--shake": `${show.shake}px` } as CSSProperties : undefined;
  // Stage light and the ringed dice follow the result only once the dice have stopped (never during the throw).
  const known = receipt && (phase === "combo" || phase === "reveal" || phase === "result");
  const lit = useMemo(() => known && receipt ? handDice(receipt.dice, receipt.hand) : null, [known, receipt]);
  const stage = useMemo(() => known ? { tone: show.tone, lit } : null, [known, show.tone, lit]);
  // A won die is shown on the table in its own skin (real 3D dice), at the level being previewed.
  const wornDice = phase === "result" && won?.category === "dice" ? lookAt(won, previewLevel).dice ?? null : null;
  useEffect(() => { setPreviewLevel(1); }, [receipt?.requestId]);
  const goText = skippable || phase === "crane" ? tr("연출 건너뛰기") : pending && !showing ? tr("결과 확인") : batchIds && !showing && !batchReceipts ? t("draw.batch.resume") : phase === "charge" ? tr("뽑는 중…") : goLabel("quick", count, quote.total);
  const mainAction = () => {
    if (phase === "grab") return release();
    if (phase === "crane") return craneHandle.current?.skip();
    if (skippable) return skip();
    if (pending && !showing) return void draw();
    if (batchIds && !showing && !batchReceipts) return void drawBatch();
    run();
  };
  const mainDisabled = phase === "grab" || skippable || phase === "crane" ? false : (pending && !showing) || (batchIds && !showing && !batchReceipts) ? busy : phase === "charge" ? true : quote.blocked !== null;
  // GACHA-POOL-2 (D-1064): one pool — merged seasons have no entry of their own (separate seasons still do)
  const poolOptions = [{ value: "standard", label: tr("일반 뽑기") }, ...separateSeasonPools().map((id) => ({ value: id as string, label: SEASONS[id].name }))];
  return <section className="draw-panel" role="tabpanel" aria-label={tr("뽑기")}>
    <div className="draw-stage-col">
      {oddsMismatch && <p className="error-message" role="alert">{tr("서버의 뽑기 확률표가 이 화면과 달라요. 페이지를 새로 고친 뒤 확률을 다시 확인해 주세요.")}</p>}
      {craneStage ? <LoadBoundary onFail={craneFail}><Suspense fallback={<p role="status" className="econ-note"><BrandMark /> {tr("뽑기 기계를 불러오는 중…")}</p>}>
        <CraneShopStage receipts={phase === "crane" ? craneReceipts : null} low={renderer3d === "3d"} pixelCap={renderer3d === "3d" ? 1.25 : 2} reduced={stillMode()} handle={craneHandle}
          onClose={closeCrane} onFail={craneFail} equipFor={equipFor}
          onAgain={craneTen ? craneAgainTen : craneAgainSingle} againNote={craneTen ? tr("{p0}코인 차감", { p0: batchCost.toLocaleString(localeTag()) }) : tr("{p0}코인 차감", { p0: unit.toLocaleString(localeTag()) })}
          againDisabled={!readyAgain || (craneTen ? !(legacyLeft === null && (snapshot?.wallet.coins ?? 0) >= batchCost) : !((legacyLeft === null || legacyLeft > 0) && (snapshot?.wallet.coins ?? 0) >= unit))} />
        {phase === "charge" && <span className="draw-charge-label crane-charge" role="status">{batchIds && busy ? t("draw.batch.mixing", { done: batchDone, total: BATCH }) : tr("뽑는 중…")}</span>}
      </Suspense></LoadBoundary> : batchReceipts ? <DrawBatch receipts={batchReceipts} still={stillMode()} canRepeat={canBatch} repeatLabel={t("draw.batch.again", { cost: batchCost })} onRepeat={() => { setBatchReceipts(null); setCount(BATCH); setConfirm10(true); }} onClose={closeBatch} /> : <section ref={stageRef} tabIndex={skippable ? 0 : -1}
        className={`game-board throw-tray stage-board draw-board phase-${phase}` + (skippable ? " rolling" : "")}
        data-phase={phase} data-step={step} data-tier={receipt && (phase === "combo" || phase === "reveal" || phase === "result") ? tier : undefined}
        aria-label={tr("뽑기 주사위")} aria-busy={showing}
        onClick={() => { if (skippable) skip(); }}>
        <div className={"draw-camera" + (camera ? " cam-on" : "")} style={camera}>
          {!receipt && (phase === "idle" || phase === "charge") && <div className={"draw-idle" + (stage3d ? " on-3d" : "")}>
            {!stage3d && <span className="draw-pedestal" aria-hidden="true" />}
            {phase === "idle" && <span className="draw-idle-hint">{tr("상품이 이 위에 공개돼요")}</span>}
          </div>}
          {stage3d && <Suspense fallback={null}>
            <RevealStage3D key={stageOn && receipt ? receipt.requestId : "idle"} item={stageOn ? stageItem : null} level={phase === "result" ? previewLevel : 1} rank={show.rank} dice={receipt?.dice ?? []} duplicate={(receipt?.duplicateCoins ?? 0) > 0} seed={receipt ? receipt.at : 0} budget={budget} low={renderer3d === "3d"} skipSignal={skipSignal} onFail={() => setStageFailed(true)} />
          </Suspense>}
        </div>
        {phase === "grab" && <span className="draw-grab-hint" role="status">{t("draw.grab.hint")}</span>}
        {phase === "charge" && <span className="draw-charge-label" role="status">{batchIds && busy ? t("draw.batch.mixing", { done: batchDone, total: BATCH }) : tr("뽑는 중…")}</span>}
        {phase === "combo" && receipt && <DrawCombo hand={receipt.hand} tier={tier} best={!!batchHeld.current} />}
        {phase === "reveal" && receipt && !use3d && <DrawBurst show={show} tier={tier} hand={receipt.hand} item={won} hushing={hushing} seed={receipt.at ^ rollEvent} budget={budget} />}
        {(phase === "throw" || phase === "combo" || phase === "reveal") && <span className="draw-skip-hint" aria-hidden="true">{tr("화면을 누르면 건너뛰어요")}</span>}
        {phase === "result" && showcase && receipt && won &&
          <div className={"draw-showcase-wrap" + (use3d ? " with-stage" : "")} data-cat={won.category} onClick={(e) => e.stopPropagation()}>
            <DrawShowcase receipt={receipt} item={won} compact={false} animate={!stillMode()} stage3d={use3d} level={previewLevel} setLevel={setPreviewLevel} wallet={snapshot?.wallet.coins}
              canRepeat={canDraw && !pending} repeatLabel={tr("{unit}코인으로 한 번 더", { unit })}
              onRepeat={() => { setShowcase(false); void draw(null, unit); }} onClose={() => setShowcase(false)} />
          </div>}
      </section>}
      {(busy && phase !== "charge" || !status && !error) && <p role="status" className="econ-note"><BrandMark /> {busy ? tr("뽑기 결과를 불러오는 중…") : tr("뽑기 정보를 불러오는 중…")}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {!status && error && <button className="secondary" type="button" onClick={() => void load()}>{tr("다시 불러오기")}</button>}
      {receipt && won && phase === "result" && !showcase &&
        <DrawShowcase receipt={receipt} item={won} compact animate={false} canRepeat={false} repeatLabel="" onRepeat={() => {}} onClose={() => {}} wallet={snapshot?.wallet.coins} />}
      {phase === "result" && receipt && <span className="sr-only" role="status">{tierLabel(tier)} {tr("등급")} {HANDS[receipt.hand].title}, {won?.name ?? ""} {receipt.duplicateCoins > 0 ? tr("중복 획득") : tr("새로 획득")}</span>}
    </div>
    <div className="draw-info-col">
      <DrawControls pool={pool} pools={poolOptions} onPool={(value) => setPool(value as DrawPool)}
        count={count} onCount={setCount} 
        quote={quote} season={season?.name ?? null} locked={showing || busy || !!pending || (!!batchIds && !batchReceipts)}
        label={goText} onGo={mainAction} goDisabled={mainDisabled}
        legacy={legacyLeft !== null ? <span className="draw-left"><b>{legacyLeft}</b>/{LEGACY_DRAW_DAILY_LIMIT}{tr("회 남음")} <small>{tr("매일 00:00 초기화")}</small></span> : undefined}
        hint={phase === "crane" ? undefined : showing ? tr("화면을 누르면 건너뛸 수 있어요.") : count === BATCH ? tr("10개의 결과가 한꺼번에 열려요.") : undefined}
        extra={<div className="draw-aux">{status && <DrawHistoryButton history={status.history} />}</div>} />
      <DrawOddsCard pool={pool} previousPool={shownOdds.previous ?? shownOdds.previousPool} now={status?.now} />
    </div>
    <ConfirmDialog open={confirm10} title={tr("10회 뽑기를 진행할까요?")} message={t("draw.batch.confirm", { total: batchCost, pool: season?.name ?? tr("일반 뽑기"), cost: unit }) + tr(" 실행 후 {p0}코인이 남아요.", { p0: (quote.coins - batchCost).toLocaleString(localeTag()) })}
      confirmLabel={tr("{p0}코인 사용", { p0: batchCost.toLocaleString(localeTag()) })} cancelLabel={tr("취소")} confirmDisabled={quote.blocked !== null && quote.blocked !== "busy"} onCancel={() => setConfirm10(false)}
      onConfirm={() => { setConfirm10(false); void drawBatch(null, unit); }} />
  </section>;
}
