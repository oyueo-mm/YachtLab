# 개발 생산성·지속적 배포 영구 정책 (DEVOPS-5, D-670~)

OWNER 지시(2026-11-30). 사용량 초기화·컨텍스트 압축·새 스레드·재개·총괄 교체 뒤에도 재지시 없이 적용한다. 핵심 규칙은 [AGENTS.md](../../AGENTS.md) §8, 색인은 [POLICIES](../context/POLICIES.md), 모델·Effort는 [AI-RESOURCE-POLICY](./AI-RESOURCE-POLICY.md)(DEVOPS-4), CI 속도는 [DEVOPS-3](./DEVOPS-3-CI-PIPELINE.md). 셋을 하나의 개발 운영 체계로 본다. 이 문서는 상세만 둔다.

**원칙:** 병렬 개발 → 위험도에 맞는 검증 → 검증 완료 즉시 병합 → 가능한 한 자동 배포 → 기술적 실서비스 검증 → 피드백 즉시 반영. 제품 작업의 완료 기준은 PR이 아니라 운영 반영·기술 검증이다. 주관적 품질·실사용 판단은 OWNER 몫이고 에이전트는 객관적 기술 검증만 한다(VERIFY-SPLIT, D-1180, AGENTS §13). 연구 작업은 검증된 결과·재현 자료의 저장소 반영과 후속 작업 연결이다.

## 1. 위험도 (scripts/ci/pr-risk.mjs)

파일 이름만으로 정하지 않고 변경 내용(patch)을 본다.

| 위험도 | 대상 | 필요한 검증 |
|---|---|---|
| low | 문서·문구, 스타일·자원, 주석·공백만 바뀐 코드, 시험만 | 필수 CI(`ci-result`)만 |
| medium | 일반 기능, 게임 UI·연출, 모바일, 일반 서버, 통계·관리자 UI | CI + 대상 커밋에 대한 독립 검증 기록 |
| high | 인증·권한, 관리자 쓰기, 개인정보, 재화·경제 정책, 어뷰징, 결제·광고, 서버 권위 상태, 마이그레이션·삭제, 배포·CI 신뢰 경계, 의존성 | CI + 충분한 독립 검증(`risk=high`) + 기존 수동 승인 절차 |

판정 규칙: 경로 위험도는 `impact.mjs`(0~4)를 재사용하고, 레벨 4·신뢰 경계 경로(`.github/`, `scripts/ci/`, `policy-approvals.json`, `wrangler.toml`, 의존성)는 high. 서버(`worker/`·`server/`) 변경 줄이 지급·지갑·원장·인증·세션·삭제·마이그레이션 용어를 건드리면 high. 차이를 읽을 수 없거나 모르는 경로는 low가 아니다. 한계: 줄 내용 판별은 용어 기반이라 과대 분류는 있어도 과소 분류를 피하는 쪽으로 기울어 있다. PR의 `changed_files`보다 읽은 파일 목록이 짧으면(대형 PR) 분류하지 못한 부분이 있으므로 high로 본다. 분류가 틀렸다고 판단되면 검증 담당이 더 높은 위험도로 기록한다(낮추는 기록은 효력 없음).

## 2. 독립 검증 기록과 병합 적격 (scripts/ci/merge-readiness.mjs)

검증 담당 스레드는 PR에 한 줄 댓글을 남긴다(작성자는 저장소 OWNER·MEMBER·COLLABORATOR만 인정).

```
YACHTLAB-VERIFY sha=<40자리 HEAD> risk=<low|medium|high> result=pass blockers=0 scope=<공백 없는 요약>
```

- 승계 비교(D-677·D-679): 코드·스크립트·워크플로·시험은 +/- 줄이 순서까지 같아야 한다. 결정·교훈 문서와 작업 기록 JSON은 충돌 해소가 배치만 바꾼 경우를 허용하기 위해 줄 **집합**이 같으면 된다(순서·빈 줄·`updated_at` 값 무시). 집합이 다르면 승계하지 않는다.
- 기록은 그 커밋에만 유효하다. 새 커밋이 오면 `sha`가 달라져 자동으로 무효(재검증). **예외(D-677):** 이후 커밋이 main을 병합했을 뿐이면 기록을 승계한다. 조건은 모두 만족해야 한다: 현재 HEAD가 기록 커밋의 후손, PR 고유 변경(main 대비 diff의 +/- 줄, hunk 번호 무시)이 두 HEAD에서 파일 목록과 내용 모두 같음, diff를 완전히 읽을 수 있음(300파일 미만). 하나라도 애매하면 승계하지 않는다. main 쪽 변경과의 조합은 새 HEAD의 `ci-result`가 검증한다. `risk`는 검증자가 대조한 등급이며 PR 위험도보다 낮으면 무효. `blockers`는 미해결 Critical·High·출시 차단 건수(0이어야 함).
- 병합 가능 조건: 열림·Draft 아님·보류 라벨 없음(`do-not-merge`·`hold`·`blocked`·`needs-owner`·`wip`)·충돌 없음·**현재 HEAD의 `ci-result` 성공이며 마지막 Ready 전환 뒤에 시작된 것**(Draft 빠른 경로 결과는 근거가 아님, L-15)·위험도에 맞는 검증 기록. 하나라도 확인할 수 없으면 병합하지 않는다.
- 결과는 `ready` / `waiting` / `blocked`와 구체적 코드(`behind`, `ci-running`, `verification-missing`, `verification-stale`, `conflict`, …)로 나온다. 이 코드가 작업 기록 `delivery.merge.blocked_by`가 된다.
- 정책 승인 기록·배포 신뢰 경계 파일을 바꾼 PR은 `manualWorkerRelease: true`로 표시된다. PR 병합은 막지 않고, Worker 수동 승인 대기를 별도 배포 상태로 기록한다(§4).

**검증자 독립성은 관례다.** 구현 스레드와 검증 스레드는 같은 GitHub 신원(`oyueo-mm`)으로 댓글을 쓰므로 기계가 "다른 사람"임을 강제하지 못한다. 검증 기록은 구현 스레드와 **다른 스레드**가 대상 커밋의 코드·CI·재현 시험을 직접 확인한 뒤에만 쓰는 것을 규칙으로 하고, 구현 스레드가 자기 PR에 쓰지 않는다(AGENTS §1). 기록의 `scope`에 확인한 범위를 적는다.

## 3. 자동 병합 (조사 결과와 구현)

| 수단 | 이 저장소에서 | 결과 |
|---|---|---|
| GitHub Merge Queue | 개인 소유 저장소라 사용 불가(INT-1 조사) | 사용 안 함 |
| Auto-merge | 저장소 설정 켜짐(`allow_auto_merge: true`) | **사용**. 병합 방식은 `merge`만(main 재사용 D-583이 병합 커밋의 PR 부모를 읽는다. squash·rebase는 재사용을 깨뜨림) |
| 규칙 집합 `main protection` | PR 필요, 필수 검사 `ci-result`(strict), 승인 0명 | 그대로. 완화·변경 없음 |
| Actions의 `GITHUB_TOKEN`으로 병합·브랜치 갱신 | 그 토큰이 만든 push는 워크플로를 시작하지 않아 Pages·CI가 멈춘다 | **하지 않음** |

동작: 에이전트가 `node scripts/ci/merge-watch.mjs enable <PR>`로 켠다(충돌·실패·검증 부재가 없고, 남은 대기가 CI·브랜치 갱신뿐일 때만). GitHub가 `ci-result` 성공 즉시 병합한다. `.github/workflows/merge-guard.yml`이 자동 병합이 켜진 PR의 새 push·Draft 전환·라벨 변경마다 같은 규칙을 다시 평가해, 대상 커밋에 검증 기록이 없어졌거나 조건이 깨지면 **자동 병합을 끈다**(끄기만 한다). 검증 없는 커밋이 자동으로 병합되는 틈(자동 병합은 새 push에도 유지됨)을 이 가드가 막는다. 가드는 `pull_request` 작업(저장소는 `pull_request_target`을 금지한다)이며 기준 커밋을 체크아웃해 기준 브랜치의 스크립트만 실행한다. 잔여 위험: 워크플로 파일 자체는 PR에서 오므로 같은 저장소 PR이 가드를 고칠 수 있다. 워크플로 변경은 OWNER가 검토하고 `ci-result`·규칙 집합·검증 기록은 그대로다. 포크 PR은 쓰기 토큰이 없어 가드가 동작하지 않지만 포크 PR은 병합 대상이 아니다.

한계(자동화되지 않는 것): strict 검사 때문에 main이 움직이면 PR이 `behind`가 되어 자동 병합이 멈춘다. `merge-watch.mjs update-branch <PR>`(에이전트 본인 신원)로 갱신하면 CI가 다시 돈다. 예약 작업이 이를 대신하려면 워크플로를 시작하는 토큰이 필요하다(OWNER 선택지 §7). 병합 대기는 `delivery-report.yml`(2시간마다)과 `merge-watch.mjs report`가 구체적 코드와 함께 보고한다.

### 3.1 화면 전용 빠른 경로 (DEVOPS-10, D-1900, OWNER 12-24)

화면 전용 PR(`scripts/ci/screen-lane.mjs`)은 §1·§2의 검증 기록과 main 따라잡기 없이 `ci-result`(screen 레인) 통과 즉시 병합하고, 전체 시험은 `after-merge.yml`이 병합 뒤에 돌린다. 규칙 집합의 strict는 끄고, 일반 PR의 "최신 main에서 시험" 조건은 `merge-readiness`의 `behind`가 대신 강제한다. 남는 위험: 화면이 잠깐 깨진 채 배포될 수 있고 되돌려서 고친다. 일반 PR을 GitHub 화면에서 직접 병합하면 `behind` 검사를 거치지 않는다. 절차는 [merge-deploy.md](../../harness/rules/merge-deploy.md) §17.

## 4. 배포 경로: Pages와 Worker

- Pages(프론트)는 `deploy.yml`의 main 푸시에서, Worker는 그 성공 뒤 `deploy-online-worker-auto.yml`에서 따로 배포된다. **Worker 수동 승인 대기는 Pages 배포를 막지 않는다**(이미 분리). 실측: 최근 병합 Pages 반영 중앙값 3.2분.
- 따라서 "경제·보안 승인 대기가 일반 프론트 배포를 막는" 문제의 실제 원인은 배포 경로가 아니라 **병합 단계의 묶음 관행**이었다. 통합 PR을 기본으로 하지 않고(§5) 개별 병합하면 해소된다. Worker 수동 승인은 main 커밋에서 시작된 워크플로의 `worker-production-approval`에서만 가능하다(D-143·D-145). 이는 유지한다.
- **보호 입력 PR(수동 Worker 승인 필요)의 처리(D-676):** 보호 입력 변경이 main에 들어가면 수동 배포가 성공할 때까지 이후의 일반 Worker 변경도 자동 배포가 멈춘다(D-102 잠금, 안전장치는 유지). 줄이는 방법은 대기 시간을 줄이는 것이다. ① `merge-readiness`가 PR마다 `manualWorkerRelease`를 표시하고 `merge-watch report`가 목록과 경고를 낸다. ② 보호 PR은 병합 전에 승인 가능한 상태(검증 완료, 충돌 없음)로 만들어 두고 병합한다. ③ 병합 직후 Pages 반영을 확인하고(`wait-pages`) 곧바로 수동 배포를 dispatch해 승인 링크를 OWNER에게 한 번 전달한다(승인 링크는 배포 가능한 상태에서만, OWNER 11-30 규칙). ④ 대기 중인 보호 PR이 여럿이면 한 번의 승인으로 묶는 것이 이 정책이 허용하는 통합 사유다(`delivery.integration.reason`: 수동 Worker 승인 묶음). ⑤ 일반 Worker 변경 PR은 보호 PR 병합 전에 먼저 병합해 자동 배포를 마치게 한다. 보호 규칙 완화·자동 승인은 하지 않는다.
- 프론트가 새 Worker API를 전제하면 Worker가 먼저 나가야 한다. 이런 PR은 작업 기록 `delivery.deploy`에 순서를 적고(`blocked_by: Worker 릴리스 대기`), 프론트는 기능 플래그 뒤로 둔다.
- 오래된 빌드 덮어쓰기: `deploy.yml`의 `concurrency`(같은 ref는 새 푸시가 이전 실행을 취소)와 Worker 쪽 `yachtlab-online-worker-deploy` 직렬화·D-145 대조가 이미 있다. 이번에 배포 워크플로는 바꾸지 않았다(`deploy.yml`·Worker 제어 파일 변경은 수동 Worker 승인을 부른다). 추가 점검(배포 직전 main 끝 커밋 확인)은 필요하면 별도 작업으로 한다.
- 관측(원인 미확인): 2026-11-30 10:14Z 이후 Worker 자동 실행이 연속 `failure`다. 가드된 변경으로 멈춘 것으로 보이나 실행 요약으로 확인한 것은 아니다.

## 5. 통합 PR은 예외

직접 의존·실질적 파일 충돌·개별 배포 시 호환성 문제·데이터 무결성·수동 Worker 승인을 묶는 것이 실제로 이득인 경우·개별 검증으로 안정성을 보장할 수 없는 경우에만 묶는다. 이유를 `delivery.integration = {bundled: true, reason}`로 남기지 않으면 `task-state check`가 실패한다. 묶는 편이 편하다는 이유로 독립 작업을 지연시키지 않는다.

## 6. 작업 시작·재개 절차 (DEVOPS-4와 한 번에)

`node scripts/context/task-state.mjs resume <작업 ID>`가 AGENTS §7·§8의 항목을 기록에서 복원해 보여 주고 비어 있는 항목을 표시한다: 작업 ID·우선순위, 선행 작업 상태, 위험도, 모델·Effort(+ `get_session` 확인), 검증 범위, 병합 조건·상태, 자동·수동 배포, 차단 요소, 체크포인트, 다음 단계. 작업 기록의 선택 필드 `delivery`(yachtlab-task-v1과 호환, 기존 76개 기록 수정 불필요):

```json
"delivery": {
  "priority": "P1", "risk": "medium",
  "verification": { "scope": "관련 시험 + 독립 검증", "status": "pending", "sha": null },
  "merge": { "state": "waiting", "blocked_by": "verification-missing", "since": "2026-11-30T12:00:00Z" },
  "deploy": { "path": "pages", "state": "pending", "live_check": "not_run" },
  "integration": { "bundled": false },
  "checkpoint": "PR 생성"
}
```

규칙: 검증 `passed`는 `sha` 필수(커밋 하나에만 유효), 중·고위험은 `not_needed` 불가, `merge.waiting`·`deploy.blocked`는 `blocked_by` 필수, 배포 성공 전에는 `live_check: pass` 불가(배포 성공과 운영 검증 성공은 별도 기록).

## 7. 자동화되지 않은 것과 OWNER 선택지

- 검증 기록 댓글 작성, `merge-watch.mjs enable` 호출은 에이전트가 한다(검증 스레드 → 병합 전담). 자동화한 것은 판정·병합 실행(GitHub auto-merge)·가드·대기 보고·지표다.
- `behind` PR의 자동 갱신은 **불가**(Actions 토큰으로는 CI가 시작되지 않음). OWNER 선택: ① 그대로(에이전트가 `update-branch`, 기본) ② 저장소 비밀 `MERGE_BOT_TOKEN`(세분화 PAT, contents·pull-requests 쓰기)을 만들어 갱신 워크플로 추가 ③ 규칙 집합의 strict 해제(보호 완화이므로 별도 승인, 비추천).
- 필수 검사에 `merge-guard`를 추가하는 것은 하지 않았다(규칙 집합 변경). 지금은 가드가 자동 병합을 끄는 방식이다.
- 새 워크플로는 병합 전에는 실행되지 않아 첫 동작은 병합 뒤에 확인한다(작업 기록 `remaining`).

## 8. 지표 (scripts/ci/delivery-metrics.mjs, 워크플로 `delivery-report.yml`)

GitHub 사실만 쓰고 AI 호출·반복 폴링이 없다. 측정: PR 생성→병합, CI 시작→`ci-result` 완료, 검증 기록→병합, 병합→Pages, 병합→Worker 자동 실행 종료, 일별 main 배포 성공 수, main 실행 실패율, 가장 느린 구간. **미측정**(GitHub에 기록 없음): 요구사항→작업 시작, 작업 시작→PR, 버그 발견→수정, 사용량 대비 성과, 재작업률, 운영 회귀율, 검증 소요. PR·커밋 수는 생산성 지표가 아니다. 기준선(2026-11-30, 최근 병합 25건): PR 생성→병합 중앙값 70분·90% 206분, CI 12.8분·23.7분, 병합→Pages 3.2분·3.6분.

## 9. 유지하는 안전장치

필수 CI·독립 검증·브랜치 보호·수동 승인 Environment·비상 정지·실패 잠금·재시도 금지·롤백·자격 증명 없는 빌드·Workers Free 한도·금전 지출 OWNER 승인. 자동 병합 설정 때문에 새 고위험 권한이나 보호 완화를 쓰지 않았다.

## 10. 상태 동기화와 대기 사유 구분 (D-678, 2026-11-30)

병합·배포·승인은 다른 스레드(병합 전담·검증)에서 일어나므로 개발 스레드의 마지막 보고와 작업 기록이 낡기 쉽다. 낡은 상태 때문에 끝난 작업이 계속 "OWNER 응답 대기"로 보이면 안 된다.

**갱신 의무.** 병합·배포·승인 클릭·플래그 활성화가 일어나면 그 일을 한 스레드가 같은 날 (1) 관련 작업 기록의 `status`·`prs`·`approvals`·`remaining`을 고치고(자기 파일이 아니면 해당 스레드에 `message_thread`로 알려 그쪽이 고치게 한다), (2) 알려야 할 의존 스레드에 알린다. 이미 승인되거나 완료된 항목은 다시 요청하지 않는다. 승인 요청 메시지는 승인 후에 낡으므로, 승인 상태는 메시지가 아니라 `approvals`(근거 run·PR 포함)로 읽는다.

**대기 사유(`wait`).** 진행 중인 작업이 멈춰 있으면 기록의 `wait`에 종류를 적는다. 끝난 작업에는 `wait`가 없다.

| `wait.kind` | 뜻 | OWNER에게 보고 |
|---|---|---|
| `external_reply` | 외부 기관·서비스의 회신 대기(예: 게임물관리위원회 질의) | 아니오(회신이 오면 알림) |
| `ci` | CI·배포 실행 대기 | 아니오 |
| `dependency` | 다른 작업·PR이 끝나기를 기다림(`on`에 작업 ID) | 아니오 |
| `user_action` | OWNER만 할 수 있는 조작(`action`에 최소 조작 한 줄: 패스키 로그인, 실기기 확인, 시크릿 등록, 수동 배포 승인 클릭) | **예, 총괄이 취합해 한 번에** |

`wait`가 있어도 대기와 무관한 개발·검증은 계속한다(사용자 조작 없이 가능한 후속은 자율 재개). 실기기·실계정 확인은 기능 기록에 붙이지 않고 `DEVICE-CHECK-1`처럼 별도 작업 하나로 모아 기능 작업은 완료 처리한다.

**점검.** 총괄은 하위 스레드가 "승인 대기·사용자 응답 대기"로 보이면 먼저 아래를 실행한다. 사용자에게 묻기 전에 처리된 승인·외부 회신·의존 작업인지 가린다.

```
node scripts/context/task-state.mjs waiting      # 종류별 대기 목록, 끝났는데 승인이 pending인 기록
node scripts/context/task-state.mjs reconcile    # PR이 모두 병합됐는데 진행 중인 기록(gh 필요)
```

`reconcile`은 후보만 보여 준다. 병합만으로 끝이 아닌 일(실기기 확인, OWNER 조작, 플래그 활성화)은 `wait`나 `remaining`에 적고, 정말 끝났으면 `done`으로 바꾼다. 어느 쪽도 승인 절차·보호 장치를 우회하지 않는다.

## 11. 처리량 확장(DEVOPS-6, D-830~D-835)

§3의 "strict 때문에 behind가 된다"는 한계의 운영 방법을 [DEVOPS-6-THROUGHPUT](./DEVOPS-6-THROUGHPUT.md)가 정한다: `merge-watch.mjs plan`(원인 분류·큐·겹침), `drain`(현재 PR 1개만 갱신·자동 병합), 문서·기록 PR 묶음, 동시 스레드 게이트, UI 사전 정의, 확장 지표. §7의 OWNER 선택지(`MERGE_BOT_TOKEN`·strict 해제)는 그대로 OWNER 선택이며 이번에 시행하지 않았다.
