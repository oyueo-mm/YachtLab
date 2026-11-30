# DOMAIN-1 · INFRA-1 — 독립 도메인과 호스팅 이전 (조사·설계)

상태: 조사·설계 완료, 구매·DNS·운영 변경 없음(2026-11-30). 결정 번호 D-550–554. 작업 기록 [DOMAIN-1](../context/tasks/DOMAIN-1.json).

## 1. 요약

- **추천 도메인: `yachtlab.app`** (미등록 확인, Cloudflare Registrar 첫해 약 $8.20·갱신 약 $14.20). 대안 `onlineyacht.app`(화면 브랜드 "Online Yacht"와 일치), 방어용 선택 `yachtlab.kr`.
- **추천 호스팅: Cloudflare Workers 정적 자산**(새 사이트 Worker) + 기존 게임 Worker에 `api.yachtlab.app`. 추가 비용 0원(Workers Free 유지, 정적 자산 요청은 무료·무제한).
- **핵심 위험은 기기 데이터**: localStorage는 출처(origin)마다 따로라 주소만 바꾸면 손님 지갑 키(`yachtlab.guest.v1`)·기기 기록·설정이 새 주소에서 사라진다. 이전 전에 1회용 코드로 옮기는 "이사" 흐름을 먼저 만든다(§5).
- **관리자 콘솔은 workers.dev에 그대로 둔다**: 패스키 RP ID가 Worker 호스트명에 묶여 있어 옮기면 재등록이 필요하다(D-451).

## 2. 도메인 후보 (D-550)

등록 여부는 2026-11-30 GitHub Actions 러너에서 레지스트리 RDAP·WHOIS로 조회했다(클라우드 세션은 RDAP 호스트 차단). 미등록이라도 레지스트리 프리미엄 가격일 수 있어 구매 화면에서 최종 확인한다.

| 도메인 | 상태 | 비고 |
|---|---|---|
| yachtlab.com | 등록됨 (GoDaddy, 2014–, 만료 2027-04-02) | 구매 불가(매입 협상만 가능, 비추천) |
| yachtlab.net | 등록됨 (Tucows, 만료 2027-03-01) | 불가 |
| yachtlab.io | 등록됨 (WHOIS: InternetX) | 불가 |
| **yachtlab.app** | **미등록** (Google Registry RDAP: not found) | 추천 |
| yachtlab.dev | 미등록 | 개발자 느낌, 게임 브랜드엔 약함 |
| yachtlab.games | 미등록 (Identity Digital RDAP: 404) | 가격 미확인, 갱신가 높은 편 |
| yachtlab.gg | 미등록 (WHOIS NOT FOUND) | Cloudflare Registrar 미지원 |
| yachtlab.co | 미등록 (WHOIS NOT FOUND) | .com 오타 유입·혼동 |
| yachtlab.kr | 미등록 (KRNIC WHOIS) | 국내 방어용 선택 |
| onlineyacht.com | 등록됨 (NameBright, 2006–) | 불가 |
| onlineyacht.app · .gg · .kr | 미등록 | 화면 브랜드와 일치하는 대안 |
| yachtdice.com | 등록됨 (2026-11-03 신규) | 불가 |
| yachtdice.app · .gg · .io · .games · .net · .online | 미등록 | 일반명사라 상표·브랜드 보호 약함 |
| playyacht.com | 등록됨 (Gabia) | 불가 |

`.app`·`.dev`는 HSTS 사전 로드 TLD라 HTTPS가 강제된다(이 서비스는 이미 HTTPS 전용이라 이점). gTLD라 국가 한정 신호가 없어 다국어 확장(LANG-1)·hreflang과도 맞는다. `.kr`은 국내 신뢰감은 있지만 해외 검색에선 한국 지역 신호가 된다.

## 3. 등록 업체 비교

가격(USD, 첫해/갱신)은 제3자 집계라 구매 화면 가격이 우선이다. 출처: [Porkbun .app 비용 계산(2026-11-29 집계)](https://porkbun.com/about/domain-cost-calculator/app.txt), [domaindetails](https://domaindetails.com/registrars/cheapest), [Dynadot](https://www.dynadot.com/ko/domain/prices?price_level=1), [Cloudflare TLD 목록](https://www.cloudflare.com/tld-policies/), [Cloudflare Registrar 문서](https://developers.cloudflare.com/registrar/).

| 업체 | .app | .com | 보안·DNS | 메모 |
|---|---|---|---|---|
| **Cloudflare Registrar** | $8.20 / $14.20 | $10.44 / $10.44 | WHOIS 비공개 기본, DNSSEC 1클릭 무료, 레지스트리 원가 갱신 | Cloudflare 네임서버 필수 → Workers 사용자 도메인 조건과 일치. .gg·.kr 미지원 |
| Porkbun | $8.75 / $14.93 | 약 $11 | WHOIS 비공개 무료 | 이후 Cloudflare로 네임서버 위임 필요 |
| Namecheap | $7.68 / $23.18 | $5.98 / $13.98 | 비공개 무료 | 첫해 할인 후 갱신가 상승 |
| Dynadot | 미확인 | $11.62 / $11.62 | | |
| 가비아(.kr) | — | — | 국내 업체 | .kr 가격은 구매 화면 확인(미조회) |

추천: **Cloudflare Registrar**. Workers 사용자 도메인은 Cloudflare가 네임서버를 관리하는 영역만 지원하므로 등록·DNS·인증서·Worker가 한 계정에 모이고 갱신가가 원가다. 5년 총비용(.app) 약 $65.

## 4. 호스팅 비교 (D-551)

| 대안 | 상업 운영 | 무료 제약 | 판단 |
|---|---|---|---|
| GitHub Pages(현재) + 사용자 도메인 | [약관상](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) 주로 상거래·SaaS 목적 사이트 금지 | 1 GB, 월 100 GB 소프트 한도, 헤더(CSP 등) 설정 불가 | 수익화(ADS-1·PAYMENT-1) 전에 떠나야 함. 사용자 도메인 연결 시 github.io가 즉시 자동 이동해 기기 데이터 이사 기회가 없음 |
| Cloudflare Pages | 가능 | 월 500 빌드, 2만 파일, 파일당 25 MiB | 가능하나 Cloudflare가 Workers로 이전 안내 중, DO는 우회 연결 |
| **Cloudflare Workers 정적 자산** | 가능 | [정적 자산 요청 무료](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/), `_headers`·`_redirects` 지원 | **추천**. 기존 Worker·DO와 같은 플랫폼, 헤더로 CSP 적용 가능 |
| Vercel Hobby / Netlify | Vercel Hobby는 비상업 한정 | | API가 이미 Cloudflare라 이점 없음 |

설계: 새 Worker `yachtlab-site`(정적 자산 전용, `run_worker_first`는 옛 경로 `/YachtLab/*`만) → `yachtlab.app`, `www`는 리디렉션 규칙. 게임 Worker `yachtlab-online`에 `api.yachtlab.app` 사용자 도메인 추가. 사이트를 별도 Worker로 둔 이유: 게임 Worker의 배포 보호(D-143) 대상과 섞지 않아 사이트 배포는 계속 자동이다.

## 5. 호환성 검토

| 항목 | 현재 | 이전 시 |
|---|---|---|
| 기기 저장소 | `yachtlab.*` localStorage 30여 키(손님 키, 기기 기록, 설정, 세션 토큰) | 출처가 바뀌면 비어 있음 → **이사 흐름 필요**(아래) |
| 로그인 세션 | 베어러 토큰(`yachtlab.session.v1`), 쿠키 아님 | 쿠키 문제 없음. 이사 때 기존 1회용 로그인 코드(`#login=` 교환)로 새 출처에 새 세션 발급 |
| Google OAuth | 콜백 `<Worker 출처>/auth/google/callback`, 돌아갈 곳 `APP_URL` | `api.yachtlab.app` 콜백을 Google 콘솔에 **추가**(기존 유지), `APP_URL` 변경 |
| CORS | `ALLOWED_ORIGINS=https://oyueo-mm.github.io` | 이전 기간엔 두 출처 모두 허용 |
| 관리자·패스키 | workers.dev `/admin/`, RP ID = Worker 호스트 | 그대로 유지(재등록 불필요). 옮기려면 별도 결정 |
| 초대·관전 링크 | `location` 기준 생성(`?room=`, `?watch=&k=`) | 새 주소에서 자동으로 새 링크. 옛 링크는 리디렉션으로 보존 |
| 공유 이미지 문구·SEO | `SHARE_URL`, canonical, sitemap, 정적 안내 11쪽에 `oyueo-mm.github.io/YachtLab` 하드코딩 | `SITE` 상수 한 곳으로 모아 빌드 시 주입 |
| PWA | 범위 `./`, SW 등록 `BASE_URL` 기준 | 새 출처에서 재설치 필요(설치 사용자에게 안내) |
| 기본 경로 | Vite `base: "/YachtLab/"` | `/` |

**이사 흐름(설계)**: ① github.io 앱이 허용 목록 키만 묶어 `POST /api/move`(Worker, 240 KB 상한, 비율 제한) → 10분·1회용 코드. ② `https://yachtlab.app/?move=<코드>` + 원래 쿼리·해시로 `location.replace`. ③ 새 출처가 코드를 즉시 교환하고 `history.replaceState`로 지움. 새 출처에 이미 데이터가 있으면 덮어쓰지 않고 선택을 묻는다. 세션 토큰은 옮기지 않고 1회용 로그인 코드로 새 세션을 만든다. 손님 지갑은 서버에 있어 손님 키만 옮기면 이어진다. 옛 출처 데이터는 지우지 않는다(롤백 대비).

## 6. 격리 검증 (2026-11-30, 로컬만)

- `vite build --base=/` 성공(6.7 MB, 80 파일, 5 MB 넘는 파일 없음).
- 로컬 `wrangler dev`에 정적 자산 + 옛 경로 301 Worker를 띄워 Playwright(390×844)로 확인: 루트 200, 앱 렌더, SW 범위 `/`, `/YachtLab/?room=ABCD#online` → `/?room=ABCD#online`, `/YachtLab/?watch=S1&k=K1#spectate` → 쿼리·해시 보존, `/YachtLab/guide/` → `/guide/` 200, 자산 4xx 0건, 페이지 오류 0건.
- 발견: SPA 대체 응답(`single-page-application`)은 없는 주소도 200을 돌려 검색엔진 소프트 404가 된다. 앱은 해시 라우팅이라 `not_found_handling = "404-page"`로 한다(D-552).
- 빌드 산출물에 `oyueo-mm.github.io/YachtLab` 하드코딩 50여 곳(정적 안내 11쪽, 공유·일일 카드 번들) → 상수화 필요.

## 7. 이전·롤백 계획 (D-553)

| 단계 | 내용 | 중단 | 롤백 |
|---|---|---|---|
| P0 | OWNER 도메인 구매(Cloudflare), DNSSEC 켬 | 없음 | — |
| P1 | 코드 준비 PR: `SITE` 상수화, base 빌드 변수, `/api/move`·이사 화면, 사이트 Worker 설정, 실서비스 검사 스크립트(L-02) | 없음 | PR 되돌림 |
| P2 | `yachtlab.app` 소프트 오픈(noindex), `api.yachtlab.app` 연결, `ALLOWED_ORIGINS`·`APP_URL`·Google 콜백 추가 — 수동 배포 1회 | 없음(github.io 그대로) | 사용자 도메인 분리, 변수 원복 |
| P3 | 새 주소 실서비스 검증: 로그인·손님·온라인 대전·초대·관전·관리자·이사 | 없음 | — |
| P4 | 전환: github.io를 "이사+리디렉션" 셸로 배포, canonical·sitemap·IndexNow를 새 도메인으로, Search Console·네이버 서치어드바이저 새 속성 등록 | 리디렉션 1회 | github.io에 직전 전체 앱 빌드 재배포(옛 데이터는 지우지 않았음) |
| P5 | 30일 관찰(이사 성공률·오류·검색 노출), 이후 workers.dev 공개 API 참조 제거 | 없음 | — |

검색: github.io 하위 경로 속성은 Search Console 주소 변경 도구 대상이 아니다(도메인 루트 속성 전용). canonical + JS 리디렉션 + 새 sitemap + IndexNow로 이전 신호를 준다. 순위가 일시 흔들릴 수 있다.

## 8. OWNER가 할 일과 비용 (D-554)

| # | 조작 | 비용 | 시점 |
|---|---|---|---|
| 1 | 도메인·업체 승인: `yachtlab.app` @ Cloudflare Registrar (선택: `yachtlab.kr` 국내 업체) | 약 $8.20 첫해, 약 $14.20/년 갱신(+ .kr 선택 시 별도) | 지금 |
| 2 | Cloudflare 대시보드 → Domain Registration → Register Domains에서 구매, 자동 갱신 켬, DNSSEC 켬(Worker와 같은 계정) | 위와 동일 | 승인 후 |
| 3 | 배포용 Cloudflare API 토큰에 `yachtlab.app` 영역 한정 권한 추가(Zone: Workers Routes Edit, DNS Edit) — 또는 대시보드에서 사용자 도메인 2개를 직접 연결 | 0원 | P2 전 |
| 4 | Google Cloud 콘솔 OAuth 클라이언트에 `https://api.yachtlab.app/auth/google/callback` 추가, 동의 화면 승인 도메인에 `yachtlab.app` 추가 | 0원 | P2 전 |
| 5 | `worker-production-approval` 수동 배포 1회 승인(사용자 도메인·`ALLOWED_ORIGINS`·`APP_URL`은 보호 입력) | 0원 | P2 |
| 6 | Search Console·네이버 서치어드바이저 새 도메인 소유 확인(DNS TXT는 Claude가 준비) | 0원 | P4 |

호스팅 추가 비용 0원(Workers Free 유지). 이후 유료 전환이 필요해지면 LOAD-1 결과로 따로 요청한다.

## 9. 결정

- D-550 도메인 추천 `yachtlab.app`, 업체 Cloudflare Registrar. 근거: 미등록 확인, 저렴한 첫해·원가 갱신, Workers 사용자 도메인의 Cloudflare 네임서버 조건 충족, gTLD 글로벌 적합. 구매는 OWNER 승인.
- D-551 호스팅은 Cloudflare Workers 정적 자산(별도 사이트 Worker). 근거: GitHub Pages 약관의 상업 운영 제한, 헤더 설정 불가, 기존 Worker와 같은 플랫폼, 추가 비용 0원.
- D-552 정적 자산 미존재 경로는 404 페이지로 응답(SPA 대체 금지). 근거: 해시 라우팅이라 대체가 필요 없고 소프트 404 방지.
- D-553 전환 전 기기 데이터 이사(1회용 코드), 관리자는 workers.dev 유지, 옛 출처 데이터 미삭제, 단계별 롤백. 근거: localStorage 출처 분리, 패스키 RP ID 고정, 비가역 손실 방지.
- D-554 OWNER 조작 묶음(§8)과 비용. 승인 전 구매·DNS·운영 변경 없음.
