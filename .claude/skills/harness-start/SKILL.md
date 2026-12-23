---
name: harness-start
description: 새 작업·스레드를 시작하거나 재개·압축 뒤 이어받을 때 가장 먼저 실행한다. 영구 원칙, 진행 중 작업, 열린 PR 겹침, 열린 하네스 사건을 확인한다.
---

# 작업 시작 브리핑 (HARNESS-ENGINEERING-1)

Project 스레드는 `.claude/settings.json`의 Hook을 실행하지 않는다. 그래서 SessionStart Hook이 하는 일을 이 skill이 대신한다. 시작·재개·압축 직후 한 번 실행한다.

1. `node scripts/harness/start.mjs --compact` — 영구 원칙 요약(원본 `harness/policy.json`, 전문은 AGENTS.md §16), 현재 브랜치의 작업 기록, 열린 하네스 사건.
2. 바꿀 파일이 정해졌으면 `node scripts/harness/start.mjs --compact --overlap <파일…>` — 같은 파일을 건드리는 열린 PR을 찾는다. 겹치면 그 스레드와 조율하고 중복 구현을 하지 않는다.
3. 이어받는 작업이면 `git fetch origin && node scripts/context/task-state.mjs remote`, 이어서 `task-state.mjs resume <ID>`.
4. 결정 번호는 POLICIES §3 예약표에서 확인한다. 기존 결정(POLICIES·decisions)과 충돌하면 새 결정으로만 바꾼다.
5. 막힌 일은 OWNER에게 가기 전에 5단계(기승인? 정책에 답? 위임 범위? 조사로 풀리나? 실제 OWNER 권한 필요?)를 거친다. 브라우저 관리 작업이면 `chrome-admin-task` skill로 직접 처리한다.

위험한 명령·파일 수정 앞에서는 `node scripts/harness/policy.mjs command '<명령>'` 또는 `edit <경로>`로 판정을 본다(종료 코드 3=OWNER 승인 필요, 4=차단). PR이 정책·권한 파일을 건드리면 high 위험이고 독립 검증이 필요하다.

이 skill은 권한을 넓히지 않는다. 판정이 ask_owner·block이면 우회하지 말고 필요한 조작만 묶어 OWNER에게 요청한다.
