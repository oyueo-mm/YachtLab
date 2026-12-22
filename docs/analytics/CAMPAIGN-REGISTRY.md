# 캠페인·소재 코드 등록부 (GROWTH-ANALYTICS-2)

홍보 링크의 `utm_campaign`·`utm_content`에는 **이 표의 불투명 코드만** 쓴다. 자유 문구는 집계에서 `other`가 된다(개인정보·오타 방지, `play-stats-contract.ts`의 `CAMPAIGN_ID`·`CREATIVE_ID`). 코드는 한 번 쓰면 의미를 바꾸지 않고 새 번호를 추가한다. 이 표는 공개 저장소에 있으므로 내부 메모·비공개 계획·개인 이름을 적지 않는다.

- 링크 형식: `https://yachtdicelab.app/?utm_source=<채널>&utm_medium=<매체>&utm_campaign=c001&utm_content=k001`
- `utm_source`·`utm_medium`은 `UTM_SOURCES`·`UTM_MEDIUMS` 목록에서만(없는 채널은 먼저 목록에 추가).
- 게시마다 코드를 새로 받는 것이 아니라 **캠페인(c) = 한 번의 홍보 묶음, 소재(k) = 그 안의 글·영상·이미지 한 건**.

| 코드 | 종류 | 의미 | 채널 | 상태 |
|---|---|---|---|---|
| c001 | 캠페인 | 웹게임 디렉터리·소개 사이트 무료 등록 | dreamboat, slowden | 사용 중(D-5 승인 범위: 무료 등록) |
| k001 | 소재 | Dreamboat 등록 페이지 링크 | dreamboat | 사용 중 |
| k002 | 소재 | SlowDen 등록 페이지 링크 | slowden | 사용 중 |
| c002 | 캠페인 | 숏폼 영상 시딩(쇼츠·릴스·틱톡) | youtube, instagram, tiktok | 준비(게시 전, OWNER 승인 대기) |
| c003 | 캠페인 | 개발·커뮤니티 소개 글(1회성) | geeknews, hackernews, disquiet, reddit, boardlife, cafe, everytime | 준비(게시 전, OWNER 승인·규정 확인 대기) |
| c004 | 캠페인 | 지인 코호트(직접 공유) | friend, invite | 준비(X01, OWNER가 직접 전달) |
| c005 | 캠페인 | 기타 무료 웹게임 플랫폼 등록 | other | 준비(게시 전, OWNER 승인 대기) |
| c006 | 캠페인 | 도전장 링크 공유 체인(X06b, 이용자가 친구에게 직접 전달) | share | 사용 중(코드 `src/daily/challenge.ts`) |
| k013 | 소재 | 도전장 링크(같은 주사위 도전) | share | 사용 중 |
| c007 | 캠페인 | 무료 게임 목록·DB 등록(IndieDB·Game Jolt·IGDB·AlternativeTo·Newgrounds·GAMES.GG) | other | 준비(게시 전, OWNER 승인 대기, [MARKETING-HARNESS-1](../growth/marketing/MARKETING-HARNESS-1.md)) |
| k014 | 소재 | IndieDB 프로필 링크 | other | 준비 |
| k015 | 소재 | Game Jolt 페이지 링크 | other | 준비 |
| k016 | 소재 | IGDB 항목 링크 | other | 준비 |
| k017 | 소재 | AlternativeTo 항목 링크(필드 링크) | other | 준비 |
| k018 | 소재 | Newgrounds 링크 | other | 준비 |
| k019 | 소재 | GAMES.GG 등록 링크 | other | 준비 |
| c008 | 캠페인 | 콘텐츠 글(개발기·확률 이야기, 사이트 문서와 겹치지 않는 글) | blog | 준비(게시 전, OWNER 승인 대기) |
| k020 | 소재 | 네이버 블로그 글 링크 | blog | 준비 |
| k021 | 소재 | 티스토리 글 링크 | blog | 준비 |
| k022 | 소재 | dev.to 영문 개발기 링크 | blog | 준비 |
| k023 | 소재 | 가벼운 클립 q1: 퀴즈 1/1296 | youtube, instagram, tiktok | 준비([08](../growth/MARKETING-KNOWLEDGE-1/08-LIGHT-CLIPS-1.md)) |
| k024 | 소재 | 가벼운 클립 m1: 밈 "오늘 운 다 썼다" | youtube, instagram, tiktok | 준비 |
| k025 | 소재 | 가벼운 클립 q2: 퀴즈 마지막 한 개 약 31% | youtube, instagram, tiktok | 준비 |
| k026 | 소재 | 가벼운 클립 m2: 밈 "제발 6" (q2와 A/B) | youtube, instagram, tiktok | 준비 |
| k027 | 소재 | 가벼운 클립 s1: 주사위 소리 ASMR | youtube, instagram, tiktok | 준비 |
| k028 | 소재 | 게임 매력 영상 tour_ko (한국어): 물리 주사위가 천국·지옥·심해·숲 보드판 위를 굴러감 | youtube, instagram, tiktok | 준비([10](../growth/MARKETING-KNOWLEDGE-1/10-GAMEPLAY-CLIPS-1.md)) |
| k029 | 소재 | 게임 매력 영상 tour_en (영어(UI는 한국어 고지)): 물리 주사위가 천국·지옥·심해·숲 보드판 위를 굴러감 | youtube, instagram, tiktok | 준비([10](../growth/MARKETING-KNOWLEDGE-1/10-GAMEPLAY-CLIPS-1.md)) |
| k030 | 소재 | 게임 매력 영상 crane_ko (한국어): 인형뽑기 기계로 캡슐 집기·개봉·장착(연출 재현 장면 고지) | youtube, instagram, tiktok | 준비([10](../growth/MARKETING-KNOWLEDGE-1/10-GAMEPLAY-CLIPS-1.md)) |
| k031 | 소재 | 게임 매력 영상 crane_en (영어(UI는 한국어 고지)): 인형뽑기 기계로 캡슐 집기·개봉·장착(연출 재현 장면 고지) | youtube, instagram, tiktok | 준비([10](../growth/MARKETING-KNOWLEDGE-1/10-GAMEPLAY-CLIPS-1.md)) |
| k032 | 소재 | 게임 매력 영상 custom_ko (한국어): 같은 한 판을 아홉 가지 보드판·주사위 조합으로 | youtube, instagram, tiktok | 준비([10](../growth/MARKETING-KNOWLEDGE-1/10-GAMEPLAY-CLIPS-1.md)) |
| k033 | 소재 | 게임 매력 영상 custom_en (영어(UI는 한국어 고지)): 같은 한 판을 아홉 가지 보드판·주사위 조합으로 | youtube, instagram, tiktok | 준비([10](../growth/MARKETING-KNOWLEDGE-1/10-GAMEPLAY-CLIPS-1.md)) |
| k034 | 소재 | 게임 매력 영상 ai_ko (한국어): AI 대전(어려움) | youtube, instagram, tiktok | 준비([10](../growth/MARKETING-KNOWLEDGE-1/10-GAMEPLAY-CLIPS-1.md)) |
| k035 | 소재 | 게임 매력 영상 ai_en (영어(UI는 한국어 고지)): AI 대전(어려움) | youtube, instagram, tiktok | 준비([10](../growth/MARKETING-KNOWLEDGE-1/10-GAMEPLAY-CLIPS-1.md)) |
| k036 | 소재 | 게임 매력 영상 daily_ko (한국어): 오늘의 요트(같은 주사위, 하루 한 번) | youtube, instagram, tiktok | 준비([10](../growth/MARKETING-KNOWLEDGE-1/10-GAMEPLAY-CLIPS-1.md)) |
| k037 | 소재 | 게임 매력 영상 daily_en (영어(UI는 한국어 고지)): 오늘의 요트(같은 주사위, 하루 한 번) | youtube, instagram, tiktok | 준비([10](../growth/MARKETING-KNOWLEDGE-1/10-GAMEPLAY-CLIPS-1.md)) |
| k038 | 소재 | 유튜브 채널 프로필 링크(Shorts 설명 링크가 클릭 불가라 채널 헤더 링크를 추적) | youtube | 준비 |
| k003 | 소재 | 숏폼 10초: 천국 보드판 요트 | youtube, instagram, tiktok | 준비 |
| k004 | 소재 | 숏폼: 지옥 보드판 요트 | youtube, instagram, tiktok | 준비 |
| k005 | 소재 | 숏폼: 기본 주사위 요트 | youtube, instagram, tiktok | 준비 |
| k006 | 소재 | 숏폼: AI 대전 도전 | youtube, instagram, tiktok | 준비 |
| k007 | 소재 | 숏폼 30초: 하이라이트(AI 대전·보드판) | youtube, instagram, tiktok | 준비 |
| k008 | 소재 | 숏폼 15초: 천국 대 지옥 | youtube, instagram, tiktok | 준비 |
| k009 | 소재 | 개발 이야기 글(확률 계산·AI 연구) | geeknews, hackernews, disquiet, reddit | 준비 |
| k010 | 소재 | 보드게임 커뮤니티 소개 글 | boardlife, cafe, everytime | 준비 |
| k011 | 소재 | 웹게임 플랫폼 등록 페이지 링크 | other | 준비 |
| k012 | 소재 | 지인 코호트 직접 공유 링크 | friend | 준비([X01](../growth/EXPERIMENT-REGISTER.md)) |

링크: `?utm_source=dreamboat&utm_medium=referral&utm_campaign=c001&utm_content=k001`, `?utm_source=slowden&utm_medium=referral&utm_campaign=c001&utm_content=k002`. PLAY_STATS가 꺼져 있는 동안 자체 통계는 수집되지 않는다. 유입은 Cloudflare 에지 집계(`http.campaigns`, 관리자 웹 통계 "캠페인 유입" 표, 등록부 코드만)와 참조 도메인으로 확인한다.
