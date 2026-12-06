# CF-ANALYTICS-1 — Cloudflare 웹 통계 자동 연동 (D-1170~)

상태: 구현·시험 완료, **API 토큰 설정 전**이라 수집은 아직 돌지 않는다(2026-12-06). 새 추적 스크립트는 넣지 않았다. Cloudflare가 이미 모으는 집계를 공식 GraphQL Analytics API로 읽는다.

## 1. 공식 문서 조사 결과 (2026-12-06 확인)

| 항목 | 확인된 사실 | 출처 |
|---|---|---|
| 엔드포인트 | `https://api.cloudflare.com/client/v4/graphql` (POST, Bearer 토큰) | GraphQL Analytics API |
| 인증 최소 권한 | 계정 단위 **Account → Account Analytics → Read**. 영역(zone) 데이터는 같은 방식으로 **Zone → Analytics → Read**를 쓴다. 문서의 토큰 예시는 계정 권한 하나만 보여 준다. 영역 권한 이름은 문서 예시로는 확인되지 않아 `verify` 실행으로 대조한다 | api-token-auth |
| 호출 한도 | 사용자당 5분에 300회(초당 1회 이상). 이 수집은 하루 약 25회 | graphql-api/limits |
| 보존·조회 기간 | adaptive 데이터셋(`httpRequestsAdaptiveGroups` 등)은 **모든 요금제에서 31일 이상 보존, 한 번에 30일까지 조회**(2026-10 변경). 집계형(`httpRequests1hGroups` 등)은 기존 요금제별 한도 | changelog 2026-10-02 |
| Web Analytics 보존 | 비샘플 원본 7일, 이후 약 10%로 집계해 6개월 조회 | web-analytics FAQ |
| 샘플링 | 대시보드·GraphQL 집계는 필터와 행 수에 따라 0.0001%~100% 사이로 동적 선택. 작은 사이트는 높은 비율. 각 그룹의 `avg { sampleInterval }`로 확인한다. **카운트는 이미 간격을 곱한 추정치** | web-analytics FAQ, sampling |
| UTM | **지원 안 함**. Web Analytics는 쿼리 문자열을 저장하지 않는다 | web-analytics FAQ |
| 봇 | Web Analytics FAQ에 봇 처리 설명이 없다. 영역 HTTP 데이터의 봇 항목은 요금제에 달려 있어 Free에서 열리지 않을 수 있다 | 미확인 → 스키마 탐색·시험 질의로 대조 |
| Core Web Vitals | LCP·INP·CLS와 p50/p75/p90 제공. CLS는 Chromium 브라우저만 | web-analytics core-web-vitals |
| 사이트 수 | 계정당 10개(소프트 한도) | web-analytics FAQ |
| 방문(visit) 정의 | 다른 사이트에서 왔거나 직접 진입한 페이지 조회. 사람 수·세션 수가 아니다 | graphql migration guide |

사용하는 데이터셋: `rumPageloadEventsAdaptiveGroups`(방문·조회·참조·경로·국가·기기·브라우저·OS), `rumWebVitalsEventsAdaptiveGroups`, `rumPerformanceEventsAdaptiveGroups`(Beta), `httpRequestsAdaptiveGroups`(요청·전송량·응답 코드·캐시·호스트·경로). 이름은 공개 스키마 문서 기준이며 분위수 필드 이름은 데이터셋마다 달라 **수집 때 스키마를 읽어 정한다**(추측하지 않음).

## 2. 구조 (Search Console 비공개 수집 패턴 재사용)

1. `.github/workflows/cloudflare-analytics.yml` — 매일 04:47 KST, main 한정(`schedule`·`workflow_dispatch`), PR·workflow_run에서는 실행되지 않는다. 토큰은 수집 단계에만 환경 변수로 전달된다. 설정이 없으면 알림만 남기고 끝난다.
2. `scripts/analytics/cloudflare-analytics.mjs` — GraphQL 수집. 항목별로 독립 실패하고 오류는 분류(`no-access`·`unsupported-field`·`range`·`rate-limit`…)만 남긴다. 긴 기간이 거절되면 28→7→1일로 줄여 실제 기간을 기록한다. 경로의 식별자처럼 보이는 부분은 `:id`로 가리고 쿼리 문자열은 저장하지 않는다. 완료된 UTC 날짜만 모은다.
3. `scripts/analytics/publish-cloudflare-analytics.mjs` — 기존 비공개 데이터 저장소(`SEO_DATA_REPOSITORY`)의 `seo-state/cloudflare-analytics.json`에 저장. 저장소가 Private인지 확인하고, 토큰 모양 문자열이 있으면 거부하며, 일별 이력을 최대 400일까지 누적한다(API는 한정된 기간만 주기 때문). 공개 Actions 로그에는 고정 문구만 출력한다.
4. `worker/src/admin/web-analytics.ts` — `GET /api/admin/web-analytics`(`stats.read`, 읽기 전용, 15분 캐시). Worker는 Cloudflare 자격 증명이 없고 기존 읽기 전용 토큰으로 비공개 저장소만 읽는다. **새 Worker 시크릿·변수가 없어** 수동 Worker 승인 대상이 늘지 않는다.
5. 관리자 "웹 통계"(사용자 분석 그룹) — 방문·유입, HTTP 요청, 웹 성능, 집계 기준 4탭. 일별 추이, KST 요일·시간대 히트맵(최근 14일), 참조 도메인, 경로, 국가·기기·브라우저·OS, 응답 코드·캐시·5xx 경로, LCP·INP·CLS.
6. 통계 내보내기 — `growth.web.*`(페이지 조회, 방문, HTTP 요청, 전송량, 5xx, 캐시 적중, LCP·INP·CLS p75), basis `external-report`, 샘플링·기간·"봇·운영자 분리 불가"를 note에 표시. 수집 전에는 `not_collected`.

## 3. 지원 범위와 한계 (가짜 값 없음)

| 요청 항목 | 상태 |
|---|---|
| 방문·페이지 조회, 일별·요일·시간대, 참조 도메인, 국가·기기·OS·브라우저, LCP·INP·CLS, 로딩 성능 | 지원(수집 성공 시) |
| 진입 페이지 | **미지원** — 경로별 조회만 있고 진입 구분 값이 없다. 화면에도 그렇게 적었다 |
| UTM | **미지원** — Cloudflare가 쿼리 문자열을 저장하지 않는다. UTM은 PLAY_STATS(OFF)의 몫이며 현재 켜져 있지 않다 |
| HTTP 요청·전송량·응답 코드·캐시 적중·서버 오류·요청 경로 | 지원 |
| 봇·자동화 요청 | **조건부** — 스키마에서 `bot` 항목을 찾아 한 번씩 시험하고 열리는 것만 표시. Free에서 열리지 않으면 "제공되지 않음"으로 표시하고 추정하지 않는다 |
| 운영자·테스트·CI·지인 방문 분리 | **불가** — 집계만 있고 개별 구분 값이 없다. 화면 상단 경고와 내보내기 note에 명시했다. 과거 데이터는 보정하지 않는다 |
| 사람 수·세션 수 | **불가** — "방문"은 참조/직접 진입 조회 수다 |

## 4. OWNER 설정 (한 번에 묶음, 토큰은 수집 전 필수)

1. Cloudflare 대시보드 → 프로필 → API 토큰(또는 계정 API 토큰) → 토큰 만들기 → 사용자 지정.
   - 권한: **계정 → Account Analytics → 읽기**, **영역 → Analytics → 읽기**.
   - 리소스: 해당 계정과 `yachtdicelab.app` 영역 하나만. 만료일을 정한다(예: 1년). 비용 없음.
2. GitHub 저장소 설정 → Secrets and variables → Actions:
   - Secret `CF_ANALYTICS_TOKEN` = 위 토큰.
   - Variables `CF_ACCOUNT_ID`(계정 ID), `CF_ZONE_ID`(영역 ID). 대시보드 영역 개요 오른쪽 아래에서 복사한다. `CF_SITE_TAG`는 선택(없으면 호스트 `yachtdicelab.app`으로 거른다).
3. Actions → Cloudflare Analytics → Run workflow → `mode=verify`(어떤 데이터셋이 열리는지 확인) → `introspect`(필드 이름 확인, 필요할 때만) → `collect`.
   - `verify`가 데이터셋별로 `ok`/`no-access`를 출력한다. 권한 이름이 다르거나 Web Analytics 접근이 막히면 여기서 드러난다.

기존 `SEO_DATA_REPOSITORY`·`SEO_DATA_WRITE_TOKEN`·`SEO_DATA_READ_TOKEN`을 그대로 쓴다. 새 유료 서비스는 없다.

## 5. 검증

- 단위: `tests/cloudflare-analytics.test.ts` — GraphQL 대역으로 수집·실패 분리·기간 축소·경로 가림·식별자 거부·토큰 비노출·비공개 저장소 확인·이력 병합·라우트·내보내기 행.
- **실제 API 응답은 아직 검증하지 못했다**(토큰 없음). 필드 이름(`requestHost`, `refererHost`, `userAgentBrowser` 등)은 공개 문서·예시 기준이며 토큰이 설정되면 `verify`·첫 수집으로 대조한다. 어긋나는 항목은 `errors`에 `unsupported-field`로 남고 나머지는 계속 수집된다.

## 6. 후속 (이 스레드에서 이어서)

- 섹션 7: 운영자·자동화 기기 제외(자체 PLAY_STATS 쪽, 새 추적 없이) — 구현됨, [TRAFFIC-SEPARATION-1](./TRAFFIC-SEPARATION-1.md)(D-1171).
- 섹션 8: 관리자 "분석 종합"(D-1172)이 출처별 수치·집계 기준·수집 시각·신뢰를 한 표로 보인다(합산 없음). Bing은 읽기 전용 OAuth 실연동, 네이버는 수동 가져오기 여부를 후속으로 검토한다. 퍼널·이동 흐름도·재방문은 PLAY_STATS가 켜진 뒤 해당 상세 화면에 붙인다.
