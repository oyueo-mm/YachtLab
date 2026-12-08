# 온라인 테스트 연구실 (TEST-LAB-1)

> **LAB-FIX-1(D-1210)**: 접근 방식이 연구실 키 입력에서 **관리자 인증 세션**으로 바뀌었다. 아래 구조·격리·설정 단계는 이 변경을 반영한다. 키(`LAB_KEY`)는 더 이상 쓰지 않는다.

한 사람이 2~4명의 참가자를 동시에 조작해 온라인 대전(로비·준비·시작·순차/동시 진행·관전·다시 하기)을 PC와 모바일에서 재현하는 도구다. 실제 프런트엔드·WebSocket·Worker·Durable Object 엔진을 쓰고, **운영 계정·경제·통계와 완전히 분리된 별도 Worker**에서만 동작한다. 결정: D-940~D-944.

## 1. 접근 비교와 선택 (D-940)

| 안 | 요약 | 분리 | 모바일 | 판정 |
|---|---|---|---|---|
| A. 운영 Worker에 테스트 경로 추가 | 같은 DO·같은 계정 코드에 `/lab` 경로와 플래그 | 코드·바인딩·원장이 같다. 경로 하나가 뚫리면 운영 지급·통계에 닿는다 | 가능 | **탈락** — 분리 요구 위반, 고위험 승인 대상 |
| B. 운영 Worker + 합성 참가자 표시 | 같은 방 엔진, 참가자에 test 표시, 지급·통계 단계에서 걸러냄 | "걸러내기"가 한 곳이라도 빠지면 지급됨(거부 목록 방식) | 가능 | 탈락 |
| C. 브라우저 안에서만 흉내(오프라인 모의 서버) | 로컬 가짜 서버 | 분리는 완벽하지만 실제 WebSocket·DO를 쓰지 않아 재현 가치가 낮다 | 가능 | 탈락(요구: 실제 엔진) |
| **D. 별도 Lab Worker + 격리된 좌석 페이지** | `RoomHost`(방 엔진)만 재사용하는 별도 Worker(`yachtlab-lab`), 좌석마다 격리된 저장소를 가진 iframe | 허용 목록 방식: 지급·통계·계정·관리자 코드와 바인딩이 **번들에 없다**(시험이 번들로 확인) | 한 화면 + 참가자 1~4 전환 | **채택** |

D안은 운영 Worker 코드·바인딩·변수를 바꾸지 않는다. Worker 릴리스 계획은 `worker/src/index.ts`에서 닿는 파일만 보므로(`worker-release-plan.mjs`) `worker/src/lab/`과 `worker/wrangler.lab.toml` 변경은 운영 Worker 배포를 일으키지 않는다.

## 2. 구조

```
[관리 콘솔  /#/test-lab  (운영 사이트, 도구 허브)]
   │  관리자 연구실 세션 토큰(15분, 메모리만, 4분마다 갱신) ── x-lab-token 헤더 / 소켓 ?lt= ──▶ [Lab Worker  yachtlab-lab]
   │       ▲ POST /api/lab/online (연구실 토큰)                         │ POST /api/lab/verify (서버→서버, 운영 Worker가 관리자 명단을 다시 확인)
   │                                                               ├ LabDirectory(DO): 방 목록·한도·정리 알람
   ├ iframe 좌석 1 (?tl=<lab>.1) ── 격리 저장소 yl.tl.<lab>.1.* ─▶  └ LabRoom(DO) = RoomHost 엔진
   ├ iframe 좌석 2 …                                                  (이벤트 3개만 연결: onDeleted·registerSpectate·allowMatch)
   └ 자동 참가자(SeatMonitor): 같은 WebSocket·같은 서버 AI 정책으로 자동 진행
```

- 좌석 페이지는 같은 앱 빌드를 `?tl=<방>.<번호>`로 열고, **같은 출처 부모 창이 `__ylLabHost`를 노출할 때만** 좌석 모드가 된다(주소만으로는 켜지지 않는다). `src/testlab/boot.ts`가 `main.tsx`에서 가장 먼저 실행되어 `localStorage`·`sessionStorage`·IndexedDB 이름·BroadcastChannel 이름에 좌석 접두사를 붙인다. 격리가 안 되면 **앱을 시작하지 않는다**(실패 시 닫힘).
- 좌석 모드에서는 이전 주소 이동(preboot)·서비스 워커·설치 안내·캠페인 어트리뷰션·통계 전송이 모두 꺼진다.
- 콘솔 설정: 인원 2~4, 순차/동시, 제한 시간, 좌석별 이름·외형(기본/무작위/전부 장착, 시드 지정 가능), 전원 수동 / 일부 수동 + 나머지 자동(언제든 전환), 관전자 추가, 다시 하기.
- PC: 좌석 칩 전환 + 분할 보기(2×2) + 크기 프리셋. 모바일: **실제 게임 화면 하나**를 전체 크기로 보여 주고 참가자 1~4 칩으로 전환. "도구줄 숨기고 전체 화면"을 켜면 좌석 뷰포트가 휴대폰 뷰포트와 같다(412×915에서 확인).
- 진단: ⋯ 메뉴 → 진단 복사/내려받기. 재현 순서(콘솔 조작 기록), 빌드·커밋, 인원·모드, 라운드와 좌석별 공개 게임 상태, 뷰포트·방향, 콘솔 오류, 이벤트 기록, 시드를 담는다. 토큰·연구실 키·세션 키·이메일은 담지 않고 시험이 이를 확인한다.

## 3. 격리 표 (D-941)

| 요구 | 구현 |
|---|---|
| 일반 매칭 비노출 | Lab Worker에 매칭 큐 경로가 없고 `/api/features`는 `quickMatch=false`. 방은 코드로만 입장. `allowMatch`는 방당 경기 횟수 예산(`match_budget`)만 확인 |
| 실제 경기와 완전 분리 | 별도 Worker·별도 DO 네임스페이스(`yachtlab-lab`)·운영 DO/KV/D1 바인딩 없음 |
| 코인·다이아·아이템·퀘스트·업적·기록 지급 없음 | 지급 이벤트(`deliverRecord`·`finished`·`memberStatus`·`publish`·`activity`)를 연결하지 않음 → 계정·지갑·통계 코드가 번들에 없음(vitest가 esbuild 메타파일로 확인) |
| 통계·경제 지표 제외 | 통계 전송은 좌석 모드에서 꺼짐 + Lab Worker에는 통계 경로가 없음 |
| 관리자 권한으로 실제 좌석 조종 없음 | Lab Worker에 관리자 코드·경로 없음. 운영 DO 접근 바인딩 없음 |
| 인증 우회·운영 계정 사칭 없음 | 합성 `lab_<hex>` 게스트 ID만 발급, 운영 로그인·계정 토큰을 쓰지 않음(관리자 세션은 "지금 유효한가"만 확인하고 계정 ID는 받지 않는다). 방은 관리자 세션이 있어야 만들고 입장 |
| 일반 사용자에게 막힘 | 관리자 세션이 없으면 401 `LAB_AUTH`, 연구실 변수(`LAB_VERIFY_URL`)가 없으면 404 `LAB_OFF`, 확인 서버 오류는 503(닫힘). WebSocket(관전 포함)도 같은 세션이 필요하다: 소켓에는 헤더를 못 붙이므로 `?lt=`로 보내고 Worker가 검증한 뒤 방에는 전달하지 않는다. 운영 Worker는 매 확인마다 `ADMIN_ACCOUNTS`를 다시 읽으므로 권한 철회는 최대 약 30초(isolate 캐시) 안에 새 요청에 반영되고, 이미 열린 좌석 소켓은 방 수명까지 간다(합성 게스트뿐). 미확인 토큰 확인은 클라이언트당 분당 30회 |
| 임시 방 자동 정리 | 방 수명 3시간·유휴 한도·DO 알람(매시간), 콘솔 "정리" 버튼 |
| 클라이언트에 비밀 없음 | 입력하는 키가 없다. 세션 토큰은 콘솔 객체의 메모리에만 있고(저장소·URL·진단에 없음) 번들에는 서버 주소만 있다. Lab Worker에는 시크릿이 없다 |
| 진단에 민감 정보 없음 | 토큰·키 필드 제외, 정규식 검사 시험 |
| 한도 | `MAX_ROOMS=6`, `DAILY_ROOM_LIMIT=60`, 분당 생성/입장 제한, Workers Free 유지 |

## 4. 배포 단계 (D-942·D-945 → D-1210)

Lab Worker는 병합만으로는 켜지지 않는다. 모두 Workers Free이며 추가 비용·새 시크릿은 없다.

1. **운영 Worker 수동 배포**: 관리자 권한 코드(`worker/src/admin/lab-gate.ts`)가 바뀌므로 D-143에 따라 `worker-production-approval` 승인이 필요하다. 새 라우트 `POST /api/lab/online`·`/api/lab/verify`가 여기에 생긴다.
2. **연구실 Worker 배포(1회)**: Actions → "Deploy YachtDiceLab test-lab Worker (manual)" → Run workflow(main) → `worker-production-approval`에서 승인. 키 비밀값은 더 이상 쓰지 않는다. 워크플로는 사이트 배포와 같은 방식(자격 증명 없는 빌드 → 해시 확인 → 배포)으로 `yachtlab-lab` Worker만 배포하고, 공개 점검(`/api/features`의 `lab: true`, 세션 없는 요청 401)까지 한다. 설정 파일은 `scripts/lab/check-lab-config.mjs`가 줄 단위 허용 목록으로 검사하며 `LAB_VERIFY_URL`은 `https://api.yachtdicelab.app/api/lab/verify` 하나로 고정이다. 비상 정지 변수 `WORKER_PRODUCTION_DEPLOY_ENABLED`가 `true`여야 한다. 1이 먼저여야 공개 점검의 의미가 있다.
3. **사용**: 사이트 배포는 병합 뒤 자동이다. 관리자 화면 → 연구실 → "온라인 테스트 연구실"을 열면 **별도 입력 없이** 연결된다(관리자 세션이 만료되면 "관리자 화면의 연구실 메뉴에서 다시 열어 주세요" 안내와 다시 연결 버튼).
4. **정리(선택)**: GitHub 환경 비밀값 `LAB_KEY`와 Lab Worker의 옛 비밀값(`wrangler secret delete LAB_KEY -c worker/wrangler.lab.toml`)은 코드가 읽지 않는다. 편할 때 지운다.

사이트 보안 헤더 변경(D-945): 연구실 콘솔이 같은 출처의 참가자 화면을 iframe으로 띄우므로 사이트의 `X-Frame-Options`를 `DENY`에서 `SAMEORIGIN`으로, CSP(보고 전용)의 `frame-ancestors`를 `'none'`에서 `'self'`로 바꿨다. 다른 출처의 사이트가 이 사이트를 프레임에 넣는 것은 그대로 막힌다.

대체 경로(워크플로를 쓰지 않을 때): `npx wrangler deploy -c worker/wrangler.lab.toml`.

롤백·정지: Lab Worker 삭제(`wrangler delete -c worker/wrangler.lab.toml`), `site.config.json`에서 `labUrl` 제거, 또는 운영 Worker의 `AUTH_SECRET` 미설정·관리자 명단에서 제거(모든 확인이 거절). 운영에는 영향이 없다.

## 5. 시험 (D-943)

- `tests/lab-admin-verify.test.ts`·`tests/lab-gate.test.ts`(vitest): 관리자 확인의 닫힘·캐시·제한, 세션 단계별 토큰 종류 분리, 철회·만료·비관리자 거절, 콘솔 세션 갱신.
- `tests/test-lab.test.ts`(vitest): 저장소 접두사, 외형 시드, 진단 비밀 제거, 라우트 연결, wrangler.lab.toml 바인딩, 번들에 운영 계정·경제·관리자 코드가 없음.
- `tests/ui/test-lab.spec.ts`(Playwright, 로컬 Lab Worker): 관리자 세션 연결·거절·재연결(로컬 게임 서버 대역), 3인 동시 경기를 자동 참가자 2명으로 최종 순위까지, 실제 저장소 키·비접두사 IndexedDB 미접촉, 네트워크 출처 제한, 수동 생성/입장, 관전자 추가, 휴대폰 412×915 배치, 진단 비밀 제거.
- 로컬 실행: `npm run build && npx playwright test tests/ui/test-lab.spec.ts`(시험이 Lab Worker를 자동으로 띄움).

## 6. 한계 (측정하지 못한 것)

- 저장소 교체는 Chromium에서만 확인했다. WebKit(iOS Safari)은 실제로 시험하지 못했고, 격리 자체 점검이 실패하면 앱이 시작되지 않는 방식(닫힘)으로 막혀 있다. **실기기 확인은 OWNER 체크리스트 항목**이다.
- 진단에 스크린샷은 아직 없다(TEST-LAB-2). 좌석별 효과음 음소거·혼합도 아직 없다.
- 운영 사이트의 `SAMEORIGIN` 헤더로 참가자 화면이 실제로 열리는지는 배포 뒤 확인해야 한다(로컬 시험에는 이 헤더가 없다). 사이트 응답 헤더 단위 시험은 있다.

## 7. TEST-LAB-2 계획 (D-944)

단계적으로 별도 PR로 올린다. 모두 Lab Worker 안에서만 동작한다.

1. **시나리오**: **주사위 지정 구현됨(D-947)** — ⋯ 메뉴 "주사위 지정"에서 프리셋(야추·전부 1·라지 스트레이트·풀하우스·포카드)이나 직접 입력(`1 2 3 4 5`)으로 그 방의 다음 주사위 눈을 순서대로 정한다(굴려지는 주사위 1개당 1개를 쓰며, 다 쓰면 원래의 무작위로 돌아온다). Lab Worker `POST /api/lab/dice`(관리자 세션 필요, 눈 1~6·최대 60개)로 방 저장소에 대기열을 두며 운영 Worker에는 없다. 아직 없는 것: 자동 참가자로 N라운드·마지막 라운드까지 빨리 감기, 접전·일부 기록 상태 프리셋, 종료 뒤 다시 하기 묶음.
2. **네트워크 결함 — 구현됨(D-946)**: 좌석 페이지의 `WebSocket`·`fetch`를 `src/testlab/faults.ts`가 감싸 연구실 서버와의 통신에만 적용한다(앱 코드·Lab Worker 변경 없음). ⋯ 메뉴의 "P# 네트워크"에서 좌석별로 지연(0~5초)·흔들림·차단(오프라인: 새 연결·요청 실패, 열린 연결의 프레임은 유실)·요청 중복 전송을 켜고, "연결 끊기"(앱이 재접속)와 "백그라운드로 보내기/돌아오기"(`visibilitychange`·`document.hidden`)를 누른다. 새로고침·기권·방장 이탈은 기존 도구(화면 새로고침, 나가기)로 하고, 설정과 조작은 진단의 재현 절차와 `network` 항목에 남는다. 아직 없는 것: 시간 초과를 일부러 넘기는 전용 시나리오, 요청 단위(특정 경로만) 결함.
3. **사회·꾸미기**: 채팅·이모티콘 연타와 속도 제한, 외형 조합, AI 감정 표현, 좌석별 음소거.
4. **진단 확장**: 스크린샷, 좌석별 결함 설정 기록.
