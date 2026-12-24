import { clearScoreFx } from "../score-fx";
import { noteMission } from "../economy/onboarding/report";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { t } from "../i18n";
import { Dices, Maximize2, Play } from "lucide-react";
import { boardStillUrl } from "../play/board-stills";
import { collectionItems, collectionsOf } from "../economy/live/collections";

import { EmoteGlyph } from "../play/EmoteGlyph";
import { CATEGORIES, itemById, lookAt, publicLook, DEFAULT_LOADOUT, type ItemDef, type PublicLook } from "../economy/live/catalog";
import { TIERS } from "../economy/live/config";
import { paintFace } from "../dice3d/face-paint";
import { nextDieOf } from "../dice3d/next/rollout";
import { boardTheme, DefaultAvatar, PlayerTag } from "../play/Looks";
import { bubbleOf, Medal, medalOf, NameLook, TitleLook } from "../play/next-looks";
import { FxBurst, GLYPH, type FxKind } from "../play/FxBurst";
import { ChatMessage } from "../play/ChatMessage";
import { useOwnLook } from "../play/own-look";
import { GUEST_LOOK } from "../economy/live/catalog";
import { socialItem } from "../social/catalog";
import { playEmoteSfx, silenceSfx, unlockAudio } from "../sound";
import { DieIcon } from "../Dice";
import { useSettings } from "../settings";
import { claimStage, isActiveStage, onStageChange, previewProvider } from "./shop/preview-registry";
import { PreviewStage, type PreviewStageHandle } from "./shop/PreviewStage";
import { ExperienceStage } from "./shop/ExperienceStage";
// INT-1 (UI-2 §6.4): dice cards upgrade to FX-1 static 3D stills (one shared offscreen renderer).
import "./shop/fx1-stills";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * Item visuals for the shop and the inventory (E/F/G, 2026-11-25).
 *  - Card thumbnails are cheap: a canvas-painted die face (the same painter as the 3D dice), CSS samples
 *    for boards / bubbles / names / frames, the emoji itself. Animated samples pause while off screen.
 *  - The detail preview (`ItemStage`) uses the real game pieces: the dice table (3D when available)
 *    with a throw button, the game board, the chat feed bubble, the player tag, the special-effect
 *    burst and its sound. A preview never equips anything and never touches a game.
 */
export const tierLabel = (t: string) => TIERS.find((x) => x.id === t)?.label ?? t;
export const categoryLabel = (c: string) => CATEGORIES.find((x) => x.id === c)?.label ?? c;

/** True while the element is (nearly) on screen — used to start canvases and pause animations. */
export function useInView<T extends Element>(margin = "120px") {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return setInView(true);
    const io = new IntersectionObserver((entries) => setInView(entries.some((e) => e.isIntersecting)), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);
  return { ref, inView };
}

/** One painted die face (value 5) of a dice item at a level. */
export function DiceFace({ item, level, size = 64, value = 5 }: { item: ItemDef; level: number; size?: number; value?: number }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const look = lookAt(item, level).dice;
  useEffect(() => {
    const c = canvas.current;
    if (!c || !look) return;
    const px = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
    c.width = c.height = px;
    paintFace(c.getContext("2d")!, value, px, look);
  }, [JSON.stringify(look), size, value]);
  return <canvas ref={canvas} className={"dice-face-thumb" + (look?.glow ? " glow" : "") + (look?.anim ? " anim" : "")} style={{ width: size, height: size, ["--glow" as string]: look?.glow ?? "transparent" }} aria-hidden="true" />;
}

/** How long a dice card stays empty while its picture is on the way. */
const STILL_WAIT_MS = 15_000;

/** Small sample of an item for cards and lists (what other players will see). */
export function ItemThumb({ item, level = 1, size = 64 }: { item: ItemDef; level?: number; size?: number }) {
  const { ref, inView } = useInView<HTMLSpanElement>("240px");
  // NEXT-1 1-C: the static picture loads once the card nears the screen and then stays (no blank card when
  // scrolling back). Motion is separate: it pauses off screen and plays only on hover/focus.
  const [seen, setSeen] = useState(inView);
  useEffect(() => { if (inView) setSeen(true); }, [inView]);
  const look = lookAt(item, level);
  const provider = previewProvider(item.category);
  const [still, setStill] = useState<string | null>(null);
  // Dice with a baked look have no 2D picture of it: the card waits for the still instead of showing the older painted face first.
  const [noStill, setNoStill] = useState(false);
  const waits = item.category === "dice" && !noStill && !!provider?.thumbnailAsync && !!look.dice && !!nextDieOf(look.dice);
  const px = Math.round(size * 2);
  useEffect(() => {
    // Async stills (FX-1): requested once the card is on screen; the 2D image stays until then (see `waits`).
    if (!seen || !provider?.thumbnailAsync) return;
    let alive = true;
    setNoStill(false);
    const late = window.setTimeout(() => alive && setNoStill(true), STILL_WAIT_MS); // a request that never ends must not leave the card empty
    provider.thumbnailAsync(item, level, px, () => !alive).then((url) => { if (alive) { if (url) setStill(url); else setNoStill(true); } }).catch(() => alive && setNoStill(true));
    return () => { alive = false; window.clearTimeout(late); };
  }, [seen, provider, item.id, level, px]);
  // ART-NEXT-GENERATION-1 §5.3: a redrawn board's card shows its build-time still (the real WebGL2 scene at Lv.1), not the older CSS picture.
  const [boardStill, setBoardStill] = useState<string | null>(null);
  useEffect(() => {
    if (!seen || item.category !== "board") return;
    let alive = true;
    void boardStillUrl(item.id).then((url) => alive && url && setBoardStill(url));
    return () => { alive = false; };
  }, [seen, item.id, item.category]);
  // An <img> that cannot load (a dead blob URL, a 404, a broken data URL) must never show as a broken-image icon: the card falls back to the 2D picture.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const candidate = provider?.thumbnail?.(item, level) ?? still;
  const image = candidate && candidate !== failedSrc ? candidate : null;
  let body: React.ReactNode = null;
  if (image) body = seen ? <img className="item-thumb-still" src={image} alt="" width={size} height={size} decoding="async" onError={() => setFailedSrc(image)} /> : null;
  else if (item.category === "dice") body = !seen ? null : waits && !failedSrc ? <span className="item-thumb-wait" style={{ width: size, height: size }} /> : <DiceFace item={item} level={level} size={size} />;
  else if (item.category === "board") {
    const theme = boardTheme(item, level, false);
    body = (
      <span className={"board-sample" + theme.className + (boardStill ? " has-still" : "")} style={boardStill ? { ...theme.style, ["--board-still" as string]: `url("${boardStill}")` } : theme.style}>
        <DieIcon value={5} />
        <DieIcon value={3} />
      </span>
    );
  } else if (item.category === "emote") body = <span className="emote-sample"><EmoteGlyph id={item.id} text={look.text ?? ""} level={Math.min(level, 2)} still /></span>;
  else if (item.category === "chat") body = <span className="feed-msg chat sample">{look.text}</span>;
  else if (item.category === "bubble") {
    const bubble = bubbleOf(look.css ?? "");
    body = (
      <span className={"feed-msg chat sample " + bubble.className} style={bubble.style}>
        <b className="feed-from">{tr("친구")}</b> {tr("안녕하세요!")}
      </span>
    );
  } else if (item.category === "profile") {
    const medal = medalOf(item, level);
    body = medal ? <span className="player-icon big next"><Medal medal={medal}>{look.text}</Medal></span>
      : <span className={"player-icon big " + (look.text ? "" : "is-default ") + (look.css ?? "")}>{look.text || <DefaultAvatar />}</span>;
  }
  else if (item.category === "nameFx") body = <NameLook name={tr("닉네임")} css={look.css} level={level} />;
  else if (item.category === "fx")
    // The default effect ("기본 연출") has no particles: it used to dereference `look.fx` and crash the whole
    // inventory's 특수 연출 tab (UI-2). It now shows a plain "no extra effect" sample.
    body = look.fx ? (
      <span className={"fx-sample fx-shape-" + look.fx.shape} aria-hidden="true">
        {look.fx.colors.concat(look.fx.colors).slice(0, 5).map((c, i) => (
          <i key={i} style={{ background: GLYPH[look.fx!.shape] ? undefined : c, color: c }}>
            {GLYPH[look.fx!.shape] ?? ""}
          </i>
        ))}
      </span>
    ) : <span className="fx-sample fx-none">{tr("기본")}</span>;
  else if (item.category === "title") body = look.text ? <TitleLook item={item} /> : <span className="item-none">{tr("없음")}</span>;
  return (
    <span ref={ref} className={"item-thumb cat-" + item.category + (inView ? "" : " offscreen")}>
      {body}
    </span>
  );
}

/** The level the player really has on the worn die / board when that item is the preview partner (the partner is previewed as worn). */
function other0(own: PublicLook | null | undefined, partner: ItemDef | null): number | null {
  if (!own || !partner) return null;
  const lv = partner.id === own.dice ? own.diceLv : partner.id === own.board ? own.boardLv : undefined;
  return lv ? Math.max(1, Math.min(lv, partner.maxLevel)) : null;
}

/** A look that shows exactly this item (everything else default) — for previews. */
function lookWith(item: ItemDef, level: number, equipped?: PublicLook | null): PublicLook {
  // Cosmetic slots that are shown together (nickname + title + frame) start from what the player wears.
  const base = equipped ?? publicLook(DEFAULT_LOADOUT, new Map());
  const slot = item.category;
  const lv = Math.max(1, Math.min(level, item.maxLevel));
  if (slot === "emote") return { ...base, emotes: [{ id: item.id, lv }] };
  if (slot === "chat") return { ...base, chats: [item.id] };
  return { ...base, [slot]: item.id, [slot + "Lv"]: lv } as PublicLook;
}

/** Sample lines for the bubble preview: one calm, one cheering, one questioning (never the live catalog). */
const BUBBLE_LINES = live(() => ([tr("안녕하세요!"), tr("대단해요!"), tr("정말요?")].map((text, i) => ({ id: "chat.hello", item: { id: "preview.line." + i, kind: "chat" as const, text, label: text, tier: "basic" as const, style: "default" as const } }))));


/**
 * The large preview in the item detail: the real game piece at the chosen level. Nothing is saved.
 * Opening it plays the piece's own show once (a throw, the emote, the effect) with its sounds — there is
 * no separate "listen" button. `replay` changing (the same Lv. tab clicked again) plays it again from the
 * start. Closing the dialog unmounts the stage and fades out every sound it started.
 */
export function ItemStage({ item, level, name = tr("내 닉네임"), partnerId, replay: replayRequest = 0, levels, actions }: { item: ItemDef; level: number; name?: string; partnerId?: string | null; replay?: number; levels?: ReactNode; actions?: ReactNode }) {
  const look = lookAt(item, level);
  useEffect(() => noteMission("preview"), []); // ONBOARDING-1: opening an item preview is noted locally (no request); the mission card reports it
  // Single active stage (preview-registry): the newest stage owns the token; an older one goes static.
  const [token] = useState(claimStage);
  const [active, setActive] = useState(true);
  useEffect(() => onStageChange(() => setActive(isActiveStage(token))), [token]);
  // ART-NEXT-GENERATION-1 §5.1 (symmetric): a board detail starts with the die the player really wears, a die detail with the board they wear,
  // each at the level they own; nothing is equipped by it, and the checkbox below turns it off.
  const [pairOwn, setPairOwn] = useState(!!partnerId || item.category === "board" || item.category === "dice");
  const stage = useRef<PreviewStageHandle>(null);
  const [replay, setReplay] = useState(0);
  const [pair, setPair] = useState(false);
  // SHOP-PREVIEW-NEXT-1: the full-size in-app experience; the small stage is unmounted while it is open.
  const [experience, setExperience] = useState(false);
  const [bubbleLine, setBubbleLine] = useState(0);
  const [fxKind, setFxKind] = useState<FxKind>("win");
  const own = useOwnLook();
  const reduced = useSettings().reducedEffects;
  // Preview sounds follow the global settings (mute / effects switch / volume); no extra switch.
  useEffect(() => {
    if (item.category === "board") return clearScoreFx;
  }, [item]);
  // Closing the detail: stop what is still ringing (a long Lv.3 emote voice, the win jingle, a throw).
  useEffect(() => silenceSfx, []);
  // Entrance: the emote plays with its sound (dice / boards: the preview stage throws by itself; effects
  // mount their burst with sound). Switching level replays the emote with that level's sound.
  const lastLevel = useRef<number | null>(null);
  useEffect(() => {
    const entering = lastLevel.current === null;
    lastLevel.current = level;
    if (item.category !== "emote") return;
    if (!entering) setReplay((n) => n + 1);
    playEmoteSfx(item.id, level);
  }, [level, item.category, item.id]);
  // The same Lv. clicked again: play this level's show again from the start (one at a time: the previous
  // show is replaced, not stacked).
  const lastRequest = useRef(replayRequest);
  useEffect(() => {
    if (lastRequest.current === replayRequest) return;
    lastRequest.current = replayRequest;
    unlockAudio();
    if (item.category === "dice" || item.category === "board") {
      stage.current?.replay();
      return;
    }
    silenceSfx();
    setReplay((n) => n + 1);
    if (item.category === "emote") playEmoteSfx(item.id, level);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayRequest]);
  if (item.category === "dice" || item.category === "board") {
    // Collection combo preview: the same theme's die on its board, with the synergy (nothing is saved).
    const collection = item.category === "dice" || item.category === "board" ? collectionsOf(item.id).find((c) => c.dice.length && c.boards.length) : undefined;
    // "My equipped piece": the board under this die / the die on this board, from what the player wears
    // (or the inventory's chosen partner). Default pieces are not offered (that is the plain preview).
    const ownPartnerId = partnerId ?? (item.category === "dice" ? own?.board : own?.dice);
    const ownPartner = ownPartnerId ? itemById(ownPartnerId) : null;
    const ownChoice = ownPartner && ownPartner.acquisition !== "default" && ownPartner.category !== item.category ? ownPartner : null;
    const partner = pair && collection ? itemById(item.category === "dice" ? collection.boards[0] : collection.dice[0]) : pairOwn && ownChoice ? ownChoice : null;
    const provider = previewProvider(item.category);
    if (provider?.Stage) return <div className="item-stage"><div className="stage-preview"><provider.Stage item={item} level={level} partner={partner} active={active} /></div><div className="stage-controls">{levels}</div></div>;
    const boardItem = item.category === "board" ? item : partner;
    const diceItem = item.category === "dice" ? item : partner;
    // The pair is shown at the chosen level on both sides (the game uses the lower of the two levels).
    const ownLv = other0(own, partner);
    const lv = (other: ItemDef | null) => (other ? (other === item ? level : ownLv ?? Math.min(level, other.maxLevel)) : 1);
    const together = !!collection || !!ownChoice;
    const pairSwitches = together ? (
      <div className="stage-together" role="group" aria-label={t("shopexp.together.title")}>
        <span className="stage-together-title">{t("shopexp.together.title")}</span>
        {collection && (
          <label className="stage-pair">
            <input type="checkbox" checked={pair} onChange={(e) => { setPair(e.target.checked); if (e.target.checked) setPairOwn(false); }} />
            <span><b>{collection.name} {tr("컬렉션 미리보기")}</b></span>
          </label>
        )}
        {ownChoice && !(collection && (collection.dice.includes(ownChoice.id) || collection.boards.includes(ownChoice.id)) && pair) && (
          <label className="stage-pair-own">
            <input type="checkbox" checked={pairOwn && !pair} onChange={(e) => { setPairOwn(e.target.checked); if (e.target.checked) setPair(false); }} />
            <span><b>{tr("내")} {ownChoice.category === "board" ? tr("보드판") : tr("주사위")}({ownChoice.name}{tr(")과 함께 보기")}</b></span>
          </label>
        )}
      </div>
    ) : null;
    return (
      <div className="item-stage">
        {/* One stage with the FxPreview interface (FX-1): dice table, board layers, synergy and moments. */}
        <div className="stage-preview">
          {!experience && <button type="button" className="stage-expand" aria-label={t("shopexp.open")} title={t("shopexp.open")} onClick={() => setExperience(true)}><Maximize2 size={18} /></button>}
          {experience ? (
            <>
              <div className="stage-board exp-placeholder" aria-hidden="true" />
              <ExperienceStage dice={diceItem?.id ?? null} diceLevel={lv(diceItem)} board={boardItem?.id ?? null} boardLevel={lv(boardItem)} title={item.name}
                subtitle={`${tierLabel(item.tier)} · ${categoryLabel(item.category)}`} levels={levels} actions={actions}
                collectionName={collection?.name} collectionItems={collection ? collectionItems(collection).map((i) => i.name).slice(0, 6) : undefined}
                extras={<>{pairSwitches}</>} onClose={() => setExperience(false)} />
            </>
          ) : (
            <PreviewStage ref={stage} dice={diceItem?.id ?? null} diceLevel={lv(diceItem)} board={boardItem?.id ?? null} boardLevel={lv(boardItem)} />
          )}
        </div>
        <div className="stage-controls">
        {levels}
        {pairSwitches}
        {/* Throws sound by themselves (this die's material on this board's surface): no listen button.
            The match moments sit in the same row as the throw so they are seen at once. The board's
            score reaction is part of the yacht / large straight moments (one button each). */}
        <div className="stage-actions stage-moments" role="group" aria-label={tr("경기 연출 미리보기")}>
          <button type="button" className="primary stage-action" onClick={() => stage.current?.roll()}>
            <Dices size={17} /> {tr("굴려 보기")}
          </button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("yacht")}>{tr("요트 연출")}</button>
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("straight")}>{tr("라지 스트레이트 연출")}</button>
          {boardItem && <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("full")}>{tr("풀 하우스 연출")}</button>}
          {boardItem && <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("bonus")}>{tr("상단 보너스 연출")}</button>}
          <button type="button" className="secondary stage-action" onClick={() => stage.current?.moment("win")}>{tr("승리 연출")}</button>
        </div>
        </div>
      </div>
    );
  }
  if (item.category === "emote" || item.category === "chat" || item.category === "bubble") {
    const sample = BUBBLE_LINES[bubbleLine];
    const s = item.category === "bubble" ? socialItem(sample.id) : socialItem(item.id);
    const css = item.category === "bubble" ? (look.css ?? "") : "";
    const lv = item.category === "emote" ? level : 1;
    return (
      <div className="item-stage">
        <div className="stage-preview"><div className="stage-feed">
          <div className="table-feed">
            {s && <ChatMessage key={replay} item={item.category === "bubble" ? sample.item : s} from={tr("친구")} bubbleCss={css} level={lv} effects={!reduced} staticMode={reduced} />}
          </div>
          {item.category === "bubble" && (
            <div className="stage-chips" role="group" aria-label={tr("미리볼 문구")}>
              {BUBBLE_LINES.map((l, i) => <button key={l.id} type="button" aria-pressed={i === bubbleLine} onClick={() => { setBubbleLine(i); setReplay((n) => n + 1); }}>{l.item.text}</button>)}
            </div>
          )}
        </div></div>
        <div className="stage-controls">
        {levels}
        <div className="stage-actions">
          <button type="button" className="primary stage-action" onClick={() => {
            unlockAudio();
            silenceSfx();
            setReplay((n) => n + 1);
            if (item.category === "emote" || (s && s.style !== "default")) playEmoteSfx(item.id, lv);
          }}>
            <Play size={15} /> {tr("다시 보기")}
          </button>
        </div>
        </div>
      </div>
    );
  }
  if (item.category === "fx" && look.fx) {
    const kinds: { id: FxKind; label: string; min: number }[] = [
      { id: "win", label: tr("승리"), min: 1 },
      { id: "yacht", label: tr("요트"), min: 2 },
      { id: "large", label: tr("라지 스트레이트"), min: 2 },
    ];
    const shown = kinds.filter((k) => item.maxLevel === 1 ? k.id === "win" : true);
    const active = fxKind === "win" || level >= 2 ? fxKind : "win";
    return (
      <div className="item-stage">
        <div className="stage-preview"><div className={"stage-result stage-fx-" + active} role="img" aria-label={tr("{label} 연출 미리보기", { label: kinds.find((k) => k.id === active)?.label })}>
          <FxBurst key={`${replay}-${level}`} fx={look.fx} level={level} seed={`preview-${item.id}-${replay}`} kind={active} />
          {active === "win" ? <strong>{tr("승리했습니다!")}</strong> : active === "yacht" ? <strong>{tr("요트!")}</strong> : <strong className="stage-large"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></strong>}
          <small>{level >= 3 ? tr("전용 효과음 포함") : ""}</small>
        </div></div>
        <div className="stage-controls">
        {levels}
        {shown.length > 1 && (
          <div className="stage-chips" role="group" aria-label={tr("연출 종류")}>
            {shown.map((k) => <button key={k.id} type="button" aria-pressed={k.id === active} disabled={level < k.min} onClick={() => { setFxKind(k.id); setReplay((n) => n + 1); }}>{k.label}{level < k.min ? " (Lv.2~)" : ""}</button>)}
          </div>
        )}
        <div className="stage-actions">
          <button type="button" className="primary stage-action" onClick={() => {
            unlockAudio();
            silenceSfx();
            setReplay((n) => n + 1);
          }}><Play size={15} /> {tr("연출 재생")}</button>
        </div>
        </div>
      </div>
    );
  }
  if (item.category === "fx") {
    return (
      <div className="item-stage">
        <div className="stage-preview"><div className="stage-result stage-fx-none" role="img" aria-label={tr("기본 연출 미리보기")}>
          <strong>{tr("승리했습니다!")}</strong>
          <small>{tr("추가 입자 효과 없이 결과만 보여 줘요.")}</small>
        </div></div>
        <div className="stage-controls">{levels}</div>
      </div>
    );
  }
  // profile, nickname effect, title: the player card exactly as others see it, worn with the rest of
  // what the player has equipped (frame + nickname effect + title read together).
  const worn = lookWith(item, level, own);
  return (
    <div className="item-stage">
      <div className="stage-preview">
      <div className="profile-card-sample">
        <PlayerTag name={name} look={worn} me />
        <small>{own && own !== GUEST_LOOK ? tr("지금 장착한 다른 꾸미기와 함께 보여요.") : tr("상대 화면과 관전 화면에 이렇게 보여요.")}</small>
      </div>
      <div className="profile-card-seat" aria-hidden="true"><PlayerTag name={name} look={worn} me tone="me" compact /></div>
      </div>
      <div className="stage-controls">{levels}</div>
    </div>
  );
}

/** Short words for levels that have no own description (boards and emotes share one ladder). */
const LEVEL_FALLBACK: Partial<Record<ItemDef["category"], readonly string[]>> = live(() => ({
  board: [tr("정적 표면"), tr("움직이는 조명"), tr("굴림·킵·족보 반응")],
  emote: [tr("기본 이모티콘"), tr("애니메이션"), tr("강화 애니메이션과 빛")],
}));

/**
 * Level picker for upgradable items, right under the preview: compact Lv.1~3 tabs and the chosen level's
 * description once below them (MOBILE-SHOP, D-240). Choosing a level previews it at once (never changes what
 * is equipped); the level already shown, clicked again, replays its show. Locked levels can be previewed too.
 */
export function LevelTabs({ item, level, setLevel, unlocked, onReplay }: { item: ItemDef; level: number; setLevel: (lv: number) => void; unlocked?: number; onReplay?: () => void }) {
  const uid = useId();
  if (item.maxLevel <= 1) return null;
  const lvls = Array.from({ length: item.maxLevel }, (_, i) => i + 1);
  const describe = (lv: number) => item.levels?.[lv - 1] ?? LEVEL_FALLBACK[item.category]?.[lv - 1];
  const desc = describe(level);
  const locked = (lv: number) => unlocked !== undefined && lv > unlocked;
  return (
    <div className="level-picker">
      <div className="level-tabs" role="tablist" aria-label={tr("강화 단계 비교")} style={{ "--lv-count": item.maxLevel } as CSSProperties}>
        {lvls.map((lv) => (
          <button key={lv} id={`${uid}-lv${lv}`} type="button" role="tab" aria-selected={level === lv} aria-controls={`${uid}-desc`}
            className={(level === lv ? "active" : "") + (locked(lv) ? " locked" : "")}
            // Clicking the level already shown plays its show again from the start.
            onClick={() => (lv === level ? onReplay?.() : setLevel(lv))}
            onKeyDown={(e) => {
              const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              e.stopPropagation();
              const next = Math.max(1, Math.min(item.maxLevel, lv + step));
              setLevel(next);
              document.getElementById(`${uid}-lv${next}`)?.focus();
            }}>
            <b>Lv.{lv}</b>{locked(lv) && <small> {tr("잠김")}</small>}
          </button>
        ))}
      </div>
      <p className="level-desc" role="tabpanel" id={`${uid}-desc`} aria-labelledby={`${uid}-lv${level}`}>
        {desc ?? tr("Lv.{level} 모습", { level })}
      </p>
    </div>
  );
}
export { itemById };
