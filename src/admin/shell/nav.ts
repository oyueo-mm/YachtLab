/**
 * ADMIN-5 information architecture (D-622, replaces the D-498 grouping): six groups named after what the operator
 * is doing — 대시보드 · 사용자 분석 · 게임 분석 · 경제 및 수익 · 서비스 운영 · 시스템 및 보안. Every existing screen
 * kept, ids and routes unchanged; no menu for features that do not exist yet. A group with one entry (대시보드)
 * shows the entry without a group heading. `perm` is the server
 * permission that makes the menu useful (the server still checks every call); `badge` names a countable queue.
 */
import type { IconName } from "../ui/icons";

export type Menu = "labs" | "dev" | "owner" | "roadmap" | "deploy" | "quality" | "dashboard" | "export" | "seo" | "web" | "insights" | "behavior" | "users" | "matches" | "matching" | "economy" | "items" | "quests" | "rewards" | "codes" | "notices" | "reports" | "appeals" | "suggestions" | "system" | "actions" | "audit" | "passkeys";
export type Badge = "actions" | "reports" | "appeals" | "suggestions";
export type MenuItem = { id: Menu; label: string; group: GroupId; icon: IconName; perm: string; description: string; keywords?: string; badge?: Badge; writes?: boolean };
export type GroupId = "dashboard" | "people" | "game" | "economy" | "operations" | "devops" | "system";
/** DEV-DASHBOARD-1 (D-931): three sections above the groups — 서비스 운영 · 개발 및 품질 관리 · 시스템 관리. */
export const SECTIONS: { label: string; groups: GroupId[] }[] = [
  { label: "서비스 운영", groups: ["dashboard", "people", "game", "economy", "operations"] },
  { label: "개발 및 품질 관리", groups: ["devops"] },
  { label: "시스템 관리", groups: ["system"] },
];
export const GROUPS: { id: GroupId; label: string }[] = [
  { id: "dashboard", label: "대시보드" },
  { id: "people", label: "사용자 분석" },
  { id: "game", label: "게임 분석" },
  { id: "economy", label: "경제 및 수익" },
  { id: "operations", label: "서비스 운영" },
  { id: "devops", label: "개발·품질" },
  { id: "system", label: "시스템 및 보안" },
];
export const MENUS: MenuItem[] = [
  { id: "dashboard", label: "서비스 개요", group: "dashboard", icon: "dashboard", perm: "stats.read", description: "회원 활동, 경기, 매칭, 서버 사용량과 처리할 운영 업무를 한눈에 봐요.", keywords: "대시보드 DAU MAU KPI" },
  { id: "export", label: "통계 내보내기", group: "operations", icon: "download", perm: "stats.read", description: "운영 통계를 AI 분석용 보고서로 복사하거나 Markdown·JSON·CSV로 내려받아요.", keywords: "보고서 AI ChatGPT Claude 내보내기 다운로드 CSV" },
  { id: "insights", label: "분석 종합", group: "people", icon: "dashboard", perm: "stats.read", description: "분석 출처별 수집 상태·집계 기준·신뢰 수준을 한곳에서 봐요. 서로 다른 방문 지표는 합치지 않아요.", keywords: "분석 종합 출처 통합 Cloudflare Search Console PLAY_STATS Bing 네이버 신뢰" },
  { id: "behavior", label: "이용 행동", group: "people", icon: "dashboard", perm: "stats.read", description: "기기가 보고한 방문·세션·화면 이동·게임·튜토리얼·유입을 회원·비회원별로 봐요(이용 통계가 켜진 뒤).", keywords: "행동 이용 통계 PLAY_STATS 세션 체류 화면 이동 퍼널 재방문 튜토리얼 유입 캠페인" },
  { id: "web", label: "웹 통계", group: "people", icon: "dashboard", perm: "stats.read", description: "Cloudflare가 집계한 방문·페이지 조회·웹 성능·HTTP 요청을 봐요.", keywords: "Cloudflare 클라우드플레어 웹 분석 방문 유입 LCP INP CLS 캐시 HTTP 트래픽" },
  { id: "seo", label: "검색 노출", group: "people", icon: "dashboard", perm: "stats.read", description: "Google 검색 실적, URL 색인 상태, 사이트맵 상태를 봐요.", keywords: "SEO 검색 콘솔 Search Console 색인 사이트맵 노출 클릭" },
  { id: "users", label: "사용자 관리", group: "people", icon: "users", perm: "users.read", description: "회원을 찾고 계정 상태, 전적, 재화, 제재 이력을 확인해요.", keywords: "회원 닉네임 계정" },
  { id: "matches", label: "경기 통계", group: "game", icon: "match", perm: "stats.read", description: "종료된 경기 수, 유형, 완료·기권 비율과 참가 인원.", keywords: "게임 기권" },
  { id: "matching", label: "매칭 통계", group: "game", icon: "matching", perm: "stats.read", description: "매칭 요청, 성사·취소율, 대기 시간과 시간대별 수요.", keywords: "대기 큐" },
  { id: "economy", label: "경제 통계", group: "economy", icon: "economy", perm: "stats.read", description: "코인·보석 발행과 소비, 보상 출처, 원장 점검.", keywords: "코인 보석 재화" },
  { id: "items", label: "상품 통계", group: "economy", icon: "items", perm: "stats.read", description: "상품 구매 순위, 등급별 구매, 강화와 뽑기.", keywords: "상점 뽑기 강화" },
  { id: "quests", label: "퀘스트·업적", group: "game", icon: "quests", perm: "stats.read", description: "퀘스트 완료와 업적 달성 현황.", keywords: "미션" },
  { id: "rewards", label: "보상 관리", group: "operations", icon: "rewards", perm: "rewards.write", description: "회원 알림함으로 보상을 보내는 지급 초안을 만들고 이력을 확인해요.", keywords: "지급 선물 캠페인", writes: true },
  { id: "codes", label: "교환 코드", group: "operations", icon: "codes", perm: "codes.write", description: "교환 코드를 만들고 사용 현황을 관리해요.", keywords: "쿠폰 리딤", writes: true },
  { id: "notices", label: "공지사항", group: "operations", icon: "notices", perm: "notices.write", description: "회원 화면에 나가는 공지를 작성하고 게시 기간을 관리해요.", keywords: "알림 점검 이벤트", writes: true },
  { id: "reports", label: "신고·제재", group: "operations", icon: "reports", perm: "reports.read", description: "접수된 신고를 검토하고 제재를 처리해요.", keywords: "신고 제재 정지", badge: "reports", writes: true },
  { id: "appeals", label: "이의제기", group: "operations", icon: "appeals", perm: "reports.read", description: "제재에 대한 회원의 이의제기를 검토해요.", badge: "appeals", writes: true },
  { id: "suggestions", label: "사용자 제안", group: "operations", icon: "suggestions", perm: "reports.read", description: "건의 게시판의 제안과 제보를 분류하고 답변해요.", keywords: "건의 피드백 버그", badge: "suggestions", writes: true },
  { id: "dev", label: "개발 현황", group: "devops", icon: "dashboard", perm: "stats.read", description: "작업·PR·CI·단계별 진행을 한눈에 봐요(읽기 전용).", keywords: "개발 작업 PR 진행 타임라인" },
  { id: "labs", label: "연구실", group: "devops", icon: "match", perm: "lab.use", description: "AI 대전 관전·토너먼트·전략 분석·주사위·경제·꾸미기 미리보기·온라인 테스트 연구실을 열어요.", keywords: "연구실 AI 관전 토너먼트 분석 실험 테스트 다인전" },
  { id: "owner", label: "OWNER 할 일", group: "devops", icon: "alert", perm: "stats.read", description: "OWNER만 할 수 있는 승인·설정·확인을 한곳에 모아 봐요.", keywords: "승인 할 일 실기기 시크릿" },
  { id: "roadmap", label: "개발 로드맵", group: "devops", icon: "quests", perm: "stats.read", description: "로드맵, 의존, 결정 기록, 기능별 개발 이력.", keywords: "마일스톤 결정 계획" },
  { id: "deploy", label: "배포·버전", group: "devops", icon: "rewards", perm: "stats.read", description: "운영 버전과 main의 차이, 배포 이력, 승인 대기, 실패 원인.", keywords: "배포 CI Worker Pages 버전" },
  { id: "quality", label: "품질 검증", group: "devops", icon: "match", perm: "stats.read", description: "자동 UI 검증 결과, 알려진 결함과 수정 작업.", keywords: "QA 테스트 스크린샷 결함" },
  { id: "system", label: "시스템 상태", group: "system", icon: "system", perm: "stats.read", description: "기능 상태, 서버 사용량과 한도, 오류와 최근 관리 이벤트.", keywords: "플래그 한도 오류" },
  { id: "actions", label: "승인 대기", group: "system", icon: "actions", perm: "approve", description: "초안으로 만들어진 지급·코드·제재를 검토하고 승인해요.", keywords: "승인 결재", badge: "actions", writes: true },
  { id: "audit", label: "감사 로그", group: "system", icon: "audit", perm: "audit.read", description: "관리자 로그인, 조회, 쓰기, 권한 거부 기록(삭제 불가).", keywords: "로그 기록" },
  { id: "passkeys", label: "내 패스키", group: "system", icon: "passkeys", perm: "", description: "관리자 세션에 쓰는 패스키를 관리해요.", keywords: "보안 인증" },
];
export const menuById = (id: string) => MENUS.find((m) => m.id === id);
export function visibleMenus(perms: string[]) {
  return MENUS.filter((m) => m.perm === "" || perms.includes(m.perm) || (m.id === "actions" && perms.some((p) => p.endsWith(".write"))));
}
/** "#/users" or "#/users/u_…" → [menu, param]. Anything else (sign-in hashes) → null. */
export function parseRoute(hash: string): [Menu, string | undefined] | null {
  const m = /^#\/([a-z]+)(?:\/([A-Za-z0-9_-]{1,64}))?$/.exec(hash);
  return m && menuById(m[1]) ? [m[1] as Menu, m[2]] : null;
}
