import type { Ctx } from "../core";
import { Tabs } from "../ui/components";

/**
 * ADMIN-9: 유입·마케팅 — 웹 통계(Cloudflare)와 검색 노출(Search Console)은 한 메뉴 아래 두 탭이고, 전문 분석은
 * 외부 도구로 바로 갈 수 있어요. 이 콘솔은 핵심 수치만 보여 줘요. 링크는 고정된 공식 주소(https)만 씁니다.
 */
type Tab = "web" | "seo";
const TOOLS: { label: string; href: string }[] = [
  { label: "Google Search Console", href: "https://search.google.com/search-console" },
  { label: "Cloudflare", href: "https://dash.cloudflare.com/" },
  { label: "Bing 웹마스터", href: "https://www.bing.com/webmasters" },
  { label: "네이버 서치어드바이저", href: "https://searchadvisor.naver.com/" },
];
export function TrafficTabs({ ctx, active }: { ctx: Ctx; active: Tab }) {
  return (
    <div className="adm-traffic">
      <Tabs<Tab> value={active} onChange={(t) => ctx.go(t)} label="유입·마케팅 구분" tabs={[{ value: "web", label: "웹 통계" }, { value: "seo", label: "검색 노출" }]} />
      <nav className="adm-traffic-tools" aria-label="외부 분석 도구">
        <span className="ui-muted">외부 도구</span>
        {TOOLS.map((t) => <a key={t.href} href={t.href} target="_blank" rel="noopener noreferrer">{t.label}</a>)}
      </nav>
    </div>
  );
}
