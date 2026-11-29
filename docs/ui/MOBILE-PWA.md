# 앱 설치(PWA) 접근성과 점검 (MOBILE-PWA, 2026-11-29)

OWNER MOBILE 지시 3번. 결정 D-246~D-248. 작업 기록 [MOBILE-PWA](../context/tasks/MOBILE-PWA.json).

## 사용자에게 보이는 것

| 위치 | 동작 |
|---|---|
| 메뉴(사이드바) 맨 아래 **앱 → 앱 설치** | 설치할 수 있을 때만 보인다 |
| 설정 **앱 → 설치** | 같은 조건, 같은 동작 |
| 홈 설치 배너(휴대폰, 기존 D-055) | 그 자리에서 설치가 되는 곳(네이티브 설치 창 또는 iOS Safari)에서만, 한 번 닫거나 설치 창에서 거절하면 이 브라우저에서 다시 뜨지 않는다 |

버튼을 누르면 브라우저가 준 설치 창이 있으면 바로 열고, 없으면 환경별 안내 시트(`앱 설치`)를 연다.

| 환경 (`src/pwa/install.ts` `installState`) | 안내 |
|---|---|
| Chromium 계열이 `beforeinstallprompt`를 보냄 (Android Chrome, Edge, 데스크톱 Chrome, 지원하는 삼성 인터넷) | 네이티브 설치 창 |
| iOS Safari, iPadOS(데스크톱 모드 포함) | 공유 → 홈 화면에 추가 3단계 |
| iOS의 Chrome·Firefox·Edge 등 | 공유 메뉴(iOS 16.4+) 또는 링크 복사 후 Safari |
| 인앱 브라우저 (카카오톡, LINE, 네이버 앱, 인스타그램·페이스북, Android WebView 등) | 외부 브라우저로 열기. 카카오톡은 `kakaotalk://web/openExternal`, LINE은 `openExternalBrowser=1`, 그 밖의 Android는 Chrome `intent://`(없으면 원래 주소), iOS는 링크 복사 |
| Android에서 설치 창이 아직 없음 (삼성 인터넷·Firefox 등) | 브라우저 메뉴의 앱 설치/홈 화면에 추가 안내 |
| macOS Safari 17+ | 파일 → Dock에 추가 |
| 설치된 앱(standalone 등) 안, 데스크톱 Chromium에서 설치 창이 없음(대개 이미 설치됨), Firefox 데스크톱 | 버튼을 숨긴다 |

강제 권유는 없다. 브라우저의 자체 미니 안내줄은 `preventDefault`로 막고, 설치 창은 사용자가 버튼을 누를 때만 연다.

## 기존 구성 점검 결과

| 항목 | 결과 |
|---|---|
| 매니페스트 | 설치 조건 충족(name·short_name, 192/512 아이콘, maskable 512 안전 영역 안, `start_url`·`scope` `./`, `display: standalone`, `id`). `orientation: "any"`를 명시해 가로 모드를 막지 않음(MOBILE 4번), `categories`, `purpose: "any"` 추가 |
| iOS | `apple-touch-icon` 180px 있음. 홈 화면 이름이 잘리지 않도록 `apple-mobile-web-app-title` = Online Yacht 추가 |
| 서비스 워커 | 버전별 캐시(`yachtlab-static-<scope>-<build>`), 앱 셸·게임 Worker·3D·최고 난이도 점수 표 사전 캐시, 화면 이동은 네트워크 우선·실패 시 캐시, API·인증·쿼리 URL·`version.json`은 네트워크. 오프라인 시험(`tests/ui/pwa.spec.ts`) 통과. 변경 없음 |
| 업데이트 | 새 워커는 `skipWaiting` 없이 이전 탭·앱 창이 모두 닫힌 뒤 활성화하고 옛 캐시를 지운다. 새 빌드 알림(#158, `version.json` 비교)은 그대로. 화면 이동이 네트워크 우선이라 "새로고침"은 곧바로 새 빌드를 받는다. 오프라인 캐시는 앱을 완전히 닫은 뒤 새 빌드로 바뀐다(혼합 버전 없음). 변경 없음 |

## 검증 구분

- **에뮬레이션(Playwright Chromium, desktop·Pixel 7 프로젝트):** 설치 창 호출, 거절 뒤 배너 재노출 없음, 설치 후 버튼 숨김, standalone 숨김, 카카오톡 UA 안내·링크, iOS Safari 안내, 320px 가로 넘침 없음. `tests/ui/pwa.spec.ts`, 단위 `tests/pwa-install.test.ts`.
- **실기기 미검증:** Android Chrome·삼성 인터넷의 실제 설치 창, iOS Safari 홈 화면 추가와 standalone 실행, 카카오톡·네이버 앱의 외부 열기 링크, Chrome `intent://` 이동. QA 또는 OWNER가 실제 기기에서 확인해야 한다.
