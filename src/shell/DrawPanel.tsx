import { localeTag } from "../i18n/locale";
import { t } from "../i18n";
import { Select } from "../ui/kit";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Coins } from "lucide-react";
import { DiceArea } from "../DiceArea";
import { waitForDice } from "../dice-motion";
import { itemById } from "../economy/live/catalog";
import { HANDS, LEGACY_DRAW_DAILY_LIMIT, clientOdds, drawAvailable, drawPool, type DrawPool, type DrawReceipt, type DrawStatus } from "../economy/live/draw";
import { SEASONS, type SeasonId } from "../economy/live/seasons";
import { shopDrawCost } from "../economy/live/price-sheet";
import { session } from "../identity/account-client";
import { drawStatus, EconomyError, economyRequestId, submitDraw, type Snapshot } from "../identity/economy-client";
import { diceRenderer, fxBudget, motionLevel, useSettings } from "../settings";
import { playSfx } from "../sound";
import { BrandMark } from "../ui/BrandLoading";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { tierLabel } from "./ItemViews";
import { DrawBurst, DrawLadder, DrawShowcase, IdleDice } from "./draw/DrawStage";
import { DrawBatch } from "./draw/DrawBatch";
import { DrawHistoryButton, DrawOddsCard } from "./draw/DrawOddsViews";
import { HUSH_CUES, MIN_CHARGE_MS, RATTLE_MS, batchSummary, handTier, hapticPattern, skipShow, ladderCue, rattleCue, revealCues, slowRate, tierShow, type DrawCue, type DrawPhase } from "./draw/draw-show";
import "./draw/draw-stage.css";

/** `cost`: the draw cost shown when the player confirmed (PRICE-SNAP: quoted as is, never re-read at send time). */
type Pending = { pool: DrawPool; requestId: string; cost?: number };
const format = new Intl.DateTimeFormat(localeTag(), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" });
const order = [0, 1, 2, 3, 4];
/** GACHA-FUN-1 C: a 10-draw is ten ordinary single draws (same price, odds and refund), sent one after another. */
const BATCH = 10;
const BATCH_SUFFIX = ":b10";
/** "이번 접속 동안 묻지 않기" in the confirm dialog (this tab only; a new visit asks again). */
const NO_CONFIRM_KEY = "yachtlab.draw.noConfirm";
const readNoConfirm = () => { try { return sessionStorage.getItem(NO_CONFIRM_KEY) === "1"; } catch { return false; } };
const play = (cues: readonly DrawCue[]) => cues.forEach((c) => playSfx(c.sfx, { delay: c.delay, intensity: c.intensity }));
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
  const [confirm, setConfirm] = useState(false);
  const [confirmCount, setConfirmCount] = useState(1);
  /** Request ids of an unfinished 10-draw (kept in this tab; replaying an id is free, so "continue" cannot charge twice). */
  const [batchIds, setBatchIds] = useState<string[] | null>(null);
  const [batchReceipts, setBatchReceipts] = useState<DrawReceipt[] | null>(null);
  const [batchDone, setBatchDone] = useState(0);
  const [confirmCost, setConfirmCost] = useState(0);
  const [noConfirm, setNoConfirm] = useState(readNoConfirm);
  const [askAgain, setAskAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<DrawReceipt | null>(null);
  /** idle → charge (request in flight) → throw → reveal → result. Presentation only. */
  const [phase, setPhase] = useState<DrawPhase>("idle");
  const [step, setStep] = useState(0);
  const [hushing, setHushing] = useState(false);
  const [showcase, setShowcase] = useState(false);
  const [rollEvent, setRollEvent] = useState(0);
  /** GACHA-FUN-2: the draw about to be thrown by hand (confirm dialog) and the ten results waiting for that throw. */
  const [confirmThrow, setConfirmThrow] = useState(false);
  const batchHeld = useRef<DrawReceipt[] | null>(null);
  const handReady = useRef(false);
  /** When the hand let go: the click that ends the same gesture must not skip the show it just started. */
  const throwStamp = useRef(0);
  const lastThrow = useRef(true);
  const requestVersion = useRef(0);
  const sending = useRef(false);
  const settings = useSettings();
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
      if (version === requestVersion.current) setError(error instanceof Error ? error.message : "뽑기 정보를 불러오지 못했어요.");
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
    }).catch(() => setError("브라우저에 뽑기 요청을 저장할 수 없어요."));
    return () => { live = false; };
  }, [server]);

  /** Keep the table in view (mobile: the draw button sits below it, under a fixed header). */
  const reveal = () => stageRef.current?.scrollIntoView?.({ block: "nearest", behavior: stillMode() ? "auto" : "smooth" });
  const tier = receipt ? handTier(receipt.hand) : "common";
  const fullShow = useMemo(() => tierShow(tier), [tier]);
  /** The player skipped the throw: the reveal shrinks to a short tier stamp. */
  const [skipped, setSkipped] = useState(false);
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
  const skip = useCallback(() => {
    if (performance.now() - throwStamp.current < 450) return;
    if (phase === "throw") {
      if (batchHeld.current) return showBatch();
      setSkipped(true); setStep(show.rank); setPhase("reveal");
    }
    else finish();
  }, [phase, show.rank, finish, showBatch]);

  useEffect(() => { if (phase === "result" && showcase) reveal(); }, [phase, showcase]);

  // Charge: the dice rattle in the cup while the server decides (never a silent, dark wait).
  useEffect(() => {
    if (phase !== "charge" || stillMode()) return;
    let tick = 0;
    const timer = window.setInterval(() => play([rattleCue(tick++)]), RATTLE_MS);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Throw: the light climbs the ladder to the hand's tier while the dice fly; the reveal starts once
  // both the ladder and the dice have come to rest.
  useEffect(() => {
    if (phase !== "throw") return;
    const timers = show.ladder.map((at, i) => window.setTimeout(() => {
      setStep(i + 1);
      play(ladderCue(i + 1));
    }, at));
    const controller = new AbortController();
    let settled = false, laddered = show.ladder.length === 0;
    const next = () => { if (settled && laddered) { if (batchHeld.current) showBatch(); else setPhase("reveal"); } };
    const ladderDone = window.setTimeout(() => { laddered = true; next(); }, (show.ladder.at(-1) ?? 0) + 280);
    const frame = requestAnimationFrame(() => {
      void waitForDice(controller.signal).then(() => { settled = true; next(); }).catch(() => {});
    });
    const safety = window.setTimeout(() => { settled = true; laddered = true; next(); }, 9000);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(ladderDone);
      window.clearTimeout(safety);
      cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [phase, show, showBatch]);

  // Reveal: (신화: darkness and a heartbeat first) then the tier's burst, then the showcase.
  useEffect(() => {
    if (phase !== "reveal" || !receipt) return;
    setHushing(show.hush > 0);
    if (show.hush > 0) play(HUSH_CUES);
    const burst = window.setTimeout(() => {
      setHushing(false);
      play(revealCues(tier, receipt.duplicateCoins > 0));
      const pattern = hapticPattern(tier);
      if (pattern.length && !stillMode()) { try { navigator.vibrate?.(pattern); } catch { /* no vibration support */ } }
    }, show.hush);
    const done = window.setTimeout(finish, show.hush + show.reveal);
    return () => { window.clearTimeout(burst); window.clearTimeout(done); };
  }, [phase, receipt, show, tier, finish]);

  // A hidden tab never keeps a show running: the result is shown when the player comes back.
  useEffect(() => {
    // (a hand throw just waits: leaving the tab must keep the saved request, so a reload still replays it for free)
    if (phase !== "throw" && phase !== "reveal") return;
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

  const skippable = phase === "throw" || phase === "reveal";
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
    const hand = byHand && animated;
    lastThrow.current = byHand;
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
      const response = await submitDraw(server, request.pool, request.requestId, { expectedPrice: request.cost ?? shownCost, oddsVersion: clientOdds(request.pool, status?.odds?.[request.pool]).version, configVersion: snapshot?.config });
      setSnapshot(response.snapshot);
      onWallet(response.snapshot);
      setStatus(response.draw);
      // a hand throw keeps the saved request until the dice are let go: a reload before that replays the same id for free
      if (!hand) clearPending();
      if (animated && !document.hidden) {
        // The server has decided; the show only plays it back. A short minimum keeps the shake readable.
        const wait = MIN_CHARGE_MS - (performance.now() - chargeStart);
        if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
        setReceipt(response.receipt);
        setStep(0);
        if (hand) { setPhase("grab"); return; }
        setRollEvent((current) => current + 1);
        setPhase("throw");
      } else {
        setReceipt(response.receipt);
        setStep(tierShow(handTier(response.receipt.hand)).rank);
        setShowcase(true);
        setPhase("result");
      }
    } catch (error) {
      setPhase(receipt ? "result" : "idle");
      const message = error instanceof Error ? error.message : "뽑기 요청을 처리하지 못했어요.";
      if (error instanceof EconomyError && ["DRAW_CLOSED", "DRAW_LIMIT", "INSUFFICIENT", "DRAW_REQUEST", "INVALID", "ODDS_CHANGED", "PRICE_CHANGED", "POLICY_CHANGED", "REQUEST_REUSED", "CLIENT_UPDATE_REQUIRED"].includes(error.code)) {
        clearPending();
        setError(message);
      } else {
        setError(message + " 결과 확인을 누르면 같은 요청을 조회해요.");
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
    const hand = byHand && animated && !resume;
    lastThrow.current = byHand;
    batchHeld.current = null;
    const chargeStart = performance.now();
    setBatchDone(0);
    if (animated) { setStep(0); setPhase("charge"); }
    const ids = resume ?? Array.from({ length: BATCH }, () => economyRequestId());
    const receipts: DrawReceipt[] = [];
    try {
      sessionStorage.setItem(key + BATCH_SUFFIX, JSON.stringify(ids));
      setBatchIds(ids);
      let config = snapshot?.config;
      let last: Awaited<ReturnType<typeof submitDraw>> | null = null;
      for (const id of ids) {
        last = await submitDraw(server, pool, id, { expectedPrice: shownCost, oddsVersion: clientOdds(pool, status?.odds?.[pool]).version, configVersion: config });
        config = last.snapshot.config;
        receipts.push(last.receipt);
        setBatchDone(receipts.length);
        setSnapshot(last.snapshot);
        onWallet(last.snapshot);
        setStatus(last.draw);
      }
      if (!hand) clearBatch();
      const wait = MIN_CHARGE_MS - (performance.now() - chargeStart);
      if (animated && wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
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
  const startBatch = (mode?: "throw") => {
    setConfirmCost(shopDrawCost());
    setConfirmCount(BATCH);
    setConfirmThrow(mode === "throw");
    setConfirm(true);
  };
  const start = (mode?: "throw") => {
    const cost = shopDrawCost();
    if (noConfirm) void draw(null, cost, mode === "throw");
    else { setConfirmCost(cost); setConfirmCount(1); setConfirmThrow(mode === "throw"); setConfirm(true); }
  };

  const active = status !== null && drawAvailable(pool, status.now);
  const season = pool === "standard" ? null : SEASONS[pool];
  const dice = (receipt?.dice ?? [1, 1, 1, 1, 1]).map((value, id) => ({ id, value, held: false }));
  const won = itemById(receipt?.itemId);
  // A server that reports its odds version must match the table shown on this page (older servers report none).
  const serverOdds = status?.odds?.[pool];
  const shownOdds = clientOdds(pool, serverOdds);
  const oddsMismatch = !!serverOdds && serverOdds !== shownOdds.version;
  // A Worker released before the limit was removed still reports (and enforces) the daily count.
  const legacyLeft = shownOdds.legacy && typeof status?.remaining === "number" ? status.remaining : null;
  const showing = phase === "charge" || phase === "grab" || phase === "throw" || phase === "reveal";
  // Throwing by hand needs the 3D table and motion; otherwise only the quick draw is offered.
  const canThrow = !stillMode() && (diceRenderer(settings) === "3d" || diceRenderer(settings) === "3d-high");
  const mode = canThrow && lastThrow.current ? "throw" : undefined;
  const batchCost = shopDrawCost() * BATCH;
  const canBatch = !!snapshot && active && (legacyLeft === null) && snapshot.wallet.coins >= batchCost && !oddsMismatch && !!key && !busy && !showing && !pending && !batchIds;
  const canDraw = !!snapshot && active && (legacyLeft === null || legacyLeft > 0) && snapshot.wallet.coins >= shopDrawCost() && !oddsMismatch && !!key && !busy && !showing;
  const rateAt = useMemo(() => show.slowFinish > 0 ? (progress: number) => slowRate(progress, show.slowFinish) : undefined, [show.slowFinish]);
  const budget = Math.max(0.35, Math.min(1, fxBudget(settings)));
  const closeBatch = () => { setBatchReceipts(null); };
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
  return <section className="draw-panel" role="tabpanel" aria-label="뽑기">
    <div className="draw-stage-col">
      <div className="draw-controls">
        <Select label="뽑기 종류" value={pool} onChange={setPool}
          options={[{ value: "standard" as DrawPool, label: "일반 뽑기" }, ...(Object.keys(SEASONS) as SeasonId[]).map((id) => ({ value: id as DrawPool, label: SEASONS[id].name }))]} />
        {legacyLeft !== null && <span className="draw-left"><b>{legacyLeft}</b>/{LEGACY_DRAW_DAILY_LIMIT}회 남음 <small>매일 00:00 초기화</small></span>}
      </div>
      {oddsMismatch && <p className="error-message" role="alert">서버의 뽑기 확률표가 이 화면과 달라요. 페이지를 새로 고친 뒤 확률을 다시 확인해 주세요.</p>}
      {season && <p className="econ-note">{format.format(season.start)} ~ {format.format(season.end)} (한국 시간){active ? "" : " · 판매 기간 외"}</p>}
      {batchReceipts ? <DrawBatch receipts={batchReceipts} still={stillMode()} canRepeat={canBatch} repeatLabel={t("draw.batch.again", { cost: batchCost })} onRepeat={() => { closeBatch(); startBatch(mode); }} onClose={closeBatch} /> : <section ref={stageRef} tabIndex={skippable ? 0 : -1}
        className={`game-board throw-tray stage-board draw-board phase-${phase}` + (skippable ? " rolling" : "")}
        data-phase={phase} data-step={step} data-tier={receipt && phase !== "charge" && phase !== "idle" && phase !== "grab" ? tier : undefined}
        aria-label="뽑기 주사위" aria-busy={showing}
        onClick={() => { if (skippable) skip(); }}>
        <div className={"draw-camera" + (camera ? " cam-on" : "")} style={camera}>
          <DiceArea state={{ dice, order, rolls: receipt ? 1 : 0 }} animate moments={false} rollEvent={rollEvent} rateAt={rateAt} hand={hand} />
          {!receipt && <IdleDice shaking={phase === "charge"} />}
        </div>
        {phase === "grab" && <span className="draw-grab-hint" role="status">{t("draw.grab.hint")}</span>}
        {phase === "charge" && <span className="draw-charge-label" role="status">{batchIds && busy ? t("draw.batch.mixing", { done: batchDone, total: BATCH }) : "주사위를 섞는 중…"}</span>}
        {phase === "reveal" && receipt && <DrawBurst show={show} tier={tier} hand={receipt.hand} item={won} hushing={hushing} seed={receipt.at ^ rollEvent} budget={budget} />}
        <DrawLadder step={receipt && phase !== "charge" && phase !== "idle" ? step : phase === "idle" && receipt ? show.rank : 0}
          active={phase === "throw"} final={phase === "reveal" || phase === "result"} />
        {phase === "idle" && !receipt && <span className="draw-idle-hint">주사위 5개의 족보가 등급을 정해요</span>}
        {skippable && <span className="draw-skip-hint" aria-hidden="true">화면을 누르면 바로 결과를 봐요</span>}
        {phase === "result" && showcase && receipt && won &&
          <div className="draw-showcase-wrap" onClick={(e) => e.stopPropagation()}>
            <DrawShowcase receipt={receipt} item={won} compact={false} animate={!stillMode()}
              canRepeat={canDraw && !pending} repeatLabel={`${shopDrawCost()}코인으로 한 번 더`}
              onRepeat={() => start(mode)} onClose={() => setShowcase(false)} />
          </div>}
      </section>}
      {(busy && phase !== "charge" || !status && !error) && <p role="status" className="econ-note"><BrandMark /> {busy ? "뽑기 결과를 불러오는 중…" : "뽑기 정보를 불러오는 중…"}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {status && !active && pool !== "standard" && <p className="econ-note">시즌 중에만 참여할 수 있어요.</p>}
      {!status && error && <button className="secondary" type="button" onClick={() => void load()}>다시 불러오기</button>}
      <div className="draw-buttons">
        {pending && !showing ? <button className="primary" type="button" disabled={busy} onClick={() => void draw()}>결과 확인</button> :
          batchIds && !showing && !batchReceipts ? <button className="primary" type="button" disabled={busy} onClick={() => void drawBatch()}>{t("draw.batch.resume")}</button> :
          <>
            {canThrow && <button className="primary draw-throw" type="button" disabled={!canDraw || !!batchIds} onClick={() => start("throw")}><Coins size={16} /> {t("draw.throw.go", { cost: shopDrawCost() })}</button>}
            {canThrow && legacyLeft === null && <button className="primary draw-throw draw-throw-10" type="button" disabled={!canBatch} onClick={() => startBatch("throw")}><Coins size={16} /> {t("draw.throw.go10", { cost: batchCost })}</button>}
            <button className={(canThrow ? "secondary" : "primary") + " draw-go"} type="button" disabled={!canDraw || !!batchIds} onClick={() => start()}>{canThrow && <small className="draw-quick-tag">{t("draw.quick.tag")}</small>}<Coins size={16} /> {shopDrawCost()}코인으로 1회 뽑기</button>
            {legacyLeft === null && <button className={(canThrow ? "secondary" : "primary") + " draw-go draw-go-10"} type="button" disabled={!canBatch} onClick={() => startBatch()}>{canThrow && <small className="draw-quick-tag">{t("draw.quick.tag")}</small>}<Coins size={16} /> {t("draw.batch.go", { cost: batchCost })}</button>}
          </>}
        {phase === "grab" && <button type="button" className="secondary" onClick={release}>{t("draw.grab.auto")}</button>}
        {skippable && <button type="button" className="secondary" onClick={skip}>연출 건너뛰기</button>}
        {status && <DrawHistoryButton history={status.history} />}
        {noConfirm && <button type="button" className="link-button draw-ask-again" onClick={() => { try { sessionStorage.removeItem(NO_CONFIRM_KEY); } catch { /* 무시 */ } setNoConfirm(false); }}>뽑기 전 확인 다시 켜기</button>}
      </div>
      {receipt && won && phase === "result" && !showcase &&
        <DrawShowcase receipt={receipt} item={won} compact animate={false} canRepeat={false} repeatLabel="" onRepeat={() => {}} onClose={() => {}} />}
      {phase === "result" && receipt && <span className="sr-only" role="status">{tierLabel(tier)} 등급 {HANDS[receipt.hand].title}, {won?.name ?? ""} {receipt.duplicateCoins > 0 ? "중복 획득" : "새로 획득"}</span>}
    </div>
    <div className="draw-info-col">
      <DrawOddsCard pool={pool} previousPool={shownOdds.previousPool} />
    </div>
    <ConfirmDialog open={confirm} title="주사위를 굴릴까요?" message={confirmCount === BATCH ? t("draw.batch.confirm", { total: confirmCost * BATCH, pool: season?.name ?? "일반 뽑기", cost: confirmCost }) : `${confirmCost}코인을 사용해 ${season?.name ?? "일반 뽑기"}를 1회 진행해요.`}
      confirmLabel="뽑기" cancelLabel="취소" onCancel={() => { setConfirm(false); setAskAgain(false); }}
      onConfirm={() => {
        setConfirm(false);
        if (askAgain) {
          try { sessionStorage.setItem(NO_CONFIRM_KEY, "1"); } catch { /* 이번 화면에서만 적용 */ }
          setNoConfirm(true);
          setAskAgain(false);
        }
        if (confirmCount === BATCH) void drawBatch(null, confirmCost, confirmThrow);
        else void draw(null, confirmCost, confirmThrow);
      }}>
      {confirmCount !== BATCH && <label className="draw-no-confirm"><input type="checkbox" checked={askAgain} onChange={(e) => setAskAgain(e.target.checked)} /> 이번 접속 동안 다시 묻지 않기</label>}
    </ConfirmDialog>
  </section>;
}
