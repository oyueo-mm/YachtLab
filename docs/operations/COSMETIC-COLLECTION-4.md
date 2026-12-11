# COSMETIC-COLLECTION-4 · 황금·네온·실버·브론즈 컬렉션 (카탈로그 10판)

OWNER UX-NEXT/GACHA-NEXT/BOARD-NEXT/COLLECTION-NEXT §4(2026-12-11). 기존 황금·네온 상품을 컬렉션으로 묶고, 각 테마에 전설 주사위·보드판을 하나씩 더한다. 가격·강화 비용은 등급 표 그대로(경제 불변), 판매 전용(`drawExcluded`, 뽑기 풀 확률표 불변). 결정 D-1285.

| 컬렉션 | 주사위 | 보드판 | 기타 | 시너지 |
|---|---|---|---|---|
| 황금 `gold` | `dice.gold`(기존), **`dice.gold_ruby` 황금 루비** | `board.gold_table`(기존), **`board.gold_vault` 황금 보물창고** | `profile.golden_die` | 굴러간 길에 금가루, 멈춘 주사위 사이 금사슬, 금화 파편 |
| 네온 `neon` | `dice.neon_pink`·`neon_green`(기존), **`dice.neon_cyan` 네온 사이언** | `board.neon`(기존), **`board.neon_grid` 네온 시티** | `bubble.neon` | 굴러간 길이 네온관처럼 켜지고, 멈춘 주사위 사이 분홍·청록 네온선 |
| 실버 `silver` | `dice.silver`(기존) | **`board.silver_plate` 실버 플레이트**(에픽) | | 굴러간 길이 거울 줄무늬로 번뜩이고, 멈춘 주사위 사이 은빛 철사와 훑는 빛 |
| 브론즈 `bronze` | `dice.bronze`(기존) | **`board.bronze_plate` 브론즈 플레이트**(에픽) | | 굴러간 길에 구리빛 자국과 녹청, 멈춘 주사위 사이 리벳 띠와 불똥 |

(OWNER UX-AUDIT-1 §1 추가 요청: 실버·브론즈 보드판 추가, 황금·네온·실버·브론즈 4종 컬렉션, 재질별 고유 시너지.)

## 새 보드판의 같은 세계 규칙 (Lv.1 정지 → Lv.2 움직임 → Lv.3 반응)
- **황금 보물창고**: 육각으로 쌓인 금화 더미와 보석. Lv.1 램프 아래 정지 / Lv.2 같은 더미 위로 램프 빛 띠가 지나가고 금화가 차례로 반짝이며 금가루가 떠올라요 / Lv.3 부딪힌 자리 금화가 튀어 올랐다 떨어지고 고리가 번지며, 족보를 만들면 금화가 쏟아져요.
- **실버 플레이트**: 거울처럼 닦인 은판과 마름모 트레드. Lv.1 정지 / Lv.2 차갑고 넓은 빛 띠가 빠르게 지나가며 마름모가 번뜩임 / Lv.3 부딪힌 자리에서 얇은 거울 고리가 겹겹이 퍼지고 판이 눌렸다 올라옴.
- **브론즈 플레이트**: 망치 자국, 리벳, 이음매의 녹청. Lv.1 정지 / Lv.2 따뜻한 빛이 천천히 지나며 자국마다 반짝임 / Lv.3 묵직하게 패이고 주황 불똥, 고리 하나가 퍼짐.
- **네온 시티**: 8×6 블록과 도로의 밤 도시. Lv.1 정지한 도시 / Lv.2 도로 위 빛의 차, 깜빡이는 간판, 스캔선 / Lv.3 부딪힌 자리에서 빛이 길을 따라(마름모) 번지며 지나는 블록이 켜지고, 족보는 도시 전체를 밝혀요.

## 구현 위치
- 카탈로그·컬렉션: `src/economy/live/content-items.ts`(`COLLECTION4_*`), `catalog.ts`(`CATALOG_REV=10`), `collections.ts`, 시너지 `src/play/board-synergy.ts`(`gold`·`neon`).
- Canvas2D(대체 장면·바닥 비트맵): `src/play/board-art/vault.ts`, `grid.ts`, `metal.ts`(실버·브론즈)(+`bake.ts`, `board-scene.ts`). CSS `bd-goldvault`·`bd-neongrid`(`items-content.css`).
- WebGL2: `src/play/nextgfx/scenes/vault.ts`, `grid.ts`, 롤아웃 `next-board-rollout.ts` BUNDLE6.
- 주사위 효과 `dice-fx.ts`, 문구 `fx-texts.ts`·`labtext.ts`, 소리 표면 `sound.ts`.
- 시험: `tests/collections.test.ts`(10판), `tests/nextgfx-isolation.test.ts`(장면 목록), 측정 시나리오 `scripts/measure-board-fx-perf.mjs`.

## 성능·검증
화면 조작·점수·주사위 결과·경제에는 영향이 없는 표현 전용이다. 복합 장착 성능(COSMETIC-PERF-POLICY)은 `measure-board-fx-perf.mjs`의 `goldvault-*`·`neongrid-*` 시나리오로 측정하며 에뮬레이션 수치와 실기기는 따로 적는다(실기기 미측정 → OWNER 점검표).
