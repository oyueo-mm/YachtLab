# ART-PIPELINE-1 — 아트 에셋 제작 자동화

2026-12-12 · OWNER 지시(ART-PIPELINE-1) · 결정 D-1330~D-1332 · 코드 `scripts/art/`, 설정 `art-pipeline/`, 연구실 화면 `src/lab/nextgfx/ArtCenter.tsx` · 연구실 전용, 운영 화면·경제·확률 불변.

목적: OWNER가 디자인을 직접 구상하거나 이미지 파일을 하나씩 가공·올리는 일을 없애고, **완성된 후보 2~3개 중 고르는 것만** 남긴다. 기존 아트 팩 엔진([ART-PACK-SPEC](ART-PACK-SPEC.md))을 그대로 쓰고 새 엔진은 만들지 않는다. ART-RESET-1 원칙은 유지한다: 코드로 그림을 그리지 않고(시험용 그림 제외), 주관 품질과 채택은 OWNER가 한다.

## 1. 지금 어디까지 왔나 (11단계)

| 단계 | 상태 | 근거 |
|---|---|---|
| ① 요구사항 | ✓ | OWNER 지시 13항목 + 아트 제작 센터 9항목 |
| ② 연구 | ✓ | §2 도구 비교(출처 포함), 제공자·후처리 선택 |
| ③ 기반 구현 | ✓ | 제공자 3종·한도·프롬프트·컷아웃·시트·맵·manifest·검증·평가·이력·채택 CLI, 연구실 제작 센터 |
| ④ 시제품(시험용 그림으로 전체 실행) | ✓ | 심해 1종, 3후보 54장 호출, 검증 통과, 연구실 Lv.1~3 렌더 오류 0 |
| ⑤ **실제 에셋** | **막힘** | 이미지 생성 호출에 Cloudflare API 토큰·네트워크 허용 필요(§4). 코드가 만든 시험 그림은 디자인이 아니다 |
| ⑥ 연구실 검증 | 자동화 완료(시험용 그림으로 확인), 실제 그림은 ⑤ 뒤 | `cli verify`가 개발 서버를 띄우고 PC·폰 세로·폰 가로에서 Lv.1~3·기존 보드판 비교 사진·오류·화면 넘침·텍스처·호출 수를 재서 `runs.json`에 기록, 제작 센터 카드에 표시(§9) |
| ⑦ OWNER 검토 | 대기 | ⑤ 뒤 |
| ⑧ 독립 검증 | 이 PR에 대해 요청 | |
| ⑨~⑪ 병합·배포·운영 | 병합 뒤 | 연구실 전용 경로, 운영 보드판 변경 없음 |

## 2. 도구 비교

가격은 2026-12-12에 읽은 공개 페이지 기준이고 제3자 집계는 "참고"로 표시했다. 상업 이용은 **모델 라이선스와 서비스 약관이 다르다**. 아래 "확인됨"은 해당 페이지에서 읽은 내용이고, 법률 자문이 아니다(D-234).

### 2.1 이미지 생성

| 제공자·모델 | 1장 비용(1024²) | 속도 | 참조 그림 | 투명 배경 | 상업 이용 | 판단 |
|---|---|---|---|---|---|---|
| **Cloudflare Workers AI · FLUX.1 schnell** | 약 58 뉴런 ≈ $0.0006(무료 할당 10,000 뉴런/일 ≈ 170장) | 수 초 | 없음 | 없음(키색 방식) | 모델 Apache-2.0 확인됨([HF](https://huggingface.co/black-forest-labs/FLUX.1-schnell)) | **1단계 시안용 채택** |
| **Cloudflare Workers AI · FLUX.2 klein 4B** | 출력 타일당 26.05 뉴런 → 약 105~120 뉴런 ≈ 무료 할당 안 85장/일 | 수 초 | **최대 4장** | 없음 | 4B는 Apache-2.0 확인됨([BFL](https://bfl.ai/blog/flux2-klein-towards-interactive-visual-intelligence)) | **에셋 단계 채택(일관성)** |
| Workers AI · FLUX.2 klein 9B / FLUX.2 dev | 9B $0.015/MP, dev 타일당 18.75+37.5 뉴런 | | 있음 | 없음 | **9B는 FLUX 비상업 라이선스** → 쓰지 않음 | 제외 |
| Workers AI · Leonardo Lucid/Phoenix | 약 $0.006~0.007 | | | | 약관 미확인 | 보류 |
| OpenAI 이미지 API(GPT Image 계열) | 참고: $0.06~ ([집계](https://apexapi.dev/blog/image-generation-apis-compared-by-cost-per-image)) | | 편집으로 가능 | 지원 | 약관상 사용자 소유(현행 약관 확인 필요) | **유료 → 코드는 있고 잠금**(`openai-image`) |
| Google Gemini 이미지·Imagen | 참고: $0.03~0.18 | | 있음 | 제한적 | 약관 확인 필요 | 유료·무료 할당 불확실([포럼](https://discuss.ai.google.dev/t/free-tier-api-image-generation/177423)) → 보류 |
| Recraft·Ideogram·Seedream | 참고: $0.05~0.16 | | | 일부 | 약관 확인 필요 | 보류 |
| 로컬 오픈소스(ComfyUI+SDXL/FLUX) | 0원이지만 GPU 필요 | GitHub Runner는 CPU만 → 분 단위 | 가능 | | 모델별 | 이 환경에서 비현실적 → 제외 |

선택 근거: ① 이 프로젝트가 이미 쓰는 Cloudflare 계정의 **무료 할당 안**이라 신규 과금이 없고(Workers Free 유지, 초과하면 과금이 아니라 오류로 멈춘다는 점은 §4에서 확인 필요), ② 두 모델 모두 상업 이용이 가능한 Apache-2.0이며, ③ klein은 참조 그림을 받아 에셋 간 일관성을 만든다. 출처: [Workers AI 가격](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [FLUX.2 발표](https://blog.cloudflare.com/flux-2-workers-ai) · [schnell 모델 페이지](https://developers.cloudflare.com/workers-ai/models/flux-1-schnell).

### 2.2 투명 배경·컷아웃
| 방법 | 라이선스 | 판단 |
|---|---|---|
| **키색 배경 + 크로마 키(자체 구현)** | 자체 코드 | **기본.** 프롬프트로 단색(마젠타/초록) 배경을 요구하고, 크로마 거리로 알파를 만들고 가장자리 색을 되돌려 후광을 없앤다. 모델 불필요, 결정적이라 시험 가능 |
| rembg(MIT) + u2net/isnet/BiRefNet | rembg MIT, **모델 가중치는 각자 라이선스** | 선택 보조. 기본 모델 `bria-rmbg`는 **상업 이용에 별도 계약이 필요**하므로 쓰지 않는다([rembg](https://github.com/danielgatis/rembg)). 쓰려면 BiRefNet(MIT)·ISNet을 명시 |
| 제공자 투명 출력 | 제공자 | 유료 제공자만 해당, 보류 |

### 2.3 재질 맵·상호작용 마스크
그림에서 계산한다(휴리스틱, 모델 아님): `depth`=흐린 밝기, `roughness`=고정값(하이라이트만 약간 낮춤), `emissive`=주변보다 밝고 채도 높은 점, `interact`=테마 규칙(심해는 전체). 연구실에 "그림에서 자동 계산"이라고 표시하며 OWNER가 손으로 만든 맵으로 바꿀 수 있다. 깊이 추정 모델(예: Depth Anything 계열)은 후속 후보이며 라이선스·가중치 확인 뒤 도입.

## 3. 구조

```
art-pipeline/limits.json          한도(유료 0원, 하루 뉴런 9,000, 판당 80장, 재시도 2회, 후보 3, 용량 상한)
art-pipeline/providers.json       단계별 제공자: concept=schnell, assets=klein 4B, fallback=schnell
art-pipeline/themes/<theme>.json  아트 디렉션: 방향 A/B/C(스타일 문장·팔레트·조명·피할 것), 에셋 목록(주제·크기·키색·프레임·manifest 조각)
scripts/art/cli.ts                plan · run · import · validate · status · adopt
scripts/art/lib/*                 prompts · providers · limits · pixels(컷아웃·색 이동·맵·지표) · evaluate · pack(시트·manifest) · pipeline · validate · judge
scripts/art/verify-render.mjs     연구실에서 Lv.1~3·기존 보드판 비교 사진과 엔진 수치 수집
art-packs/<theme>/runs.json       생성 이력·점수·비용(연구실 제작 센터가 읽음)
art-packs/<theme>/<run>-<방향><n>/  후보 팩(manifest.json + 그림 + report.json)
```

**한 번의 실행(`run`)**
1. **방향 추천**: 테마 파일의 방향 3개(이름·한 줄 설명·색 칩)를 OWNER가 읽을 카드로 만든다.
2. **시안(1단계)**: 방향마다 빈 보드판 한 장을 시드 2개로 생성(schnell). 측정 점수로 방향별 최고작을 고르고 상위 3개를 후보로 올린다.
3. **에셋(2단계)**: 후보마다 오브젝트·생물·오버레이·입자를 만든다. 시안을 **참조 그림**으로 넣어(klein) 같은 화풍으로 그린다. 참조를 못 받는 제공자는 같은 스타일 문장 + **색 이동**(Lab 평균·분산을 시안에 맞춤)으로 대신한다.
4. **후처리**: 키색 제거 → 파편 제거 → 투명 여백 2px와 함께 자르기 → 상자에 맞춤 → 색 이동. 생물은 자세 2~4장을 같은 영역으로 자르고 **핑퐁 순서**로 프레임 8장 시트(첫·끝 프레임이 이어짐). 오버레이는 가운데 크롭, 타일은 이음새 제거.
5. **맵 계산 → manifest 자동 조립**(테마 파일의 위치·동작 조각 + 만들어진 파일). 없는 생물을 가리키는 주요 연출은 자동으로 뺀다.
6. **검증**: 엔진의 `parseManifest`, 파일 존재·디코드, 한 변 2048 이하, 화면비, 텍스처 메모리(제안 상한 48MB, 연구실 수치와 일치 확인), 후보 폴더 용량(8MB), 라이선스 문구.
7. **평가**: 에셋마다 측정 항목(§5)과 점수, 후보 점수·색감 일관성. 선택적으로 시각 모델 점검(꺼짐).
8. **등록**: `runs.json`에 기록 → 연구실이 `art-packs/**/manifest.json`을 이미 자동으로 찾으므로 **별도 등록 없이 목록에 나타난다**.
9. **재시도·한도**: 호출 실패와 품질 실패(빈 그림·키색 잔여·여백 없음)는 새 시드로 최대 2회 재시도하고 모든 시도를 센다. 판당·하루 장수, 무료 할당 뉴런, 유료 금액 한도를 넘으면 그 자리에서 멈추고 이유를 기록한다. **유료 제공자는 한도 파일의 금액이 0이면 거부하고, 금액이 있어도 환경변수 `ART_PIPELINE_PAID_APPROVED=1`이 없으면 거부한다.**

**OWNER가 이미 만든 그림도 같은 길로**: `import --dir <폴더>`는 폴더의 `<에셋id>.png`(생물은 `<id>-1.png`…)를 생성 대신 읽어 2~8단계를 똑같이 거친다(이미 투명한 PNG는 키 제거를 건너뜀). ChatGPT 등으로 만든 그림도 가공·manifest 작업 없이 후보가 된다.

**실행 환경과 키**: 키는 환경변수(`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`)에서만 읽고 파일·로그·브라우저에 쓰지 않는다(오류 메시지에서도 토큰을 지운다). 이미지 도구(`sharp`)는 `scripts/art/package.json`에만 있어 게임의 `npm ci`·CI는 달라지지 않는다. `npm --prefix scripts/art ci` 뒤 실행.

## 4. 막힌 부분과 OWNER가 할 일 (외부 API·비용)

실제 그림 생성은 아직 **호출하지 못했다**: 토큰이 없다. `api.cloudflare.com`은 12-12에 환경 네트워크 허용 목록에 추가했고 접속(200)을 확인했다. 기존 Cloudflare 자격(배포용 `WORKER_PRODUCTION_*`는 수동 승인 Environment 소속, `CF_ANALYTICS_TOKEN`은 분석 읽기 전용)은 Workers AI 권한이 없고 확대·변경하지 않으므로 재사용할 수 없다. 재사용 가능한 것은 계정 ID(비밀 아님, 저장소 변수 `CF_ACCOUNT_ID`)뿐이다. 아래를 하면 바로 심해 실행이 가능하다(시크릿 발급·권한은 D-220상 OWNER 몫).

1. **Cloudflare API 토큰 발급(신규, 최소 권한)**: Cloudflare 대시보드 → 프로필 → API 토큰 → 토큰 만들기 → 계정 권한 **Workers AI: 읽기·편집**만(템플릿 "Workers AI"), 다른 권한·기존 토큰 변경 없음. 계정 ID는 대시보드 우측에 있음. 비용: **무료 할당 10,000 뉴런/일 안**이면 0원. 이 계정이 Workers Free이면 초과 시 요청이 거부될 뿐 청구되지 않는다(Workers Paid로 올리지 않는 한). 권한 이름·템플릿은 대시보드에서 바뀔 수 있어 화면 기준으로 확인.
2. **Claude 환경 설정**: 토큰을 이 프로젝트 클라우드 환경의 시크릿(Network secret, 호스트 `api.cloudflare.com`)으로 직접 입력해 저장하고 계정 ID를 `CLOUDFLARE_ACCOUNT_ID` 환경 변수로 넣는다. 값을 채팅에 붙여 넣지 않는다. 저장 뒤 새 세션에서 `cli doctor --live`가 설정을 단계별로 점검하고 한 장을 시험 생성한다. (네트워크 허용은 이미 추가됨.)

대안: ChatGPT 등으로 OWNER가 만든 그림 폴더를 주면 `import`로 같은 후보 흐름을 탄다(토큰 불필요). 유료 API(OpenAI 등)는 OWNER 승인 전 비활성이며 코드만 있다.

**한계(정직하게)**: ① klein 4B의 입력 항목 이름은 Cloudflare 발표문 기준이며 모델 페이지에서 스키마를 읽지 못해 **첫 실호출 전까지 미검증**. ② schnell은 가로세로 지정 항목이 문서에 없어 정사각 출력으로 가정하고 가운데 크롭 후 확대한다(확대 정도가 평가 항목에 들어감). ③ 평가 임계값·프롬프트는 시험용 그림으로만 맞췄고 실제 생성물로는 **미보정**. ④ 생물 프레임(자세 변형)의 일관성은 모델 능력에 달려 있어 실제로 보기 전에는 모른다. ⑤ 소프트웨어 렌더링 수치는 실기기 GPU를 대표하지 않는다. ⑥ 뉴런 사용량은 가격 페이지의 "타일당·스텝당" 값으로 낸 **추정**이다(schnell 1장 약 58). 가격 페이지의 계산 방식이 타일×스텝이면 실제는 더 클 수 있으므로, 첫 실행 뒤 Cloudflare 대시보드 사용량과 대조해 `neuronsSchnell`·`neuronsKlein4b`를 고친다(그 전에도 무료 할당을 넘으면 요청이 거부되어 멈춘다).

**진행 기록(12-12 22:2x KST, OWNER 지시로 Claude in Chrome 사용, 비밀 값 미기록)**: ① Workers Free 플랜 확인(Workers plans 화면 "Current plan: Free", Workers AI 10,000 뉴런/일). ② 저장소 변수 `CF_ACCOUNT_ID`가 대시보드 계정 ID와 일치. ③ 새 사용자 토큰 `yachtdicelab-art-pipeline-workers-ai` 발급: 권한 Workers AI 읽기·편집만, 이 계정 1개로 한정, 만료 2027-12-13, 기존 토큰 변경 없음. ④ 환경 변수 `CLOUDFLARE_ACCOUNT_ID`·허용 호스트 `api.cloudflare.com`은 Default 환경에 등록. ⑤ 토큰 값 저장만 OWNER가 한다(에이전트는 비밀 값을 입력란에 넣지 않는다, AGENTS §16(chrome-first·mandatory-approvals)). 이 프로젝트 저장소의 저장된 환경은 "YachtLab"과 "Default" 둘이므로, 새 세션이 쓰는 환경에 시크릿과 호스트 허용이 모두 있어야 한다.

**첫 실호출 결과(12-13)**: ① 인증: Network secret(프록시가 Authorization을 붙임)으로 통과, 토큰 변수는 필요 없다(코드는 변수가 없으면 헤더를 보내지 않음, Node fetch가 프록시를 쓰도록 CLI가 `NODE_USE_ENV_PROXY=1`로 한 번 재실행). ② schnell은 `seed` 입력을 거부(`Additional properties '/seed' not allowed`)해 제거했고, 출력은 1024×1024 JPEG다(가로세로 지정 불가는 가정대로). 짧은 프롬프트("a plain blue circle…")가 NSFW로 오탐된 적이 있어 재시도로 흡수한다. ③ 심해 1회차: 54장 예상이 실제 43장+재시도 36장으로, 계산 8,967 뉴런·**Cloudflare 대시보드 10,060 뉴런**(klein 8,580, schnell 1,480)이라 하루 무료 할당을 다 썼다. 대시보드 기준으로 추정 계수를 보정했다(schnell ×1.9, klein ×1.1). 배경 제거가 되면 재시도가 줄지만 **하루 한도로는 테마 1개가 한계**라 11종은 약 11일이 걸린다. ④ 모델은 "단색 마젠타 배경" 지시를 따르지 않아(갈색·분홍 얼룩·장면색 배경) 키색 컷아웃이 실패했고 오브젝트 7종이 치명 실패였다. 그래서 키색 뒤에 **경계 flood fill 배경 제거**(`lib/bg.ts`, 평탄 배경은 엄격 패스, 얼룩 배경은 평활 패스)를 추가했다. 배경(base) 자체는 점검 통과(0.91~0.95). 1회차 후보는 폐기했다. ⑤ **중단·이어 하기**: 무료 한도(UTC 00:00 = 09:00 KST 초기화, 한도 계산도 UTC 일 단위)에 닿으면 실행이 멈추고, 받은 원본 답은 작업 폴더(`/mnt/project-files/art-pipeline-1/work`, 없으면 `.art-work/`)에 저장된다. `run <theme> --resume <runId>`가 저장된 답을 무료로 재생하고 이어서 만든다(기록은 한 건으로 합산).

## 5. 평가 항목(측정이며 취향 판단이 아님)

배경: 밋밋하지 않음(밝기 편차), 노출, 선명도, **가운데 비움**(가운데 타원의 세부 에너지 ÷ 바깥, 주사위 자리), 방향 팔레트와의 Lab 거리, 확대 정도. 오브젝트·생물·입자: 크기 비율, 키색 잔여, 투명 여백 ≥2px, 조각 수, 가장자리 반투명 비율, 선명도, **시안과의 색 거리(일관성)**. 오버레이: 낮은 대비, 타일 이음새. 하나라도 치명 항목이 실패하면 에셋 점수가 0.3 이하로 묶이고 후보 점수가 깎인다. 선택 기능인 시각 모델 점검(`limits.judge.enabled`, 기본 꺼짐)은 `ANTHROPIC_API_KEY`가 필요한 유료 호출이라 OWNER 승인 전 비활성이며, 결함(뭉개짐·글자·배경색 잔여·화풍 불일치)만 본다.

## 6. 관리자 연구실 "아트 제작 센터"

`꾸미기 미리보기 → 아트 팩 연구실` 안, 테마별:
- 방향 카드(이름·설명·색 칩), **후보 카드**(점검 점수·같은 색감·텍스처 MB·파일 MB·낮은 항목)
- 한 번에: **Lv.1~3 보기**, **기존 보드판과 비교**, **왼쪽/가운데/오른쪽에** 놓기(3시안 비교)
- **채택 문구 복사** → OWNER가 그 문구를 전달하면 `adopt`로 나머지 후보를 정리하고 채택 팩만 남김
- 생성 이력(회차·제공자·장수·재시도·비용·결과)
- 지금 연구실 테마는 심해·벚꽃·대리석 3개다. 11종으로 넓힐 때는 `artpack-diag.ts`의 `THEMES`와 테마 파일(`art-pipeline/themes/`)을 함께 추가한다.

## 7. 실행 순서(Runbook)

```
npm ci && npm --prefix scripts/art ci
node --import tsx scripts/art/cli.ts doctor --live           # 설정 점검 + 한 장 시험 생성
node --import tsx scripts/art/cli.ts plan deep_sea            # 장수·뉴런 예상, 오늘 사용량
node --import tsx scripts/art/cli.ts run deep_sea             # 시안→후보 3개→검증→runs.json
node --import tsx scripts/art/cli.ts validate deep_sea
node --import tsx scripts/art/cli.ts verify deep_sea          # PC·폰·폰 가로 렌더 점검, runs.json에 기록(사진은 /tmp/art-verify)
# 후보를 PR로 올리면 Pages 배포 뒤 연구실 제작 센터에 나타남
node --import tsx scripts/art/cli.ts adopt deep_sea r001-A1   # OWNER 선택 뒤
```
시험용 그림(`ART_PIPELINE_FIXTURE=1`)은 `--out`을 임시 폴더로 줄 때만 실행되고 `art-packs/`에는 쓰지 못한다. 한 번의 심해 실행 예상은 약 54장·**약 5,600 뉴런**이라 하루 무료 할당(10,000)으로 **하루 1회** 정도다(재시도가 늘면 한도 9,000에서 멈춤).

## 9. 완전 자동화(OWNER 12-12 후속 지시, D-1332)

OWNER는 설정을 마친 뒤 **최종 후보만 비교·선택**한다. 이미지 파일을 내려받거나 올리지 않는다.

| 단계 | 자동화 | 한계 |
|---|---|---|
| 설정 점검 | `cli doctor [--live]`: 환경 변수, 호스트 접속, 토큰 유효, 선택적 한 장 시험 생성. 부족한 것을 한 줄 해결 방법과 함께 알려 주고 비밀 값은 출력하지 않는다 | 토큰 발급·저장은 OWNER만 가능 |
| 생성 | 방향 A/B/C × 시드 → 방향별 최고 시안 → 후보별 에셋 전체 | 무료 할당 한도에서 멈춤 |
| 평가·개선·재생성 | 측정 점수가 `limits.qualityTarget`(0.75) 미만이면 **실패한 항목을 문장으로 바꿔 프롬프트에 더해** 새 시드로 다시 생성(에셋당 `maxRetriesPerAsset` 2회, 개선 전용 재시도는 실행당 `maxImproveRetriesPerRun` 12회). 최고 점수 시도를 보관. 하드 실패(키색 잔여·빈 그림 등)는 별도로 재시도 | 임계값은 실제 그림으로 미보정 |
| 후처리 | 키색 제거·섬 제거·트림·맞춤·색 보정·시트 | |
| 애니메이션 | 자세 그림의 무게중심 정렬(`registerFrames`), 자세 사이 **디졸브 보간**으로 2~3자세를 8프레임 부드러운 루프로 확장(`tween:false`면 이전 방식), 평가 항목 `frame-drift`·`frame-size`·`loop-seam` | 움직임이 좋아 보이는지는 OWNER 판단 |
| 팩 구성 | 맵 파생·manifest·검증·텍스처 예산 | |
| 인게임 점검 | `cli verify <theme> [pack]`: 필요하면 개발 서버를 직접 띄워 PC·폰 세로·폰 가로에서 연구실에 팩을 올려 Lv.1~3·기존 보드판 비교 사진과 오류·화면 넘침·텍스처·호출 수를 기록, 제작 센터 카드에 "자동 렌더 점검 통과/문제 있음" 표시 | 소프트웨어 렌더라 시간 값은 폰 GPU와 무관(표시함) |
| 연구실 등록 | 후보 팩을 `art-packs/<theme>/`에 두고 PR로 올리면 연구실이 자동 발견(`import.meta.glob`). OWNER 조작 없음 | PR 병합은 기존 절차(독립 검증·CI) |
| 실행 주체 | Claude 세션이 실행하고 PR을 연다. CI 워크플로로 만들지 않는다: 투기 브랜치 쓰기 권한과 시크릿 노출 면을 새로 여는 일이라 D-1203상 OWNER 승인 사항이다 | 세션이 없는 때는 실행되지 않음 |

실행 순서: `doctor --live` → `run deep_sea` → `verify deep_sea` → 후보 폴더만 커밋해 PR(후보 8MB·테마 40MB 이하) → 병합·배포 → OWNER가 연구실에서 비교·선택 → `adopt`. 심해를 검증한 뒤 11종·나머지 보드판은 테마 파일과 연구실 `THEMES`를 추가해 같은 순서로 확장한다.

## 10. 무료 할당 효율화와 자동 이어 하기 (OWNER 12-13 후속, D-1333)

1회차 실측(대시보드 10,060뉴런: klein 8,580·schnell 1,480)에서 klein 생성 크기와 재시도가 비용 대부분이었다. 그래서 같은 품질을 더 적은 호출로 얻는 쪽으로 바꿨다. 줄인 양은 실제 실행 뒤 `cli usage`로 재고, 지금 숫자는 추정이다.

| 방법 | 내용 |
|---|---|
| 작게 생성 | `genDims`: 최종 크기의 2배(256 단위 올림, 512~1024), 에셋 자체 비율. 512×512 한 장이 1024×1024 한 장보다 타일이 적다 |
| 배경 제거 복구 | `cutOutBest`: 같은 원본 그림에 키색 제거·가장자리 flood fill·키 없는 flood fill을 모두 적용해 가장 잘 나온 것을 고른다. 배경 제거 실패는 **재생성하지 않고** 후처리로 복구 |
| 공통 소품 재사용 | 조명 덮개·입자 같은 중립 그림은 실행당 1회 생성해 후보 3개가 같이 쓴다(`share:false`로 끌 수 있음) |
| 이어 하기 캐시 | 성공한 원본 답은 작업 폴더에 저장해 `--resume <runId>`가 무료로 재생. 실패한 에셋만 새로 호출 |
| 사용량 기록 | 호출마다 모델·크기·참조 수·추정 뉴런·결과를 `runs.json`에 기록. `cli usage [--by model|size|asset]`, `--calibrate <model> <대시보드 뉴런>`으로 추정 계수를 맞춘다 |
| 실패 학습 | 에셋 종류별 실패 검사를 기록해 다음 실행 첫 시도의 프롬프트에 반영(`learnedHints`: 6회 이상 시도 중 40% 이상 실패한 검사만). 같은 실패를 다시 사지 않는다 |
| 공개 기준 | `cli publish <theme>`: 점수 `publishMinScore`(0.65) 미만이거나 렌더 점검 문제가 있는 후보는 연구실에 올리지 않는다. 주관 품질 판단이 아니라 객관 기준 |

### 대기열과 복구
- 대기열은 `art-pipeline/queue.json`(11개 테마 순서, 테마당 최대 `maxRunsPerTheme` 2회). `cli auto`가 실행→(필요하면 이어 하기)→`verify`→`publish`를 이어 간다. 오늘 남은 한도가 600뉴런 미만이면 멈추고 `AUTO_STATE {state, resumeAt, next}`를 출력한다(`waiting_quota`면 다음 UTC 00:00 이후).
- **예약**: 세션은 매 실행이 끝날 때 다음 UTC 00:10에 `send_later`를 다시 건다(한 번에 한 개). 등록은 `list_triggers`로 확인한다(12-13 확인: `trig_01RX13YADaBQk53rBGWFn6x2`, 12-14T00:10Z).
- **복구**: 예약이 실패하거나 세션이 사라져도 상태는 파일에 있다. `runs.json`(진행·사용량), 작업 폴더(원본 캐시), `queue.json`, 작업 기록 `next_steps`와 프로젝트 메모리의 한 줄 명령만 있으면 새 세션이 `cli doctor --live` → `cli auto`로 이어 간다. 하루 이상 반응이 없으면 코디네이터가 같은 명령을 새 스레드에 줄 수 있다.
- **한도 시계는 제공자의 답이 기준(12-14 실측)**: 12-14 00:18Z에 Workers AI가 "무료 할당 소진"(429)으로 거절했는데 대시보드의 "오늘"은 2.7k뉴런이었다(전날 1회차 10,060 + 오늘 2.7k ≈ 최근 24시간 12.76k). 초기화가 정확히 00:00 UTC가 아니거나 24시간 이동 창일 가능성이 있어 **아직 모른다**. 그래서 거절은 `QuotaExhaustedError`로 즉시 멈추고(거절된 호출은 장부에서 되돌림, 재시도 안 함), 실행 기록에 `quotaHitAt`을 남기며, `cli auto`는 거절 기록이 있으면 시작 전에 256px 한 장(수 뉴런)으로 **탐침**한 뒤 풀렸을 때만 진행한다. 막혀 있으면 `AUTO_STATE.recheckAt`(약 3시간 뒤)에 다시 본다. **관측(12-14)**: 00:18Z 거절, 00:40Z·08:40Z 탐침 거절, 12:40Z 탐침 성공 → 풀린 시각은 08:40~12:40Z 사이(전날 소진 ~08:26Z). 이후 심해 이어 하기(캐시 19회 무료 재생)+바다 한 번에 실행해 추정 약 7,600뉴런, 화산은 안전 한도 9,000에서 멈춤. 정확한 풀린 시각은 아직 모르므로 탐침을 08:40Z·12:40Z·00:10Z 세 번 두고 결과로 좁힌다.
- 불완전한 후보(에셋 생성 실패)는 `missing`에 기록되어 `publish`가 올리지 않는다(12-14: 거절로 3개 오버레이가 빠진 B1을 걸러냄).
- 한도 계산: 하루 10,000뉴런 중 안전 한도 9,000, 테마 1개 ≈ 한도 안 1~2회차이므로 11종은 대략 11~15일(추정). 실사용 측정 뒤 갱신한다.

## 8. 후속 후보 (이 PR 범위 밖)
- 11종 확장: 테마 파일과 연구실 `THEMES`는 추가됨(§10). 남은 것은 실제 생성과 OWNER 선택.
- 연구실 버튼으로 바로 생성: Worker에 Workers AI 바인딩(`wrangler.toml` `[vars]` 밖 변경 → 수동 Worker 승인)과 후보 저장소(KV/R2)가 필요하다. 지금은 세션에서 실행해 PR로 올리는 방식이 승인 없이 가능한 최대 자동화다.
- 깊이 추정 모델·rembg 보조 단계, 팩 환경음 재생.
