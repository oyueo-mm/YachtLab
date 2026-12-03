# 작업 상태 기록 (docs/context/tasks)

세션 종료·컨텍스트 압축·사용량 제한·네트워크 단절 뒤에도 다른 Claude가 작업을 이어받을 수 있도록, 작업마다 **기계가 읽을 수 있는 상태 파일 하나**를 둔다(NEXT-1 4-G, D-147).

## 규칙

- 파일: `docs/context/tasks/<작업 ID>.json`, 예: `NEXT1-THUMB.json`. **자기 작업 파일만** 고친다.
- 기록은 작업 브랜치에 함께 커밋한다. 의미 있는 단계(구현·테스트·PR·CI·병합·배포)가 끝날 때마다 갱신한다. main에는 PR 병합과 함께 들어간다.
- 끝난 작업은 `status: "done"`, `remaining: []`로 두고 파일을 지우지 않는다(이력).
- **공개 저장소다.** 비공개 기획 원문, 보안 발견 상세, 시크릿, 개인정보, `/mnt/project-files/private*` 경로를 적지 않는다. 검사기가 흔한 형태를 거부한다.
- 검사: `node scripts/context/task-state.mjs check` (Context sync PR 검사와 `npm test`에서 실행).

## 재개 절차

1. `git fetch origin` 후 `node scripts/context/task-state.mjs remote` — 모든 원격 브랜치의 기록을 모아 작업별 최신 기록을 보여 준다.
2. 경고를 확인한다.
   - **active on several branches:** 같은 작업이 두 브랜치에서 진행 중 → 중복 실행. 하나를 멈추고 총괄에게 알린다.
   - **commit(s) after the record:** 기록 이후 커밋이 있다 → 기록이 낡았을 수 있다. 브랜치 HEAD·PR·CI를 직접 대조한 뒤 이어간다.
   - **recorded head is not on branch:** 기록한 HEAD가 브랜치에 없다(이력 재작성) → 실제 브랜치 상태를 우선한다.
3. 이어받는 스레드는 `thread`를 자기 스레드로 바꾸고 `updated_at`을 갱신한 커밋을 먼저 올린다(소유권 표시).

## 필드

| 필드 | 형식 | 뜻 |
|---|---|---|
| `schema` | `"yachtlab-task-v1"` | |
| `id` | `NEXT1-CONTEXT` 형식, 파일명과 같음 | 작업 ID |
| `goal` | 문자열 | 목표(완료 조건이 드러나게) |
| `cycle`, `track` | 문자열 | 예: `NEXT-1`, `THUMB` |
| `status` | `planned` `in_progress` `blocked` `review` `done` `abandoned` | `blocked`면 `blocked_by` 또는 `pending` 승인 필요 |
| `thread` | 문자열 | 담당 스레드 제목 |
| `branch` | 문자열 또는 `null` | 활성 작업 둘이 같은 브랜치를 쓰면 검사 실패 |
| `prs` | 번호 목록 | |
| `head` | 커밋 SHA 또는 `null` | 테스트로 **마지막으로 검증한** 코드 커밋(브랜치 HEAD와 같을 필요 없음. 기록 커밋 자체는 그 뒤에 온다). 검증하지 않은 커밋이 뒤에 쌓이면 remote가 "commit(s) after the record"로 알린다 |
| `last_success_step` | 문자열 | 마지막으로 성공한 단계 |
| `tests` | `[{name, result: pass / fail / skipped / not_run, sha?, url?}]` | 실제로 실행한 것만 `pass` |
| `depends_on` | 작업 ID 목록 | |
| `remaining` | 문자열 목록 | 미완료 작업 |
| `decisions` | `[{what, why, ref?}]` | 자율 결정과 근거 |
| `approvals` | `[{item, state: not_needed / pending / approved / rejected, ref?}]` | 승인 상태 |
| `next_steps` | 문자열 목록 | 다음 실행 단계(첫 항목이 요약에 표시) |
| `metrics` | `{owner_questions, manual_interventions}` | OWNER 질문 수·수동 개입 수(4-H 평가 지표) |
| `updated_at` | ISO UTC, 예 `2026-11-28T21:00:00Z` | 실제 기록 시각. 10분 넘게 미래면 검사 실패(remote가 가장 늦은 기록을 고르기 때문) |
| `blocked_by` | 문자열(선택) | |
| `wait` | 선택(DEVOPS-5·D-678) `{kind: external_reply / ci / dependency / user_action, detail, since?, action?, on?[]}` 또는 `null` | 진행 중 작업이 무엇을 기다리는지. `user_action`은 OWNER가 할 최소 조작 `action` 필수, `dependency`는 `on`(작업 ID) 필수, 끝난 작업(`done`·`abandoned`)에는 쓰지 않는다. `task-state.mjs waiting`이 종류별로 모은다 |
| `target_date`, `milestone` | 선택(DEV-DASHBOARD-1) `YYYY-MM-DD`, 문자열 | 관리자 개발 로드맵에 표시되는 목표일·마일스톤. 기록에 적힌 것만 보여 주고 추정하지 않는다 |
| `model_assignment` | 선택(DEVOPS-4) `{tier, model, effort, rationale, verified, risk?, usage_state?, escalations?[{from,to,why}]}` | 모델 배정. `tier`: opus-high·opus-xhigh·opus-medium·sonnet-medium·sonnet-low·haiku-low. `verified`: confirmed / unverifiable / mismatch(실행 모델을 `get_session`으로 대조). 재개·압축 뒤 먼저 확인. 집계: `task-state.mjs models`(추정) |

예시: [NEXT1-CONTEXT.json](./NEXT1-CONTEXT.json).
