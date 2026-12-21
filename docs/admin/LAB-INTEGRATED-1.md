# LAB-INTEGRATED-1 관리자 콘솔 안 통합 연구실 (OWNER 12-22 §10, D-1620)

## 목표
관리자 콘솔의 연구실 메뉴에서 연구 도구를 별도 게임 창으로 보내지 않고 콘솔 안에서 바로 실행한다. 필요하면 전체화면·새 창으로도 연다. 운영(실제 계정·재화·전적·매칭)과 분리된 테스트 환경을 유지한다.

대상: AI 대전 관전, AI 토너먼트, 전략 분석실, 주사위 실험실, 경제 연구실, 꾸미기 미리보기, 온라인 다인전·팀전 테스트, 튜토리얼 테스트, 아트 제작 센터(꾸미기 미리보기 안의 아트 팩 연구실로 연다).

## 구조 비교

| 안 | 내용 | 판단 |
|---|---|---|
| A. 관리자 내부 라우트 | 연구실 컴포넌트를 관리자 번들(Worker에 컴파일됨)에 넣어 관리자 출처에서 실행 | **불채택.** 관리자 출처(세션·패스키, D-451)에 three.js·WebAssembly AI·연구실 소켓 코드가 같은 출처로 들어와 공격면이 커진다. 관리자 CSP(`script-src 'self'`, `connect-src 'self'`)를 넓혀야 하고(`wasm-unsafe-eval`, 연구실 서버), Worker 스크립트 크기(무료 한도)도 커진다. |
| B. 다른 출처 격리 iframe | 콘솔이 게임 사이트(`https://yachtdicelab.app`)를 sandbox iframe으로 띄우고, 게임 사이트는 관리자 출처만 추가로 자신을 품게 허용 | **채택.** 기존 화면·컴포넌트·티켓 흐름을 그대로 쓰고, 두 출처는 서로의 DOM·저장소를 읽지 못한다. |
| C. 새 창(기존) | 지금 방식 | 유지(“새 창” 버튼). |

## 권한 경계
1. **콘솔 → 연구실 권한**: 변경 없음. 콘솔이 `POST /api/admin/lab/ticket`(권한 `lab.use`, 감사 기록)으로 60초 티켓을 받아 iframe 주소의 조각(`#lab-ticket=<route>~<ticket>`, 서버로 안 감)에 넣는다. 게임 사이트가 4시간 연구실 토큰으로 바꾸고, 화면마다 Worker가 ADMIN_ACCOUNTS를 다시 읽어 확인한다(worker/src/admin/lab-gate.ts). 열 때마다 새 티켓이다.
2. **콘솔 페이지**: CSP에 `frame-src https://yachtdicelab.app` 한 줄만 추가. 콘솔 자신은 여전히 `frame-ancestors 'none'`·`X-Frame-Options: DENY`. iframe은 `sandbox`(scripts·same-origin·forms·downloads·modals·popups, **top-navigation 없음**: 콘솔 탭을 다른 곳으로 보낼 수 없다), `referrerpolicy=no-referrer`, `allow="fullscreen"`.
3. **게임 사이트**: CSP `frame-ancestors 'self' https://yachtlab-online.hoho96385210.workers.dev`(site/site.config.json `adminUrl` = Worker `ADMIN_HOST`, 시험으로 일치 고정). `X-Frame-Options: SAMEORIGIN`은 남겨 frame-ancestors를 모르는 옛 브라우저는 계속 막는다(그 경우 새 창 사용).
4. **액자 안 격리(src/lab/lab-frame.ts)**: 부모가 다른 출처면(= 관리자 콘솔) 페이지가 스스로 다음을 끈다. 모두 기능을 줄이기만 한다.
   - 회원 세션을 읽지 않음(`session()` → null): 실제 계정으로 어떤 요청도 안 간다. 로그인 쿠키는 `SameSite=Lax`라 다른 사이트 액자에는 원래 안 붙는다.
   - 게스트 지갑을 열지 않음: 운영 서버에 게스트 기록·코인·아이템이 생기지 않는다.
   - 이용 통계를 보내지 않음(`excludedFromStats`): 연구실 방문이 신규 이용자로 집계되지 않는다.
   - 연구실과 오프라인 연습 화면(홈·튜토리얼·연습·규칙·AI/로컬 대전·내 기록·라이선스)만 열림. 온라인 대전·매칭·관전·상점·뽑기·보상·친구·보관함·오늘의 요트 등은 연구실로 되돌리고 짧게 안내한다(App `enter`).
   - 테스트 연구실의 좌석 iframe은 같은 출처 부모라 이 규칙을 받지 않는다(기존 동작 유지). 연구실 서버는 원래 운영과 분리(D-945).
   - 브라우저가 다른 사이트 액자의 저장소를 분리(partitioned storage)하므로 튜토리얼 테스트의 “최초 방문 재현”은 콘솔 안에서는 액자 전용 저장 공간만 바꾼다.
5. **리소스 정리**: 닫기·다른 연구실 실행·다시 열기·메뉴 이동 때 iframe을 DOM에서 제거해 WebGL·Worker·소켓이 브라우저에 의해 함께 끝난다.

## 하지 않은 것과 한계
- 관리자 쓰기·테스트 계정·테스트 재화(ADMIN-TEST-CENTER-1 증분 3·4)는 범위 밖.
- 저장소 분리는 브라우저 기본 동작이다. 분리하지 않는 브라우저에서도 위 4번 규칙이 계정·지갑·통계·온라인을 막는다.
- Cloudflare Web Analytics 비콘은 앱 밖이라 끌 수 없다(기존 새 창 방식과 같음).
- 메뉴 구조(§9) 개편은 다른 스레드 몫이라 메뉴 파일은 건드리지 않았다(연구실 화면 내용만 바꿈).

## 시험
- `tests/lab-frame.test.ts`: 다른 출처 판정, 허용 화면, 콘솔 CSP, 사이트 frame-ancestors, adminUrl=ADMIN_HOST, sandbox에 top-navigation 없음, 모든 항목이 허용된 연구실 경로.
- `tests/lab-frame-isolation.test.ts`: 액자 안에서는 저장된 회원 세션이 있어도 null, 게스트 지갑 꺼짐, 통계 제외.
- `tests/ui/admin-labs.spec.ts`: 콘솔에서 실행 → 실제 CSP 아래 iframe 로드·티켓 경로·닫기 제거·가로 넘침 없음.
- `tests/ui/lab-frame.spec.ts`: 다른 출처 부모 안에서 튜토리얼 테스트가 열리고 온라인·상점·보상·친구는 연구실로 되돌아가며 규칙 화면은 열린다. 액자가 아니면 그대로.
