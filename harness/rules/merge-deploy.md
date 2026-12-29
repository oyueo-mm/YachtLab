# 병합·배포 규칙 (AGENTS.md §8·§9·§16 상세)

**읽을 때:** PR을 만들거나 병합·배포·승인 요청·병합 대기열을 다룰 때, `src/`·`public/`·Worker를 함께 바꿀 때. 이 파일의 규칙은 [AGENTS.md](../../AGENTS.md)의 일부이며 같은 효력을 갖는다(`harness/` 보호 경로: 바꾸면 high 위험·독립 검증). 절 번호(§)는 AGENTS.md와 같다.

## 8. 개발 생산성·지속적 배포 (DEVOPS-5, 영구)

사용량 초기화·압축·새 스레드·재개·총괄 교체 뒤에도 §7과 함께 적용한다. 상세는 [DEVELOPMENT-DELIVERY-POLICY](../../docs/operations/DEVELOPMENT-DELIVERY-POLICY.md).

- 병렬 개발 → 위험도에 맞는 검증 → **검증 완료 즉시 병합**(다른 작업·통합 PR을 기다리지 않음) → 가능한 한 자동 배포 → 기술적 실서비스 검증(§13). 제품 작업의 완료는 운영 반영·기술 검증까지다. 배포 성공과 운영 검증 성공은 따로 기록한다.
- 위험도는 변경 내용으로 정한다(`scripts/ci/pr-risk.mjs`): low는 CI만, medium·high는 대상 커밋에 대한 독립 검증 기록(PR 댓글 `YACHTLAB-VERIFY sha=… risk=… result=pass blockers=0`)이 필요하다. 병합 적격은 `node scripts/ci/merge-readiness.mjs <PR>`, 자동 병합은 `merge-watch.mjs enable <PR>`(merge 방식, `merge-guard.yml`이 조건이 깨지면 끈다). 확인할 수 없으면 병합하지 않는다.
- 통합 PR은 기본이 아니다. 직접 의존·실질 충돌·호환성·데이터 무결성·수동 Worker 승인 묶음이 실익일 때만 쓰고 사유를 `delivery.integration.reason`에 남긴다.
- 긴급 버그(진행 불가·주사위 소실·온라인·점수·재접속·버튼 조작 불가·로그인·재화 오류·보안·어뷰징)는 다른 작업을 기다리지 않는다. 일반 UI는 합리적 초기안을 빨리 배포하고 피드백으로 개선한다.
- 병합·배포 대기에는 구체적 차단 사유(코드)를 `delivery.merge.blocked_by`·`delivery.deploy.blocked_by`에 적고, 풀리면 즉시 다음 단계로 간다.
- 시작·재개 때 `node scripts/context/task-state.mjs resume <ID>`로 우선순위·위험도·모델(§7)·검증 범위·병합 조건·배포 경로·차단·체크포인트·다음 단계를 복원한다.
- 지표는 스크립트로 잰다(`delivery-metrics.mjs`, `delivery-report.yml`). 잴 수 없는 항목은 미측정이다. PR·커밋 수는 생산성 지표가 아니다.
- **상태 동기화(D-678):** 병합·배포·승인 상태가 바뀌면 관련 작업 기록(`status`·`approvals`)과 스레드를 같은 날 갱신한다. 대기는 `wait.kind`(외부 회신·CI·의존 작업·OWNER 조작)로 구분하고, 이미 승인·완료된 것은 다시 요청하지 않으며, OWNER에게는 OWNER 조작 대기만 총괄이 취합해 한 번에 보고한다(`task-state.mjs waiting`·`reconcile`).
- 필수 CI·독립 검증·브랜치 보호·수동 Worker 승인·비상 정지·잠금·롤백·Workers Free 한도는 우회하지 않는다. 자동화되지 않은 것을 자동화된 것처럼 보고하지 않는다.

## 9. 처리량·병렬 파이프라인 (DEVOPS-6, 영구)

§7·§8과 함께 적용한다(초기화·압축·새 스레드·재개·총괄 교체 뒤에도). 상세·근거는 [DEVOPS-6-THROUGHPUT](../../docs/operations/DEVOPS-6-THROUGHPUT.md), 결정 D-830~D-835.

- 병목은 에이전트 수가 아니라 strict main의 **직렬 병합 단계**(시간당 약 5건)다. 병합 전담은 `node scripts/ci/merge-watch.mjs plan`으로 큐를 보고 `drain --apply --loop 180`(background)으로 **현재 PR 1개만** 갱신·병합한다. 나머지 PR은 갱신하지 않는다(갱신하면 CI가 헛돈다). 수동 Worker 승인 PR은 맨 뒤.
- 문서·작업 기록만 바꾸는 PR을 건건이 열지 않는다. 같은 스레드의 제품 PR에 문서 커밋으로 넣거나 종료 때 한 PR로 낸다. 제품 코드 PR은 문서 PR을 기다리지 않는다.
- 동시 구현 스레드는 8개 내외가 기본. `plan`의 큐가 ≤3건·예상 ≤45분일 때만 늘리고(10~12개는 PR을 적게 만드는 연구·감사·독립 모듈), 큐 >6건이거나 검증 필요 ≥4건이면 6개로 줄인다. 사용량 70% 이상은 확장하지 않는다. 에이전트 수 증가는 성과가 아니다.
- 구현 스레드는 PR 뒤 유휴하지 않고 파일이 겹치지 않는 다음 작업을 한다. 독립 검증은 Ready(전체 CI 시작)와 동시에 시작한다. 시작 때 변경 파일·선행 작업을 정해 같은 파일을 3개 이상 PR이 바꾸지 않게 한다.
- UI/UX 작업은 구현 전에 변경 목표·완료 조건·조작 흐름·상태별 화면·모바일 뷰포트·성능 예산을 적고, 검증은 완료 조건을 실제 화면으로 대조한다.
- 지표는 `delivery-metrics.mjs`로 잰다. 측정하지 못한 값과 추정은 그렇게 표시한다. strict 해제·새 토큰·유료 Runner·보호 완화는 OWNER 승인 없이 하지 않는다.

## 17. 화면 변경 빠른 병합 (DEVOPS-10, OWNER 12-24 "화면 변경만 바로 올리기")

이용자가 적은 지금의 결정이며 이용자가 늘면 다시 조인다. §8·§9의 "필수 CI·독립 검증 뒤 병합"을 **화면 전용 PR에 한해** 대체한다. 그 밖의 PR은 그대로다.

- **화면 전용**: 그래픽·화면·문구(와 그 화면 브라우저 시험·작업 기록·POLICIES §3 번호 예약 행)만 바뀐 `main` 대상 PR. 판정은 `node scripts/ci/screen-lane.mjs <base> <head>` 한 곳이며 CI는 base 커밋의 사본으로 판정한다. 코인·보상·상점·뽑기, 로그인, 관리자, 개인정보, 온라인·서버, 게임 규칙, 빌드·워크플로·정책 파일, 서버 번들 코드, 그런 모듈을 import하는 화면 파일, 저장소·네트워크를 만지는 줄, 옮긴 민감 파일, 시험의 검사 감소·skip·only, 민감 코드를 import하는 시험, 단위 시험(`tests/*.test.ts`), 읽을 수 없는 파일이 하나라도 있으면 해당하지 않는다. 문구 파일(`src/i18n`)은 따옴표 문자열만 바뀐 경우에 한해 해당한다.
- **병합**: `ci-result`(빌드·단위 시험·스모크와 바뀐 화면 시험) 통과 뒤 바로. 독립 검증 기록과 main 따라잡기는 요구하지 않는다(실패 판정 기록·보류 라벨·충돌은 그대로 막는다). `merge-watch.mjs enable <PR>`이 자동 병합을 켠다.
- **그 밖의 PR**: main에 화면 전용이 아닌 변경이 새로 들어갔으면 `behind`로 대기한다(갱신 뒤 CI·검증). 규칙 집합의 strict를 끄므로 **일반 PR에는 GitHub 자동 병합을 켜지 않고** 병합 담당이 `ready`를 확인한 뒤 병합한다.
- **병합 뒤**: `after-merge.yml`이 main에서 전체 시험을 돌린다. 빨간색이면 병합 담당이 원인 PR의 병합 커밋을 되돌리는 PR을 최우선으로 연다(플레이크면 재실행 1회로 확인). `stall-watch check`가 알린다. 되돌리기 PR도 같은 경로다.
- Worker 수동 승인, 브랜치 보호의 `ci-result` 필수, 비상 정지·잠금은 바뀌지 않는다.

## 18. 절약 모드의 병합·배포 (CI-BUDGET-1, D-1920, `CI_BUDGET=on`일 때만. 지금은 꺼짐)

- PR 이벤트로는 아무것도 돌지 않는다. PR이 main을 담고 `YACHTLAB-TESTS`·`YACHTLAB-VERIFY` 기록을 갖춘 **마지막에 한 번** 그 브랜치에서 `deploy.yml`을 수동 시작한다. 실패하면 이유를 고치기 전에 다시 시작하지 않는다.
- 고위험 PR의 `YACHTLAB-TESTS` 전체 기록은 구현 담당이 아닌 검증 담당이 만든다.
- 병합은 모아서 하고, 배포할 묶음의 마지막 병합 메시지에만 `[deploy]`를 넣는다(하루 한 번 안팎, 긴급 수정은 바로). 배포가 끝나기 전에 다음 `[deploy]` 병합을 하지 않는다.
- `actions-minutes.mjs`로 주 1회 남은 분을 확인하고, 30일 환산이 1,700분을 넘으면 배포 묶음을 키운다. 한도가 끝나면 다음 달까지 배포가 멈춘다.

## 16. 병합·배포 관련 하네스 규칙

- **병합 순서와 OWNER 승인(D-1346)**: 승인은 한 head에 묶이므로 OWNER 승인이 필요한 PR은 병합 큐 맨 뒤에 두고, 최종 head(검증·CI·최신 main 확정)에서만 OWNER에게 요청한다(`merge-readiness`의 `ownerRequestReady`). 요청이 열린 동안 늦게 온 PR은 갱신·병합하지 않는다(`merge-watch.mjs plan`의 승인 창). 최신 head 검증·보안 검사는 생략하지 않는다. GitHub Merge Queue는 개인 계정 저장소라 쓸 수 없다(D-1203).
- **병합 정체 감시(D-1347)**: 병합 담당은 채팅 세션이라 턴이 끝나면 백그라운드 `drain`도 멈춘다. 큐가 비기 전에 턴을 끝낼 때는 **주 예약과 백업 예약 한 쌍**을 건다(D-1348): 주 예약은 자기 세션에 `send_later`(15→30→60→120분, 변화 없으면 늘림), 백업은 그보다 25분 뒤 **새 세션**을 여는 예약 작업이며 주 예약이 깨어나 점검을 끝내면 백업을 삭제하고 다음 쌍을 건다(건강하면 백업은 돌지 않아 비용 0, 세션이 사라지면 백업이 큐를 이어받는다). 쌍은 `node scripts/ci/merge-rearm.mjs plan`이 만들고, 누락·중복·지연은 `list_triggers` 결과를 저장해 `merge-rearm.mjs audit --triggers <파일>`로 점검한다. GitHub `schedule`은 이 저장소에서 하루 1~2회만 돌아 안전망이 못 된다(실측). **준비된 OWNER 승인(D-1539, 사건 H-022)**: `stall-watch check`가 `status=waiting` 실행(수동 Worker 배포의 `worker-production-approval` 등)을 `OWNER 승인 대기` 줄로 링크와 함께 보이고, 30분을 넘으면 정체로 취급한다. 그 줄을 본 병합 점검은 링크를 즉시 코디네이터에 보내고 코디네이터는 OWNER에게 바로 전한다. "묶어서 전달"은 그 시점에 준비된 건을 한 메시지로 보내는 뜻이지 새 건을 기다리거나 OWNER 부재를 이유로 준비된 승인을 30분 넘게 보류하는 뜻이 아니다(OWNER가 방해 금지를 명시한 경우만 예외이고 그때도 다음 전달 시각을 적는다). 깨어나면 `merge-watch.mjs plan`과 `node scripts/ci/stall-watch.mjs check`를 먼저 본다. 정체 복구는 `stall-watch.mjs recover --apply`(head의 갱신·자동 병합 켜기 한 단계, 시간당 상한)만 쓰고 OWNER 승인·검증·CI는 우회하지 않는다. 30분 간격 스케줄 `Delivery report`의 `stall` 잡이 정체·배포 이상을 실패 실행으로 알린다.
- **호환 게이트·자동 롤백(D-1530, 사건 H-016, OWNER 12-15)**: Pages 배포(`deploy.yml`, 구주소 이전용)와 공식 도메인 배포(`deploy-site.yml`, D-1531)는 둘 다 빌드의 `public/client-contract.json`(서버에 요구하는 것: `credentialedCors`, `feature:<이름>`)과 기본 검사(`/healthz`·CORS 사전요청·`/api/features`: signIn·quickMatch 켜짐, ads 꺼짐, 기대값은 `harness/server-compat.json`)를 라이브 Worker에 읽기 전용으로 대조한다. 명백한 비호환이면 배포 전에 멈추고, 배포 뒤 라이브 빌드를 확인해 어긋나면 마지막 검증 빌드로 복원한다(Pages는 `pages-last-good`, 공식 사이트는 `site-last-good`; 네트워크·5xx는 inconclusive라 막지 않음). 서버 요구를 켜는 클라이언트 변경(기본 꺼짐 플래그 켜기 포함)은 계약에 토큰을 추가하고 `gated`로 선언한다. 판 전체 검사는 Worker 릴리스 뒤에만 돈다. 상세 [HARNESS-ENGINEERING-2 §12](../../docs/operations/HARNESS-ENGINEERING-2.md).
- **릴리스 순서(D-1349, 사건 H-015)**: 수동 Worker 릴리스가 필요한 PR이 Pages로 배포되는 클라이언트(`src/`·`public/`)도 바꾸면 PR 설명에 `Release-order: gated`(새 클라이언트 동작은 기본 꺼짐, Worker 릴리스 뒤 후속 PR에서 켬) 또는 `Release-order: server-compatible`(구·신 어느 순서로 나가도 동작)을 적는다. 없으면 `merge-readiness`가 `release-order-missing`으로 대기시키고, `credentials: "include"`·쿠키·CORS 헤더 가정처럼 새 서버에서만 동작하는 변경은 `gated`만 허용한다. Pages 배포는 수동 Worker 승인 때문에 보류하지 않는다(AGENTS §8).
