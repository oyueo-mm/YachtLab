import { localeTag } from "../i18n/locale";
import { t } from "../i18n";
import { useEffect, useMemo, useState } from "react";
import { useServerRecords } from "../match-result/account-refresh";
import { ChevronLeft, LogIn, LogOut, Pencil, Settings, ShieldCheck, SlidersHorizontal, Trash2 } from "lucide-react";
import { openSettings } from "./settings-open";
import { validateNickname } from "../identity/nickname";
import { computeStats, type MatchRecord } from "../identity/records";
import { mergeAccountRecords, pendingCount } from "../identity/account-records";
import { guest, importedIds, localRecords, markImported } from "../identity/local";
import { CopyLink } from "../pwa/InstallGuide";
import { loginBlock } from "../identity/login-env";
import { inAppMenuHint } from "../pwa/in-app";
import { deleteAccount, importRecords, me, serverRecords, session, setNickname as saveRemoteNickname, signInStatus, signOut, startSignIn, type Profile as AccountProfile, type SignInStatus } from "../identity/account-client";
import { saveName } from "../online/client";
import { useNickname } from "../identity/display-name";
import { ProfileAvatar } from "../play/Looks";
import { NameLook, TitleLook } from "../play/next-looks";
import type { Snapshot } from "../identity/economy-client";
import { ConfirmDialog, type PendingAction } from "../ui/ConfirmDialog";
import { GUEST_LOOK, itemById } from "../economy/live/catalog";
import { SoloRecordsSection } from "../play/SoloRecordsSection";
import { LEGAL_VISIBLE } from "../legal/release";
import { adminConsoleUrl } from "../admin/admin-url";
import { LegalNav } from "../legal/LegalNav";
import { saveServerPins, serverPins } from "../identity/friends-client";
import { useSocialV2 } from "./entries";
import { Achievements, CollectionProgress, EquippedLooks, PinnedAchievements, RecentMatches, StreakFacts, usePinnedAchievements, VersusSummary } from "./ProfileSections";
import { useSoloRecords } from "../play/SoloGame";
import { DailyProfileSection } from "../daily/DailyProfileStats";
import { enteredByBack, entryIndex, useScrollMemory } from "./scroll-memory";
import { Tabs } from "../ui/kit";
import { tr } from "../i18n/tm";

type ProfileTab = "records" | "looks" | "achievements";
/** Coming back (전체 기록, 인벤토리, 업적 …) to the same history entry opens the tab that was left; a fresh visit starts at the records. */
let chosen: { tab: ProfileTab; entry: number | undefined } | null = null;
const startTab = (): ProfileTab => (chosen && chosen.entry !== undefined && enteredByBack() && chosen.entry === entryIndex() ? chosen.tab : "records");

/** The admin-only Worker origin's console (same rule as AdminMoved). */
const adminHref = adminConsoleUrl;
const date = (t: number) => new Date(t).toLocaleDateString(localeTag(), { year: "numeric", month: "long", day: "numeric" });

/**
 * Profile (Phase 4; PROFILE 2026-11-29, D-267~269): `#profile` is the player's records and achievements;
 * `#account` (accountSettings) is the separate settings area — sign-in, sign-out, linking this device's
 * records and account deletion (all kept as they were). Both share this component so names, records and
 * the account state stay one source. Guests get everything that this device knows, with a
 * plain note that clearing browser data removes it. No invented numbers: empty states say so.
 */
export default function Profile({ server, notice, snapshot, accountSettings = false }: { server: string | null; notice?: string; snapshot: Snapshot | null; accountSettings?: boolean }) {
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [signedIn, setSignedIn] = useState(() => !!session());
  const [loginStatus, setLoginStatus] = useState<SignInStatus>("off");
  const loginReady = loginStatus === "ready";
  const [remote, setRemote] = useState<MatchRecord[] | null>(null);
  const [local, setLocal] = useState<MatchRecord[]>(localRecords);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState(notice ?? "");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<ProfileTab>(startTab);
  const chooseTab = (next: ProfileTab) => { chosen = { tab: next, entry: entryIndex() }; setTab(next); };
  const [confirm, setConfirm] = useState<PendingAction>(null);
  const g = useMemo(guest, []);
  /** In-app browsers (KakaoTalk, Instagram, Facebook, LINE, NAVER, any iOS WKWebView…) — Google refuses OAuth inside them (IOS-AUTH-1). */
  const inApp = useMemo(() => loginBlock(), []);

  useEffect(() => {
    void signInStatus(server).then(setLoginStatus);
    const sync = () => setSignedIn(!!session());
    const records = () => setLocal(localRecords());
    window.addEventListener("yachtlab-session", sync);
    window.addEventListener("yachtlab-records", records);
    return () => {
      window.removeEventListener("yachtlab-session", sync);
      window.removeEventListener("yachtlab-records", records);
    };
  }, [server]);
  useEffect(() => {
    if (!signedIn || !server) {
      setAccount(null);
      setRemote(null);
      return;
    }
    me(server)
      .then(setAccount)
      .catch((e) => setMessage(e.message));
  }, [signedIn, server]);
  // H-A3-2: server records follow finished matches and account changes; late responses for another account are dropped.
  useServerRecords(signedIn ? server : null, (_owner, records) => setRemote(records));

  useEffect(() => {
    if (!accountSettings) return;
    // The screen can arrive a moment after the tap (its code is fetched on demand); do not pull focus out of the profile menu if it was reopened meanwhile.
    const frame = requestAnimationFrame(() => { if (!document.querySelector('.top-profile-button[aria-expanded="true"]')) document.getElementById("profile-account-settings")?.focus(); });
    return () => cancelAnimationFrame(frame);
  }, [accountSettings, signedIn]);
  // The restore waits for the server record list: arriving later, it would push the remembered spot down.
  useScrollMemory(accountSettings ? "account" : "profile", true, !signedIn || !server || remote !== null);
  const solo = useSoloRecords();
  const localName = useNickname();
  const nickname = account?.nickname ?? localName;
  const shownName = nickname || tr("이름 없음");
  // BUG-OFFLINE-PROGRESS (D-600): the account list plus this account's device games the server has not listed yet.
  const owner = signedIn ? session()?.split(".")[1] ?? null : null;
  const records = useMemo(() => mergeAccountRecords(signedIn ? remote : null, local, owner), [signedIn, remote, local, owner]);
  const unsynced = signedIn ? pendingCount(remote, records) : 0;
  const stats = useMemo(() => computeStats(records), [records]);
  const firstPlay = signedIn && account ? account.createdAt : Math.min(g.createdAt, ...local.map((r) => r.startedAt));
  // Device records not yet in the account list (legacy replays are matched against both).
  const recovery = useMemo(() => [...new Map([...records, ...local].map((r) => [r.recordId, r])).values()], [records, local]);
  const notImported = signedIn ? local.filter((r) => !importedIds().has(r.recordId)) : [];
  const earned = snapshot?.state.achievements ?? [];
  // SOC-1: server pins when signed in (an older Worker answers 404 → this device's copy only).
  // INT-1: only when the server reports socialV2 (SOCIAL_V2 off or older Worker → this device's copy only).
  const socialV2 = useSocialV2(server);
  const remotePins = useMemo(() => (signedIn && server && socialV2 ? { load: () => serverPins(server).then((r) => r.pins), save: (ids: string[]) => saveServerPins(server, ids) } : null), [signedIn, server, socialV2]);
  const { pins, toggle: togglePin, synced: pinsSynced, error: pinsError } = usePinnedAchievements(earned, undefined, remotePins);
  const titleItem = snapshot ? itemById(snapshot.look.title) : null;
  const titleText = titleItem && titleItem.acquisition !== "default" ? titleItem.look.text ?? titleItem.name : "";
  const nameFxItem = snapshot ? itemById(snapshot.look.nameFx) : null;

  const saveNick = async () => {
    const v = validateNickname(draft);
    if (!v.ok) return setMessage(v.message);
    setBusy(true);
    try {
      if (signedIn && server) {
        const r = await saveRemoteNickname(server, v.name);
        setAccount((a) => (a ? { ...a, nickname: r.nickname } : a));
      }
      saveName(v.name);
      setEditing(false);
      setMessage(tr("닉네임을 바꿨어요."));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const linkLocal = async () => {
    if (!server) return;
    setBusy(true);
    try {
      const r = await importRecords(server, notImported, g.key);
      markImported(notImported.map((x) => x.recordId));
      setMessage(tr("이 기기 기록 {added}개를 계정에 연결했어요{p1}. 기기 기록은 '기기 기록'으로 표시돼요.", { added: r.added, p1: r.skipped ? tr(" (이미 있던 {skipped}개 제외)", { skipped: r.skipped }) : "" }));
      setRemote(await serverRecords(server));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="profile" aria-labelledby="profile-title">
      {accountSettings && <a className="text-button profile-back" href="#profile"><ChevronLeft size={15} aria-hidden="true" /> {tr("프로필로")}</a>}
      <header className="profile-head profile-hero">
        <span className="profile-avatar" aria-hidden="true"><ProfileAvatar look={snapshot?.look} me size={64} /></span>
        <div className="profile-id">
          {editing ? (
            <form
              className="profile-edit"
              onSubmit={(e) => {
                e.preventDefault();
                void saveNick();
              }}
            >
              <input aria-label={tr("닉네임")} value={draft} maxLength={40} autoFocus onChange={(e) => setDraft(e.target.value)} />
              <button type="submit" className="primary" disabled={busy}>
                {tr("저장")}
              </button>
              <button type="button" className="secondary" onClick={() => setEditing(false)}>
                {tr("취소")}
              </button>
            </form>
          ) : (
            <h1 id="profile-title">
              <span className="profile-name">{nameFxItem?.look.css ? <NameLook name={shownName} css={nameFxItem.look.css} level={snapshot?.look.nameFxLv ?? 1} /> : shownName}</span>
              <button
                type="button"
                className="icon-button"
                aria-label={tr("닉네임 바꾸기")}
                onClick={() => {
                  setDraft(nickname);
                  setEditing(true);
                }}
              >
                <Pencil size={15} />
              </button>
            </h1>
          )}
          {titleText && <p className="profile-title-line"><TitleLook item={titleItem!} /></p>}
          <div className="profile-facts">
            <p className="profile-meta">
              {Number.isFinite(firstPlay) && <span>{signedIn ? tr("가입") : tr("처음 플레이")} {date(firstPlay)}</span>}
            </p>
            {!accountSettings && <StreakFacts snapshot={snapshot} />}
          </div>
          {!accountSettings && <PinnedAchievements pins={pins} compact />}
        </div>
        {!accountSettings && <a className="icon-button profile-settings-link" href="#account" aria-label={tr("설정")} title={tr("설정")}><Settings size={18} aria-hidden="true" /></a>}
      </header>
      {message && (
        <p className="profile-message" role="status">
          {message}
        </p>
      )}


      {!accountSettings && (
        <Tabs className="profile-tabs" label={tr("내 프로필")} value={tab} onChange={chooseTab}
          options={[{ value: "records", label: tr("경기 기록") }, { value: "looks", label: tr("꾸미기") }, { value: "achievements", label: tr("업적") }]} />
      )}
      {!accountSettings && tab === "records" && <div className="profile-grid" role="tabpanel" aria-label={tr("경기 기록")}>
        <VersusSummary stats={stats} records={records} server={signedIn && !!remote} pending={unsynced} />
        <RecentMatches records={records} solo={solo} server={server} signedIn={signedIn} recovery={recovery} />
        <div className="profile-side">
          <SoloRecordsSection server={server} folded />
          <DailyProfileSection server={server} />
        </div>
      </div>}
      {!accountSettings && tab === "looks" && <div className="profile-grid" role="tabpanel" aria-label={tr("꾸미기")}>
        <EquippedLooks look={snapshot?.look ?? GUEST_LOOK} signedIn={signedIn} />
        <CollectionProgress snapshot={snapshot} />
      </div>}
      {!accountSettings && tab === "achievements" && <div className="profile-grid" role="tabpanel" aria-label={tr("업적")}>
        <Achievements earned={earned} pins={pins} toggle={togglePin} synced={pinsSynced} error={pinsError} />
      </div>}

      {!accountSettings && !signedIn && (
        <p className="profile-signin-hint">
          <span>{loginReady && server ? tr("로그인하면 기록이 계정에 저장되고 다른 기기에서도 볼 수 있어요.") : tr("게스트 기록은 이 브라우저에만 있어요.")}</span>
          <a className="secondary" href="#account">{loginReady && server ? <><LogIn size={15} aria-hidden="true" /> {tr("로그인")}</> : tr("계정 설정")}</a>
        </p>
      )}

      {/* UI-3 (D-381): #account is the profile's settings area — game settings (sound, screen, controls, motion) and the account */}
      {accountSettings && <h2 className="profile-section-title">{tr("게임 설정")}</h2>}
      {accountSettings && <section className="profile-account profile-game-settings" aria-label={tr("게임 설정")}>
        <button type="button" className="secondary" onClick={openSettings}><SlidersHorizontal size={15} aria-hidden="true" /> {tr("게임 설정 열기")}</button>
      </section>}
      {accountSettings && <h2 className="profile-section-title">{tr("계정 관리")}</h2>}
      {accountSettings && !signedIn && <section id="profile-account-settings" tabIndex={-1} className="profile-account" aria-label={tr("로그인")}>
        <img className="login-brand" src={`${import.meta.env.BASE_URL}icons/yachtdicelab-wordmark.svg`} alt="YachtDiceLab" width="180" height="32" />
        {loginReady && server && inApp ? (
          <>
            <p className="profile-note">{inApp.message}</p>
            {!inApp.openUrl && <p className="profile-fine">{inAppMenuHint(inApp.kind === "ios-webview" ? "other" : inApp.kind, /iPhone|iPad|iPod/.test(navigator.userAgent) ? "ios" : "android")}</p>}
            {inApp.openUrl && (
              <a className="secondary" href={inApp.openUrl}>
                {t("login.openBrowser")}
              </a>
            )}
            <CopyLink url={location.origin + import.meta.env.BASE_URL + "#profile"} />
          </>
        ) : loginReady && server ? (
          <>
            <p className="profile-note">{tr("로그인하면 기록이 계정에 저장되고 다른 기기에서도 볼 수 있어요.")}</p>
            <button type="button" className="primary" onClick={() => void startSignIn(server).catch((e) => setMessage(e.message))}>
              <LogIn size={16} /> {tr("Google로 로그인")}
            </button>
            <p className="profile-fine">{tr("Google 계정의 식별자만 사용하고 이메일·이름·사진은 받지 않아요.")}</p>
            {LEGAL_VISIBLE && <p className="profile-fine profile-legal">{tr("로그인 전에")} <a href="#terms">{tr("이용약관")}</a>{tr("과")} <a href="#privacy">{tr("개인정보 처리방침")}</a>{tr("을 확인해 주세요.")}</p>}
          </>
        ) : server && loginStatus === "unreachable" ? (
          <>
            <p className="profile-note">{t("profile.login.unreachable")}</p>
            <button type="button" className="secondary" onClick={() => void signInStatus(server).then(setLoginStatus)}>{t("profile.login.retry")}</button>
          </>
        ) : (
          <p className="profile-note">{tr("회원 로그인은 준비 중이에요. 지금은 이 기기에만 기록이 저장돼요.")}</p>
        )}
        <p className="profile-fine">{tr("게스트 기록은 이 브라우저에만 있어요. 브라우저 데이터를 지우면 함께 사라져요.")}</p>
      </section>}

      {accountSettings && signedIn && <section id="profile-account-settings" tabIndex={-1} className="profile-account" aria-label={tr("계정")}>
            {notImported.length > 0 && (
              <button type="button" className="secondary" disabled={busy} onClick={() => void linkLocal()}>
                {tr("이 기기 기록")} {notImported.length}{tr("개 계정에 연결")}
              </button>
            )}
            <div className="profile-account-actions">
              <button type="button" className="secondary" onClick={() => server && void signOut(server).catch(() => undefined)}>
                <LogOut size={15} /> {tr("로그아웃")}
              </button>
              <button type="button" className="text-button" onClick={() => server && void signOut(server, true).catch(() => undefined)}>
                {tr("모든 기기에서 로그아웃")}
              </button>
              <button
                type="button"
                className="text-button danger"
                onClick={() =>
                  setConfirm({
                    title: tr("계정을 삭제할까요?"),
                    message: tr("계정, 닉네임, 서버에 저장된 모든 경기 기록이 바로 삭제되고 되돌릴 수 없어요. 이 기기의 기록은 남아요."),
                    confirmLabel: tr("계정 삭제"),
                    run: () => server && void deleteAccount(server).then(() => setMessage(tr("계정을 삭제했어요."))).catch((e) => setMessage(e.message)),
                  })
                }
              >
                <Trash2 size={15} /> {tr("계정 삭제")}
              </button>
            </div>
      </section>}
      {/* ADMIN-3: only for accounts the server confirms as administrators; opens the admin-only origin (D-451),
          where sign-in, the admin passkey and permissions are checked again. Nothing admin runs on this site. */}
      {signedIn && account?.admin === true && adminHref(server) && (
        <section className="profile-admin-entry" aria-label={tr("관리자")}>
          <button type="button" className="secondary" onClick={() => location.assign(adminHref(server)!)}>
            <ShieldCheck size={15} /> {tr("관리자 모드")}
          </button>
        </section>
      )}
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title ?? ""}
        message={confirm?.message ?? ""}
        confirmLabel={confirm?.confirmLabel ?? tr("확인")}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const run = confirm?.run;
          setConfirm(null);
          run?.();
        }}
      />
      <LegalNav />
    </section>
  );
}
