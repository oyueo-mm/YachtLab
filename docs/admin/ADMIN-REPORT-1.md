# ADMIN-REPORT-1 — 운영 통계 AI 전달(복사·다운로드)

OWNER 요청(CUSTOMER-FIRST & GROWTH-2 §10). **이 문서는 설계·구현 기준이며 운영 실수치를 담지 않는다.** 관리자 화면 "통계 내보내기"(`#/export`)와 `GET /api/admin/report`.

## 1. 동작

- 관리자 세션 + `stats.read` 권한만. 공개 API·익명 경로 없음. 호출은 감사 로그 `stats.report`로 남는다(구획·일수만).
- 기간: 공통 PeriodPicker(오늘·어제·7·30·90일·직접, KST). 이전 기간 비교(같은 길이)는 끌 수 있다. 구획 7개(이용자·게임·경제·뽑기·상점·홍보 및 성장·운영)를 고를 수 있다.
- 화면은 서버가 준 **같은 JSON**으로 Markdown(AI 분석용, 복사 버튼)·JSON·CSV를 만든다. 미리보기가 곧 복사·다운로드 내용이다. 콘솔은 어디로도 자동 전송하지 않는다.
- 새 수집 없음. 기존 서버 카운터(`stats.ts`), 회원 활동 색인, 마지막 원장 대조, (켜져 있을 때만) PlayStats를 재구성한다. 관리자 "성장" 탭은 따로 만들지 않고 이 보고서의 "홍보·성장" 구획으로 합친다(GROWTH-ANALYTICS-1 조율).

## 2. 보고서 스키마 `yachtdicelab.admin-report` v1

메타: 생성 시각(KST·UTC), 기간·비교 기간, 데이터 기준 시각, `collection`(서버 카운터 기준·집계 시작, 회원 색인, PLAY_STATS 상태, 원장 대조 상태), 상태·근거 범례, 개인정보 원칙, 지표 정의 문서 링크(GROWTH-ANALYTICS-1·ANALYTICS-2·ANALYTICS-1 정확도 문서)와 캠페인 코드 등록부 위치. 본문은 평평한 `metrics[]`(id·구획·그룹·값·단위·상태·근거·이전·변화·분모·집계 시작·정의·비고)와 그룹 정의 `groups[]`, 일별 `series`.

| 상태 | 뜻 |
|---|---|
| measured | 집계된 값(>0) |
| zero | 집계 중이며 실제 0 |
| not_collected | 수집 구조가 없거나 집계 시작 전 — **0이 아님** |
| disabled | 수집 스위치가 꺼짐(PLAY_STATS) — **0이 아님** |
| suppressed | 소수 셀 보호(0 초과 5 미만) |
| insufficient | 비율의 분모가 20 미만 |

근거(basis): server-verified · server-counter · ledger-scan · client-reported · estimate. 기기 보고 값과 추정은 서버 확인 값과 섞지 않는다.

## 3. 포함하지 못하는 것(미수집으로 명시)

정확한 D1·D7·D30 코호트 재방문율, 회원당 이용 빈도, 뽑기 이용자 수·1회/10회 비율·등급별 결과·환급량, 장착률, 구매 이용자 비중, 전체 보유량 분포, 검색엔진 성과, 캠페인·소재 단위 성과, 중앙 경기 시간, 전체 요청량·지연, 배포·장애 이력과 개발 상태(관리자 개발 현황 화면). 수집 비활성(PLAY_STATS off) 동안 게스트·오프라인·유입 채널·공유 지표는 전부 `disabled`다. 각 항목에 사유와 대체 수단을 비고로 적었다.

## 4. 개인정보·재식별

- 이메일·인증 정보·계정/기기 식별값·IP·닉네임·개별 계정 행·단일 계정 최댓값(`maxCoinsOneAccountOneDay`)은 담지 않는다. 시험이 계정 ID·닉네임 문자열 부재를 확인한다.
- 소수 셀: 사람 수·희귀 사건을 나누는 분류 표(복귀 간격, 잔액 구간, 상품별·등급별 구매, 족보별, 유입 채널, 강화 단계, 종료 사유)의 0 초과 5 미만 셀과 일별 DAU 1~4는 숨긴다. 상품별 표는 상위 20개만 낸다.
- **한계(미확인):** 기간 전체 합계·평균은 숨기지 않는다. 숨긴 셀을 합계에서 역산해 알아낼 수 있는지(보완 공개)는 검토하지 않았다. 이용자가 매우 적은 초기에는 일평균 DAU 같은 헤드라인도 몇 명 수준임을 이미 드러낸다 — 외부 AI에 붙여 넣기 전 OWNER가 미리보기를 확인한다.
- 보고서는 비공개 운영 데이터다. 공개 GitHub에 올리지 않는다(문서에 실제 값을 쓰지 않음).

## 5. 배포

관리자 코드·Worker(`worker/src/admin/*`, 번들 `ui.generated.ts`) 변경 → **수동 Worker 승인 묶음**(다른 변경의 마지막). 새 변수·바인딩·수집 없음.

## 6. 직접 연동 조사(구현 없음, 연구만)

목표: ChatGPT·Claude가 운영 통계를 읽기 전용으로 직접 조회. **아래는 일반 지식과 검색 결과 제목 수준의 조사이며 현재 요금제·제약의 정확한 확인은 도입 전 공식 문서로 다시 해야 한다.**

- 방식: 원격 MCP 서버(커스텀 커넥터). Claude(커스텀 커넥터)와 ChatGPT(개발자 모드 커넥터)가 모두 원격 MCP를 지원하는 것으로 보이나, 요금제·워크스페이스별 사용 가능 여부와 쓰기 도구 제한은 확인 필요. 참고: https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp.md · https://developers.openai.com/api/docs/guides/developer-mode.md · https://developers.openai.com/api/docs/guides/custom-mcp-server.md
- 후보 구조: 기존 Workers Free에 읽기 전용 MCP 엔드포인트를 붙이고, 이 보고서 JSON(`buildReport`)을 도구 하나(`get_report(period, sections)`)로 노출. 집계 전용이라 새 수집·AI API 비용은 없다.
- 걸림돌: ① 인증 — 관리자는 패스키 세션이라 AI 클라이언트가 쓸 OAuth/토큰 경로가 따로 필요(권한 확대·시크릿 발급 = OWNER 승인 대상). ② 외부 AI가 운영 통계를 자동 조회하면 "외부 전송 전 OWNER 확인" 원칙과 충돌하므로 호출마다 승인 또는 짧은 수명 토큰이 필요. ③ 토큰 유출 시 비공개 운영 데이터 노출.
- 결론: 지금은 복사·다운로드가 충분하다. 직접 연동은 OWNER가 인증·승인 방식을 정한 뒤 별도 작업(신규 시크릿·권한 → OWNER 승인)으로 진행한다. **구현·활성화하지 않았다.**
