import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { completeSignIn, session, signInAvailable, startSignIn } from "./admin-auth";
import { PasskeyMissing, adminApi, adminPasskeyEnroll, adminPasskeySignIn, adminSession, adminSignIn, adminSignOut, passkeySupported, takeReauthResult, type AdminSession } from "./admin-client";
import { CtxContext, STEP_UP_RESUME_MS, type Ctx, type StepUpPending } from "./core";
import { Shell, type Counts } from "./shell/Shell";
import { GroupFeed, feedMenus } from "./shell/GroupFeed";
import { menuById, parseRoute, visibleMenus, type Menu } from "./shell/nav";
import { Button, Callout, Field, TextInput, ToastProvider } from "./ui/components";
import { Icon } from "./ui/icons";
import { PrefsContext, usePrefsState } from "./ui/prefs";
import { Dashboard } from "./screens/Dashboard";
import { Seo } from "./screens/Seo";
import { WebAnalytics } from "./screens/WebAnalytics";
import { Insights } from "./screens/Insights";
import { Behavior } from "./screens/Behavior";
import { Deploy, DevStatus, OwnerTodo, Quality, Roadmap } from "./screens/DevDashboard";
import { Stats } from "./screens/Stats";
import { Report } from "./screens/Report";
import { System } from "./screens/System";
import { Labs } from "./screens/Labs";
import { Users } from "./screens/Users";
import { Rewards } from "./screens/Rewards";
import { Codes } from "./screens/Codes";
import { Notices } from "./screens/Notices";
import { Appeals, Reports, Suggestions } from "./screens/Community";
import { Actions } from "./screens/Actions";
import { Audit } from "./screens/Audit";
import { Passkeys } from "./screens/Passkeys";
import "./ui/tokens.css";
import "./ui/ui.css";

/**
 * Admin console (Worker /admin/, D-451). ADMIN-4 (D-490–499): design system in ./ui, shell in ./shell, one file per
 * screen in ./screens. Everything shown comes from /api/admin/* — numbers the server does not collect are shown as
 * "미집계", never invented. Writes go through useAdminAction (automatic passkey step-up, D-496); approvals and
 * every policy check stay on the server. No secret lives in this bundle.
 */

/** D-351: what to tell the operator after a failed Google re-authentication (reason from the callback). */
export function reauthErrorText(reason: string) {
  switch (reason) {
    case "denied": return "관리자 권한이 있는 계정이 아니에요.";
    case "cancelled": return "재인증을 취소했어요.";
    case "stale": return "Google이 기존 로그인을 그대로 사용해 재인증으로 인정되지 않았어요. 이 브라우저에서 Google 계정을 로그아웃한 뒤 다시 시도해 주세요.";
    case "no-auth-time": return "Google이 인증 시각을 알려 주지 않아 재인증을 확인하지 못했어요. 잠시 후 다시 시도하고, 계속되면 운영 기록에 남겨 주세요.";
    default: return "Google 재인증을 완료하지 못했어요.";
  }
}

export default function AdminConsole({ server }: { server: string | null }) {
  const prefs = usePrefsState();
  return (
    <PrefsContext.Provider value={prefs}>
      <ToastProvider>
        <Console server={server} />
      </ToastProvider>
    </PrefsContext.Provider>
  );
}

function Console({ server }: { server: string | null }) {
  const [admin, setAdmin] = useState<AdminSession | null>(adminSession());
  const [error, setError] = useState("");
  const [canSignIn, setCanSignIn] = useState(false);
  useEffect(() => void signInAvailable(server).then(setCanSignIn), [server]);
  // D-451: back from the Google member sign-in started on this admin origin
  const [, setSignedIn] = useState(0);
  useEffect(() => {
    if (!server) return;
    void completeSignIn(server).then((m) => {
      if (m === null) return;
      if (m) setError(m);
      setSignedIn((n) => n + 1);
    });
  }, [server]);
  // back from Google re-authentication: exchange the one-time ticket for an admin session
  useEffect(() => {
    const r = takeReauthResult();
    if (!r || !server) return;
    if (r.error) return void setError(reauthErrorText(r.error));
    adminSignIn(server, r.ticket).then(setAdmin).catch((e) => setError((e as Error).message));
  }, [server]);
  if (!server) return <Gate><h1>관리자</h1><p>온라인 서버가 설정되지 않았어요.</p></Gate>;
  if (!admin) return <SignIn server={server} canSignIn={canSignIn} error={error} setError={setError} onAdmin={setAdmin} />;
  return <Signed server={server} admin={admin} setAdmin={setAdmin} />;
}

function Gate({ children }: { children: React.ReactNode }) {
  return <section className="adm-gate"><div className="adm-gate-card">{children}</div></section>;
}

function SignIn({ server, canSignIn, error, setError, onAdmin }: { server: string; canSignIn: boolean; error: string; setError: (s: string) => void; onAdmin: (a: AdminSession) => void }) {
  // D-353: no passkey yet → the enrollment form (null = hidden, false = closed until the OWNER sets the code)
  const [enroll, setEnroll] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [keyName, setKeyName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const member = !!session();
  const begin = async () => {
    setError("");
    setBusy(true);
    try {
      onAdmin(await adminPasskeySignIn(server));
      setEnroll(null);
    } catch (e) {
      if (e instanceof PasskeyMissing) setEnroll(e.enrollOpen);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const register = async () => {
    setError("");
    setBusy(true);
    try {
      const r = await adminPasskeyEnroll(server, code, keyName || "관리자 기기");
      setCode("");
      setEnroll(null);
      if (r.revoked) setNotice(`이전 패스키 ${r.revoked}개를 폐기했어요.`);
      onAdmin(await adminPasskeySignIn(server));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Gate>
      <div className="ui-row ui-nowrap"><span className="adm-logo" aria-hidden>Y</span><b>YachtDiceLab 운영 콘솔</b></div>
      <h1>YachtDiceLab 관리자</h1>
      <p>관리자 권한은 서버에 등록된 계정에만 있어요. 회원 로그인 후 이 기기의 관리자 패스키(지문·얼굴·PIN)로 한 번 더 확인해야 관리자 세션이 시작돼요(2시간 미사용 또는 12시간 후 만료, 승인 등 고위험 작업은 재확인 10분 이내).</p>
      <ol className="adm-gate-steps">
        <li className={member ? "done" : undefined}><Icon name={member ? "success" : "user"} size={18} />Google 회원 로그인{member ? " 완료" : ""}</li>
        <li><Icon name="passkeys" size={18} />관리자 패스키 확인</li>
      </ol>
      {!member ? (
        canSignIn ? <Button variant="primary" onClick={() => void startSignIn(server)}>Google로 로그인</Button> : <p>로그인이 아직 설정되지 않았어요.</p>
      ) : (
        <Button variant="primary" icon="passkeys" loading={busy} onClick={() => void begin()}>관리자 세션 시작</Button>
      )}
      {error && <p className="ui-field-error" role="alert"><Icon name="error" size={14} />{error}</p>}
      {notice && <Callout tone="info">{notice}</Callout>}
      {enroll && (
        <form className="adm-enroll" onSubmit={(e) => { e.preventDefault(); void register(); }}>
          <h2>관리자 패스키 등록</h2>
          <p className="ui-hint">Cloudflare 시크릿 ADMIN_PASSKEY_ENROLL에 넣은 1회용 등록 코드를 입력하세요. 이미 패스키가 있으면 모두 폐기되고 이 기기로 바뀌어요(분실 복구). 등록 뒤에는 시크릿을 지워도 됩니다.</p>
          <Field label="등록 코드"><TextInput type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} required minLength={24} maxLength={256} /></Field>
          <Field label="기기 이름"><TextInput value={keyName} maxLength={40} placeholder="예: 내 휴대폰" onChange={(e) => setKeyName(e.target.value)} /></Field>
          <Button type="submit" variant="primary" loading={busy} disabled={!passkeySupported()}>이 기기에 패스키 등록</Button>
          {!passkeySupported() && <p className="ui-field-error">이 브라우저는 패스키를 지원하지 않아요.</p>}
        </form>
      )}
    </Gate>
  );
}

function Signed({ server, admin, setAdmin }: { server: string; admin: AdminSession; setAdmin: (a: AdminSession | null) => void }) {
  const items = useMemo(() => visibleMenus(admin.permissions), [admin.permissions]);
  const first = (items[0]?.id ?? "passkeys") as Menu;
  const fromHash = () => { const r = parseRoute(location.hash); return r && items.some((m) => m.id === r[0]) ? r : ([first, undefined] as [Menu, undefined]); };
  const [[menu, param], setRoute] = useState<[Menu, string | undefined]>(fromHash);
  // a passkey "continue" that is still waiting is dropped when the operator goes to another menu on purpose (an address change or
  // a go()), as when leaving a screen used to unmount it; scrolling on inside a menu group (replaceState) does not count
  const stepUpRef = useRef<StepUpPending | null>(null);
  useEffect(() => {
    const h = () => { stepUpRef.current?.cancel(); setRoute(fromHash()); };
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = useCallback((m: string, p?: string) => {
    const target = `#/${m}${p ? "/" + p : ""}`;
    if (location.hash !== target) location.hash = target;
    else { stepUpRef.current?.cancel(); setRoute([m as Menu, p]); }
    document.getElementById("adm-main")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);
  const feed = useMemo(() => feedMenus(menu, items), [menu, items]);
  // the screen in view while scrolling a group: the sidebar, address and title follow it without adding a history entry
  const onActive = useCallback((m: Menu) => { history.replaceState(null, "", `#/${m}`); setRoute([m, undefined]); }, []);
  useEffect(() => { document.title = `${menuById(menu)?.label ?? "관리자"} · YachtDiceLab 관리자`; }, [menu]);

  // queue counts for the sidebar and the dashboard: loaded once, and again after any action (bump) — never polled
  const [tick, setTick] = useState(0);
  const [counts, setCounts] = useState<Counts>({});
  useEffect(() => {
    let live = true;
    const has = (p: string) => admin.permissions.includes(p);
    const count = async (path: string, key: string) => { const d = await adminApi<Record<string, unknown>>(server, path); const list = d[key] as unknown[]; return { n: list.length, more: list.length >= 50 }; };
    const jobs: [keyof Counts, Promise<{ n: number; more: boolean } | null>][] = [];
    if (has("approve") || admin.permissions.some((p) => p.endsWith(".write"))) jobs.push(["actions", count("/api/admin/actions?status=pending", "actions")]);
    if (has("reports.read")) {
      jobs.push(["reports", count("/api/admin/reports?status=open", "reports")]);
      jobs.push(["appeals", count("/api/admin/appeals?status=submitted", "appeals")]);
      jobs.push(["suggestions", adminApi<{ total: number }>(server, "/api/admin/suggestions?status=received").then((d) => ({ n: d.total, more: false }))]);
    }
    void Promise.all(jobs.map(([k, p]) => p.then((v) => [k, v] as const, () => [k, null] as const))).then((r) => live && setCounts(Object.fromEntries(r)));
    return () => void (live = false);
  }, [server, admin.permissions, tick]);

  const [reauthBusy, setReauthBusy] = useState(false);
  const [notice, setNotice] = useState("");
  // One passkey prompt at a time: the manual button and an automatic step-up share the same in-flight check
  // (a second WebAuthn get() would cancel the first).
  const inflight = useRef<Promise<AdminSession> | null>(null);
  const reauth = useCallback(() => {
    if (inflight.current) return inflight.current;
    setReauthBusy(true);
    const p = adminPasskeySignIn(server).then((s) => { setAdmin(s); return s; }).finally(() => { inflight.current = null; setReauthBusy(false); });
    inflight.current = p;
    return p;
  }, [server, setAdmin]);
  const [stepUp, setStepUp] = useState<StepUpPending | null>(null);
  stepUpRef.current = stepUp;
  // a waiting "continue after passkey" expires after 10 minutes (the operator presses the action again instead)
  useEffect(() => {
    if (!stepUp) return;
    const t = setTimeout(() => stepUp.cancel(), Math.max(0, stepUp.id + STEP_UP_RESUME_MS - Date.now()));
    return () => clearTimeout(t);
  }, [stepUp]);
  const lost = useCallback(() => setAdmin(null), [setAdmin]);
  const bump = useCallback(() => setTick((t) => t + 1), []);
  const ctx: Ctx = useMemo(() => ({
    server, admin, reauth, lost, go, bump, counts, setStepUp,
    can: (m: string) => items.some((x) => x.id === m),
    refreshSession: async () => { setNotice(""); try { await reauth(); } catch (e) { setNotice((e as Error).message); } },
  }), [server, admin, reauth, lost, go, bump, counts, items]);

  return (
    <CtxContext.Provider value={ctx}>
      <Shell admin={admin} menu={menu} onNavigate={(m) => go(m)} counts={counts} reauthBusy={reauthBusy}
        onReauth={() => void ctx.refreshSession()} onSignOut={async () => { await adminSignOut(server); setAdmin(null); }}>
        {notice && <Callout tone="danger" title="패스키 확인을 완료하지 못했어요">{notice}</Callout>}
        {stepUp && (
          <Callout key={stepUp.id} tone="warn" title="패스키 확인이 필요해요"
            action={<div className="ui-row"><Button variant="primary" icon="passkeys" loading={reauthBusy} onClick={() => void stepUp.resume()}>패스키 확인 후 계속</Button><Button variant="ghost" disabled={reauthBusy} onClick={stepUp.cancel}>취소</Button></div>}>
            {stepUp.message} 계속을 누르면 패스키 확인 뒤 같은 작업을 한 번 실행해요. 입력을 바꿨다면 실행하지 않아요.
          </Callout>
        )}
        {param || feed.length === 0
          ? <Screen key={menu} menu={menu} param={param} ctx={ctx} />
          : <GroupFeed key={feed[0]!.group} menu={menu} list={feed} onActive={onActive} render={(m) => <Screen menu={m} ctx={ctx} />} />}
      </Shell>
    </CtxContext.Provider>
  );
}

function Screen({ menu, param, ctx }: { menu: Menu; param?: string; ctx: Ctx }) {
  switch (menu) {
    case "passkeys": return <Passkeys ctx={ctx} />;
    case "dashboard": return <Dashboard ctx={ctx} />;
    case "users": return <Users ctx={ctx} param={param} />;
    case "matches": case "matching": case "economy": case "items": case "quests": return <Stats ctx={ctx} section={menu} />;
    case "export": return <Report ctx={ctx} />;
    case "seo": return <Seo ctx={ctx} />;
    case "web": return <WebAnalytics ctx={ctx} />;
    case "insights": return <Insights ctx={ctx} />;
    case "behavior": return <Behavior ctx={ctx} />;
    case "system": return <System ctx={ctx} />;
    case "labs": return <Labs ctx={ctx} />;
    case "dev": return <DevStatus ctx={ctx} />;
    case "owner": return <OwnerTodo ctx={ctx} />;
    case "roadmap": return <Roadmap ctx={ctx} />;
    case "deploy": return <Deploy ctx={ctx} />;
    case "quality": return <Quality ctx={ctx} />;
    case "rewards": return <Rewards ctx={ctx} />;
    case "codes": return <Codes ctx={ctx} />;
    case "notices": return <Notices ctx={ctx} />;
    case "reports": return <Reports ctx={ctx} />;
    case "appeals": return <Appeals ctx={ctx} />;
    case "suggestions": return <Suggestions ctx={ctx} />;
    case "actions": return <Actions ctx={ctx} />;
    case "audit": return <Audit ctx={ctx} />;
  }
}
