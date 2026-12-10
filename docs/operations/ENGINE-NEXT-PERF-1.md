# ENGINE-NEXT-PERF-1 — 차세대 보드판 진입·전환 성능 (D-1260)

원인(코드 조사): 진입·재진입·레벨 변경·품질 변경마다 WebGL2 컨텍스트를 새로 만들고(해제 때 `loseContext`), 장면의 셰이더를 처음부터 동기 컴파일·링크하고(`compileShader`→상태 즉시 조회), 그 작업이 화면을 그리는 프레임과 같은 태스크에서 돌았다. 실기기 GPU에서는 셰이더 컴파일이 이 비용의 대부분이다(여기서는 측정 불가).

## 구현
| 항목 | 위치 |
|---|---|
| 컨텍스트 풀(최대 2, 180초, 1×1 보관, GPU 객체 청소) | `src/play/nextgfx/core.ts` |
| 프로그램 공유(컨텍스트별, 24개 상한)·지연 링크 확인·`KHR_parallel_shader_compile` 대기 | `src/play/nextgfx/gl.ts` |
| 품질 단계 제자리 변경(`NextGfx.setQuality`) | `core.ts`, `next-board-mount.ts` |
| 유휴 프리워밍(장착한 보드판 하나) | `next-board-prewarm.ts`, `own-look.ts` |
| 화면 프레임 뒤로 마운트 지연 | `BoardFxLayer.tsx` |
| 계측 `window.__yachtlabNextPerf`(컨텍스트·재사용·프로그램 빌드/적중·누수·마운트 시간) | `gl.ts`(`perf`), `next-board-mount.ts` |

## 측정 방법
`npm run build` 후 `npx vite preview --outDir <빌드>`, `node scripts/perf/next-board-perf.mjs --url <주소> --boards board.deep_sea,board.sakura,board.volcano --entries 4`. 진입: 홈→`#solo` 해시 이동. 항목: UI 표시·첫 GL 프레임·조작 가능, 셰이더 호출 블로킹 시간, 프레임 p95/p99, Long Task, 새 컨텍스트 수, JS 힙, 살아 있는 GL 객체. 환경은 SwiftShader(소프트웨어)이므로 프레임·Long Task는 GPU 값이 아니다. 실기기 셰이더 컴파일·p95/p99는 **미측정**.

## 결과(SwiftShader, 760×620, 효과 품질 mid, 진입 4회, 변경 전/후)
- 보드판 새 WebGL 컨텍스트: 진입마다 1 → 첫 진입 후 0(재진입·품질 변경 모두 재사용).
- 셰이더 호출 블로킹(compile/link/상태/use 합): 재진입 평균 deep 4.0→0.7 ms, sakura 8.7→1.7 ms, volcano 3.5→1.0 ms. 첫 진입은 프리워밍 덕에 deep 15→7, sakura 12→11, volcano 11→4 ms(소프트웨어 컴파일은 원래 빨라 실기기보다 차이가 작다).
- 컨텍스트 재사용 마운트의 장면 초기화 약 0.2~1 ms, 첫 GL 프레임까지(마운트 후) 10~20 ms.
- 반복 진입 GPU 객체: 풀 도입 직후 텍스처가 진입마다 +1(장면의 art 텍스처 미삭제)로 새는 것을 발견 → 마운트 종료 때 청소(`perf.leaked`), 이후 살아 있는 객체 수는 진입 4회 동안 일정(VAO 1·프로그램 4·텍스처 0). 힙 증가는 변경 전과 같은 수준(≈+0.3 MB/진입, 이 PR과 무관).
- 클릭→UI 표시·프레임 p95/p99·Long Task는 변경 전후 차이가 측정 잡음 안(소프트웨어 래스터가 지배).
