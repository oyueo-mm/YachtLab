# 현재 운영 상태와 진행 중인 작업 (STATUS)

> **현재 사실만** 적는 문서다. 지난 상태는 지우고 git 이력에 맡긴다. 기준 시각과 근거 링크를 함께 적는다.
> 작업별 세부 상태(브랜치·HEAD·테스트·다음 단계)는 [작업 상태 기록](./tasks/README.md)이 원본이다. 여기에는 요약만 둔다.
> 확정 정책은 [POLICIES](./POLICIES.md), 반복 실패와 재발 방지는 [LESSONS](./LESSONS.md).

기준: **2026-11-28 21:10 UTC** (NEXT1-CONTEXT가 GitHub API와 저장소로 확인)

## 1. 운영 중인 제품

| 항목 | 상태 | 근거 |
|---|---|---|
| main | `624f743` (#158 썸네일·업데이트 알림, #154 매칭 팝업 병합) | [커밋](https://github.com/oyueo-mm/YachtLab/commit/624f743) |
| Pages | `369ba5a`까지 배포 성공. `865e281`의 main 파이프라인은 확인 시점에 실행 중 | [run 46188442861](https://github.com/oyueo-mm/YachtLab/actions/runs/46188442861) · [run 46189710822](https://github.com/oyueo-mm/YachtLab/actions/runs/46189710822) |
| Worker | INT-1 출시본. 배포 `a466a37a-c7d5-4438-af9c-e82c33049750`, 버전 `f61d242a-7878-4956-89b2-65a906862445` 100% (출시 전 버전 `692e00a4`는 v5·v6 DO 마이그레이션 때문에 롤백 대상이 될 수 없을 수 있음) | [INT-1 출시 계획](../operations/INT-1-RELEASE-PLAN.md) · D-145 |
| Worker 자동 배포 | **잠김.** INT-1 수동 배포가 "일치하지 않음"으로 끝나 실패 잠금(D-102)이 걸려 있다. 다음 OWNER 승인 수동 배포가 성공하면 풀린다. 같은 커밋 `303ced3`은 다시 배포하지 않는다 | D-145 · [CI-1.2](../operations/CI-1-2-WORKER-AUTO-DEPLOY.md) |
| 공개 사이트 검증 | 2인 브라우저 실서비스 검사 통과(20:45 UTC) | [run 46187297499](https://github.com/oyueo-mm/YachtLab/actions/runs/46187297499) |
| 요금제 | Workers Free, 유료 결제 꺼짐(OWNER 확인 2026-11-28 19:19 UTC) | [INT-1-WORKERS-FREE](../operations/INT-1-WORKERS-FREE.md) |

### 기능 플래그 (`worker/wrangler.toml` `[vars]`, main 기준)

- **켜짐:** `ECONOMY`, `DICE_DRAW` (Google 로그인·경제·뽑기 운영 중)
- **꺼짐:** `DAILY`, `SOCIAL_V2`, `ADMIN_WRITES`, `FEEDBACK_BOARD`, `MAILBOX`, `NOTICES`, 재방문 보상(`RETENTION` 미설정 = 꺼짐)
- `ADMIN_APPROVAL = "two-person"`, 관리자 계정(`ADMIN_ACCOUNTS`) 미등록 → 관리자 기능 비활성
- 정책 승인 기록: [`policy-approvals.json`](../operations/policy-approvals.json) — `economy` 승인, `grants`·`retention`·`daily`는 `inert`(지급 불가 상태로만 승인)

운영 값이 의심되면 문서보다 `verify-worker-production-read.yml`(읽기 전용)의 결과를 우선한다.

## 2. 진행 중인 개발 사이클: NEXT-1 (2026-11-28 시작)

OWNER 계획 "NEXT-1 — 제품 개선·게스트 경제·신규 기능 활성화·개발 자동화"(Phase 1~4)를 총괄 Claude가 트랙별 스레드로 나눠 실행한다. 원문은 비공개 프로젝트 채팅에 있고, 저장소에는 요약과 결과만 남긴다.

| 트랙 | 범위 | 작업 상태 기록 |
|---|---|---|
| DRAW · ITEM · THUMB · INV · PREVIEW · MATCH · REVIEW · UI | Phase 1 제품 UX (P0: 이모티콘 썸네일, 업데이트 알림 레이아웃, 매칭 팝업 넘침) | `tasks/NEXT1-<트랙>.json` |
| GUEST-R · GUEST-I | Phase 2 게스트 경제 연구·게스트 지갑 (승인 전 실제 재화 지급 없음) | 〃 |
| SEC · ACT | Phase 3 잔여 보안(RA-SO-1~4, RA-ADM-1~3, RA-DE-1, ADM-2, INT-6)·기능 활성화 | 〃 |
| CONTEXT · DEVOPS | Phase 4 맥락 문서·배포/운영 자동화 (BRIDGE = ChatGPT–Claude 자동 연동은 범위에서 제외, D-221) | 〃 |

트랙 목록은 계획 §5 기준이며 총괄이 다시 묶을 수 있다. 실제 진행 상태는 `node scripts/context/task-state.mjs remote`(모든 원격 브랜치의 기록 대조)로 확인한다.

## 3. 열린 PR


- #155 맥락 문서 재정비(NEXT1-CONTEXT)
- 오래된 초안: #113 경제 v2 감사(과거 Codex 작업), #126 C4.3 법적 정책 페이지(공개 보류), #133 맥락 동기화 봇 — NEXT-1에서 재사용 여부를 해당 트랙이 판단

## 4. 차단 항목과 OWNER 결정 대기

| 항목 | 필요한 것 | 근거 |
|---|---|---|
| Worker 자동 배포 잠금 해제 | 다음 수동 배포(새 커밋)의 `worker-production-approval` 승인 클릭 | D-145 |
| SEC-1 재감사 원본(RA-*) | 비공개 원본 미확보. 요약과 코드로 재현 가능한 것만 처리, 미확보 항목은 "검증됨"으로 표시하지 않는다 | [LESSONS L-05](./LESSONS.md#l-05-읽지-못한-보안-보고서를-검증된-것으로-취급) |
| C5-CORE 실제 지급 | **OWNER 승인됨(2026-11-28 21:07 UTC, D-149).** 검증 → 정책 승인 기록 갱신 → `RETENTION` 활성화. 남는 것은 시스템상 수동 배포 승인 클릭뿐 | D-149 · D-143 |
| 아이템 등급 재조정 | **OWNER 승인됨(2026-11-28 21:14 UTC, A안 32종).** 가격·강화 비용 조정은 파생 변경으로 위임, 소유권·강화 단계 유지, 추가 차감·환급 없음, 뽑기 확률·비용 유지. ITEM 트랙 진행 | D-220 |
| 오프라인·게스트 재화 발행(새 발행 구조) | 연구·설계·격리 검증은 자율. 운영 적용은 "재화 발행 구조의 근본 변경"이면 검증 결과와 함께 OWNER 결정 요청 | D-220 |
| 관리자 기능 | 실제 Google 재인증 검증, 단일 운영자 설정 | D-112 |
| 개인정보 처리방침·보존 기간 | OWNER 승인 | D-113 · #126 |
| 미확정 법률 검토 항목: 접속 로그 3개월 보존 | 적용 여부 미확인(통신비밀보호법 제15조의2·시행령 제41조). 확인은 제품 개발과 별도로 진행하고, 확인 전에는 장기 IP 수집 기능을 만들지 않는다. NEXT-1 작업을 막지 않는다 | D-234 |
