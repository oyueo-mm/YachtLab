# DOMAIN-2 — yachtdicelab.app 이전 설계·실행 계획

상태: 설계 확정, 구현 진행 중(2026-12-01). 결정 D-690~D-699, 작업 기록 [DOMAIN-2](../context/tasks/DOMAIN-2.json). 앞선 조사는 [DOMAIN-INFRA-1](./DOMAIN-INFRA-1.md)(후보 `yachtlab.app`, D-550~554)이며, 이 문서는 **OWNER가 확정한 `yachtdicelab.app`(Cloudflare Registrar 구매 완료, 2026-12-01)** 기준으로 그 설계를 갱신한다. 브랜드 표기 교체(BRAND)·공식 이메일(EMAIL)·검색 최적화(SEO)·법률(LEGAL)은 별도 트랙이며, 이 문서는 도메인·인프라·데이터 이전만 다룬다.

## 1. 결론

| 대상 | 현재 | 목표 |
|---|---|---|
| 사이트(정적 앱) | GitHub Pages `https://oyueo-mm.github.io/YachtLab/` | **`https://yachtdicelab.app/`** — 새 Cloudflare Worker `yachtdicelab-site`(정적 자산, Workers Free) |
| `www` | 없음 | `https://www.yachtdicelab.app/*` → `https://yachtdicelab.app/$1` 301 (Redirect Rule) |
| 게임 서버 | `https://yachtlab-online.hoho96385210.workers.dev` | **`https://api.yachtdicelab.app`** 사용자 도메인(같은 Worker `yachtlab-online`, workers.dev 주소는 유지) |
| 관리자 콘솔 | Worker 주소 `/admin/`, 패스키 RP ID = `yachtlab-online.hoho96385210.workers.dev` | **그대로 유지**. `api.yachtdicelab.app`에서는 관리자 경로를 닫는다(§5-3) |
| 기존 주소 | Pages | 이전 검증 전까지 **전체 앱 그대로 유지**, 검증 뒤 "이사 + 리디렉션" 빌드로 교체(§6), 앱 폐쇄는 하지 않는다 |

Worker 이름 `yachtlab-online`은 바꾸지 않는다(D-691). 이름을 바꾸면 새 Worker가 되어 Durable Object 데이터(계정·재화·전적)가 따로 남는다. 내부 저장소 이름·데이터 식별자(`yachtlab.*` 저장소 키, `guest` 해시 접두사 등)도 바꾸지 않는다. 필요 없는 마이그레이션은 하지 않는다.

## 2. 왜 이 구조인가

- **사이트를 GitHub Pages에 두고 사용자 도메인만 붙이는 안은 채택하지 않는다.** 프로젝트 사이트에 사용자 도메인을 붙이면 `oyueo-mm.github.io/YachtLab/`이 서버에서 새 도메인으로 301 이동한다. 기기 저장소(localStorage)는 출처별이라, 이동 전에 코드를 실행할 기회가 없어 손님 지갑 키·기기 전적이 새 주소에서 사라진다. 또 Pages 약관은 상거래 중심 사이트를 제한하는데 이 서비스는 보상형 광고·꾸미기 판매를 준비 중이다(D-551).
- **별도 사이트 Worker**: 게임 Worker와 사이트를 합치면 사이트 배포가 Worker 보호 장치(D-143)에 묶이고, 관리자 콘솔과 게임이 같은 출처가 되어 D-451(관리자 출처 분리)이 깨진다. 사이트 Worker는 코드 없이 정적 자산만 서비스해 공격면이 없다(요청 무료·무제한).
- **API는 `api.` 하위 도메인**: 사이트와 같은 사이트(eTLD+1)라 3자 쿠키·ITP 문제가 없고, Google OAuth 동의 화면에 자기 도메인이 보이며, 나중에 workers.dev 주소를 폐기할 수 있다.
- 비용: 추가 0원(Workers Free 유지, 정적 자산·사용자 도메인 무료, 인증서 자동). 유료 기능은 쓰지 않는다.

## 3. 검토 항목별 결론

| 항목 | 현재 | 이전 시 처리 |
|---|---|---|
| HTTPS | Pages·workers.dev 자동 | Workers 사용자 도메인이 인증서를 자동 발급·갱신. `.app`은 HSTS 사전 로드 목록(브라우저가 HTTPS 강제) |
| DNSSEC | 해당 없음 | OWNER가 Cloudflare 대시보드에서 켠다. 상태 `Active` 확인은 OWNER 조작 후 Claude가 `dig`/DoH로 검증(§8) |
| DNS | 해당 없음 | Cloudflare가 존·네임서버 관리(Registrar 구매 시 자동). Worker 사용자 도메인은 DNS 레코드를 자동 생성한다. EMAIL 트랙의 MX·SPF(TXT 1개)·DMARC와 겹치지 않는다 |
| CORS·출처 | `ALLOWED_ORIGINS = "https://oyueo-mm.github.io"` | 쉼표 목록에 `https://yachtdicelab.app` 추가(GitHub 출처는 이사 셸이 `/api/move`를 부르므로 유지). WebSocket 업그레이드도 같은 목록 |
| Google OAuth | 콜백 `<요청 호스트>/auth/google/callback`, 돌아갈 곳 `APP_URL` 하나 | ① 콘솔에 `https://api.yachtdicelab.app/auth/google/callback` 추가(기존 유지). ② **로그인 시작 때 돌아갈 앱 주소(`ret`)를 서버가 허용 출처 목록으로 검증해 봉인 쿠키에 담는다**(D-692). 로그인 상태(`sessionStorage`)가 출처별이라, 시작한 출처로 돌아와야 교환이 된다. 두 출처가 함께 서비스되는 기간에도 로그인이 각자 완결된다 |
| 쿠키 | 세션은 Bearer 토큰(localStorage), 쿠키는 로그인 중 10분짜리 봉인 쿠키뿐 | 호스트 전용 쿠키라 `api.` 호스트에서 시작·콜백이 같은 호스트면 그대로 동작. 사이트 쿠키 없음 |
| WebSocket | `wss://<workers.dev>/…` | `wss://api.yachtdicelab.app/…`, 출처 검사는 `ALLOWED_ORIGINS` |
| 관리자 패스키 | RP ID = Worker 호스트(코드 `url.origin` 기준) | 유지. `api.` 호스트로 접근하면 RP가 달라져 등록된 패스키를 쓸 수 없으므로 `ADMIN_HOST`(변수)와 다른 호스트의 관리자 경로는 404(D-693). 재등록 불필요 |
| PWA | 범위 `./`, SW `BASE_URL/sw.js` | 새 출처에서 새로 설치(출처 단위). 매니페스트는 상대 경로라 `base`만 바꾸면 된다. 기존 설치 사용자는 새 주소로 이동 후 재설치 안내 |
| 초대·관전 링크 | `location` 기준 생성 | 새 주소에서 자동으로 새 링크. 옛 링크(`?room=`·`?watch=&k=`)는 이사 셸이 쿼리·해시를 보존해 이동 |
| 저장소 데이터 | `yachtlab.*` localStorage(손님 키·전적·설정·세션·좌석 토큰 등) | **이사 흐름**(§4) |
| 정적 페이지·SEO | `oyueo-mm.github.io/YachtLab` 하드코딩 50여 곳 | 사이트 빌드 때 치환(§7). 콘텐츠·canonical은 SEO·BRAND 트랙이 확정 |
| 기본 경로 | Vite `base: "/YachtLab/"` | 사이트 빌드는 `/`(환경변수 `SITE_BASE`), 기본값은 기존 유지 |
| 상표·법률 | — | 이 문서 범위 밖(LEGAL) |

## 4. 데이터 이전: 종단 암호화 "이사" 흐름 (D-694)

localStorage는 출처마다 따로라 주소만 바꾸면 손님 지갑 키(`yachtlab.guest.v1`)·기기 전적·설정·좌석 토큰이 새 주소에서 사라진다(회원 계정·재화·인벤토리·전적은 서버에 있어 다시 로그인하면 이어진다. 로그인 식별자는 출처와 무관한 Google `sub` 해시). 한 출처의 저장소는 다른 출처가 읽을 수 없고, 교차 출처 iframe은 저장소 분할(partitioning)로 빈 저장소를 보므로 쓸 수 없다. URL 조각(`#`)에 직접 싣는 방식은 브라우저별 길이 한도가 불확실하다. 그래서:

1. **옛 출처**(이사 대상 빌드)가 `yachtlab.`·`yachtlab-` 접두사 키를 모은다. **로그인 세션(`yachtlab.session.v1`)·관리자 키(`yachtlab.admin.*`)·이사 기록은 옮기지 않는다.** 같은 출처를 쓰는 다른 사이트(github.io 공유)의 키는 접두사로 걸러진다. 비어 있으면 서버를 쓰지 않고 그냥 이동.
2. 무작위 256비트 키 `K`로 AES-GCM 암호화(gzip 후), 서버에 **암호문만** 올린다: `POST /api/move` → `{id}`(10분·1회용·최대 약 700 KB). 서버는 평문·`K`를 알 수 없다.
3. `https://yachtdicelab.app/<경로><쿼리>#move=<id>.<K>`로 `location.replace`. `#` 조각은 어떤 서버에도 전송되지 않는다.
4. **새 출처**가 부팅 전에 `POST /api/move/take {id}`로 암호문을 받아(즉시 삭제) 복호화하고, 이미 있는 키는 덮어쓰지 않은 채 없는 키만 쓴다. 충돌 키가 있으면 이사 전 값을 `yachtlab.moved.backup.v1`에 보관한다. 주소창에서 `#move=`는 즉시 지우고 원래 해시(`#online` 등)를 복원한다.
5. 새 출처가 이미 가진 값은 유지하고 이사 전 값은 `yachtlab.moved.backup.v1`에 남긴다(위 4). 단 **아직 게임 기록이 하나도 없는 새 출처**(방금 만들어진 빈 손님 정체성·기본 설정뿐)에서 옛 주소가 직접 이동해 온 경우에는 옛 값이 이기고, 교체된 새 값은 같은 백업 키의 `replaced`에 남긴다(새 주소를 먼저 열어 본 사람의 실제 지갑 키가 가려지지 않게). 일부 값이 너무 커서 실을 수 없으면 일부만 옮기지 않고 이동 자체를 하지 않는다(옛 주소에 그대로 남음). **옛 출처의 데이터는 지우지 않는다**(롤백·재시도). 실패하면 옛 출처는 평소처럼 앱을 계속 연다(이사는 "되면 이동, 안 되면 그대로").

보안: 서버는 암호문만 10분 보관 후 삭제, 목록·조회 API 없음, 비율 제한, 출처 검사(허용 출처만). **세션을 옮기지 않는 이유**: `#move=` 링크는 누구나 만들 수 있는 암호문을 가리킬 수 있어(출처 헤더는 비브라우저가 위조 가능), 세션을 옮기면 링크 하나로 남의 계정에 로그인된 상태를 심을 수 있다. 이사 뒤에는 Google 로그인을 한 번 누르면 된다(계정·재화·전적은 서버). 손님 키(`yachtlab.guest.v1`)는 손님 지갑의 소유 증명이라, 남이 만든 링크로 손님 키를 심으면 그 사람이 지갑을 쓰게 된다. 그래서 **새 출처는 이전 주소에서 바로 이동해 온 경우(`document.referrer`의 출처가 옛 주소 목록 `MOVE_SOURCES`)에만 묻지 않고 적용하고, 그 밖의 `#move=` 링크는 "이전 주소의 기록을 가져올까요?" 확인(`src/move/prompt.ts`)을 거친 뒤에만 서버에서 받아 적용한다**(건너뛰면 서버에서 받지도 않는다). 옛 출처 빌드는 남이 준 `#move=` 해시를 새 주소로 전달하지 않는다(단순 리퍼러 검사를 우회하는 중계 방지). 이미 값이 있는 키는 덮어쓰지 않는다. 자격 증명(세션·손님 키)을 URL에 싣지 않는다는 기존 원칙(local.ts)을 지킨다. 조각의 `K`는 이미 삭제된 암호문만 풀 수 있다. 개인정보 처리방침 영향: 서버에는 식별 가능한 개인정보가 평문으로 저장되지 않는다.

## 5. Worker 변경 (고위험·수동 배포 1회)

1. `ALLOWED_ORIGINS`에 새 출처 추가(보호 입력).
2. 로그인 `ret` 파라미터(허용 출처 + 경로 검증, 봉인 쿠키에 보관, 콜백이 그곳으로 303). `APP_URL`은 `ret`이 없을 때의 기본값으로 남는다. 전환(P4)에서 `APP_URL`을 새 주소로 바꾼다(보호 입력).
3. `ADMIN_HOST`: 설정돼 있으면 그 호스트가 아닌 곳의 `/admin`·`/api/admin` 요청은 404. (미설정이면 기존 동작.)
4. `POST /api/move`(저장·분당 10회)·`POST /api/move/take`(꺼내기·분당 30회), `POST /api/move/take`: 기존 `RoomDirectory` Durable Object의 SQLite 테이블에 암호문 1건(만료·1회용). 새 리소스·바인딩·마이그레이션 없음(Workers Free 유지).
5. `api.yachtdicelab.app` 사용자 도메인은 OWNER가 대시보드에서 연결(§8). `wrangler.toml`에는 선언하지 않는다(토큰에 존 권한을 주지 않기 위해, D-695).

변경은 `release-guard:auth` 블록·보호 변수를 건드리므로 자동 배포가 멈추고 `worker-production-approval` 수동 승인 1회로 배포한다. 코드는 두 출처에 모두 안전하고(추가형) 이전 단계에서 동작이 바뀌지 않는다.

## 6. 단계와 롤백 (D-696)

| 단계 | 내용 | 기존 주소 영향 | 롤백 |
|---|---|---|---|
| P0 | OWNER: 존 확인, DNSSEC, 사용자 도메인 2개 연결 준비 | 없음 | — |
| P1 | 코드 PR(암호 이사 모듈·`SITE_BASE`·사이트 빌드·Worker 변경). 모두 **동작 변경 없음**(플래그·환경변수 미설정) | 없음 | PR 되돌림 |
| P2 | 사이트 Worker 배포(`yachtdicelab-site`, `*.workers.dev`로 먼저 시험) → OWNER가 `yachtdicelab.app`·`www`·`api.` 연결, Google 콜백 추가 → **수동 Worker 배포 1회** | 없음(Pages 그대로) | 사용자 도메인 분리·변수 원복 |
| P3 | 새 주소 실서비스 검증(Claude): 로그인·손님·온라인 2인 대전·초대·관전·이사 왕복·보안 헤더·DNSSEC·인증서. 이 동안 `noindex` | 없음 | — |
| P4 | 전환: Pages를 "이사 빌드"(`VITE_MOVE_TARGET`)로 재배포 — 이전 가능하면 새 주소로 이동, 아니면 기존 앱 그대로. `APP_URL`·canonical·sitemap·IndexNow 전환, `noindex` 해제(SEO와 조율) | 이동(저장소는 보존) | Pages에 직전 빌드 재배포(옛 출처 데이터는 지우지 않았음) |
| P5 | 30일 관찰: 이사 성공률·오류·검색 노출. 이후 workers.dev 공개 API 참조 정리(관리자는 유지) | — | — |

**기존 주소는 데이터 이전 검증(P3 통과) 전에는 닫지 않는다.** P4 이후에도 이사 빌드는 앱 전체를 포함하므로, 새 도메인이 장애여도 옛 주소가 앱으로 동작한다(이사 전 새 주소 상태를 `version.json` 점검으로 확인하고 불가하면 이동하지 않는다).

롤백이 의미하는 한계: 이미 새 출처로 이사한 사용자의 새 데이터는 옛 출처로 되돌아가지 않는다. 그 사용자는 새 주소를 계속 쓰고(주소가 살아 있는 한), 새 주소가 영구 장애일 때만 옛 주소의 보존된 데이터로 복귀한다.

## 7. 빌드·배포 (D-695)

- 사이트 빌드 `scripts/site/build-site.mjs`: `vite build`를 `SITE_BASE=/`·`VITE_ONLINE_SERVER_URL=https://api.yachtdicelab.app`·`VITE_SITE_URL=https://yachtdicelab.app/`로 실행한 뒤 텍스트 파일의 옛 주소를 새 주소로 치환(canonical·OG·JSON-LD·sitemap)하고 `404.html`을 루트 기준으로 보정, `_headers`(보안 헤더·캐시)를 만든다. 콘텐츠·브랜드 문구는 BRAND·SEO 트랙 산출물을 그대로 쓴다.
- 사이트 Worker `site/wrangler.toml`: 코드 없는 정적 자산, `not_found_handling = "404-page"`(소프트 404 방지, D-552), `workers_dev = true`(P2 시험용), 라우트 선언 없음.
- 배포 `deploy-site.yml`: `Test and deploy YachtLab`이 main에서 성공한 뒤(`workflow_run`) 같은 커밋을 **자격 증명 없는 `prepare`**에서 빌드 → 산출물 업로드 → `release` 작업(환경 `worker-production`, 기존 시크릿)이 `wrangler deploy`. 비상 정지 변수 `WORKER_PRODUCTION_DEPLOY_ENABLED`와 같은 값으로 멈춘다. 수동 실행(`workflow_dispatch`)도 게임 Worker 수동 배포처럼 **`github.ref == refs/heads/main`·`run_attempt == 1`일 때만** 두 작업이 돈다(다른 브랜치에서 실행하면 아무것도 게시하지 않음). release는 배포 전에 `scripts/site/check-site-config.mjs`로 `site/wrangler.toml`이 "`yachtdicelab-site`라는 이름의 정적 자산 전용 설정"인지 줄 단위로 검사하고(코드·바인딩·변수·경로·다른 이름·다른 폴더는 실패), `--name yachtdicelab-site`로 이름을 고정해 운영 토큰이 다른 Worker(`yachtlab-online` 등)를 덮어쓰지 못하게 한다. 사이트는 코드가 없어 게임 Worker의 보호 입력과 섞이지 않는다.
- 실서비스 검사 `scripts/online-live-check.ts`·`worker-public-checks`는 두 출처를 모두 점검하도록 확장한다(LESSONS L-02).

## 8. OWNER만 할 수 있는 조작 (총괄이 한 번에 취합)

| # | 조작 | 비용 | 시점 |
|---|---|---|---|
| 1 | Cloudflare 대시보드 → `yachtdicelab.app` → DNS → Settings → **DNSSEC 켜기**(상태 Active 확인). Registrar 구매 도메인은 DS가 자동 반영되는지 함께 확인 | 0원 | P0 |
| 2 | 기존 `WORKER_PRODUCTION_API_TOKEN`이 새 Worker 스크립트(`yachtdicelab-site`) 배포 권한(Workers Scripts: Edit, 계정 단위)을 가졌는지 확인. 가졌으면 변경 없음 | 0원 | P2 전 |
| 3 | 사이트 Worker 첫 배포 후 Workers & Pages → `yachtdicelab-site` → Settings → Domains & Routes → **Add → Custom domain**: `yachtdicelab.app`, `www.yachtdicelab.app` | 0원 | P2 |
| 4 | 같은 방식으로 `yachtlab-online` Worker에 **Custom domain `api.yachtdicelab.app`** 추가 | 0원 | P2 |
| 5 | Rules → Redirect Rules: `www.yachtdicelab.app/*` → `https://yachtdicelab.app/${1}` 301(보존: 경로·쿼리). 무료 한도 내 | 0원 | P2 |
| 6 | Google Cloud 콘솔 OAuth 클라이언트 → 승인된 리디렉션 URI에 `https://api.yachtdicelab.app/auth/google/callback` **추가**(기존 유지), 동의 화면 승인 도메인에 `yachtdicelab.app` | 0원 | P2 전 |
| 7 | `worker-production-approval` 수동 배포 승인 1회(§5) | 0원 | P2 |
| 8 | (검증용) 클라우드 환경 허용 호스트에 `yachtdicelab.app`, `www.yachtdicelab.app`, `api.yachtdicelab.app` 추가 — 총괄이 카드로 요청 | 0원 | P2 |
| 9 | (권고 점검) GitHub 저장소 Settings → Environments → `worker-production` → Deployment branches가 `main`만 허용인지 확인(API로 읽을 수 없었음). 이 워크플로는 이미 main만 통과시키지만 환경 규칙이 두 번째 잠금이다 | 0원 | P2 전 |
| 10 | Search Console·네이버 서치어드바이저 새 속성 소유 확인(DNS TXT는 Claude가 준비) | 0원 | P4 |

수동 배포 승인 외에는 클릭이 아닌 점검이다. Cloudflare·Google 콘솔은 Claude가 접근할 수 없다. 시크릿·토큰은 저장소에 두지 않는다.

## 9. 다른 트랙과의 경계

- EMAIL: Email Routing이 MX 3개·SPF TXT 1개(`include:_spf.mx.cloudflare.net`, `include:_spf.google.com`)·`_dmarc` TXT를 만든다. 이 문서의 DNS 작업은 사이트·API 레코드만 만들고 SPF는 건드리지 않는다. `public/.well-known/security.txt`(PR #319)는 사이트 빌드에 그대로 실려 새 도메인 `/.well-known/security.txt`가 된다(`Canonical:` 줄은 전환 때 추가).
- BRAND: 화면 문구·로고·매니페스트 이름은 BRAND 소관. 도메인 상수는 `src/site.ts`(`SITE_URL`·`SITE_HOST`)를 쓰고 하드코딩하지 않는다.
- SEO: 치환 단계는 임시 장치다. SEO 생성기가 새 도메인으로 직접 내보내게 되면 `build-site.mjs`의 치환을 지운다.
- LEGAL: 처리방침 시행일·문의처는 LEGAL 소관. 이사 흐름은 평문 개인정보를 서버에 저장하지 않는다(§4).

## 10. 결정

- D-690 공식 도메인은 `yachtdicelab.app`. 이전은 "사이트 Worker + `api.` 사용자 도메인 + 암호화 이사 + 기존 주소 유지·이동 빌드" 구조. D-550~551의 `yachtlab.app`을 대체한다(D-550~554는 조사 기록으로 유지).
- D-691 Worker 이름·저장소 키·내부 식별자는 바꾸지 않는다(DO 데이터 분리와 불필요한 마이그레이션 방지).
- D-692 로그인 `ret`: 시작한 출처로 돌아오게 하되 허용 출처 목록·경로 검증을 통과해야 한다. 열린 리디렉션이 없다.
- D-693 관리자는 workers.dev에 둔다. `ADMIN_HOST`가 설정되면 그 호스트 밖의 관리자 경로는 404.
- D-694 데이터 이사는 종단 암호화 일회용 암호문(서버는 평문·키를 모른다), 기존 키를 덮어쓰지 않음, 옛 데이터 미삭제.
- D-695 사이트 Worker는 코드 없는 정적 자산이며 별도 워크플로로 배포한다. 사용자 도메인은 대시보드에서 연결해 토큰에 존 권한을 주지 않는다.
- D-696 기존 주소는 P3 통과 전 폐쇄하지 않고, P4 이후에도 앱 전체를 담은 이동 빌드로 둔다. 새 주소가 불능이면 이동하지 않는다.
- D-697 Workers Free 유지, 신규 유료 서비스 없음. 위 §8은 모두 0원.
- D-698 이사는 이전 주소에서 바로 온 이동만 묻지 않고 적용하고, 그 밖의 `#move=`는 사용자 확인 뒤에만 적용한다. 옛 출처 빌드는 남의 `#move=`를 전달하지 않는다(독립 보안 검증 차단 B1).
- D-699 사이트 배포는 main 참조·1회 실행만, 배포 전 `site/wrangler.toml` 형태 검사와 `--name` 고정(독립 보안 검증 차단 B2). OWNER 확인 권고: `worker-production` 환경의 배포 브랜치 제한이 main인지.

## 11. 구현·검증 상태 (2026-12-01)

| 항목 | 위치 | 검증 |
|---|---|---|
| 암호화·이사 모듈 | `src/move/`(seal·transfer·preboot), `src/main.tsx`가 앱 시작 전에 `preboot()` | 단위 `tests/move-transfer.test.ts`(18, 신뢰 경로·확인·해시 비전달 포함), 브라우저 `tests/ui/domain-move.spec.ts`(4, 확인 창 포함; 두 출처 localhost·127.0.0.1, 실제 Worker) |
| 사이트 주소 상수 | `src/site.ts`(`VITE_SITE_URL`, 기본은 옛 주소 → 동작 변경 없음) | 빌드 |
| 기본 경로 | `vite.config.ts` `SITE_BASE` | `scripts/site/build-site.mjs`가 `/`로 빌드 |
| Worker | `worker/src/move.ts`, `index.ts`(`/api/move`·`ADMIN_HOST`), `accounts-api.ts`·`oidc.ts`(`ret`), `wrangler.toml`(`ALLOWED_ORIGINS`·`ADMIN_HOST`) | `tests/move-worker.test.ts`(wrangler dev, 실제 런타임), `tests/ci-worker-release.test.ts` |
| 사이트 Worker | `site/wrangler.toml`, `site/site.config.json` | 로컬 `wrangler dev`: 루트 200·없는 경로 404·`/guide`→`/guide/`·`version.json` CORS·보안 헤더·`noindex` |
| 배포 | `.github/workflows/deploy-site.yml`(prepare 자격 증명 없음 → release main·재실행 제한, 설정 형태 검사, 해시 검증, `wrangler deploy --name`) | `wrangler deploy --dry-run` 통과, `audit-workflows --strict`, `tests/ci-site-deploy.test.ts`. **실제 배포는 병합 뒤 첫 main 실행에서 확인** |
| 실서비스 검사 | `online-live-check.yml` 입력 `site_url`·`server_url`, `playwright.live.config.ts`(`LIVE_SITE_URL`) | P3에서 새 주소로 실행 |

아직 하지 않은 것(의도): `VITE_MOVE_TARGET`을 켠 이동 빌드 배포(P4), `APP_URL` 변경, `noindex` 해제(`site/site.config.json`의 `indexable`), CSP 헤더(인라인 JSON-LD·스타일 목록 정리 뒤 별도).

## 12. 도메인 교체 절차(2027년 `.com` 전환 대비, OWNER 12-01 요청)

공식 도메인 이름은 코드에 흩어 두지 않는다. 지금 이름이 적힌 곳은 아래뿐이고, 교체는 이 목록만 고치면 된다.

| 위치 | 값 | 교체 시 |
|---|---|---|
| `site/site.config.json` | `siteUrl`·`apiUrl`(빌드·canonical·sitemap·OG·공유 문구·서버 주소·배포 후 점검이 모두 여기서 읽음), `legacyUrl`·`legacyOrigin`(치환·CORS 대상인 "이전 주소") | 새 값으로 교체. 앱 코드(`src/site.ts`)는 빌드가 주입하는 `VITE_SITE_URL`만 본다 |
| `worker/wrangler.toml` `ALLOWED_ORIGINS` | 허용 출처 목록 | 새 출처를 **먼저 추가**(옛 출처는 이전 기간 동안 유지). Worker 변수 변경이라 수동 배포 대상 |
| Cloudflare 대시보드 | 사이트 Worker 사용자 도메인, `api.` 사용자 도메인, www 리디렉션 규칙 | 새 도메인으로 같은 방식으로 추가(옛 도메인은 이전 기간 동안 유지) |
| Google Cloud 콘솔 | 리디렉션 URI(`<api 호스트>/auth/google/callback`)·승인 도메인 | 새 값 **추가**(옛 값 유지) |
| `.github/workflows/deploy-site.yml` 공개 점검 단계 | 공식 주소 문자열(점검용) | 새 주소로 교체(다음 워크플로 변경 때 `site.config.json`에서 읽도록 바꿀 예정 — 워크플로 변경은 고위험이라 독립 검증이 필요해 이번엔 문서만) |
| `online-live-check.yml` 선택지 | 점검 대상 목록(선택 입력이라 설정 파일을 읽지 못함) | 새 주소를 선택지에 추가 |

옛 `.app` 주소에서 새 `.com`으로 데이터를 옮길 때는 §4 흐름을 그대로 쓴다: 옛 `.app` 빌드에 `VITE_MOVE_TARGET=<새 주소>`를 주고, 새 사이트가 믿는 이전 주소 목록 `MOVE_SOURCES`(`src/move/transfer.ts`)에 `.app`을 **그때 추가**한다. 미리 넣지 않는 이유: 도메인이 만료되어 제3자가 `.app`을 사들이면 그 사이트가 "믿는 이전 주소"가 되어 위조 링크 방어(D-698)가 무력해진다. 이전이 끝나면 목록에서 다시 뺀다. 갱신 일정(2027)에는 `.app` 만료일 전에 이전 기간을 끝내고 이 절차를 마친다.

## 13. 데이터 이전 대상 목록과 확인 방법(데이터 유실 방지, OWNER 12-01 최우선 지시)

| 종류 | 위치 | 이전 방식 | 확인 |
|---|---|---|---|
| 손님 지갑 소유 키(재화·아이템·강화·퀘스트·업적의 서버 쪽 열쇠) | 브라우저 `yachtlab.guest.v1` | 이사로 그대로 이동. 지갑 자체는 서버(키의 해시 기준)라 출처와 무관하게 이어짐 | `tests/move-transfer.test.ts`(키 일치·빈 새 출처 교체·기록 있는 새 출처 보존), 운영 이사 시험 |
| 기기 전적·1인·로컬 다인 기록·일일 기록·튜토리얼·설정·꾸미기·좌석 토큰·오프라인 보상 대기열·닉네임 등 `yachtlab.*`·`yachtlab-*` 전부 | 브라우저 localStorage | 이사로 이동(키 모양이 맞는 것 전부, 새 키가 생겨도 자동 포함) | `tests/move-inventory.test.ts`: 앱 소스가 쓰는 모든 저장소 키가 이사 대상이거나 이유가 적혀 있는지 + 전체 프로필(전적 500건 포함) 암호화 왕복 후 값 일치 |
| 로그인 세션 | `yachtlab.session.v1` | **이동하지 않음**(위조 링크로 남의 세션을 심는 것 방지). 새 주소에서 Google 로그인 1회 | 운영: OWNER가 새 주소 로그인 뒤 닉네임·재화·인벤토리 동일 확인(12-01) |
| 회원 계정·재화·인벤토리·강화·퀘스트·업적·전적·친구 | 서버(Google 계정 `sub` 해시 기준) | 이전 없음. 서버 데이터는 이번 변경에서 건드리지 않았고(추가 열·새 표만) 출처와 무관 | 운영: 위 로그인 확인, `ALLOWED_ORIGINS`에 새 출처 추가만 변경 |
| 탭 상태(로그인 진행·상점 복귀·최근 본 화면·그림자 품질 등) | sessionStorage | 이동하지 않음(탭이 닫히면 사라지는 임시 값) | 이유 목록 |
| **저장한 기보**(1:1 기보·다인전 기보, 사용자가 저장·이름 변경한 것) | IndexedDB `YachtLabReplays`·`YachtLabMultiReplays` | 이사로 이동. 암호화된 "부분"(같은 키, 한 덩어리 850 KB 이하, 필요하면 반으로 나눔, 최대 4개)으로 따로 올리고 본문이 부분 id를 적음. 새 출처는 앱의 검증기로 확인해 **이미 있는 기보는 덮어쓰지 않고** 없는 것만 저장. 기보를 읽지 못하거나 한 부분이라도 올리지 못하거나 한 기보가 너무 크면 이동하지 않고 옛 주소에 남음(부분 복사 금지). 새 출처에서 부분이 사라졌거나 저장에 실패하면 필수 데이터는 그대로 적용되고 `moved.v1`에 `replaysFailed`가 남으며, 기보는 옛 주소(`?nomove`)에 그대로 있음 | `tests/move-transfer.test.ts`(기보 왕복·분할·실패 시 이동 안 함·부분 누락), `tests/move-inventory.test.ts`(앱이 여는 IndexedDB 이름 분류·저장소 정의 일치), `tests/ui/domain-move.spec.ts`(실제 IndexedDB에 기록) |
| 리뷰 분석 캐시 | IndexedDB `YachtLabReview`(최대 16건) | 이동하지 않음: 저장된 기록에서 다시 계산되는 캐시 | 코드 확인 |
| 서비스 워커·Cache Storage | 브라우저 | 새 출처에서 다시 만들어짐(PWA는 새 주소에서 재설치) | |
| 쿠키 | 로그인 중 10분짜리 봉인 쿠키뿐 | 해당 없음 | |

기보가 많아도 한 보내는 사람의 보관함 점유는 5건(본문 1 + 부분 4)까지라(D-716) 그 이상이면 이동하지 않고 옛 주소에 남으며, 이때는 앱의 JSON 내보내기로 보존할 수 있다. 두 번째 이사가 같은 브라우저에 들어와도 `moved.backup.v1`은 첫 백업을 지우지 않고 합친다.

옛 주소의 저장소는 어떤 경우에도 지우지 않는다. 이동이 실패하거나 일부를 실을 수 없으면 옛 주소가 평소처럼 앱을 연다.
