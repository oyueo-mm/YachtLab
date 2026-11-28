# 새 채팅을 위한 YachtLab 인수인계

> **역사 기록 (2026-11-28, NEXT1-CONTEXT).** 새 세션의 시작 절차는 이제 [CONTEXT.md](../../CONTEXT.md) → [STATUS](./STATUS.md) → [POLICIES](./POLICIES.md) → [LESSONS](./LESSONS.md)와 [작업 상태 기록](./tasks/README.md)이다. 아래 내용은 기능별 인수인계 이력으로 보존한다. "Codex"·"ChatGPT/에이전트" 담당 표기는 과거 역할 분담이며, 현재는 모든 개발을 Claude가 맡는다(D-146).

> **관리자 페이지·사용자 제안(ADMIN-1/FEEDBACK-1, 2026-11-28)** → [ADMIN-FEEDBACK](../admin/ADMIN-FEEDBACK.md), D-107~D-111. 코드: `worker/src/admin/`(roles·store·member·stats·api), `worker/src/feedback/board.ts`, 화면 `src/admin/AdminConsole.tsx`(`#admin`), `src/engagement/`(`#suggestions`·`#mailbox`). 쓰기·게시판·관리자 계정은 모두 꺼진 상태이며 SEC-1 독립 검증 전 쓰기 활성 금지. 알림함 API는 `/api/me/mailbox`(`/api/me/inbox`는 친구 받은함). 후속 작업(D-112~D-116): 관리자 세션에는 실제 Google 재인증이 필요하고, 단일 운영자는 제한 규칙으로만 본인 승인할 수 있으며, `ADMIN_TOKEN`은 읽기 전용 GET 2개로 고정했습니다. LIVE-1은 `AdminExtensionRoute`로 등록하고, 지급액은 `ADMIN_REWARD_POLICY`가 승인돼야 쓸 수 있습니다. 감사 목록: `docs/admin/SEC-1-AUDIT-2-CHECKLIST.md`.

> **오늘의 요트·전략 퍼즐·일일 랭킹(LIVE-1)**은 [DAILY-LIVE-1](./DAILY-LIVE-1.md)에서 시작한다. 운영 비공개(`DAILY=off`), 공개 순서는 D-122. INT-1 통합 검증 항목은 [LIVE-1-HANDOFF-INT-1](./LIVE-1-HANDOFF-INT-1.md).

> **Worker 배포(2026-11-28 이후)**는 [CI-1.2 Worker 자동 배포](../operations/CI-1-2-WORKER-AUTO-DEPLOY.md)와 D-100을 따른다. 일반 변경은 병합만으로 Pages·Worker가 배포되고, 보호 입력·롤백·정지 해제는 수동 워크플로를 쓴다.

> **2026-11-28 제품 통합 출시**는 [RELEASE-2026-11-28](../operations/RELEASE-2026-11-28.md)과 D-099에서 시작한다(통합 범위, 호환성, 배포·롤백 순서, 출시 기록).

> **SOC-1 친구·접속 상태·대전 신청·C3.1 대기실 관전·A6 카운트다운·대표 업적·SEC-1** → [SOC-1](../online/SOC-1-SOCIAL.md) (D-123~D-128, 01 담당 API 계약 포함). 코드: `worker/src/social.ts`·`limits.ts`, `friends-api.ts`, `src/online/room.ts`(members/watch/return), `src/online/match-flow.ts`.
>
> **C3 전역 매칭과 관전**은 [C3 · A6 인수인계](../online/C3-BACKGROUND-MATCH.md)에서 시작한다. 친구 대전 관전 범위는 방장이 정하고, 링크와 공개 목록은 초대 코드가 아닌 관전 ID를 쓴다(D-094·D-095). C3.1 대기실 참가/관전 분리는 요구사항만 기록되어 있다. A6는 App의 `MatchController`와 관전·현황 계약을 사용한다. C0의 Worker 운영 배포 보류를 유지한다.


이 문서는 대화가 바뀌어도 프로젝트를 정확하게 이어가기 위한 **공용 핸드오프 지침**이다.

## 새로운 ChatGPT/에이전트가 해야 할 일

> **계정 탈퇴·친구 관계·세션 보안(C4.2)** → [C4-2-ACCOUNT-SECURITY](../audits/c4-2026-11-28/C4-2-ACCOUNT-SECURITY.md), D-C42-1~4. 코드: `worker/src/friends.ts`(세대 코드·`forget`·`acceptedBy`), `worker/src/account-cleanup.ts`(정리 대기열), `worker/src/account.ts`(세션 정리·상한), `UserStore.deleteAccount`/`alarm`. 테스트: `tests/account-security*.test.ts`.
> **C0 운영 점검(2026-11-27)**은 [검증 보고서](../operations/C0-PRODUCTION-VERIFICATION-2026-11-27.md)를 먼저 확인한다. 마지막 성공 Pages 배포와 기준 main의 제품 코드는 같다. Worker는 현재 운영 버전·Workers Free·유료 결제 비활성·롤백 대상 확인 후 배포 여부를 결정한다. C1 연구와 A1 로컬 개발은 병행할 수 있다.

> **공개 검색·연구 콘텐츠**는 [검색 의도 조사](./SEARCH-INTENT-2026-11-26.md), [SEO 자동화](./SEO-AUTOMATION.md), `scripts/seo/research-content.mjs`에서 시작한다. 공개 한국어·영어 보고서는 동일한 실험 표와 출처를 사용한다.

> **게임 리뷰**는 [제품 복기의 수치 기준과 데이터 경계](./AI-REVIEW.md)에서 시작한다. C2의 모델 선택, 첫 굴림·재굴림 운, 기보 연결 및 A5 계약은 [C2 게임 리뷰](./C2-GAME-REVIEW.md)에 있다.

> **1인 플레이·프로필·컬렉션·시너지·한정판·상점 안내·오디오 믹스(2026-11-27)** → [COLLECTIONS-2026-11-27](./COLLECTIONS-2026-11-27.md), [STREAK-REVIEW-2026-11-27](./STREAK-REVIEW-2026-11-27.md), [오디오 믹스](../audio/MIX.md), D-074~D-078. 코드: 1인 플레이 `src/play/SoloGame.tsx`·`src/solo/`(기록·동기화), 오프라인 장착 `src/play/own-look.ts`, 프로필 `src/shell/ProfileSections.tsx`, 컬렉션 `src/economy/live/collections.ts`, 시너지 `src/play/board-synergy.ts`, 2.5D 효과 `src/dice3d/Dice25Fx.tsx`·`src/play/tray-attach.ts`, 안내 `src/ui/Coach.tsx`, 믹스 `src/sound.ts`(버스·`volumeCurve`)·`src/audio/bgm-render.ts`(`normalize`). **워커 배포 전**에는 1인 기록 계정 보관과 신규 11종 판매가 꺼져 있다(의도된 안전 동작).
>
> **모바일 UX·프로필·친구 추가·가이드(A4, 2026-11-27)** → [A4-MOBILE-PROFILE-FRIENDS](./A4-MOBILE-PROFILE-FRIENDS-2026-11-27.md), [서버 계약 후보](./A4-CONTRACT-CANDIDATES-2026-11-27.md), D-091~D-093. 코드: `src/social/`(친구 요청 공용 버튼 — A3가 재사용), `src/mobile-a4.css`, `src/play/multi-compact.css`, `src/ui/feature-guides.ts`. Worker·경제·카탈로그 변경 없음.
>
> **꾸미기·채팅 연출(A2, 2026-11-27)** → [A2-COSMETICS-CHAT](./A2-COSMETICS-CHAT-2026-11-27.md), [C5 카탈로그 제안](./A2-C5-CATALOG-PROPOSAL-2026-11-27.md), D-085~D-090. 코드: `src/cosmetics-a2.css`, 공용 렌더러 `src/play/ChatMessage.tsx`, 미리보기 `#cosmetics-lab`(`src/lab/CosmeticsLab.tsx`), 채팅 fixture `src/chat/`. 카탈로그 파일·워커·경제는 건드리지 않았다(C5 담당).

> **경기 종료 화면·0점 기록 연출·재대결 전적 조사(A3, 2026-11-27)** → [A3-MATCH-RESULT-2026-11-27](./A3-MATCH-RESULT-2026-11-27.md), D-A3-1·D-A3-2. 코드: `src/match-result/`(게임 화면 미연결), 미리보기 `npx vite` 후 `/YachtLab/match-result-preview.html`, 테스트 `tests/match-result-a3.test.ts`·`npx playwright test -c playwright.preview.config.ts`. 재대결 전적 Hotfix 후보 H-A3-1~3은 §7.
>
> **주사위 물리·보드판 강화 단계·시너지·효과 성능(A1, 2026-11-27)** → [A1-DICE-BOARD-2026-11-27](./A1-DICE-BOARD-2026-11-27.md), D-079~D-083. 코드: 물리 `src/dice3d/physics.ts`(`impulse`), 사전 계산 워커 `src/dice3d/physics-worker.ts`, 적응형 효과 품질 `src/fx-quality.ts`, 이동 `carryPose`(`src/dice3d/table.ts`), 표면음 `SURFACES`(`src/sound.ts`), 보드 장면 `src/play/board-scene.ts`·`BoardFxLayer.tsx`, 시너지 `src/play/board-synergy.ts`, 측정 `scripts/measure-board-fx-perf.mjs`.
>
> **꾸미기 연출·설정·BGM·단축키·규칙/FAQ 페이지 작업이면** [POLISH-2026-11-26](./POLISH-2026-11-26.md)과 D-068~D-073부터: 효과 데이터 `src/dice3d/dice-fx.ts`·`src/board-fx.ts`·`src/emote-fx.ts`(단계 설명은 `src/fx-texts.ts`와 테스트로 동기화), 렌더러 `src/dice3d/fx-canvas.ts`, 이벤트 `src/fx-bus.ts`, 설정 `src/settings.ts`, 공통 UI `src/ui/kit.tsx`, 단축키 `src/ui/shortcuts.tsx`, BGM `src/audio/`. 음원 라이선스는 [audio/LICENSES](../audio/LICENSES.md).
>
> **재화·퀘스트·업적·상점 작업이면 먼저 [실서비스 경제](../economy/LIVE-ECONOMY.md)** — 실제 구현(M3i-W30, 설정 `src/economy/live/config.ts`, 상품 `catalog.ts`, 규칙 `rewards.ts`, 원장 `worker/src/economy.ts`, D-040~D-042). 연구 배경은 [경제 연구](../economy/ECONOMY-RESEARCH.md). 온라인 매칭·관전방·서버 AI는 [MATCHMAKING](../online/MATCHMAKING.md)·[SERVER-AI-MATCH](../online/SERVER-AI-MATCH.md)(D-038·D-039).
>
> **2026-11-25 완성도·콘텐츠·친구 작업 이후라면** [제품 개발 현황](./PRODUCT-2026-11-24.md)의 "2026-11-25" 절, [친구 시스템](../online/FRIENDS.md), [아이템 콘텐츠](../economy/ITEM-CONTENT.md)와 D-045~D-052를 먼저 본다: 빠른 대전 공개 필수·프로필 닉네임(D-045), 방 생명주기·`left` 기권(D-046), 채팅 미전송 근본 원인(D-047), PC 게임 화면(D-048), 라지 스트레이트·결과 소리(D-049), 상점·인벤토리·아이템 200종·미리보기(D-050), 친구·초대(D-051), 착지 뒤 특수 효과음과 Pages 회귀 검증(D-052).
>
> **신규 사용자·모바일 릴리스**는 [제품 개발 현황의 운영 반영 기록](./PRODUCT-2026-11-24.md#2026-11-25-신규-사용자모바일-운영-반영)과 D-052~D-055에서 시작한다. 계정 소유자가 Workers Free와 유료 결제 수단 미등록을 확인했다. 기존 Worker를 배포하고 이전 공개 클라이언트에서 연결을 확인한 뒤 #71을 `main`에 병합했다. 공개 브라우저 검증 기록은 통합 PR에서 확인한다. [통합 PR](https://github.com/oyueo-mm/YachtLab/pull/71)
>
> **게임·온라인·계정(제품) 작업이면 먼저 [제품 개발 현황](./PRODUCT-2026-11-24.md)** — 제품 Phase 번호, 완료/미검증/외부 설정 필요 구분, 배포 기록, 백로그. 설계는 [소셜·계정](../online/SOCIAL-AND-ACCOUNTS.md), 모바일·성능은 [PR A 문서](../ui/PHASE-A-2026-11.md).

> **AI 승률 연구를 이어간다면** [Win DP v5 연구](./V5-APEX-RESEARCH.md)부터: 전 상태 정확 DP Expert PMF 은행(`src/research-v5/`), 정확 2인 종반 솔버, v5-R 확증 결과, 실패한 시도(depth-2·Bayesian), 결정 D-V5-1. 새 후보는 시드 family 9001~(개발)/9501~(확증) 규칙을 따른다.
> **v6 이후:** [V6-APEX-RESEARCH](./V6-APEX-RESEARCH.md) — v6-P(지수효용 정책군 롤아웃)가 확증 9511·재현 9512에서 v5-R과의 직접 대결 50.131%/50.209%로 작지만 유의하게 이겼다. 공통 상대 v2에 대한 이득은 미확정이다. 더 깊은 BR과 잔차·Bayesian 변형은 이득이 없었고, 원인으로 상대 반응을 무시한 낙관 편향(§3.2)이 측정되었다. 다음 연구의 핵심은 **상대 반응 모델**이다. 실행 최적화 산출물(WASM/Rust 생성기, 단일 복사 로더, Float32/INT16)은 바로 재사용 가능. 시드: 개발 9011~9049, 확증 9511/9512는 사용 완료 → 다음 확증은 9521~.
> **AI 연구 상태(2026-11-26): 잠정 종료(D-V7-6).** 매우 어려움은 v4-D 유지, v5-R·I2RO1 교체 보류. 최종 결과와 재개 지점은 [V7-APEX-RESEARCH §9–11](./V7-APEX-RESEARCH.md)와 [V7-PRODUCT-HANDOFF](./V7-PRODUCT-HANDOFF.md)(보류 상태로 보존).
> **v7 이후:** [V7-APEX-RESEARCH](./V7-APEX-RESEARCH.md) — 상대 1턴 반응을 정지가치에 넣은 v7-I1RO(판단 2 ms)가 v6-P와의 직접 대결에서 9531 50.091%(Holm 보정 후 α=0.01 미달), 독립 재현 9541 50.136%(유의). 정확 결정 손실(regret) 벤치마크로 후보를 고른다. 시드: 개발 9101~9108, 확증 9531/9541 사용 완료, 추가 확증 9551~9553 실행 중(사전 등록 §7) → 다음 확증은 9561~(9521~9530은 Codex용). v7.1 진행: I2 계열(두 수 반응)이 정확 regret을 크게 줄임, 학습 잔차는 외삽 실패, 서버 측정은 §8.6.
> **제품 통합(Codex):** [V6-INTEGRATION-HANDOFF](./V6-INTEGRATION-HANDOFF.md) — v5-R(제품용 경량 후보) 호출법, WASM 은행 생성기(`buildBankWasm`·`bankFromWasm`), Float32/INT16 `YPB1` 은행 형식(`bank-codec.ts`), 분석 API v6 사용법과 표시 규칙, 통합 전 점검 목록. 기본 AI·난이도는 바꾸지 않는다.

1. 우선 [맥락 허브](./README.md), [자동 생성 현재 상태](./_generated/CURRENT_STATE.md), [검증 결과](./RESULTS.md), [연구 로드맵](./ROADMAP.md), [전체 기법 도감](./TECHNIQUES.md)을 읽는다.
2. 작업이 특정 AI와 관계된다면 **현재 GitHub main의 실제 코드**(src/ai.ts, src/engine.ts, src/dp.ts, src/win-dp.ts, src/competitive-v2.ts)를 확인한다. 문서만 보고 현재 구현을 추측하지 않는다.
3. 이전 대화에서 유래한 정보는 최신 GitHub 상태와 충돌할 수 있다. 충돌 시 **현재 코드 및 실험 아티팩트**가 우선하며, 불일치를 기록한다.
4. 요청이 개발·배포를 포함할 경우 보존할 모델·원본 테이블을 먼저 확인한다. 별도 브랜치/PR→테스트→배포로 진행하고 실패하면 main을 바꾸지 않는다.
5. 새 알고리즘은 처음부터 **가설/구현/학습/평가/확증/배포** 상태를 구분한다.
6. 성능 보고에서 승리 점수율(무승부 0.5), 평균 총점, 상대 AI, 게임 수, 시드 묶음, 95% CI, 추론 시간을 구분한다.
7. 사용자는 연구 후보 여러 개를 **가능하면 한 번에 구현·실험·검증**하는 진행 방식을 선호한다. 불필요하게 여러 번의 지시를 요구하지 않는다. 다만 실제 한계나 성능 미확인 상태는 솔직하게 표기한다.
8. 작업이 끝나면 변경된 구현·검증·실험·실패·다음 작업을 각각 문서에 남긴다. 다음 대화에서 같은 질문을 반복하지 않도록 해 주는 것이 이 허브의 목적이다.

## 복사 가능한 짧은 시작 요청

> GitHub oyueo-mm/YachtLab의 CONTEXT.md와 docs/context/README.md, _generated/CURRENT_STATE.md, RESULTS.md, ROADMAP.md, TECHNIQUES.md를 읽고 **실제 현재 코드와 대조**해 맥락을 파악해 줘. 이전의 미완료 연구와 실험·근거·배포 상태를 구분하고, 이번 요청을 한 번의 작업으로 처리해 줘. 결과는 GitHub에 문서화해 줘.

## 주의

- 이 맥락 허브는 대화의 모든 원문을 자동 수집하지 않는다. GitHub에 없는 대화만의 새로운 결정을 다음 채팅으로 전달하려면, 해당 작업 중 이 문서를 갱신하도록 명시하거나 ChatGPT의 GitHub 연결로 수정해야 한다.
- 아직 테스트되지 않은 모델을 기존 Win DP v2 또는 DP Expert보다 강하다고 소개하지 않는다.
- 모델의 계산 속도/예산과 확률적 시드 접근 공정성을 모든 비교에서 점검한다.

## 게임 리뷰 제품 화면

사용자에게 표시되는 명칭은 게임 리뷰다. 기존 기보·회원 리뷰 API를 읽고, 새 분석은 버전을 구분한 캐시에 저장한다. A5는 `useReviewAnalysis`의 상태와 `yachtlab-review-a5-v1` 결과를 사용한다. [게임 리뷰](./AI-REVIEW.md)

## 제품 업데이트 인수인계

게임 리뷰, 경기 종료 결과, 보드 표면, 소재음, v5-R 시험판, 확장 분석의 코드·검증은 [제품 개발 현황](./PRODUCT-2026-11-24.md#게임-리뷰경기-결과보드사운드-제품-업데이트)과 [v5-R 제품 검증](./V5-R-PRODUCT.md)을 참고한다. 매우 어려움의 기본 v4-D와 다섯 난이도를 유지하고, 신청한 탭에서만 v5-R 단일 WASM 은행을 실행한다. 제품 실기기 검증과 Claude의 v7 이후 연구는 독립적으로 진행한다.

공개 배포 상태와 테스트 집계는 [2026-11-25 운영 검증](./PRODUCT-2026-11-24.md#2026-11-25-운영-검증)을 본다.

## 최초 방문과 메뉴 인수인계

[2026-11-26 최초 방문과 내비게이션](./PRODUCT-2026-11-24.md#2026-11-26-최초-방문과-내비게이션)과 D-059를 참고한다. `src/play/Tutorial.tsx`는 대전용 렌더러에 정해진 결과를 전달한다. 일반 메뉴에서는 첫 방문 튜토리얼을 다시 실행할 수 없고 `#practice`에서 별도 연습 차례를 시작할 수 있다(2026-11-27부터 오프라인 메뉴 버튼 대신 규칙 페이지·FAQ의 "튜토리얼 다시 하기"가 연결). 셸 메뉴와 계정 접근은 `src/shell/Chrome.tsx`에 있다.


## 온라인 요트다이스 브랜드·경제 출시

[제품 업데이트](./ONLINE-YACHT-PRODUCT.md)에서 릴리스 순서, 검증 현황, SEO 등록 절차를 확인한다. [뽑기 경제](../economy/ONLINE-YACHT-DRAW.md)에서 7,776개 전수 확률, 서버 계정 원장, 시즌 기간, 시뮬레이션과 롤백을 확인한다. 매우 어려움 기본은 v4-D, 시험 경로는 v5-R이다.
