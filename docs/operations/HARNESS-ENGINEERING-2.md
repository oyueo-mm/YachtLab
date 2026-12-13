# HARNESS-ENGINEERING-2: 웹 환경 제약 보완과 승인 작성자 식별

HARNESS-ENGINEERING-1(D-1340~1342) 후속. 결정 D-1343(승인 채널), D-1344(Hook 없는 환경 보완), D-1345(승인 버튼 금지). OWNER 요청: "웹 환경의 제약과 승인 작성자 식별 문제에 대한 안전한 개선 방안 연구, 구현 가능한 부분은 PR로".

## 1. 문제 두 가지

| 문제 | 원인 | 이전 상태 |
|---|---|---|
| 웹(Project) 스레드는 Hook·권한 규칙을 적용하지 않는다 | 플랫폼이 CLAUDE.md·skills·agents만 불러옴(공식 문서 12-12, D-1341) | 시작 skill·CI·병합 검사만 강제 |
| OWNER 승인 표식의 작성자를 구분할 수 없다 | 에이전트와 OWNER가 같은 GitHub 계정 | `author_association`만 확인(D-1342 한계), 제안 §6-1은 Code Owners 필수화 |

## 2. 조사 결과

- **Code Owners 필수화는 해법이 아니다.** PR 작성자(`oyueo-mm`)가 유일한 코드 소유자라 자기 승인 금지에 걸려 모든 보호 경로 PR이 병합 불가가 되거나 우회 설정이 필요하다. 기존 제안 철회(HARNESS-ENGINEERING-1 §6-1).
- **계정은 증거가 아니고 채널이 증거다.** Environment 필수 검토자 승인은 에이전트가 쓸 수 있는 API가 아니다(프록시가 Actions·environments·check-runs 쓰기를 거절하고, 에이전트가 승인 버튼을 누르지 않는다는 규칙 D-1345). 이미 이 저장소의 경제 정책 승인(`policy-approval.yml`)이 같은 방식으로 쓰인다.
- **Hook 없는 곳에서도 도는 통제**: git 훅(`core.hooksPath`), CI 시험, 시작 skill, 프록시 능력 제한. Hook이 필요한 세션은 Remote Control이나 CLI로 돌린다.
- **지침 주입의 유일한 보장 경로는 claude.ai 프로젝트 지침**(저장소 밖). 한 줄("작업 시작 때 `node scripts/harness/start.mjs` 실행")을 넣는 제안을 OWNER 제안에 둔다(저장소가 아니라 OWNER 몫).

## 3. 만든 것

| 항목 | 위치 |
|---|---|
| 승인 워크플로(수동, main 전용, Environment `policy-approval`) | `.github/workflows/harness-approval.yml` |
| 요청 검증(필요한 게이트인지, head 일치, 파일 목록 완전) | `scripts/harness/approval-check.mjs` |
| 체크 런 증거 판정(`ownerCheckApprovals`)·모드별 `missingOwnerApprovals` | `scripts/harness/engine.mjs` |
| 런 재확인 로딩 | `scripts/ci/delivery-api.mjs` `approvalRunsFor`, `merge-readiness.mjs` |
| 설정(모드·앱 id·이름·제목 형식)과 약화 게이트 | `harness/policy.json` ownerApproval, prContentRules 3건, protectedPaths 2건 |
| git 훅(pre-commit·pre-push)과 설치 | `.githooks/`, `scripts/harness/git-guard.mjs`, `start.mjs` |
| 저장소 전수 비밀 검사 | `tests/harness-secret-scan.test.ts`, `policy.json` secretScan |
| 승인 버튼 금지 문구 | 원칙 `mandatory-approvals`(AGENTS §16 재생성), `chrome-admin-task` skill |

## 4. 승인 흐름(적용 후)

1. 게이트가 걸린 PR은 `merge-readiness`가 `owner-approval-missing`으로 대기하며 정확한 입력(`pr`, `sha`, `gate`)을 보여 준다.
2. OWNER가 Actions의 "Harness owner approval"을 Run workflow(main)로 시작하고 Environment 승인 한 번을 누른다. (에이전트가 워크플로를 시작하는 것까지는 가능하나 프록시가 Actions를 막아 이 환경에서는 못 한다. 시작을 자동화하려면 OWNER가 Actions 화면에서 실행한다.)
3. `check` 잡이 요청을 검증하고 `approve` 잡이 승인 뒤 PR head에 체크 런을 만든다. head가 바뀌면 낡는다.
4. `merge-readiness`가 체크 런과 런 자체를 대조해 게이트를 푼다.

## 5. 전환 계획과 미검증

- 모드는 `marker-or-check`(표식도 인정)로 시작한다. OWNER가 승인 런을 한 번 실제로 돌려 `merge-readiness`가 풀어 주는 것을 확인하면 `mode`를 `check-only`로 올리는 PR을 낸다(강화 방향이라 게이트 아님).
- **미검증**: 워크플로 실행(Actions 접근 불가), Environment 승인자·`checks: write` 토큰 권한의 실제 동작, `run-name` 렌더링과 `display_title` 일치(정적 시험으로 문자열만 대조). 첫 실행에서 실패하면 사건으로 기록하고 모드는 전환하지 않는다.
- 이 PR 자체가 `permission-expansion`(`checks: write`)과 `policy-weakening`(엔진 기존 줄 변경) 게이트를 건드린다. 새 채널이 없으므로 표식으로 한 번 승인해야 한다.

## 6. OWNER 제안(적용하지 않음)

1. 프로젝트 지침(claude.ai)에 "작업 시작 때 `node scripts/harness/start.mjs` 실행" 한 줄과 원칙 목록 갱신(`start.mjs --principles` 출력).
2. 환경 `Default`·`YachtLab` 중복 정리, Hook이 꼭 필요한 작업만 Remote Control로 실행.
3. 토큰 없는 Workers AI 바인딩(HARNESS-ENGINEERING-1 §6-2, new-cost).
(Code Owners 필수화는 철회.)

## 7. 알려진 한계

- 같은 사람(OWNER)이 Environment를 승인하므로 "OWNER 본인"의 증명은 GitHub 계정 인증에 의존한다. 에이전트가 승인 UI를 쓰지 않는다는 규칙(D-1345)은 운영 규칙이다.
- 로컬 git 훅은 `--no-verify`로 건너뛸 수 있다. 서버 쪽 방어선은 CI 비밀 검사와 작성자 검사다.
- 비밀 검사는 정규식 휴리스틱이다.

## 8. 병합 큐와 OWNER 승인의 충돌(D-1346, 사건 H-010)

#627에서 승인이 head에 묶여 있는데 main이 계속 움직여 갱신 4회·CI 재실행·표식 무효화가 반복됐다. 고친 것:

| 규칙 | 구현 |
|---|---|
| 승인 대기 PR은 큐 맨 뒤 | `merge-queue.mjs` `isOwnerGated`, 원인 분류 `owner` |
| 최종 head에서만 OWNER 요청 | `merge-readiness.mjs` `ownerRequestReady`, 아니면 "아직 요청하지 말 것" |
| 요청이 열린 동안 늦게 온 PR 보류 | `planQueue` 승인 창(`hold-owner-window`, 기본 120분 상한) |
| 승인 요청 시점 안내 | `merge-watch.mjs drain` 출력 `request-owner-approval` |
| GitHub Merge Queue | 개인 계정 저장소라 불가(D-1203), 기존 오케스트레이터 사용 |

병합 스레드 사용법: `node scripts/ci/merge-watch.mjs plan`에서 `OWNER 승인 창 열림`이 보이면 그 PR의 안내문(또는 이 문서 §4)의 입력값으로 OWNER에게 요청하고, 창이 닫힐 때까지 다른 PR을 갱신하지 않는다. 한계: 이미 자동 병합이 켜진 PR은 GitHub가 병합할 수 있다. 시험: `tests/harness-merge-queue.test.ts`.
