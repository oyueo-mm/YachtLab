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

[`deploy-online-worker.yml`](https://github.com/oyueo-mm/YachtLab/actions/workflows/deploy-online-worker.yml) — 보호 입력 변경(DO 마이그레이션·바인딩·보안 변수·관리자 권한, D-143), 롤백 뒤 첫 배포, 자동 정지 해제, 그 밖의 운영자 배포. 입력(`free_plan_confirmed`, `reviewed_sha`, `pages_build`, `active_worker_version`)과 검증은 그대로다.

`verify`(자격 증명 없음) → **`approve`**(Environment `worker-production-approval`, Required reviewers, 시크릿 없음) → `deploy`(`worker-production`, 전용 토큰). `approve`는 자기 Environment에 리뷰어 규칙이 실제로 있는지 API로 확인하고 없으면 실패한다(삭제된 Environment를 GitHub가 무보호로 다시 만드는 경우 차단). 자동 경로는 이 Environment를 쓰지 않는다.

## 3. 별도 승인으로 남는 것

DB(Durable Object) 마이그레이션·바인딩·보안 변수·관리자 권한 변경(보호 입력 → 수동), 대량 데이터 삭제(`FRIEND_RESIDUE_CLEANUP` 등, 삭제 스위치 변수 → 수동), 경제 정책·지급액의 중대한 변경(배포는 자동, **PR 병합 전 소유자 승인**), 유료 서비스·결제 설정, 실제 롤백(Cloudflare Deployments). main 보호·필수 `ci-result`, `worker-production` Environment의 main 전용 배포 규칙과 전용 API 토큰은 그대로다.

## 4. 운영자 1회 설정

1. [Environments → worker-production](https://github.com/oyueo-mm/YachtLab/settings/environments) → **Deployment protection rules**에서 **Required reviewers** 체크 해제 → **Save protection rules**. **Deployment branches and tags**의 `main` 규칙과 Environment secrets(`WORKER_PRODUCTION_API_TOKEN`, `WORKER_PRODUCTION_ACCOUNT_ID`)는 그대로 둔다.
2. 같은 화면 **Environment variables** → `WORKER_PRODUCTION_DEPLOY_ENABLED` = `true`. 이제 상시 값이며, 비상시에만 `false`로 바꾼다.

3. (수동 배포 전에) [New environment](https://github.com/oyueo-mm/YachtLab/settings/environments/new) → 이름 `worker-production-approval` → **Required reviewers**에 운영자 지정 → **Deployment branches and tags: Selected → main** → Save. 시크릿·변수는 넣지 않는다. 설정 전에는 수동 배포가 `approve`에서 실패한다(안전한 기본값).

1·2는 2026-11-28 완료. 이 PR의 병합 커밋은 Worker 입력을 바꾸지 않으므로 첫 자동 실행은 Cloudflare를 읽기만 하고 "건너뜀"으로 끝난다(경로 전체의 실제 점검).

## 5. 비상 정지·해제

- 정지: `WORKER_PRODUCTION_DEPLOY_ENABLED=false` → 자동은 건너뜀, 수동은 실패. 건너뛴 자동 실행은 기존 실패 잠금을 풀지 않는다.
- 롤백(별도 승인): Cloudflare Deployments에서 직전 버전 Rollback. 롤백 배포에는 파이프라인 주석이 없어 자동 배포가 스스로 정지한다. 수정 커밋을 수동 워크플로로 배포하면 재개.
- 자동 실행 실패 후: Summary, 산출물 `worker-release-record`(결과 `outcome`), Cloudflare Deployments를 확인한다. 실패한 실행 자신의 배포가 활성이고 공개 점검이 통과하면 다음 자동 실행이 대조 복구한다(D-215). 그 밖에는 수동 워크플로로 1회 배포한다(성공하면 자동 재개). 이미 활성인 커밋은 다시 쓰지 않고 확인만 한다(D-216).

## 부록: 정책 승인 기록 갱신 (D-143)

1. 소유자가 새 지급액·가격·확률·한도나 지급 스위치(`RETENTION`·`ADMIN_WRITES`·`MAILBOX`·`ADMIN_REWARD_POLICY` 등)를 승인한다.
2. 같은 PR에서 `node scripts/ci/policy-gate.mjs`로 지문을 확인하고, [`policy-approvals.json`](./policy-approvals.json)에 항목을 추가한다(`status`, `date`, `by: "owner"`, `ref`: 승인 근거). 기존 항목은 지우지 않는다. 기록이 바뀐 커밋은 자동 배포되지 않고 수동 배포로 간다. 소유자가 그 배포를 승인하면 기록이 확정되고, 이후에는 다시 묻지 않는다.
3. 지문이 승인과 다르면 단위 테스트 `policy gate (D-143)`이 실패한다. 병합 뒤 자동 배포도 같은 검사를 다시 한다.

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
