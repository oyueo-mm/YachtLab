/**
 * ADMIN-4B console shell (D-498): grouped, collapsible sidebar with icons, menu search, favorites, queue counts,
 * collapse-to-rail, a drawer on narrow or short screens, and a top bar with breadcrumb, system summary, time zone,
 * theme and the administrator's session (passkey freshness, 재인증, 로그아웃).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AdminSession } from "../admin-client";
import { Badge, Button, Count, IconButton, Segmented } from "../ui/components";
import { Icon } from "../ui/icons";
import { usePrefs, type Theme } from "../ui/prefs";
import { GROUPS, menuById, visibleMenus, type Badge as BadgeId, type Menu, type MenuItem } from "./nav";
import "./shell.css";

export type Counts = Partial<Record<BadgeId, { n: number; more: boolean } | null>>;

function useNarrow() {
  const q = "(max-width: 1023px), (max-height: 500px)";
  const [narrow, setNarrow] = useState(() => typeof matchMedia !== "undefined" && matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const h = () => setNarrow(m.matches);
    m.addEventListener("change", h);
    return () => m.removeEventListener("change", h);
  }, []);
  return narrow;
}
function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

/** Sidebar scroll position; module-level so it survives the drawer and the shell re-mounting between menus. */
let navScroll = 0;

const ROLE: Record<string, string> = { owner: "소유자", operator: "운영자", support: "지원", viewer: "조회 전용" };
const THEMES: { value: Theme; label: string }[] = [{ value: "system", label: "시스템" }, { value: "light", label: "밝게" }, { value: "dark", label: "어둡게" }];

export function Shell({ admin, menu, onNavigate, counts, onReauth, reauthBusy, onSignOut, children }: {
  admin: AdminSession; menu: Menu; onNavigate: (m: Menu) => void; counts: Counts; onReauth: () => void; reauthBusy: boolean; onSignOut: () => void; children: ReactNode;
}) {
  const prefs = usePrefs();
  const narrow = useNarrow();
  const [drawer, setDrawer] = useState(false);
  const [query, setQuery] = useState("");
  const [profile, setProfile] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const now = useNow();
  const items = useMemo(() => visibleMenus(admin.permissions).filter((m) => !m.hidden), [admin.permissions]); // hidden = reachable by route/tab, not listed
  const current = menuById(menu);
  const rail = prefs.collapsed && !narrow;
  const q = query.trim().toLowerCase();
  const matches = q ? items.filter((m) => (m.label + " " + (m.keywords ?? "") + " " + GROUPS.find((g) => g.id === m.group)?.label).toLowerCase().includes(q)) : null;
  const favorites = items.filter((m) => prefs.favorites.includes(m.id));
  const go = (m: Menu) => { onNavigate(m); setDrawer(false); setQuery(""); };

  // "/" or Ctrl/⌘+K → menu search
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? "") || (e.target as HTMLElement)?.isContentEditable;
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        if (narrow) setDrawer(true);
        else if (prefs.collapsed) prefs.set({ collapsed: false });
        setTimeout(() => search.current?.focus(), 0);
      }
      if (e.key === "Escape") { setDrawer(false); setProfile(false); }
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [narrow, prefs]);
  useEffect(() => { if (!narrow) setDrawer(false); }, [narrow]);

  const freshAt = admin.reauthAt ?? admin.at;
  const left = Math.max(0, freshAt + admin.freshMs - now);
  const fresh = left > 0;
  const toggleFav = (id: Menu) => prefs.set({ favorites: prefs.favorites.includes(id) ? prefs.favorites.filter((x) => x !== id) : [...prefs.favorites, id] });
  const toggleGroup = (g: string) => prefs.set({ closedGroups: prefs.closedGroups.includes(g) ? prefs.closedGroups.filter((x) => x !== g) : [...prefs.closedGroups, g] });

  const link = (m: MenuItem, inFav = false) => {
    const c = m.badge ? counts[m.badge] : null;
    return (
      <li key={(inFav ? "f-" : "") + m.id} className="adm-nav-item">
        <button type="button" className="adm-nav-link" aria-current={menu === m.id ? "page" : undefined} onClick={() => go(m.id)} title={rail ? m.label : undefined}>
          <Icon name={m.icon} size={18} />
          <span className="adm-nav-label">{m.label}</span>
          {c && <Count n={c.n} more={c.more} tone={m.badge === "actions" ? "accent" : "warn"} />}
        </button>
        {!rail && <button type="button" className="adm-fav" aria-label={prefs.favorites.includes(m.id) ? `${m.label} 즐겨찾기 해제` : `${m.label} 즐겨찾기`} aria-pressed={prefs.favorites.includes(m.id)} onClick={() => toggleFav(m.id)}><Icon name="star" size={14} /></button>}
      </li>
    );
  };

  const side = (
    <aside className="adm-side" aria-label="관리 메뉴" data-rail={rail || undefined}>
      <div className="adm-brand">
        <span className="adm-logo" aria-hidden>Y</span>
        <span className="adm-brand-text"><b>YachtDiceLab</b><small>운영 콘솔</small></span>
        {narrow ? <IconButton icon="x" label="메뉴 닫기" onClick={() => setDrawer(false)} /> : <IconButton icon={rail ? "chevronsRight" : "chevronsLeft"} label={rail ? "사이드바 펼치기" : "사이드바 접기"} onClick={() => prefs.set({ collapsed: !prefs.collapsed })} />}
      </div>
      {!rail && (
        <div className="adm-nav-search">
          <Icon name="search" size={16} />
          <input ref={search} type="search" className="ui-input" placeholder="메뉴 검색" aria-label="메뉴 검색" value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && matches?.[0]) go(matches[0].id); if (e.key === "Escape") setQuery(""); }} />
          <kbd aria-hidden>/</kbd>
        </div>
      )}
      <nav className="adm-nav" aria-label="관리 메뉴 목록" tabIndex={-1} ref={(el) => { if (el && !el.dataset.restored) { el.dataset.restored = "1"; el.scrollTop = navScroll; } }} onScroll={(e) => { navScroll = e.currentTarget.scrollTop; }}>
        {matches ? (
          <ul className="adm-nav-list">{matches.length ? matches.map((m) => link(m)) : <li className="adm-nav-empty">일치하는 메뉴가 없어요.</li>}</ul>
        ) : (
          <>
            {favorites.length > 0 && !rail && (
              <div className="adm-nav-group"><div className="adm-nav-group-title static"><Icon name="star" size={14} />즐겨찾기</div><ul className="adm-nav-list">{favorites.map((m) => link(m, true))}</ul></div>
            )}
            {GROUPS.map((g) => {
              const list = items.filter((m) => m.group === g.id);
              if (!list.length) return null;
              // D-622: the 대시보드 group shows its entries without a heading (and cannot be folded away)
              const solo = g.id === "dashboard";
              const closed = prefs.closedGroups.includes(g.id) && !rail && !solo && !list.some((m) => m.id === menu);
              const pending = list.reduce((a, m) => a + (m.badge ? counts[m.badge]?.n ?? 0 : 0), 0);
              return (
                <div key={g.id} className="adm-nav-group">
                  {!rail && !solo && (
                    <button type="button" className="adm-nav-group-title" aria-expanded={!closed} onClick={() => toggleGroup(g.id)}>
                      <span>{g.label}</span>{closed && pending > 0 && <Count n={pending} tone="warn" />}<Icon name={closed ? "chevronRight" : "chevronDown"} size={14} />
                    </button>
                  )}
                  {!closed && <ul className="adm-nav-list">{list.map((m) => link(m))}</ul>}
                </div>
              );
            })}
          </>
        )}
      </nav>
      <div className="adm-side-foot">
        <div className="adm-session" title={`${admin.role} · 쓰기 ${admin.writes ? "켜짐" : "꺼짐"} · 승인 ${admin.approval === "single-operator" ? "단일 운영자 규칙" : "2인"} · 지급 정책 ${admin.rewardPolicy ?? "미승인"}`}>
          <span className="adm-avatar" aria-hidden><Icon name="shield" size={16} /></span>
          <span className="adm-session-text"><b>{ROLE[admin.role] ?? admin.role}</b><small>{fresh ? `패스키 확인 유효 ${Math.ceil(left / 60_000)}분` : "고위험 작업 시 패스키 확인"}</small></span>
        </div>
        <Button size="sm" icon="passkeys" loading={reauthBusy} onClick={onReauth}>패스키 재인증</Button>
        <Button size="sm" icon="logout" variant="ghost" onClick={onSignOut}>관리자 로그아웃</Button>
      </div>
    </aside>
  );

  return (
    <div className={"adm" + (rail ? " adm-rail" : "") + (narrow ? " adm-narrow" : "")}>
      <a className="adm-skip" href="#adm-main">본문으로 건너뛰기</a>
      {narrow ? drawer && <div className="adm-drawer-overlay" onMouseDown={(e) => e.target === e.currentTarget && setDrawer(false)}>{side}</div> : side}
      <div className="adm-col">
        <header className="adm-top">
          {narrow && <IconButton icon="menu" label="메뉴 열기" aria-expanded={drawer} onClick={() => setDrawer(true)} className="adm-menu-btn" />}
          <nav className="adm-crumbs" aria-label="현재 위치">
            <span>{GROUPS.find((g) => g.id === current?.group)?.label}</span>
            <Icon name="chevronRight" size={14} />
            <b aria-current="page">{current?.label}</b>
          </nav>
          <div className="adm-top-end">
            <span className="adm-sys">
              <Badge tone={admin.writes ? "ok" : "neutral"} dot title="ADMIN_WRITES">쓰기 {admin.writes ? "켜짐" : "꺼짐"}</Badge>
              <Badge tone="neutral" title="ADMIN_APPROVAL">{admin.approval === "single-operator" ? "단일 운영자 승인" : "2인 승인"}</Badge>
            </span>
            <Segmented size="sm" label="표시 시간대" value={prefs.zone} onChange={(z) => prefs.set({ zone: z })} options={[{ value: "kst", label: "KST" }, { value: "utc", label: "UTC" }]} />
            <div className="adm-profile">
              <IconButton icon={prefs.theme === "dark" ? "moon" : prefs.theme === "light" ? "sun" : "monitor"} label="화면 설정과 관리자 정보" aria-expanded={profile} onClick={() => setProfile(!profile)} />
              {profile && (
                <div className="ui-pop adm-profile-pop" role="dialog" aria-label="화면 설정과 관리자 정보" onKeyDown={(e) => e.key === "Escape" && setProfile(false)}>
                  <div className="adm-profile-row"><span>테마</span><Segmented size="sm" label="테마" value={prefs.theme} onChange={(t) => prefs.set({ theme: t })} options={THEMES} /></div>
                  <dl className="adm-profile-dl">
                    <div><dt>역할</dt><dd>{ROLE[admin.role] ?? admin.role} <code>{admin.role}</code></dd></div>
                    <div><dt>관리자 쓰기</dt><dd>{admin.writes ? "켜짐" : "꺼짐"}</dd></div>
                    <div><dt>승인 규칙</dt><dd>{admin.approval === "single-operator" ? "단일 운영자(본인 초안은 작성 뒤 패스키 재확인)" : "2인 승인"}</dd></div>
                    <div><dt>지급 정책</dt><dd>{admin.rewardPolicy ?? "미승인"}</dd></div>
                    <div><dt>고위험 작업 확인</dt><dd>{fresh ? `유효(약 ${Math.ceil(left / 60_000)}분 남음)` : "만료 — 필요할 때 자동으로 패스키를 요청해요"}</dd></div>
                  </dl>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="adm-main" className="adm-content" tabIndex={-1}>
          {!admin.writes && current?.writes && <div className="adm-banner" role="note"><Icon name="info" size={16} />관리자 쓰기 기능(ADMIN_WRITES)이 꺼져 있어요. 조회·미리보기만 가능합니다.</div>}
          {children}
        </main>
      </div>
    </div>
  );
}
