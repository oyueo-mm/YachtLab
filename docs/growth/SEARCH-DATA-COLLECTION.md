# 검색 실적 수집 경로와 주간 비교 (GROWTH-EXECUTION-1 · 7~9항)

2026-12-15. 원칙: 브라우저·플랫폼 제한은 우회하지 않고 공식 경로만 쓴다. 불가능한 항목만 OWNER에게 요청한다. 읽지 못한 값은 **미측정**으로 둔다.

| 출처 | 자동 수집 | Chrome 읽기 | 공식 API | 상태·남은 일 |
|---|---|---|---|---|
| Google Search Console | 매일 04:17 KST `seo-search-console.yml`(WIF, 읽기 전용), 비공개 데이터 저장소·관리자 SEO 화면 | 로그인됨, 12-15 성능·색인·CWV 읽기 성공(기준선 [WEEKLY-METRICS](WEEKLY-METRICS.md)) | 사용 중(searchAnalytics·URL 검사·사이트맵) | 주간 비교는 `scripts/seo/weekly-report.mjs`로 스냅샷의 일별 28행에서 7일 대 직전 7일을 계산 |
| Bing Webmaster | 없음 | 로그아웃 상태(로그인은 OWNER) | 있음. 키는 Settings → API Access에서 사용자당 1개 발급, 사이트 아님 사용자 소유([문서](https://learn.microsoft.com/en-us/bingwebmaster/getting-access)). OAuth 2.0도 가능 | 키 발급은 로그인 뒤 Chrome으로 가능, 저장소 시크릿 등록은 시크릿 입력이라 OWNER 몫. JSON 응답 형식은 메서드별 문서에서 실제 호출로 확인한 뒤 수집기를 만든다(추정으로 만들지 않음) |
| 네이버 서치어드바이저 | 없음 | 사이트 접속이 Chrome 안전 제한으로 거부됨. 우회하지 않음 | 성과 조회 공개 API 미확인(SEO-BACKLOG SEO-AUTO-3) | 대체: 공식 기능인 콘솔 CSV·화면 내려받기를 OWNER가 가끔 전달, 또는 내장 브라우저에서 접근 허용 가능한지 시도(미시도) |
| Cloudflare Web Analytics | 매일 `cloudflare-analytics.yml` | 불필요 | GraphQL(사용 중) | 관리자 웹 통계 갱신 중단은 별도 P0 스레드 |
| 자체 PLAY_STATS | 꺼짐 | - | - | 켜기는 처리방침 공개·Opt-in 이후 OWNER 결정. 지금은 검색 유입 후 시작·완료율 미측정 |

## 주간 비교 보고
- 계산: `node scripts/seo/weekly-report.mjs <search-console.json>` (순수 함수, 시험 `tests/seo-weekly-report.test.ts`). 7일 대 직전 7일 클릭·노출·CTR 증감, 28일 상위 질의·페이지·기기, 색인 요약, 수집 오류를 적는다. 질의·페이지는 28일 합계라 주 단위로 쪼개지 않는다(한계).
- 출력에 검색어 원문이 들어가므로 공개 Actions 로그에 찍지 않는다. 비공개 저장소나 로컬 파일에만 둔다.
- 하네스 통합 다음 단계(별도 PR, 위험도 medium): `seo-search-console.yml`의 저장 단계에 주간(월요일) 보고서를 비공개 저장소의 `seo-state/weekly-report.md`로 추가 저장. `publish-search-console.mjs`의 비공개·크기·시크릿 패턴 검사를 그대로 재사용한다. 공개 로그에는 고정 문구만 남긴다.
- Bing은 키가 준비되면 같은 비공개 경로로 같은 형태의 일별·질의·페이지 스냅샷을 수집해 보고서에 구간을 추가한다.

## 이번에 확인한 사실
- Bing Webmaster 레거시 SOAP·POX API는 2026-08-31 종료로 안내됨(JSON REST 사용). 이 사실은 공식 문서 요약에서 읽었다.
- Google 12-01~12-12 실측은 [WEEKLY-METRICS](WEEKLY-METRICS.md)에 있다.
