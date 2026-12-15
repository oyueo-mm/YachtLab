# 채널별 게시 패키지 (게시 직전 상태)

검증 표기: [확인] 이번 조사에서 공식 페이지를 직접 읽음 / [제3자] 공식이 아닌 글만 확인 / [미확인] 읽지 못함(OWNER가 게시 전 직접 확인). 조사일 2026-12-15. **어느 채널도 게시·계정 개설·연락을 하지 않았다.**
링크 공통형: `https://yachtdicelab.app/?utm_source=<source>&utm_medium=<medium>&utm_campaign=<c>&utm_content=<k>` (코드는 [등록부](../../analytics/CAMPAIGN-REGISTRY.md), source·medium은 `UTM_SOURCES`·`UTM_MEDIUMS`에 이미 있음). PLAY_STATS가 꺼져 있는 동안 자체 통계는 없고 유입은 Cloudflare 참조 도메인으로 본다.

## 요약
| 채널 | 조건 확인 | 이용자 적합성 | 비용 | 준비 상태 | OWNER 필요 |
|---|---|---|---|---|---|
| 유튜브 쇼츠 | [확인] 세로·정사각, 최대 3분 | 높음(요트 클립이 짧고 시각적) | 0 | 영상 3편+원본 준비 | 계정, 업로드 |
| 인스타 릴스 | [미확인] 공식 수치(9:16 1080×1920 사용) | 높음 | 0 | 같은 영상 | 계정, 업로드 |
| 틱톡 | [제3자] 규격(9:16) | 중간 | 0 | 같은 영상 | 계정, 업로드 |
| GeekNews Show GN | [확인] 아래 | 중간(개발 이야기) | 0 | 문안+PC 클립 | 계정(신규 제한), 게시 |
| Show HN | [확인] 아래 | 낮음~중간(영문, 게임) | 0 | 영문 문안 | 계정, 게시 |
| 디스콰이엇 | [미확인] | 중간(사이드프로젝트 커뮤니티) | 0 | 문안 | 계정, 등록 |
| 보드라이프 | [미확인] 룰북 Ver.1.3 존재만, robots 차단 | 높음(요트·야추 관심층) | 0 | 문안 | 규정 확인·게시 |
| 네이버 보드게임 카페·대학 커뮤니티·에브리타임 | [미확인] | 높음/중간 | 0 | 문안 | 규정 확인·게시 |
| Reddit | [제3자] 아래 | 중간(영문) | 0 | 영문 문안 | 계정 이력, 규정 확인 |
| itch.io | [확인] 업로드 규격 | 낮음~중간 | 0 | **미완**(아래) | 계정, 빌드 시험 후 등록 |
| CrazyGames·Newgrounds 등 | [확인] 일부 | 낮음 | 0 | 보류 | - |
| Dreamboat·SlowDen | 등록부 c001 기록(D-5 무료 등록) | - | 0 | 완료 기록, 재요청 안 함 | - |

## 영상 채널 (c002)
- 제안: 첫 주 3편(k003 천국 10초, k008 천국 대 지옥 15초, k006 AI 대전), 이후 주 2편(MARKETING-1 §6). 쇼츠·릴스·틱톡에 같은 영상을 올리고 캡션만 바꾼다.
- 링크(프로필·고정 댓글·캡션에 넣을 한 줄): 
  - 쇼츠 `?utm_source=youtube&utm_medium=video&utm_campaign=c002&utm_content=k003`
  - 릴스 `?utm_source=instagram&utm_medium=video&utm_campaign=c002&utm_content=k003`
  - 틱톡 `?utm_source=tiktok&utm_medium=video&utm_campaign=c002&utm_content=k003` (k004~k008은 content만 바꿈)
- 소리: 게임 자체 합성 효과음·BGM(저작권 문제 없음). 외부 음악을 추가하려면 해당 플랫폼 음원 라이브러리만. 광고성 과장·"무조건" 같은 표현 금지. 가짜 후기·다중 계정·구매 조회수 금지.
- 인스타 프로필 링크(이미 홍보 시작 기록 있음, growth-activate-1)는 `utm_medium=social&utm_campaign=c002`.

## GeekNews Show GN (c003 / k009) — [확인 news.hada.io/guidelines]
- 본인 서비스는 뉴스가 아니라 **Show**로 올려야 하고, 다른 사람이 핵심 기능을 실제로 써볼 수 있어야 한다(소개용 페이지는 불가). 가입·이메일 없이 바로 체험이 권장된다 → 우리는 가입 없이 AI 대전이 된다(녹화로 확인).
- **YouTube 링크는 Show에 등록 불가** → 영상은 본문 링크로 넣지 말고, 필요하면 PC 클립(yacht-heaven-16x9)을 직접 올리는 대신 텍스트·이미지 중심으로 쓴다.
- 광고·트래픽 유도성 글은 노출이 제한될 수 있고, 같은 프로젝트의 재등록은 일정 기간 불가, 신규 계정은 글 등록이 일정 기간 제한된다. **AI 에이전트·봇의 자동 게시는 금지** → 반드시 OWNER가 직접 게시한다.
- 문안: [COPY §3](COPY.md#3-geeknews-show-gn). 링크 `?utm_source=geeknews&utm_medium=post&utm_campaign=c003&utm_content=k009`. 단축 URL·리다이렉트 금지(사전 안내 없이 삭제 대상).

## Show HN (c003 / k009) — [확인 news.ycombinator.com/showhn.html]
- 제목은 "Show HN"으로 시작. 직접 만들고 스레드에서 대화할 수 있는 작품, 바로 써볼 수 있어야 하며 가입 없이 쓰는 것이 이상적. 친구에게 추천·댓글 요청 금지. 랜딩 페이지·블로그 글은 대상 아님.
- 실제 게임은 가입 없이 열린다. 영문 문안: [COPY §4](COPY.md#4-show-hn-영문). 링크 `?utm_source=hackernews&utm_medium=post&utm_campaign=c003&utm_content=k009`.
- 한국어 중심 서비스라 반응이 제한적일 수 있다 [추정]. GeekNews 뒤, 방문 급증에 대비해 Workers 한도 확인 뒤 1회만.

## Reddit (c003 / k009) — [제3자: redship.io 블로그(마케팅 도구 업체), 공식 확인 아님]
- 90/10 원칙, 서브레딧마다 규칙이 달라 **각 서브의 규칙·자기홍보 정책을 OWNER가 직접 확인**해야 한다(r/WebGames, r/playmygame, r/boardgames 등 후보, 규칙은 읽지 못함 [미확인]). 같은 글을 여러 서브에 올리면 스팸으로 처리될 수 있고, "I built this" 공개를 권장.
- 새 계정은 몇 주 활동 이력을 쌓은 뒤 게시. 에이전트가 이력 쌓기를 대행하지 않는다. 링크 `?utm_source=reddit&utm_medium=post&utm_campaign=c003&utm_content=k009`.

## 디스콰이엇·보드라이프·네이버 카페·대학 커뮤니티·에브리타임 (c003 / k010)
- 디스콰이엇: 사이드프로젝트 공개 커뮤니티이며 규정 페이지를 읽지 못했다 [미확인]. 문안은 개발 이야기 변형(COPY §3). 링크 `?utm_source=disquiet&utm_medium=post&utm_campaign=c003&utm_content=k009`.
- 보드라이프: 커뮤니티 룰북(Ver.1.3, `boardlife.co.kr/policy/rules`)이 있으나 robots로 자동 열람이 막혀 내용을 읽지 못했다 [미확인]. OWNER가 홍보·외부 링크 조항을 직접 확인. 문안 COPY §5. 링크 `?utm_source=boardlife&utm_medium=post&utm_campaign=c003&utm_content=k010`.
- 네이버 카페 `utm_source=cafe`, 에브리타임 `utm_source=everytime`(학교 인증 계정, 홍보 제한 가능 [미확인]), 둘 다 `utm_medium=post&utm_campaign=c003&utm_content=k010`.
- 공통: 1회 소개, 규정이 홍보를 금하면 올리지 않는다. 다중 계정·지인 동원 추천 금지.

## itch.io (c005 / k011) — [확인 itch.io/docs/creators/html5]
- HTML5는 ZIP 루트에 `index.html`, **상대 경로**, 파일 1,000개·500MB 이하. 모바일 지원 표시 가능.
- **현재 준비 미완**: 우리 빌드는 사이트 절대 경로 기준(`SITE_BASE`)이라 itch용으로 `--base ./` 별도 빌드와 오프라인 모드만 도는지(서버 API 호출 차단) 시험이 필요하다. 만들지 않았다. 필요 판단(트래픽 가치 대비 유지 비용)과 계정은 OWNER. 등록 시 `?utm_source=other&utm_medium=referral&utm_campaign=c005&utm_content=k011`.

## 기타 웹게임 플랫폼 (보류)
- CrazyGames [확인 docs.crazygames.com/requirements]: 기본 등록은 SDK 불필요, 전체 등록은 SDK·SDK 광고 필수(우리 광고 계획과 충돌 가능). 외부 광고 불가. 광고 트랙 확정 뒤 재검토.
- Newgrounds [확인 wiki]: HTML5 ZIP, 하루 2건, 공개 직후 투표로 점수가 낮으면 삭제될 수 있음. 한국어 서비스 적합성 낮음. 보류.
- Poki·Y8 등은 이번에 읽지 않았다(미조사).

## 게시 일정안(승인 후)
MARKETING-1 §6 유지: 지인 코호트 → 주말 저녁 커뮤니티 1~2곳+쇼츠·릴스 첫 편 → 2주 뒤 GeekNews → 8주 회고. 효과 판단은 Cloudflare 참조 도메인과(켜진 뒤) PLAY_STATS의 `utm.cmp`·`acq.first_game`.
