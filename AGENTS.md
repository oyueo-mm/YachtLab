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
- 모든 스레드는 시작·재개·압축 뒤에 작업 기록의 `model_assignment`를 확인·갱신한다. 실제 실행 모델은 확인하고(`get_session`), 못 하면 `unverifiable`로 적는다. 지원되지 않는 설정을 적용된 것처럼 보고하지 않는다.
- 부족하면 근거를 남기고 상향, 끝나면 하향한다. 실행 중 스레드의 모델은 총괄이 바꿀 수 없다.
- 사용량은 확인 가능할 때만 구간 규칙을 적용하고, 반복 폴링하지 않는다. 추가 유료 API·과금은 OWNER 승인 없이 도입하지 않는다.

## 8. 개발 생산성·지속적 배포 (DEVOPS-5, 영구)

사용량 초기화·압축·새 스레드·재개·총괄 교체 뒤에도 §7과 함께 적용한다. 상세는 [DEVELOPMENT-DELIVERY-POLICY](docs/operations/DEVELOPMENT-DELIVERY-POLICY.md).

- 병렬 개발 → 위험도에 맞는 검증 → **검증 완료 즉시 병합**(다른 작업·통합 PR을 기다리지 않음) → 가능한 한 자동 배포 → 실서비스 검증. 제품 작업의 완료는 운영 반영·검증까지다. 배포 성공과 운영 검증 성공은 따로 기록한다.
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
