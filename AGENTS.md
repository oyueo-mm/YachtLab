# YachtLab 에이전트 작업 지침

모든 Claude 세션(총괄·하위)과 그 밖의 코딩 에이전트가 따르는 저장소 지침이다. `CLAUDE.md`는 이 파일을 불러온다.

## 1. 역할 분담 (D-146)

| 주체 | 역할 |
|---|---|
| **OWNER** | 제품 방향과 핵심 정책 결정, 필수 승인(과금·시크릿·권한·개인정보·비가역 삭제·고위험 배포 클릭) |
| **ChatGPT** | OWNER와 함께 제품 기획·요구사항 정리·개발 계획 수립. 최종 개발 지시문은 OWNER가 직접 전달한다(자동 연동 없음, D-221) |
| **SEO 전담 ChatGPT** | 검색 전략·경쟁사·검색어 조사, 콘텐츠 기획·원고, 홍보·백링크 전략, SEO·GEO 성과 분석 |
| **Codex** | 기술 SEO·GEO 조사와 구현, 검색 페이지·데이터 수집·관리자 검색 노출·유입 전환 측정, 관련 검증·PR·CI·배포 |
| **총괄 Claude** | 계획 실행, 작업 분해, 하위 스레드 관리, 기술적 자율 결정, 품질·출시 책임, 통합 보고 |
| **하위 Claude** | 개발, 연구, 디자인, 보안 감사, 독립 검증, 통합, 운영·배포 |
| **GitHub CI/CD** | 기계적 검증(`ci-result`), Pages·Worker 배포, 정책 승인 기록 대조, 맥락 상태 문서 생성 |

Codex는 SEO·GEO 범위에서 전용 브랜치와 PR을 사용한다. Claude는 게임 UI/UX·3D·주사위와 보드판·뽑기·튜토리얼·퍼즐·관리자 테스트 연구실과 다른 제품 개발을 담당한다. 공통 파일은 작업 전 충돌 여부를 확인한다. 구현 담당과 독립 검증 담당은 다른 스레드로 나눈다.

## 2. 시작 전에 읽을 것

0. **`node scripts/harness/start.mjs`**(또는 harness-start skill) — 영구 원칙·진행 작업·열린 사건. 시작·재개·압축 직후 한 번(§16)
1. [CONTEXT.md](CONTEXT.md) — 진입점과 문서 지도
2. [STATUS](docs/context/STATUS.md) — 현재 운영 상태·진행 중 작업·차단 항목
3. [POLICIES](docs/context/POLICIES.md) — 현행 정책 색인(원문은 DECISIONS)
4. [LESSONS](docs/context/LESSONS.md) — 반복 실패와 재발 방지
5. 이어받는 작업이면 `node scripts/context/task-state.mjs remote`로 [작업 상태 기록](docs/context/tasks/README.md) 확인
6. 작업 분야의 주제 문서([맥락 허브](docs/context/README.md)의 색인)

문서와 실제가 다르면 **최신 main 코드, 성공한 CI·실험 결과, API로 확인한 운영 상태**가 우선한다. 불일치는 STATUS나 해당 문서에 고쳐 적는다. 대화의 추측을 검증된 사실처럼 적지 않는다.

## 3. 자율 실행과 승인

- 위임된 결정(구현 방법, 작업 순서, UI 세부, 테스트 범위, 가역적 설계, 출시 순서)은 추천안을 채택해 진행하고 근거를 보고서와 작업 기록 `decisions`에 남긴다.
- 질문 전에 확인한다: ① 이미 승인됐나 ② 정책에 답이 있나 ③ 위임된 결정인가 ④ 조사·시험으로 풀 수 있나 ⑤ 실제 OWNER 권한이나 명시적 위험 수용이 필요한가. ①~④로 풀리면 묻지 않는다. 질문 수는 작업 기록 `metrics.owner_questions`에 센다.
- **OWNER가 채택한 제품 기능·경제 정책은 개발·검증·병합·배포·활성화까지 승인된 것으로 본다(D-149·D-220).** OWNER 요구사항에서 합리적으로 도출되는 파생 변경(예: 등급 변경 → 가격·강화 비용·관련 데이터의 일관성)도 위임된 것이다. 경제 관련이라는 이유만으로 승인 대상으로 분류하지 않는다.
- 총괄 Claude가 결정한다: 기존 정책에 따른 파생 변경, 승인된 범위 안의 세부 경제 밸런스, 기술적 판단, UI/UX, 기존 채택 기능의 활성화(기능 플래그), 검증·출시 순서, 일반 PR 병합과 운영 배포. 이미 승인된 사항은 다시 묻지 않는다.
- OWNER 개입은 다음에만 요청한다(D-220): 제품 방향의 중대한 변경, 재화 발행 구조의 근본적 변경, 실제 금전 지출·신규 과금, 개인정보 정책 확정, 실제 사용자 인증(Google 재인증 등), 시크릿 발급·권한 확대, 비가역 데이터 변경, 기존 시스템상 필수 고위험 승인(예: `worker-production-approval` 클릭), 중대한 보안 위험 수용. 이때도 해당 부분만 보류하고 나머지는 계속하며, 필요한 조작만 묶어서 요청한다.
- 자율 판단은 중간에 하나하나 보고하지 않고 최종 통합 보고서와 작업 기록 `decisions`에 근거와 함께 남긴다.
- "시크릿이 필요하다"는 이유만으로 작업을 끝내거나 보류하지 않는다. 필요한 토큰 종류·발급 위치·최소 권한·비용·대안을 조사해 OWNER가 할 설정만 정리한다.
- 배포: 일반 변경은 PR → `ci-result` → 독립 검증 → 병합 → Pages → Worker 자동(D-143·D-144). 브랜치 보호, 실패 잠금(D-102), 재시도 금지, 비상 정지 변수, 자격 증명 없는 빌드, `worker-production-approval` Environment를 우회하지 않는다. 배포 결과가 불확실하면 읽기 전용 검사로 먼저 대조하고 같은 커밋은 다시 배포하지 않는다(D-145).
- 출시 전 단계의 법률 검토(D-234): 지금 필요한 보호 조치(기본 처리방침·개인정보 삭제·계정 보안)는 유지하되, 의무가 확인되지 않은 법률 항목은 "미확정 법률 검토 항목"으로 기록만 하고 선제 구현하지 않는다. 수익화·결제 법률 검토는 그 기능의 도입 준비 때 한다. 불확실한 사항을 확정하거나 준수 완료로 보고하지 않고, 법률 검토를 이유로 관련 없는 개발을 지연하지 않는다.
- Critical·High 또는 출시 차단 문제가 있으면 배포하지 않는다. 같은 문제의 자동 수정·재검증은 3회까지.

## 4. 기록 규칙 — 무엇을 어디에

| 정보 | 위치 |
|---|---|
| 작업 진행 상태(ID·브랜치·HEAD·테스트·다음 단계·승인·질문 수) | `docs/context/tasks/<ID>.json` (자기 작업 파일만, 브랜치와 함께 커밋) |
| 현재 운영 상태·진행 사이클·차단 항목 | [STATUS](docs/context/STATUS.md) (현재 사실만, 과거는 지움) |
| 결정 | **D-679부터 [`docs/context/decisions/D-<번호>.md`](docs/context/decisions/README.md) 한 결정당 한 파일**(이력 D-678까지는 [DECISIONS](docs/context/DECISIONS.md)에 그대로, 더 덧붙이지 않음). 트랙 예약 번호 사용(D-148). 남의 항목은 고치지 않는다. 바뀐 정책은 새 항목 + [POLICIES](docs/context/POLICIES.md) §2 갱신 |
| 반복된 실패와 재발 방지 | [LESSONS](docs/context/LESSONS.md) |
| 기능별 설계·검증 결과 | 주제 문서(`docs/context/*`, `docs/online/*`, `docs/economy/*`, `docs/operations/*` 등), 허브 색인에 한 줄 |
| AI 실험 수치 | [RESULTS](docs/context/RESULTS.md), 후보·우선순위는 TECHNIQUES·ROADMAP |
| 자동 생성 상태 | `docs/context/_generated/` — **수동 편집 금지**, Context sync가 `automation/context-sync` PR로 갱신 |

- 비공개 보고서·재현 자료·시크릿·개인정보는 공개 저장소(문서·작업 기록·Issue·PR)에 올리지 않는다(D-098).
- ChatGPT·Claude 대화는 자동으로 저장소에 들어가지 않는다. 남겨야 할 결정과 요청은 커밋으로 남긴다.
- 문서 변경은 가능하면 제품 코드와 다른 커밋으로 한다.

## 5. 구현·검증

- CI: `npm ci`, `npm test`, `npm run build`, Playwright. 필수 체크는 `ci-result`. 실제로 실행하지 않은 시험을 통과로 보고하지 않는다.
- 검증 담당은 구현 보고서만 믿지 않고 대상 SHA의 실제 코드·CI·재현 시험으로 확인한다.
- 꾸미기 상품을 추가하거나 효과를 바꾸면 복합 장착(시너지 짝·가장 무거운 기존 조합 포함) 성능을 측정해 PR에 싣는다. 기준·도구는 [COSMETIC-PERF-POLICY](docs/operations/COSMETIC-PERF-POLICY.md)(D-776). 에뮬레이션과 실기기를 따로 보고한다.
- UI 품질 검증 도구(VISUAL-QA-1, D-855~D-858): 화면을 바꾸는 PR은 레이아웃 지표 시험(`tests/ui/visual-qa*.spec.ts`, 넓게는 `visual-qa-matrix.yml`)을 통과해야 한다. 고치는 PR은 `tests/ui/layout/known-issues.json`의 해당 항목을 지운다. 예산(`rules.ts`) 완화는 근거와 전후 측정값을 PR에 적는다. 원칙은 UI 품질 영구 원칙(AGENTS §10, D-851), 상세는 [UI-QUALITY-POLICY](docs/operations/UI-QUALITY-POLICY.md).
- 실서비스 경로(온라인 진입·결과 화면)를 바꾸면 `scripts/online-live-check.ts`도 같이 고친다(LESSONS L-02).
- 커밋 신원은 세션 기본값(`Claude <noreply@anthropic.com>`)을 쓴다. `git config user.*`를 설정하지 않는다(worktree는 `.git/config`를 공유한다). 임시 저장소에는 `git -c user.email=…`이나 `GIT_AUTHOR_*`를 그 명령에만 준다. push 전 `node scripts/ci/check-commit-authors.mjs origin/main..HEAD`. PR CI가 허용 목록 밖 이메일을 막는다(D-228, LESSONS L-10).

## 6. AI 연구 규칙 (연구 재개 시)

- 게임은 12칸 Nintendo-style Yacht Dice. 미국식 13칸 Yahtzee 수치와 섞지 않는다.
- 단독 기대점수와 1:1 승리점수율은 다른 목표다. DP Expert는 기대점수 기준선, Win DP 계열은 승률 목적이다.
- 기존 모델·가중치·DP 테이블을 보존하고 새 후보는 별도 이름으로 추가한다. RNG/seed를 읽어 미래 눈을 예측하는 것은 금지(D-004).
- 성능 보고: 상대, 모델 커밋, 평가 시드, 승리점수율(무승부 0.5), 선후공, 신뢰구간, 평균 점수, 실행 비용. 개발·선택에 쓴 시드를 최종 홀드아웃이라 부르지 않는다.
- AI 연구는 잠정 종료 상태다(D-V7-6, "매우 어려움" = v4-D).

## 7. AI 자원 관리 (DEVOPS-4, 영구)

사용량 초기화·컨텍스트 압축·새 스레드·재개·총괄 교체 뒤에도 적용한다. 상세는 [AI-RESOURCE-POLICY](docs/operations/AI-RESOURCE-POLICY.md).

- 기본 모델은 **Sonnet**. Opus Medium을 기본값으로 쓰지 않는다. 총괄은 스레드를 만들 때마다 모델·Effort·근거를 명시한다(Opus High+: 고난도 연구·심층 보안·경제 어뷰징 / Opus Medium: 총괄·주요 판단·통합 검토 / Sonnet Medium: 일반 개발·검증 / Sonnet Low: 병합·배포·반복 / Haiku Low: 로그·상태·문서).
- **모델은 이름이 아니라 능력 등급(`deep`·`standard`·`efficient`·`light`)으로 고른다**(D-1610). 등급별 모델·추론 강도·시험 중 모델은 `harness/policy.json`의 `models`가 원본이고 `node scripts/harness/policy.mjs models resolve|compare|check`로 판정한다. 보안·인증·재화·경제·온라인 서버·위험도 high는 시험 중 모델에 배정하지 않는다. 신모델은 AI-RESOURCE-POLICY §8 절차(공식 확인 → 레지스트리 시험 항목 → 제한 적용 → `model_assignment.outcome` 기록 → `models compare`)로만 도입하고, 측정하지 않은 개선율·절약률은 주장하지 않는다. **OWNER 12-23(D-1611): 앞으로 5.5 대신 Sonnet 5.6·Opus 5.6이 기본이고 5.5는 복귀용이다**(고위험 포함, 근거는 측정이 아니라 OWNER 결정).
- 모든 스레드는 시작·재개·압축 뒤에 작업 기록의 `model_assignment`를 확인·갱신한다. 실제 실행 모델은 확인하고(`get_session`), 못 하면 `unverifiable`로 적는다. 지원되지 않는 설정을 적용된 것처럼 보고하지 않는다.
- 부족하면 근거를 남기고 상향, 끝나면 하향한다. 실행 중 스레드의 모델은 총괄이 바꿀 수 없다.
- 사용량은 확인 가능할 때만 구간 규칙을 적용하고, 반복 폴링하지 않는다. 추가 유료 API·과금은 OWNER 승인 없이 도입하지 않는다.

## 8. 개발 생산성·지속적 배포 (DEVOPS-5, 영구)

사용량 초기화·압축·새 스레드·재개·총괄 교체 뒤에도 §7과 함께 적용한다. 상세는 [DEVELOPMENT-DELIVERY-POLICY](docs/operations/DEVELOPMENT-DELIVERY-POLICY.md).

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

§7·§8과 함께 적용한다(초기화·압축·새 스레드·재개·총괄 교체 뒤에도). 상세·근거는 [DEVOPS-6-THROUGHPUT](docs/operations/DEVOPS-6-THROUGHPUT.md), 결정 D-830~D-835.

- 병목은 에이전트 수가 아니라 strict main의 **직렬 병합 단계**(시간당 약 5건)다. 병합 전담은 `node scripts/ci/merge-watch.mjs plan`으로 큐를 보고 `drain --apply --loop 180`(background)으로 **현재 PR 1개만** 갱신·병합한다. 나머지 PR은 갱신하지 않는다(갱신하면 CI가 헛돈다). 수동 Worker 승인 PR은 맨 뒤.
- 문서·작업 기록만 바꾸는 PR을 건건이 열지 않는다. 같은 스레드의 제품 PR에 문서 커밋으로 넣거나 종료 때 한 PR로 낸다. 제품 코드 PR은 문서 PR을 기다리지 않는다.
- 동시 구현 스레드는 8개 내외가 기본. `plan`의 큐가 ≤3건·예상 ≤45분일 때만 늘리고(10~12개는 PR을 적게 만드는 연구·감사·독립 모듈), 큐 >6건이거나 검증 필요 ≥4건이면 6개로 줄인다. 사용량 70% 이상은 확장하지 않는다. 에이전트 수 증가는 성과가 아니다.
- 구현 스레드는 PR 뒤 유휴하지 않고 파일이 겹치지 않는 다음 작업을 한다. 독립 검증은 Ready(전체 CI 시작)와 동시에 시작한다. 시작 때 변경 파일·선행 작업을 정해 같은 파일을 3개 이상 PR이 바꾸지 않게 한다.
- UI/UX 작업은 구현 전에 변경 목표·완료 조건·조작 흐름·상태별 화면·모바일 뷰포트·성능 예산을 적고, 검증은 완료 조건을 실제 화면으로 대조한다.
- 지표는 `delivery-metrics.mjs`로 잰다. 측정하지 못한 값과 추정은 그렇게 표시한다. strict 해제·새 토큰·유료 Runner·보호 완화는 OWNER 승인 없이 하지 않는다.

## 10. UI 품질 영구 원칙 (D-851, OWNER 12-02)

화면을 바꾸는 모든 작업에 적용한다(초기화·압축·새 스레드·재개·총괄 교체 뒤에도).

- 화면 품질은 **기능 + 시각 품질**이다. 최소 크기·클릭 가능 여부만 통과하고 비율·여백·균형이 나쁘면 완료가 아니다.
- 공간을 효율적으로 쓴다. 핵심 영역(예: 주사위 트레이)의 몫을 쓰고, 빈 공간이 남으면 그 영역에 돌려준다. 보드 높이만 키우는 것은 해결이 아니다.
- 작은 화면(320×568~375×667)과 가로 모드를 항상 함께 본다. 회전 뒤 canvas·레이아웃이 다시 계산되는지 확인한다.
- 여러 변경이 같은 공간을 쓰면(보드 열의 퀵바·트레이·굴리기 영역 등) **통합 뒤에 다시 잰다.** 개별 PR 통과가 합쳐진 화면의 통과가 아니다. 공유 공간을 바꾸는 PR은 통합 배치 시험(트레이 몫·빈 공간·턴 전환 이동·회전)을 함께 갱신한다. 계약: 보드 열에 부품을 더하면 `--pt-board-extra`에 그 높이를 지정한다(D-811).
- **에뮬레이션과 실기기를 따로 보고한다.** 에뮬레이션 수치를 실기기 확인으로 쓰지 않는다.
- 사용자가 보고한 화면 회귀는 재현 뒤 **자동 시험으로 고정**한다(`tests/ui/online-tray-phone.spec.ts` 등).

**그래픽 제작(ART-HARNESS-1, D-1720, OWNER 12-23, 영구)**: 보드판·주사위·생물·건축물·뽑기·이모티콘·프로필·효과·상점 그림을 만들거나 고치는 작업은 `artwork-craft` skill을 먼저 읽고 그 순서를 따른다. 만든 맥락을 모르는 다른 눈(`art-critic` 또는 새 에이전트)이 실제 화면 그림을 [기준선](docs/art/baseline/README.md)과 견주어 통과시켜야 연구실 후보가 된다. 구현·시험 통과만으로 완료로 적지 않는다. 이 평가는 후보를 거르는 용도이고 최종 품질 판단과 채택은 OWNER가 한다(§13). 채택 전에는 운영 그래픽을 바꾸지 않는다. 방향은 [ART-DIRECTION](docs/art/ART-DIRECTION.md), 목록과 우선순위는 [GRAPHICS-INVENTORY](docs/art/GRAPHICS-INVENTORY.md).

## 11. 토큰 효율 (TOKEN-EFFICIENCY-1, D-920, 영구)

§7~§9와 함께 적용한다. 상세는 [TOKEN-EFFICIENCY-1](docs/operations/TOKEN-EFFICIENCY-1.md). 비용은 호출 수 × 컨텍스트 크기이므로 둘을 줄인다. 품질·검증·안전장치는 줄이지 않는다.

- 기다리면서 조회하지 않는다. CI·검증·병합 대기는 PR 구독이나 `node scripts/ci/pr-events.mjs watch --agent-only`(Monitor)로 이벤트를 받고 턴을 끝낸다.
- 성공 로그를 읽지 않는다. CI는 `node scripts/ci/ci-digest.mjs <PR>`(실패 항목만), 큐는 `merge-watch.mjs plan`.
- 문서·코드는 작업에 필요한 구간만 읽는다. 컨텍스트가 매우 커진 장기 스레드는 작업 기록에 상태를 남기고 인계한다.
- 측정은 `node scripts/context/token-usage.mjs <transcript>`로 하고, 측정할 수 없는 값(프로젝트·스레드별 누적)은 미측정으로 적는다.

## 12. 사용자 화면 문구 (COPY-STYLE-1, D-770, 영구)

신규 기능과 다국어 현지화에도 같은 기준을 쓴다. 상세는 [D-770](docs/context/decisions/D-770.md).

- UI로 이해되는 정보는 글로 반복하지 않는다. 간결하고 자연스러운 한국어를 쓴다.
- 과도한 안심 문구("현금 결제는 없어요"), 당연한 설명, 부정형 설명, 개발자 관점 설명(서버·해시 등)을 일반 화면에 두지 않는다. 긴 설명은 도움말·툴팁·상세 화면으로 보낸다.
- 법적 필수 고지, 확률, 구매 조건, 오류·보안 경고, 분석 해석에 필요한 정확도 정보는 지우지 않고 적절한 위치로 옮겨 간결히 쓴다.
- 문구를 지우면 여백·정렬·카드 크기·모바일 스크롤 길이도 함께 고친다.
- 꾸미기 상품을 추가·변경하면 보드판+주사위 복합 장착 성능을 검증한다.

## 13. 검증 분담 (VERIFY-SPLIT, D-1180, OWNER 12-07, 영구)

- **주관적 품질(UI/UX·그래픽·애니메이션·조작감·재미·편의성)과 실사용 검증은 OWNER가 직접 판단한다.** 에이전트는 이를 판정하거나 "실사용 검증 완료"로 보고하지 않는다. 실기기 체크리스트·주관 평가·반복 확인 요청을 만들지 않는다.
- 에이전트는 객관적 기술 검증만 한다: 로직·런타임·콘솔·API·서버·데이터 정합성·동기화·보안·성능 회귀·화면 잘림/중첩/버튼 미작동·회귀·CI/CD. 배포 뒤 빌드 SHA·콘솔·API 확인(기술적 실서비스 검증)은 유지한다.
- 기술 문제는 분석→수정→시험→배포까지 진행하고, 통과했으면 실사용 확인을 이유로 지연하지 않는다. 보안 정책·수동 Worker 승인은 그대로.
- 보고는 수정한 버그·미해결 기술 문제·배포 결과·OWNER 결정 사항만.

## 14. CI·시험·병합 비용 (DEVOPS-7, D-1200~D-1203, 영구)

§8·§9와 함께 적용한다(초기화·압축·새 스레드·재개·총괄 교체 뒤에도). 실측·근거는 [DEVOPS-7-CI-PIPELINE](docs/operations/DEVOPS-7-CI-PIPELINE.md).

- 비용은 추측하지 않고 `node scripts/ci/ci-baseline.mjs`로 잰다(wall·Runner 분·샤드 불균형·브랜치당 전체 실행 수). 측정하지 못한 값은 미측정으로 적는다. CI 변경은 전후를 같은 도구로 비교한다.
- 브라우저 스위트는 CI 비용의 대부분이다. 문서·작업 기록·`tests/*.test.ts`만 바뀐 후속 커밋·갱신은 `inputs` 레인(Vitest·빌드 전체 + 스모크)이라 전체 실행이 다시 돌지 않는다(`scripts/ci/inputs-reuse.mjs`). 이 허용 목록을 넓히려면 그 경로를 브라우저 시험과 빌드가 읽지 않는다는 증명과 독립 검증이 필요하다.
- 샤드 시간표는 낡지 않게 하네스가 본다(D-1207): 시작 브리핑이 등록 비율·측정 시점을 보여 주고, 매주 `Delivery report`의 `shard-health` 잡이 실제 실행으로 불균형(p50 3분 초과)·등록 비율·spec 증가를 판정하며, `node scripts/ci/shard-health.mjs check|compare`로 직접 본다. 갱신이 필요하면 `node scripts/ci/shard-health.mjs refresh --apply`(보호 장치 통과 시에만 씀, 최근 9회 중앙값)를 **다음 제품 PR에 묶는다.** 정기 데이터 PR은 병합 큐를 막으므로 만들지 않는다. 갱신 PR은 `scripts/ci/**`·시간표 변경이라 high 위험이고, 병합 뒤 `compare`로 전후를 확인한다.
- 영향도 기반 정식 병합 검사는 하지 않는다(공용 번들 69%, D-1202). 재개 조건은 D-1202.
- 시험 최적화는 검증 의미를 유지한다: 타임아웃 확대·assertion 삭제·실패 무시 금지, 대기는 이벤트 기반으로, AI 대전 시험은 연출 시점을 단언하지 않을 때만 설정의 "AI 행동 속도: 빠르게"를 쓴다.
- `deploy.yml`·`scripts/ci/**`·`playwright-timings.json` 변경은 high 위험(독립 검증). Merge Queue·strict 해제·유료 Runner·투기 브랜치용 쓰기 권한은 OWNER 승인 없이 도입하지 않는다(D-1203).

## 16. 하네스 엔지니어링 (HARNESS-ENGINEERING-1, D-1340~D-1349, OWNER 12-12, 영구)

초기화·압축·새 스레드·재개·총괄 교체 뒤에도 적용한다. 원본은 [`harness/policy.json`](harness/policy.json)이고 이 절의 원칙 목록은 거기서 생성된다(`node scripts/harness/policy.mjs principles --write`, 어긋나면 단위 시험이 실패). 설계·적용 범위·지표는 [HARNESS-ENGINEERING-1](docs/operations/HARNESS-ENGINEERING-1.md). §15(Chrome 우선)의 세부 절차는 `chrome-admin-task` skill.

<!-- harness:principles:begin (생성: node scripts/harness/policy.mjs principles --write, 원본 harness/policy.json) -->
1. `automation-first` — 자동화 최우선: AI가 직접 → Claude Code → Claude in Chrome → 스크립트·API·Actions 순으로 처리하고, 위 방법이 모두 불가능할 때만 OWNER에게 수동 작업을 요청한다.
2. `chrome-first` — 브라우저 관리 작업(Cloudflare·GitHub·Vercel·Supabase 등의 조회·설정·토큰 발급)은 OWNER에게 안내하기 전에 Claude in Chrome으로 직접 처리한다. OWNER에게는 로그인·보안 인증·플랫폼 필수 승인·비밀 값 붙여넣기만 요청한다.
3. `minimal-owner-intervention` — OWNER 개입 최소화: 질문 전 5단계(기승인? 정책에 답? 위임 범위? 조사로 해결? 실제 OWNER 권한 필요?)를 거치고, 불가피한 요청은 한 번에 묶는다. OWNER는 방향·실사용·주관 품질·사업 판단·필수 승인에 집중한다.
4. `parallel-independent-work` — 독립 작업 병렬 진행: 막힌 작업이 있어도 파일이 겹치지 않는 다른 작업은 계속한다. 실패하면 OWNER 재지시를 기다리지 않고 원인 조사→수정→제한된 재시도→독립 검증 순으로 처리한다.
5. `no-duplicate-work` — 중복 구현 방지: 시작 때 task-state remote·열린 PR·결정 번호 예약을 대조하고, 같은 파일을 여러 스레드가 건드리면 조율한다.
6. `no-extra-cost` — 추가 과금 금지: 유료 플랜·유료 API·신규 비용·유료 Runner는 OWNER 승인 없이 도입하지 않고, 무료 한도 안의 방법을 우선한다.
7. `respect-decisions` — 기존 결정 존중: 이미 승인·채택된 정책과 OWNER 결정(POLICIES·decisions·프로젝트 메모리)을 다시 묻거나 뒤집지 않는다. 바뀐 정책은 새 결정과 POLICIES 갱신으로만 바꾼다.
8. `independent-verification` — 독립 검증 유지: 구현과 검증은 다른 스레드가 맡고(Codex 미사용, D-146), medium·high PR은 대상 SHA의 YACHTLAB-VERIFY 기록 없이는 병합하지 않는다. 검증은 보고서가 아니라 diff·CI·재현으로 한다.
9. `mandatory-approvals` — 필수 승인·보안 정책 준수: worker-production-approval, 브랜치 보호, 실패 잠금, 비상 정지, 비밀 값 입력 제한, 플랫폼 권한 확인을 우회하지 않고, Approve·Allow·Review 같은 승인 버튼은 Chrome으로도 누르지 않는다. AI가 안전하다고 판단한 것만으로 객관적 규칙을 무시하지 않는다.
10. `policy-self-protection` — 정책 자기보호: 자동화 정책·Hooks·권한 설정·승인 규칙을 바꾸는 변경은 high 위험이며 독립 검증이 필요하다. 권한 확대·규칙 약화는 자체 개선을 이유로 적용하지 않고 OWNER 승인 표식(YACHTLAB-OWNER-APPROVAL)을 받는다. 표식은 같은 계정의 댓글도 통과하는 감사 가능한 정지선이지 암호학적 증명이 아니다.
11. `least-permission-expansion` — 최소 권한 확대(OWNER 12-14): 네트워크·환경·시크릿·저장소 권한 확대는 기존 권한으로 가능한 대체 경로(이미 허용된 도메인·공식 미러·API, Chrome 읽기, OWNER 제공 자료)를 먼저 시도하고, 불가능할 때만 요청한다. 요청은 대상 도메인(구체 호스트)·읽기 전용·적용 기간·다른 작업에 미치는 영향·복구 방법·시도한 대체 경로를 명시하고(`node scripts/harness/permission-request.mjs`), 전체 인터넷 허용·샌드박스 해제·불필요한 파일·시크릿·저장소 권한 확대는 요청하지 않는다.
12. `read-only-first` — 읽기 전용 우선·막힘 대응(OWNER 12-16): 공개 정보 조회·웹 검색·리뷰 조사 같은 읽기 전용 작업은 승인 없이 쓸 수 있는 도구(WebSearch·WebFetch·공식 API·공개 미러·저장소 안 자료)를 먼저 쓰고, 브라우저·기기 접근은 그 도구로 안 될 때만 쓴다. 권한 프롬프트나 접근 차단에 막히면 기다리지 않고 ① 허용된 대체 경로로 같은 정보를 찾고 ② 안 되면 그 출처를 건너뛴 사실을 기록한 채 다른 출처·다른 작업으로 계속한다(막힌 출처 하나 때문에 작업 전체를 멈추지 않는다). 플랫폼이 강제하는 권한은 우회하지 않는다. OWNER 승인은 본인 인증·민감 정보 접근·외부 게시(마케팅 위임 범위 밖)·비용 발생·운영 환경 변경처럼 실제 판단이 필요한 경우에만 요청한다. 마케팅을 포함한 모든 작업 트랙에 공통이다.
13. `marketing-delegation` — 마케팅 포괄 위임(OWNER 12-17): 마케팅·홍보·사용자 확보·시장 조사(공식 홍보 채널 생성·프로필 설정, 콘텐츠 제작·편집·게시·예약·수정, 무료 플랫폼 등록, 커뮤니티 홍보, 경쟁사 조사·공개 리뷰 수집, SEO·GEO, 마케팅 실험·성과 분석)는 사전 승인된 업무라 게시물·영상 단위로 OWNER 승인을 받지 않고 스스로 판단·실행한다. 기존 YachtDiceLab 공식 계정만 쓰고(개인 계정 대리·계정 중복 생성 금지) 플랫폼 정책·저작권·개인정보·자동화 허용 범위를 지키며, 스팸·허위 광고·가짜 리뷰·인위적 추천·참여 조작은 금지, 추가 비용은 $0이다. 유료 결제·계약·법적 책임·민감한 개인정보 처리·계정 소유권·보안 설정 변경·본인 인증, 그리고 중요한 신규 법적 의무나 개인정보 제공이 필요한 가입만 OWNER 몫이다. OWNER는 개별 승인자가 아니라 최종 의사결정권자이므로 성과와 중요한 의사결정 사항만 모아 보고한다. 공개 리뷰 수집·경쟁 서비스 분석·사용자 요구 분석은 정기적으로 하고 실제 제품 개선과 신규 이용자 확보 실행으로 연결한다(조사·보고서에서 끝내지 않는다). 플랫폼 권한 요청은 우회·해제하지 않고 허용된 도구와 최소 권한 경로를 쓰며, 파일 업로드 등 특정 도구에서 막히면 다른 허용된 도구나 공식 API를 먼저 검토하고(사다리: 공식 API → 플랫폼 예약·초안 → 허용된 브라우저 도구 → 마지막에 OWNER 보조 한 단계), 승인을 기다리는 작업이 있어도 다른 작업을 계속하고 멈추지 않는다.
14. `environment-selection` — 작업 유형별 도구·실행 환경 선택(OWNER 12-17 10:37Z, Claude Desktop 컴퓨터 제어·로컬 파일·Chrome 연동 허용): 가장 가볍고 좁은 환경을 먼저 쓴다. ① 코드·시험·빌드·CI·PR·문서·저장소 작업은 클라우드 세션(재현 가능, 로컬 비밀·파일 불필요). ② 공개 정보 조회·리뷰·시장 조사는 WebSearch·WebFetch·공식 API(승인 없음, 원칙 read-only-first). ③ 로컬 파일(영상 원본 등) 읽기·쓰기, 파일 선택 창·업로드 대화상자, 로컬 렌더링·데스크톱 앱처럼 OWNER 기기에서만 되는 일은 로컬 장치 도구(폴더 접근 → Remote Control → Computer Use 순으로 좁은 것부터). ④ 로그인된 브라우저가 필요한 관리·게시 화면은 Claude in Chrome. 한 작업이 여러 유형이면 단계별로 나눠 각 단계에 맞는 환경을 쓰고, 클라우드와 로컬의 결과는 저장소·프로젝트 파일로 주고받는다. 막히면 대체 경로 사다리(공식 API → 플랫폼 예약·초안 → 허용된 브라우저 도구 → 로컬 장치 도구 → OWNER 보조 한 단계)를 따른다. OWNER가 컴퓨터 제어를 켜 둔 것은 도구 사용 허가이지 승인 면제가 아니다: 플랫폼의 권한·앱 접근 승인 카드와 Approve·Allow 버튼은 누르거나 우회하지 않고(D-1345), 본인 인증·CAPTCHA·결제·비밀 값 입력은 하지 않으며, 필요한 폴더·앱만 쓰고 로컬 개인 파일·자격 증명은 저장소·채팅에 복사하지 않는다. 파일 업로드가 브라우저 파일 창에서 막히면(OWNER 12-17 11:13Z, 파일은 이미 있다) OWNER에게 파일 창 조작을 넘기기 전에 ① 파일 직접 전달(확장 업로드 도구·지원되는 자동화로 input[type=file]에 경로 전달) ② 지원되는 브라우저 자동화 ③ 공식 API(무료 범위, 가입·약관 동의가 OWNER 몫인지 구체 확인) ④ 예약·초안 ⑤ 컴퓨터 제어 순으로 실제로 시도하고, 모두 불가능할 때만 시도별 근거와 함께 막힌 한 단계를 요청한다. 판정은 `node scripts/harness/policy.mjs access env '<작업>'`.
15. `judgment-quality` — 조사·판단·문제 해결 품질(OWNER 12-17 11:24Z, 출발 사례 H-021 YouTube API 정책 오판): 작업을 '불가능'이라 판단하거나 OWNER에게 넘기거나 API·정책·한도·가격처럼 변하는 사실에 기대기 전에 판단 기록(judgment)을 쓴다. ① 사실·추정·가정을 구분해 적는다. ② 근거마다 출처·날짜·읽은 시각을 적고, 변하는 사실은 공식 문서의 현재 내용과 변경 이력(revision history·릴리스 노트)을 직접 읽어 확인한다(기억·검색 요약·날짜 없는 도움말은 약한 근거). ③ 독립된 출처 2곳 이상으로 교차 확인하고, 어긋나면 더 새롭고 1차인 쪽을 따르며 어긋남을 적는다. ④ 대체 도구·경로를 3개 이상 실제로 시도하거나 불가 이유를 적는다. ⑤ '불가능' 판단은 작성자가 아닌 다른 스레드·검증자의 독립 재검토를 받는다. ⑥ 틀린 판단은 원인을 분류해 사건(wrong_stop·stale_evidence)으로 기록하고 같은 유형을 회귀 시험 묶음에 넣는다. 특정 사례의 예외 규칙을 늘리지 않고 이 절차를 모든 작업에 적용한다. 검사는 `node scripts/harness/policy.mjs judgment check <파일>`, 측정은 metrics `problem_solving`(기록 기반 대리 지표, 미측정 항목은 그렇게 표시).
<!-- harness:principles:end -->

- **위험 등급**: low는 자동, medium은 정책 검사와 독립 검증 뒤 진행, high는 플랫폼·보안 정책의 필수 승인을 지킨다. 판정 도구: `node scripts/harness/policy.mjs command|edit|pr`. 같은 엔진이 Hook(Hook이 도는 세션), `pr-risk`·`merge-readiness`(CI·병합 단계)에서 쓰인다.
- **Hook은 Project 스레드에서 돌지 않는다**: Project 클라우드 스레드는 저장소의 `CLAUDE.md`·skills·agents만 불러오고 `.claude/settings.json`의 Hook·권한 규칙은 적용하지 않는다(Claude Code 공식 문서). 그래서 강제는 ① 시작 skill(`harness-start`) ② CI·병합 검사 ③ 시험이 맡고, Hook은 CLI·Remote Control·단독 클라우드 세션의 추가 방어선이다. 적용 여부를 확인하지 않고 "강제된다"고 보고하지 않는다.
- **정책 자기보호**: `harness/`·`scripts/harness/`·`.claude/`·`AGENTS.md`·`CLAUDE.md`·`.github/CODEOWNERS` 변경은 high(독립 검증). 권한 확대·승인 규칙 약화·신규 비용 가능성은 OWNER 승인 표식 `YACHTLAB-OWNER-APPROVAL sha=<head> gate=<게이트> ref=<OWNER 메시지 id>`(OWNER·협업자 댓글)가 없으면 `merge-readiness`가 `owner-approval-missing`으로 대기시킨다. 게이트: 권한 확대, 규칙 약화(권한·보호 경로·규칙·시험 assertion·CODEOWNERS 축소, 보호 파일 삭제, 엔진·Hook 기존 코드 변경), 신규 비용. **한계**: 표식 작성자는 `author_association`으로만 판정하므로 에이전트가 OWNER 계정으로 쓴 댓글도 통과한다. "정책을 고친 스레드가 스스로 승인하지 않는다"는 규칙이지 기술적으로 강제되는 것이 아니다(기술적 강제는 Ruleset의 Code Owners 리뷰 필수화, 제안 대기). 표식의 `ref`에 실제 OWNER 메시지 id를 적고 만들어 쓰지 않는다.
- **병합 순서와 OWNER 승인(D-1346)**: 승인은 한 head에 묶이므로 OWNER 승인이 필요한 PR은 병합 큐 맨 뒤에 두고, 최종 head(검증·CI·최신 main 확정)에서만 OWNER에게 요청한다(`merge-readiness`의 `ownerRequestReady`). 요청이 열린 동안 늦게 온 PR은 갱신·병합하지 않는다(`merge-watch.mjs plan`의 승인 창). 최신 head 검증·보안 검사는 생략하지 않는다. GitHub Merge Queue는 개인 계정 저장소라 쓸 수 없다(D-1203).
- **병합 정체 감시(D-1347)**: 병합 담당은 채팅 세션이라 턴이 끝나면 백그라운드 `drain`도 멈춘다. 큐가 비기 전에 턴을 끝낼 때는 **주 예약과 백업 예약 한 쌍**을 건다(D-1348): 주 예약은 자기 세션에 `send_later`(15→30→60→120분, 변화 없으면 늘림), 백업은 그보다 25분 뒤 **새 세션**을 여는 예약 작업이며 주 예약이 깨어나 점검을 끝내면 백업을 삭제하고 다음 쌍을 건다(건강하면 백업은 돌지 않아 비용 0, 세션이 사라지면 백업이 큐를 이어받는다). 쌍은 `node scripts/ci/merge-rearm.mjs plan`이 만들고, 누락·중복·지연은 `list_triggers` 결과를 저장해 `merge-rearm.mjs audit --triggers <파일>`로 점검한다. GitHub `schedule`은 이 저장소에서 하루 1~2회만 돌아 안전망이 못 된다(실측). **준비된 OWNER 승인(D-1539, 사건 H-022)**: `stall-watch check`가 `status=waiting` 실행(수동 Worker 배포의 `worker-production-approval` 등)을 `OWNER 승인 대기` 줄로 링크와 함께 보이고, 30분을 넘으면 정체로 취급한다. 그 줄을 본 병합 점검은 링크를 즉시 코디네이터에 보내고 코디네이터는 OWNER에게 바로 전한다. "묶어서 전달"은 그 시점에 준비된 건을 한 메시지로 보내는 뜻이지 새 건을 기다리거나 OWNER 부재를 이유로 준비된 승인을 30분 넘게 보류하는 뜻이 아니다(OWNER가 방해 금지를 명시한 경우만 예외이고 그때도 다음 전달 시각을 적는다). 깨어나면 `merge-watch.mjs plan`과 `node scripts/ci/stall-watch.mjs check`를 먼저 본다. 정체 복구는 `stall-watch.mjs recover --apply`(head의 갱신·자동 병합 켜기 한 단계, 시간당 상한)만 쓰고 OWNER 승인·검증·CI는 우회하지 않는다. 30분 간격 스케줄 `Delivery report`의 `stall` 잡이 정체·배포 이상을 실패 실행으로 알린다.
- **호환 게이트·자동 롤백(D-1530, 사건 H-016, OWNER 12-15)**: Pages 배포(`deploy.yml`, 구주소 이전용)와 공식 도메인 배포(`deploy-site.yml`, D-1531)는 둘 다 빌드의 `public/client-contract.json`(서버에 요구하는 것: `credentialedCors`, `feature:<이름>`)과 기본 검사(`/healthz`·CORS 사전요청·`/api/features`: signIn·quickMatch 켜짐, ads 꺼짐, 기대값은 `harness/server-compat.json`)를 라이브 Worker에 읽기 전용으로 대조한다. 명백한 비호환이면 배포 전에 멈추고, 배포 뒤 라이브 빌드를 확인해 어긋나면 마지막 검증 빌드로 복원한다(Pages는 `pages-last-good`, 공식 사이트는 `site-last-good`; 네트워크·5xx는 inconclusive라 막지 않음). 서버 요구를 켜는 클라이언트 변경(기본 꺼짐 플래그 켜기 포함)은 계약에 토큰을 추가하고 `gated`로 선언한다. 판 전체 검사는 Worker 릴리스 뒤에만 돈다. 상세 [HARNESS-ENGINEERING-2 §12](docs/operations/HARNESS-ENGINEERING-2.md).
- **읽기 전용 우선 판정(D-1532, 사건 H-018, OWNER 12-16)**: 승인을 요청하기 전에 `node scripts/harness/policy.mjs access classify '<요청>'`로 OWNER 판단 몫인지 가른다(본인 인증·민감 정보·외부 게시·비용·운영 변경·실기기만 `ask-owner`, 권한 우회 요청은 `refuse`). 읽기가 막히면 `access after-block`으로 승인 프롬프트가 필요 없는 다음 도구(WebSearch → WebFetch → 공식 API → 저장소 자료)를 고르거나 출처를 건너뛰고 다른 작업을 이어간다. OWNER 대기 중인 작업 기록은 이어갈 `next_steps`를 둔다(`access audit`·시작 브리핑이 불필요한 승인·이어갈 작업 없음·오래된 대기를 표시). 호스트·네트워크 허용 요청은 읽기 문장이어도 `ask-owner [permission]`(양식 `permission-request.mjs`)이고, 스레드 목록은 `access threads <목록.json>`으로 조용한 working 스레드(`idle-working`)와 `blocked`를 가려 깨우거나 점검한다(D-1533). 규칙 원본은 `harness/policy.json`의 `access`. **마케팅 포괄 위임(D-1534, OWNER 12-17)**: 마케팅·홍보·사용자 확보·시장 조사의 계정 생성·프로필·콘텐츠 게시·예약·수정·무료 플랫폼 등록·커뮤니티 홍보·경쟁사·공개 리뷰 조사·SEO·GEO·실험은 `classify`가 `delegated`로 판정하는 사전 승인 업무라 게시물 단위로 묻지 않고 공식 계정으로 실행한다. 비용·계약·법적 책임·민감 정보·계정 소유권·보안·본인 인증·네트워크 허용은 마케팅 문장이어도 `ask-owner`, 스팸·가짜 리뷰·개인 계정 대리·중복 계정·참여 조작은 `refuse`다. 상세 [HARNESS-ENGINEERING-2 §13](docs/operations/HARNESS-ENGINEERING-2.md) 보완(D-1535): 약관 위반·저작권 침해·크롤링 봇·비방 문구는 `refuse`, 마케팅 행위가 도구(예: 파일 업로드)에 막히면 `access after-block`이 사다리(공식 API → 플랫폼 예약·초안 → 허용된 브라우저 도구 → 로컬 장치 도구 → OWNER 보조 한 단계)의 다음 단계를 고르고 다른 작업을 이어간다. 실행 환경(클라우드·공개 읽기 도구·OWNER 로컬 장치·Claude in Chrome·OWNER 직접)은 작업 유형으로 `access env '<작업>'`가 가르고(D-1536), 컴퓨터 제어 허용은 승인 면제가 아니라 도구 사용 허가다. 업로드가 파일 창에서 막히면(D-1537, H-020) OWNER에게 넘기기 전에 `access after-block`의 업로드 사다리(파일 직접 전달 → 지원되는 브라우저 자동화 → 공식 API → 예약·초안 → 컴퓨터 제어)를 실제로 시도하고, OWNER 요청에는 단계별 시도 근거(`--attempts`)를 붙인다.
- **조사·판단 품질(D-1538, 사건 H-021, OWNER 12-17)**: 불가능 선언·OWNER 요청·변하는 사실(API·쿼터·정책·가격)에 기댄 판단 전에 판단 기록을 쓰고 `node scripts/harness/policy.mjs judgment check <파일>`로 검사한다(양식 `judgment template`). 불가능 판단은 날짜 있는 1차 근거·공식 변경 이력·3일 이내 읽기·독립 도메인 2곳·경로 3개·다른 스레드의 독립 재검토가 있어야 중단·OWNER 요청의 근거가 된다. `access after-block --judgment <파일>`이 OWNER 요청 직전에 이를 검사하고, 틀린 판단은 `incident.mjs add`(`wrong_stop`·`stale_evidence`)로 기록한다. 측정은 metrics `problem_solving`(proxy). 상세 [HARNESS-ENGINEERING-2 §17](docs/operations/HARNESS-ENGINEERING-2.md).
- **최소 권한 확대(D-1348, OWNER 12-14)**: 네트워크·환경·시크릿·저장소 권한 확대는 기존 권한의 대체 경로를 먼저 시도하고, 불가할 때만 구체 호스트·읽기 전용·기간·영향·복구 방법·시도한 대체 경로를 적어 요청한다(`node scripts/harness/permission-request.mjs check <파일>`가 양식을 검사). 전체 인터넷 허용·샌드박스 해제·불필요한 파일·시크릿·저장소 권한은 요청하지 않는다. `.claude/settings*.json`의 허용 도메인·샌드박스 변경은 `permission-expansion` 게이트다. **승인 증거(D-1343)**: 현재 모드는 `check-only`라 표식 댓글은 증거가 아니고 보호된 승인 채널(Actions의 'Harness owner approval' 실행 → Environment 승인 → 체크 런)이 증거다.
- **릴리스 순서(D-1349, 사건 H-015)**: 수동 Worker 릴리스가 필요한 PR이 Pages로 배포되는 클라이언트(`src/`·`public/`)도 바꾸면 PR 설명에 `Release-order: gated`(새 클라이언트 동작은 기본 꺼짐, Worker 릴리스 뒤 후속 PR에서 켬) 또는 `Release-order: server-compatible`(구·신 어느 순서로 나가도 동작)을 적는다. 없으면 `merge-readiness`가 `release-order-missing`으로 대기시키고, `credentials: "include"`·쿠키·CORS 헤더 가정처럼 새 서버에서만 동작하는 변경은 `gated`만 허용한다. Pages 배포는 수동 Worker 승인 때문에 보류하지 않는다(AGENTS §8).
- **자체 개선**: 불필요한 승인·수동 작업·Chrome 우선 누락·중복·반복 실패·미검증 완료 보고는 `node scripts/harness/incident.mjs add`로 기록(harness-retro skill)하고 시험·스크립트·규칙·Hook·문서로 재발을 막는다. 권한 확대·규칙 약화는 자체 개선 명목으로 적용하지 않는다.
- **측정**: `node scripts/harness/metrics.mjs --md`. 측정하지 못한 값은 미측정으로 적고, 대리 지표는 proxy로 표시한다.

