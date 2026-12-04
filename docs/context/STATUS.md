# 현재 운영 상태와 진행 중인 작업 (STATUS)

> **현재 사실만** 적는 문서다. 지난 상태는 지우고 git 이력에 맡긴다. 기준 시각과 근거 링크를 함께 적는다.
> 작업별 세부 상태(브랜치·HEAD·테스트·다음 단계)는 [작업 상태 기록](./tasks/README.md)이 원본이다. 여기에는 요약만 둔다.
> 확정 정책은 [POLICIES](./POLICIES.md), 반복 실패와 재발 방지는 [LESSONS](./LESSONS.md).

기준: **2026-12-01 08:05 UTC** (병합·배포 스레드가 GitHub Actions 실행 기록과 운영 API로 확인. §1은 이 시각 기준이고 §2 이하는 갱신 전 내용이 남아 있을 수 있다)

## 0. 브랜드 (OWNER 2026-12-01)

- 공식 브랜드 **YachtDiceLab / 요트다이스랩**, 도메인 yachtdicelab.app 구매 완료(Cloudflare Registrar), 공식 이메일 yachtdicelab@gmail.com. 옛 이름(YachtLab·Online Yacht·요트랩·온라인 요트다이스)은 교체 대상이다. 근거 [D-700~D-703](./DECISIONS.md), 작업 [BRAND-2](./tasks/BRAND-2.json).
- 화면·메타·매니페스트의 텍스트 명칭은 교체했다. **로고는 D-5B로 확정·적용**([D-704](./decisions/D-704.md), 선박 도상 제거). canonical·sitemap·og:url·JSON-LD·IndexNow는 공식 주소 `https://yachtdicelab.app/`로 전환([D-720](./decisions/D-720.md), 주소는 `site/site.config.json` 한 곳). 검색엔진 등록은 OWNER 조작([절차](../operations/SEO-DOMAIN-SETUP.md)).

## 0.5 동기화 요약 (2026-12-01 12:50 UTC, main `88b7a07`)

- 트랙별 분류와 다음 작업은 [MASTER-ROADMAP §0.5](./MASTER-ROADMAP.md)가 원본이다. 12-01 병합: #331~#350. 열린 PR(검증·병합 대기): #351(퍼즐 지표·관리자 통계, 병합 뒤 수동 Worker 배포), #348(로그인 가능 여부 조회 재시도), #346(수익화 모의 주문 만료·취소), #344·#336·#328·#318·#313·#301.
- 오늘의 퍼즐 실지급 확인은 OWNER의 다음 정상 도전으로 미룸(운영 데이터 초기화 없음, [§0.6](./MASTER-ROADMAP.md)).
- 외부 회신 대기: 게임물관리위원회 질의(LEGAL-2). 도메인 전환 완료(DOMAIN-2, 후속 정리만 남음). OWNER 조작 대기: #351 수동 Worker 승인 1회, 원장 대조 1회, 실기기 점검(정원·카페 4종 굴림 중 프레임·조약돌+화산 조합, 뽑기 연출 WebGL 폰 부하, 신규 보상 영수증).

## 1. 운영 중인 제품

| 항목 | 상태 | 근거 |
|---|---|---|
| main | 병합 즉시 개별 병합 방식(DEVOPS-5). 2026-12-01 08:00 UTC 기준 최신 Worker 배포는 `252f91a`(#323 YachtDiceLab 브랜드·#324 도메인 이전 코드·#310 관리자 읽기 전용 통계 API 포함) | [run 46595146801](https://github.com/oyueo-mm/YachtLab/actions/runs/46595146801) |
| Pages | main 병합마다 자동 배포(`/version.json`의 build가 병합 커밋). 최신 값은 `https://oyueo-mm.github.io/YachtLab/version.json`으로 확인 | [Pages 배포](https://github.com/oyueo-mm/YachtLab/actions/workflows/ci.yml) |
| Worker | 수동 배포 `252f91a`(OWNER 승인, deploy 성공). 롤백 기준은 직전 수동 배포 `1c2c62e`. 배포 후 라이브 점검 성공(run 46596535498). `/api/features`: `daily=true`, `playStats=false` | [run 46595146801](https://github.com/oyueo-mm/YachtLab/actions/runs/46595146801) |
| 공개 사이트 검증 | 배포 후 실서비스 검사 통과(252f91a, 2026-12-01 07:30 UTC 전후) | [run 46596535498](https://github.com/oyueo-mm/YachtLab/actions/runs/46596535498) |
| Worker 배포 방식 | 일반 변경은 자동(D-300~D-307). 신뢰 경계·관리자·지급 코드는 OWNER 승인 수동 배포. 대시보드에서 만든 활성 버전(시크릿 변경) 뒤에는 쓰기 전 바인딩 확인(D-460). 승인 요청은 공개 Pages가 그 커밋을 서비스한 뒤에만(D-461) | D-460 · D-461 · [LESSONS L-13](./LESSONS.md) |
| 요금제 | Workers Free, 유료 결제 꺼짐 | [INT-1-WORKERS-FREE](../operations/INT-1-WORKERS-FREE.md) |

### 기능 플래그 (`worker/wrangler.toml` `[vars]`, 운영 = 수동 배포 `252f91a`)

- **켜짐:** `ECONOMY`, `DICE_DRAW`(하루 횟수 제한 없음, #234), `SOCIAL_V2`, `RETENTION`, `GUEST_WALLET`, `OFFLINE_REWARDS`, `ADMIN_WRITES`(`ADMIN_APPROVAL = "single-operator"`), `FEEDBACK_BOARD`, `MAILBOX`, `NOTICES`
- **꺼짐:** `DAILY_RANKING`, `PLAY_STATS` (`DAILY` 비경쟁 모드는 #311로 켜짐, `/api/features`의 `daily=true` 확인)
- 관리자 지급 정책 `ADMIN_REWARD_POLICY = "AR-2"`(ADMIN-3, #239). 관리자 2단계 인증은 Google 회원 로그인 + 관리자 패스키(D-353), 관리자 화면은 Worker 주소 `/admin/`(D-451)
- 정책 승인 기록: [`policy-approvals.json`](../operations/policy-approvals.json)

운영 값이 의심되면 문서보다 `verify-worker-production-read.yml`(읽기 전용)의 결과를 우선한다.

## 2. 진행 중인 개발 사이클

> **2026-11-30부터 OWNER 위임 [MASTER-ROADMAP](./MASTER-ROADMAP.md)이 전체 작업 목록·우선순위·의존성의 기준이다.** 아래 NEXT-1 표는 지난 사이클 기록이며, 개별 작업 상태는 작업 상태 기록이 원본이다.

### NEXT-1 (2026-11-28 시작, 지난 사이클)

OWNER 계획 "NEXT-1 — 제품 개선·게스트 경제·신규 기능 활성화·개발 자동화"(Phase 1~4)를 총괄 Claude가 트랙별 스레드로 나눠 실행한다. 원문은 비공개 프로젝트 채팅에 있고, 저장소에는 요약과 결과만 남긴다.

| 트랙 | 범위 | 작업 상태 기록 |
|---|---|---|
| DRAW · ITEM · THUMB · INV · PREVIEW · MATCH · REVIEW · UI | Phase 1 제품 UX (P0: 이모티콘 썸네일, 업데이트 알림 레이아웃, 매칭 팝업 넘침) | `tasks/NEXT1-<트랙>.json` |
| GUEST-R · GUEST-I | Phase 2 게스트 경제 연구·게스트 지갑 (승인 전 실제 재화 지급 없음) | 〃 |
| SEC · ACT | Phase 3 잔여 보안(RA-SO-1~4, RA-ADM-1~3, RA-DE-1, ADM-2, INT-6)·기능 활성화 | 〃 |
| CONTEXT · DEVOPS | Phase 4 맥락 문서·배포/운영 자동화 (BRIDGE = ChatGPT–Claude 자동 연동은 범위에서 제외, D-221) | 〃 |

트랙 목록은 계획 §5 기준이며 총괄이 다시 묶을 수 있다. 실제 진행 상태는 `node scripts/context/task-state.mjs remote`(모든 원격 브랜치의 기록 대조)로 확인한다.

## 3. 열린 PR


- #155 맥락 문서 재정비(NEXT1-CONTEXT)
- 오래된 초안: #113 경제 v2 감사(과거 Codex 작업), #126 C4.3 법적 정책 페이지(공개 보류), #133 맥락 동기화 봇 — NEXT-1에서 재사용 여부를 해당 트랙이 판단

## 4. 차단 항목과 OWNER 결정 대기

| 항목 | 필요한 것 | 근거 |
|---|---|---|
| SEC-1 재감사 원본(RA-*) | 비공개 원본 미확보. 요약과 코드로 재현 가능한 것만 처리, 미확보 항목은 "검증됨"으로 표시하지 않는다 | [LESSONS L-05](./LESSONS.md#l-05-읽지-못한-보안-보고서를-검증된-것으로-취급) |
| C5-CORE 실제 지급 | **OWNER 승인됨(2026-11-28 21:07 UTC, D-149).** 검증 → 정책 승인 기록 갱신 → `RETENTION` 활성화. 남는 것은 시스템상 수동 배포 승인 클릭뿐 | D-149 · D-143 |
| 아이템 등급 재조정 | **OWNER 승인됨(2026-11-28 21:14 UTC, A안 32종).** 가격·강화 비용 조정은 파생 변경으로 위임, 소유권·강화 단계 유지, 추가 차감·환급 없음, 뽑기 확률·비용 유지. ITEM 트랙 진행 | D-220 |
| 오프라인·게스트 재화 발행(새 발행 구조) | 연구·설계·격리 검증은 자율. 운영 적용은 "재화 발행 구조의 근본 변경"이면 검증 결과와 함께 OWNER 결정 요청 | D-220 |
| 관리자 기능 | 실제 Google 재인증 검증, 단일 운영자 설정 | D-112 |
| 도메인 이전(DOMAIN-2) | **공식 도메인 `yachtdicelab.app` 전환 완료(2026-12-01 20:15Z, #379)**. 옛 주소(github.io)는 이동 빌드로 새 주소로 보내고 손님 키·전적·설정·저장한 기보를 암호화해 옮기며 옛 저장소는 지우지 않는다. 실서비스 점검 통과(새 브라우저 이동·데이터 일치). 보관함 점유 수정(#364)·로그인 상태 조회 수정(#348) 배포. 롤백: `site/site.config.json`의 `moveLegacy`를 false로 하고 Pages 재배포. 남은 것: APP_URL·공개 점검 URL 정리(다음 수동 Worker 배포), 출시 전 종합 보안 감사. 데이터 인벤토리는 [DOMAIN-2 §13](../operations/DOMAIN-2-MIGRATION.md) | D-690~D-699, D-715~D-716 |
| 개인정보 처리방침·보존 기간 | OWNER 승인 | D-113 · #126 |
| 미확정 법률 검토 항목: 접속 로그 3개월 보존 | 적용 여부 미확인(통신비밀보호법 제15조의2·시행령 제41조). 확인은 제품 개발과 별도로 진행하고, 확인 전에는 장기 IP 수집 기능을 만들지 않는다. NEXT-1 작업을 막지 않는다 | D-234 |
