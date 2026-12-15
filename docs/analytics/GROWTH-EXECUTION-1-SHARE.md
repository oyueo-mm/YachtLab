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
