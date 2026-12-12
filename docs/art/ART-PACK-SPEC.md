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
- 저장소에 올리는 위치: `art-packs/<theme>/<pack>/`(현재 비어 있음, OWNER가 고른 뒤에만). 연구실의 "에셋 폴더 불러오기"는 저장소에 올리지 않고 브라우저 안에서만 읽는다.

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
  "maps": { "depth": "depth", "roughness": "rough", "emissive": "emissive", "interact": "interact", "normal": "normal", "interactDefault": 0 },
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

### 4.3 `emitters` (입자, 합계 인스턴스 최대 400, 최대 8종)
`kind`: `fall`(위→아래) · `rise` · `drift`(영역 안을 떠돌며 반짝임) · `twinkle`(제자리 반짝임) · `burst`(Lv.3에서 충돌 지점에서 퍼짐, 최근 충돌 8곳이 `count`를 나눠 씀). `count`, `size`(base 너비 비율), `sizeVar`, `speed`, `area: [x0,y0,x1,y1]`, `sway`, `wind`, `spin`, `opacity`, `tint`, `blend: "normal"|"add"`. 입자 수는 품질 단계(낮음 35% · 보통 70% · 높음 100%)에 비례한다.

### 4.4 `overlays` (전체 화면 겹침, 최대 4)
`blend`: `normal` · `add`(빛줄기·광채) · `multiply`(비네트·그림자) · `screen`. `opacity`, `scroll: [x, y]`(base 너비/초, Lv.2부터), `scale`, `tile`.

### 4.5 `reactions`
`ripple`: Lv.3에서 충돌 지점에서 퍼지는 물결로 base 그림이 굴절하는 정도(`amplitude` 트레이 높이 단위, 최대 0.05). `interact` 마스크가 흰 곳에서만. `glow`: 충돌 주변에서 `emissive` 마스크가 밝아지는 세기.

## 5. 단계(Level) 규칙 — 모든 팩 공통

- **Lv.1 정지**: 같은 base·오브젝트·입자 배치가 **한 프레임으로 정지**(동작 줄이기 설정과 동일). 입자는 정지 시각의 배치로 보인다.
- **Lv.2 환경 움직임**: 오브젝트 흔들림, 시트 재생, 광원 이동·깜박임, 발광 맥동, 입자 흐름, 오버레이 이동.
- **Lv.3 상호작용**: 파문 굴절, 오브젝트 밀림, 발광 확산, `burst` 입자. 주사위 이벤트는 화면 효과 전용 버스에서만 읽고 주사위 눈·점수·AI에 접근하지 않는다.
- 레벨이 바뀌어도 **같은 base 그림 ID·같은 오브젝트 배치**를 쓰고 기능만 누적한다.

## 6. manifest 없이 올릴 때 이름 규칙

`base`(또는 `background`), `depth`, `roughness`, `emissive`, `interact`, `normal`, `material`, `overlay-*`, `sprite-*`, `particle-*`. 파일 이름에 `rise`/`twinkle`/`drift`·`float`가 있으면 입자 종류가 바뀌고(`particle-rise-x.png`), 없으면 `fall`. 오버레이는 이름에 `add`·`glow`·`ray`가 있으면 `add`. 규칙 밖의 파일은 무시하고 연구실에 목록으로 알려 준다. 이 경로는 기본 움직임·반응 값으로 조립되므로 **빠른 확인용**이고, 확정은 manifest로 한다. 이 경로의 `license`는 "OWNER-provided files (terms not stated)"로 표시되며 채택 전에 manifest로 바꿔야 한다.

## 7. 한도와 점검

| 항목 | 한도 | 어기면 |
|---|---|---|
| 오브젝트 | 48 | 오류 |
| 입자 종류 / 인스턴스 합계 | 8 / 400 | 오류 |
| 오버레이 / 점광원 | 4 / 6 | 오류 |
| `license` 비어 있음 | — | 오류(출처 없는 팩 금지) |
| 존재하지 않는 그림 키 | — | 오류 |
| 조명 세기>0인데 노멀·깊이 없음 | — | 주의 |
| 파문이 있는데 `interact`·`interactDefault` 없음 | — | 주의 |
| 한 변 2048 초과 | 자동 축소 | 주의 |

연구실의 "팩 점검" 패널이 오류·주의·구성·텍스처 추정·그리기 호출 수를 보여 준다. 시험: `npx vitest run tests/art-pack-manifest.test.ts`.

## 8. 확장 규칙
- 규격 변경은 `format` 뒤 번호를 올리고(`/2`) 기존 팩이 읽히게 둔다.
- 새 효과 종류는 `reactions`·`emitters.kind`에 추가하되 **그림이 아니라 움직임·반응**일 때만 추가한다(그림을 코드로 그리는 방향 금지, ART-RESET-1).
- 운영 보드판에 연결하는 일(롤아웃 목록 등록)은 OWNER가 시안을 채택한 뒤 별도 결정으로 한다.
