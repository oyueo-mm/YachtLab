# PUZZLE-AD-RETRY · 보상형 광고 기반 퍼즐 재도전 (모의 광고 전용)

OWNER-FEEDBACK-1216 §8. **실광고·실제 경제 반영은 하지 않는다.** 모의(mock) 광고로 서버·클라이언트 흐름을 구현·검증했다.

## 흐름
1. 오답을 낸 퍼즐에서 이용자가 **선택해서** "광고 보고 다시 도전"을 누른다(강요·자동 재생 없음, 닫아도 불이익 없음).
2. `POST /api/daily/puzzles/retry/start` → 서버가 티켓을 발급(퍼즐당 1개, 하루 `perDay=2`개까지 = 광고 노출 빈도 상한).
3. 모의 광고 창이 `minWatchMs`(3초) 이상 표시된 뒤 `POST /api/daily/puzzles/retry/claim`(티켓 + 모의 영수증 `mock-receipt:<ticket>`). 서버는 티켓 발급 후 `minWatchMs`가 지나기 전 요청을 `TOO_EARLY`로 거절한다.
4. 같은 퍼즐에 한 번만 더 답할 수 있다(`/answer`, 응답에 `retried: true`). 맞히면 그 난이도 코인을 **한 번만** 받는다(지급 ID `daily-puzzle:<날짜>:<난이도>` 동일 → 이중 수령 불가). 틀려도 재도전은 소모되고 더는 없다.

## 정답 키 공개 순서
재도전이 남아 있는 동안 오답 퍼즐의 **정답 키는 보내지 않는다**(응답·목록 모두 `key: null`). 키는 재도전을 쓴 뒤, `retry/forfeit`로 포기한 뒤, 오늘 재도전 상한을 다 쓴 뒤, 날이 닫힌 뒤에만 열린다. 서버가 이 순서를 강제한다(보안 검증 소견 반영). 그렇지 않으면 재도전이 "광고→코인 전환"이 된다.

## 서버 보장 (worker/src/daily.ts, daily-api.ts)
- 티켓 상태는 `issued → claimed → used`, 퍼즐당 한 행(`daily_puzzle_retry`). 같은 티켓 재요청은 멱등, 사용한 티켓은 `ALREADY_USED`.
- 맞힌 퍼즐·지난 날짜·재방문(rerun) 퍼즐·정지 계정·로그인 없음은 거절. 하루 상한 초과는 `LIMIT`(429).
- 광고 닫기·로딩 실패·네트워크 오류: 클라이언트가 claim을 보내지 않으면 아무 권한도 생기지 않고 티켓은 남아 다시 이어서 쓸 수 있다.
- 스위치: Worker 변수 `DAILY_PUZZLE_RETRY="mock"` **그리고** 퍼즐 보상 활성(ECONOMY·RETENTION 켜짐) **그리고** 루프백 `APP_URL`(MONETIZATION-1 모의 광고와 같은 규칙: 배포된 Worker는 변수를 잘못 넣어도 꺼져 있다). 웹은 `VITE_ADS_MODE=mock` 빌드에서만 버튼이 나온다. 기본 빌드·운영은 둘 다 꺼짐.
- 경제 영향: 재도전 정답은 기존 단가를 한 번 지급하므로 새 발행 경로가 아니라 "오답 → 정답 전환"이다(최대 일 보상 상한 불변: 95 또는 B안 115).

## 실광고 전환 전 게이트(이 PR은 통과시키지 않음)
- 보상형 광고 공급자·웹 지원 확인, 서버 간 검증(SSV) 콜백으로 영수증 대체, 광고 공급자 개인정보 고지, 청소년·동의 정책(`src/ads/consent.ts`), 광고 활성화 승인(`docs/commercialization/ADS-ACTIVATION-GATES.md`), 재도전 보상 단가·횟수의 OWNER 경제 승인.
- 공급자·단가·횟수는 정책 승인 기록 항목이다. 지금의 `perDay=2`, 3초는 시험용 값이다.
