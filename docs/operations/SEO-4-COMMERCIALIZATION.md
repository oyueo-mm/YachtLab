# SEO-4 · 사업화 트랙 E 점검 (2026-12-14)

공식 사이트 https://yachtdicelab.app 을 2026-12-14에 직접 요청해 확인했다. 인증·사이트맵 제출·IndexNow는 이미 완료되어 다시 하지 않는다.

## 확인한 현재 상태 (실측)
| 항목 | 결과 |
|---|---|
| robots.txt | 200, 전체 허용 + 사이트맵 줄 |
| sitemap.xml | 200, URL 15개 |
| 홈·하위 페이지 메타 | 제목·설명·canonical·Open Graph·twitter:card 있음 |
| 구조화 데이터 | 홈 WebSite·VideoGame, 규칙 HowTo, FAQ FAQPage(23문항), BreadcrumbList |
| /llms.txt, /ads.txt | 404 (ads.txt는 광고 트랙 소관) |

## 이번 변경
- 홈 JSON-LD에 Organization(이름·대체 이름·로고) 노드를 추가하고 WebSite·VideoGame의 publisher로 연결했다. 브랜드 개체를 AI·검색엔진이 하나로 묶도록 하는 용도다. 연락처·실명은 넣지 않았다(법률·개인정보 확정 전).

## 하지 않은 것과 이유
- llms.txt: 주요 검색엔진이 사용한다는 공식 근거가 없어 보류. 근거가 확인되면 추가한다.
- 신규 콘텐츠 페이지: 규칙·전략·확률·FAQ·점수표·AI가 이미 있다. 광고 심사용 콘텐츠와 겹치므로 광고 트랙과 조율해 한 번만 만든다.
- 외부 게시·백링크 제출·유료 광고: OWNER 승인 대상.

## 미측정
색인 수, 노출·클릭·순위, Core Web Vitals 필드 값, AI 답변 인용 여부는 콘솔 접근이 필요해 측정하지 않았다. SEO·GEO 성과는 보장하지 않는다.
