# GROWTH-EXECUTION-1 §7 — 공유·초대 흐름 점검과 측정 보강 (2026-12-15)

## 기존 기능(중복 구현 안 함)
결과 카드 공유(AI·로컬·온라인), 오늘의 요트 공유, 리뷰 카드 공유, 방 초대 링크(`utm_source=invite`), 친구 초대, 첫 판 귀속(`acq.first_game`), 캠페인 집계(`utm.cmp`)가 이미 있다. PLAY_STATS 기본 꺼짐·opt-in 정책은 그대로.

## 이번 보강(개인정보·카운터 키 추가 없음, Worker 변경 없음)
- 리뷰 카드 공유에 링크 추가: 이전엔 이미지만 나가 유입 귀속이 불가했다. 결과 카드와 같은 `utm_source=share&utm_medium=result_card`.
- 결과 카드 "링크 복사"·오늘의 요트 "텍스트 복사"를 `share.copy.ok/fail`로 센다(이전 미측정). 이미지 복사와 같은 키를 쓴다(계약이 Worker와 공유라 새 키를 만들지 않음).
- `invite.opened`: 정의만 있고 발생시키는 곳이 없었다. `utm_source=invite` 링크로 열린 페이지 로드마다 센다.

## 측정 흐름(PLAY_STATS 켠 뒤)
유입 `utm|share|*`·`utm|invite|invite` → 첫 판 `acq.first_game` → 완료 `game.finish` → 재방문 `visit|…|return` → 공유 `share.*`. 초대 단계: `invite.sent` → `invite.opened` → `game.first`.

## 아직 안 되는 것
D1·D7·D30 코호트(복귀 간격만), 매칭 성공률·가입 전후 이탈의 클라이언트 지표(서버 `signups`·방 기록 기반 별도 조사 필요). PLAY_STATS는 처리방침 공개 전까지 꺼짐이라 실수치 없음.

## PLAY_STATS 활성화 조건 (2026-12-15 점검, 운영 `/api/features` `playStats:false` 직접 확인)
순서대로 모두 충족해야 켠다. 1·2는 OWNER 몫, 3~5는 Claude 몫이다.

1. 처리방침 공개: Actions 변수 `LEGAL_RELEASE`·`LEGAL_OPERATOR_NAME`·`LEGAL_PRIVACY_OFFICER`·`LEGAL_CONTACT_EMAIL`·`LEGAL_EFFECTIVE_DATE`(deploy-site.yml)를 채워 사이트를 재배포. 지금은 비어 있어 `LEGAL_RELEASED=false`. 실명은 저장소에 쓰지 않는다.
2. 법적 요건: 개인정보위 회신(12-22 예정) 확인. 회신 전에도 opt-in 전환은 가능하지만 켜는 시점은 OWNER 판단.
3. **(완료: 이 PR) 동의 방식을 코드에서 opt-in으로 전환**: `src/analytics/consent.ts`의 `STATS_CONSENT_MODE`가 지금 `"opt-out"`(설정 기본 켜짐)이다. OWNER 12-05 결정은 기본 꺼짐 opt-in이므로 켜기 전에 반드시 `"opt-in"`으로 바꿔 배포해야 한다(그렇지 않으면 켜는 순간 기본 수집이 된다). 동의 카드·철회·관리자 "동의 표본" 표시는 이미 구현돼 있다. consent 변경은 개인정보 high 위험 PR로 독립 검증.
4. Worker `PLAY_STATS = "on"`(wrangler.toml 변경, 수동 Worker 승인 1회). 켜면 `/api/features`의 `playStats`가 true.
5. 켠 뒤 확인: 첫 방문 동의 카드, 거부 시 전송 0건, 동의 후 `visit`·`utm`·`acq.first_game`·`game.*`·`share.*`·`invite.*` 집계 도착, 관리자 행동 통계에 "동의 표본" 표기.

주의: opt-in이면 표본은 동의한 이용자뿐이라 절대 수치가 아니라 비율·추세로만 해석한다. 홍보 유입 전환은 `utm.cmp`→`acq.first_game`→`game.finish`→`visit|return`→`share.*` 순.

## opt-in 전환 내용 (OWNER 12-05 결정, 12-15 우선 작업 지시)
- `STATS_CONSENT_MODE = "opt-in"`: 설정 기본값 꺼짐, 동의 전·거부·철회·옛 저장값 `true`는 수집 0(`statsOptedOut`).
- 동의 카드는 서버 PLAY_STATS가 켜진 것이 확인된 뒤에만 뜬다(`serverStatsOn`). 지금처럼 서버가 꺼져 있으면 카드도 안 뜨고 수집도 없다.
- 시험: 단위(동의 전·거부·동의·철회 수집 여부), 설정 저장 기본값 Playwright 기대값 갱신.
- 데이터: 서버 쪽 기존 데이터는 건드리지 않는다(PLAY_STATS는 운영에서 한 번도 켠 적 없음). 기기 대기열은 동의 전에 비워진다.
