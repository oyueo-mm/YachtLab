# TRAFFIC-SEPARATION-1 — 운영자·테스트·자동화 트래픽 분리 (D-1171)

범위: 새 IP 추적·기기 지문·개별 비회원 행동 추적 없이 **자체 이용 통계(PLAY_STATS)** 에서 운영자 기기와 자동화 브라우저를 빼고, Cloudflare 숫자의 해석 한계를 화면에 밝힌다. PLAY_STATS는 현재 꺼져 있다(`PLAY_STATS="off"`, 법률 공개·opt-in 채택 대기). 아래 변경은 켜지기 전에도 안전하다.

## 구현한 것

| 요구 | 처리 |
|---|---|
| OWNER 활동 제외, 비로그인에서도 가능한 기기별 테스트 모드 | `/?traffic=internal`을 연 브라우저에 로컬 플래그 1개(`yachtlab.traffic-class.v1`)를 저장. `?traffic=public`으로 해제. 로그인 불필요, 서버로 보내지 않음. 이 기기는 이용 통계 카운터를 전혀 보내지 않는다(설정의 "이용 통계 보내지 않기"와 같은 스위치) |
| 개발·CI·자동화 분리 | `navigator.webdriver === true`(WebDriver가 스스로 알리는 표준 표시)인 브라우저는 보내지 않는다. UA 문자열 매칭·지문 없음 |
| 관리자·연구실·테스트 환경 분리 | 이미 집계 제외(D-903, `STAT_ROUTES`에 관리자·연구실 없음). 변경 없음 |
| 지인 홍보와 일반 홍보 구분 | 기존 UTM 닫힌 목록(`friend`·`invite` 등)과 캠페인(cNNN)·소재(kNNN) 등록부를 쓴다. 채널·코드 추가는 홍보 채널 정비 작업(UTM 체계)의 몫 |
| 출처 불명 데이터 별도 표시 | UTM `none`/`other` 구분은 기존 구조 그대로. Cloudflare 화면 상단에 "순수 외부 이용자 수가 아님" 경고와 샘플링 표시 |
| Cloudflare 과거 데이터에 분리 적용 | **불가**. Cloudflare는 집계만 주고 방문자를 구분하는 값이 없다. 과거 값은 보정하지 않는다 |

## 구현하지 않은 것과 이유

- **"테스트 포함" 보기**: 제외된 기기는 아무것도 보내지 않으므로 포함해서 볼 별도 계열이 없다. 별도 `internal` 계열을 서버에 두면 닫힌 키 어휘를 늘리고 기기 구분 신호를 서버에 쌓는 구조가 되어 개인정보 설계(합계만 전송)에 어긋난다. 필요하면 OWNER가 원칙을 바꿔야 하는 항목이다.
- **Cloudflare Web Analytics 비콘 차단**: 자동 설치된 비콘은 기기별로 끌 수 없다. 운영자·테스트 방문은 Cloudflare 방문 수에 계속 포함된다.
- **회원 단위 운영자 제외**: 자체 통계는 신원 없는 합계라 회원 계정으로 거를 수 없다. 기기 플래그를 쓴다.

## OWNER 할 일

본인 기기(PC·휴대폰 브라우저)마다 한 번 `https://yachtdicelab.app/?traffic=internal` 열기. 새 브라우저·저장소 삭제 뒤에는 다시 한다. 이 플래그는 PLAY_STATS가 켜진 뒤부터 의미가 있다.

## 검증

`tests/traffic-class.test.ts`(링크 값 닫힘, 저장소 오류 허용, webdriver 판정). 기존 `play-stats.test.ts`·`analytics-storage-keys.test.ts`는 그대로 통과한다.
