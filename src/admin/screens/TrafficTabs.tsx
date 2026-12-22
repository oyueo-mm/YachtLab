import type { Ctx } from "../core";
import { Tabs } from "../ui/components";

/**
 * ADMIN-9: 유입·마케팅 — 웹 통계(Cloudflare)와 검색 노출(Search Console)은 한 메뉴 아래 두 탭이고, 전문 분석은
 * 외부 도구로 바로 갈 수 있어요. 이 콘솔은 핵심 수치만 보여 줘요. 링크는 고정된 공식 주소(https) 문자열만 씁니다(동적 href 금지: admin-sec1).
 */
type Tab = "web" | "seo";
export function TrafficTabs({ ctx, active }: { ctx: Ctx; active: Tab }) {
  return (
    <div className="adm-traffic">
      <Tabs<Tab> value={active} onChange={(t) => ctx.go(t)} label="유입·마케팅 구분" tabs={[{ value: "web", label: "웹 통계" }, { value: "seo", label: "검색 노출" }]} />
      <nav className="adm-traffic-tools" aria-label="외부 분석 도구">
        <span className="ui-muted">외부 도구</span>
        <a href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">Google Search Console</a>
        <a href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer">Cloudflare</a>
        <a href="https://www.bing.com/webmasters" target="_blank" rel="noopener noreferrer">Bing 웹마스터</a>
        <a href="https://searchadvisor.naver.com/" target="_blank" rel="noopener noreferrer">네이버 서치어드바이저</a>
      </nav>
    </div>
  );
}
