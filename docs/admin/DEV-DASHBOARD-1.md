# DEV-DASHBOARD-1 — 관리자 개발 현황 (D-900~D-909)

관리자 콘솔의 새 구역 "개발 및 품질 관리"(개발 현황·OWNER 할 일·개발 로드맵·배포·버전·품질 검증). 읽기 전용이며 새 상태 체계를 만들지 않는다.

## 데이터 출처 (재사용)
| 화면 데이터 | 출처 | 비고 |
|---|---|---|
| 작업·단계·PR·담당·대기 | `docs/context/tasks/*.json` | 단계는 기록 필드에서 규칙으로 계산(`stageOf`), 근거(`stageBasis`)를 화면에 표시 |
| 로드맵 | `MASTER-ROADMAP.md` 표 | §0.5 현재 트랙 우선, 이전 표는 별도 탭 |
| 결정 | `decisions/D-*.md`, `DECISIONS.md` | 최근 40건 |
| 품질 | `tests/ui/layout/known-issues.json`(VISUAL-QA-1, #414 병합 뒤) | 없으면 안내만 |
| PR·CI·배포·승인 대기·실패 원인 | GitHub REST(Worker가 서버에서 조회) | 읽기 전용 |
| 운영 프론트 빌드 | 각 주소의 `version.json` | main 커밋과 비교 |

스냅샷 `docs/context/_generated/dev-snapshot.json`은 `scripts/dev/dev-snapshot.mjs`가 만들고 Context sync가 갱신한다(시계 없음, 기록이 바뀔 때만 변경). 기록에 없는 값(목표일·진행률·에이전트 활동)은 "미기록"이며 추정하지 않는다. 작업 기록에 선택 필드 `target_date`·`milestone`을 추가했다.

## 구분하는 것
작업 기록 상태 / PR 상태(GitHub) / main CI / 배포 성공(Actions 기록) / 운영 검증(라이브 검사 성공은 마지막 배포 뒤 실행만 인정). Cloudflare 활성 Worker 버전은 자격 증명이 없어 직접 조회하지 않고 "배포 기록"으로 표시한다.

## 보안·비용
- 경로: `GET /api/admin/dev/live|snapshot`만, 권한 `stats.read`, 쓰기·워크플로 실행·승인 불가(승인은 GitHub 링크만 연다).
- 토큰: 선택 Worker 시크릿 `DEV_GITHUB_TOKEN`. api.github.com·raw.githubusercontent.com에만 전송, 응답·오류·감사에 노출 안 함(시험으로 고정).
- 호출량: 새로고침 1회 약 9회 호출, 서버 캐시(토큰 있음 2분/없음 10분), 강제 새로고침은 30초 간격, 실패 시 마지막 값 표시. 추가 유료 서비스 없음(Workers Free).
- 프론트 링크는 이 저장소 github.com 주소만 열리는 버튼(SEC-1 규칙 유지).

## OWNER 설정 (선택, 없어도 동작)
토큰 없이도 공개 API로 동작하지만 한도(시간당 60회, Cloudflare 공용 주소 공유)가 낮다. 권장:
1. GitHub > Settings > Developer settings > Fine-grained personal access tokens > Generate. Resource owner: oyueo-mm, Repository: `YachtLab` 하나만, 만료 90일.
2. 권한(모두 Read-only): Contents, Pull requests, Actions, Metadata. (Environments/Deployments·쓰기 권한 불필요)
3. `cd` 없이 Cloudflare Worker `yachtlab-online` > Settings > Variables and Secrets에 Secret `DEV_GITHUB_TOKEN`으로 저장. 비용 없음.

## 결정
- D-900 기존 작업 기록·로드맵을 재사용하고 스냅샷만 추가, 별도 상태 DB 없음.
- D-901 메뉴를 3구역(서비스 운영·개발 및 품질 관리·시스템 관리)으로 묶음.
- D-902 GitHub 조회는 서버 전용·GET 전용·캐시, 토큰 선택.
- D-903 운영 검증은 라이브 검사 기록이 있을 때만 표시.
