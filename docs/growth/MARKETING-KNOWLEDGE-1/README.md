# MARKETING-KNOWLEDGE-1 — 전문 마케팅·영상 제작 지식 기반

2026-12-15 · OWNER 요청(메시지 id `cmsg_012b5mPN1bhJJ1JNbsYDmRxe6VYgCT3EB2xDhjvxyye53z`) · 상위: [GROWTH-EXECUTION-1](../GROWTH-EXPERIMENTS-1.md), [PROMO-PACKAGE-1](../PROMO-PACKAGE-1/README.md)

이전 홍보 영상(사운드판·확인 페이지)은 **이전 버전**으로 그대로 두며 게시 승인이 아니다. 이 폴더는 그 영상의 약점(화면을 줄여 빈 공간에 넣음, 상단 자막 띠 반복, 약 19 fps 실시간 녹화)을 바로잡는 **기준·절차·도구**다. 모든 결과는 **게시 전**이다: 외부 게시·계정·유료 홍보·새 비용 없음, 실제 게임 화면만 사용.

## 읽는 순서
| 문서 | 내용 | 언제 |
|---|---|---|
| [01 소스·원칙](01-SOURCES-AND-PRINCIPLES.md) | 12개 필수 자료+추가 자료에서 뽑은 원칙(조건·한계·적용), 읽은 방법의 한계 | 영상 기획 전 |
| [02 전략](02-STRATEGY-STP-JTBD-AARRR.md) | STP·JTBD·AIDA·ABCD·AARRR, 세그먼트·Job·지표 | 브리프 작성 |
| [03 플레이북](03-VIDEO-PLAYBOOK.md) | 17단계 제작 절차, 편집 문법, 구도, 타이포, 사운드, 채널별 방법 | 제작 중 |
| [04 품질표](04-QUALITY-CHECKLIST.md) | 100점 내부 기준(목표 85), 자동 탈락, 기술 점검, 독립 평가 규칙 | 평가·납품 전 |
| [05 브랜드](05-BRAND-STYLE-GUIDE.md) | 이름·색·글꼴·문구·고지 | 모든 소재 |
| [06 레퍼런스](06-REFERENCE-LIBRARY.md) | 실제 재생·측정한 8편의 기록(후보 목록은 인용 금지) | 콘셉트 |
| [07 실험 기록](07-EXPERIMENT-LOG.md) | 성과 마케팅 틀(게시 승인 후에만) | 게시 후 |
| [시제품 평가](PROTOTYPES-2026-12-15.md) | 시제품 3종, 독립 평가, 선택안 | 현재 상태 |

## 도구(`scripts/promo/`)
| 파일 | 역할 |
|---|---|
| `step-record.mjs` | **프레임 고정 촬영** — 실제 게임의 가상 시계를 한 프레임씩 진행해 30 fps JPEG를 찍는다(실시간 녹화의 끊김 없음). 속도 램프(슬로모션), 게임 효과 이벤트(충돌·착지 시각) 기록 |
| `scenarios.mjs` | 촬영 시나리오(`last-die` 마지막 한 개, `last-die-tall` 같은 장면의 세로 전용 구역 촬영, `macro-roll-tall` 지옥 보드 첫 굴림 요트, `macro-roll` 굴림). 시드 고정 재현이며 해당 영상에 그렇게 고지 |
| `edit.py` | 편집 결정 목록(EDL, JSON) → 1080×1920 영상: 카메라 크롭·푸시인, 위계(점수표 흐림/보드 배경), Pretendard 타이포, 끝 카드 |
| `sound.py` | 합성 사운드 설계(충돌 동기·앰비언스·긴장·정적·성취·음악, 외부 음원 없음), 라우드니스 정규화 |
| `qc.py` | 객관 점검: 재생·규격·프레임 간격·중복 프레임·소리 크기·안전 영역·끝 카드 |
| (이전) `cast`·`record-clips`·`compose` | 이전 버전 도구, 보존 |

재현(요약): `npm ci` → `npx vite --port 5173` → `node scripts/promo/scenarios.mjs last-die --out /tmp/raw --dsf 3` → EDL 작성(문서 03) → `python3 scripts/promo/edit.py <edl>` → `python3 scripts/promo/sound.py <edl>` → `python3 scripts/promo/qc.py <mp4> --edl <edl>`. 글꼴: `npm pack pretendard@1.3.9`(OFL)로 받아 `PROMO_FONT_DIR`에 둔다. 영상 파일은 저장소에 넣지 않고 `/mnt/project-files/promo-2/`에 둔다.

## 하네스 연결(미래 에이전트가 같은 기준을 쓰도록)
- `.claude/skills/promo-video-craft/` — 공통 방법(`SKILL.md`·`references/patterns.md`)과 우리 서비스 정보(`references/yachtdicelab.md`)를 나눴다(D-1541). 홍보 영상·마케팅 소재 작업을 시작할 때 이 폴더와 품질표를 먼저 읽게 한다.
- `CONTEXT.md` 문서 지도에 진입점 한 줄.
- 이 변경은 `.claude/`·`CONTEXT.md` 경로를 건드려 high 위험(독립 검증 필요). 권한 확대·규칙 약화·신규 비용은 없다.

## 한계(정직하게)
- 소스는 WebFetch(요약 추출)로 읽은 것이라 원문 전체 학습이 아니다. 필수 12개 중 howtomarketagame.com은 첫 화면만 읽었다([01](01-SOURCES-AND-PRINCIPLES.md)).
- 레퍼런스 분석은 8편(2편 부분)이며 20~30편 목표에 못 미친다. 귀로 듣지 못했고 컷 수는 근사치다.
- **소리의 좋고 나쁨, 재미, 예쁨은 에이전트가 판정하지 못한다.** 최종 승인은 OWNER 몫이다.
- 안전 영역·플랫폼 수치는 제3자 자료(미검증)다.

세로 전용 촬영(3차): `node scripts/promo/scenarios.mjs last-die-tall --out /tmp/rawt --dsf 3`(≈3분) → `PROMO_RAW=/tmp/rawt python3 scripts/promo/edl/build_last_die_tall.py /tmp/edl` → sound.py → edit.py → qc.py. 게임의 태블릿 세로 폭(768 CSS px)에서 보드가 세로로 긴 열(약 398×720)로 놓이는 실제 레이아웃을 구역(clip)만 찍는다. 자세한 내용은 PROTOTYPES-2026-12-15.md §3차.

몽타주(4차): `last-die-tall`+`macro-roll-tall` 촬영 → `python3 scripts/promo/merge-raw.py $PROMO_RAW/montage $PROMO_RAW/macro-roll-tall-hell $PROMO_RAW/last-die-tall-heaven` → `PROMO_RAW=… python3 scripts/promo/edl/build_montage.py /tmp/edl` → sound.py → edit.py → qc.py.

가벼운 실험 클립 5종(YACHTLAB-GROWTH-FIRST): [08-LIGHT-CLIPS-1.md](08-LIGHT-CLIPS-1.md) · `python3 scripts/promo/edl/build_light_clips.py`. 영상은 `/mnt/project-files/promo-2/light/`.
정지 이미지·GIF·게시 문안(OVERNIGHT-1 §5): [09-STILLS-AND-COPY-1.md](09-STILLS-AND-COPY-1.md) · `PROMO_RAW=<촬영 상위 폴더> python3 scripts/promo/cards.py <출력>`. 결과는 `/mnt/project-files/promo-2/cards/`·`gif/`. 꾸미기 쇼케이스(갤러리·A/B 카드·조합 11종 타일): `scenarios.mjs showcase-tall --look …` + `scripts/promo/showcase_cards.py`, 결과 `/mnt/project-files/promo-2/showcase/`.
게임 매력 영상(보드판 투어·인형뽑기·꾸미기·AI 도전·오늘의 요트, 한·영 10편, 12-16): [10-GAMEPLAY-CLIPS-1.md](10-GAMEPLAY-CLIPS-1.md) · 결과 `/mnt/project-files/promo-2/gameplay/`.
