# GROWTH-ANALYTICS-1 — 성장 지표 확보 가능 여부 점검

기준: 2026-12-03, main edf0d45 코드 조사. **이 문서는 코드·설계 문서 대조 결과이며 운영 실수치가 아니다.** 관리자 콘솔은 패스키 로그인이 필요해 Claude가 읽을 수 없으므로 아래 어떤 항목도 "현재 N명" 같은 실측값을 담지 않는다. 수집 범위는 기존 승인 범위(처리방침·PIPC 질의 대기·DAILY_RANKING 관찰 중) 안에서만 다룬다. 법률 자문이 아니다.

## 1. 핵심 결론

1. **서버 쪽(회원 기준) 지표는 이미 쌓이고 있다.** 회원 DAU·WAU·MAU, 신규 가입, 복귀 간격, 경기·매칭·경제·상점(뽑기·강화)·일일 퍼즐 카운터는 관리자 콘솔에 있다(ANALYTICS-1, ADMIN-1). 기록은 서버 검증이라 신뢰도가 높다.
2. **게스트·화면·유입 채널·공유·초대 기여 지표는 지금 전부 미측정이다.** 이 지표를 모으는 ANALYTICS-2/3(PlayStats, 클라이언트 보고)의 운영 스위치 `PLAY_STATS`가 `"off"`(worker/wrangler.toml:163)이고 기기도 아무것도 보내지 않는다. 켜는 조건은 ① 처리방침에 이용 통계 항목 공개 ② 설정 스위치 운영 반영 ③ OWNER 수집 범위 승인이며 **아직 충족되지 않았다(OWNER 결정 사항).**
3. **진짜 D1·D7·D30 코호트 재방문율은 지금 구조로는 정확히 못 낸다.** 회원 색인은 계정별 `last_day`와 일별 합계만 있고, 가입일별 코호트 추적표가 없다. 있는 것은 "복귀 간격(직전 활동일과의 차이) 분포"뿐이라 근사만 가능하다.
4. 가장 큰 공백은 **초대 링크·결과 공유의 신규 유입 기여**와 **검색·홍보 채널별 유입**이다. UTM 첫 접촉은 기기에 저장되고 `utm` 카운터로 세게 설계되어 있지만 PLAY_STATS가 꺼져 있어 서버에 도달하지 않는다. **정정(코드 재확인):** 결과·일일 공유 카드 링크는 `utm_source=share`를 쓰지만 닫힌 어휘에 없어 `other`로 합쳐졌고, 방 초대 링크는 UTM이 없었다. 이번 PR로 `share`·`result_card`·`daily_card` 어휘 추가, 초대 링크에 `utm_source=invite&utm_medium=invite` 부착, `invite.sent` 기능 키 연결(전부 PLAY_STATS off 아래).

## 2. 지표별 매트릭스

상태: ● 이미 서버에 기록(관리자 콘솔 존재) / ◐ 설계·코드는 있으나 꺼짐(PLAY_STATS off) / ◔ 근사만 가능 / ○ 미측정(수집 구조 없음)

| 지표 | 상태 | 출처·한계 | 쓰려면 |
|---|---|---|---|
| DAU / WAU / MAU (회원) | ● | `activity_days` + `members`(`activityRange`, KST). 일 첫 활동을 계정이 서버에 보고. **회원만**, 게스트·비로그인 방문 제외. 색인은 활동 집계 시작 이후 활동한 계정만 | 이미 사용 가능. 기간 비교 UI는 ANALYTICS-1/ADMIN-5 |
| DAU (게스트 포함 방문자) | ◐ | `visit|new/return` 일 합계(PlayStats). 식별자 없는 합계라 "방문 수"이지 고유 방문자는 아님 | PLAY_STATS 활성화 + 관리자 화면 연결 |
| 신규 이용자 수 | ● 회원 / ◐ 방문 | 회원: `signups`(일). 방문: `visit|new` | 회원은 즉시. 방문은 활성화 필요 |
| 첫 경기 시작·완료율 | ◔ | 서버 검증 경기·완료 카운터(ANALYTICS-1)는 있으나 "신규 회원의 첫 경기"로 묶는 코호트 필드 없음. 방문→첫 경기 전환은 `game.start`와 `visit|new`를 같은 날 합계로 비교하는 근사뿐 | 정확히 하려면 계정 단위 "첫 경기 일" 기록(서버 변경) 또는 PlayStats에 `first.game` 키 추가 |
| 튜토리얼 단계 이탈 | ◐ | `tutorial.step` | 활성화 |
| D1·D7·D30 재방문율 | ◔ | `return.new/1d/2-7d/8-30d/31d+` 일 합계(회원). 분자는 있으나 분모(그 코호트 가입자)와 정확히 맞물리지 않음. D7/D30 개념은 구간(2–7일, 8–30일)이라 정확한 D7/D30 아님 | 가입일 코호트 표(`members.created_at`, 활동일 목록) 필요 — 계정별 활동일 저장은 개인별 행동 기록에 가까워 **정책 판단 필요**. 집계형이면 "가입 후 N일 활동한 사람 수"를 날짜별 카운터로 추가하는 안 |
| 모드별 이용률 | ● 회원·서버 경기 / ◐ 게스트·오프라인 | 서버: `completed.*`·`practice`·`match.*`·`queue.*`. 오프라인·게스트: `game.start|모드` | 서버분 즉시. 오프라인분 활성화 |
| 일일 퍼즐 참여·클리어 | ● | `daily.puzzle.clear/miss.*`, `daily.official.completed` (회원) | 즉시 |
| 초대 링크 유입 기여 | ○ | 초대 요청 기록은 로그 억제 중. 초대 링크 열람→가입을 잇는 카운터 없음. UTM은 초대 링크에서도 보존되지만 PLAY_STATS off | 구현됨(이 PR): 초대 링크 UTM, 어휘 추가. 신규 방문의 `utm|invite|invite` = 초대 유입 신규 수 |
| 결과 공유 유입 기여 | ○ | 공유 버튼 사용 횟수(`feature` 키 후보)와 공유 링크 유입 둘 다 확인 안 됨 | 위와 동일 |
| 상점 방문 | ◐ | `screen.view|shop` (화면 조회) | 활성화 |
| 상품 구매·강화·뽑기 | ● | 원장 대조(`ledger-scan`)·`shop.draw`·`upgrade` 카운터. 원장 기준이 가장 정확 | 즉시. 대조는 OWNER가 패스키 로그인 후 1회 실행(이전 메모 참고) |
| 장착·미리보기율 | ○ 일부 ◐ | `social.equip/preview`(이모티콘)만 어휘에 있음. 꾸미기(다이·보드판) 노출·미리보기·장착 키는 ANALYTICS-3 §7 D단계로 미구현 | 작은 PR로 키 추가(호출 지점 여러 곳) |
| 검색·홍보 채널별 유입 | ◐ / ○ | `utm|source|medium`(닫힌 목록)만. **자연 검색 유입은 UTM이 없어** 이 방식으로는 못 구분. `document.referrer`는 저장하지 않음. 캠페인명은 어휘 밖이라 저장 안 함 | 자연 검색은 Search Console(OWNER 캡처, 선택)이 현실적. Referrer 계열 도입은 개인정보 범위 판단 필요 |
| 화면 이동·세션 길이·이탈 | ◐ | ANALYTICS-3 `screen.*`/`session*` | 활성화 |
| 동시 접속자 | ● | 게임 서버 연결 기준, 메뉴 방문자는 제외 | 즉시 |

## 3. 확인된 사실과 제한

- 서버 카운터는 2026-11-30 이전 분실은 복구 불가(ANALYTICS-1). 해당 기간 수치를 추정해 채우지 않는다.
- 회원 수는 "색인" 기준이라 실제 전체 회원보다 적을 수 있다.
- PlayStats가 켜져도 전부 client-reported이며 옵트아웃·광고 차단·오프라인·탭 동결로 **과소 집계**된다. 커버리지는 분모를 알 수 없어 산출하지 않는다.
- 현재 하루 방문자 규모(실수치)는 이 조사에서 확인하지 못했다. DAU 5,000 이상에서 PlayStats 전송 한도가 문제 되는 구간(ANALYTICS-3 §4)은 지금 규모와 무관하다고 추정하나 **확인 필요**.

## 4. 승인 범위 구분

| 조치 | 분류 |
|---|---|
| 위 매트릭스의 ●(이미 쌓이는) 지표를 정리해 보기 | 기존 범위, 즉시 가능 |
| PLAY_STATS `"on"` | **OWNER 결정**: 처리방침 항목 공개·수집 범위 승인(D-611 정책), Worker 변수라 수동 승인 묶음 |
| 초대·공유용 `utm_medium` 값 추가, 장착·미리보기 키 추가 | 닫힌 어휘 추가는 집계형 기존 정책 안(자동 배포, Worker 변경 없음). 켜지 전까지 운영 영향 없음 |
| 코호트용 계정별 활동일 저장, referrer 저장, 개별 행동 로그(`BEHAVIOR_LOG`) | **개인정보 영향 — 미승인 수집, 활성화하지 않음.** PIPC 회신 후 판단 |
| 관리자 콘솔에 PlayStats·코호트·성장 요약 카드 추가 | Worker·관리자 코드 변경 → 수동 Worker 승인 묶음, 다른 변경의 마지막 |

## 5. 제안 순서 (총괄 판단용)

1. (지금, 코드 변경 없음) 이 매트릭스를 로드맵 성장 지표 정의로 채택. 관리자 화면 기존 ● 지표를 OWNER가 한 번 확인하도록 "성장 요약" 체크리스트(오늘 DAU, 7일 신규, 복귀 간격, 퍼즐 참여, 뽑기·강화)만 정리.
2. (자동 배포 가능, 클라이언트·계약만) 초대·공유 유입 구분 어휘, 상점 꾸미기 장착·미리보기 키, 첫 경기 키. 전부 PLAY_STATS off 아래라 운영 영향 없음.
3. (OWNER 결정) 처리방침 이용 통계 항목 문구 확정 후 PLAY_STATS on.
4. (마지막 수동 Worker 묶음) PlayStats 요약 API·관리자 "성장" 탭, 가입일별 집계 카운터(식별자 없이 "가입 후 1·7·30일에 활동한 수" 날짜별 합계, 서버 계정 보고 경로 재사용 검토).
5. (별도) 자연 검색은 Search Console 수치(OWNER 선택 제출)로 보완. GROWTH-SEO-1과 연결.

## 6. 근거 파일

worker/wrangler.toml:163, worker/src/admin/store.ts(`activityRange`, `activity`, `members`), worker/src/admin/stats.ts, src/analytics/play-stats-contract.ts, src/analytics/attribution.ts, docs/admin/ANALYTICS-1-STATS-ACCURACY.md, docs/analytics/ANALYTICS-2-PLAY-STATS.md, ANALYTICS-3-DESIGN.md.

## 7. 구현 결과(이 PR, 전부 PLAY_STATS off — 활성화는 OWNER 12-02 결정에 따라 처리방침 공개·법적 요건 확인 후)

- `UTM_SOURCES`에 `share`, `UTM_MEDIUMS`에 `result_card`·`daily_card` 추가(공유 카드 유입이 `other`에 묻히지 않음).
- `inviteLink()`에 `utm_source=invite&utm_medium=invite` 부착. `attribution.ts`가 주소창에서 제거하고 `?room=`은 유지한다. 신규 방문의 첫 접촉만 `utm|invite|invite`로 집계되므로 초대 유입 신규 수가 된다.
- 초대 링크 복사·공유 성공 시 `invite.sent`(기존 어휘) 기록. `invite.opened`는 위 UTM 집계로 대체되어 연결하지 않았다.
- Worker·wrangler 변경 없음(자동 배포 대상).

## 8. 4단계 — 관리자 "성장" 탭 준비안(수동 Worker 묶음 맨 마지막)

한 화면에서 ● 지표와 미측정을 같은 표로 보여 준다. 새 수집 없음.

1. 상단 배지: "서버 기록(회원)" / "기기 보고(PLAY_STATS off → 미측정)" 구분.
2. 카드: 회원 DAU·WAU·MAU, 신규 가입, 복귀 간격 분포, 모드별 경기, 일일 퍼즐 참여, 뽑기·강화·구매. 모두 기존 `/api/admin/stats`·`activityRange` 재사용.
3. PlayStats 영역: `PlayStats.summary()` 연결(ANALYTICS-1 §4). 꺼진 동안은 "미측정(수집 꺼짐)" 한 줄. 켜지면 유입 채널·공유·초대·화면 이동.
4. 가입일 코호트: 식별자 없는 날짜별 카운터(가입 후 1·7·30일에 활동한 수)를 계정 보고 경로에 더하는 안. 계정별 활동일 저장은 하지 않는다. 구현은 Worker 변경이라 PIPC 회신과 별개로 수동 승인 묶음에서 마지막에 낸다.
5. 값 상태 표기는 ANALYTICS-1 §3(실제 0·집계 전·미집계·표본 부족)을 그대로 쓴다.

## 9. Search Console 보완안(자연 검색 유입)

UTM이 없는 자연 검색은 앱이 구분할 수 없다. 개인정보 수집을 늘리지 않고 Search Console의 집계 수치로 본다(이미 인증·사이트맵 제출 완료, OWNER 12-02).

- 주 1회 OWNER 또는 관리자가 성능 보고서에서 최근 28일 노출·클릭·평균 순위·상위 쿼리 10개·상위 페이지 10개를 캡처해 `docs/growth/search-console-weekly.md`류 비공개 기록(공개 저장소 금지, 프로젝트 파일)에 남긴다. 자동 수집은 API 토큰이 필요해 OWNER 시크릿 발급 사안이라 하지 않는다.
- 전환 대응: 같은 주 `visit|new` 합계(PLAY_STATS 활성 후)와 비교해 "색인 → 클릭 → 첫 방문" 대략 비율만 본다. 정확한 귀속은 불가(근사로 표기).
- 해석 한계: 클릭 수는 Search Console 기준, 방문은 기기 보고 기준이라 서로 일치하지 않는다.

## 10. 추가 키(후속 PR, 전부 PLAY_STATS off)

- `feature|game.first|…`: 이 브라우저의 첫 경기 시작 1회(기기에 불리언 `played`만 저장, 날짜·식별자 없음). 첫 경기 시작률 = `game.first` ÷ `visit|new`(근사: 같은 날 합계 비교).
- `cosmetic.preview|<dice.*/board.*>|회원/게스트`: 꾸미기 상품 상세 열람. `cosmetic.equip|<id>|on/off`: 상점·인벤토리 장착·해제. 구매·강화는 서버·원장 값을 쓰고 이 키는 노출→구매, 보유→장착 전환의 분모다.
- 닫힌 어휘(`dice.`·`board.` 카탈로그 id만, 정규식 검증). Worker·wrangler 변경 없음.
