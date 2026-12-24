# YachtLab 맥락 허브

> 전체 문서 목차. 진입점은 [CONTEXT.md](../../CONTEXT.md), 작업 지침은 [AGENTS.md](../../AGENTS.md)다. 이 페이지는 GitHub Wiki의 Home으로 복사된다.
> 원칙: 실제 코드와 실험 증거 > 재현 가능 보고서 > 연구 제안. 실험 전 가설을 성과처럼 기록하지 않는다.

## 현행 문서 (먼저 읽기)

| 문서 | 내용 |
|---|---|
| [STATUS](./STATUS.md) | 현재 운영 버전·기능 플래그·진행 중인 사이클·차단 항목 (현재 사실만) |
| [MASTER-ROADMAP](./MASTER-ROADMAP.md) | 전체 개발·연구·출시 준비 로드맵, 작업별 상태·우선순위·의존성·승인 필요 여부 |
| [POLICIES](./POLICIES.md) | 지금 효력이 있는 결정의 분야별 색인, 대체·폐기된 결정, 결정 번호 규칙 |
| [LESSONS](./LESSONS.md) | 반복된 실패와 재발 방지 지침 |
| [작업 상태 기록](./tasks/README.md) | 작업별 JSON 상태(브랜치·HEAD·테스트·다음 단계), 재개 절차 |
| [DECISIONS](./DECISIONS.md) | 결정 원문과 이력(덧붙이기 전용) |
| [CURRENT_STATE](./_generated/CURRENT_STATE.md) | 코드·Git·Actions에서 자동 추출한 상태 |

아래 "주제별 색인"과 연구 문서 목록은 기능·연구별 **역사 기록**이다. 각 문서의 상태 표기(미배포·병합 대기 등)는 작성 당시 기준이며 현재 운영 여부는 STATUS가 우선한다. "Codex용"·"Codex 담당" 표기는 과거 역할 분담이다(D-146).

## 주제별 색인

> CONTEXT.md에 쌓여 있던 기능별 진입 안내를 그대로 옮겼다(2026-11-28, NEXT1-CONTEXT). 최신 항목이 위에 있다.

> **영리 전환(1인 개인사업자) 법률·행정 조사(LEGAL-2, 2026-11-30)** → [LEGAL-2-COMMERCIAL](../legal/LEGAL-2-COMMERCIAL.md). 사업자등록·제작업 등록·등급분류·통신판매업·광고/결제·세무·상표, OWNER 직접 처리 목록.
> **처리방침 확인 필요 항목 전수 점검(2026-11-30)** → [PRIVACY-AUDIT](../legal/PRIVACY-AUDIT.md). 해소한 항목과 남은 항목, 공개에 필요한 OWNER 최종 확인 목록.
> **사업화 전 개인정보 데이터 흐름 대조·보안 점검(2026-12-14)** → [DATA-FLOW-INVENTORY-2026-12](../legal/DATA-FLOW-INVENTORY-2026-12.md). 방침 불일치 수정 내역, 광고 도입 전 선행 조건, OWNER 확인 목록.

> **출시 법률·운영 정책(LEGAL-1, 2026-11-30)** → [LEGAL-1-REQUIREMENTS](../legal/LEGAL-1-REQUIREMENTS.md) · [정책 초안](../legal/drafts/README.md) (D-555~D-559). 의무·조건부 의무·권장·전문가 확인 구분, 수익화 게이트. 처리방침은 미공개(OWNER 결정 P1~P4 대기).

> **오프라인·게스트 이용 통계(ANALYTICS-2, 2026-11-30, 꺼짐)** → [ANALYTICS-2-PLAY-STATS](../analytics/ANALYTICS-2-PLAY-STATS.md) (D-610~D-620). 기기에서 합계로만 접어 보내는 클라이언트 보고 통계, 식별자 없음, 90일 보관, 활성화는 LEGAL-1·OWNER 승인 후.

> **모바일 공통 레이아웃 기반·가로 모드(MOBILE-LAND, 2026-11-29)** → [MOBILE-LAYOUT](../ui/MOBILE-LAYOUT.md) (D-249~D-251). 브레이크포인트·안전 여백·높이 토큰, 회전 시 다시 마운트 금지.

> **모바일 세로 경기 화면(MOBILE-3, 2026-11-30)** → [MOBILE-PORTRAIT-OPTIONS §5](./MOBILE-PORTRAIT-OPTIONS.md) (D-506~D-509). 기본 "점수판 함께": 분할 점수판+보드 바닥 고정, 1~2인만(3인 이상은 MULTI-UX). 스타일 `src/ui/portrait.css`.

> **관리자 페이지·사용자 제안·운영 보상(ADMIN-1/FEEDBACK-1, 2026-11-28)** → [ADMIN-FEEDBACK](../admin/ADMIN-FEEDBACK.md) (D-107~D-111). 쓰기·게시판 기본 꺼짐, SEC-1 검증 전 활성 금지.
> **관리자 통계 정확성(ANALYTICS-1, 2026-11-30)** → [ANALYTICS-1-STATS-ACCURACY](../admin/ANALYTICS-1-STATS-ACCURACY.md) (D-605~D-609). 카운터 즉시 기록·KST 일 합산·원장 대조(소급)·누락 경로 수정.

> **오늘의 요트·오늘의 전략 퍼즐·일일 랭킹(LIVE-1, 운영 비공개)** → [DAILY-LIVE-1](./DAILY-LIVE-1.md) (D-117~D-122).

> **제품 방향·백로그·병렬 트랙·아이디어 보관(2026-11-28)** → [PRODUCT-PLAN](./PRODUCT-PLAN.md) · [PRODUCT-BACKLOG](./PRODUCT-BACKLOG.md) · [PARALLEL-PLAN](./PARALLEL-PLAN.md) · [IDEAS](./IDEAS.md). 게임 UI/UX 품질(UI-1): [UI-1 기록](./UI-1-GAME-UX-2026-11-28.md) (D-129, 임시).
>
> **독립 도메인·호스팅 이전(DOMAIN-1·INFRA-1, 2026-11-30, 조사·설계)** → [DOMAIN-INFRA-1](../operations/DOMAIN-INFRA-1.md) (D-550~D-554), 브랜드 비교 [BRAND-1](../operations/BRAND-1.md). 추천 yachtlab.app + Cloudflare Workers 정적 자산, 구매·이전은 OWNER 승인 대기.

> **온라인 요트다이스 제품 개편** → [브랜드, 메뉴, 검색 및 배포 인수인계](./ONLINE-YACHT-PRODUCT.md).
>
> **주사위 재질·움직임 반응·사운드·미리보기 인터페이스(FX-1, 2026-11-28)**: 재질 11종(렌더러와 충돌음 공용 표), 둥근 모서리·음각 눈·반사, Lv.2 움직임 반응 발광, 라운드로빈 충돌음, 보드 Lv.1 재질, 재질 단계(저사양), 상점·경기 공용 `FxPreview` → [FX1-DICE-BOARD-SOUND](./FX1-DICE-BOARD-SOUND-2026-11-28.md), [UI-2 연동](./FX1-PREVIEW-INTEGRATION.md) (D-134~D-137 (임시 번호, INT-1 통합 시 최종 번호 부여)).

> **앱 설치(PWA) 접근성·점검(MOBILE-PWA, 2026-11-29)**: 메뉴·설정의 앱 설치 버튼, 환경별(Android·iOS·인앱 브라우저) 안내, 매니페스트·서비스 워커·업데이트 점검 → [MOBILE-PWA](../ui/MOBILE-PWA.md) (D-246~D-248).
> **iPhone 로그인 호환(IOS-AUTH-1, 2026-12-02)**: 임베디드 브라우저 안내·돌아온 탭 상태 복구·실패 원인 코드, WebKit 시험, 실기기 확인 목록 → [IOS-COMPAT](../operations/IOS-COMPAT.md) (D-1000~D-1002).

> **상점·뽑기·인벤토리 개편(UI-2, 2026-11-28): 캐러셀·사이드바·검색/필터·2열 상세·프리셋·컬렉션 진행도, FX-1 FxPreview 연동 계획** → [UI-2-SHOP-INVENTORY](./UI-2-SHOP-INVENTORY.md) (D-130~D-133).
>
> **콘텐츠 확장(2026-11-27): 1인 플레이·개인 기록, 게임 프로필, 테마 컬렉션 10종·신규 11종·시너지, 기간 한정, 상점·뽑기 안내, 오디오 믹스, 모바일** → [COLLECTIONS-2026-11-27](./COLLECTIONS-2026-11-27.md), [연승 검토](./STREAK-REVIEW-2026-11-27.md), [오디오 믹스](../audio/MIX.md) (D-074~D-078). 워커 수동 배포 전에는 1인 기록 계정 보관·신규 상품 판매가 대기 상태.
> **채팅·이모티콘 확장(NEXT-SOCIAL, 2026-12-01): 채팅 54·이모티콘 38 상점 전용 개정 5, 무료 3종, 다이 캐릭터 SVG 아트** → [SOCIAL-CATALOG-2](../economy/SOCIAL-CATALOG-2.md) (D-790~D-794).
>
> **채팅·이모티콘 정리(SOCIAL-CATALOG-3, 2026-12-02): 이모티콘 13·채팅 23 판매 종료, `discontinued`≠`retired`, 소유자 보호, 뽑기 풀 불변·제외는 OWNER 결정** → [SOCIAL-CATALOG-3](../economy/SOCIAL-CATALOG-3.md) (D-880~D-884).
>
> **판매 종료 이모티콘 뽑기 풀 제외(GACHA-POOL-2, 2026-12-02): 일반 뽑기 190→174종·시즌 10→9종, 등급 확률·250코인·환급 불변, 채팅 정책 유지, 승인 대기** → [GACHA-POOL-2](../economy/GACHA-POOL-2.md) (D-1060~D-1063).
>
> **게임 완성도·꾸미기 개편(주사위 30·보드 20·이모티콘 41 강화 연출, 설정 시트, 자체 작곡 BGM, 키보드 단축키, 규칙·FAQ 개편)** → [POLISH-2026-11-26](./POLISH-2026-11-26.md) (D-068~D-073).
>
> **Cloudflare 웹·HTTP 통계 자동 연동(관리자 "웹 통계", 토큰 설정 전)** → [CLOUDFLARE-ANALYTICS-1](../analytics/CLOUDFLARE-ANALYTICS-1.md) (D-1170).
>
> **검색엔진 등록·수집 자동화(IndexNow Bing·네이버, 콘텐츠 lastmod, 배포 후 검증)** → [SEO-AUTOMATION](./SEO-AUTOMATION.md) (D-067).
> **검색 콘텐츠 및 공개 AI 연구** → [검색어·경쟁 페이지 조사](./SEARCH-INTENT-2026-11-26.md), [한국어 연구 보고서](https://oyueo-mm.github.io/YachtLab/research/), [English research report](https://oyueo-mm.github.io/YachtLab/research/en/).
>
> **이용자 피드백·이용자 유형 기록(2026-12-03, 항목별 담당 트랙 매핑)** → [CUSTOMER-FEEDBACK-1](./CUSTOMER-FEEDBACK-1.md).
>
> **능동적 발견 루프(2026-12-17: 9개 관점 정기 스윕, 기회·가정 등록부, 증거 등급·게이트, OWNER 결정은 report-only)** → [DISCOVERY-1](../growth/discovery/DISCOVERY-1.md) (D-1590, `node scripts/discovery/discover.mjs`)
>
> **제품 개선·성장 기반(2026-11-26: CI 샤드, 게임판 중심 UI, 비회원 상점, SEO 페이지·계산기, 공유, UTM)** → [GROWTH-2026-11-26](./GROWTH-2026-11-26.md) (D-060~D-065, 완료/미완료 구분).

> **AI 승률 연구(Win DP v5, 정확 PMF·정확 2인 종반)** → [V5-APEX-RESEARCH](./V5-APEX-RESEARCH.md) (연구 브랜치, 기본 AI 불변, D-V5-1). 확증: v5-R vs Win DP v2 **50.626%**(100k, 99% CI 50.372–50.879), vs v3 50.479%, vs DP Expert 51.223%.
> **AI 승률 연구(Win DP v6, 정책군 롤아웃·전 구간 BR·WASM)** → [V6-APEX-RESEARCH](./V6-APEX-RESEARCH.md) (연구 브랜치, 기본 AI 불변, D-V6-1). **v6-P가 v5-R과의 직접 대결에서 50.131%(9511, 10만 경기)·50.209%(9512 재현)로 작지만 유의하게 우위**(공통 상대 v2 이득은 미확정). 실행 최적화: WASM PMF 생성기(TS와 비트 동일, 브라우저 워커 8.1 s), 로더 RSS 677→379 MB, Float32 결정 손실 0.
> **AI 승률 연구(Win DP v7, 상대 반응 정지가치)** → [V7-APEX-RESEARCH](./V7-APEX-RESEARCH.md) (연구 브랜치, 기본 AI 불변, D-V7-1). v7-I1RO vs v6-P: 9531 50.091%(Holm 미달)·재현 9541 50.136%(유의).
> **다인전(3·4인) AI 연구** → [AI-MULTI-1](./AI-MULTI-1.md) (연구 브랜치, 제품 AI 불변, D-570~573).
> **AI 감정 표현(AI-SOCIAL-1·AI-PERSONALITY-1)** → [AI-SOCIAL-1](./AI-SOCIAL-1.md) (규칙 기반 프로토타입, 기본 꺼짐, D-815~817).
> **외부 승률 최대화 AI와의 직접 대결(2026-12-24)** → [EXTERNAL-WIN-AI-2026-12](./EXTERNAL-WIN-AI-2026-12.md). v5-R·v6-P·v7-I1RO가 `Gemini-25/yacht`와 각 10,000판에서 사실상 동급(50.16·50.01·49.96%), v4-D는 미완료.
> **AI 연구 현황(2026-11-26): 잠정 종료** — 매우 어려움 v4-D 유지, v5-R·I2RO1 교체 보류(D-V7-6). 최종 후보 I2RO1은 v4-D 대비 확증(50.55%), v5-R과는 대국상 동등. → [V7-APEX-RESEARCH](./V7-APEX-RESEARCH.md) §9–11, [V7-PRODUCT-HANDOFF](./V7-PRODUCT-HANDOFF.md).
> **AI 제품 통합(v5-R·WASM 은행·분석 API v6)** → [V6-INTEGRATION-HANDOFF](./V6-INTEGRATION-HANDOFF.md).
>
> **재방문 보상(출석·일일 경기·연속 활동·연승)·공통 보상 지급 엔진·SEC-1 경제 항목** → [C5 연구](../economy/C5-RETENTION-RESEARCH.md), [지급 계약](../economy/c5/REWARD-GRANT-CONTRACT.md) (D-103, 금액 미승인·비활성).
>
> **재화·상점·퀘스트·업적을 다룬다면** [실서비스 경제](../economy/LIVE-ECONOMY.md)부터(M3i-W30 실제 구현·원장·가격표·퀘스트·업적, 결정 D-040~D-042). 연구 배경: [경제 연구 보고서](../economy/ECONOMY-RESEARCH.md)(D-029~D-037).
>
> **온라인 친구 다인전(2~20명, 동시 진행)** → [MULTIPLAYER](../online/MULTIPLAYER.md)(D-044).
>
> **채팅·이모티콘 전송 속도(낙관적 표시·도배 제한 측정)** → [SOCIAL-LATENCY-1](../online/SOCIAL-LATENCY-1.md)(D-800·D-801).
>
> **빠른 대전·관전방·서버 AI 대전** → [MATCHMAKING](../online/MATCHMAKING.md)·[SERVER-AI-MATCH](../online/SERVER-AI-MATCH.md)(D-038·D-039). 관전 화면은 플레이 화면과 같은 컴포넌트(관전 결과·게임 리뷰 포함) → [SPECTATE-2](../online/SPECTATE-2.md)(D-500~D-505).
> **온라인 테스트 연구실(한 사람이 2~4인 온라인 경기를 PC·모바일에서 재현, 별도 Lab Worker·격리 좌석 페이지)** → [TEST-LAB](../online/TEST-LAB.md)(D-940~D-944). OWNER 배포·키 발급 단계 포함.
>
> **게임·온라인·계정 기능을 개발한다면** 먼저 [제품 개발 현황](./PRODUCT-2026-11-24.md)을 읽으세요(제품 Phase 1~10, 완료/미검증/외부 설정 필요, 배포 기록).
> **게임 리뷰** → [AI-REVIEW](./AI-REVIEW.md) · [C2-GAME-REVIEW](./C2-GAME-REVIEW.md) — 모델 비교, 첫 굴림·재굴림 운, 기보 연결, A5 데이터 계약.
>
> **3·4인 리뷰 연구(MULTI-REVIEW-1, 2026-12-02)**: 공동 1위 분배 승리점수율 기준 판단 정확도·주사위 운, 1:1 제품 리뷰와 값 일치, 노출 기준·지연·한계 → [MULTI-REVIEW-1](../review/MULTI-REVIEW-1.md) (D-1100~D-1104, 구현 전 연구).
> **리뷰 지표 계약·가치 분해 검증(REVIEW-2 REV-MATH, 2026-11-29)**: 1인 정확 성립, 대전 모델 차이·동시 진행·기권 처리, 한 줄 평가 임계값, AI 이름 매핑 → [REVIEW2-METRICS](../review/REVIEW2-METRICS.md) (D-285~D-287).

## 30초 만에 AI 연구 파악

- 프로젝트: Nintendo-style **Yacht Dice**, 12카테고리, 주사위 5개, 최대 3회 굴림, 상단 63점 이상 +35점.
- 목적 1: **단독 기대점수** 최대화. 기본 기준선 DP Expert, 완전 게임 DP 계산의 초기 기대점수 **191.760879752165점**.
- 목적 2: **1:1 승리 점수율** 최대화. 승리=1, 무승부=0.5, 패배=0. DP Expert보다 근소하게 높은 경쟁형 모델 Win DP / Win DP v2 개발.
- 최근 확인된 직접 경기: Win DP v2 vs DP Expert **20,000경기에서 50.630%**, 근사 95% CI **50.406~50.854%**. Win DP v2 vs Win DP **10,000경기에서 50.435%**, 95% CI **50.132~50.738%**.
- **주의:** 미국식 13카테고리 Yahtzee가 아님. 게임 엔진의 시드/난수 내부 상태를 AI에 유출해 다음 눈을 예측하도록 하는 것은 연구 공정성을 해침.
- 목표: DP 외 모든 접근을 허용하되, 실제 경쟁 승률/공정한 검정/추론 비용으로 모델을 선택한다. 현재 세계 SOTA 주장은 하지 않는다.

## 맥락 내비게이션

**오늘의 요트·전략 퍼즐·일일 랭킹 (LIVE-1, 운영 비공개):** [DAILY-LIVE-1](./DAILY-LIVE-1.md) · 결정 D-117~D-122. 실제 1:1 대전 퍼즐(PVP-1, 정확 종반 풀이기·덮어쓰기 은행): [PUZZLE-PVP-1](../research/PUZZLE-PVP-1.md) · 결정 D-836~D-838.

**차세대 그래픽·물리·렌더링 엔진 연구(ENGINE-NEXT-1, 운영 변경 없음):** [연구 보고서](../research/ENGINE-NEXT-1.md) · 코드·원시 결과 `research/engine-next-1/` · 결정 D-1220.

**차세대 보드판(WebGL2) 연구실·전체 테마 운영 확장(ENGINE-NEXT-2B·3):** [ENGINE-NEXT-2B](../operations/ENGINE-NEXT-2B.md) · [ENGINE-NEXT-3](../operations/ENGINE-NEXT-3.md) · 결정 D-1230·D-1240.

**천국·지옥 신규 테마 시제품(CELESTIAL-INFERNAL-1, 연구실 전용·운영 변경 없음):** [기획·시제품·컬렉션 제안](../design/CELESTIAL-INFERNAL-1.md) · 결정 D-1420·D-1421.

**보드판 아트 제작 체계(ART-RESET-1, 연구실 전용·운영 변경 없음):** [연구](../art/ART-RESET-1-RESEARCH.md) · [아트 팩 규격](../art/ART-PACK-SPEC.md) · [에셋 제작 요청서](../art/ART-PACK-REQUEST-SHEET.md) · [기존 보드판 Lv 전수 조사](../art/ART-NEXT-GEN-AUDIT.md) · [테마 일괄 요청서](../art/ART-NEXT-GEN-REQUEST-SHEET.md) · 결정 D-1310~D-1312 · [트랙 B 상태표](../art/ART-TRACK-B-STATUS.md). **아트 제작 자동화(ART-PIPELINE-1):** [설계·도구 비교·런북](../art/ART-PIPELINE-1.md) · 결정 D-1330~D-1332. **그래픽 제작 방식·3D 파이프라인:** [비교표·품질 기준·예산](../art/GRAPHICS-METHOD-1.md) · 결정 D-1710. **아트 디렉션·품질 기준선·독립 평가(모든 그래픽 작업의 시작점):** [아트 디렉션](../art/ART-DIRECTION.md) · [그래픽 전수 목록·우선순위](../art/GRAPHICS-INVENTORY.md) · [기준선 그림](../art/baseline/README.md) · [사례](../art/cases/README.md) · 결정 D-1720. **실시간 입체 공간:** [엔진 비교·구조·품질 조절](../art/SPACE-ENGINE-1.md) · 결정 D-1711.

**경제(재화·퀘스트·업적·가격) 연구:** [경제 연구 보고서](../economy/ECONOMY-RESEARCH.md) · [1차 결과](../economy/RESULTS-GENERATED.md) · [2차 추가 검증](../economy/FOLLOWUP-GENERATED.md) · [온라인 매칭·관전방 계획](../online/MATCHMAKING-SPECTATE-PLAN.md) · [저장 쓰기·AI 대전 보안](../online/STORAGE-AND-AI-MATCH-SECURITY.md) · 결정 D-029~D-037. 지급 확대 패키지 비교(NEXT-2): [ECONOMY-2 연구](../economy/ECONOMY-2-RESEARCH.md)(D-330~D-335, 2026-11-29 BAL 채택·운영). 보석 역할·뽑기·가격·목표 도달 시간(MASTER-ROADMAP ECONOMY-3·DRAW-2·ECON-SIM·SHOP-3): [ECONOMY-3 연구](../economy/ECONOMY-3-RESEARCH.md) · [표](../economy/ECONOMY-3-TABLES.md)(D-560~D-569, OWNER 결정 대기).

**제품 방향·백로그·병렬 트랙(2026-11-28):** [PRODUCT-PLAN](./PRODUCT-PLAN.md) · [PRODUCT-BACKLOG](./PRODUCT-BACKLOG.md) · [PARALLEL-PLAN](./PARALLEL-PLAN.md) · [아이디어 인덱스](./IDEAS.md) · [향후 출시 후보](./FUTURE-UPDATES.md) · [UI-1 게임 UI/UX](./UI-1-GAME-UX-2026-11-28.md) · 결정 D-129(임시, INT-1 확정).

**퀘스트 화면·지갑 내역(NEXT-1 §6·§7):** [QUEST-WALLET](../ui/QUEST-WALLET.md) · 결정 D-273~D-276.

**제품(게임·온라인·계정) 작업:** [제품 개발 현황 2026-11-24](./PRODUCT-2026-11-24.md) · [온라인 소셜·계정 설계](../online/SOCIAL-AND-ACCOUNTS.md) · [기기 기록 자동 동기화](../online/RECORD-SYNC.md) · [모바일 성능·UI (PR A)](../ui/PHASE-A-2026-11.md) · [재굴림 물리 개선 DICE-PHYSICS-2](../ui/DICE-PHYSICS-2.md) · [족보 자동 연출 FX-2](../ui/FX-2-COMBOS.md) · 결정 D-025~D-028.

**[Win DP v5 연구 — 정확 정책 PMF·정확 2인 종반·PMF 롤아웃 (2026-11-25)](./V5-APEX-RESEARCH.md)** — 전 상태 정확 DP Expert PMF 은행, 정확 expectiminimax 종반, v5-R(Apex 주 후보) 확증 대국. 연구 브랜치, 기본 AI 불변.

**[Win DP v6 연구 — 지수효용 정책군·전 구간 최적 대응·WASM·분석 API v6 (2026-11-25)](./V6-APEX-RESEARCH.md)** — 정확 λ-정책 PMF 은행, v6-P/A/L/C/D 후보와 사전 등록 확증(개선 없음), WASM/Rust 은행 생성기, 양자화·증류 결정 연구, `yachtlab-analysis-v6` 계약. 70개 기법 상태표 포함.

**[Win DP v7 연구 — 상대 1턴 반응 정지가치·정확 결정 손실 벤치마크 (2026-11-25)](./V7-APEX-RESEARCH.md)** — v7-I1/I1RO, regret 벤치마크, 사전 등록 확증(v6-P 대비 9531 50.091% Holm 미달, 재현 9541 50.136% 유의).

**[v6 제품 통합 인수인계 (과거 Codex용, 보류)](./V6-INTEGRATION-HANDOFF.md)** — v5-R·WASM 은행 생성기·Float32/INT16 은행 형식·분석 API v6 통합 계약과 점검 목록.

**[Win DP v3.1 연구 계획·한계·독립 실험](./V31-RESEARCH.md)** — 3턴 v3와 마지막 1턴 정확 BR을 결합한 연구용 후보. 결과는 자동 검증 후 [_generated/V31-LATEST.md](./_generated/V31-LATEST.md)에 기록되며 **현재 SOTA 주장이 아님**.


| 문서 | 먼저 확인할 내용 |
|---|---|
| **[전체 게임 강화학습 5계열 + PPO 2배 확대](./FULLGAME-OFFPOLICY-RESEARCH.md)** | Double Dueling/PER, QR-DQN, ExIt, Dyna-Q, Discrete SAC 및 98,304 PPO 학습 |
| [전체 게임 RL 다섯 알고리즘 자동 결과](./_generated/FULLGAME-RL-ZOO-LATEST.md) | 실제 12라운드 학습/독립 대전/실패 모델 포함 |
| [PPO 2배 학습 자동 결과](./_generated/PPO-HIGH-BUDGET-LATEST.md) | 기존 49,152게임과 비교, 3시드×2모델×16,384게임 |
| **[대량 실험 최종 보고서](./EXPERIMENT-ZOO-2026-11-20.md)** | 58개 정책 설정/45,784경기와 12개 학습 모델의 실제 결과, 실패 사례·신뢰구간 |
| [알고리즘 대량 실험](./EXPERIMENT-ZOO.md) | 58개 후보/설정, 4종 강화학습 파일럿, 대규모 경기 리그 및 결과 자동 기록 |
| [최신 대량 실험 결과 (자동)](./_generated/LATEST_EXPERIMENT.md) | 실제 연구 워크플로 실행 성공 후 생성되는 결과 |
| **[전체 게임 자기 대국·Win DP v3 연구](./SELFPLAY-RESEARCH.md)** | 진화적 리그, 실제 게임 승패 REINFORCE, 상대 모델링, 마지막 3개 카테고리 솔버 |
| **[자기 대국·경쟁 v3 종합 결과](./SELFPLAY-2026-11-20-FINAL.md)** | 전체 게임 학습 2계열·상대분포·v3, 신경망 전체게임 강화학습, 독립 검증 결과 |
| [전체 게임 신경망 자기 대국](./SELFPLAY-RESEARCH.md#후속-실제-12라운드-신경망-자기-대국) | REINFORCE와 Monte-Carlo actor-critic, DP-Q 기반 12→12→1 신경망 |
| [신경망 자기 대국 자동 결과](./_generated/NEURAL-SELFPLAY-LATEST.md) | 성공한 실제 학습 및 확증 경기의 기록 |
| **[확장 PSRO 오라클·점수판 조건부 PMF 실제 결과](./EXTENDED-PSRO-PMF-PPO-RESULTS.md)** | 새 오라클 vs 기존 정책의 paired CI, Greedy 상대 CRPS 개선, v3 독립 대전 |
| **[PSRO 오라클·점수판 조건부 PMF·대규모 PPO](./EXTENDED-PSRO-PMF-PPO-RESEARCH.md)** | 오라클 실제 대응력, 게임 상태별 점수분포, 3시드/49,152게임 학습 실험 |
| [PSRO 오라클 독립 평가](./_generated/PSRO-ORACLE-AUDIT.md) | 매 PSRO 단계의 새 oracle vs 기존 최강 정책의 독립 승률·paired CI |
| [점수판 조건부 PMF 결과](./_generated/SCORECARD-PMF-LATEST.md) | scorecard mask/upper/current/DP projected 조건부 CRPS 검증 |
| [PPO 3시드 대규모 결과](./_generated/PPO-MULTISEED-LATEST.md) | seed간 안정성, 기준 모델·PPO·PPO+teacher 교차 대전 |
| **[PSRO·PPO·상대 PMF 본실험 최종 결론](./PSRO-PPO-PMF-2026-11-20-FINAL.md)** | 7정책 모집단의 Nash 혼합, PPO·PMF 실제 결과, 독립 승률 검증 |
| **[PSRO·PPO·이산 점수분포 연구](./PSRO-PPO-PMF-RESEARCH.md)** | 실제 메타게임 Nash 솔버, 적응형 상대 리그, PMF 검정, clipped PPO |
| [PSRO 실제 메타게임 결과](./_generated/PSRO-LATEST.md) | 새 오라클에 따라 바뀌는 혼합 정책과 제한게임 exploitability |
| [상대 이산 점수분포 평가](./_generated/PMF-LATEST.md) | Gaussian vs PMF CRPS·로그우도 비교 |
| [전체 게임 PPO 실제 결과](./_generated/PPO-LATEST.md) | PPO vs PPO+DP teacher KL 및 Win DP v2 확증 |
| [자기 대국 최신 자동 실험](./_generated/SELFPLAY-LATEST.md) | GitHub Actions가 본실험 성공 후 최종 후보와 독립 검증 결과를 기록 |
| [현재 상태 — 자동 생성](./_generated/CURRENT_STATE.md) | 현재 브랜치 코드로 확인한 AI·카테고리·최근 변경 사항 |
| [실험 결과·검증 근거](./RESULTS.md) | 직접 수행한 비교, 게임 수, 신뢰구간, 평가상의 한계 |
| [전체 AI 알고리즘 후보 도감](./TECHNIQUES.md) | 확률/DP/탐색/RL/자기 대국/진화/하이브리드 전 후보 |
| [연구 우선순위·백로그](./ROADMAP.md) | 실험 완료·미완료·우선 연구 방향과 승인 기준 |
| [설계 의사결정](./DECISIONS.md) | 규칙/보상/난수/검증/배포/되돌리기 정책 |
| [논문과 출처](./REFERENCES.md) | 원 논문·공식 문서와 적용 가능 범위 |
| [다음 채팅 인수인계](./HANDOFF.md) | AI에게 그대로 전달할 조사 순서와 작업 지침 |
| [맥락 갱신 방식](./AUTOMATION.md) | GitHub Actions 자동화 범위, 한계, 실패 복구 |

## 실제 구현 참고

- 코드: [엔진](../../src/engine.ts), [AI 목록](../../src/ai.ts), [단독 DP](../../src/dp.ts), [Win DP](../../src/win-dp.ts), [Win DP v2](../../src/competitive-v2.ts)
- 연구용: [확률 탐색](../../src/research-guided-mcts.ts), [QR-DQN 파일럿](../../training/qr_dqn_choice.py)
- 원래 연구 문서: [DP](../../training/dp/README.md), [경쟁형 v1](../COMPETITIVE-RESEARCH.md), [경쟁형 v2 및 연구 파일럿](../INTEGRATED-RESEARCH.md)
- 실제 워크플로: [배포](../../.github/workflows/deploy.yml), [리그](../../.github/workflows/integrated-research.yml), [대규모 확증](../../.github/workflows/confirm-v2.yml)
- AI 모델·Effort 배정·사용량 정책(DEVOPS-4): [AI-RESOURCE-POLICY](../operations/AI-RESOURCE-POLICY.md)
- 전략 퍼즐 화면·정답 연출·결과 화면 개편(PUZZLE-UX-2): [PUZZLE-UX-2](../operations/PUZZLE-UX-2.md)
- 자연 보드 생물 3차(NATURE-CREATURES-3): [NATURE-CREATURES-3](../design/NATURE-CREATURES-3.md)
- 자연 보드 실시간 3D 배경(NATURE-WORLD-1): [NATURE-WORLD-1](../design/NATURE-WORLD-1.md)
- 전 화면 디자인 점검·연구실 비교 후보(DESIGN-REVIEW-1): [DESIGN-REVIEW-1](../design/DESIGN-REVIEW-1.md)
- UI 품질 영구 정책·레이아웃 자동 검증(VISUAL-QA-1): [UI-QUALITY-POLICY](../operations/UI-QUALITY-POLICY.md)
- 뽑기 기계 소리(CC0 녹음, 출처·조건·재현·측정, DRAW-SOUND-1): [DRAW-SOUND-1](../operations/DRAW-SOUND-1.md)

## 문서 정확성 규칙

1. **자동 생성 상태**는 코드와 Git 기록에서 읽은 사실만 정리한다. 성능 개선·SOTA는 자동으로 판정하지 않는다.
2. **수동 연구 기록**은 실험의 동일 규칙·상대·시드·예산과 출처 링크를 반드시 남긴다.
3. 아이디어와 실제 구현, 예비 결과와 최종 확증 결과를 명확하게 구분한다.
4. 새 모델 개발/비교 후 ROADMAP, RESULTS, DECISIONS에서 영향을 받은 항목을 갱신한다.
5. 한 채팅의 추정·합의가 자동으로 GitHub에 업로드되지는 않는다. GitHub에 **커밋된 변화**와 주기적으로 확인 가능한 저장소 메타데이터가 자동 동기화 대상이다.
