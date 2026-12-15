# YachtLab — 프로젝트 맥락 진입점

> **새 세션은 이 파일부터 읽는다.** 작업 지침은 [AGENTS.md](AGENTS.md)(Claude는 [CLAUDE.md](CLAUDE.md)로 자동 로드).
> 이 파일은 짧게 유지한다. 현재 상태는 STATUS, 정책은 POLICIES, 세부는 주제 문서에 둔다.

## 프로젝트

- 무료 온라인 **요트 다이스**(Nintendo-style 12칸, 주사위 5개·최대 3회, 상단 63점 +35점 — 미국식 13칸 Yahtzee와 다름)와 AI 연구실.
- **공식 브랜드(OWNER 2026-12-01): YachtDiceLab / 요트다이스랩**, 공식 도메인 yachtdicelab.app(Cloudflare Registrar 구매 완료, 아직 서비스 연결 전), 공식 이메일 yachtdicelab@gmail.com. 저장소 이름·`/YachtLab/` 경로·저장 키 등 내부 식별자는 그대로 둔다(D-701).
- 코드 https://github.com/oyueo-mm/YachtLab · 운영 https://oyueo-mm.github.io/YachtLab/
- 구조: React 19 · Vite · Three.js · cannon-es 클라이언트(GitHub Pages, `/YachtLab/`) + Cloudflare Worker · SQLite Durable Objects 서버(`worker/`, **Workers Free**, 유료 리소스는 OWNER 승인 대상).
- 역할: OWNER(방향·핵심 정책) · ChatGPT(OWNER와 기획, 지시문은 OWNER가 직접 전달) · 총괄 Claude(실행·자율 결정) · 하위 Claude(개발·연구·감사·검증·통합·운영) · GitHub CI/CD(기계적 검증·배포·상태 기록). Codex는 현재 역할 없음. → [AGENTS §1](AGENTS.md#1-역할-분담-d-146)

## 문서 지도

| 알고 싶은 것 | 문서 |
|---|---|
| 지금 운영 중인 버전·플래그·진행 중인 사이클·차단 항목 | [STATUS](docs/context/STATUS.md) |
| 전체 로드맵(작업별 목표·상태·우선순위·의존성·담당·승인 필요 여부) | [MASTER-ROADMAP](docs/context/MASTER-ROADMAP.md) |
| 작업별 브랜치·HEAD·테스트·다음 단계(재개용) | [작업 상태 기록](docs/context/tasks/README.md) · `node scripts/context/task-state.mjs remote` |
| 지금 효력 있는 정책 / 대체·폐기된 정책 | [POLICIES](docs/context/POLICIES.md) (원문·이력: [DECISIONS](docs/context/DECISIONS.md)) |
| 반복된 실패와 재발 방지 | [LESSONS](docs/context/LESSONS.md) |
| 제품 비전·요구사항·백로그 | [PRODUCT-PLAN](docs/context/PRODUCT-PLAN.md) · [PRODUCT-BACKLOG](docs/context/PRODUCT-BACKLOG.md) · [IDEAS](docs/context/IDEAS.md) · [FUTURE-UPDATES](docs/context/FUTURE-UPDATES.md) |
| 시스템 아키텍처(온라인·경제·관리자·연출) | [맥락 허브의 주제별 색인](docs/context/README.md#주제별-색인) |
| 운영·배포 규칙과 런북 | [CI-1.2 Worker 자동 배포](docs/operations/CI-1-2-WORKER-AUTO-DEPLOY.md)(D-143~D-145) · [DEVOPS-3 CI 구조·측정](docs/operations/DEVOPS-3-CI-PIPELINE.md)(D-580~) · [INT-1 출시 계획·롤백](docs/operations/INT-1-RELEASE-PLAN.md) · [CI-1 맥락 동기화·보호](docs/operations/CI-1-CONTEXT-SYNC-PROTECTION.md) · [정책 승인 기록](docs/operations/policy-approvals.json) |
| 홍보 영상·마케팅 소재 제작 기준(지식 기반·플레이북·품질표·도구) | [MARKETING-KNOWLEDGE-1](docs/growth/MARKETING-KNOWLEDGE-1/README.md)(D-1540) · skill `promo-video-craft` |
| 연구·검증 결과 | [RESULTS](docs/context/RESULTS.md) · [TECHNIQUES](docs/context/TECHNIQUES.md) · [ROADMAP(AI 연구)](docs/context/ROADMAP.md) · 감사 `docs/audits/` |
| 코드에서 자동 추출한 상태 | [CURRENT_STATE](docs/context/_generated/CURRENT_STATE.md) (수동 편집 금지) |
| 자동 갱신 범위 | [AUTOMATION](docs/context/AUTOMATION.md) |
| 과거 인수인계(역사 기록) | [HANDOFF](docs/context/HANDOFF.md) · [운영 인수인계 C4.1·C0](docs/operations/WORK-OPERATIONS-HANDOFF.md) |

GitHub Wiki(https://github.com/oyueo-mm/YachtLab/wiki)는 main의 허브·STATUS·POLICIES·LESSONS 등을 자동 복사한다. 원본은 저장소다.

## 새 세션에 전달할 한 줄

> https://github.com/oyueo-mm/YachtLab/blob/main/CONTEXT.md 에서 시작해 STATUS·POLICIES·LESSONS와 작업 상태 기록을 읽고, 최신 main 코드·PR·CI·운영 상태와 대조한 뒤 이번 작업을 진행해 줘. 진행 상태는 `docs/context/tasks/<ID>.json`에, 새 결정은 DECISIONS에 남겨 줘.

ChatGPT·Claude 대화 내용은 자동으로 저장소에 들어가지 않는다. 남겨야 할 결정은 커밋으로 남긴다.
