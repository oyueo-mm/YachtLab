import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { MENUS, type Menu, type MenuItem } from "./nav";

/**
 * 메뉴 묶음 이어 보기 (OWNER 12-24): inside one sidebar group the screens scroll on as one page (이용 행동 → 유입·마케팅 → 사용자 관리 …).
 * Only the screen being read and the ones the reader has scrolled near are mounted — a neighbour is a placeholder (no requests) until
 * the reader scrolls toward it, so opening one menu costs the same calls as before. The sidebar highlight, address and title follow the
 * screen in view. Permissions are unchanged: only menus the admin may open are in the feed, and every call is still checked by the server.
 */
const NOT_FED: ReadonlySet<Menu> = new Set<Menu>(["labs", "dashboard"]);
export const feedMenus = (current: Menu, perms: MenuItem[]): MenuItem[] => {
  const me = MENUS.find((m) => m.id === current);
  if (!me || NOT_FED.has(current)) return [];
  const list = perms.filter((m) => m.group === me.group && !m.hidden && !NOT_FED.has(m.id));
  return list.length > 1 && list.some((m) => m.id === current) ? list : [];
};

export function GroupFeed({ menu, list, onActive, render }: { menu: Menu; list: MenuItem[]; onActive: (m: Menu) => void; render: (m: Menu) => ReactNode }) {
  const [loaded, setLoaded] = useState<Set<Menu>>(() => new Set([menu]));
  const [armed, setArmed] = useState(false);
  const scrolled = useRef(false);     // nothing is loaded ahead until the reader actually scrolls
  const quietUntil = useRef(0);       // scroll events caused by our own jump to a menu do not count as the reader scrolling
  const fromSpy = useRef<Menu | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // the reader scrolling (wheel, touch, keys, or the page moving): a wheel at the very bottom still counts
    const act = () => { if (Date.now() > quietUntil.current) { scrolled.current = true; setArmed(true); } };
    const key = (e: KeyboardEvent) => { if (["PageDown", "End", " ", "ArrowDown"].includes(e.key)) act(); };
    window.addEventListener("wheel", act, { passive: true });
    window.addEventListener("touchmove", act, { passive: true });
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", act, { passive: true });
    return () => { window.removeEventListener("wheel", act); window.removeEventListener("touchmove", act); window.removeEventListener("keydown", key); window.removeEventListener("scroll", act); };
  }, []);
  // a menu chosen from the sidebar (not by scrolling): make sure it is mounted and bring it to the top
  useEffect(() => {
    setLoaded((s) => (s.has(menu) ? s : new Set(s).add(menu)));
    if (fromSpy.current === menu) { fromSpy.current = null; return; }
    scrolled.current = false;
    setArmed(false);
    quietUntil.current = Date.now() + 800;
    document.getElementById(`feed-${menu}`)?.scrollIntoView({ block: "start" });
  }, [menu]);
  const load = useCallback((m: Menu) => setLoaded((s) => (s.has(m) ? s : new Set(s).add(m))), []);
  // follow the screen in view: the last screen whose top has passed 40 % of the window (at the very bottom, one that is at least half in view)
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let raf = 0;
    const pick = () => {
      raf = 0;
      if (!scrolled.current) return;
      const secs = [...el.querySelectorAll<HTMLElement>("[data-feed][data-loaded='1']")];
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      let hit: HTMLElement | undefined;
      for (const sec of secs) if (sec.getBoundingClientRect().top <= window.innerHeight * (atEnd ? 0.6 : 0.4)) hit = sec;
      const id = hit?.getAttribute("data-feed") as Menu | undefined;
      if (id && id !== menu) { fromSpy.current = id; onActive(id); }
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(pick); };
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); if (raf) cancelAnimationFrame(raf); };
  }, [menu, loaded, onActive]);
  return (
    <div ref={root} className="adm-feed">
      {list.map((m) => loaded.has(m.id)
        ? <section key={m.id} id={`feed-${m.id}`} data-feed={m.id} data-loaded="1" className="adm-feed-sec">{render(m.id)}</section>
        : <Placeholder key={m.id} item={m} armed={armed} onNear={() => load(m.id)} onOpen={() => load(m.id)} />)}
    </div>
  );
}

function Placeholder({ item, armed, onNear, onOpen }: { item: MenuItem; armed: boolean; onNear: () => void; onOpen: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!armed || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) onNear(); }, { rootMargin: "300px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [armed, onNear]);
  return <section ref={ref} id={`feed-${item.id}`} data-feed={item.id} className="adm-feed-sec adm-feed-ph" aria-label={item.label}><button type="button" className="ui-linkbtn" onClick={onOpen}>{item.label} 이어 보기 ↓</button></section>;
}
