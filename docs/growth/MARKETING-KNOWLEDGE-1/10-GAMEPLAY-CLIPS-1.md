# 10 · 게임 매력 영상 묶음 — 한국어·영어 5종 10편 (GAMEPLAY-CLIPS-1)

2026-12-16 · 근거: OWNER 12-16 22:37 KST 지시("확률 퀴즈·밈 외에 게임의 실제 매력을 보여 주는 콘텐츠, 한국어·영어 각각, 실제와 다른 모습·과장 금지, 유료 광고·유료 등록 금지"). 상위: [README](README.md) · [08](08-LIGHT-CLIPS-1.md) · [09](09-STILLS-AND-COPY-1.md). **외부 게시·계정·유료 홍보 없음.** 게시는 채널별 규정 확인과 OWNER 최종 승인 뒤이고, 등록부(k###)·확인 페이지·추적 링크는 성장 스레드가 맡는다. 이 문서는 입력 소재와 문안 초안, 사실 확인표다.

## 1. 소재 (저장소 밖 `/mnt/project-files/promo-2/gameplay/`)
전부 1080×1920 · 30fps · h264+aac, 소리는 게임에서 합성한 것만(유료·외부 음원 없음), 객관 점검(`qc.py`: 규격·소리 크기 −16~−12 LUFS·글자 안전 영역·읽는 시간·끝 카드) 통과. 재생은 Chromium `<video>`로 2편(daily_ko, tour_en)만 직접 확인했고 나머지는 같은 규격의 `ffprobe`·`qc.py` 통과로 갈음한다.

| 파일(ko / en) | 길이 | 보여 주는 게임 기능 한 줄 | 쓴 촬영 |
|---|---|---|---|
| `tour_ko/en.mp4` | 13.4 / 13.8초 | 천국·지옥·심해·숲 보드판이 바뀌어도 물리 주사위가 실제로 굴러간다 | 실제 게임(고정 시드) |
| `crane_ko/en.mp4` | 21.8초 | 인형뽑기 기계 조종 → 캡슐 집기 → 캡슐 개봉 → 바로 장착 | 실제 뽑기 화면 + **모의 서버 재현** |
| `custom_ko/en.mp4` | 16.2초 | 같은 한 판을 아홉 가지 보드판·주사위 조합으로 | 실제 게임(고정 시드) |
| `ai_ko/en.mp4` | 17.7초 | AI 대전(어려움): AI가 직접 고정·재굴림하고 점수표가 채워진다 | 실제 게임(고정 시드) |
| `daily_ko/en.mp4` | 13.3초 | 오늘의 요트: 모두 같은 주사위로 하루 한 번, 3라운드 | 실제 클라이언트 + 이 컴퓨터 안의 실제 서버 코드 |
| `stills/<이름>_<ko·en>_cover.png` | 1080×1920 | 표지용 한 장(영상마다 한·영) — GeekNews·Show HN용 정지 이미지 | 위 영상에서 추출 |
| `gif/<이름>_<ko·en>.gif` | 270×480, 5초, 1.1~1.8MB | 영상 앞 5초 반복(게시판·README용) | 위 영상에서 추출 |

첫 1~2초: 큰 글자 한 줄 + 카메라가 주사위·보드로 당겨 들어오는 움직임으로 시작한다. 반복: 끝 카드 뒤 처음 장면과 이어지도록 같은 구도로 닫는다. 글자는 플랫폼 상단 210px·하단 370px 밖에 둔다.

## 2. 문안 초안 (소재별)
공통: 무료, 가입 없이 시작, 링크는 프로필·고정 댓글 한 곳. 수치·순위·보상·확률 같은 말은 쓰지 않는다.

| 영상 | 한국어 첫 줄 · 해시태그 | English first line · hashtags |
|---|---|---|
| tour | "주사위가 진짜 굴러가요. 천국·지옥·심해·숲, 보드판이 바뀌어도요." `#요트다이스 #보드게임 #주사위` | "Dice that really roll — on heaven, hell, deep sea and forest boards." `#yachtdice #dicegame #boardgame` |
| crane | "뽑기를 인형뽑기 기계로. 집게로 캡슐을 집고 열면 바로 장착! (연출 재현 장면)" `#인형뽑기 #캡슐 #요트다이스` | "Item draws on a claw machine — grab a capsule, open it, equip it. (Staged recreation)" `#clawmachine #gacha #yachtdice` |
| custom | "같은 한 판, 다른 세계. 보드판과 주사위를 내 취향대로." `#꾸미기 #요트다이스 #게임` | "Same roll, different world. Customize your board and dice." `#customization #yachtdice #indiegame` |
| ai | "AI와 한 판, '어려움'으로 붙어 봤어요." `#AI대전 #요트다이스 #보드게임` | "Took on the AI on Hard — it holds and rerolls on its own." `#vsAI #yachtdice #dicegame` |
| daily | "오늘의 요트: 모두 같은 주사위로, 하루 한 번." `#오늘의요트 #요트다이스 #데일리게임` | "Daily Yacht: same dice for everyone, one official run a day." `#dailygame #yachtdice #dicegame` |

본문 끝에는 "무료 · 가입 없이 바로"와 영상에 이미 있는 고지(재현 장면·UI는 한국어)를 유지한다. GeekNews는 YouTube 링크를 막으므로 `gif/`·`stills/`를 쓴다(채널 규정 확인은 성장 스레드).

## 3. 사실 확인표 (실제 플레이와 다르거나 과장하지 않는 근거)
| 영상 속 표현 | 근거 | 처리 |
|---|---|---|
| "주사위가 진짜 굴러가요" | 3D 물리 주사위(`src/dice3d/physics*.ts`, cannon-es) 실제 시뮬레이션 | 사실 |
| 천국·지옥·심해·숲·꾸미기 조합 | 운영 상점의 보드판·주사위. 이름·가격·획득 방법은 영상에 넣지 않음(획득 방법이 달라 "누구나 바로 쓴다"로 읽히지 않게) | 게시 전 상점 표기와 대조 |
| 인형뽑기·캡슐 개봉 | 뽑기 화면 기계는 **조종형**이고 결과는 서버가 정한다. 촬영은 시험용 모의 서버로 정해 둔 결과를 재현 → 영상 안 "연출 재현 장면" 라벨 + 끝 카드 "결과는 서버가 정하고…" | 라벨 유지 필수. 확률·희귀도·"뽑힌다" 같은 말 없음 |
| AI 대전 "어려움" | 게임 안 5단계 난이도 중 선택 사실만. 승패·실력 표현 없음 | 사실 |
| 오늘의 요트 "모두 같은 주사위·하루 한 번" | 게임 안 안내 문구와 D-141(같은 주사위·계정당 하루 한 번 공식 기록). 운영 서버 `daily: true` 확인(12-16) | 사실. 촬영은 테스트 계정(끝 카드에 표기) |
| 고정 시드 재현 | tour·custom·ai는 같은 시드로 다시 찍은 장면 → 라벨과 끝 카드 "결과는 판마다 달라요" | 유지 |

## 4. 한계와 OWNER 몫
- **영어판은 게임 화면이 한국어**다(영어 화면은 숨겨진 미리보기 `?lang=en`뿐이고 공개 전). 영어 글자와 끝 카드에 "UI shown in Korean"을 적었다. 영어 화면 촬영본이 필요하면 미리보기로 다시 찍을 수 있다(OWNER 선택: 공개 전 UI를 홍보에 써도 되는지).
- **소리·재미·취향·최종 승인은 OWNER가 직접** 판단한다(에이전트는 소리를 귀로 못 듣는다). 독립 점수 평가는 GROWTH-FIRST에 따라 이번엔 하지 않았다.
- **친구 대전은 만들지 않았다.** 촬영 틀(`step-record.mjs`)이 화면 하나를 한 프레임씩 진행하는 방식이라 두 사용자가 동시에 진행하는 장면을 못 찍는다. 두 화면 촬영 틀을 새로 만들어야 하는 작업이라 다음 후보로 남긴다.
- 오늘의 요트는 3라운드만 보여 준다(12라운드 전체·결과 공유 화면은 없음). 점수는 첫 3라운드에서 가장 높은 칸을 고른 것이며 순위·점수 자랑 말은 하지 않았다.
- 새 비용·계정·외부 요청 없음(로그인은 이 컴퓨터 안의 가짜 인증 서버, 서버는 `wrangler dev --local`).

## 5. 재현
`npx vite --host 127.0.0.1 --port 5173`(촬영 중 저장소 파일 수정 금지: 자동 새로고침이 촬영을 끊는다) →
`node scripts/promo/scenarios.mjs showcase-tall --look heaven|hell|deepsea|forest … --out RAW --dsf 3` (보드판·꾸미기), `ai-challenge-tall --look hell`, `npx tsx scripts/promo/scenarios-crane.mts --out RAW --dsf 2`, `npx tsx scripts/promo/scenarios-daily.mts --out RAW --dsf 2 --rounds 3` →
`python3 scripts/promo/merge-raw.py` (여러 촬영 합치기) → `PROMO_RAW=… python3 scripts/promo/edl/build_{tour,crane,custom,ai,daily}.py /tmp/edl` → `python3 scripts/promo/render.py /tmp/edl/<이름>_ko.json /tmp/edl/<이름>_en.json`(합성음·편집·소리 크기 보정·점검까지 한 번에). 글꼴 Pretendard는 `npm pack pretendard@1.3.9`로 받고 `PROMO_FONT_DIR`을 지정한다.

## 6. 교훈
- 공통 촬영 설정이 `/api/`를 막아 두므로, 서버가 필요한 장면은 그 뒤에 로컬 서버 주소만 다시 여는 경로를 추가해야 한다(`page.route`는 나중에 등록한 것이 우선).
- 정지한 채 기다리는 구간이 긴 촬영은 움직임이 있는 구간만 잘라 잇는다(중복 프레임 점검 통과). 흰 면 위에 얹는 글자는 `dim_above`로 윗면을 어둡게 해야 읽힌다.
- 읽는 시간 점검은 글자 수 ÷ 표시 시간 ≤ 7자/초다. 영어 문구는 한국어보다 길어서 구간을 따로 잡는다.
