# PROMO-INTRO-1: "온라인 요트다이스 만들었어요" 홍보 영상

2026-12-25 제작. OWNER 요청(12-25 21:15 KST): "온라인 요트다이스 만들었어요 같은 느낌으로 하나". 만든 사람이 처음 보는 사람에게 말하는 말투로 게임을 한 바퀴 보여 준다. OWNER 승인 뒤 [공식 유튜브에 공개](https://www.youtube.com/shorts/IRzwmkhEgKw)했다(12-26 02:35 KST 무렵).

| 박자 | 화면 | 문장 |
|---|---|---|
| 1~4 | 초원 보드판에서 주사위가 구르는 중 | 온라인 요트다이스 만들었어요 |
| 5~7 | 첫 화면에서 1인 플레이 누르기 | 가입도 설치도 없이 바로 시작돼요 |
| 8~12 | 6 세 개를 남기고 다시 굴림 | 주사위 다섯 개를 세 번까지 굴리는 게임 |
| 13~17 | 초대 링크 복사, 친구가 입장 | 친구는 링크 하나로 부르면 돼요 |
| 18~22 | 두 사람 화면에서 함께 굴러가는 주사위 | 번갈아 굴리면서 실시간으로 겨뤄요 |
| 23~28 | 마지막 굴림. 박자마다 보드판과 주사위만 바뀜 | 보드판이랑 주사위도 잔뜩 만들었어요 |
| 29~ | 요트, 이어서 끝 화면 | 한 판 해 보고 어땠는지 알려 주세요 |

- 같은 시드(4688)로 보드판마다 찍으면 주사위의 움직임이 프레임까지 같다. 그래서 굴러가는 도중에 보드판을 바꿔도 주사위가 튀지 않는다. 조합 7종은 `scripts/promo/intro.py`의 `LOOKS`.
- 촬영은 모두 로컬 빌드와 로컬 Worker에서 했다. 친구 화면도 촬영 도구가 조작했고 실제 이용자가 아니다. 꾸미기는 촬영용으로 적용한 모습이다.

## 소리

OWNER가 외부 음원을 써도 된다고 했다(12-25 21:16 KST, cmsg_012b5mPN1bhJJ1JNbsYDmRxeA2WhZwEu8MApyLMfryXLEN).

- 배경음악: Kevin MacLeod "Happy Alley". CC BY 4.0이라 출처를 적으면 유튜브에서 쓸 수 있고 수익 창출도 된다([FAQ](https://incompetech.com/music/royalty-free/faq.html), 2026-12-25 확인). **영상 설명에 아래 문구를 반드시 넣는다.**
  > "Happy Alley" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0 License http://creativecommons.org/licenses/by/4.0/
- 5.89초(밴드가 들어오는 첫 박)부터 쓰고 빠르기는 111.5 BPM으로 쟀다. 올린 지 약 3분 뒤 스튜디오에 저작권 주장은 없었다. 나중에 붙을 수는 있다.
- 효과음: Kenney의 CC0 녹음(DRAW-SOUND-1과 같은 묶음). 합성음은 없다. 에이전트는 소리를 듣지 못했고 음량과 박자만 쟀다.

## 다시 만들기

```
npm run build && npx vite preview --host 127.0.0.1 --port 5174      # 로컬 Worker(포트 8799, 촬영이 느려 차례 시간이 넘어가지 않게 TURN_TIMEOUT_MS=0)도 켠다. PROMO-HOOKS-1 참고
B="--base http://127.0.0.1:5174/YachtLab/ --out RAW"
node scripts/promo/scenarios.mjs fullhouse-yacht --look meadow+ruby --dsf 3 $B
node scripts/promo/scenarios.mjs fullhouse-yacht --look ice+marble_white --marks roll3 --dsf 3 $B     # 나머지 보드판도 같게, 마지막 판은 --marks roll3,yacht,record
node scripts/promo/scenarios.mjs home-tap --dsf 2.7 $B
node scripts/promo/duo-record.mjs --turns 1 --board1 board.forest --dice1 dice.wood_oak --board2 board.zen_garden --dice2 dice.ink_hanji $B
python3 scripts/promo/intro.py RAW OUT.mp4 --sounds <game-sound-effects>/public/sounds --music happy-alley.mp3 --music-at 5.89
python3 scripts/promo/qc.py OUT.mp4
```
