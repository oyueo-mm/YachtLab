# CELESTIAL-INFERNAL-3 — 천국·지옥 정식 상품화

OWNER 12-14: 보드판 2종(천국·지옥, 2차 A안)과 주사위 2종("천상의 날개"=대리석 날개 외형, "심연의 업화"=심연의 불씨 외형), 총 4개. 신화, 상시 판매, 컬렉션 2개와 교차 시너지. 성광·흑요석 봉인은 연구실에만. 결정 D-1424·D-1425.

## 구성
| 항목 | id | 비고 |
|---|---|---|
| 보드판 | `board.heaven`, `board.hell` | WebGL2 장면(celestial2, 변형 0=A), 롤아웃 묶음 7 |
| 주사위 | `dice.heaven_wing`, `dice.hell_ember` | 무늬 celestial·infernal, Lv.2 빛, Lv.3 shimmer/pulse |
| 컬렉션 | `heaven`, `hell` | 같은 컬렉션 시너지 + 교차 시너지(`crossSynergyOf`) |

가격·강화·환급은 기존 신화표 그대로(주사위 11,000/730, 보드판 9,900/657). 카탈로그 rev 12이므로 이전 Worker는 판매하지 않는다(Pages 먼저 나가도 안전).

## 통합 경로
- 상점·인벤토리·뽑기·결과 카드·오늘의 요트·전체 화면: 기존 `itemById`/`BoardFx`/`SynergyFx` 경로 그대로. 별도 분기 없음.
- 썸네일·폴백 바닥: `NEXT_BOARD_SCENES`에 들어가므로 빌드 시점 정지 그림(D-1430)이 자동으로 만들어진다.
- Canvas2D 폴백: 정지 그림 바닥 + `celestial-overlay.ts`(비둘기·깃털·불씨·날개 그림자, Lv.3 착지 반응). WebGL2·소프트웨어 렌더러·셰이더 오류·컨텍스트 소실 모두 이 경로.
- 주사위 소속: `SynergyFx`가 장착 주사위 id로 `board-affinity`를 설정 → 장면 `uAff`, Canvas2D 층이 읽는다.
- 연구실: 1차 시제품은 `.v1`, B 시안과 성광·흑요석 봉인 주사위는 연구실에 유지.

## 호환성(시험으로 고정)
- 기존 상품 id·등급·가격 불변, 이전 뽑기 가능 항목은 모두 같은 등급으로 남는다(`tests/celestial-infernal-3.test.ts`).
- 확률표 버전 `odds1-0bd5ba45`→`odds1-42b4c6f5`; 이전 표는 `pool6`로 인식(`tests/gacha-pool-3.test.ts`).
- 신화 풀 5→9: 한 상품 확률 0.077%/5 → 0.077%/9. 족보·등급 확률·250코인·환급 불변.

## 측정(에뮬레이션: 헤드리스 Chromium + SwiftShader, 실기기 아님)
- 번들: 장면 청크(lazy) 330→405 KB(gzip +23 KB, 두 장면의 셰이더 문자열), Canvas2D 층 16 KB(gzip 6 KB, 별도 lazy). 연구실 청크는 164→72 KB로 줄었다.
- `scripts/measure-board-fx-perf.mjs`(Canvas2D 폴백 경로, 데스크톱, 시험 1회·굴림 4회): 천국·지옥 주사위+보드판 Lv.3와 교차 2조합은 굴림 중 평균 프레임 16.6~17.0ms, 33ms 초과 0~2/230~275 프레임, 유휴 CPU 약 10%. 비교한 수묵·실버 Lv.3는 17.4~18.4ms. 실제 WebGL2 경로와 모바일 GPU는 **미측정**(SwiftShader에서는 WebGL2 보드판이 기본으로 꺼진다).
