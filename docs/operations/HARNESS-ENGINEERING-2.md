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

- 모드는 `check-only`(표식 무시)다. `marker-or-check`로 시작해 #657 시험 실행(run 49241756612: check·approve 성공 → 체크 런 `harness-owner-approval: permission-expansion` → `merge-readiness`의 `owner-approval-missing` 해소)으로 채널 실동작을 확인한 뒤 올렸다(강화 방향이라 게이트 아님). 이후 표식 댓글은 증거가 아니다.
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

## 9. 병합 정체 감지·복구(D-1347, 사건 H-012)

약 47분 병합 중단의 구조적 원인은 병합 담당이 채팅 세션이라 턴이 끝나면 백그라운드 루프가 멈추고, 정체를 알리는 장치가 없던 것이다.

| 요구 | 구현 | 한계 |
|---|---|---|
| CI·검증 통과 후 미병합 PR 감지 | `stall-watch.mjs check`(큐 head의 다음 단계가 15분 넘게 밀림) | PR 활동 시각 기준 휴리스틱 |
| 병합 담당의 유휴·중단 감지 | 같은 도구(PR 활동·마지막 병합 시각). 스레드 상태 자체는 코디네이터가 `list_threads`로 확인 | 스레드 상태는 GitHub에 없음 |
| 정상 진행과 정체 구분 | 최근 활동·CI 진행 = 진행, OWNER·검증·작성자 대기 = 다른 담당 대기 | 임계값은 추정(`DEFAULTS`) |
| 원인 진단·안전한 자동 복구 | `recover --apply`: head의 갱신 또는 자동 병합 켜기 한 단계만, 5분 활동 시 건너뜀, 시간당 3회 상한 | 에이전트 자격으로만. 스케줄 잡은 감지만 |
| 충돌 해소·재검증 | 자동화하지 않음(판단 필요). 병합만 있는 갱신은 검증 기록이 상속됨(D-677), OWNER 표식은 상속 안 됨 | 같은 줄(POLICIES 예약표) 충돌이 반복됨 |
| 병합 뒤 배포·운영 검증 연결 | `check`가 main 푸시의 배포 실행 누락·실패·멈춤을 잡음. 운영 확인(빌드 SHA·콘솔·API)은 기존 기술 검증 절차 | 배포 실행 조회는 Actions 잡에서만 가능, 에이전트 환경에서는 미측정 표시 |
| 대기 시간·정체 횟수 지표 | `merge_stalls`, `stall_watch_failed_runs`(metrics.mjs) | proxy, 복구 소요 시간 미측정 |
| 알림 | 30분 스케줄 `stall` 잡 실패 → GitHub 실패 실행 알림 | 수신자·도달 미검증 |
| 우회 금지 | OWNER 승인·검증·CI·승인 창은 건드리지 않음 | |

병합 스레드는 큐가 비기 전에 턴을 끝낼 때 `send_later`로 다음 점검을 예약한다(간격을 늘리고 변화 없으면 중단). 시험: `tests/harness-stall-watch.test.ts`.

### 9-1. 병합 점검 예약: 주·백업 한 쌍(D-1348, 사건 H-013)

| 질문(OWNER 12-14 요구 6) | 답 | 한계 |
|---|---|---|
| GitHub 스케줄 지연을 어떻게 보완하나 | `schedule`은 이 저장소에서 하루 1~2회만 돌았다(실측). 안전망으로 쓰지 않고 병합 담당의 자체 예약이 주 수단이다 | 스케줄 잡은 보조(수동 실행 `workflow_dispatch`는 정상, 12-14 run 49254403550) |
| 담당 세션이 끝나도 복구되나 | 주 예약(자기 세션) + 25분 뒤 새 세션을 여는 백업 예약. 주 예약이 점검을 끝내면 백업을 지우고 다음 쌍을 건다. 주 세션이 사라지면 백업이 열려 `stall-watch check`·`recover --apply` 한 단계를 하고 스스로 주 예약이 된다 | 새 세션이 실제로 열려 복구하는 경로, 끝난 세션으로 간 예약의 플랫폼 동작은 **미검증** |
| 예약 누락·중복 | `merge-rearm.mjs audit --triggers <list_triggers 결과 파일>`: primary-missing·primary-duplicate(가장 이른 것만 남기고 삭제 목록)·primary-overdue·backup-missing·backup-duplicate·backup-orphan·backup-too-early | 예약 도구는 에이전트만 쓸 수 있어 점검은 에이전트가 파일을 저장해 돌린다 |
| 중복 실행 | 백업은 살아 있는 주 예약이 보이면 아무것도 하지 않고 지운다. 복구 한 단계는 5분 활동 시 건너뜀·시간당 3회 상한 | 같은 순간 겹치면 한 번은 중복 갱신될 수 있음(상한이 막음) |
| 비용 | 건강한 경로는 백업이 돌지 않아 0. 백업이 열릴 때만 새 세션 1회 | 사용량(구독) 소모, 별도 과금 없음 |

운용: 병합 담당이 깨어날 때 `node scripts/ci/merge-rearm.mjs plan --attempt <변화 없으면 +1, 있으면 0> [--session <자기 세션 id>]`로 쌍을 만들고 `create_trigger`로 건다(주: 기본, 백업: `create_new_session_on_fire`). 큐가 비면 `--queue-empty`로 아무것도 걸지 않는다. 끝낸 병합 담당은 교체 전에 `audit`로 예약 상태를 인계한다.

## 10. 권한 확대 요청 양식(D-1348, 원칙 `least-permission-expansion`)

OWNER 12-14: 법령 원문 조사처럼 네트워크 권한이 필요해 보여도 ① 기존 권한으로 가능한 대체 경로(이미 허용된 호스트의 공식 미러·API, Claude in Chrome 읽기, OWNER 제공 자료)를 먼저 시도하고 ② 불가할 때만 아래 항목을 모두 적어 요청한다. 전체 인터넷 허용·샌드박스 해제·불필요한 파일·시크릿·저장소 권한 확대는 요청하지 않는다.

- 종류(network·environment·secret·repository)와 목적, 읽기 전용(`access: read-only`)
- 대상: 구체 호스트(예: `www.law.go.kr`; 와일드카드는 `*.law.go.kr`처럼 세 단계 이상만, 최대 8개) 또는 secret·repository의 최소 범위
- 적용 기간(`until`: 끝나는 시각 또는 `session`), 다른 작업에 미치는 영향, 복구 방법(어디서 무엇을 끄는지)
- 먼저 시도한 대체 경로와 결과(`alternativesTried`)

`node scripts/harness/permission-request.mjs example`이 양식을, `check <파일>`이 검사와 OWNER용 요청문을 낸다. 이 검사는 승인을 대신하지 않는다: 플랫폼 환경 설정은 OWNER가 하고, `.claude/settings*.json`의 허용 도메인·샌드박스 변경은 `permission-expansion` 게이트(보호된 승인 채널)를 거친다.

## 11. 릴리스 순서 선언(D-1349, 사건 H-015)

12-14 운영 API 장애(#664): 수동 Worker 대상 PR의 클라이언트가 Pages로 먼저 나가 구버전 Worker와 CORS가 충돌했다. `merge-readiness`는 이제 수동 Worker 릴리스 + 클라이언트 변경 PR에 설명 한 줄 `Release-order: gated|server-compatible`을 요구한다(`scripts/ci/release-order.mjs`). 새 서버에서만 동작하는 변경(credentials include·쿠키·CORS 헤더 가정)은 `gated`만 허용된다. Pages를 보류하지 않는 이유: 수동 Worker 승인 대기가 독립적인 프론트엔드 배포를 막으면 안 된다(AGENTS §8). 선언이 사실인지는 독립 검증 담당이 diff로 읽는다(기계는 존재와 알려진 위험 패턴만 본다).

## 12. 서버·클라이언트 호환 게이트와 자동 롤백(D-1530, 사건 H-016)

OWNER 12-15: 프런트엔드가 Worker보다 먼저 나가 온라인 서비스가 멈추는 일이 다시 없게 한다. D-1349의 선언은 사람의 약속이라, **실제 서버와 대조하는 기계 검사**를 Pages 배포에 넣었다(결정 [D-1530](../context/decisions/D-1530.md)).

| 단계 | 하는 일 | 실패하면 |
|---|---|---|
| 빌드 | `compat-probe.mjs stamp`가 `client-contract.json`에 커밋 SHA 기록 | 빌드 실패 |
| 배포 전 게이트 | 계약과 기본 검사(`/healthz`, CORS 사전요청, `/api/features`: signIn·quickMatch 켜짐, ads 꺼짐)를 라이브 Worker 2곳에 읽기 전용으로 대조 | **deploy 단계 미실행**(명백한 비호환만) |
| 배포 뒤 검증 | 라이브 사이트가 이 커밋을 서빙할 때까지 대기 후 같은 검사 | 마지막 검증 빌드(`pages-last-good`)를 다시 배포하고 실행을 실패로 표시 |
| 판정 | compatible / incompatible / inconclusive(네트워크·5xx) | inconclusive는 막지도 되돌리지도 않음 |

- 계약 토큰: `credentialedCors`, `feature:<이름>`. 기본 꺼짐 플래그를 켜는 후속 PR은 계약에 토큰을 추가해야 하고(시험이 `cookieSessionsLive`와 묶음), 그러면 Worker가 준비되기 전에는 게이트가 Pages 배포를 막는다. 즉 "Worker 릴리스 뒤 후속 PR에서 켬"이 선언이 아니라 기계 검사가 된다.
- Worker 승인 대기 중에도 로그인·온라인 대전·상점의 기반(토큰이 실리는 CORS, `signIn`, `quickMatch`)을 모든 Pages 배포가 라이브 Worker로 확인한다. 광고 OFF는 `ads === false` 기대값. 기대값 변경은 `harness/server-compat.json`(high 위험).
- 실제 한 판 검사(`online-live-check`)는 Worker 릴리스 뒤·수동 실행 때만 돈다. 배포마다 방과 지갑을 쓰지 않기 위함이며, 로그인한 계정 흐름(세션·구매)은 프로브가 실행하지 않는다.
- 새 권한 없음: 배포 작업에 읽기 전용 `contents`·`actions`만 추가했다. 롤백의 재배포는 실서비스에서 아직 실행된 적이 없다(미검증, 첫 사용 또는 같은 빌드 재배포 시험 전까지).
- 시험: `tests/harness-compat-probe.test.ts`(12-14 장애 재현: 크리덴셜 요구 클라이언트 + 구 Worker = incompatible, 새 Worker = compatible, 구 Worker + 요구 없는 클라이언트 = compatible, inconclusive 비차단, 빌드 대기), `tests/harness-release-order.test.ts`.

### 12-1. 두 배포 경로(D-1531, 사건 H-017)

첫 실배포에서 드러난 사실: 사용자가 쓰는 `yachtdicelab.app`은 `deploy-site.yml`(Cloudflare 정적 에셋 Worker)이 배포하고, `deploy.yml`의 GitHub Pages는 구주소 이전용 빌드다. 게이트·검증·복원은 **두 경로 모두**에 있고 각자 자기 주소를 검증한다.

| 경로 | 게이트(배포 전) | 검증 대상 | 마지막 검증 산출물 |
|---|---|---|---|
| `deploy.yml` (github.io) | 빌드 아티팩트 `github-pages`의 계약 | `https://oyueo-mm.github.io/YachtLab/client-contract.json`의 `build` = 커밋 SHA | `pages-last-good` |
| `deploy-site.yml` (공식) | 자격 증명 없는 단계가 `wrangler deploy` 앞에서 `dist-site` 계약 검사 | `https://yachtdicelab.app/client-contract.json`의 `build` = `version.json`의 빌드 id | `site-last-good` |

복원 대상은 이 저장소 `main` 실행이 만든 산출물만 쓴다(`head_branch`·`head_repository_id` 확인). 공식 경로의 복원은 기존 배포 명령·토큰·승인 환경을 그대로 쓰고 읽기 전용 `actions: read`만 더했다. 마지막 검증 산출물은 첫 `compatible` 검증 뒤에 생긴다.

## 13. 읽기 전용 우선·막힘 대응(D-1532, 사건 H-018)

12-16 리뷰 조사 스레드가 공개 웹 읽기에서 브라우저 권한 프롬프트에 멈췄다. 원칙(`read-only-first`)만 두지 않고 기존 하네스 안에서 판정·감지를 붙였다.

| 하는 일 | 어디서 | 기존 조각 |
|---|---|---|
| 승인 요청이 OWNER 판단 몫인지 분류 | `policy.mjs access classify '<문장>'` (refuse·ask-owner·no-approval·decide-yourself) | 판정 도구 `policy.mjs` |
| 막혔을 때 다음 길 선택(대기 없음) | `policy.mjs access after-block --source … --tool … --reason … [--tried …] [--sources …] [--work …]` | 같은 CLI, 규칙은 `harness/policy.json` `access` |
| OWNER 대기 점검(불필요한 승인·이어갈 작업 없음·오래됨) | `policy.mjs access audit`, 시작 브리핑 한 줄, 지표 `owner_waits_audit` | `start.mjs`·`metrics.mjs`·작업 기록 `wait` |
| 기록 | `incident.mjs add --category unnecessary_approval` | 사건 로그 |

도구 사다리: WebSearch → WebFetch → 공식 API → 저장소 자료 → Chrome 읽기 → 내장 브라우저. 막힌 뒤에는 승인 프롬프트가 필요한 도구(Chrome 읽기·내장 브라우저)를 고르지 않는다. 본인 인증·민감 정보·외부 게시·비용·운영 변경·실기기는 계속 OWNER 몫이고, 권한 모드·허용 규칙·승인 버튼 우회 요청은 거부한다. 판정은 fail closed다: 어느 규칙에도 안 맞는 문장은 `ask-owner [unclassified]`, 읽기와 OWNER 몫이 섞이면 OWNER 몫이 우선(영어·변형 문구 회귀 시험 포함). 호스트·네트워크 허용 요청은 문장이 읽기여도 `ask-owner [permission]`이고 요청은 `permission-request.mjs` 양식으로 묶어 한다(D-1533). 승인 대기·사용량 한도처럼 겉으로 같은 "조용한 working 스레드"는 스레드 목록을 `policy.mjs access threads <목록.json>`에 넣어 `idle-working`·`blocked`로 가려 깨운다(깨우기 실행은 코디네이터·병합 담당). 한계: 분류는 문구 규칙(proxy), 플랫폼 프롬프트 횟수는 미측정, 스레드 감지는 목록을 받아야 도는 도구(자동 스케줄 아님), 강제가 아닌 브리핑·도구 전달.

## 14. 마케팅 포괄 위임(D-1534, OWNER 12-17)

마케팅·홍보·사용자 확보·시장 조사는 사전 승인된 업무다(원칙 `marketing-delegation`). 일회성 지시가 아니라 §13의 판정·감지 조각에 통합했다.

| 하는 일 | 어디서 |
|---|---|
| 위임 범위·금지 전술·한계 원본 | `harness/policy.json` `access.marketing`(범위·prohibited·limits·report), 원칙 13 |
| 요청이 위임인지 OWNER 몫인지 판정 | `policy.mjs access classify '<문장>'` → `delegated`(묻지 않고 실행)·`no-approval`(읽기, 도구 안내)·`ask-owner`·`refuse` |
| 위임 업무를 OWNER에게 기다리는 기록 감시 | `access audit`, 시작 브리핑 "OWNER 대기 점검", 지표 `owner_waits_audit`(`unneeded-approval`) |
| 회귀 시험 | `tests/harness-access.test.ts` "marketing delegation", `tests/harness.test.ts`의 원칙 목록 |

순서: 우회 → refuse, 금지 전술(스팸·가짜 리뷰·개인 계정 대리·중복 계정·참여 조작·자동화 제한 우회) → refuse, OWNER 몫 종류 → ask-owner, 마케팅 범위 + OWNER 몫이 게시뿐 → delegated. 위임은 게시만 풀고 비용·계약·법적 책임·인증·민감 정보·계정 소유권·보안·네트워크 허용은 계속 OWNER 몫이다. 마케팅 하네스(`scripts/marketing/harness.mjs`)와 `docs/growth/**`의 옛 "OWNER 승인 후 게시" 규칙은 마케팅 스레드가 위임에 맞춰 갱신한다(D-1534 5항 목록). 한계: 문구 규칙(proxy), 낱말이 없는 요청은 안전 쪽으로 가며, 도구를 부르지 않으면 강제되지 않는다.

**보완(D-1535, OWNER 12-17 10:28Z)**: 약관 위반 감수·저작권 침해·크롤링 봇 댓글·비방 같은 명시적 위반 문구는 `prohibited`(refuse)로 막고, 정기 조사·채널 운영 문구는 범위·행위 목록에 추가했다. 마케팅 행위가 도구에 막히면 `planAfterBlock`이 `access.marketing.actionLadder`(공식 API → 플랫폼 예약·초안 → 허용된 브라우저 도구 → OWNER 보조 한 단계)의 다음 단계를 고르고 항상 다른 작업을 이어간다.

## 15. 작업 유형별 실행 환경 선택(D-1536, OWNER 12-17 10:37Z)

원칙 `environment-selection`: 가장 가볍고 좁은 환경부터 쓴다. 코드·시험·CI·PR·문서·소재 제작 → 클라우드, 공개 조회 → WebSearch·WebFetch·공식 API, 로컬 파일·파일 선택 창·로컬 앱 → OWNER 로컬 장치(폴더 접근 → Remote Control → Computer Use), 로그인된 관리·게시 화면 → Claude in Chrome, 본인 인증·캡차·결제·계약 → OWNER 직접. 판정은 `policy.mjs access env '<작업>'`(규칙 `access.environments`), 막힘 사다리(§14)는 로컬 장치 도구 단계를 포함한다. 컴퓨터 제어 허용은 도구 사용 허가일 뿐 승인 면제가 아니며 승인 카드·Approve/Allow 버튼은 누르지 않는다.

## 16. 업로드 막힘 사다리와 시도 근거(D-1537, 사건 H-020, OWNER 12-17 11:13Z)

파일이 이미 있는데 브라우저 파일 창에서 막히면 OWNER에게 창 조작을 넘기기 전에 `access.marketing.uploadLadder`를 따른다: 파일 직접 전달 → 지원되는 브라우저 자동화 → 공식 API → 예약·초안 → 컴퓨터 제어 → OWNER 한 단계. `policy.mjs access after-block --source … --reason … --tried a,b --attempts 'rung=근거;…'`가 다음 단계를 고르고, 앞 단계 시도 근거가 모두 있어야 OWNER 요청(`owner-assisted-step` + `evidence`)을 낸다. 플랫폼 앱 등급·권한 카드·승인 버튼은 우회하지 않는다. 12-17 YouTube 실측과 미시도 후보는 [D-1537](../context/decisions/D-1537.md) 5항.

## 17. 조사·판단·문제 해결 품질 관리(D-1538, 사건 H-021, OWNER 12-17 11:24Z)

하네스는 권한·승인·병합에 더해 에이전트의 판단도 검사한다. 불가능이라고 하거나 OWNER에게 넘기기 전, 또는 변하는 사실(API·쿼터·정책·가격)에 기대기 전에 판단 기록을 쓰고 `node scripts/harness/policy.mjs judgment check <파일>`(양식 `judgment template [feasible|infeasible]`)로 검사한다. 불가능 판단은 날짜 있는 1차 근거·공식 변경 이력·읽은 지 3일 이내·독립 도메인 2곳·시도했거나 배제 이유를 단 경로 3개·작성자 아닌 검증자의 재검토가 모두 있어야 `mayStop`이다. 더 새로운 1차 출처가 반대로 말하면 신뢰 불가다. 근거 등급 A~D는 `judgment.mjs gradeEvidence`, 설정은 `harness/policy.json`의 `judgment`. `access after-block --judgment <파일>`이 사다리 끝의 OWNER 요청 전에 이 검사를 건다(약하면 `recheck-judgment`). 측정은 `metrics.mjs`의 `problem_solving`(proxy), 시작 브리핑의 "판단 점검" 줄. 틀린 판단은 `incident.mjs add`로 `wrong_stop`·`stale_evidence`로 기록한다. 상세·한계·재측정 계획은 [D-1538](../context/decisions/D-1538.md). 강제가 아니라 검사 도구이므로 에이전트가 쓰지 않으면 작동하지 않는다는 한계를 그대로 둔다.

## 18. 준비된 OWNER 승인 감지와 전달 시한(D-1539, 사건 H-022, OWNER 12-21)

수동 Worker 런이 약 2시간 OWNER 클릭을 기다렸는데 `stall-watch check`가 "정체 없음"이었던 사건. 원인은 ① PR 큐·main push 배포만 보고 `workflow_dispatch` 수동 런과 OWNER 대기를 정체로 세지 않던 감지 사각, ② 준비된 승인 링크의 보류 시한 부재(묶음·부재 규칙이 무기한 보류로 쓰임). 수정: `stall-watch.mjs`가 `status=waiting` 실행을 `OWNER 승인 대기` 줄로 링크와 함께 보이고 30분을 넘으면 `::error::`·종료 코드 1, 병합 점검 예약 프롬프트가 그 줄을 보면 즉시 코디네이터에 링크를 보내게 하며, AGENTS §16이 준비된 승인을 묶음·부재 규칙으로 30분 넘게 보류하지 못하게 한다. 승인은 OWNER가 누른다(에이전트는 누르지 않음). 상세·한계는 [D-1539](../context/decisions/D-1539.md).
