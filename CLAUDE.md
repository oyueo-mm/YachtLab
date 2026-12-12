# YachtLab — Claude 작업 지침

이 저장소의 작업 지침 원본은 AGENTS.md다. 아래에서 불러온다.

@AGENTS.md

**작업 시작·재개·압축 직후 `node scripts/harness/start.mjs`(harness-start skill)를 먼저 실행한다**(영구 원칙·진행 작업·열린 사건, AGENTS.md §16). 브라우저 관리 작업은 OWNER에게 안내하기 전에 Claude in Chrome(chrome-admin-task skill)으로 직접 처리한다. 빠른 진입: [CONTEXT.md](CONTEXT.md) → [STATUS](docs/context/STATUS.md) → [POLICIES](docs/context/POLICIES.md) → [LESSONS](docs/context/LESSONS.md). AI 모델·Effort 배정과 사용량 규칙은 AGENTS.md §7과 [AI-RESOURCE-POLICY](docs/operations/AI-RESOURCE-POLICY.md)를 **반드시** 따른다(기본 Sonnet, 작업 기록 `model_assignment` 확인). 이어받는 작업은 `node scripts/context/task-state.mjs remote`. 개발 생산성·지속적 배포(검증 완료 즉시 병합, 위험도별 검증, 통합 PR은 예외)는 AGENTS.md §8과 [DEVELOPMENT-DELIVERY-POLICY](docs/operations/DEVELOPMENT-DELIVERY-POLICY.md)(DEVOPS-5)를 **반드시** 따르고, CI·시험·병합 비용(DEVOPS-7: 실측 도구·`inputs` 레인·시간표 갱신)은 AGENTS.md §14와 [DEVOPS-7-CI-PIPELINE](docs/operations/DEVOPS-7-CI-PIPELINE.md)을 따른다. 시작·재개는 `task-state.mjs resume <ID>`로 §7·§8을 함께 복원한다. 병합 대기열·동시 스레드 수·문서 PR 묶음·UI 사전 정의(DEVOPS-6)는 AGENTS.md §9와 [DEVOPS-6-THROUGHPUT](docs/operations/DEVOPS-6-THROUGHPUT.md)를 **반드시** 따른다.
