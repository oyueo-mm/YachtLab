# BRAND-2 — YachtDiceLab(요트다이스랩)과 yachtdicelab.app 확인 (조사·방향)

상태: 조사 완료, 구매·출원·화면 이름 변경 없음(2026-11-30). OWNER 결정(2026-11-30 23:43Z): 신규 브랜드 방향은 **YachtDiceLab(요트다이스랩)**, 도메인 후보 **yachtdicelab.app**, 선박·항해 중심 시각 정체성은 제거하고 주사위 중심으로 바꾼다. **선행상표 검색과 도메인 구매가 끝나기 전까지 실제 도메인 이전과 브랜드 공개 변경은 보류**한다. 이전 방향(YachtLab·yachtlab.app, [BRAND-1](./BRAND-1.md))은 이 결정이 대체한다. 호스팅 이전 설계는 [DOMAIN-INFRA-1](./DOMAIN-INFRA-1.md)을 그대로 쓰되 도메인만 바꿔 읽는다. 결정 기록은 D-550.

## 요약

- **yachtdicelab.app은 지금 구매 가능해 보인다.** 2026-11-30 구글 레지스트리 RDAP가 "not found"를 돌려줬고 DNS·웹 응답이 없다. .com·.net·.dev·.games·.kr·.gg도 같은 조회에서 미등록으로 나왔다(.io·.co는 조회 결과 불명).
- **사용 이력은 확인하지 못했다.** 웹 아카이브 조회는 동작을 확인했지만(example.com은 기록이 나옴) yachtdicelab.app은 기록이 없다. 즉 아카이브에 수집된 이력이 없다는 뜻이며, 과거에 쓰인 적이 없다는 보증은 아니다.
- **선행상표는 공개 웹 범위에서 YachtDiceLab과 같은 표장을 찾지 못했다.** 한국 특허정보검색서비스(KIPRIS)는 이 환경에서 조회할 수 없어 **한국 선행상표 조사는 끝나지 않았다.** 아래 검색어로 OWNER가 직접 확인한다.
- **식별력 주의(Claude 판단, 법률 확정 아님)**: "Yacht Dice"는 이 게임 종류를 가리키는 이름에 가깝다. 구성 요소 중 독자적인 부분은 "Lab"과 결합 형태라 등록은 가능할 수 있어도 보호 범위가 좁을 수 있다. 출원 때 특허청이 식별력 부족으로 거절하거나 일부 부분의 독점을 인정하지 않을 위험이 있고, 이는 전문가 확인 항목이다.

## 도메인 (RDAP·WHOIS, 2026-11-30, 일회성 읽기 전용 GitHub Actions)

| 도메인 | 결과 |
|---|---|
| yachtdicelab.app | 미등록(RDAP 404), NS·A·MX 없음, HTTPS 응답 없음 |
| yachtdicelab.com · .net · .dev · .games | 미등록(RDAP 404) |
| yachtdicelab.kr · .gg | 미등록(WHOIS) |
| yachtdicelab.io · .co | 조회 불명 |
| yachtdice-lab.app · yachtdicelabs.app · dicelab.app · yachtdice.app | 미등록(RDAP 404) |
| yachtdice.com | 등록됨(2026-11-03 신규 등록) |

가격(Cloudflare Registrar, 제3자 집계 2026-11-29 기준): .app 첫해 약 $8.20, 갱신 약 $14.20. 구매 화면 가격이 우선이며 프리미엄 가격이면 구매하지 않는다. 도메인 이름이 길어도 .app 기본 가격은 같다. 방어용으로 .com을 함께 사면 약 $10.44/년이 더 든다(선택).

## 선행상표 (공개 자료 기준, 법률 확정 아님)

| 표장 | 곳 | 상태·내용 |
|---|---|---|
| YACHT DICE | 미국 | 일련번호 78692292. 2005년 출원, 2009-11-02 사용 서류 미제출로 포기(dead). 제28류(보드게임·카드 등). 제3자 집계 페이지 기준 |
| YACHT DICE BLITZ | 미국 | 일련번호 98631000, 2024년대 출원으로 보이는 번호. 상세 페이지를 읽지 못해 **상태·류 미확인** |
| (요트 그림만) | 미국 | 일련번호 88131472, 2019 등록, 제9류·제41류 게임 소프트웨어. 문자 없는 도형 표장. 소유자 미확인 |
| YachtDiceLab · 요트다이스랩 · Yacht Dice Lab | 공개 웹 검색 | 같은 표장 없음 |
| 한국(KIPRIS) | 한국 | **미조회** |

요트 도형 상표(제9·41류)가 존재하므로, 선박 그림 로고를 쓰지 않는 이번 방향 전환은 상표 충돌 위험을 줄이는 쪽이다.

## OWNER가 구매·출원 때 할 조작

1. (무료, 출원 전) KIPRIS(kipris.or.kr) → 상표 검색에서 아래 검색어를 **제9류, 제41류, 유사군 포함**으로 검색하고, 같은 표장·유사 표장의 지정상품과 상태(등록·출원·거절·소멸)를 본다. 결과를 전달해 주면 Claude가 출원 문안을 준비한다.
   - `YachtDiceLab`, `Yacht Dice Lab`, `요트다이스랩`, `요트 다이스 랩`
   - `요트다이스`, `Yacht Dice`, `YACHTDICE` (식별력과 충돌 확인용)
   - `DiceLab`, `다이스랩` (결합 표장의 일부가 이미 쓰이는지 확인)
2. (약 $8.20) Cloudflare 대시보드 → Domain Registration → Register Domains에서 `yachtdicelab.app` 검색. 가격 확인(프리미엄 아님), 자동 갱신·WHOIS 비공개(기본)·DNSSEC 켜기. Worker와 같은 계정을 쓴다.
3. (약 50만 원 내외) 특허로(patent.go.kr) 전자출원: 표장 `YachtDiceLab`, 제41류 먼저, 제9류는 앱 출시 준비 때 추가. 비용은 [DOMAIN-TRADEMARK-PREP](./DOMAIN-TRADEMARK-PREP.md) 참고. 식별력은 변리사 상담을 권한다.
4. 구매·출원 명의·주소 등 개인정보는 공개 저장소에 올리지 않는다.

## 주사위 중심 시각 정체성 (방향, 구현은 보류)

현재 식별 요소는 `public/icons/online-yacht.svg`(돛 두 장, 돛의 눈 세 개, 선체, 항적 선)와 `online-yacht-wordmark.svg`, 앱 아이콘(`app-192/512/maskable`, `apple-touch-icon`, `favicon-48`), 공유 이미지 `share.jpg`다. 새 방향은 다음과 같다.

| 항목 | 방향 |
|---|---|
| 핵심 이미지 | 주사위(정육면체와 눈). 돛·선체·항적·닻·파도·키 등 선박·항해 도상은 쓰지 않는다 |
| 이름 표기 | 영문 YachtDiceLab(대문자 Y·D·L 카멜케이스), 한글 요트다이스랩. 한글 표기에서 "요트"는 게임 이름(규칙)을 가리키며 이미지로 연결하지 않는다 |
| 색 | 기존 어두운 바탕과 붉은 강조(#251c1c, #ff675b, #fff7ee)를 유지해 사용자의 시각 연속성을 지킨다 |
| 앱 아이콘 | 단순한 큰 주사위 한 개 + 눈. 작은 크기(48px)에서도 눈이 읽히게 한다. 사진·세부 장식 없음 |
| 로고 | 주사위 아이콘 + 워드마크. Lab 느낌은 눈 배치나 작은 확률 기호 같은 절제된 요소로 표현하고 플라스크 같은 일반 연구 아이콘은 쓰지 않는다 |
| 분위기 | 게임스럽고 정확함. 기존 AI·게임 리뷰 정체성(Lab)과 맞춘다 |
| 기존 꾸미기 | 상점의 주사위·보드 상품 이름은 브랜드 이름과 별개라 바꾸지 않는다 |

## 변경 범위 목록 (실행 보류, 상표 검색·구매 완료 후 한 번에)

| 영역 | 파일·위치 |
|---|---|
| 화면 이름·워드마크 | `src/shell/Chrome.tsx`, `src/shell/Profile.tsx`, `src/ui/BrandLoading.tsx`, `public/icons/online-yacht*.svg` |
| 아이콘·공유 이미지 | `public/icons/app-*.png`, `favicon-48.png`, `apple-touch-icon.png`, `share.jpg`, `public/manifest.webmanifest` |
| 주소·메타 | `SITE`·`HOST`(`scripts/seo/seo-lib.mjs`), `SHARE_URL`(`src/ui/ShareResult.tsx`), `DAILY_SHARE_URL`(`src/daily/DailyShare.tsx`), canonical·og:url(`index.html`), 안내 페이지 11쪽, `sitemap.xml` |
| 서버 설정 | `ALLOWED_ORIGINS`, `APP_URL`, Google 로그인 콜백, 사용자 도메인 — 수동 Worker 배포 1회([DOMAIN-INFRA-1](./DOMAIN-INFRA-1.md) §7) |
| 문서 | 처리방침 초안의 서비스 이름, CONTEXT·STATUS의 브랜드 표기 |

보류 중에는 화면에 보이는 이름(Online Yacht), 공개 주소(oyueo-mm.github.io/YachtLab), 로고를 바꾸지 않는다.

## 한계

- 상표 선행 조사와 식별력 판단은 완결되지 않았고 법률 확정이 아니다. 등록 가능하다고 보고하지 않는다.
- KIPRIS, 특허로, 한국 상표 공보는 이 환경에서 조회하지 못했다. YACHT DICE BLITZ 상세는 읽지 못했다.
- 가격은 제3자 집계다.
