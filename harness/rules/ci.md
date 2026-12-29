# CI·시험 비용 규칙 (AGENTS.md §14)

**읽을 때:** CI 워크플로·`scripts/ci/**`·브라우저 시험·샤드 시간표를 바꾸거나 CI 비용을 다룰 때. 이 파일의 규칙은 [AGENTS.md](../../AGENTS.md)의 일부이며 같은 효력을 갖는다(`harness/` 보호 경로: 바꾸면 high 위험·독립 검증). 절 번호(§)는 AGENTS.md와 같다.

## 14. CI·시험·병합 비용 (DEVOPS-7, D-1200~D-1203, 영구)

§8·§9와 함께 적용한다(초기화·압축·새 스레드·재개·총괄 교체 뒤에도). 실측·근거는 [DEVOPS-7-CI-PIPELINE](../../docs/operations/DEVOPS-7-CI-PIPELINE.md).

- 비용은 추측하지 않고 `node scripts/ci/ci-baseline.mjs`로 잰다(wall·Runner 분·샤드 불균형·브랜치당 전체 실행 수). 측정하지 못한 값은 미측정으로 적는다. CI 변경은 전후를 같은 도구로 비교한다.
- 브라우저 스위트는 CI 비용의 대부분이다. 문서·작업 기록·`tests/*.test.ts`만 바뀐 후속 커밋·갱신은 `inputs` 레인(Vitest·빌드 전체 + 스모크)이라 전체 실행이 다시 돌지 않는다(`scripts/ci/inputs-reuse.mjs`). 이 허용 목록을 넓히려면 그 경로를 브라우저 시험과 빌드가 읽지 않는다는 증명과 독립 검증이 필요하다.
- 샤드 시간표는 낡지 않게 하네스가 본다(D-1207): 시작 브리핑이 등록 비율·측정 시점을 보여 주고, 매주 `Delivery report`의 `shard-health` 잡이 실제 실행으로 불균형(p50 3분 초과)·등록 비율·spec 증가를 판정하며, `node scripts/ci/shard-health.mjs check|compare`로 직접 본다. 갱신이 필요하면 `node scripts/ci/shard-health.mjs refresh --apply`(보호 장치 통과 시에만 씀, 최근 9회 중앙값)를 **다음 제품 PR에 묶는다.** 정기 데이터 PR은 병합 큐를 막으므로 만들지 않는다. 갱신 PR은 `scripts/ci/**`·시간표 변경이라 high 위험이고, 병합 뒤 `compare`로 전후를 확인한다.
- 영향도 기반 정식 병합 검사는 하지 않는다(공용 번들 69%, D-1202). 재개 조건은 D-1202.
- 시험 최적화는 검증 의미를 유지한다: 타임아웃 확대·assertion 삭제·실패 무시 금지, 대기는 이벤트 기반으로, AI 대전 시험은 연출 시점을 단언하지 않을 때만 설정의 "AI 행동 속도: 빠르게"를 쓴다.
- `deploy.yml`·`scripts/ci/**`·`playwright-timings.json` 변경은 high 위험(독립 검증). Merge Queue·strict 해제·유료 Runner·투기 브랜치용 쓰기 권한은 OWNER 승인 없이 도입하지 않는다(D-1203).
- **사용 시간(D-1920)**: 분은 `node scripts/ci/actions-minutes.mjs`로 잰다. 저장소 변수 `CI_BUDGET=on`(비공개 저장소용, 지금은 꺼짐)이면 전체 시험을 에이전트 환경의 `scripts/ci/local-suite.mjs`로 돌리고 `ci-result`는 `scripts/ci/evidence.mjs`가 기록을 대조한다. `schedule` 워크플로를 새로 만들면 이 모드에서의 동작을 정한다(시험이 강제). 켜는 것은 OWNER의 비공개 전환 승인과 함께만 한다. 상세 [CI-BUDGET-1](../../docs/operations/CI-BUDGET-1.md).
