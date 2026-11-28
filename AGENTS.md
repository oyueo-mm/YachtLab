# YachtLab 에이전트 작업 지침

모든 Claude 세션(총괄·하위)과 그 밖의 코딩 에이전트가 따르는 저장소 지침이다. `CLAUDE.md`는 이 파일을 불러온다.

## 1. 역할 분담 (D-146)

| 주체 | 역할 |
|---|---|
| **OWNER** | 제품 방향과 핵심 정책 결정, 필수 승인(과금·시크릿·권한·개인정보·비가역 삭제·고위험 배포 클릭) |
| **ChatGPT** | 제품 기획, 요구사항 구체화, 개발 계획 수립 |
| **총괄 Claude** | 계획 실행, 작업 분해, 하위 스레드 관리, 기술적 자율 결정, 품질·출시 책임, 통합 보고 |
| **하위 Claude** | 개발, 연구, 디자인, 보안 감사, 독립 검증, 통합, 운영·배포 |
| **GitHub CI/CD** | 기계적 검증(`ci-result`), Pages·Worker 배포, 정책 승인 기록 대조, 맥락 상태 문서 생성 |

모든 실제 개발은 Claude가 한다. **Codex는 현재 역할이 없다.** 문서에 남은 "Codex 담당"·"ChatGPT Work 담당" 표기는 과거 기록이며 지금의 담당을 뜻하지 않는다. 구현 담당과 독립 검증 담당은 다른 스레드로 나눈다.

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
- **OWNER가 채택한 제품 기능·경제 정책은 개발·검증·병합·배포·활성화까지 승인된 것으로 본다(D-149).** 채택된 정책의 운영 적용 여부, 기능 플래그 활성화, 기존 보상 정책 적용, 출시 순서, 가역적 운영 변경은 총괄 Claude가 결정하며 다시 묻지 않는다. 새 정책이나 보상 금액 변경만 새 승인이 필요하다.
- OWNER 개입을 요청하는 경우는 다음뿐이다: 실제 Google 인증, 신규 과금, 개인정보 정책 변경, 시크릿 발급, 권한 확대, 비가역 데이터 변경, 기존 시스템상 필수 고위험 승인(예: `worker-production-approval` 클릭). 제품의 핵심 방향 변경과 중대한 보안 위험 수용은 §1에 따라 원래 OWNER의 결정이다. 이때도 해당 부분만 보류하고 나머지는 계속하며, 필요한 조작만 묶어서 요청한다.
- "시크릿이 필요하다"는 이유만으로 작업을 끝내거나 보류하지 않는다. 필요한 토큰 종류·발급 위치·최소 권한·비용·대안을 조사해 OWNER가 할 설정만 정리한다.
- 배포: 일반 변경은 PR → `ci-result` → 독립 검증 → 병합 → Pages → Worker 자동(D-143·D-144). 브랜치 보호, 실패 잠금(D-102), 재시도 금지, 비상 정지 변수, 자격 증명 없는 빌드, `worker-production-approval` Environment를 우회하지 않는다. 배포 결과가 불확실하면 읽기 전용 검사로 먼저 대조하고 같은 커밋은 다시 배포하지 않는다(D-145).
- Critical·High 또는 출시 차단 문제가 있으면 배포하지 않는다. 같은 문제의 자동 수정·재검증은 3회까지.

## 4. 기록 규칙 — 무엇을 어디에

| 정보 | 위치 |
|---|---|
| 작업 진행 상태(ID·브랜치·HEAD·테스트·다음 단계·승인·질문 수) | `docs/context/tasks/<ID>.json` (자기 작업 파일만, 브랜치와 함께 커밋) |
| 현재 운영 상태·진행 사이클·차단 항목 | [STATUS](docs/context/STATUS.md) (현재 사실만, 과거는 지움) |
| 결정 | [DECISIONS](docs/context/DECISIONS.md) 끝에 덧붙임, 트랙 예약 번호 사용(D-148). 남의 항목은 고치지 않는다. 바뀐 정책은 새 항목 + [POLICIES](docs/context/POLICIES.md) §2 갱신 |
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
- 실서비스 경로(온라인 진입·결과 화면)를 바꾸면 `scripts/online-live-check.ts`도 같이 고친다(LESSONS L-02).

## 6. AI 연구 규칙 (연구 재개 시)

- 게임은 12칸 Nintendo-style Yacht Dice. 미국식 13칸 Yahtzee 수치와 섞지 않는다.
- 단독 기대점수와 1:1 승리점수율은 다른 목표다. DP Expert는 기대점수 기준선, Win DP 계열은 승률 목적이다.
- 기존 모델·가중치·DP 테이블을 보존하고 새 후보는 별도 이름으로 추가한다. RNG/seed를 읽어 미래 눈을 예측하는 것은 금지(D-004).
- 성능 보고: 상대, 모델 커밋, 평가 시드, 승리점수율(무승부 0.5), 선후공, 신뢰구간, 평균 점수, 실행 비용. 개발·선택에 쓴 시드를 최종 홀드아웃이라 부르지 않는다.
- AI 연구는 잠정 종료 상태다(D-V7-6, "매우 어려움" = v4-D).
