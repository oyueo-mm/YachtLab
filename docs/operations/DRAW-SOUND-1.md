# DRAW-SOUND-1: 뽑기 소리를 실제 녹음으로

3D 뽑기 기계(`src/lab/crane/`)의 소리를 합성음에서 CC0 녹음으로 바꾼 기록이다. 결정은 [D-1199](../context/decisions/D-1199.md).

## 무엇이 바뀌었나

| | 전 | 후 |
|---|---|---|
| 재료 | `dsp.ts` 합성음 | CC0 녹음(금속·스위치·동전·플라스틱 부딪힘, 실제 악기) |
| 등급별 등장 | 전자음 계열 | 피아노 → 바이올린 → 현악 → 금관·팀파니 → 오케스트라 |
| 음악과 화면 | 등장과 함께 시작 | 상품이 자리 잡는 순간(상승의 80%)에 화음이 닿도록 앞부분을 건너뛰어 시작 |
| 모두 열기 | 상품마다 등장 음악 | 캡슐 소리는 작게, 음악은 가장 높은 등급 한 번 |
| 캡슐 껍데기 | 무음 | 바닥에 닿을 때 소리 |

파일은 두 개(합 약 660KB)이고 뽑기 화면을 열 때만 받는다. 효과음을 꺼 둔 기기는 받지 않는다. 받지 못하거나 풀지 못하면 이전 합성음(`dsp.ts`)으로 나고, 3초 안에 다 받지 못해도 받을 때까지 합성음으로 난다. 기존 2D 개봉 화면의 소리는 바꾸지 않았다.

- `machine.mp3` 모노 96kbps, sha256 `60452ac842d7c8d3c872af44aca13f246a6679859d753f6de612e5e9f204f002`
- `arrival.mp3` 스테레오 128kbps, sha256 `f8091c6d1e388d296d135578d53ecd0fe95732766563f9cbd8114f3e8367daee`
- `sprite-map.json` 소리별 시작·길이·화음 시점(초). MP3 해독기마다 앞쪽 무음이 달라 파일 맨 앞의 표시음을 찾아 그 뒤로 잰다.

## 출처와 사용 조건 (2026-12-24 확인)

| 재료 | 만든 곳 | 조건 | 받은 경로 |
|---|---|---|---|
| UI Audio, Impact Sounds, RPG Audio, Casino Audio, Interface Sounds | Kenney (kenney.nl) | CC0. 상업 사용 가능, 출처 표시 의무 없음 | npm `game-sound-effects@0.2.5` |
| VSCO 2 Community Edition(피아노·현·금관·타악) | Versilian Studios / Sam Gossner | CC0. 같음 | npm `@minicut/music-samples-1@1.0.0`, `@minicut/music-samples-2@1.0.0` |

- 확인한 곳: <https://kenney.nl/assets/interface-sounds>, <https://kenney.nl/assets/casino-audio>, <https://github.com/sgossner/VSCO-2-CE>, 그리고 VSCO 묶음에 든 LICENSE 파일.
- kenney.nl이 이 환경의 직접 내려받기를 막아 같은 파일을 담은 npm 묶음에서 받았다. 묶음의 코드는 실행하지 않았고 소리 파일만 읽었다. 묶음은 저장소에 넣지 않았다.
- 쓰지 않은 것: 같은 묶음의 Freesound·OpenGameArt 파일(파일별 저작자를 확인할 수 없음), Wyzowl SFX Kit(합성음).

## 다시 만들기

```
python3 -I scripts/crane/build-samples.py <game-sound-effects>/public/sounds <music-samples-1>/package <music-samples-2>/package --out src/lab/crane/sounds
```

numpy, scipy, ffmpeg가 필요하다. 난수 시드는 고정돼 있다.

## 측정 (소리를 사람이 들은 것이 아니다)

에이전트는 소리를 들을 수 없다. 실제 `CraneAudio`와 게임 믹서를 브라우저에서 실시간으로 돌려 출력을 녹음하고, 음량(LUFS)·주파수 분포와 소리 분류 모델(YAMNet)로 비교했다.

| 장면 | 전체 음량 전 → 후 | 400Hz 위(작은 스피커 흉내) 전 → 후 |
|---|---|---|
| 기계 움직임 | -15.3 → -19.7 | -27.4 → -20.3 |
| 일반 | -17.1 → -16.5 | -18.2 → -17.9 |
| 영웅 | -16.6 → -14.7 | -17.6 → -16.3 |
| 신화 | -15.1 → -13.5 | -16.8 → -15.4 |
| 중복 환급 | -15.1 → -17.4 | -15.1 → -17.4 |

- 이전 기계음은 에너지의 72~99%가 200Hz 아래에 있어 휴대전화 스피커에서는 거의 들리지 않을 소리였다.
- 분류 모델은 이전 등장음을 신시사이저·전화벨로, 새 등장음을 음악·피아노·현악으로 읽었다.
- 최고점은 약 -3dBFS로 깨지지 않는다.
- 미측정: 실제 휴대전화 스피커, 48kHz 장치의 녹음, 사람의 청취 평가.
