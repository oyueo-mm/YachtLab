# 아트 팩 규격 v1 (`yachtlab-art-pack/1`)

ART-RESET-1 · 결정 D-1310 · 구현: `src/play/nextgfx/artpack/` (규격·장면), `src/lab/nextgfx/` (불러오기·연구실) · 시험: `tests/art-pack-manifest.test.ts`, `tests/ui/nextgfx-lab.spec.ts`(아트 팩 연구실 묶음)

아트 팩은 **완성된 그림 묶음 + `manifest.json`**이다. 엔진은 그림을 새로 그리지 않고, 놓고·빛을 받게 하고·움직이고·주사위에 반응시킨다. 모든 항목이 모든 테마에 필요하지 않다 — `base`만 있어도 팩이다.

## 1. 폴더와 파일 이름

```
<theme>/<pack>/
  manifest.json            (없어도 됨: 아래 §6 이름 규칙으로 자동 조립)
  base.png                 필수. 기본 배경
  depth.png                선택. 흑백, 밝을수록 높음
  roughness.png            선택. 흑백, 밝을수록 거침(반사 약함)
  emissive.png             선택. 흑백 마스크, 흰색 = 빛나는 부분
  interact.png             선택. 흑백 마스크, 흰색 = 주사위에 반응하는 영역
  normal.png               선택. 노멀 맵(OpenGL 방식: 초록 = 위쪽)
  material.png             선택. 이어 붙는(타일) 재질 무늬
  sprite-*.png             선택. 투명 PNG 오브젝트
  particle-*.png           선택. 투명 PNG 입자
  overlay-*.png            선택. 안개·빛줄기·비네트 등 전체 화면 겹침
```
- 형식: `.png`(권장), `.webp`, `.jpg`. 투명이 필요한 그림(오브젝트·입자·오버레이)은 PNG 또는 WebP.
- `theme`: `deep_sea` · `sakura` · `marble`(연구실 대표 3종). 확장 시 보드판 id 뒤쪽 이름을 쓴다.
- 저장소에 올리는 위치: `art-packs/<theme>/<pack>/`(현재 비어 있음). OWNER가 고른 팩, 또는 아트 제작 파이프라인이 만든 **후보**(후보당 8MB·테마당 40MB 이하, D-1330, [ART-PIPELINE-1](ART-PIPELINE-1.md))만 둘 수 있다. 연구실의 "에셋 폴더 불러오기"는 저장소에 올리지 않고 브라우저 안에서만 읽는다.

## 2. 해상도·크기

| 그림 | 권장 | 상한(자동 축소) | 비고 |
|---|---|---|---|
| `base` | 2048×1280 (16:10) 또는 1600×1000 | 한 변 2048 | 화면 비율에 따라 **cover 방식으로 잘린다**: 중요한 것은 가운데 80%(안전 영역) 안에 |
| 맵(깊이·거칠기·발광·상호작용) | base의 1/2 (1024×640) | 합쳐서 한 변 1024로 축소 | 흑백. 서로 같은 비율 |
| `normal`, `material` | 1024×640 / 512×512 | 한 변 2048 | `material`은 가로세로 이어 붙는 무늬 |
| 오브젝트 | 필요한 크기만(예: 256~512px) | 한 변 2048 | 가장자리 투명 여백 2px 이상 |
| 입자 | 64~128px | 한 변 2048 | |
| 오버레이 | 512×320 이상 | 한 변 2048 | 이어 붙일 거면 `tile: true`와 이어 붙는 그림 |

텍스처 메모리는 파일 크기가 아니라 **풀린 크기 × 4바이트 × 약 1.34(밉맵)**이다. 연구실이 합계를 보여 주며 **제안 상한은 화면에 올린 팩 합계 48MB**(실기기 미측정, 제안값).

## 3. 좌표와 단위(아트 공간)

`manifest`의 위치는 base 그림 기준 **0~1, 원점 왼쪽 위, y는 아래로 증가**(그림을 보는 방식 그대로). `w`는 base 너비에 대한 비율. 화면 비율이 base와 다르면 그림이 cover로 잘리고 오브젝트도 같은 방식으로 따라 잘린다. 거리·반경·밀림 값은 **트레이 높이 = 1** 단위.

## 4. manifest.json

```jsonc
{
  "format": "yachtlab-art-pack/1",          // 필수
  "id": "deep_sea.coral-v1",                  // 필수, 팩 고유 이름
  "theme": "deep_sea",                         // 필수
  "name": "심해 산호 시안 1",                  // 필수
  "license": "ChatGPT 이미지 생성, 2026-12-12, 약관상 상업 이용 가능 확인",  // 필수(출처·이용 조건). 비면 오류
  "credit": "OWNER 선택본 #3",                 // 권장
  "aspect": 1.6,                               // 선택: base 가로/세로. 실제와 다르면 경고
  "images": { "base": "base.png", "depth": "depth.png", "coral": "sprite-coral.png" },  // 키 → 파일
  "base": "base",                              // images의 키
  "maps": { "depth": "depth", "roughness": "rough", "emissive": "emissive", "interact": "interact", "normal": "normal", "flow": "flow", "interactDefault": 0 },
  "material": { "image": "mat", "scale": 4, "strength": 0.4 },
  "lighting": {
    "strength": 0.5,                            // 0 = 그림 그대로, 1 = 맵 기반 조명 최대
    "ambient": 0.55, "specular": 0.25, "emissive": 1,
    "key": { "angle": 135, "height": 0.8, "intensity": 0.45, "color": [1, 0.97, 0.9], "drift": 0.2 },
    "points": [{ "x": 0.5, "y": 0.35, "radius": 0.5, "color": [1, 0.9, 0.7], "intensity": 0.4, "flicker": 0.2 }]
  },
  "sprites": [ /* §4.2 */ ],
  "emitters": [ /* §4.3 */ ],
  "overlays": [ /* §4.4 */ ],
  "flow": { "strength": 0.04, "cycle": 6 },                // §4.7 (maps.flow 필요)
  "refraction": { "amplitude": 0.005, "speed": 0.4, "scale": 7 },   // §4.7
  "fog": { "color": [0.1, 0.25, 0.35], "amount": 0.5 },    // §4.8
  "actors": [ /* §4.6 */ ],
  "moments": { "yacht": { "duration": 4, "glow": 1.4, "flow": 2.5, "spawn": ["whale"], "overlay": "shafts" } },   // §4.9
  "sounds": { "ambient": { "file": "ambient.ogg" } },      // §4.10 (아직 재생하지 않음)
  "reactions": { "ripple": { "amplitude": 0.012, "speed": 0.5, "wavelength": 0.09, "decay": 1.6 }, "glow": 0.8 }
}
```

### 4.1 맵 채널(엔진이 RGBA 한 장으로 묶는다)
R = `depth`, G = `roughness`, B = `emissive`, A = `interact`. 없는 맵은 기본값(깊이 평평, 거칠기 0.7, 발광 0, `interactDefault`)이 들어간다. `normal`이 없고 `depth`가 있으면 깊이에서 노멀을 계산한다.
- **`interact`가 없고 `interactDefault`가 0이면 파문이 일어나지 않는다**(보드 전체가 흔들리는 사고 방지). 전체가 반응해야 하는 재질이면 1.
- 조명은 `strength`로 섞는다: 0이면 base 그림 그대로다. 0보다 크면 노멀·깊이가 있는 곳만 밝기가 달라지고(평평한 곳은 거의 그대로, 키 조명 색이 흰색이 아니면 약간의 색조가 더해진다) 반사광은 거칠기가 낮은 곳에서만 더해진다.

### 4.2 `sprites` (투명 오브젝트, 최대 48)
| 필드 | 의미 |
|---|---|
| `id`, `image`, `x`, `y`, `w` | 필수. 위치(아트 공간)와 너비 비율 |
| `emissive` | 선택. 같은 크기의 그림(빛 색을 더함) |
| `rect: [x,y,w,h]` | 선택. 아틀라스 안의 픽셀 영역(y 아래로) |
| `sheet: {cols, rows, frames, fps}` | 선택. 격자 애니메이션. 0번 프레임 = 정지 자세 |
| `rot`, `pivot`, `z`, `opacity` | 회전(도, 시계 방향), 회전 중심(0~1, y 아래로, 기본 `[0.5, 1]` = 아래 가운데), 그리는 순서, 투명도 |
| `sway: {amp, speed, phase}` | Lv.2: 흔들림(도, 라디안/초) |
| `react: {push, radius, tilt}` | Lv.3: 주사위·충돌에 밀리고 기울고 스프링으로 돌아옴 |
| `shadow: {dx, dy, blur, opacity}` | 오브젝트 알파로 만드는 부드러운 접촉 그림자(스프라이트 너비 단위, blur는 밉 레벨 0~4) |
| `glow: {gain, pulse}` | `emissive` 그림의 세기와 느린 맥동 |
| `bend: {amp, speed, phase}` | Lv.2: 식물처럼 휨. 스프라이트 윗부분일수록 많이 기울고 휨이 위로 파도처럼 전달됨(`amp` = 스프라이트 너비 단위). `sway`(통째로 기울임)와 달리 뿌리는 고정. 해초·풀·줄기에 쓴다 |
| `minLevel`, `minQuality` | 이 단계 이상에서만 보임(기본 1 = 모든 단계의 정적 오브젝트). `minQuality`(`low`/`mid`/`high`)는 저사양에서 뺄 장식용. **Lv.1에 보이는 오브젝트는 모든 품질에서 보인다**(기본 세계는 저사양에서도 유지) |

### 4.3 `emitters` (입자, 합계 인스턴스 최대 400, 최대 8종)
`kind`: `fall`(위→아래) · `rise` · `drift`(영역 안을 떠돌며 반짝임) · `twinkle`(제자리 반짝임) · `burst`(Lv.3에서 충돌 지점에서 퍼짐, 최근 충돌 8곳이 `count`를 나눠 씀). `count`, `size`(base 너비 비율), `sizeVar`, `speed`, `area: [x0,y0,x1,y1]`, `sway`, `wind`, `spin`, `opacity`, `tint`, `blend: "normal"|"add"`. 입자 수는 품질 단계(낮음 35% · 보통 70% · 높음 100%)에 비례한다.

### 4.4 `overlays` (전체 화면 겹침, 최대 4)
`blend`: `normal` · `add`(빛줄기·광채) · `multiply`(비네트·그림자) · `screen`. `opacity`, `scroll: [x, y]`(base 너비/초, Lv.2부터), `scale`, `tile`, `id`(§4.9 연출이 부를 때), `sway: {x, y, speed}`(전경 해초·늘어진 천처럼 레이어 전체가 천천히 흔들림, Lv.2부터), `minLevel`, `minQuality`. 입자(`emitters`)에도 `minLevel`·`minQuality`가 있다.

### 4.5 `reactions`
`ripple`: Lv.3에서 충돌 지점에서 퍼지는 물결로 base 그림이 굴절하는 정도(`amplitude` 트레이 높이 단위, 최대 0.05). `interact` 마스크가 흰 곳에서만. `glow`: 충돌 주변에서 `emissive` 마스크가 밝아지는 세기.

### 4.6 `actors` (돌아다니는 생물, 최대 12종 · 동시 화면 합계 48)
물고기 떼·해파리·고래·학·픽셀 우주선처럼 **나타났다 사라지는 것**. 스프라이트(고정 자리)와 달리 엔진이 곡선 경로로 움직인다. **좌우 왕복, 크기 맥동, 무작위 순간이동으로 움직임을 흉내 내지 않는다**: 화면 밖에서 들어와 곡선을 그리며 속도가 변하고 방향을 부드럽게 틀며 화면 밖으로 나간다. 시드가 고정이라 같은 팩은 같은 순서로 나타난다(시험·측정 가능).

| 필드 | 의미 |
|---|---|
| `id`, `image`, `size` | 필수. `size` = 가장 가까운(depth 1) 때의 너비(base 너비 비율). 오른쪽을 향한 옆모습으로 그린다(왼쪽으로 가면 엔진이 뒤집음) |
| `sheet`, `rect` | 프레임 애니메이션(헤엄·날갯짓). 스프라이트와 같은 형식. 프레임 수 한도는 격자 안 |
| `minLevel` | 2(기본) 또는 3. 3이면 Lv.3에서만 등장(큰 생물·희귀 생물) |
| `every: [최소, 최대]` | **등장 간격(초)**. 필수. 첫 등장은 `delay`(기본: 최소 간격의 30%)초 뒤이고 세계를 처음 보여줄 때 10초를 미리 돌려 비어 있지 않게 한다 |
| `maxConcurrent` | 동시에 있을 수 있는 무리 수(기본 1, 저품질에서는 줄어듦). 이보다 많이 겹치면 그 등장은 건너뛴다 |
| `group: {count, spread, gap}` | 무리(물고기 떼·새 무리): 같은 경로를 따라가는 개체 수 `[최소, 최대]`, 옆으로 퍼짐, 앞뒤 간격(품질이 낮으면 개체 수가 줄어듦) |
| `path: {from, curve}` | 들어오는 쪽(`left`·`right`·`top`·`bottom`·`any`)과 곡률 0~1. 경로는 3차 베지어 곡선이고 시작 전·끝난 뒤에는 직선으로 이어 화면 밖에서 들어오고 나간다 |
| `speed: [최소, 최대]` | base 너비/초(depth 1). `speedVar`(0~1)는 경로를 따라 속도가 변하는 정도, `turn`은 방향 전환 속도(라디안/초) |
| `depth`, `scaleByDepth`, `opacityByDepth`, `speedByDepth` | 등장마다 깊이(0 먼 것~1 가까운 것)를 뽑고, 깊이에 따라 크기·투명도·속도·안개 색이 정해진다(시차). 먼 것부터 그려 가까운 것이 위로 온다 |
| `facing` | `side`(기본: 옆모습, 방향에 따라 뒤집고 약간 기울임) · `heading`(위에서 본 모습: 진행 방향으로 회전, 새·배) |
| `layer` | `back`(스프라이트 뒤: 해초·풀 사이로 보이는 것) · `front`(기본) |
| `flutter: {amp, freq}` | 나비·벌처럼 경로를 가로질러 빠르게 흔들리는 날갯짓 움직임(`amp` 트레이 높이 단위, `freq` Hz). 곡선 경로를 대체하지 않음 |
| `hop: {height, duration, rest}` | 메뚜기·귀뚜라미: 뛰는 동안만 이동하고(호를 그림) 사이에 쉼(`rest` 초 `[최소, 최대]`) |
| `avoid: {radius, strength}` | **Lv.3**: 주사위 경로(굴러가는 주사위·정지한 주사위)를 피해 흩어졌다가 돌아옴. `radius`는 트레이 높이 단위 |
| `shadow` | 스프라이트와 같은 부드러운 그림자 |

**측정**: 연구실의 "생물 등장(측정)"은 화면에 하나 이상 있는 시간 비율, 가장 긴 빈 시간, 종류별 등장 횟수·체류 시간을 실제로 돌려서 보여 준다. 헤드리스 측정은 `measureActors`(tests/art-pack-actors.test.ts).

### 4.7 흐름과 굴절 — `maps.flow`, `flow`, `refraction`
- **`maps.flow`** (컬러 PNG): R·G = 흐르는 방향(128 = 정지), B = 그곳이 흐르는 세기(0 = 정지). 용암 강·폭포·해류처럼 **그림 속에서 흘러야 하는 곳**만 칠한다. `flow: {strength, cycle, minLevel}`가 있으면 Lv.2부터 base 그림이 그 방향으로 미끄러진다(두 위상이 번갈아 사라져 반복 순간이 보이지 않음). `strength`는 한 주기에 움직이는 base 너비 비율(0.01~0.1), `cycle`은 초.
- **`refraction: {amplitude, speed, scale, minLevel}`**: 물결 굴절. `interact` 마스크가 흰 곳(수면)에서만 base가 일렁인다. 주사위 충돌 파문(`reactions.ripple`)과 별개로 Lv.2부터 계속 움직인다.

### 4.8 안개 — `fog`
`fog: {color, amount}`: 먼 생물일수록(depth가 낮을수록) `color` 쪽으로 흐려진다(`amount` 0~1이 depth 0에서의 정도). 심해의 푸른 안개, 수묵의 옅은 먹빛 등.

### 4.9 주요 연출 — `moments` (Lv.3 전용)
`moments.<kind>` (`straight` · `full` · `small` · `bonus` · `yacht` · `win` · `keep`)에 `duration`(초, 0~12)과 아래 중 필요한 것만 쓴다.
- `glow`: 정점에서 `emissive` 마스크가 더 밝아지는 정도(발광 스프라이트도 같이)
- `flow`: 정점에서 흐름 속도 배율(화산 분출·해류 급류)
- `spawn: [actorId, …]`: 타이머와 상관없이 그 생물이 바로 등장(요트 때 고래가 화면을 가로지름)
- `overlay`: 이 `id`의 오버레이가 평소 보이지 않아도 정점에서 완전히 올라옴
`keep`은 주사위를 킵(고정)할 때 오는 이벤트로 **위치 정보가 없다**: 짧게(1~2초) 응답하는 용도(발광 한 번, 물고기 떼가 놀라 흩어짐 등)로 쓰고, 킵한 주사위 자리에 무언가를 만들지 않는다.
연출의 세기 곡선은 빠르게 올라가고 천천히 사라진다. **Lv.1·Lv.2에서는 재생하지 않는다**(Lv.3의 "더 강한 특별 순간"). 팩이 정의하지 않은 연출은 아무 일도 일어나지 않는다(공통 연출을 덧씌우지 않음).

### 4.10 소리 — `sounds` (규격만, 재생은 아직 없음)
`sounds.ambient: {file, gain, minLevel}`, `sounds.events: {land, impact, yacht, …: {file, gain}}`. 파일 확장자(`.ogg .mp3 .wav .m4a`)만 점검한다. **엔진은 아직 이 소리를 재생하지 않는다**(연구실은 그림만 다룸). 재생은 팩이 채택된 뒤 기존 사운드 믹서와 같은 경로로 붙인다.

## 5. 단계(Level) 규칙 — 모든 팩 공통 (OWNER ART-NEXT-GENERATION-1)

- **Lv.1 정지한 완성된 세계**: 같은 base·테마 오브젝트·입자 배치가 **한 프레임으로 정지**(동작 줄이기 설정과 동일). 입자는 정지 시각의 배치로 보인다. 정적인 테마 오브젝트(`minLevel` 없음)는 여기서부터 보인다.
- **Lv.2 환경이 움직임**: Lv.1과 **같은 배경·구도**에서 오브젝트 흔들림·휨, 시트 재생, 광원 이동·깜박임, 발광 맥동, 입자 흐름, 오버레이 이동, 흐름·굴절, **생물 등장**(`actors`). 주사위와 직접 반응하지 않는다.
- **Lv.3 더 풍부하고 반응함**: Lv.1·2의 모든 것 + `minLevel: 3` 오브젝트·희귀 생물 + 주사위의 이동·충돌·착지·정지에 대한 반응(파문, 밀림, 생물 회피, 발광 확산, `burst`) + 주요 연출(`moments`).
- **배경·주요 오브젝트·재질·전체 색은 모든 단계에서 같다.** 단계마다 다른 배경 그림을 쓰지 않는다. 단계가 올라갈 때 추가되는 것은 움직임·생물·반응·연출이다.
- 주사위 이벤트는 화면 효과 전용 버스에서만 읽고 주사위 눈·점수·AI에 접근하지 않는다.
- 저사양 품질 단계에서도 **Lv.1 기본 세계는 그대로**이다. `minQuality`는 장식용 추가물(Lv.2 이상의 입자·오버레이·생물 수)에만 쓴다.
- "착지한 자리에 무언가가 생기는 효과"는 강화의 중심이 아니다: 반응은 주사위의 **경로, 주사위들 사이·둘레의 공간, 가장자리, 배경 오브젝트**에서 일어나게 정의한다(`avoid`, `react`, 가장자리 `emitters`, `moments`).

## 6. manifest 없이 올릴 때 이름 규칙

`base`(또는 `background`), `depth`, `roughness`, `emissive`, `interact`, `normal`, `material`, `overlay-*`, `sprite-*`, `particle-*`. 파일 이름에 `rise`/`twinkle`/`drift`·`float`가 있으면 입자 종류가 바뀌고(`particle-rise-x.png`), 없으면 `fall`. 오버레이는 이름에 `add`·`glow`·`ray`가 있으면 `add`. 규칙 밖의 파일은 무시하고 연구실에 목록으로 알려 준다. 이 경로는 기본 움직임·반응 값으로 조립되므로 **빠른 확인용**이고, 확정은 manifest로 한다. 이 경로의 `license`는 "OWNER-provided files (terms not stated)"로 표시되며 채택 전에 manifest로 바꿔야 한다.

## 7. 한도와 점검

| 항목 | 한도 | 어기면 |
|---|---|---|
| 오브젝트 | 48 | 오류 |
| 생물 종류 / 동시 화면 합계 | 12 / 48 | 오류 |
| 생물 `every`·`speed` 범위가 올바르지 않음, 시트가 격자에 안 맞음, `minLevel` 1 | — | 오류 |
| 연출이 이름으로 부른 생물·오버레이가 팩에 없음 | — | 오류 |
| `flow`가 있는데 `maps.flow` 없음 | — | 주의 |
| 입자 종류 / 인스턴스 합계 | 8 / 400 | 오류 |
| 오버레이 / 점광원 | 4 / 6 | 오류 |
| `license` 비어 있음 | — | 오류(출처 없는 팩 금지) |
| 존재하지 않는 그림 키 | — | 오류 |
| 조명 세기>0인데 노멀·깊이 없음 | — | 주의 |
| 파문이 있는데 `interact`·`interactDefault` 없음 | — | 주의 |
| 한 변 2048 초과 | 자동 축소 | 주의 |

연구실의 "팩 점검" 패널이 오류·주의·구성·텍스처 추정·그리기 호출 수를 보여 준다. 시험: `npx vitest run tests/art-pack-manifest.test.ts tests/art-pack-actors.test.ts`.

## 8. 확장 규칙
- 규격 변경은 `format` 뒤 번호를 올리고(`/2`) 기존 팩이 읽히게 둔다.
- 새 효과 종류는 `reactions`·`emitters.kind`에 추가하되 **그림이 아니라 움직임·반응**일 때만 추가한다(그림을 코드로 그리는 방향 금지, ART-RESET-1).
- 운영 보드판에 연결하는 일(롤아웃 목록 등록)은 OWNER가 시안을 채택한 뒤 별도 결정으로 한다.
