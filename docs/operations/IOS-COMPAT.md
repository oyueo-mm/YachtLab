# iPhone 호환성 (IOS-COMPAT-1: 로그인 IOS-AUTH-1, 소리 IOS-AUDIO-1)

D-1000~D-1002. 실제 iPhone 사용자의 "로그인이 안 된다" 제보를 조사한 기록과 검증 체계. **실기기에서 재현하지 못했으므로 원인을 확정하지 않았다.** 아래 "확인한 사실"과 "수정한 가설"을 구분해 읽는다.

## 1. 로그인 흐름

앱(`yachtdicelab.app`) → `api.yachtdicelab.app/auth/google/start?cs=SHA256(비밀값)&ret=<앱 주소>` (Worker가 봉인 쿠키 `__Host-yl_oidc`, SameSite=Lax 설정 후 302) → Google → `api…/auth/google/callback`(쿠키 대조·ID 토큰 검증) → 303 `ret#login=<일회용 코드>` → 앱이 코드와 비밀값을 `/api/auth/exchange`로 보내 세션(베어러, localStorage `yachtlab.session.v1`)을 받는다. 세션이 쿠키가 아니라 베어러라서 Safari의 서드파티 쿠키 차단과는 무관하고, 쿠키는 로그인 한 바퀴 동안 Worker 도메인에서만 쓰는 퍼스트파티 쿠키다.

## 2. 확인한 사실 (2026-12-02, 클라우드에서 운영 서버를 직접 호출)

- `GET /api/auth/config` → `{google:true}`, `GET /auth/google/start`(ret=yachtdicelab.app) → Google로 302와 올바른 속성(`__Host-`, Secure, HttpOnly, SameSite=Lax, 10분)의 쿠키. 콜백 주소 `https://api.yachtdicelab.app/auth/google/callback`을 Google이 "리디렉션 URI 불일치" 없이 받아 로그인 화면으로 진행한다 → 도메인 전환의 리디렉션 URI 등록은 정상.
- 운영 사이트 헤더에 `connect-src`로 `api.yachtdicelab.app`가 허용돼 있다(Report-Only).
- 코드 검토에서 확인한 결함: ① 로그인 불가 환경 안내가 프로필 계정 화면 한 곳뿐이고 판별식이 좁았다(iOS 임베디드 WKWebView 누락, 보상함·건의 버튼은 안내 없이 Google 오류로 이동). ② 돌아온 탭에 sessionStorage가 없으면 실패. ③ 실패 원인이 하나의 문구로 뭉쳐졌고 저장 실패가 성공으로 표시됐다.

## 3. 수정한 내용 (가설 기반)

| 가설 | 수정 | 결정 |
|---|---|---|
| 앱 안 브라우저(카카오톡·인스타그램·메일·메신저 WKWebView)에서 Google이 막힘 | 시작 전에 판별해 Google로 보내지 않고 외부 브라우저 안내(링크 복사, 카카오톡·LINE 열기 링크) | D-1000 |
| 돌아오는 탭에서 sessionStorage 소실 | 10분 유효 localStorage 사본으로 복구(보안 정책 불변) | D-1001 |
| 원인 불명 실패·저장 실패의 성공 오표시 | 원인별 문구 + `(오류 …)` 코드, 저장 확인 | D-1002 |

## 4. 검증

- 단위: `tests/ios-login.test.ts`(판별 표, 시작·복귀·복구·오류 문구). 로컬 통과.
- 브라우저: `npx playwright test -c playwright.ios.config.ts`(`tests/ios/`, 개발 서버는 설정이 띄운다). 프로젝트 `login-iphone`(iPhone 15)·`login-iphone-se-landscape`(소리 시험 `tests/ios/ios-audio.spec.ts`는 같은 설정의 `audio-*` 프로젝트). 서로 다른 사이트(127.0.0.1 ↔ localhost)의 가짜 Worker·Google로 실제 리디렉션 왕복을 시험한다. 이 클라우드는 WebKit 내려받기가 막혀(`cdn.playwright.dev` 차단) 로컬에서는 `IOS_ENGINE=chromium`으로 같은 시험을 Chromium에서 돌려 논리를 확인했고(12 통과), **WebKit 실행은 CI(`ios-compat.yml`)가 한다.** CI 결과가 나오기 전에는 WebKit 통과로 보고하지 않는다.
- 기존 UI 시험(프로필·경제, 모바일 프로젝트) 영향 없음.

## 5. 실기기 확인 (OWNER, 한 번에)

실기기에서 재현·확인되기 전에는 "해결"이 아니다. iPhone 한 대로 아래만 확인하면 된다.

1. Safari에서 yachtdicelab.app → 설정 → Google로 로그인 → 계정 선택 후 로그인된 프로필이 나오는가. 실패하면 화면의 `(오류 …)` 코드를 알려 달라.
2. 같은 순서를 Chrome(iOS)에서.
3. 카카오톡(또는 인스타그램)에서 링크를 열어 로그인 시도 → 안내 문구와 "기본 브라우저로 열기"(카카오톡)가 나오고, Safari로 열어 로그인되는가.
4. 홈 화면에 추가한 앱에서 로그인 → 앱으로 돌아와 로그인된 상태인가(`(오류 no-state)`면 알려 달라).
5. 로그인한 뒤 앱을 완전히 종료했다 다시 열어도 로그인이 유지되는가.

## 6. 미확정 후속 후보 (실기기 결과에 따라)

- Safari ITP는 7일 동안 사이트를 쓰지 않으면 스크립트로 쓴 localStorage(세션 포함)를 지울 수 있다. 이 때문에 "로그인이 풀린다"는 제보가 나오면 서버가 심는 HttpOnly 퍼스트파티 세션 쿠키 병행을 검토한다(Worker 변경, OWNER 승인 대상).
- 홈 화면 앱(standalone)이 로그인 한 바퀴를 같은 컨테이너에서 끝내지 못하면 서버 경유 인계(폴링) 방식이 필요하다(Worker 변경).
- 로그인 시작 속도 제한(IP당 분당 10회)이 iCloud 비공개 릴레이·통신사 공유 IP에서 걸리는지는 실측 전이다.
