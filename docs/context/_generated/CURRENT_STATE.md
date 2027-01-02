# YachtLab 현재 코드 상태 (자동 생성)

> 이 문서는 GitHub Actions 또는 node scripts/update-context.mjs --write 실행으로 생성됨. 수동으로 수정하지 마세요.
> **성능 주장은 여기서 생성하지 않습니다.** 자세한 출처와 한계는 [검증 결과](../RESULTS.md)를 확인하세요.

## 코드에서 확인한 게임 설정

- 게임 규칙: [src/engine.ts](../../../src/engine.ts) (여기에는 12개 카테고리, 상단 63점 +35, 스트레이트 15/30점 등 계산 코드가 있음).
- 선언된 카테고리 수: **12개**.
- 카테고리: aces · deuces · threes · fours · fives · sixes · choice · four · full · small · large · yacht.
- package.json: yachtlab / 1.0.0 / module.

## 실제 소스에서 읽은 AI 모델 목록

| 모델 | 소스 확인 |
|---|---|
| Random | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |
| Greedy | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |
| Expectimax | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |
| MCTS | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |
| PPO | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |
| DP Expert | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |
| Win DP | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |
| Win DP v2 | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |
| Win DP v4-D | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |
| Distilled Policy | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |
| Distilled PPO | [src/algorithm-list.ts](../../../src/algorithm-list.ts) |

- 나열된 모델 수: **11개**. 이는 소스에서 선언된 목록이며, 조건부 등록 여부 및 실제 모델 평가 결과를 뜻하지 않음.
- 연구용 별도 탐색/학습 모듈은 공개 AI 목록에 포함되지 않을 수 있음. [기법 도감](../TECHNIQUES.md) 참고.

## 작업 상태 기록 (main에 병합된 것)

- 원본: [docs/context/tasks/](../tasks/README.md). 진행 중인 브랜치의 기록은 `node scripts/context/task-state.mjs remote`로 확인.

| 작업 | 상태 | 브랜치 | PR | 갱신 | 다음 단계 |
|---|---|---|---|---|---|
| ACHIEVE-2 | done | claude/project-thread-f0z6b6 | #213 | 2026-11-30T23:08:07Z | 없음(완료) |
| ACHIEVE | done | claude/project-thread-n5vkdb | #181 | 2026-11-30T23:07:12Z | 없음(완료) |
| ACTIVATE-ONB-REF-1 | done | claude/project-thread-m9001t | #772 | 2026-12-21T08:59:01Z | PR 생성 |
| ADMIN-2 | done | claude/project-thread-f1v7rg | #200 #228 #233 #235 | 2026-11-30T23:08:07Z | 후속 작업은 ADMIN-3. 운영 배포·실서비스 검증은 병합 스레드 담당(트랙 A) |
| ADMIN-3 | done | claude/project-thread-f1v7rg | #239 | 2026-11-30T23:08:07Z | (ADMIN-2에서 이월) D-234 일반 회원 토큰 공유 github.io origin은 미확정 보안 개선 항목 — 착수 시 새 작업 기록 |
| ADMIN-4 | done | claude/project-thread-4eg0r6 | #250 #251 #252 #253 #255 #258 | 2026-11-30T23:07:55Z | 실기기(iPhone Safari) 패스키 로그인 확인은 DEVICE-CHECK-1에서 관리 |
| ADMIN-4E | done | claude/project-thread-iyjmz3 | #253 | 2026-11-30T05:55:00Z |  |
| ADMIN-4FG | done | claude/project-thread-262z4x | — | 2026-11-30T05:55:00Z |  |
| ADMIN-4H | done | claude/project-thread-ro97ej | #252 | 2026-11-30T05:55:00Z |  |
| ADMIN-5 | done | claude/project-thread-u0aije | #277 | 2026-11-30T23:07:12Z | 없음(완료) |
| ADMIN-9 | review | claude/project-thread-beak3i | #792 #807 | 2026-12-22T12:27:00Z | PR 병합 후 연구실 스레드에 알림 |
| ADMIN-REPORT-1 | done | claude/project-thread-yd7q4z | #476 | 2026-12-04T03:30:00Z | PR CI·독립 검증 |
| ADMIN-TEST-CENTER-1 | in_progress | claude/project-thread-wf6wdn | #508 | 2026-12-04T13:45:00Z | PR CI·독립 검증·병합 |
| AI-BOARD-SWITCH | in_progress | claude/project-thread-xrug2q | — | 2026-12-01T23:24:53Z | PR 후 YACHTLAB-VERIFY |
| AI-MULTI-1 | review | claude/project-thread-g6gv55 | — | 2026-12-01T13:37:37Z | PR #363 병합 |
| AI-SOCIAL-1 | review | claude/project-thread-5v9ptg | — | 2026-12-01T17:52:25Z | PR → ci-result → 독립 검증(medium) |
| AI-STATUS-ALIGN | done | claude/project-thread-rc2hir | #314 | 2026-12-01T00:55:00Z | PR CI |
| ANALYTICS-1 | in_progress | claude/project-thread-yqvty2 | #278 #282 #310 | 2026-12-01T01:25:44Z | main 병합 후 CI |
| ANALYTICS-2 | in_progress | claude/project-thread-aab2ks | #275 #287 | 2026-11-30T23:07:55Z | 호출 지점·관리자 화면 연결은 대기 없이 진행 |
| ANALYTICS-3 | in_progress | claude/project-thread-2574gx | — | 2026-12-02T05:35:04Z | PR 후 독립 검증(개인정보·보안·정확도) |
| ARCADE-REBUILD-1 | review | claude/project-thread-vfm0oo | — | 2026-12-13T10:17:10Z | PR 병합 뒤 Pages 배포 확인 |
| ART-HARNESS-1 | in_progress | claude/project-thread-hlb1ge | #845 #846 #853 | 2026-12-24T03:44:00Z | 기록 PR CI와 병합(병합 스레드) |
| ART-METAL-1 | done | claude/project-thread-q9hyua | #630 | 2026-12-13T12:49:26Z | 후속 조정은 BOARD-TUNING-1-METAL 및 OWNER 시각 판단 뒤 새 작업으로 |
| ART-NEXT-GEN-1-ENGINE | done | claude/project-thread-7z52v3 | #610 | 2026-12-12T19:25:00Z | 병합 완료(PR #610). 후속: ART-TRACK-B-1 |
| ART-NEXT-GENERATION-1-SHOP | in_progress | claude/project-thread-52ul3l | — | 2026-12-13T16:01:34Z | PR(D-1323 아케이드 전설) CI·독립 경제 검증·병합 |
| ART-PIPELINE-1 | in_progress | claude/project-thread-qcl4q7 | — | 2026-12-14T12:57:30Z | 12-23 ~06:30Z 이후 무료 한도 확인(cli doctor --live 탐침): 심해·바다·아케이드 오버레이를 추상 빛·그림자 무늬로 다시 생성, 같은 시점 Lv.1/2/3 전체 보드 캡처로 재평가 |
| ART-RESET-1-LEVEL-BG | done | claude/project-thread-uy97ct | #606 | 2026-12-12T08:05:00Z | 35종 전수 경로·캡처 비교는 TRACK-D 후속 |
| ART-RESET-1-PIPELINE | done | claude/project-thread-7z52v3 | #607 | 2026-12-12T10:27:00Z | 병합 완료(PR #607). 후속: ART-NEXT-GEN-1-ENGINE |
| ART-TRACK-B-1 | in_progress | claude/project-thread-7z52v3 | — | 2026-12-12T19:25:00Z | PR → ci-result → 독립 검증 → 병합 → OWNER 에셋 도착 시 연구실 통합 |
| ATTR | done | claude/project-thread-6kmqtd | #177 | 2026-11-29T09:22:00Z | 없음 (새 보안 이상 징후가 있을 때만 재개) |
| BOARD-ART-1 | review | claude/project-thread-q3yzxk | #482 #489 | 2026-12-03T15:52:24Z | OWNER 선택 수신 |
| BOARD-ART-REBUILD-3-SEA-CHART | review | claude/project-thread-10x97t | — | 2026-12-13T17:29:39Z | PR 병합 뒤 Pages 배포 확인 |
| BOARD-ART-REBUILD-3-ZEN | in_progress | claude/project-thread-d9sg4y | — | 2026-12-13T17:39:35Z | PR 생성 후 CI·독립 검증 대기 |
| BOARD-FALLBACK-1 | in_progress | claude/project-thread-hvnts6 | #649 | 2026-12-13T21:25:15Z | 후속 PR 독립 검증·병합 |
| BOARD-FEEDBACK-1 | review | claude/project-thread-1ulkmg | — | 2026-12-08T19:40:00Z | CI 통과 확인 후 병합 전담이 병합 |
| BOARD-SPACE-3 | done | claude/project-thread-s7d8ev | #452 | 2026-12-03T00:15:00Z | 후속 후보: 3·4인 온라인 세로 폰의 도킹형 점수 시트 스플리터, 실기기 확인(OWNER) |
| BOARD-TUNING-1-METAL | in_progress | claude/project-thread-q9hyua | — | 2026-12-13T12:48:32Z | PR → ci-result → 병합 → Pages |
| BOARD-TUNING-1-SHIMMER | review | claude/project-thread-cd10yq | — | 2026-12-13T12:55:00Z | CI 통과 후 병합, 배포 확인 |
| BOARD-TUNING-2-ICE | review | claude/project-thread-c0jlba | — | 2026-12-13T16:07:51Z | PR CI 후 독립 검증, 병합 순서는 병합 전담 |
| BRAND-2 | review | claude/project-thread-i3s25e | — | 2026-12-01T20:41:55Z | PR CI·독립 검증 후 병합 |
| BUG-ECON-ABUSE | in_progress | claude/project-thread-o75wcc | #283 #292 #294 #295 | 2026-11-30T23:07:55Z | EA 운영 검증을 사용자 조작 없이 진행하고 결과를 기록 |
| BUG-INVITE-UI | done | claude/project-thread-tb7g3o | #262 | 2026-11-30T23:07:12Z | 실기기 확인은 DEVICE-CHECK-1에서 관리: 태블릿 친구 초대 팝업 |
| BUG-OFFLINE-PROGRESS | done | claude/project-thread-a9uzwj | #280 | 2026-11-30T10:17:45Z | 후속은 프로필 통계 서버 집계값(ANALYTICS)과 TRACK G(별도 OWNER 승인) |
| BUNDLE-BUDGET-1 | done | claude/project-thread-ee0p9v | #719 | 2026-12-16T11:11:10Z |  |
| BUNDLE-BUDGET-CI-1 | planned | — | — | 2026-12-16T11:11:10Z | #717·#651 정리 확인 |
| BUSINESS-CONTINUITY-1 | review | claude/project-thread-sru6s2 | — | 2026-12-15T01:29:01Z | 외부 계정 현황 확인 항목 회수(공개 문서 §7) |
| CAFE-1 | in_progress | claude/project-thread-2pl617 | #628 | 2026-12-13T10:17:56Z | CI·독립 검증(medium) 뒤 병합 |
| CELESTIAL-INFERNAL-1 | in_progress | claude/project-thread-06m3av | #862 #866 #868 #869 #875 #883 | 2026-12-24T12:15:00Z | 미측정으로 남긴 것: 실기기 GPU 프레임·메모리·발열 |
| CF-ANALYTICS-1 | in_progress | claude/project-thread-gkirq8 | #526 #532 #539 | 2026-12-06T11:11:40Z | 분석 종합 PR 병합 |
| CHAT-CATALOG-2 | in_progress | claude/project-thread-ccaxt1 | #378 | 2026-12-02T00:40:00Z | Pages 배포 완료 확인 |
| CHAT-SHEET-FIX | done | claude/project-thread-7bh2dd | #352 | 2026-12-01T13:04:08Z | 없음(완료) |
| CI-BUDGET-1 | in_progress | claude/project-thread-yrvjcj | #918 | 2026-12-29T19:04:00Z | PR·독립 검증 |
| CI-FIX-546 | review | claude/project-thread-7mb8bs | — | 2026-12-07T14:08:36Z | 크레인 시험 패치를 PR #546 브랜치에 적용 |
| CI-SHARD-GFX-1225 | in_progress | claude/project-thread-ib7t2o | #907 | 2026-12-25T06:12:15Z | 보안·고위험 검증 뒤 병합 담당에게 전달 |
| COLLECTION-2-ARCADE-NAUT | done | claude/project-thread-7uzk29 | #483 | 2026-12-03T12:00:00Z |  |
| COLLECTION-2-INK | review | claude/project-thread-7uzk29 | — | 2026-12-03T12:00:00Z | PR → ci-result → 독립 검증 → 병합 |
| COLLECTION-4-GOLD-NEON | review | claude/project-thread-xoy86f | — | 2026-12-11T16:12:17Z | PR 생성·구독 |
| COLLECTION-6-MARBLE-XMAS | in_progress | claude/project-thread-3xc1tl | — | 2026-12-13T12:55:58Z | 전체 시험 → PR → 보안·경제 독립 검증 |
| COMBO-QUEST-1 | in_progress | claude/project-thread-ukx1d8 | #332 #338 #344 | 2026-12-01T13:50:51Z | 배포 후 실서비스 확인 |
| COMMERCIAL-1-B | review | claude/project-thread-hnxgxp | — | 2026-12-14T13:11:22Z | 게임위 Q3 회신 반영 |
| COMMERCIALIZATION-1-ADS | in_progress | claude/project-thread-clqbz1 | #663 #669 | 2026-12-15T12:23:56Z | 처리방침 광고 문구 개정안을 C와 조율 |
| COMMERCIALIZATION-1-C | review | claude/project-thread-wqtvnj | #664 | 2026-12-21T23:02:50Z | OWNER: 운영자 값(이름·시행일)과 Cloudflare 로그인 → LEGAL_* 변수 등록(Chrome) |
| COMMERCIALIZATION-1-D | review | claude/project-thread-4x3opx | — | 2026-12-14T11:55:04Z | 병합 뒤 Usage watch 수동 실행으로 실제 API 응답 검증, 행 쓰기 지표 추가 |
| COMMERCIALIZATION-1-E | in_progress | claude/project-thread-n4zs0o | #659 #681 | 2026-12-15T05:37:32Z | PR #659 CI 통과 확인 |
| COMMERCIALIZATION-1-G | review | claude/project-thread-8envl2 | #661 | 2026-12-14T11:57:16Z | PR #661 CI·병합 |
| CONTEXT-DIET-1 | review | claude/project-thread-yqpcjd | — | 2026-12-23T09:58:27Z | 검증 스레드에 요청 |
| COPY-CLEANUP-1 | in_progress | claude/project-thread-o9hpfg | — | 2026-12-01T14:55:37Z | 검증 실행 |
| COSMETIC-COLLECTION-2-ZEN-CAFE | done | claude/project-thread-inctg5 | #481 | 2026-12-04T03:30:00Z | PR CI |
| COSMETIC-PERF-1 | done | claude/project-thread-mw1hzy | #370 | 2026-12-02T01:19:43Z |  |
| CRANE-INIT-STABLE-1 | in_progress | claude/project-thread-2q7ihx | — | 2026-12-15T20:10:00Z | PR·CI·독립 검증·병합 |
| CUSTOMER-FEEDBACK-1 | in_progress | claude/project-thread-jblwt1 | — | 2026-12-03T10:30:00Z | PR 병합(low 위험, CI만) |
| DAILY-2 | done | claude/project-thread-waozk5 | #225 #311 | 2026-12-01T08:19:38Z | 랭킹 켜기·연습 3/참가 200 조정은 관찰 1주 뒤 별도 PR(DAILY-REWARD-1 이후) |
| DAILY-NEXT-1-RANKING | review | claude/project-thread-0wwjsq | — | 2026-12-13T16:32:57Z | PR 열고 보안·경제 검증 스레드에 YACHTLAB-VERIFY 요청 |
| DAILY-NEXT-1B | review | claude/project-thread-9qriyl | — | 2026-12-13T16:25:19Z | PR CI 결과 확인 |
| DAILY-PUZZLE-COMPACT-1 | done | claude/project-thread-exlq64 | #533 | 2026-12-06T12:36:32Z |  |
| DAILY-PUZZLE-LOOK-1 | done | claude/project-thread-exlq64 | #529 | 2026-12-06T10:20:24Z | CI → 독립 검증 → 병합 |
| DAILY-PUZZLE-PVP-1 | in_progress | claude/project-thread-wuj21c | — | 2026-12-02T00:33:25Z | PR 생성 → 독립 검증 요청 → #393 병합 뒤 UI 분기 PR |
| DAILY-REWARD-1 | in_progress | claude/project-thread-waozk5 | #337 #343 | 2026-12-01T12:55:00Z | #343 병합 대기(검증 중이라 push 보류) |
| DAILY-UX-3 | done | claude/project-thread-30wjfs | #545 | 2026-12-07T08:37:38Z |  |
| DAILY-UX-4 | review | claude/project-thread-30wjfs | — | 2026-12-07T14:38:59Z | 독립 검증 → 병합 |
| DAILY-UX-4B | review | claude/daily-ux-4-scatter-test | — | 2026-12-07T15:46:59Z | PR #549 병합 뒤 병합 |
| DAILY-UX-5A | review | claude/daily-ux-5-splitter | — | 2026-12-07T20:40:40Z | 독립 검증·병합 |
| DAILY-UX-5B | review | claude/daily-ux-5-profile | — | 2026-12-07T20:45:45Z | 독립 검증·병합 |
| DAILY-UX-5C | review | claude/daily-ux-5-home | — | 2026-12-07T21:06:59Z | 5B(#557) 병합 뒤 병합 |
| DAILY-UX-5D | review | claude/daily-ux-5-archive | — | 2026-12-07T21:10:31Z | 5C(#558) 병합 뒤 병합 |
| DESIGN-REVIEW-1 | in_progress | claude/project-thread-d3lase | #824 #828 #829 #832 #834 #837 #856 #861 | 2026-12-23T16:25:00Z | PC 총점 이름 색 PR 병합·배포 뒤 라이브 확인 |
| DEV-DASHBOARD-1 | review | claude/project-thread-y1tv7q | #417 | 2026-12-03T06:25:00Z | PR 후 YACHTLAB-VERIFY |
| DEVICE-CHECK-1 | blocked | — | — | 2026-11-30T23:07:55Z | OWNER가 확인할 때 실패한 항목 번호만 알려 주면 해당 기능 작업을 새로 연다 |
| DEVOPS-10 | in_progress | claude/project-thread-hf8fc9 | #886 | 2026-12-24T13:32:00Z | 후속 PR CI·독립 검증·병합 |
| DEVOPS-2 | done | claude/project-thread-tbjm2i | #198 #206 #210 | 2026-11-29T16:50:00Z |  |
| DEVOPS-3 | done | claude/project-thread-fuxk5i | #269 | 2026-11-30T23:07:12Z | 없음(완료) |
| DEVOPS-4 | done | claude/project-thread-866x7y | #285 | 2026-11-30T23:07:12Z | 없음(완료) |
| DEVOPS-5 | in_progress | claude/project-thread-ngka83 | #299 #300 #306 | 2026-12-01T06:20:03Z | PR 검증·병합, 이후 새 결정은 decisions/ 파일로 |
| DEVOPS-6 | in_progress | claude/project-thread-yussgl | #369 | 2026-12-01T15:40:33Z | PR 생성 → 독립 검증 요청 → 병합 → 병합 전담에 plan·drain 사용법 전달 |
| DEVOPS-7 | in_progress | claude/project-thread-s4tcjt | #560 #562 #563 #564 #692 #695 #701 #703 | 2026-12-16T09:09:05Z | OWNER 승인 대기 항목은 최종 보고에 묶어 전달 |
| DEVOPS-8 | in_progress | claude/project-thread-2rjhxf | #583 #584 #600 #604 | 2026-12-15T11:16:41Z | play-stats 시계 고정 수정 병합 뒤, 시계 +120일 점검에서 나온 잠복 시험(고정 날짜+실제 시계) 분류·정리 |
| DEVOPS-9 | done | claude/project-thread-hf8fc9 | — | 2026-12-24T07:40:55Z | 병합 뒤 시간 실측은 DEVOPS-10에서 이어서 확인 |
| DICE-AFTER-RECORD | done | claude/project-thread-imdf13 | #232 | 2026-11-29T23:07:24Z | 실기기 확인은 OWNER 실기기 점검표 항목으로 남김 — 미검증 |
| DICE-BOUNDS-MOBILE | done | claude/project-thread-imdf13 | #296 | 2026-11-30T15:54:13Z | PR → CI → 독립 검증 → 병합 → 배포(병합 스레드) |
| DICE-GFX-1 | done | claude/project-thread-exlq64 | #540 | 2026-12-07T05:29:48Z |  |
| DICE-GFX-2 | review | claude/project-thread-exlq64 | — | 2026-12-07T05:29:48Z | CI → 독립 검증 → 병합 |
| DICE-HIT-MARGIN-1 | review | claude/dice-hit-margin-320 | — | 2026-12-07T16:25:27Z | 독립 검증 → 병합 |
| DICE-PHYSICS-2 | done | claude/project-thread-imdf13 | #237 | 2026-11-30T00:52:39Z | 실기기 체감·지연은 OWNER 실기기 점검표 항목 — 미검증 |
| DICE-PIP-CONTRAST-1 | done | claude/project-thread-exlq64 | #524 | 2026-12-06T08:14:48Z |  |
| DICE-RECOVERY | done | claude/project-thread-imdf13 | #226 | 2026-11-29T21:49:00Z | 실기기(모바일 백그라운드 탭) 확인은 OWNER 실기기 점검표로 |
| DICE-SEL | done | claude/project-thread-vevu1t | #185 | 2026-11-30T23:07:12Z | 없음(완료) |
| DICE-SOUND-CAP | done | claude/project-thread-imdf13 | #249 | 2026-11-30T04:21:56Z | #247·#248은 새 CI 실행이 필요(병합 스레드) |
| DICE-STABILITY-2 | done | claude/project-thread-yqt132 | #334 | 2026-12-01T09:06:18Z |  |
| DIE-DESIGN-2 | done | claude/project-thread-nhrd3q | #409 | 2026-12-02T08:12:27Z | OWNER 모바일 실기기 체크리스트에서 이모티콘 프레임·음량·성능 확인 |
| DIE-DESIGN-3 | review | claude/project-thread-f85f5h | — | 2026-12-02T17:29:54Z | PR 생성 후 독립 검증 요청 |
| DIE-EMOTE-UNIFY-1 | review | claude/project-thread-tkc8uh | — | 2026-12-03T02:20:00Z | PR 생성 후 UI 검증 스레드에 요청 |
| DISCOVERY-1 | in_progress | claude/project-thread-feford | — | 2026-12-17T11:56:00Z | #752 검증 후 병합, 이후 새 스윕·하네스 PR 없음 |
| DOMAIN-1 | review | claude/project-thread-pr9vi5 | — | 2026-11-30T07:13:06Z | OWNER 승인 후 P1 코드 준비 PR 착수 |
| DOMAIN-2 | done | claude/project-thread-jvc42r | #322 #324 #348 #364 #379 | 2026-12-01T20:30:00Z | 후속(별도 작업): APP_URL 변경은 다음 수동 Worker 배포와 함께, deploy-site 공개 점검 URL을 site.config.json에서 읽기(고위험 워크플로라 묶어서) |
| DRAW-SOUND-1 | in_progress | claude/project-thread-mx4zaf | #891 | 2026-12-24T18:05:00Z | PR, 검증 요청 |
| DRAW-UI | review | claude/project-thread-lnnrsr | — | 2026-11-29T08:33:00Z | CI 확인 후 독립 검증 요청 |
| DRAW-UNL | done | claude/project-thread-k83l1j | #234 | 2026-11-30T23:07:12Z | 없음(완료) |
| ECON-PAIR-2 | in_progress | claude/project-thread-nzwd01 | — | 2026-12-02T12:07:46Z | PR 열기·독립 검증 요청 |
| ECON-PAIR-3 | in_progress | claude/project-thread-kms864 | — | 2026-12-03T10:50:00Z | 델타 검증 요청 |
| ECON-R | done | claude/project-thread-k83l1j | #217 | 2026-11-29T22:29:03Z |  |
| ECON-REVIEW-1 | review | claude/project-thread-1mt6nl | #767 | 2026-12-21T10:57:31Z | PR 리뷰·병합(문서·스크립트만) |
| ECONOMY-3 | review | claude/project-thread-rwp32i | — | 2026-11-30T06:58:17Z | OWNER 결정 카드 응답 대기 |
| EMOTE-SYMBOL-1 | in_progress | claude/project-thread-jshp6o | #404 | 2026-12-02T10:20:21.000Z | PR 생성 → CI → 독립 검증 → 병합 |
| ENGINE-NEXT-1 | review | claude/project-thread-yhcu4k | #576 | 2026-12-09T19:09:53Z | Ready 전환 후 CI·독립 검증(medium) |
| ENGINE-NEXT-2A | in_progress | claude/project-thread-0rbrkz | #580 | 2026-12-09T21:10:00Z | PR 생성 |
| ENGINE-NEXT-2B | in_progress | claude/project-thread-5ec7iu | — | 2026-12-09T20:41:08Z | PR 생성 후 ci-result 확인, 독립 검증 댓글 후 병합, Pages 배포 확인 |
| ENGINE-NEXT-3 | in_progress | claude/project-thread-3oo23s | — | 2026-12-10T05:06:00Z | PR 생성 → ci-result → medium 독립 검증(총괄에 요청) → 병합 → Pages 배포 확인 → 묶음 2 |
| ENGINE-NEXT-PERF-1 | in_progress | claude/project-thread-hf3903 | — | 2026-12-10T12:30:00Z | PR 생성 → ci-result → medium 독립 검증(총괄에 요청) → 병합 |
| FEEDBACK-1 | review | claude/project-thread-lpzvkw-2 | #333 | 2026-12-01T09:52:12Z | npm test·build 후 PR 생성 |
| FIRST-LOAD-2 | done | claude/project-thread-vezthx | #898 | 2026-12-25T02:22:39Z |  |
| FIRST-LOAD-3 | review | claude/project-thread-vezthx | #902 | 2026-12-25T02:22:39Z | 검증 뒤 병합 담당에게 인계 |
| FLAKY-E2E-1 | review | claude/project-thread-1yhq3n | #874 | 2026-12-24T05:03:51Z | 독립 검증 요청 후 병합 스레드에 전달 |
| FRIEND-ROOM-1 | done | claude/project-thread-s90lj2 | #787 #797 #804 | 2026-12-22T08:50:44Z |  |
| FX-2-COMBOS | done | claude/project-thread-imdf13 | #256 #265 | 2026-11-30T07:12:13Z | 실기기 체감·소리는 미검증(실기기 점검 때) |
| FX-2-SYNC | done | claude/project-thread-imdf13 | #276 | 2026-11-30T10:12:12Z | 실기기 체감은 미검증(실기기 점검 때) |
| GACHA-ART-FINAL | review | claude/project-thread-s0y4fh | — | 2026-12-04T11:16:34Z | 약한 기기 초기 하향 PR 병합(#497 병합 후) |
| GACHA-CRANE-1 | review | claude/project-thread-9msvej | #546 | 2026-12-07T13:58:00Z | CI ci-result 확인 |
| GACHA-CRANE-3 | done | claude/project-thread-tpw9ta | #570 #571 | 2026-12-08T11:35:09Z |  |
| GACHA-CRANE-4 | done | claude/project-thread-tpw9ta | #572 #573 #574 #581 | 2026-12-08T13:51:42Z |  |
| GACHA-CRANE-5 | done | claude/project-thread-8qv1fs | #594 | 2026-12-11T16:04:19Z |  |
| GACHA-CRANE-6 | in_progress | claude/project-thread-8qv1fs | — | 2026-12-13T08:21:32Z | PR A 병합 후 장착·연속 연출 PR |
| GACHA-FUN-2 | in_progress | claude/project-thread-5914oe | #410 | 2026-12-02T03:50:00Z | #410 병합 대기 → 새 브랜치에서 PR → 독립 검증 |
| GACHA-POOL-2 | in_progress | claude/project-thread-km6lmw | #448 | 2026-12-03T02:56:00Z | CI·독립 경제 검증 |
| GACHA-POOL-3 | review | claude/project-thread-o1r7go | #478 #494 | 2026-12-04T03:30:00Z | 독립 경제 검증 |
| GACHA-PRESENT-1 | done | claude/project-thread-exlq64 | #534 | 2026-12-06T12:59:30Z |  |
| GACHA-PRESENT-2 | done | claude/project-thread-exlq64 | #535 | 2026-12-06T16:00:19Z |  |
| GACHA-UX-3 | in_progress | claude/project-thread-2glrec | #453 #455 #457 | 2026-12-02T23:57:32Z | #457 병합(독립 검증·update-branch) |
| GFX-AUDIT-1225 | in_progress | claude/project-thread-4ao00w | #897 #901 | 2026-12-25T05:33:53Z | PR 검증·병합 |
| GRAPHICS-METHOD-1 | in_progress | claude/project-thread-rktktm | #840 #844 #849 #873 #880 #888 #890 | 2026-12-24T18:22:30Z | PR CI |
| GROWTH-ACTIVATE-1 | in_progress | claude/project-thread-n6518n | #515 | 2026-12-05T07:00:00Z | #515 독립 검증·병합 |
| GROWTH-ANALYTICS-1 | in_progress | claude/project-thread-tks01j | #470 #474 | 2026-12-03T13:14:09Z | PR 후 CI·독립 검증 |
| GROWTH-EXECUTION-1-SHARE | review | claude/project-thread-ndh49p | — | 2026-12-15T05:20:00Z | PR·CI·독립 검증(medium) |
| GROWTH-FIRST-1 | in_progress | claude/project-thread-aryost | #688 | 2026-12-16T13:10:00Z | PR 독립 검증·병합·배포 뒤 첫 수집에서 campaign groups 로그 확인 |
| HARNESS-ENGINEERING-1 | in_progress | claude/project-thread-n8y5tz | #619 #627 #658 #666 | 2026-12-23T09:37:59Z | 마케팅 스레드가 scripts/marketing/harness.mjs·CHANNELS.json·docs/growth를 위임에 맞춰 갱신하는지 확인(D-1534 5항) |
| HOME-COPY-2 | review | claude/project-thread-7vau3g | #431 | 2026-12-02T12:15:00Z | CI 초록이면 병합 스레드에 전달 |
| IN-APP-1 | in_progress | claude/project-thread-p578qp | — | 2026-12-11T15:59:39Z | 독립 검증 후 병합 |
| INK-LANDSCAPE-2 | review | claude/project-thread-1s18r6 | #632 | 2026-12-13T10:20:40Z | PR 생성 후 CI·독립 검증 대기 |
| INVENTORY-SLOT-1 | done | claude/project-thread-7bh2dd | #331 | 2026-12-01T09:19:57Z | 없음(완료). 경기 중 모바일 슬롯 탐색·장착 순서 변경 개선은 후속 |
| INVENTORY-SLOT-2 | done | claude/project-thread-7bh2dd | #350 | 2026-12-01T12:50:14Z | 없음(완료) |
| IOS-AUDIO-1 | in_progress | claude/project-thread-ltkzp7 | — | 2026-12-02T15:10:00Z | PR 생성 |
| IOS-AUTH-1 | in_progress | claude/project-thread-lhyae2 | — | 2026-12-02T15:30:00Z | PR 생성 → ios-compat 워크플로 결과 확인 → 검증 스레드 요청 → 병합 스레드에 긴급 큐 요청 |
| LAB-ADMIN-1 | in_progress | claude/project-thread-2phd8i | — | 2026-12-04T12:42:16Z | PR 생성 → 독립 검증 → 병합 → 수동 Worker 배포 → 실서비스 확인 |
| LAB-FIX-1-ONLINE-LAB-AUTH | in_progress | claude/project-thread-yp7gvg | — | 2026-12-08T03:55:00Z | PR 생성 → 독립 보안 검증 → 병합 → 운영 Worker 수동 배포 → 연구실 Worker 수동 배포 → 공개 점검 |
| LAB-INTEGRATED-1 | review | claude/project-thread-8ehypo | #791 | 2026-12-21T22:30:00Z | PR CI 확인 |
| LAB-UX-1 | review | claude/project-thread-art4nj | #850 #855 #860 | 2026-12-23T13:42:00Z | PR CI 확인 |
| LANG-EN-1 | in_progress | claude/project-thread-p6kkf1 | — | 2026-12-15T20:05:33Z | E0 PR 독립 검증·병합 |
| LEGAL-1 | in_progress | claude/project-thread-do6p7i | #267 | 2026-11-30T23:07:55Z | AGE-GATE-1과 정책 화면 이식 PR(대기 없이 진행) |
| LEGAL-2 | review | claude/legal-2-commercial | #302 | 2026-12-01T05:23:56Z | 게임위 회신을 받으면 프로젝트 파일 legal/에 저장하고 등급분류 경로·사업자등록 시점을 확정 |
| LOAD-1 | review | claude/project-thread-ad9bbo | — | 2026-12-01T13:13:30Z | PR 병합 후 OWNER 대시보드 수치 요청을 총괄이 취합 |
| MARKETING-KNOWLEDGE-1 | review | claude/project-thread-99ntd3 | #689 | 2026-12-23T14:05:00Z | PR 독립 검증(.claude 변경은 high) |
| MASTER-ROADMAP | in_progress | claude/project-thread-uz6mri-d650 | #264 #273 | 2026-12-01T23:41:41Z | 동기화 문서 PR 병합 후 트랙 변동 시 §0.5 해당 행만 갱신 |
| MOBILE-2 | done | claude/project-thread-p1yd4v | #207 | 2026-11-30T23:07:12Z | 실기기 확인은 DEVICE-CHECK-1에서 관리: 가로 모드 실기기 |
| MOBILE-3 | done | claude/project-thread-lt75b9 | #270 #297 | 2026-11-30T23:07:12Z | 실기기 확인은 DEVICE-CHECK-1에서 관리: 세로 경기 화면(안드로이드) |
| MOBILE-HOME | review | claude/project-thread-sd5kcd | — | 2026-11-29T10:16:07Z | Merge when CI is green (matching bar #176 already on main) |
| MOBILE-LAND | done | claude/project-thread-lehq2i | #173 #187 | 2026-11-30T23:07:12Z | 실기기 확인은 DEVICE-CHECK-1에서 관리: 가로 모드 휴대폰 |
| MOBILE-MATCH | done | claude/project-thread-avbfui | #176 | 2026-11-30T23:07:12Z | 없음(완료) |
| MOBILE-PERF-1 | in_progress | claude/project-thread-j35ta7 | #587 | 2026-12-12T08:32:44Z | 독립 검증(YACHTLAB-VERIFY, deploy.yml 변경 high) |
| MOBILE-PLAY-4 | done | claude/project-thread-xrug2q | #368 | 2026-12-01T15:10:57Z | 실기기 확인은 DEVICE-CHECK-1 |
| MOBILE-PWA | done | claude/project-thread-f52187 | #174 | 2026-11-30T23:07:12Z | 실기기 확인은 DEVICE-CHECK-1에서 관리: 설치 버튼·PWA |
| MOBILE-REGRESSION-1 | done | claude/project-thread-a12c8f | #376 #382 | 2026-12-02T03:54:39Z |  |
| MOBILE-REGRESSION-2 | done | claude/mobile-regress-2 | #406 #412 #413 | 2026-12-02T08:45:00Z | 실기기(iOS Safari·Android Chrome) 세로·가로·회전·꾸미기 조합은 OWNER 점검표 |
| MOBILE-REWARD | done | claude/project-thread-dixufb | #175 | 2026-11-30T23:07:12Z | 실기기 확인은 DEVICE-CHECK-1에서 관리: 출석·보상 화면 |
| MOBILE-S21-1 | review | claude/project-thread-c9q8pa | — | 2026-12-02T01:18:31Z | PR 열기 → CI → 독립 검증(별도 스레드) → 병합 전담 스레드가 병합·배포 |
| MOBILE-SHOP | done | claude/project-thread-9balp9 | #180 | 2026-11-29T10:10:00Z |  |
| MOBILE-UX | done | claude/project-thread-wwto8v | #243 | 2026-11-30T23:07:12Z | 없음(완료) |
| MONETIZATION-1 | review | claude/project-thread-eu82k5 | #321 | 2026-12-03T02:54:49Z | 게임위·개인정보위 회신 대기(외부) |
| MONETIZATION-2 | review | claude/project-thread-1o11kj | — | 2026-12-03T09:28:00Z | 게임위 회신·사업자등록 뒤 OWNER 승인 묶음(MONETIZATION-2 §8) |
| MULTI-ENGAGEMENT | review | claude/project-thread-29kpgd | — | 2026-11-30T10:45:00Z | PR 생성 |
| MULTI-REVIEW-1 | review | claude/project-thread-eo8bnf | — | 2026-12-02T17:43:50Z | PR 병합(문서·연구 코드만, Worker 배포 없음) |
| MULTI-REVIEW-2 | in_progress | claude/project-thread-s7q3w5 | — | 2026-12-03T02:20:00Z | PR → ci-result → UI 독립 검증 → 병합 스레드 |
| MULTI-UX | done | claude/project-thread-93k98p | #268 | 2026-11-30T23:07:12Z | 실기기 확인은 DEVICE-CHECK-1에서 관리: 폰 4인 칩 이름 가독성 |
| NATURE-CREATURES-1 | review | claude/project-thread-csbyyp | — | 2026-12-13T10:05:00Z | PR 생성 → ci-result → medium 독립 검증 → 병합 → Pages 확인 |
| NATURE-CREATURES-3 | done | claude/project-thread-7nn5gy | #835 | 2026-12-23T04:05:00Z | OWNER 연구실 선택 반영 |
| NATURE-WORLD-1 | done | claude/project-thread-7nn5gy | #847 | 2026-12-23T04:05:00Z |  |
| NATURE-WORLD-2 | done | claude/project-thread-7nn5gy | #848 | 2026-12-23T05:50:00Z |  |
| NATURE-WORLD-3 | done | claude/project-thread-7nn5gy | #852 | 2026-12-24T04:10:00Z | NATURE-WORLD-8에서 채택 적용 |
| NATURE-WORLD-8 | done | claude/project-thread-7nn5gy | #872 #878 | 2026-12-24T09:15:00Z |  |
| NATURE-WORLD-9 | in_progress | claude/project-thread-7nn5gy | #882 | 2026-12-24T10:53:11Z | PR, 독립 검증, 병합, 운영 확인 |
| NEON-REBUILD-1 | review | claude/project-thread-3ro66j | — | 2026-12-13T16:30:00Z | PR 병합 뒤 Pages 배포 확인 |
| NET-RECOVERY | review | claude/project-thread-9otnvx | — | 2026-11-29T19:47:30Z | PR 생성 → CI → QA-RECOVERY 독립 검증 → 병합 스레드 전달 |
| NEXT1-BRIDGE | abandoned | — | #159 | 2026-11-28T21:20:00Z | 없음. 재개 시 docs/operations/BRIDGE-CHATGPT-CLAUDE.md 참고 |
| NEXT1-CONTEXT | done | claude/project-thread-p90tbx | #155 | 2026-11-30T23:07:12Z | 없음(완료) |
| NEXT1-DEVOPS | done | claude/project-thread-2om3ja | #161 | 2026-11-30T23:08:07Z | 없음(완료) |
| NEXT1-DRAW | done | claude/project-thread-6r049j | #163 | 2026-11-30T23:07:12Z | 없음(완료) |
| NEXT1-GUEST-I | done | — | #165 | 2026-11-30T23:08:07Z | 없음(완료) |
| NEXT1-GUEST-R | done | claude/project-thread-yf5zpc | #165 | 2026-11-30T23:08:07Z | 없음(완료) |
| NEXT1-INV | done | claude/project-thread-fvtw67 | #156 | 2026-11-30T23:07:12Z | 없음(완료) |
| NEXT1-ITEM | done | claude/project-thread-b5jh7k | #160 | 2026-11-30T23:07:12Z | 없음(완료) |
| NEXT1-MATCH | done | claude/project-thread-sn8d9l | #154 | 2026-11-30T23:07:12Z | 없음(완료) |
| NEXT1-PREVIEW | done | claude/project-thread-i1vfa2 | #157 | 2026-11-30T23:07:12Z | 후속(Low, 선택): L-1 silenceSfx 범위 한정, L-2 효과음별 게이트 비용 측정 |
| NEXT1-REMATCH | done | claude/project-thread-mww1ag | #169 | 2026-11-30T23:07:12Z | 없음(완료) |
| NEXT1-REVIEW | review | claude/project-thread-hn13me | — | 2026-11-28T21:20:00Z | 총괄에 독립 검증 요청(PR, 브랜치, HEAD, 범위) |
| NEXT1-SOUND | done | claude/project-thread-hlblki | #167 | 2026-11-30T23:07:12Z | 실기기 확인은 DEVICE-CHECK-1에서 관리: 효과음 재생 |
| NEXT1-THUMB | review | claude/project-thread-41jbnr | — | 2026-11-28T21:15:00Z | Open PR and request independent verification |
| NEXT2-BUG-NAV | done | claude/project-thread-s3l6hl | #203 | 2026-11-30T23:07:12Z | 없음(완료) |
| NEXT2-BUG-REVIEW | review | claude/project-thread-oukz48 | — | 2026-11-29T15:00:00Z | PR 생성 |
| NEXT2-BUG-ROOM | done | claude/project-thread-ku1mh6 | #201 | 2026-11-30T23:07:12Z | 없음(완료) |
| NEXT2-CHAT-EQUIP | done | claude/project-thread-2srnck | #224 | 2026-11-30T23:07:12Z | 없음(완료) |
| NEXT2-FEEDBACK | done | claude/project-thread-cznsh6 | #202 | 2026-11-30T23:08:07Z | 없음(완료) |
| NEXT2-FX-BOARD | in_progress | claude/project-thread-szb56r | — | 2026-11-29T15:45:00Z | #211 병합 후 §6·§5·§5.1·§5.2 커밋을 main 위로 옮겨 후속 PR |
| NEXT2-ITEM | review | claude/project-thread-4pnkda | — | 2026-11-29T14:20:00Z | Open PR, ask the coordinator for independent verification, merge only via the merge thread |
| NEXT2-SEED | done | claude/project-thread-b33zjg | #204 | 2026-11-30T23:08:07Z | 없음(완료) |
| NEXT2-SOCIAL | in_progress | claude/project-thread-44tfke | — | 2026-11-29T15:10:01Z | PR → 코디네이터에 독립 검증 요청 → 병합 스레드 |
| NEXT2-UI3 | review | claude/project-thread-z43x2k | — | 2026-11-29T14:47:16Z | open PR and ask for independent verification |
| ONBOARDING-1 | done | claude/project-thread-m9001t | — | 2026-12-21T08:59:01Z | PR 생성 |
| ONBOARDING-2 | done | claude/project-thread-9akzni | #244 #248 | 2026-11-30T04:40:35Z |  |
| ONLINE-STABILITY-1 | done | claude/project-thread-ee0p9v | #716 | 2026-12-16T09:28:04Z |  |
| ONLINE-STABILITY-2 | review | claude/project-thread-ee0p9v | — | 2026-12-16T11:43:55Z | PR 병합 |
| OPS-ALERTS-1 | review | claude/project-thread-8dpx8u | — | 2026-12-21T12:10:27Z | #762 병합 뒤 브랜치를 main에서 다시 시작해 REPORT-EXPORT 커밋을 새 PR로 |
| OWNER-FEEDBACK-1216-PREVIEW-PHYSICS | done | claude/project-thread-iyjxtu | #712 #714 | 2026-12-16T16:33:44Z | OWNER 실기기 재확인(증상이 남으면 스크린샷과 보드 구역 data-board-gl 값) |
| PAGES-DECOUPLE-1 | in_progress | claude/project-thread-nb5dgi | #717 | 2026-12-16T20:42:40Z | 3단계: wait-pages·worker-public-checks 기준 주소를 공식 사이트로(수동 Worker 승인 묶음 대기열) |
| PASS-INSIGHT-1 | review | claude/project-thread-y8bovh | — | 2026-12-02T12:11:08Z | PR 독립 검증(위험도 low: 미연결 코드·문서)·병합 |
| PRICE-SNAP | review | claude/project-thread-9balp9 | — | 2026-11-29T10:05:00Z | PR 생성, CI 확인 |
| PROFILE-3 | review | claude/project-thread-o2woex | #914 | 2026-12-29T14:40:00Z | #913 병합 뒤 main 합치기 |
| PROFILE | done | claude/project-thread-ipz2m9 | #186 | 2026-11-30T23:07:12Z | 없음(완료) |
| PROMO-COPY-JA-EN | done | claude/project-thread-vsmsbe | #777 | 2026-12-21T21:23:18Z | 성장 스레드가 게시에 사용(영어·일본어 화면 공개 뒤, 원어민 검수 전) |
| PROMO-PACKAGE-1 | review | claude/project-thread-1djwde | — | 2026-12-15T06:10:00Z | PR 병합 |
| PUZZLE-4 | in_progress | claude/project-thread-uqkmvl | — | 2026-12-15T20:26:49Z | PR 생성·CI |
| PUZZLE-LAYOUT-1 | review | claude/project-thread-p8x83l | #501 | 2026-12-04T11:15:56Z | PR ci-result 후 병합 |
| PUZZLE-SEAL-1 | in_progress | claude/project-thread-jxu6nn | #912 | 2026-12-29T16:30:00Z | 2단계 PR 독립 검증·병합 |
| PUZZLE-UX-2 | done | claude/project-thread-5in162 | #393 #395 #401 | 2026-12-02T10:09:36Z | OWNER 실기기 확인 묶음에 퍼즐 화면·정답 팝업·결과 화면 포함 |
| QUEST-ACHIEVE-EXPAND-1 | review | claude/project-thread-ga42sx | #709 | 2026-12-15T20:52:53Z | 독립 검증 요청 |
| QUEST-WALLET | done | claude/project-thread-6ppbmy | #184 | 2026-11-30T23:07:12Z | 없음(완료) |
| QUICK-BAR-UX-2 | done | claude/project-thread-5akkm8 | #400 #411 | 2026-12-02T03:26:03.000Z |  |
| REC-SYNC | review | claude/project-thread-051awd | #182 #197 | 2026-11-30T23:07:55Z | 로그인 계정 실사용 확인(DEVICE-CHECK-1) 결과를 받은 뒤 수동 연결 버튼 제거 PR |
| REFERRAL-1 | done | claude/project-thread-m9001t | #770 | 2026-12-21T08:59:01Z | PR 생성 |
| REFERRAL-2 | review | claude/project-thread-m9001t | — | 2026-12-21T08:59:01Z | PR 생성 |
| REFERRAL-UI-1 | done | claude/project-thread-m9001t | #786 | 2026-12-21T08:59:01Z |  |
| REFERRAL-UI-2 | review | claude/project-thread-ae6qf3 | #911 | 2026-12-29T17:15:00Z | 일반 검증 담당에 대상 SHA 전달 |
| RESULT-LATENCY-1 | in_progress | claude/project-thread-kjd8u9 | #480 | 2026-12-03T14:09:11Z | UI 시험 → PR → 독립 검증 → 병합 전담 인계 |
| RESUME-1 | review | claude/project-thread-om33qb | #909 | 2026-12-25T06:58:56Z | 검증 담당 결과 확인 |
| RESUME-2 | review | claude/project-thread-a51b7k | #910 | 2026-12-25T12:23:47Z | 검증 담당 결과 확인 |
| REV-EDU | done | claude/project-thread-jizar9 | #191 | 2026-11-30T23:07:12Z | 없음(완료) |
| REV-MATH | done | claude/project-thread-fl86ce | #190 | 2026-11-30T23:07:12Z | 없음(완료) |
| REV-SCENE | review | claude/project-thread-1scjyr | #192 | 2026-11-29T10:25:00Z | CI ci-result 확인 |
| REV-UI | done | claude/project-thread-c68zc9 | #189 | 2026-11-30T23:07:12Z | 없음(완료) |
| REVIEW-SUMMARY-1 | review | claude/project-thread-icckxe | — | 2026-12-02T13:22:41Z | PR CI와 독립 검증 뒤 병합 |
| RULE13-ONLINE-CLIENT-1 | review | claude/project-thread-vxfpiw | #895 | 2026-12-24T23:44:32Z | PR·독립 검증 요청 후 병합 담당에게 넘기기 |
| RULES-TUTORIAL-1 | review | claude/project-thread-twt2vf | #788 #812 | 2026-12-22T12:15:00Z | 독립 검증 요청 |
| SECURITY-2 | review | claude/project-thread-ty208h | — | 2026-12-01T13:04:06Z | PR 검토·병합 후 MASTER-ROADMAP SECURITY-2 행 상태를 범위 설계 완료로 갱신 |
| SEO-2 | review | claude/project-thread-e42onk | #384 #392 #402 #407 | 2026-12-02T03:01:06Z | #392 독립 검증·병합 |
| SEO-AUTO-1 | done | codex/seo-index-watch-closeout | #518 | 2026-12-06T02:54:25Z |  |
| SEO-AUTO-4 | done | codex/seo-private-storage | #511 | 2026-12-06T02:30:04Z |  |
| SEO-CONTENT-1 | review | codex/seo-p0-content | — | 2026-12-05T02:59:38Z | PR의 필수 CI와 독립 검증 확인 |
| SEO-CONTENT-3 | done | codex/seo-research-discovery | #520 | 2026-12-06T08:01:26Z |  |
| SEO-GSC-1 | review | claude/project-thread-f5rmgx | — | 2026-12-04T17:56:41Z | 독립 보안 검증(YACHTLAB-VERIFY) |
| SEO-INDEXNOW-2 | in_progress | claude/project-thread-y8soa5 | #633 | 2026-12-13T14:08:37Z | merge-readiness 확인 후 병합 |
| SEO-INDEXNOW-ARTIFACT | done | codex/seo-indexnow-artifacts | #512 | 2026-12-05T12:58:31Z |  |
| SEO-TECH-2 | done | codex/seo-redirect-audit | #513 | 2026-12-05T12:58:31Z |  |
| SEO-TITLE-1 | review | claude/project-thread-7yq78q | #915 | 2026-12-29T15:13:54Z | 병합 담당에게 인계 |
| SERVER-AI-RETIRE-1 | in_progress | claude/project-thread-p27rwl | — | 2026-12-12T07:27:36Z | PR 생성 → ci-result → high 독립 검증 → 병합 → 수동 Worker 승인 |
| SHARE-FIX-1 | in_progress | claude/project-thread-y8owzb | — | 2026-12-02T12:08:27Z | 독립 검증 요청 |
| SHOP-FILTER-2 | done | claude/project-thread-7bh2dd | #341 | 2026-12-01T11:21:39Z | 없음(완료) |
| SHOP-FILTER-3 | done | claude/project-thread-sxtnx0 | #577 | 2026-12-09T21:12:00Z | 없음(완료) |
| SHOP-PC-1 | review | claude/project-thread-lla5ze | #472 | 2026-12-03T12:17:37Z | 후속 PR CI·검증·병합 |
| SHOP-PREVIEW-NEXT-1 | in_progress | claude/project-thread-f2ee73 | — | 2026-12-13T20:11:01Z | PR 생성 후 CI·독립 검증 대기 |
| SHOP-THUMB-BROKEN-1 | review | claude/project-thread-y3m4vz | — | 2026-12-21T22:25:00Z | PR 생성 |
| SHOP-UX-1 | in_progress | claude/project-thread-eu1pff | #694 | 2026-12-15T14:04:08Z | 후속 PR 병합 |
| SITE-RETAIN-1 | done | claude/project-thread-fjvhd3 | #859 | 2026-12-25T03:05:54Z |  |
| SOCIAL-CATALOG-3 | in_progress | claude/project-thread-jrui69 | — | 2026-12-02T02:12:14Z | PR 생성·CI·독립 검증 |
| SOCIAL-CATALOG-4 | done | claude/project-thread-fukhvh | #445 | 2026-12-03T02:06:51Z |  |
| SOCIAL-INVENTORY-2 | done | claude/project-thread-1k1u0e | #447 | 2026-12-03T05:47:59Z |  |
| SOCIAL-LATENCY-1 | in_progress | claude/project-thread-8byji6 | — | 2026-12-01T18:10:00Z | 전체 시험 후 PR 생성, 병합 스레드에 SHA 전달 |
| SOCIAL-SCALE-1 | in_progress | claude/project-thread-phvo5r | — | 2026-12-03T10:39:46Z | PR 생성 후 독립 UI 검증 요청 |
| SOCIAL-UX-3 | done | claude/project-thread-5akkm8 | #380 #387 | 2026-12-02T01:17:40.000Z | 실기기 검증은 OWNER 나중 확인 묶음(퀵바 높이·트레이·라벨)에 있음 |
| SPECTATE-2 | done | claude/project-thread-lun5bx | #254 #258 | 2026-11-30T23:07:12Z | 없음(완료) |
| TEST-DICE-RESIZE-1 | done | claude/project-thread-ib7t2o | #899 | 2026-12-25T06:12:29Z |  |
| TEST-LAB-1 | in_progress | claude/project-thread-cmdh8b | #403 #419 #422 #426 | 2026-12-02T12:10:00Z | #428 병합 |
| TOKEN-EFFICIENCY-1 | review | claude/project-thread-gaqylm | — | 2026-12-02T05:45:00Z | 독립 검증 요청 |
| TOOLTIP-2 | done | claude/project-thread-7bh2dd | #347 | 2026-12-01T11:54:38Z | 없음(완료) |
| TRACK-D-ENHANCE-1 | done | claude/project-thread-uy97ct | — | 2026-12-12T19:27:00Z | 후속은 TRACK-D-MOMENTS-1 |
| TRACK-D-MOMENTS-1 | review | claude/project-thread-uy97ct | — | 2026-12-13T08:07:44Z | PR 작성 |
| TUTORIAL-ACTION-1 | review | claude/project-thread-iyofah | #507 | 2026-12-04T12:55:00Z | 독립 검증(UI 스레드) → 병합 전담 스레드 |
| TUTORIAL-REAL-UI-1 | in_progress | claude/project-thread-8acutz | — | 2026-12-11T16:10:00Z | 독립 검증 |
| UI-P0-LAYOUT-1 | done | claude/project-thread-exlq64 | #527 | 2026-12-06T09:06:37Z |  |
| UI-UX-1 | in_progress | claude/project-thread-u8n826 | — | 2026-12-13T21:25:15Z | #722 병합 후 P2 PR |
| UX-AUDIT-1 | in_progress | claude/project-thread-3uzrze | #599 #603 #616 | 2026-12-13T08:08:31Z | F-04 PR 병합 후 F-11 프로필 빈 상태 문구, 로그인 상태 화면 점검 |
| VERIFY-LIVE | review | claude/project-thread-j3d80j | — | 2026-11-29T15:15:00Z | PR 열고 병합 스레드에 인계 |
| VISUAL-QA-1 | in_progress | claude/project-thread-ako6cx | #414 | 2026-12-02T01:50:00Z | 매트릭스 기록 반영 후 PR 생성, 독립 검증 요청 |
| VOC-1 | in_progress | claude/project-thread-jxv0cy | — | 2026-12-17T08:30:12Z | PR CI |
| VOLCANO-DESIGN-3 | done | claude/project-thread-mw1hzy | #388 | 2026-12-02T01:19:43Z |  |
| VOLCANO-FX-2 | done | claude/project-thread-m03j4h | #336 | 2026-12-01T14:10:00Z | (후속, 별도 작업) 실기기 FPS 측정 — 미측정 |
| WEB-STATS-FRESHNESS-1 | in_progress | claude/project-thread-c2opq8 | — | 2026-12-15T06:03:50Z | PR 생성·CI |

## 저장소에서 발견한 워크플로

- [a3-match-result-preview.yml](../../../.github/workflows/a3-match-result-preview.yml)
- [after-merge.yml](../../../.github/workflows/after-merge.yml)
- [algorithm-zoo.yml](../../../.github/workflows/algorithm-zoo.yml)
- [br-error-enumeration.yml](../../../.github/workflows/br-error-enumeration.yml)
- [br-research.yml](../../../.github/workflows/br-research.yml)
- [cloudflare-analytics.yml](../../../.github/workflows/cloudflare-analytics.yml)
- [competitive-research.yml](../../../.github/workflows/competitive-research.yml)
- [confirm-v2.yml](../../../.github/workflows/confirm-v2.yml)
- [context-sync.yml](../../../.github/workflows/context-sync.yml)
- [context-wiki.yml](../../../.github/workflows/context-wiki.yml)
- [delivery-report.yml](../../../.github/workflows/delivery-report.yml)
- [deploy-lab-worker.yml](../../../.github/workflows/deploy-lab-worker.yml)
- [deploy-online-worker-auto.yml](../../../.github/workflows/deploy-online-worker-auto.yml)
- [deploy-online-worker.yml](../../../.github/workflows/deploy-online-worker.yml)
- [deploy-site.yml](../../../.github/workflows/deploy-site.yml)
- [deploy.yml](../../../.github/workflows/deploy.yml)
- [dev-snapshot.yml](../../../.github/workflows/dev-snapshot.yml)
- [discovered-external.yml](../../../.github/workflows/discovered-external.yml)
- [external-championship.yml](../../../.github/workflows/external-championship.yml)
- [followup-ablations.yml](../../../.github/workflows/followup-ablations.yml)
- [foundation-v4-tournament.yml](../../../.github/workflows/foundation-v4-tournament.yml)
- [frontier-200k.yml](../../../.github/workflows/frontier-200k.yml)
- [full-selfplay.yml](../../../.github/workflows/full-selfplay.yml)
- [gameplay-ui-smoke.yml](../../../.github/workflows/gameplay-ui-smoke.yml)
- [harness-approval.yml](../../../.github/workflows/harness-approval.yml)
- [integrated-research.yml](../../../.github/workflows/integrated-research.yml)
- [ios-compat.yml](../../../.github/workflows/ios-compat.yml)
- [merge-guard.yml](../../../.github/workflows/merge-guard.yml)
- [native12-dqn.yml](../../../.github/workflows/native12-dqn.yml)
- [neural-selfplay.yml](../../../.github/workflows/neural-selfplay.yml)
- [offpolicy-ppo-expanded.yml](../../../.github/workflows/offpolicy-ppo-expanded.yml)
- [online-live-check.yml](../../../.github/workflows/online-live-check.yml)
- [ops-status.yml](../../../.github/workflows/ops-status.yml)
- [policy-approval.yml](../../../.github/workflows/policy-approval.yml)
- [psro-extended.yml](../../../.github/workflows/psro-extended.yml)
- [psro-ppo.yml](../../../.github/workflows/psro-ppo.yml)
- [qr-20k.yml](../../../.github/workflows/qr-20k.yml)
- [qr-autoresearch.yml](../../../.github/workflows/qr-autoresearch.yml)
- [qr-deep-research.yml](../../../.github/workflows/qr-deep-research.yml)
- [qr-followup.yml](../../../.github/workflows/qr-followup.yml)
- [qr-four-pillars.yml](../../../.github/workflows/qr-four-pillars.yml)
- [research-50k-league.yml](../../../.github/workflows/research-50k-league.yml)
- [seo-indexnow.yml](../../../.github/workflows/seo-indexnow.yml)
- [seo-search-console.yml](../../../.github/workflows/seo-search-console.yml)
- [sota-attack-lab.yml](../../../.github/workflows/sota-attack-lab.yml)
- [sota-independent-confirm.yml](../../../.github/workflows/sota-independent-confirm.yml)
- [tabular-zoo.yml](../../../.github/workflows/tabular-zoo.yml)
- [usage-watch.yml](../../../.github/workflows/usage-watch.yml)
- [v31-large.yml](../../../.github/workflows/v31-large.yml)
- [v31-research.yml](../../../.github/workflows/v31-research.yml)
- [v32-research.yml](../../../.github/workflows/v32-research.yml)
- [v5-apex-research.yml](../../../.github/workflows/v5-apex-research.yml)
- [verify-worker-production-read.yml](../../../.github/workflows/verify-worker-production-read.yml)
- [visual-qa-matrix.yml](../../../.github/workflows/visual-qa-matrix.yml)
- [yahtzeerl-transfer.yml](../../../.github/workflows/yahtzeerl-transfer.yml)

## 맥락 허브의 보존된 문서

- [A1-DICE-BOARD-2026-11-27.md](../A1-DICE-BOARD-2026-11-27.md)
- [A2-C5-CATALOG-PROPOSAL-2026-11-27.md](../A2-C5-CATALOG-PROPOSAL-2026-11-27.md)
- [A2-COSMETICS-CHAT-2026-11-27.md](../A2-COSMETICS-CHAT-2026-11-27.md)
- [A3-MATCH-RESULT-2026-11-27.md](../A3-MATCH-RESULT-2026-11-27.md)
- [A4-CONTRACT-CANDIDATES-2026-11-27.md](../A4-CONTRACT-CANDIDATES-2026-11-27.md)
- [A4-MOBILE-PROFILE-FRIENDS-2026-11-27.md](../A4-MOBILE-PROFILE-FRIENDS-2026-11-27.md)
- [A5-GAME-REVIEW-UI.md](../A5-GAME-REVIEW-UI.md)
- [AI-MULTI-1.md](../AI-MULTI-1.md)
- [AI-REVIEW.md](../AI-REVIEW.md)
- [AI-SOCIAL-1.md](../AI-SOCIAL-1.md)
- [AUTOMATION.md](../AUTOMATION.md)
- [C2-GAME-REVIEW.md](../C2-GAME-REVIEW.md)
- [COLLECTIONS-2026-11-27.md](../COLLECTIONS-2026-11-27.md)
- [CUSTOMER-FEEDBACK-1.md](../CUSTOMER-FEEDBACK-1.md)
- [DAILY-2.md](../DAILY-2.md)
- [DAILY-FAIRNESS-DLY1.md](../DAILY-FAIRNESS-DLY1.md)
- [DAILY-LIVE-1.md](../DAILY-LIVE-1.md)
- [DECISIONS.md](../DECISIONS.md)
- [EXPERIMENT-ZOO-2026-11-20.md](../EXPERIMENT-ZOO-2026-11-20.md)
- [EXPERIMENT-ZOO.md](../EXPERIMENT-ZOO.md)
- [EXTENDED-PSRO-PMF-PPO-RESEARCH.md](../EXTENDED-PSRO-PMF-PPO-RESEARCH.md)
- [EXTENDED-PSRO-PMF-PPO-RESULTS.md](../EXTENDED-PSRO-PMF-PPO-RESULTS.md)
- [EXTERNAL-WIN-AI-2026-12.md](../EXTERNAL-WIN-AI-2026-12.md)
- [FOLLOWUP-V33-V34-V4-ABLATIONS.md](../FOLLOWUP-V33-V34-V4-ABLATIONS.md)
- [FOUNDATION-V4-TOURNAMENT.md](../FOUNDATION-V4-TOURNAMENT.md)
- [FRONTIER-200K-RESEARCH.md](../FRONTIER-200K-RESEARCH.md)
- [FULLGAME-OFFPOLICY-RESEARCH.md](../FULLGAME-OFFPOLICY-RESEARCH.md)
- [FUTURE-UPDATES.md](../FUTURE-UPDATES.md)
- [FX1-DICE-BOARD-SOUND-2026-11-28.md](../FX1-DICE-BOARD-SOUND-2026-11-28.md)
- [FX1-PREVIEW-INTEGRATION.md](../FX1-PREVIEW-INTEGRATION.md)
- [GROWTH-2026-11-26.md](../GROWTH-2026-11-26.md)
- [HANDOFF.md](../HANDOFF.md)
- [IDEAS.md](../IDEAS.md)
- [LARGE-SCALE-V32-ROADMAP.md](../LARGE-SCALE-V32-ROADMAP.md)
- [LESSONS.md](../LESSONS.md)
- [LIVE-1-HANDOFF-INT-1.md](../LIVE-1-HANDOFF-INT-1.md)
- [MASTER-ROADMAP.md](../MASTER-ROADMAP.md)
- [MOBILE-PORTRAIT-OPTIONS.md](../MOBILE-PORTRAIT-OPTIONS.md)
- [ONLINE-YACHT-PRODUCT.md](../ONLINE-YACHT-PRODUCT.md)
- [PARALLEL-PLAN.md](../PARALLEL-PLAN.md)
- [POLICIES.md](../POLICIES.md)
- [POLISH-2026-11-26.md](../POLISH-2026-11-26.md)
- [PRODUCT-2026-11-24.md](../PRODUCT-2026-11-24.md)
- [PRODUCT-BACKLOG.md](../PRODUCT-BACKLOG.md)
- [PRODUCT-PLAN.md](../PRODUCT-PLAN.md)
- [PSRO-PPO-PMF-2026-11-20-FINAL.md](../PSRO-PPO-PMF-2026-11-20-FINAL.md)
- [PSRO-PPO-PMF-RESEARCH.md](../PSRO-PPO-PMF-RESEARCH.md)
- [QR-FOUR-PILLARS-INVALID-RUN.md](../QR-FOUR-PILLARS-INVALID-RUN.md)
- [QR-SUITE-POSTRUN-AUDIT.md](../QR-SUITE-POSTRUN-AUDIT.md)
- [README.md](../README.md)
- [REFERENCES.md](../REFERENCES.md)
- [RESEARCH-50K-FOUR-WAY-LEAGUE.md](../RESEARCH-50K-FOUR-WAY-LEAGUE.md)
- [RESULTS.md](../RESULTS.md)
- [ROADMAP.md](../ROADMAP.md)
- [SEARCH-INTENT-2026-11-26.md](../SEARCH-INTENT-2026-11-26.md)
- [SELFPLAY-2026-11-20-FINAL.md](../SELFPLAY-2026-11-20-FINAL.md)
- [SELFPLAY-RESEARCH.md](../SELFPLAY-RESEARCH.md)
- [SEO-AUTOMATION.md](../SEO-AUTOMATION.md)
- [STABILITY-2026-11-26.md](../STABILITY-2026-11-26.md)
- [STATUS.md](../STATUS.md)
- [STREAK-REVIEW-2026-11-27.md](../STREAK-REVIEW-2026-11-27.md)
- [TECHNIQUES.md](../TECHNIQUES.md)
- [UI-1-GAME-UX-2026-11-28.md](../UI-1-GAME-UX-2026-11-28.md)
- [UI-2-SHOP-INVENTORY.md](../UI-2-SHOP-INVENTORY.md)
- [USER-OBSERVATIONS.md](../USER-OBSERVATIONS.md)
- [V31-RESEARCH.md](../V31-RESEARCH.md)
- [V32-EXACT-FORECAST.md](../V32-EXACT-FORECAST.md)
- [V5-APEX-RESEARCH.md](../V5-APEX-RESEARCH.md)
- [V5-R-PRODUCT.md](../V5-R-PRODUCT.md)
- [V6-APEX-RESEARCH.md](../V6-APEX-RESEARCH.md)
- [V6-INTEGRATION-HANDOFF.md](../V6-INTEGRATION-HANDOFF.md)
- [V7-APEX-RESEARCH.md](../V7-APEX-RESEARCH.md)
- [V7-PRODUCT-HANDOFF.md](../V7-PRODUCT-HANDOFF.md)

## 최근 Git 커밋 (맥락 자동 커밋 제외)

| 커밋 | 날짜 (Git 기록) | 설명 |
|---|---|---|
| [1b4bd5cb](https://github.com/oyueo-mm/YachtLab/commit/1b4bd5cb) | 2026-12-30 | Merge pull request #918 from oyueo-mm/claude/project-thread-yrvjcj |
| [d464e216](https://github.com/oyueo-mm/YachtLab/commit/d464e216) | 2026-12-29 | fix(ci): 절약 구성의 기록 대조를 독립 검증 의견대로 엄격하게 (CI-BUDGET-1) |
| [06dfcf87](https://github.com/oyueo-mm/YachtLab/commit/06dfcf87) | 2026-12-29 | docs(task): CI-BUDGET-1에 PR 번호 기록 |
| [0275463a](https://github.com/oyueo-mm/YachtLab/commit/0275463a) | 2026-12-29 | Merge remote-tracking branch 'origin/main' into claude/project-thread-yrvjcj |
| [36ae804a](https://github.com/oyueo-mm/YachtLab/commit/36ae804a) | 2026-12-30 | Merge pull request #916 from oyueo-mm/claude/project-thread-jxu6nn |
| [cdb06e7a](https://github.com/oyueo-mm/YachtLab/commit/cdb06e7a) | 2026-12-29 | docs(task): CI-BUDGET-1 기록 형식 수정 |
| [80d03350](https://github.com/oyueo-mm/YachtLab/commit/80d03350) | 2026-12-29 | Merge remote-tracking branch 'origin/main' into claude/project-thread-yrvjcj |
| [c6dd9220](https://github.com/oyueo-mm/YachtLab/commit/c6dd9220) | 2026-12-29 | docs: 에이전트 환경 전체 시험 실측을 기록 (CI-BUDGET-1) |
| [d3d36718](https://github.com/oyueo-mm/YachtLab/commit/d3d36718) | 2026-12-30 | Merge branch 'main' into claude/project-thread-jxu6nn |
| [9eddf633](https://github.com/oyueo-mm/YachtLab/commit/9eddf633) | 2026-12-30 | Merge pull request #917 from oyueo-mm/claude/project-thread-ae6qf3 |

## 최근 GitHub Actions 상태

- GitHub Actions에서 완료된 실행 중 워크플로별 최근 1건을 조회.

| 워크플로 | 최근 완료 상태 | 커밋 |
|---|---|---|
| [Delivery report](https://github.com/oyueo-mm/YachtLab/actions/runs/53243120327) | success | 1b4bd5cb23 |
| [Usage watch](https://github.com/oyueo-mm/YachtLab/actions/runs/53242076009) | success | 1b4bd5cb23 |
| [Cloudflare Analytics](https://github.com/oyueo-mm/YachtLab/actions/runs/53234578252) | skipped | 1b4bd5cb23 |
| [SEO Search Console](https://github.com/oyueo-mm/YachtLab/actions/runs/53225156471) | success | 1b4bd5cb23 |
| [YachtLab Online live check (manual)](https://github.com/oyueo-mm/YachtLab/actions/runs/53220756013) | skipped | 1b4bd5cb23 |
| [Deploy YachtLab Online Worker (automatic)](https://github.com/oyueo-mm/YachtLab/actions/runs/53220751126) | skipped | 1b4bd5cb23 |
| [SEO IndexNow](https://github.com/oyueo-mm/YachtLab/actions/runs/53220751087) | skipped | 1b4bd5cb23 |
| [Deploy YachtDiceLab site (Cloudflare Workers static assets)](https://github.com/oyueo-mm/YachtLab/actions/runs/53220751008) | skipped | 1b4bd5cb23 |

## 다음 채팅과 작업의 시작점

1. [맥락 허브](../README.md) → [실험 결과](../RESULTS.md) → [연구 로드맵](../ROADMAP.md) → [기법 도감](../TECHNIQUES.md).
2. 실제 코드를 다시 확인하고 작업할 것. 이 자동 문서는 코드 메타데이터의 스냅샷일 뿐 전체 파일을 대체하지 않음.
3. 새 대화의 의사결정은 자동으로 수집되지 않음. 저장해야 한다면 [설계 결정](../DECISIONS.md)에 GitHub 커밋으로 기록할 것.
