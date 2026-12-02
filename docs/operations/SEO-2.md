# SEO-2 — 공식 도메인 검색 최적화 (2026-12-02 기준)

상태를 네 단계로 나눠 적는다: **기술적 SEO 완료 / 검색엔진 제출 / 색인 / 순위·유입**. 관측하지 않은 것은 "미관측"이다.

## 1. 기술적 SEO (코드 쪽)
| 항목 | 상태 | 근거 |
|---|---|---|
| canonical·og:url·og:image·JSON-LD·sitemap를 공식 주소로 | PR #384에서 전환(독립 검증 pass, 병합 대기) | `site/site.config.json` 한 곳에서 읽음(D-720). 병합 전 운영 홈 canonical은 이미 `https://yachtdicelab.app/`(관측) |
| 이동 경로(github.io → 새 주소 데이터 이사) | 유지 | #384 diff에 `moveLegacy` 변경 없음, 무조건 리디렉션 없음 |
| robots.txt | 운영은 Cloudflare 관리형(콘텐츠 신호 주석만, Sitemap 줄 없음, 관측) → `public/robots.txt`(Allow + Sitemap) 추가 | 이 PR |
| 관리자·비공개 | 관리자 화면 `noindex, nofollow`(관측, workers.dev), api 호스트는 404 | 새 도메인에는 관리자 페이지 없음 |
| IndexNow | 설정을 새 호스트로 이전(#384). 키 파일 새 주소에서 200(관측). 제출 결과는 병합 후 배포 워크플로 로그로 확인 | 미관측 |
| 언어별 구조 | 영어·일본어 번역이 생기면 `/en/`·`/ja/` 경로 + `hreflang`(ko·en·ja·x-default) 상호 참조. 번역 없는 페이지는 hreflang·sitemap에 넣지 않는다. 지금은 `research/en/`만 영어 | 설계만 |

## 2. 검색엔진 등록 (OWNER 조작은 [SEO-DOMAIN-SETUP](SEO-DOMAIN-SETUP.md) 한 곳)
Claude는 계정 로그인이 없어 등록·제출 여부를 관측할 수 없다. 현재 상태는 **미확인**이다.
1. Google Search Console: URL 접두사 `https://yachtdicelab.app/` 추가(홈에 인증 태그 있음) → 사이트맵 `https://yachtdicelab.app/sitemap.xml` 제출. https://search.google.com/search-console
2. Bing Webmaster Tools: Search Console 가져오기 또는 새 사이트 → 사이트맵 제출. https://www.bing.com/webmasters
3. 네이버 서치어드바이저: 새 사이트 등록 → 인증 HTML 파일을 받아 Claude에 전달(`public/`에 넣는 PR 작성) → 사이트맵 제출. https://searchadvisor.naver.com
4. Google 주소 변경 도구: 옛 주소가 `github.io/YachtLab/` 하위 경로 속성이라 지원 대상이 아닐 가능성이 높다(확인 필요). 이동 빌드의 새 주소 canonical로 대신한다.

## 3. 키워드 조사 (2026-12-02, 한계 명시)
사용한 도구(웹 검색, US 기반)로는 한국 검색 결과 순서·월간 검색량·경쟁도를 **얻지 못했다**. 아래는 관측 가능한 것만 적는다.
- 「요트다이스 온라인 무료」 검색에 보인 것은 CrazyGames(야찌), Foony Yacht, App Store·Steam 앱 등. 한국어 전용 웹 요트다이스 서비스는 상위에 거의 보이지 않았다(표본 1회, 확정 아님).
- 「YachtDiceLab 요트다이스랩」 검색 결과에 `yachtdicelab.app`은 **없었다**(미색인 또는 신규 도메인으로 추정, 미확인).
- 「요트다이스 전략 공략 확률」은 영어 Yatzy/Yahtzee 확률 자료가 상위. 한국어 자료가 얇아 12칸 규칙 기준 전략·확률 페이지에 기회가 있을 수 있다(가설).
- 검색량·순위는 Search Console(노출·클릭·쿼리)과 네이버 서치어드바이저 리포트가 등록 후 첫 실측 자료다. 외부 키워드 도구 구독은 하지 않는다(과금 금지).

우선순위(가설, 실측 전):
1. 「요트다이스」「요트 다이스」 — 홈·규칙(`guide`)·점수판(`scores`).
2. 「요트다이스 전략·공략·확률」 — `strategy`·`probability`·`research`(12칸 기준, 미국식 13칸 Yahtzee 수치와 섞지 않음).
3. 「요트다이스 AI·친구 대전·온라인」 — `ai`·`multiplayer`·홈.
4. 브랜드어(YachtDiceLab·요트다이스랩) — 홈 + 등록 완료 후 자연 상승 대기.
금지: 키워드 반복, 거의 같은 페이지 대량 생성, 인위적 백링크, 외부 홍보 게시(OWNER 확인 전).

## 4. 성과 측정 계획
| 지표 | 출처 | 비고 |
|---|---|---|
| 색인 여부 | Search Console 페이지 색인, Bing·네이버 리포트, `site:` 확인 | 등록 뒤 |
| 노출·클릭·CTR·평균 순위·쿼리 | Search Console(성능) / 네이버 / Bing | 기존 도메인 대비는 옛 속성이 있으면 비교 |
| 검색 유입 → 게임 이용 | 기존 ANALYTICS-1 방문·플레이 통계에 유입 경로(referrer 요약) 추가 여부는 개인정보 정책 확인 뒤 별도 결정 | 현재 미측정 |
보고 시 "기술 완료 / 제출 완료 / 색인 완료 / 순위 개선"을 따로 적고, 관측 못 한 것은 미관측으로 둔다.
