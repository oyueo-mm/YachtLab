# PROMO-HOOKS-1: 첫 문장만 다른 홍보 영상 초안

2026-12-24 제작. 새 3D 배경(심해)과 새 주사위(천사)가 운영에 배포된 뒤 다시 찍은 비교용 초안이다. 초안은 게시하지 않았고, OWNER가 고른 세 편은 아래 "올리는 판"으로 다시 만들었다.

| 파일 | 첫 문장 | 약점 |
|---|---|---|
| `1-bet.mp4` | 지금 22점 받을까? 9% 확률로 50점 노릴까? | 숫자가 셋 |
| `2-odds.mp4` | 주사위 5개를 똑같이! 세 번 안에, 확률 4.6% | 처음 화면은 풀하우스라 문장과 바로 맞지 않음 |
| `3-ai.mp4` | 주사위는 다 운이라고? 그럼 AI를 이겨 봐 | 화면에 AI가 보이지 않음(1인 플레이 장면) |
| `4-one.mp4` | 딱 한 판만 하려던 주사위 게임 | 궁금한 것이 약함 |
| `5-friend.mp4` | 심심할 때 링크 하나 보내면 바로 붙는 게임 | 두 화면이라 판이 작음. 장면과 소리가 달라 1~4번과 첫 문장만의 비교가 아님 |

- 위치: `/mnt/project-files/promo-4/`. 1080×1920, 30fps. 1~4번은 13.85초이고 화면·소리·끝 장면이 같다.
- 5번은 두 사람의 화면을 위아래로 함께 찍었다. 로컬 서버에서 방 만들기, 링크 열기, 시작, 두 사람의 차례까지 실제 온라인 대전 흐름을 그대로 지난다. 기다리는 시간은 영상에서 줄였다. 친구의 보드판과 주사위(벚꽃·루비)는 촬영용으로 서버 메시지에 넣은 모습이다. 두 화면 모두 촬영 도구가 조작했고 실제 이용자가 아니다.
- "가입 없이 바로 입장"은 실제 사이트에서 로그인하지 않은 브라우저 두 개로 방 만들기와 링크 입장까지 확인했다(2026-12-24).
- 확률: 9%는 6 세 개를 남기고 두 번 더 굴리는 (11/36)² = 9.3%, 4.6%는 매번 가장 많은 눈을 남길 때 4.603%. 고정 시드 재현이라 끝 화면에 "재현한 장면이에요. 결과는 판마다 달라요."를 넣었다.
- 첫 문장은 맥락을 모르는 하위 에이전트에게 첫 2초의 정지 화면만 보여 확인했다. 계속 볼 것 같은 순서는 1, 3, 2, 4였다. 이용자 반응이 아니다. 2번과 3번 문장은 그 뒤 다듬었고 다시 묻지 않았다.

## 올리는 판 (2026-12-25)

OWNER가 1·3·5번을 골랐고 보드판과 주사위를 서로 다르게 하자고 했다. 파일과 제목은 `/mnt/project-files/promo-5/`(`upload-list.json`)에 있다.

| 번호 | 보드판·주사위 | 촬영 `--look` |
|---|---|---|
| [1](https://www.youtube.com/shorts/anaJxOdBfRU) | 천국 · 은하 | `heaven+galaxy` |
| [3](https://www.youtube.com/shorts/WS8YDZXXFiQ) | 지옥 · 불씨 | `hell+hell_ember` |
| [5](https://www.youtube.com/shorts/qNwz7x88Ttg) | 심해·천사, 벚꽃·루비 | 초안과 같은 파일 |

조합은 `scenarios.mjs look-still --look 보드+주사위 --dsf 1`로 한 장씩 찍어 골랐다. 촬영은 모두 로컬 빌드에서 했다.

## 다시 만들기

```
npm run build && npx vite preview --host 127.0.0.1 --port 5174
node scripts/promo/scenarios.mjs fullhouse-yacht --look sea-angel --dsf 3 --out RAW --base http://127.0.0.1:5174/YachtLab/
python3 scripts/promo/hooks.py RAW/fullhouse-yacht-sea-angel OUT --sounds <game-sound-effects>/public/sounds --vsco <music-samples-2>/package
python3 scripts/promo/qc.py OUT/bet.mp4
# 5번: 로컬 Worker(tests/helpers/wrangler.ts의 startLocalWorker, 포트 8799, ALLOWED_ORIGINS=http://127.0.0.1:5174)를 켠 뒤
node scripts/promo/duo-record.mjs --out RAW --base http://127.0.0.1:5174/YachtLab/
python3 scripts/promo/duo.py RAW/duo OUT --sounds <game-sound-effects>/public/sounds --vsco <music-samples-2>/package
```

- 촬영 컨테이너에는 GPU가 없어 게임이 옛 주사위와 가벼운 배경을 고른다. `asGpu`는 그래픽 장치 이름만 바꿔 GPU 기기와 같은 그림을 그리게 한다. 효과 품질은 "높음"이다. 휴대전화의 기본값(자동)은 더 가벼운 배경일 수 있다.
- 소리: Kenney와 VSCO 2 CE의 CC0 녹음, 저장소의 뽑기 등장 음악. 합성음은 없다. 출처는 [DRAW-SOUND-1](../operations/DRAW-SOUND-1.md). 에이전트는 소리를 듣지 못했고 음량과 최고점만 쟀다.
