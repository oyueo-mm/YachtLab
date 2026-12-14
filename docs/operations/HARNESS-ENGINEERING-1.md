# HARNESS-ENGINEERING-1: 자율 개발·운영 하네스

OWNER 12-12 22:26Z 지시. 결정 D-1340~D-1349(사용: D-1340·D-1341·D-1342). 작업 기록 `docs/context/tasks/HARNESS-ENGINEERING-1.json`. 원본 정책 `harness/policy.json`, 지침 AGENTS.md §16.

목표는 OWNER가 기술 세부·병합·반복 승인을 직접 결정하지 않아도 되는 구조다. 지침 문장을 늘리는 대신 **판정 코드·시험·CI·시작 절차**로 강제하고, 강제할 수 없는 곳은 강제된다고 쓰지 않는다.

## 1. 만든 것

| 구성 | 위치 | 하는 일 |
|---|---|---|
| 정책 원본 | `harness/policy.json` | 영구 원칙 10개, 명령·파일 규칙, PR 게이트, 사건 분류. AGENTS §16 원칙 목록은 여기서 생성 |
| 판정 엔진 | `scripts/harness/engine.mjs` | `classifyCommand`·`classifyEdit`·`classifyPr`(순수 함수). 결정 allow / verify / ask_owner / block |
| 판정 CLI | `scripts/harness/policy.mjs` | `command`·`edit`·`pr <번호>`·`principles --check/--write`·`rules`. Hook이 안 도는 스레드가 쓰는 입구 |
| Hook 어댑터 | `scripts/harness/hook.mjs` + `.claude/settings.json` | SessionStart 브리핑, PreToolUse(Bash·Edit·Write·MultiEdit) 차단·확인·알림. 오류는 fail-open |
| 시작 브리핑 | `scripts/harness/start.mjs`, skill `harness-start` | 원칙·브랜치 작업 기록·진행 작업·열린 사건·(선택) 같은 파일을 건드리는 열린 PR |
| Chrome 우선 절차 | skill `chrome-admin-task` | Chrome으로 조회·설정·토큰 발급, 비밀 값 입력·로그인만 OWNER |
| 자체 개선 | `scripts/harness/incident.mjs`, `docs/harness/incidents.jsonl`, skill `harness-retro` | 사건 분류(카테고리·원인)·기록·재발 방지 순서 |
| 검토 에이전트 | `.claude/agents/policy-reviewer.md` | 읽기 전용(Edit·Write 없음) 위험도·정책 판단. 승인 권한 없음 |
| 병합 연동 | `scripts/ci/pr-risk.mjs`(보호 경로 high), `scripts/ci/merge-readiness.mjs`(`owner-approval-missing`) | 정책·권한 파일은 독립 검증. 권한 확대, 약화(권한·`protectedPaths`·규칙·시험 assertion·CODEOWNERS 축소, 보호 파일 삭제, 엔진·Hook 기존 코드 변경), 신규 비용은 OWNER 표식 |
| 코드 소유자 | `.github/CODEOWNERS` | 보호 경로 변경에 OWNER 리뷰 자동 요청(필수화는 제안 §6) |
| 지표 | `scripts/harness/metrics.mjs`, `docs/harness/metrics/` | 작업 기록·사건·GitHub 사실, 측정 못 한 값은 미측정 |
| 시험 | `tests/harness.test.ts`(56건) | 명령 표, 파일 규칙, PR 게이트, 병합 대기, Hook 출력, 원본 일치, 사건 로그 |

위험 등급: **low** 조회·검색·일반 코드·문서·시험·빌드·브랜치·PR·Preview·무료 API·브라우저 조회는 자동. **medium** 주요 기능·의존성(`npm install <패키지>`)·병합(`gh pr merge`)·배포 설정은 `verify`, 곧 독립 검증과 `merge-readiness` 통과 뒤 진행. **high** 권한·승인 정책·민감 정보·신규 비용·삭제·운영 변경은 `ask_owner` 또는 `block`, 플랫폼 확인을 우회하지 않는다. 규칙 전체는 `node scripts/harness/policy.mjs rules`.

## 2. 조사 결과: 웹에서 실제로 적용되는 것

Claude Code 공식 문서(cloud sessions·cloud environments·projects·hooks, 2026-12-12 조회) 기준.

| 항목 | Project 클라우드 스레드(이 프로젝트의 일반 스레드) | 단독 클라우드 세션(저장소 1개) | CLI·Remote Control |
|---|---|---|---|
| CLAUDE.md, `.claude/rules/` | 적용 | 적용 | 적용 |
| skills·agents·commands | 적용(일부 경우 제외) | 적용 | 적용 |
| `.claude/settings.json` Hook | **미적용** | 적용 | 적용 |
| 권한 규칙 | **미적용**(auto mode와 스레드 안 승인에 의존) | deny·ask 적용, **allow 미적용** | 적용 |
| `env`, `.mcp.json` | **미적용** | `.mcp.json` 적용 | 적용 |
| 커넥터·Chrome 도구 | 계정 연결분 사용 | 〃 | 로컬 |

- 환경(`Default`·`YachtLab` 두 개 저장됨)의 네트워크 허용·환경 변수·네트워크 시크릿·setup script는 스레드가 아니라 환경 설정이다. 시크릿 값은 환경 화면에서 OWNER가 직접 저장한다.
- 결론(D-1341): 일반 스레드의 강제는 시작 skill, `policy.mjs`, CI·병합 검사다. Hook은 CLI·Remote Control·단독 세션의 추가 방어선이다. 이 스레드에서 Hook 동작은 실측하지 못했다(설정을 세션 시작 뒤에 바꿨다). 새 스레드 확인: `echo $HARNESS_PROBE_TOKEN`을 실행해 `[하네스 secret-print]`로 거부되면 Hook이 도는 것이다.
- Auto mode는 이미 켜져 있다(스레드는 지원되는 모델에서 auto mode로 실행). 저장소 `allow` 규칙으로 프롬프트를 없애려는 시도는 클라우드에서 무시되므로 하지 않는다.
- 이미 있어 재사용한 것: `deploy.yml`·`ci-result`, D-143~145 Worker 자동·수동 배포, `policy-approvals.json`, inputs 레인, `task-state.mjs`, `YACHTLAB-VERIFY`, `merge-guard.yml`. 다시 만들지 않았다.
- OpenAI Harness Engineering 사례에서 가져온 원칙: 에이전트가 읽을 수 있는 저장소를 단일 원본으로 두고, 규칙은 기계가 검사하며, 반복 실패는 도구·시험으로 바꾼다. Codex 오케스트레이션은 D-146에 따라 쓰지 않고 독립 검증은 별도 Claude 검증 스레드가 맡는다.

## 3. 사례 분석: ART-PIPELINE-1에서 OWNER에게 간 것

| 지점 | 무엇이었나 | 분류 | 조치 |
|---|---|---|---|
| 토큰·계정 ID·네트워크 허용을 OWNER 수동 3단계로 안내 | Chrome 우선 원칙이 작업 시작 때 주입되지 않았다 | 정책·맥락 부족(H-001) | 원칙 단일 원본 + 시작 브리핑 + `chrome-admin-task`. 이후 Chrome으로 Free 플랜·계정 ID 확인, 읽기·편집 전용 새 토큰 발급, 환경 변수 등록까지 직접 처리 |
| 환경 수정 권한 프롬프트 2회 | 플랫폼 필수 확인 | 플랫폼(H-002), 우회 대상 아님 | 환경 변경을 한 번에 묶고 횟수는 측정만 |
| 토큰 값을 시크릿 칸에 붙여넣기 | AI가 비밀 값을 입력란에 넣지 못함 | 플랫폼(H-003), 우회 대상 아님 | OWNER 약 1분(추정). 대안은 §6-② 제안 |
| 새 세션에서 `doctor --live`·심해 생성 | 토큰 저장 뒤 자동 | 없음 | 이미 자동화됨 |

남은 OWNER 몫은 비밀 값 붙여넣기 하나다. 나머지는 자동화되어 있다.

## 4. 남아 있는 필수 승인(우회하지 않음)

`worker-production-approval` 클릭(D-143 범위), Google 재인증·패스키, 비밀 값 입력, 플랫폼의 환경 수정 권한 확인, 개인정보·결제·신규 과금 결정, 권한 확대·승인 규칙 약화(OWNER 표식), Ruleset·브랜치 보호 변경. 주관 품질(UI/UX·그래픽·조작감·재미)은 OWNER 판단(D-1180).

## 5. 개선 전후 측정(기준선 2026-12-12T22:34Z)

원자료 `docs/harness/metrics/2026-12-12-baseline.json`, 재측정 `node scripts/harness/metrics.mjs --md --out docs/harness/metrics/<날짜>.json`.

| 지표 | 기준선(개선 전) | 근거·구분 |
|---|---|---|
| 작업 기록 | 214건(done 102·in_progress 53·review 57), PR이 모두 병합됐는데 미완료인 오래된 기록 39건 | 측정 |
| 기록된 OWNER 질문·수동 개입 | 12건·2건 | 측정이지만 스레드 자기 보고(과소 가능) |
| OWNER 조작 대기 | 5건(원장 대조, CF 통계 토큰, 실기기 확인, PASS 승인, 테스트 연구실 배포) | 측정 |
| Worker 배포 자동 비율 | 65.3%(자동 성공 77 / 수동 성공 41, 최근 100회) | proxy |
| 수동 Worker 실행 | 54회 표본 | proxy(승인 클릭 상한 추정) |
| main CI 성공률 | 96% | 측정 |
| PR CI | success 44·cancelled 24·failure 4·action_required 26(전부 `automation/context-sync` 봇 PR) | 측정. 취소는 새 푸시로 대체, 봇 PR은 알려진 승인 대기라 실패율이 아님 |
| 병합 PR(최근 30) | 열림→병합 p50 77.8분, CI p50 21.6·p90 35.1분, 병합→Pages p50 6.7분 | 측정 |
| CI 낭비 | 취소 21.2%·실패 6.6%(PR 실행 198회) | 측정 |
| GitHub 자동 병합 플래그 비율 | 4.1%(병합 98건 중 4건) | proxy |
| 하네스 사건 | 3건(예방 가능 1, 플랫폼 2) | 이번에 처음 기록 |
| 새 정책을 과거 병합 40건에 적용(가정) | low 3·medium 22·high 15, OWNER 게이트 0, 보호 경로 0 | 가정 분류 |

**미측정**: OWNER 개입 시간, 플랫폼 프롬프트 횟수, 불필요했던 승인 횟수, 자동 복구 성공률, 작업당 재시도 횟수, 반복 오류율, 보안 정책 위반 차단 횟수(Hook 감사 로그는 세션 휘발성). 이 값들은 플랫폼이나 저장소가 기록하지 않는다. 사건 로그와 작업 기록 필드가 쌓이면 일부를 측정할 수 있다.

"개선 후" 값은 아직 없다. 병합 뒤 7일 창에서 같은 명령으로 재측정하고(작업 기록 next_steps), 측정 전에는 개선했다고 쓰지 않는다. 지금 확정된 개선은 구조적인 것뿐이다: 원칙의 단일 원본·시작 주입, 정책 파일의 독립 검증 강제, 권한 확대·약화·신규 비용의 OWNER 정지선, 사건의 분류·기록.

## 6. OWNER 승인이 필요한 제안(적용하지 않음, 한 번에 묶음)

1. ~~Ruleset Require review from Code Owners~~ **철회(D-1343)**: PR 작성자가 유일한 코드 소유자라 자기 승인 금지로 모든 PR이 막힌다. 대안은 보호된 채널 승인(Environment 승인 워크플로, [HARNESS-ENGINEERING-2](HARNESS-ENGINEERING-2.md)).
2. **토큰 없는 Workers AI 바인딩.** Worker에 `[ai]` 바인딩을 두면 API 토큰 붙여넣기가 필요 없다. `wrangler.toml` 변경이라 수동 Worker 승인과 `new-cost` 게이트 대상이고 서버 AI 폐기 방향(UX-AUDIT-1)과 맞는지 따져야 해서 제안만 한다. 지금 방식(토큰 1회 붙여넣기)도 OWNER 약 1분이다.
3. **프로젝트 지침 원칙 목록 갱신.** claude.ai 프로젝트 지침은 저장소 밖이라 에이전트가 고칠 수 없다. `node scripts/harness/start.mjs --principles` 출력을 §13 원칙으로 붙이면 세 곳(지침·AGENTS·policy.json)의 어긋남이 줄어든다. 어긋남은 자동 검사할 수 없다.
4. **환경 정리.** 저장소에 클라우드 환경이 `Default`와 `YachtLab` 두 개 있어 같은 설정을 두 곳에 해야 할 수 있다. 하나로 줄이는 것은 환경 설정 변경이라 OWNER 확인이 필요하다.

## 7. 알려진 한계

- 명령 규칙은 정규식이다. 방어선이지 샌드박스가 아니며 우회 가능한 형태가 있다. 시험 표에 없는 새 형태는 사건으로 기록하고 규칙을 추가한다.
- Hook의 `ask` 응답은 공식 문서 발췌에서 값 정의를 확인하지 못했다(`deny`·`allow`는 확인). 동작이 다르면 `deny`로 바꾸는 쪽이 안전하다(미검증).
- PR 게이트 내용 규칙은 diff의 추가·삭제 줄을 보는 휴리스틱이다. 새 권한 표현이 생기면 `prContentRules`에 추가한다.
- **OWNER 표식은 기술적 승인 증명이 아니다.** 작성자를 `author_association`으로만 판정하므로 에이전트가 OWNER 계정으로 쓴 댓글도 통과한다. "자기 승인 금지"는 운영 규칙이지 강제가 아니며, 강제 수단은 Code Owners 필수화가 아니라 보호된 채널 승인이다(D-1343, HARNESS-ENGINEERING-2).
- 게이트는 줄 수 비교 휴리스틱이다. 규칙을 지우고 다른 줄을 더하는 약화, 추가만으로 로직을 우회하는 변경은 게이트에 걸리지 않고 독립 검증·시험에 맡긴다. 게이트는 **base 쪽 스크립트**(merge-guard, 병합 전담의 main 체크아웃)가 판정하므로 PR이 자기 판정 코드를 바꿔 빠져나갈 수 없다.
- 이 PR 자체가 `scripts/ci/`와 정책 파일을 건드려 high이며 독립 검증이 필요하다. `deploy.yml`은 건드리지 않았다.
