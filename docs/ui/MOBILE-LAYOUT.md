# 모바일 공통 레이아웃 기반 (MOBILE-LAND, D-249)

NEXT-1 MOBILE 트랙의 모든 화면(게임·리뷰·상점·상세·인벤토리·홈·출석·매칭 표시줄)이 같이 쓰는 기준이다. 코드는 [`src/ui/layout-base.css`](../../src/ui/layout-base.css)(토큰)와 [`src/ui/viewport.ts`](../../src/ui/viewport.ts)(코드용 같은 쿼리)이고, [`tests/viewport.test.ts`](../../tests/viewport.test.ts)가 두 곳의 문자열이 같은지 확인한다.

## 1. 브레이크포인트

CSS 변수는 `@media` 안에서 쓸 수 없으므로 아래 문자열을 그대로 복사해 쓴다.

| 이름 | 쿼리 | 대상 |
|---|---|---|
| phone | `(max-width: 760px)` | 세로 휴대폰(기존 규칙 유지) |
| narrow phone | `(max-width: 360px)` | 320~360px 휴대폰 |
| **short landscape** | `(orientation: landscape) and (max-height: 520px)` | 가로로 돌린 휴대폰, 낮은 데스크톱 창 |
| tablet | `(min-width: 761px) and (max-width: 1180px)` | 태블릿, 작은 노트북 |
| desktop | `(min-width: 1181px)` | PC |

가로 휴대폰은 폭이 568~932px라 760px 규칙의 양쪽에 걸친다. 가로 전용 배치는 폭이 아니라 **short landscape(높이)** 로 건다. 760/761, 1180/1181 사이의 소수 폭(확대 배율)은 어느 규칙에도 걸리지 않을 수 있으니 경계가 중요한 곳은 범위 구문(`width <= 760px`)이나 겹치는 규칙을 쓴다. short landscape는 낮은 PC 창에도 맞는다. 휴대폰에만 필요한 동작이면 `(pointer: coarse)`를 함께 건다. phone 규칙과 동시에 맞을 수 있으므로(예: 740×360) 가로 규칙은 phone 규칙보다 나중에 로드되는 파일에 둔다.

## 2. 토큰 (`:root`)

| 토큰 | 뜻 |
|---|---|
| `--safe-top/right/bottom/left` | `env(safe-area-inset-*)`. 지금 `viewport-fit=cover`를 쓰지 않아 0이지만, 나중에 켜도 맞도록 미리 이 값으로 쓴다 |
| `--app-height` | 보이는 화면 높이(`100dvh`, 미지원이면 `100vh`) |
| `--bottom-overlay-space` | 하단 고정 막대가 차지하는 높이. 매칭 표시줄이 `html`에 거는 `--match-bar-space`를 따른다(없으면 0) |
| `--shell-top-space` | 실제 상단 헤더 높이(PC 60, phone 54). 헤더 높이를 바꾸는 CSS는 이 값도 같이 바꾼다(게임 가로 배치 PR이 short landscape에서 44로 줄임) |
| `--content-height` | 헤더와 하단 막대를 뺀 콘텐츠 높이 |
| `--touch-min` | 최소 터치 영역 44px |
| `--gutter`, `--gutter-left/right` | 좌우 여백. 가로 모드 노치 쪽은 안전 여백보다 작아지지 않는다 |

## 3. 규칙

1. **회전해도 다시 마운트하지 않는다.** 화면 크기에 따라 다른 컴포넌트 트리를 렌더링하지 말고 CSS로만 배치를 바꾼다. 다시 마운트되면 경기·주사위·타이머·소리가 초기화된다. 측정이 꼭 필요하면 `viewport.ts`의 `matches()`를 이벤트 시점에만 쓴다.
2. **`overflow: hidden`으로 잘린 내용을 감추지 않는다.** 목록·표는 남은 높이(`--content-height`) 안에서 스크롤되는 패널에 넣는다.
3. 높이는 `--app-height`에서 고정 요소를 뺀 값으로 계산하고, 하단 고정 요소가 있으면 `--bottom-overlay-space`를 뺀다.
4. 터치 대상은 `--touch-min` 이상.
5. 새 가로 규칙은 화면별 파일에 두되 위 쿼리 문자열을 그대로 쓴다. 게임 화면·게임 리뷰의 가로 배치는 MOBILE-LAND가 맡는다.

## 4. 검사 크기

세로 320×568, 360×740, 390×844, 412×915, 430×932 / 가로 568×320, 667×375, 740×360, 844×390, 915×412, 932×430 / 태블릿 768×1024, 1024×768 / PC 1440×900. 브라우저 에뮬레이션 결과와 실제 기기 결과는 구분해 적는다.
