# CI-1.2 Worker 자동 배포 (2026-11-28)

> **SEC-1 후속(D-102):** 실패 잠금 판정은 [`worker-release-lock.mjs`](../../scripts/ci/worker-release-lock.mjs)로 강화됐고(전체 이력·재실행·배포 중 취소), 빌드는 자격 증명 없는 `prepare` 작업에서만 한다. 아래 표의 해당 행보다 [SEC-1 CI 후속](./SEC-1-CI-FOLLOWUP.md)이 우선한다.

> **D-143(보호 입력 축소):** 허용 목록의 기능 플래그·한도 값 변경과, 지급·가격 구현 파일 밖의 코드는 자동 경로로 배포한다. 수동 승인은 `wrangler.toml`의 `[vars]` 밖 변경(바인딩·DO 마이그레이션 등), 허용 목록 밖·삭제·보안 변수, 관리자 역할·권한, 지급·가격 구현 파일, 정책 승인 기록에 남는다.

결정 D-100 · D-143 · 코드 [`deploy-online-worker-auto.yml`](../../.github/workflows/deploy-online-worker-auto.yml), [`auto-deploy-online-worker.mjs`](../../scripts/ci/auto-deploy-online-worker.mjs), [`worker-release-plan.mjs`](../../scripts/ci/worker-release-plan.mjs) · 테스트 `tests/ci-worker-release.test.ts`

> 같은 이름의 연구 워크플로 정리(CI-1.2, `workflow_dispatch` 전용)와는 별개다. 이 문서는 Worker 배포만 다룬다.

## 1. 일반 제품 업데이트의 흐름

개발 → PR → 필수 `ci-result` → main 병합 → `Test and deploy YachtLab`(테스트·Pages 배포) → **자동 Worker 배포**(Worker 입력이 바뀐 경우만). 운영자 승인·변수 변경이 필요 없다.

| 단계 | 내용 |
|---|---|
| 시작 조건 | `Test and deploy YachtLab`이 **main push**에서 성공(`workflow_run`). PR·예약 실행·실패·취소 실행에서는 시작하지 않는다 |
| 비상 정지 | `WORKER_PRODUCTION_DEPLOY_ENABLED`가 `true`가 아니면 건너뜀(자동). 수동 워크플로도 같은 값으로 막힌다 |
| 번들 검증 | 자격 증명 없이 `wrangler deploy --dry-run` |
| 정지 규칙 | 자동·수동 배포 실행 중 가장 최근 **실패** 이후에 **수동 배포 성공**이 없으면 **정지**. 성공한 자동 실행(비상 정지·변경 없음·main 이동으로 건너뛴 실행 포함)은 잠금을 풀지 않는다 |
| 기준점 | Cloudflare 100% 활성 버전의 주석 `git:<sha> actions:<run>/<attempt>`(이 파이프라인의 배포 기록). 주석이 없으면(대시보드 배포·롤백) **정지** |
| 변경 판정 | 활성 배포 커밋 → 이번 커밋 diff ∩ Worker 입력. Worker 입력 = `worker/src/index.ts`의 esbuild 번들 입력(타입 전용 import 제외) + `worker/wrangler.toml`·`worker/tsconfig.json`(번들에 npm 패키지가 생기면 `package*.json`도). 없음 → **건너뜀** |
| 보호 입력 (D-143) | `worker/wrangler.toml`의 `[vars]` 밖 변경(바인딩·DO 마이그레이션·호환 날짜·관측 설정·새 리소스), 허용 목록(`AUTO_VARS`) 밖 변수·범위 밖 값·변수 삭제(`--keep-vars`), 보안 변수·데이터 삭제 스위치, 엄격하게 읽을 수 없는 설정, `worker/src/admin/roles.ts`, 지급·가격 구현 파일(`worker/src/{economy,grants,retention}.ts`, `src/economy/live/{config,rewards,draw,catalog}.ts`, `src/economy/retention/policy.ts`, `worker/src/admin/grant-port.ts`, `src/daily/contract.ts`), `docs/operations/policy-approvals.json`, 그 밖의 Worker 소스에서 보안 변수·데이터 삭제 스위치·지급 스위치를 읽거나 지급 엔진을 연결하는 줄(`RewardGrants`·`RetentionStore`·`EconomyStore` 생성, `APPROVED_SOURCES`·`APPROVED_POLICY`·`GRANT_SOURCES`, `rewardsOn:`)의 추가·삭제·수정(`guardedLine`, RA-SO-4) → **정지**, 수동 배포. 허용 목록의 플래그·한도 값 변경과 그 밖의 코드는 **자동**(Summary에 바뀐 변수 이름 기록) |
| 추가형 DO 변경 (D-144) | 새 SQLite 클래스와 그 클래스의 새 바인딩만 추가된 경우(기존 표는 그대로, 새 마이그레이션은 맨 뒤) → **자동**. Summary에 롤백 하한(이 배포 이전으로는 롤백 불가)을 기록한다. 삭제·이름 변경·이전·KV 클래스·기존 표 수정은 **수동** |
| 정책 승인 (D-143) | `prepare`가 만든 경제·보상 정책 지문과 지급·관리자 스위치 값이 [`policy-approvals.json`](./policy-approvals.json)에 승인으로 기록돼 있어야 한다. 아니면 **정지**, 수동 배포(소유자 승인). 이미 기록된 상태는 다시 묻지 않는다. Summary에 승인 근거가 남는다 |
| 순서 | main이 이미 다음 커밋이면 건너뜀(다음 실행이 배포). 운영 Pages `version.json`이 이 커밋이 될 때까지 최대 10분 대기(Pages 먼저) |
| 배포 | 기존 `deploy-online-worker.mjs` 재사용: 쓰기 직전 활성 버전·Pages 빌드·main tip 재확인, 배포 ID·새 UUID·롤백 버전을 Summary에 기록, 공개 헬스·기능·로그인 점검 |
| 동시성 | 수동·자동 공통 그룹 `yachtlab-online-worker-deploy`, 진행 중 취소 없음 |
| 실패 | 재시도하지 않는다. 실패 실행이 남아 이후 자동 배포를 정지시킨다. 원인 확인 뒤 수동 워크플로로 한 번 배포하면 재개된다 |

UI·문서만 바뀐 커밋은 Cloudflare에 쓰지 않는다(읽기 1회 후 "No Worker input changed"). 중간 커밋이 취소·건너뜀이어도 다음 성공 실행이 활성 배포 커밋 기준으로 누적 변경을 배포한다.

## 2. 수동 경로 = 고위험 배포 (별도 운영자 승인 유지)

[`deploy-online-worker.yml`](https://github.com/oyueo-mm/YachtLab/actions/workflows/deploy-online-worker.yml) — 보호 입력 변경(시크릿·보안 변수, 관리자 권한, 비가역 DO 변경, 자동 판정이 안 되는 설정 줄, D-143·D-219), 배포 보호 장치 자체(`RELEASE_CONTROLS`)의 변경, 롤백 뒤 첫 배포, 자동 정지 해제. 입력은 모두 선택이다. `free_plan_confirmed`는 기계 확인(`WORKER_BILLING_CHECK=on`)이 없고 마지막 OWNER 확인이 30일을 넘었을 때만 필요하다(D-219). `reviewed_sha`를 비우면 실행한 커밋을 쓰고, `pages_build`·`active_worker_version`은 비우면 자동 수집한다(D-219). 검토한 커밋은 main에 포함되면 된다.

`verify`(자격 증명 없음) → **`approve`**(Environment `worker-production-approval`, Required reviewers, 시크릿 없음) → `deploy`(`worker-production`, 전용 토큰). `approve`는 자기 Environment에 리뷰어 규칙이 실제로 있는지 API로 확인하고 없으면 실패한다(삭제된 Environment를 GitHub가 무보호로 다시 만드는 경우 차단). 자동 경로는 이 Environment를 쓰지 않는다.

## 3. 별도 승인으로 남는 것 (D-219 → D-306)

- **수동 배포 승인:** 배포 신뢰 경계(`RELEASE_CONTROLS`) 변경, 관리자 권한 코드(`admin/roles.ts`), 로그인·관리자 재인증 코드(`oidc.ts`·`accounts-api.ts`·`admin/api.ts`·`admin/store.ts`, `account.ts`, `index.ts`의 `release-guard:auth` 블록과 인증 식별자 줄, D-307), 함수에 지급 로직이 있는 파일(`live/rewards.ts`·`retention/policy.ts`·`economy.ts`·`grants.ts`·`retention.ts`·`grant-port.ts`·`guest-wallet.ts`·`offline-play.ts`, D-300), 시크릿·보안 변수, 비가역 데이터 변경(DO 삭제·이름 변경·이전, 삭제 스위치 변수, 파괴형 저장소 줄 D-301), 장애 복구(자동 롤백 뒤, 증명되지 않는 잠금), 자동 판정이 안 되는 설정.
- **정책 승인(배포와 별개, 정책마다 한 번):** 승인 증거가 없는 새 지급 정책 지문(rewards·draw·grants·retention·daily가 지급 가능한 상태일 때)과 지급 스위치 값. `Policy approval` 워크플로 또는 그 정책이 든 수동 배포 승인으로 한다(부록).
- **자동(클릭 없음):** 일반 Worker 코드, **지문이 완전히 덮는 지급 데이터 모듈(D-300: `live/offline.ts`·`daily/contract.ts`)**, 가격·카탈로그·등급·강화 비용, 승인된 정책, 기능 활성화 플래그, 추가형 DO 클래스(D-144)와 추가형 스키마(D-301), 시크릿이 아닌 평범한 값의 변수.
- **저장소 밖:** 유료 서비스·결제 설정. main 보호·필수 `ci-result`, `worker-production` Environment의 main 전용 배포 규칙과 전용 API 토큰은 그대로다.

## 4. 운영자 1회 설정

1. [Environments → worker-production](https://github.com/oyueo-mm/YachtLab/settings/environments) → **Deployment protection rules**에서 **Required reviewers** 체크 해제 → **Save protection rules**. **Deployment branches and tags**의 `main` 규칙과 Environment secrets(`WORKER_PRODUCTION_API_TOKEN`, `WORKER_PRODUCTION_ACCOUNT_ID`)는 그대로 둔다.
2. 같은 화면 **Environment variables** → `WORKER_PRODUCTION_DEPLOY_ENABLED` = `true`. 이제 상시 값이며, 비상시에만 `false`로 바꾼다.

3. (수동 배포 전에) [New environment](https://github.com/oyueo-mm/YachtLab/settings/environments/new) → 이름 `worker-production-approval` → **Required reviewers**에 운영자 지정 → **Deployment branches and tags: Selected → main** → Save. 시크릿·변수는 넣지 않는다. 설정 전에는 수동 배포가 `approve`에서 실패한다(안전한 기본값).

1·2는 2026-11-28 완료. 이 PR의 병합 커밋은 Worker 입력을 바꾸지 않으므로 첫 자동 실행은 Cloudflare를 읽기만 하고 "건너뜀"으로 끝난다(경로 전체의 실제 점검).

## 5. 비상 정지·해제

- 정지: `WORKER_PRODUCTION_DEPLOY_ENABLED=false` → 자동은 건너뜀, 수동은 실패. 건너뛴 자동 실행은 기존 실패 잠금을 풀지 않는다.
- 자동 롤백(D-304): 배포 직후 건강 점검이 30초 간격 3회 실패하면 그 실행이 직전 버전으로 되돌린다(마이그레이션 없는 배포만). 끄기: 저장소 변수 `WORKER_AUTO_ROLLBACK=off`. 그 밖의 롤백은 Cloudflare Deployments에서 수동으로 한다. 롤백 배포에는 파이프라인 주석이 없어 자동 배포가 스스로 정지한다. 원인을 확인하고 수정 커밋을 수동 워크플로로 배포하면 재개.
- 자동 실행 실패 후: Summary, 산출물 `worker-release-record`(결과 `outcome`), Cloudflare Deployments를 확인한다. 실패한 실행 자신의 배포가 활성이고 공개 점검이 통과하면 다음 자동 실행이 대조 복구한다(D-215). 활성 배포가 실패 실행보다 먼저 만들어졌으면(운영 변경 없음) 증거에서 뺀다(D-303). 그 밖에는 수동 워크플로로 1회 배포한다(성공하면 자동 재개). 이미 활성인 커밋은 다시 쓰지 않고 확인만 한다(D-216).

## 부록: 정책 승인 기록 갱신 (D-143 → D-219)

1. 소유자가 새 지급액·확률·한도나 지급 스위치(`RETENTION`·`ADMIN_WRITES`·`MAILBOX`·`ADMIN_REWARD_POLICY`·`GUEST_WALLET`·`OFFLINE_REWARDS` 등)를 채택한다. 상점 가격·등급 가격·강화 비용·슬롯(`catalog`)은 기록만 하고 승인 대상이 아니다.
2. 같은 PR에서 `node scripts/ci/policy-gate.mjs`로 지문을 확인하고, [`policy-approvals.json`](./policy-approvals.json)에 항목을 추가한다. Claude가 쓰는 항목은 `status: "proposed"`, `by: "claude"`, `ref`: 채택 근거다. 기존 항목은 지우지 않는다.
3. 그 항목이 효력을 가지려면 OWNER 승인 증거가 하나 필요하다(D-219).
   - **한 번 승인:** Actions의 `Policy approval`을 main에서 실행한다(입력 `<그룹>:<지문>` 또는 `var:<이름>=<값>`). `check` 작업이 지문이 지금 main의 정책인지와 그 의미를 Summary에 보여 준다. OWNER가 `policy-approval` Environment 승인을 누르면, 그 실행 ID를 항목의 `approval.run`에 적는다. 이후 자동 배포가 그대로 진행한다.
   - **또는** 그 정책이 들어간 수동 배포를 OWNER가 승인한다. 다음부터는 그 배포의 원장에 있던 항목으로 인정된다.
4. 증거가 없으면 자동 배포는 "not approved by the owner"로 쓰기 전에 멈춘다. 지급할 수 없는 스위치 상태의 그룹은 항목이 필요 없다.
5. 지문이 기록과 다르면 단위 테스트 `policy gate (D-143)`이 실패한다.

## 부록: 배포 대기열과 실패 분류 (D-219)

- 수동 배포는 검토한 커밋이 main에 포함되면 된다. 승인 대기 중에 다른 PR이 병합돼도 실패하지 않는다. 같은 동시성 그룹에서 기다리던 자동 실행이 뒤의 커밋을 이어서 배포한다.
- Pages 빌드와 활성 Worker 버전 입력은 비워 두면 자동으로 수집한다. 넣으면 정확히 일치해야 한다.
- 배포 단계가 쓰기 전에 멈추면 `Stopped before any write` 단계가 성공으로 남는다. 이런 실행은 잠금 증거가 아니므로 다음 배포가 그대로 진행한다. 쓰기 중 실패나 쓰기 후 검증 실패는 기존처럼 잠그고 대조 복구(D-215)만 허용한다.

## 부록: 배포 기록 주석과 "반영됐지만 실패"한 배포 (D-145)

- 배포 주석은 `git:<커밋 앞 16자리> r:<run>/<attempt>`다. Cloudflare는 `workers/message`를 약 50자로 자른다. 예전 66자 형식과 그 잘린 형태도 읽는다.
- 배포 단계가 실패했는데 Cloudflare에는 반영된 경우(예: INT-1 run 46181152673)에는 다음 순서를 따른다.
  1. 읽기 전용 점검(`verify-worker-production-read.yml`)으로 활성 배포 ID·버전·주석·롤백 대상을 대조한다.
  2. 같은 커밋을 다시 배포하지 않는다.
  3. 자동 배포는 잠긴 채로 둔다.
  4. 다음 수동 배포(새 커밋)가 성공하면 잠금이 풀린다.


## 부록: 대조 복구·중복 배포 거부·게이트 묶기·운영 점검 (D-215~D-218)

- **대조 복구(D-215):** 자동 실행의 `Check the release lock` 단계가 잠금을 계산한다. 증거가 실행 하나뿐이고, 활성 100% 배포가 그 실행의 완전한 주석(`r:<그 run>/1`)을 달고 있고, 공개 점검이 지금 통과하면, 그 실행은 "반영됐지만 확인 실패"로 처리한다. Summary에 근거가 남는다. 이 단계에서 멈춘 실행은 아무것도 쓰지 않았으므로 새 증거가 아니다.
- **중복 배포 거부(D-216):** 활성 배포가 이미 검토한 커밋이면 배포 단계는 쓰지 않고 `already-live`로 끝낸다. 결과는 `worker-release-record` 산출물로 남는다.
- **게이트 묶기(D-217):** 승인 기록과 배포 게이트 파일(`RELEASE_CONTROLS`)이 마지막 OWNER 승인 수동 배포 커밋과 다르면, 자동 배포는 정지한다. 수동 실행 verify Summary의 "What this approval covers"에서 승인 기록 diff, 정책 검사, 바뀐 게이트, guarded 입력, 잠금, Pages를 확인한 뒤 승인한다. 이 요약을 만들지 못해 verify가 실패하면, 재실행하지 말고 나중에 새로 실행(dispatch)한다. 승인 기록 diff는 200줄까지만 보인다. 더 길면 적힌 커밋 범위로 확인한다.
- **운영 점검(D-218):** `YachtLab operations status (read only)`가 6시간마다(및 수동으로) 공개 상태를 Summary에 남긴다. 확인하지 못하는 항목과 필요한 권한도 Summary 끝에 적힌다.

## 부록: OWNER 클릭 없는 운영 배포 (DEVOPS-2, D-300~D-306)

| 요구 | 구현 |
|---|---|
| 지급 코드 포함 Worker 코드 자동 | D-300 `PAYOUT_CODE`(지문이 완전히 덮는 데이터 모듈 2개): 정책 지문·스위치 승인 증거 + 보호 줄 불변 + CI·독립 검증. 함수에 지급 로직이 있는 8개 파일은 수동 |
| 안전한 DB 구조 추가 확대 | D-144(새 SQLite 클래스) + D-301(추가형 SQL 자동, 파괴형 줄 수동) |
| 배포 전 실패와 운영 변경 후 실패 구분 | D-219 "Stopped before any write" + 기록 `outcome`(`refused`·`not-written`·`write-uncertain`·`released-checks-failed`·`released-wrangler-error`·`rolled-back` 등) |
| 일시 오류 제한 재시도 | D-302 읽기 3회, 미반영 증명된 쓰기 3회(마이그레이션 없을 때). 재실행은 금지 유지 |
| 잠금 자동 진단·복구 | D-215 대조 + D-303 진단(활성 배포가 실패 실행보다 먼저 생성) |
| Pages·Worker 버전 차 최소화 | Pages 직후 자동 Worker 배포, 수동 사유 축소, 대기열(D-219) |
| 배포 후 실서비스 검사 | D-305 `online-live-check.yml` `workflow_run`(기록이 `released`일 때) |
| 장애 시 자동 롤백 | D-304 |
| 유지 | main 보호·`ci-result`, 독립 검증, 자격 증명 없는 빌드, 비상 정지, 승인된 코드로 RELEASE_CONTROLS 검사, Workers Free |
