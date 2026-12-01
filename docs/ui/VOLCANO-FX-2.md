# VOLCANO-FX-2 (신화 화산 보드)
- Lv.1: 현무암 + 구운 균열 타일(`--grain-lava-crack/rock`) + CSS 불씨·호흡.
- Lv.2: 위를 유지. 균열 발광 호흡(CSS opacity), 떠다니는 용암 구슬·불씨·재(캔버스), 굴림·충돌 시 닿은 균열만 발광(`Volcano.heatLayer`: 반해상도 오프스크린에 열을 그리고 같은 균열 타일을 destination-in).
- Lv.3: 위 전부 + 충돌 균열 확산·백열·냉각, 족보별 분화(강/풀하우스/보너스/요트/승리).
- 상점 미리보기(FxPreview)와 경기는 같은 BoardFx. 동작 줄이기는 정적 발광만.
- 측정: `scripts/measure-board-fx-perf.mjs --only volcano-board-lv1..3,storm-board-lv3,...` (에뮬레이션, 실기기 미측정). 스크린샷: 프로젝트 파일 volcano-fx-2/.
