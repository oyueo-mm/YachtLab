# AI 자원 관리 영구 정책 (DEVOPS-4, D-650~)

OWNER 지시(2026-11-30). 사용량 초기화·컨텍스트 압축·새 스레드·스레드 재개·총괄 교체 뒤에도 항상 적용한다. 핵심 규칙은 [AGENTS.md](../../AGENTS.md) §7(개발 생산성·배포는 §8, [DEVELOPMENT-DELIVERY-POLICY](./DEVELOPMENT-DELIVERY-POLICY.md)), 현행 색인은 [POLICIES](../context/POLICIES.md). 이 문서는 상세만 둔다.

## 1. 모델·Effort 배정 (능력 등급, D-1610)

배정은 **모델 이름이 아니라 능력 등급**으로 한다. 등급과 등급별 모델·추론 강도는 [`harness/policy.json`](../../harness/policy.json)의 `models`(레지스트리)에 있고, 규칙·문서·코드에는 모델 이름을 적지 않는다. 판정: `node scripts/harness/policy.mjs models resolve --difficulty … --risk … --kind … --task <ID>`.

| 등급 | 추론 강도 | 용도 |
|---|---|---|
| `deep` | high | 고난도 연구·설계, 보안·인증·재화·경제·온라인 서버 검증·어뷰징·마이그레이션, 일반 모델로 안 풀린 문제 |
| `standard` | medium | 일반 기능·UI/UX·모바일·관리자 콘솔·버그 수정·테스트·일반 독립 검증·코드 리뷰, 총괄·주요 판단·통합 검토 |
| `efficient` | low | 단순 구현·번역·마케팅·데이터 분석·반복 개발·검증 완료 PR 병합·일반 운영 |
| `light` | low | 로그 분석, 문서 정리, 작업 상태 기록, 단순 정보 수집·상태 확인 |

- **현재 기본(OWNER 12-23, D-1611)**: Sonnet 5.6·Opus 5.6이 기본이고 5.5는 복귀용이다(고위험 포함, 근거는 측정이 아닌 OWNER 결정). 시험 중인 신모델에는 아래 고위험 제외 규칙이 계속 적용된다.
- 옛 이름(Opus High·Medium, Sonnet Medium·Low, Haiku Low)은 `legacyTiers`가 등급으로 옮긴다. 기본값은 종전처럼 비용 효율 모델이며, 위험도 high와 보안·인증·재화·경제·온라인 서버·마이그레이션 종류는 표기와 무관하게 `deep`이고 **시험 중인 모델에 배정하지 않는다**.
- 부족하면 **근거를 남기고 상향**한다(작업 기록 `model_assignment.escalations`). 고난도 부분이 끝나면 단순 후속은 하향한다.
- 지원되는 범위에서만 선택한다. 지원되지 않는 설정을 적용된 것처럼 보고하지 않는다.
- 같은 품질 기준에서 **완료한 작업 대비 자원 소비**를 줄이는 것이 목표이며, 보안 검증·경제 원장 검증·통합 회귀·배포 안전성은 줄이지 않는다.

## 2. 실제로 적용되는 방법 (2026-11-30 실측)

| 대상 | 결과 | 근거 |
|---|---|---|
| 총괄이 새 스레드를 만들 때 | **적용 가능**: `start_thread`에 모델·Effort를 명시 | 총괄 보고, 프로젝트 기본 모델 Sonnet 설정 완료 |
| 프로젝트 지침(§11)에 등급표 | 적용됨. 모든 스레드가 읽음. 모델을 바꾸지는 못하고 **읽는 규칙** | 세션 컨텍스트 |
| 스레드 세션의 모델 | 생성 시 결정. 세션 설명에서 `session_context.model`·`last_served_model`로 **확인 가능** | `get_session` 실측: 이 스레드 `claude-sonnet-5-5`, effort `medium` |
| 실행 중 스레드의 모델 변경 | 총괄은 **불가**. 스레드 안의 `switch_model`·`set_effort_level`은 사용자가 직접 말했을 때만 허용 | 도구 설명 |
| `.claude/settings.json`의 `model`·`effortLevel` | 저장소에 둠. 이 저장소에서 새로 시작하는 `claude` 프로세스(로컬 CLI, 스레드가 띄우는 `claude -p`)에는 **적용됨**: `{"model":"haiku"}`로 `claude -p`를 실행하자 `modelUsage`가 `claude-haiku-5-5` | 임시 저장소 실측 |
| 같은 설정이 클라우드 스레드 세션 자체를 바꾸는지 | **미확인**. 세션 모델은 호스트가 생성 시 지정하며(`configured_model`), 설정 파일이 이를 덮는지는 확인하지 못함 | 판별용 시험 없음 |
| 하위 에이전트(`Agent` 도구) | 호출 때 `model` 지정 또는 `.claude/agents/*.md` 프론트매터. 이번에는 **호출 실측 안 함**(도구 스키마 확인만) | 도구 스키마 |
| 사용량 조회 | `get_session`의 `rate_limit_info`(5시간 한도 상태 `allowed` / `allowed_warning` 등, 재설정 시각)만 확인됨. 백분율·토큰·모델별 사용량은 **조회 수단 없음** | `get_session` |

따라서 사용량 구간별 규칙(§4)은 **자동으로 집행되지 않는다**. 총괄이 확인 가능한 신호(`allowed_warning`, 한도 도달 경험, 활성 스레드 수)로 판단하고 기록한다.

## 3. 스레드 시작·재개 절차 (총괄·하위 모두)

시작·재개·압축 뒤·사용량 초기화 뒤에 작업 기록(`docs/context/tasks/<ID>.json`)의 `model_assignment`를 확인하거나 채운다.

1. 작업 ID, 난이도, 위험 수준, 등급(§1), 모델, Effort, 근거.
2. 실제 실행 모델 확인: `get_session`의 `session_context.model`·`last_served_model`과 대조해 `verified: "confirmed"`. 확인 수단이 없으면 `"unverifiable"`로 기록하고 확인한 것처럼 쓰지 않는다.
3. 사용량 상태(`ok` / `warning` / `limit` / `unknown`), 마지막 체크포인트, 다음 단계(기존 `next_steps`).
4. 배정과 실제가 다르면(예: 일반 작업이 Opus로 실행) 총괄에 알린다. 실행 중 모델은 바꿀 수 없으므로 새 스레드로 인계하거나 OWNER가 바꿀 스레드·설정을 한 번에 정리해 전달한다.
5. 상향·하향은 `escalations`에 `{from, to, why}`로 남긴다.

시험 시나리오(신규 일반·고난도, 재개, 압축 뒤, 새 총괄, 한도 뒤 재개, 상향·하향)에서 위 절차가 그대로 적용되도록, 정책 원문은 프로젝트 지침 §11 + AGENTS.md §7 + 이 문서 + 작업 기록 필드에 **중복 저장**한다. 한 곳이 유실돼도 나머지로 복원된다.

## 4. 사용량 기준 (확인 가능할 때만)

| 사용량 | 운영 |
|---|---|
| 50% 미만 | 정상 병렬 |
| 50~70% | 신규 고비용 작업 최소화 |
| 70~85% | P0·주요 작업 우선 |
| 85~95% | 비긴급 신규 보류, 체크포인트 저장 |
| 95% 이상 | 안전한 마무리, 재개 준비 |

동시 활성 스레드는 **8개 내외(Opus 1~2개)가 기본**이고 병합 큐 길이에 따라 6~12개로 조절한다(규칙·근거: [DEVOPS-6-THROUGHPUT](./DEVOPS-6-THROUGHPUT.md) §4, D-832. 종전 "4~6개" 기준을 대체). 사용량 확인을 위한 반복 폴링 금지. 초기화 뒤에는 대기열과 이 배정 정책을 작업 기록에서 복원한다. 추가 유료 API·별도 과금은 OWNER 승인 없이 도입하지 않는다.

## 5. 토큰 절약

MASTER-ROADMAP 전체를 스레드에 반복 전달하지 않기, 필요한 문서·코드만 읽기, 긴 로그는 오류·결과만, 중복 연구·검토 방지, 검증 결과는 대상 SHA·범위가 같을 때만 재사용, CI·시뮬레이션 대기 중 폴링 금지, 반복 작업은 스크립트·Actions로.

## 6. 측정

작업 기록에서 집계할 수 있는 것: 모델별·Effort별 작업 수, 상향 비율(`escalations`), 재작업(검증 실패 후 같은 작업의 후속), 작업 완료 시각. `node scripts/context/task-state.mjs models`가 집계한다(**기록 기준의 추정값**). 토큰·모델별 사용량·5시간 한도 도달 빈도는 조회 수단이 없어 실측하지 못한다. 수동으로 알게 되면 `usage_note`에 "실측"/"추정"을 구분해 적는다.

## 7. OWNER가 해야 할 조작

- 이미 Sonnet 이외 모델로 실행 중인 스레드는 총괄이 바꿀 수 없다. 총괄이 스레드 목록과 권장 모델을 한 번에 정리하면 OWNER가 각 스레드에서 모델·Effort를 바꾼다(스레드 안에서 직접 말하면 `switch_model` 사용 가능).
- 위 §2의 "미확인" 항목은 OWNER가 설정 파일 변경 뒤 새 스레드의 `session_context.model`을 보면 확인된다.

## 8. 새 모델 도입 절차 (D-1610, 재사용)

새 모델이 나와도 하네스 코드는 고치지 않고 아래만 한다. 모든 개선율·토큰 절약률은 측정 전까지 주장하지 않는다.

1. **확인**: 공식 모델 표와 릴리스 노트(변경 이력) 2곳으로 존재·ID·출시일·가격·행동 변화를 읽는다(AGENTS §16 원칙 15). 실제 사용 가능 여부는 `get_session`의 `session_context.model`·`last_served_model`, 하위 에이전트 자기 보고 등으로 확인하고, 별칭이 가리키는 버전은 플랫폼이 정하므로 매번 확인한다.
2. **등록**: `harness/policy.json` `models.registry`에 `status: "trial"` 한 항목(등급, `fallback`, 출처 2곳, 시험 범위 `maxRisk`·`sharePct`·`minTasks`). `node scripts/harness/policy.mjs models check`로 검증한다.
3. **제한 적용**: `resolve`가 시험 범위(위험도 medium 이하, 노출 몫 안)의 작업만 후보에 배정한다. 호출자가 모델을 고를 수 있는 곳(하위 에이전트·스레드 생성)에서만 노출이 통제된다. 프로젝트 기본 모델은 OWNER 설정이고 실행 중 스레드의 모델은 사용자가 직접 말할 때만 바뀐다.
4. **기록**: 작업이 끝나면 `model_assignment.outcome`(`verify_failures`·`rework_rounds`·`minutes`·`tokens`·`critical_incidents`)을 쓴다. 쓰지 않으면 비교는 `insufficient-data`로 남는다. `verified: "confirmed"`가 아닌 배정은 어느 모델에도 귀속되지 않는다.
5. **비교**: `node scripts/harness/policy.mjs models compare <후보>`가 같은 등급의 기준 모델과 완료율·검증 실패율·재작업률·소요 시간·토큰·사건을 비교해 `promote | hold | rollback | insufficient-data`를 낸다(끝난 작업 8건 이상, 양쪽 outcome 4건 이상, 품질 지표 모두 측정됨이 승격 조건). 공개 벤치마크는 참고일 뿐 판정 근거가 아니다.
6. **승격·복귀**: `status`를 바꾸고 시험·문서를 갱신하는 것이 전부다. 위험 사건(보안·재화·인증)은 표본 수와 무관하게 `hold`, 나빠지면 `fallback` 모델로 복귀한다.
7. **사용량 연동**: 사용량 상태(`ok|warning|limit`)를 `resolve`에 주면 추론 강도를 한 단계 낮추고 병렬 수를 줄이라는 권고를 낸다(deep·고위험은 낮추지 않음). 주간 사용량 백분율·토큰은 조회 수단이 없어 자동 집행은 아니다(§2, §4).
