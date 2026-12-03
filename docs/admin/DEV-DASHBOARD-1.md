# DEV-DASHBOARD-1 — 관리자 개발 현황 (D-930~D-939)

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

스냅샷은 `scripts/dev/dev-snapshot.mjs`가 만든다(시계 없음). **운영 검증에서 404가 났다(D-934)**: 처음에는 Context sync PR로만 main에 들어가는 `docs/context/_generated/dev-snapshot.json`을 읽었는데, 그 PR이 며칠씩 열려 있어 파일이 main에 없었다. 지금은 워크플로 `dev-snapshot.yml`이 기록이 바뀐 main push마다 `dev-snapshot` 브랜치(파일 하나, `seo-state`와 같은 방식, 시크릿 없음, main은 건드리지 않음)에 발행하고 Worker는 그 브랜치를 먼저, 없으면 main의 생성본을 읽는다. 스냅샷과 GitHub 조회는 따로 실패하므로 한쪽이 없어도 화면은 열리고 이유를 알린다. 기록에 없는 값(목표일·진행률·에이전트 활동)은 "미기록"이며 추정하지 않는다. 작업 기록에 선택 필드 `target_date`·`milestone`을 추가했다.

## 구분하는 것
작업 기록 상태 / PR 상태(GitHub) / main CI / 배포 성공(Actions 기록) / 운영 검증(라이브 검사 성공은 마지막 배포 뒤 실행만 인정). Cloudflare 활성 Worker 버전은 자격 증명이 없어 직접 조회하지 않고 "배포 기록"으로 표시한다.

## 보안·비용
- 경로: `GET /api/admin/dev/live|snapshot`만, 권한 `stats.read`, 쓰기·워크플로 실행·승인 불가(승인은 GitHub 링크만 연다).
- 토큰: 선택 Worker 시크릿 `DEV_GITHUB_TOKEN`. api.github.com에만 전송(공개 저장소의 raw 스냅샷은 토큰 없이 읽음 — 잘못된 토큰이면 raw가 404를 돌려줘 원인이 가려지기 때문), 응답·오류·감사에 노출 안 함(시험으로 고정).
- 호출량: 새로고침 1회 약 9회 호출, 서버 캐시(토큰 있음 2분/없음 10분), 강제 새로고침은 30초 간격, 실패 시 마지막 값 표시. 추가 유료 서비스 없음(Workers Free).
- 프론트 링크는 이 저장소 github.com 주소만 열리는 버튼(SEC-1 규칙 유지).

## OWNER 설정 (선택, 없어도 동작)
토큰 없이도 공개 API로 동작하지만 한도(시간당 60회, Cloudflare 공용 주소 공유)가 낮다. 권장:
1. GitHub > Settings > Developer settings > Fine-grained personal access tokens > Generate. Resource owner: oyueo-mm, Repository: `YachtLab` 하나만, 만료 90일.
2. 권한(모두 Read-only): Contents, Pull requests, Actions, Metadata. (Environments/Deployments·쓰기 권한 불필요)
3. `cd` 없이 Cloudflare Worker `yachtlab-online` > Settings > Variables and Secrets에 Secret `DEV_GITHUB_TOKEN`으로 저장. 비용 없음.

## 결정
- D-930 기존 작업 기록·로드맵을 재사용하고 스냅샷만 추가, 별도 상태 DB 없음.
- D-931 메뉴를 3구역(서비스 운영·개발 및 품질 관리·시스템 관리)으로 묶음.
- D-932 GitHub 조회는 서버 전용·GET 전용·캐시, 토큰 선택.
- D-933 운영 검증은 라이브 검사 기록이 있을 때만 표시.

## 실제 API 검증·재발 방지
- `npx tsx scripts/dev/dev-live-check.ts [--gh]`: 모의 없이 실제 GitHub로 두 경로를 실행한다(`--gh`는 gh CLI가 자격 증명을 가진 환경용). 토큰은 출력하지 않는다.
- 시험: 브랜치→main 폴백, 둘 다 없을 때 원인 문구(토큰 탓으로 오인하지 않음), 스냅샷·라이브 독립 실패, 워크플로가 main에 push하지 않음, 화면별 부분 실패(Playwright).
- 익명 호출은 공유 주소 한도(시간당 60회)에 걸릴 수 있다. 그때는 해당 구역만 "한도 또는 권한 부족(HTTP 403)"으로 표시되고 마지막 값은 캐시된다. 토큰을 등록하면(위 설정) 해소된다.
