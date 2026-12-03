# GACHA-FUN-2 참여형 뽑기 시제품 (보존용)

OWNER가 체험하고 B안(직접 던지기)을 채택했다. **운영에는 B안만 적용**되어 있고(`src/dice3d/hand-throw.ts`, `PhysicalDice` hand 모드),
A안(컵에 모아 던지기)·C안(자동 컵)은 운영에 적용하지 않고 이 시제품으로 남긴다. 나중에 다시 평가할 수 있다.

- `index.html` + `app.js`: 세 방식(A·B·C)을 한 화면에서 비교하는 시제품. 서버·경제와 무관한 가짜 결과를 쓴다.
- `lib-entry.js`: three.js + cannon-es를 번들하는 진입점. 번들 `lib.js`(약 600 KB)는 저장소에 넣지 않는다.
  `npx esbuild lib-entry.js --bundle --format=iife --minify --outfile=lib.js` 로 만들어 `index.html` 옆에 두면 열린다.
- `proposal-gacha.html`: GACHA-FUN-1 단계의 연출 시안(A 조율·B 던지기 샘플·C 10연차) 페이지.
- 구조 요약: 조작 중에는 가벼운 라이브 월드, 놓는 순간 그 스냅샷으로 오프라인 시뮬레이션 → 프레임 재생, 서버 결과는
  잡는 순간 요청해 놓는 방식. 결과 눈은 사후 relabel(큐브 대칭)로 맞춘다. 운영 코드는 같은 원리를 기존 `physics.ts`
  사전 계산 엔진(워커)에 `SimInput.launch`로 연결했다.
