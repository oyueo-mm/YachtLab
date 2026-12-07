# YachtDiceLab 검색 개선 백로그

2026-12-06 기준. [기존 성장 로드맵](../context/MASTER-ROADMAP.md), [검색 의도·경쟁 표본](../context/SEARCH-INTENT-2026-11-26.md), [수집·제출 자동화](../context/SEO-AUTOMATION.md)를 이어 쓴다. 검색 실적 원본은 관리자 도구에서 확인한다.

| 작업 | 우선순위 | 상태 및 완료 조건 |
|---|---|---|
| SEO-TECH-1 | P0 | 완료 보고. OWNER의 Bing Site Scan 결과는 15개 페이지, 오류·경고 각 0건이다. |
| SEO-TECH-2 | P0 | 완료. 공식 배포에서 URL 15개·호스트 변형 60건의 영구 리디렉션과 경로·쿼리 보존을 확인했다. |
| SEO-TECH-3 | P0 | robots.txt와 모의 검색 UA 점검 완료. Cloudflare의 검증된 봇 이벤트 확인이 남았다. |
| SEO-TECH-4 | P0 | 사이트맵 15쪽 검색 메타·대표 URL 검사 완료. 통계·전략 설명을 실험 범위에 맞게 수정 중이다. |
| SEO-TECH-5 | P1 | 사이트맵 본문과 링크 검사 완료. 통계와 기록 순서 사이 본문 링크를 추가한다. |
| SEO-TECH-6 | P1 | 동일한 모바일 조건에서 홈과 정적 랜딩의 LCP·CLS·초기 JS를 비교하고 필드 지표 확보 여부를 기록한다. |
| SEO-KEYWORD-1 | P0 | 네이버 데스크톱 4개, 모바일 8개 한국어 질의의 웹 결과를 측정했다. Google 데스크톱 4개와 Bing 1개는 [Chrome 표본](#2026-12-06-chrome-표본-google·bing)에 있다. 모바일 Google·Bing은 미측정이다. [검색엔진 표본](#2026-12-06-검색엔진별-데스크톱-표본) |
| SEO-CONTENT-1 | P0 | 기존 통계·기록 순서·친구 대전 페이지를 우선 개선한다. 배포 후 URL 검사에서 변화 여부를 확인한다. |
| SEO-CONTENT-2 | P1 | 기존 페이지로 충족하기 어려운 검색 의도와 게임 전환 경로가 확인되면 신규 원고를 준비한다. |
| SEO-CONTENT-3 | P1 | 완료. 공개 DP Expert 점수 분포에 200점 기준을 추가하고 한국어·영어 연구와 AI 대전·통계 페이지를 연결했다. [운영 배포](https://github.com/oyueo-mm/YachtLab/actions/runs/47625537964) |
| SEO-GEO-1 | P0 | 공식 크롤러 문서와 공개 응답 점검. 검색 크롤러와 모델 학습 크롤러 정책을 구분한다. |
| SEO-GEO-2 | P1 | 한국어 평균 점수 질의로 AI 답변 수집을 시도했다. 답변·인용을 읽을 수 있는 표본은 남았다. |
| SEO-BACKLINK-1 | P1 | 공개적으로 확인 가능한 경쟁 사이트의 인용 출처와 링크를 조사한다. |
| SEO-BACKLINK-2 | P1 | Dreamboat 등록 조건과 문안을 확인했다. SlowDen, 디스콰이엇, Show HN을 후보에 추가했다. 실제 제출은 OWNER 승인 후 진행한다. |
| SEO-AUTO-1 | P1 | 완료. 새 미색인·대표 URL 불일치·검사 및 사이트맵 이상·수집 간격 36시간 초과를 감시한다. 수집이 중단되면 다음 실행에서 누락을 감지한다. [운영 수집](https://github.com/oyueo-mm/YachtLab/actions/runs/47600230277) |
| SEO-AUTO-2 | P1 | 공식 웹마스터 성과 API와 읽기 범위를 확인했다. 실제 속성 응답과 Site Scan·AI Performance API 지원은 미확인이다. |
| SEO-AUTO-3 | P1 | 웹마스터 클릭·노출 리포트와 공개 웹문서 검색 API를 확인했다. 사이트 성과 조회용 공개 API는 확인되지 않았다. |
| SEO-AUTO-4 | P0 | 완료. 예약 비공개 수집, 운영 관리자 검색 노출과 JSON 내보내기의 원본 일치, 공개 원본·아티팩트 격리를 확인했다. |
| SEO-GROWTH-1 | P1 | 기존 UTM·PLAY_STATS 집계를 확인하고 시작·완료·재방문을 관측 가능한 범위에서 분석한다. |
| SEO-GROWTH-2 | P1 | 기존 관리자 검색 노출 화면·내보내기에 날짜 비교와 출처별 측정 상태를 추가한다. |

## 2026-12-05 운영 검사

- [공식 사이트맵](https://yachtdicelab.app/sitemap.xml)의 15개 URL이 HTTP 200, 자체 canonical, 제목·설명·H1·JSON-LD 검사에 통과했다. 리소스 10개와 검색 소유권 파일·IndexNow 키를 검사했다. HTML에서 발견한 동일 호스트 문서 링크와 정적 문서 앵커의 오류는 관측되지 않았다.
- HTTPS www는 비-www로 301을 반환하며 경로와 쿼리를 보존했다. Cloudflare 설정 변경 후 HTTP 비-www 홈·규칙과 HTTP·HTTPS www 규칙은 301 한 번으로 공식 HTTPS 주소에 도착했으며 경로와 쿼리가 보존됐다. 공식 경로의 슬래시·index.html 변형은 307, 없는 경로는 404였다.
- [이전 GitHub Pages](https://oyueo-mm.github.io/YachtLab/)의 홈과 규칙은 200과 공식 주소를 가리키는 canonical을 반환했다. Pages 홈의 브라우저 이전 기능은 로컬 저장 데이터를 옮기는 데 사용한다. 홈의 서버 측 301은 기존 출처에서 이전 코드가 실행될 기회를 없앤다. 호스트 루트 robots가 가리키는 [이전 사이트맵](https://oyueo-mm.github.io/YachtLab/sitemap.xml) 안의 대표 URL은 공식 주소다. 이전을 종료하기 전에는 이 흐름과 보존 정책을 함께 확인한다. [도메인 이전 운영 문서](DOMAIN-2-MIGRATION.md)
- [공식 robots.txt](https://yachtdicelab.app/robots.txt)는 전체 허용과 공식 사이트맵을 응답했다. Googlebot·Bingbot·OAI-SearchBot·PerplexityBot·Yeti의 문자열을 보낸 요청에서 홈, robots.txt, 통계, 기록 순서가 각각 200이었다. 이 검사는 실제 크롤러 IP나 Cloudflare 봇 판정을 확인하지 않는다. Google AI 검색은 Google 검색 크롤링 및 미리보기 정책을 따른다. OpenAI는 검색용 OAI-SearchBot과 학습용 GPTBot의 제어를 분리한다. [Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) · [OpenAI](https://developers.openai.com/api/docs/bots) · [Perplexity](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) · [Bing](https://www.bing.com/webmasters/help/how-to-verify-bingbot-3905dc26) · [네이버](https://searchadvisor.naver.com/guide/seo-basic-robots) · [Cloudflare](https://developers.cloudflare.com/bots/concepts/bot/)
- [PR #509](https://github.com/oyueo-mm/YachtLab/pull/509) 병합과 [예약 실행 성공](https://github.com/oyueo-mm/YachtLab/actions/runs/47464160734)을 확인했다. URL 검사에서 통계와 기록 순서는 발견 후 색인 대기였다. [IndexNow 성공 실행](https://github.com/oyueo-mm/YachtLab/actions/runs/47397353243)은 전송 경로의 확인 자료다. Bing·네이버의 실제 색인과 Bing Site Scan 결과는 해당 콘솔에서 확인한다.
- [Bing Webmaster API](https://learn.microsoft.com/en-us/bingwebmaster/)가 검색·크롤링 데이터 조사 출발점이다. [네이버 제출 가이드](https://searchadvisor.naver.com/guide/request-feed)와 [IndexNow](https://www.indexnow.org/documentation)는 제출 근거로 사용한다. 성과 조회 API 지원은 별도로 검증한다.

## 경쟁 표본과 페이지 배정

공개 HTML에서 2026-12-05에 직접 확인한 정보다. 출발 위치·개인화에 따라 검색 결과는 달라진다. 한국 SERP 순위, 트래픽·검색량·외부 링크 총수, AI 인용과 경쟁 사이트의 실기기 성능은 미측정이다.

| 페이지 | 관측 내용 · YachtDiceLab 배정 |
|---|---|
| [Bloob.io](https://bloob.io/ko/yacht) | 한국어 제목·H1이 무료 야찌와 친구·봇 대전을 제시한다. 홈의 핵심 온라인 의도와 /multiplayer/의 초대 의도를 분담한다. |
| [yachtdice.cloud](https://yachtdice.cloud/) | 제목에 요트다이스 온라인·야추·야찌를 담는다. 원본 HTML에서 H1을 찾지 못했다. YachtDiceLab의 규칙·통계·전략 페이지는 정적 본문을 제공한다. |
| [BuddyBoardGames](https://buddyboardgames.com/yahtzee) | 영문 제목과 Yahtzee H1이 즉시 플레이 의도를 겨냥한다. YachtDiceLab은 /faq/에서 12칸·13칸 차이에 답하고 /research/en/으로 영문 연구를 제공한다. |
| [야추 다이스](https://yacht.100-0min.com/) · [기글어스](https://www.giggleus.com/ko/game/yacht-dice) | 전자는 한국어 PC·모바일 멀티, 후자는 온라인 게임·점수판을 제목에서 제시한다. /multiplayer/는 온라인 초대, /scores/는 실물용 기록을 맡는다. |

- 홈은 요트다이스·야추·무료 온라인 게임, /multiplayer/는 친구와 2·3·4인 온라인 플레이, /solo/는 혼자 하기와 모바일을 맡는다. 일반 게임 추천어는 관련성·전환이 실측되기 전까지 확장 후보로 둔다.
- /guide/는 규칙·하는 법·족보, /scores/는 점수판, /ai/는 AI 대전, /strategy/는 공략, /probability/는 확률 계산을 맡는다. /stats/는 평균 점수·분포, /strategy/order/는 기록 시점, /strategy/bonus/는 상단 보너스, /research/는 비교 실험을 맡는다.

## 2026-12-06 검색 표본

한국어 질의별로 같은 웹 검색 도구에서 반환된 결과를 확인했다. 이 도구는 검색엔진·지역·기기를 고정한 실측을 제공하지 않는다. 결과 순서를 Google·네이버·Bing의 순위로 기록하지 않는다. 검색엔진별 데이터는 [운영 관리자 콘솔](https://yachtlab-online.hoho96385210.workers.dev/admin/#/seo)에서 확인한다.

| 질의 | 관측한 결과와 대응 페이지 |
|---|---|
| 요트다이스 친구와 온라인 멀티 무료 | Turnpan, moamoang, PlayBoardGames 등의 무료 플레이 결과가 보였다. 친구 초대 의도는 `/multiplayer/`, 모바일 단독 플레이는 `/solo/`에 배정한다. [Turnpan](https://turnpan.com/ko/yacht) · [moamoang](https://moamoang.co.kr/yacht-dice/) · [PlayBoardGames](https://playboardgames.org/ko/play/yahtzee) |
| 요트다이스 평균 점수 12칸 최적 플레이 통계 | bobob의 규칙·플레이 페이지와 Pancht의 AI 실험 글이 검색됐다. `/stats/`에서 12칸 기준, 단독 플레이 목적, 표본, 재현 자료를 확인할 수 있게 한다. 기록 순서는 `/strategy/order/`에 배정한다. [bobob](https://www.bobob.app/play/yacht-dice) · [Pancht](https://seoh136199.github.io/posts/yacht-dice-ai-play-statistics/) |
| YachtDiceLab 요트다이스랩 | 이번 반환 표본에서 공식 도메인을 확인하지 못했다. 동일 질의와 이전 GitHub Pages 주소의 노출을 다음 표본에서 비교한다. |

AI 검색은 규칙 비교·평균 점수·친구 초대 질의를 고정해 엔진·시간·표기 언어와 공식 URL 인용 여부를 함께 기록한다. 이번 웹 검색은 AI 응답 인용 확인으로 집계하지 않는다.

요트다이스 웹게임을 이미 소개한 [Dreamboat](https://dreamboat.kr/discover/kavotin-yacht-dice-free)와 게임 분석을 게재한 [Pancht 개발 기록](https://seoh136199.github.io/posts/yacht-dice-ai-play-statistics/)을 링크 확보 후보로 분류했다. 게임 소개에는 브라우저 플레이와 친구 초대, 분석 글에는 실험 방법과 공개 재현 링크를 근거로 사용한다. 연락·등재·백링크 성립은 아직 확인되지 않았다.

## 2026-12-06 검색엔진별 데스크톱 표본

한국어·1440×1000 데스크톱·로그아웃 Cloud 환경의 한 시점 표본이다. 한국어·한국 지역 요청 설정을 사용했으며 국내 IP와 모바일은 확인하지 않았다. 네이버는 첫 화면에서 웹 문서 제목 링크 10개를 표시 순서대로 세었다. 광고·쇼핑·블로그 등 별도 영역은 제외했다. 이전 GitHub Pages URL도 네이버의 수집된 웹 문서 목록에 없었다.

| 질의 | 네이버 웹 결과 내 공식 URL | 네이버 웹 결과 1위 | Google | Bing |
|---|---|---|---|---|
| 요트다이스 온라인 | 10위권 미노출 | [yachtdice.cloud](https://yachtdice.cloud/) | 미측정 | 미측정 |
| 요트다이스 친구 대전 | 10위권 미노출 | [기글어스](https://www.giggleus.com/ko/game/yacht-dice) | 미측정 | 미측정 |
| 요트다이스 평균 점수 | 10위권 미노출 | [별토끼 점수판](https://byeoltokki.com/yacht) | 미측정 | 미측정 |
| 요트다이스랩 | 10위권 미노출 | [기글어스 신규 콘텐츠](https://www.giggleus.com/ko/new) | 미측정 | 미측정 |

같은 네 질의를 iPhone 13 모바일 브라우저 설정에서도 조회했다. 첫 10개 웹 결과에 공식 URL과 이전 GitHub Pages URL은 나타나지 않았으며, 각 질의의 첫 웹 문서는 데스크톱과 같았다. 모바일에서 추가로 측정한 ‘요트다이스 규칙’, ‘요트다이스 점수판’, ‘요트다이스 AI 대전’, ‘요트다이스 200점’도 공식 URL은 10위권에서 확인되지 않았다. 각각의 첫 웹 문서는 [yachtdice.cloud 규칙 가이드](https://yachtdice.cloud/guide), [야추 다이스 점수판](https://yacht.100-0min.com/score), [기글어스](https://www.giggleus.com/ko/game/yacht-dice), [PlayD51](https://playd51.com/ko/games/yacht-dice/)이었다. 이 관측을 `/guide/`, `/scores/`, `/ai/`, `/stats/#score-200`에 대응시킨다.

Google은 비정상 트래픽 확인 화면을, Bing은 웹 결과 목록이 없는 화면을 반환했다. 퍼블릭 검색 집계나 Search Console 평균 순위는 이 표에 섞지 않는다.

기글어스는 같은 기기 2~4인 모드와 실물용 점수판을 제공한다. Bloob은 친구·봇 상대의 3D 플레이를 내세운다. YachtDiceLab은 서로 다른 기기에서 초대 링크로 플레이하는 흐름과 게임 리뷰, 공개 12칸 단독 플레이 데이터·1:1 AI 벤치마크를 설명에 앞세운다. [기글어스](https://www.giggleus.com/ko/game/yacht-dice) · [Bloob](https://bloob.io/ko/yacht) · [친구 대전](https://yachtdicelab.app/multiplayer/) · [AI 연구](https://yachtdicelab.app/research/)

### AI 검색 표본

평균 점수 한국어 질의에 대한 공개 답변과 직접 인용 URL을 조사했다. 네이버의 ‘요트다이스 온라인’과 ‘요트다이스 평균 점수’에는 AI 브리핑 제목이 표시됐으나 응답 본문이나 출처는 조회되지 않았다. ChatGPT·Perplexity·Copilot의 로그아웃 환경에서도 비교 가능한 답변을 확보하지 못했다. 서비스명 언급과 공식 URL 인용은 미측정이다. Bing의 AI Performance는 Copilot 등 지원 서비스 인용 집계를 제공하며 해당 사이트 계정의 콘솔에서 확인한다. [Bing AI Performance](https://blogs.bing.com/webmaster/2026/2/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview/)

### 무료 등록과 성과 수집

- Dreamboat는 한국 개인·소규모 팀의 웹게임을 받으며 가입·등록·소개·SNS 홍보가 무료다. 이름, 한 줄 설명, 상세 소개, 화면, 링크를 준비한다. SlowDen은 무료 완성 웹게임 등록과 자체 호스팅 링크를 지원한다. 디스콰이엇은 한국어 메이커로그, Show HN은 직접 체험 가능한 영문 연구·게임 소개에 적합하다. [Dreamboat](https://dreamboat.kr/about) · [SlowDen](https://slowden.com/submit/) · [디스콰이엇](https://disquiet.io/products/디스콰이엇-메이커로그) · [Show HN](https://news.ycombinator.com/showhn.html)
- Bing은 속성에 대해 `GetRankAndTrafficStats`, `GetQueryStats`, `GetPageStats`를 문서화했다. OAuth `Webmaster.read`로 속성 데이터 읽기를 검증한 뒤 비공개 저장으로 연동한다. Site Scan과 AI 인용의 공개 조회 API는 확인되지 않았다. [Bing 시작 문서](https://learn.microsoft.com/en-us/bingwebmaster/getting-started) · [OAuth 범위](https://learn.microsoft.com/en-us/bingwebmaster/oauth2#authorization-scopes)
- 네이버 서치어드바이저는 본인 사이트의 웹 검색 클릭·노출·CTR을 콘솔에서 제공한다. 기준일은 약 1주 전이며 최대 90일을 조회한다. 공개 웹문서 검색 API는 검색 결과를 반환한다. 소유 사이트 성과 조회 API는 공식 공개 문서에서 확인되지 않았다. [네이버 성과 리포트](https://searchadvisor.naver.com/guide/report-expose-ctr) · [웹문서 검색 API](https://developers.naver.com/docs/serviceapi/search/web/web.md)

## 2026-12-06 Chrome 표본 (Google·Bing)

연결된 데스크톱 Chrome에서 `hl=ko&gl=kr` 조건으로 읽기만 했다(로그인·입력·게시 없음). 한 시점·한 브라우저의 표본이고 개인화·지역 영향이 있다. 순위는 웹 결과 목록의 위치이며, 지속 순위로 쓰지 않는다. 이 브라우저의 Google 계정 로그인 상태는 확인하지 않았다.

| 질의 | Google 데스크톱 첫 페이지 | Bing 데스크톱 첫 페이지 |
|---|---|---|
| 요트다이스 온라인 | 공식 도메인 미노출(Bloob, yachtdice.cloud 등) | 미측정 |
| 요트다이스 친구 대전 | 공식 홈이 웹 결과 4번째(Bloob, Google Play, App Store 다음) | 이전 GitHub Pages가 1위, 공식 도메인은 첫 페이지 미노출 |
| 요트다이스 평균 점수 | 공식 도메인 미노출(블로그, 나무위키, Bloob, Playgridia 등) | 미측정 |
| 요트다이스랩 | 공식 `/solo/`가 1위, 홈이 2위, 이전 GitHub Pages가 3위 | 미측정 |
| site:yachtdicelab.app | 첫 페이지에 공식 페이지 10개 색인(홈·research·guide·faq·probability·strategy·scores·ai·solo·multiplayer), 2페이지 있음 | 확인 화면이 떠서 측정하지 못했다(우회하지 않음) |

- Google은 사이트맵 15쪽 중 상당수를 색인했다. 통계와 기록 순서가 첫 페이지에 없는 것은 위 표본만으로 미색인과 낮은 순위를 구분하지 못한다. Search Console URL 검사가 필요하다.
- Bing은 이전 GitHub Pages 주소가 공식 도메인보다 앞선다. GitHub Pages는 서버 리디렉션을 걸 수 없어 canonical·IndexNow 반영을 기다리는 단계로 본다. 시간이 지나도 유지되면 Bing Webmaster에서 주소 이전 도구를 검토한다.
- 평균 점수 질의의 경쟁 결과는 점수대 구간표(예: 100~149점 보통)와 봇 난이도별 평균을 직접 답한다. `/stats/`는 최적 플레이 기준 191.7점을 답하며, 일반 이용자의 점수대는 근거 데이터가 없어 만들지 않는다. 실제 이용 기록이 쌓이고 공개 가능해지면 별도 구간을 검토한다.
- 네이버는 기존 표본(10위권 미노출)을 유지한다. AI 검색 인용은 이번에도 측정하지 못했다.
- Bing Webmaster Tools의 `yachtdicelab.app` 속성은 사이트맵 마지막 확인이 2026-12-02이고 15쪽 중 10쪽을 발견한 상태였다. 같은 날 사이트맵을 다시 제출했고(성공 메시지 확인) 처리 결과와 Bing 검색 노출은 며칠 뒤 다시 확인한다. Search Performance 화면은 아직 "No pages found"였다.
- 연결된 Chrome에서 네이버 검색은 도구의 사이트 제한으로 열 수 없었고, Perplexity는 가입 요청 화면이 나와 응답을 얻지 못했다(가입하지 않았다). 네이버 재측정과 AI 검색 표본은 미측정으로 남기고, 가입이 필요 없는 경로나 OWNER의 로그인 세션이 있을 때 이어 간다.
