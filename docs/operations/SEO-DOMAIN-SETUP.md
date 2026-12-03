# 새 도메인 검색엔진 등록 절차 (BRAND-2, D-720)

코드·사이트 쪽 신호(canonical·og:url·sitemap·JSON-LD·IndexNow 설정)는 `https://yachtdicelab.app/` 기준으로 맞춰져 있다. 아래는 **OWNER 계정으로만 할 수 있는** 등록이다. 모두 무료다. 화면 이름과 메뉴는 바뀔 수 있어 실제 화면에서 확인한다.

| 순서 | 대상 | 할 일 | 확인 |
|---|---|---|---|
| 1 | Google Search Console | 속성 추가에서 URL 접두사 `https://yachtdicelab.app/` 선택. 홈 페이지에 이미 인증 태그(`google-site-verification`)가 있어 HTML 태그 방식으로 인증된다. 인증 뒤 사이트맵 `https://yachtdicelab.app/sitemap.xml` 제출 | 사이트맵 "성공", 색인 생성 현황에 새 주소 표시 |
| 2 | Google "주소 변경 도구" | github.io 하위 경로는 도메인 단위가 아니라 도구 대상이 아닐 가능성이 높다(**확인 필요**). 옛 주소는 이동 빌드와 새 주소 canonical로 신호가 모인다 | 옛 주소 색인이 서서히 줄고 새 주소가 늘어남 |
| 3 | Bing Webmaster Tools | Search Console에서 가져오기 또는 새 사이트 추가, 사이트맵 제출. IndexNow 키 파일은 이미 `https://yachtdicelab.app/b3678a0369af6c2c422e25516dad7aab.txt`로 제공됨 | 사이트맵 처리됨 |
| 4 | 네이버 서치어드바이저 | 새 사이트 `https://yachtdicelab.app` 등록, HTML 파일 인증(내려받은 파일을 `public/`에 넣는 PR은 Claude가 만든다), 사이트맵 제출 | 소유 확인 완료 후 Claude가 `scripts/seo/indexnow.json`의 `hostRootChecks`에 확인 항목을 되돌린다 |
| 5 | (선택) Cloudflare | 새 사이트의 robots.txt는 Cloudflare 관리형이라 Sitemap 줄이 없다. 검색엔진에 사이트맵을 직접 제출하므로 급하지 않다 | |

외부 게시·홍보는 OWNER 확인 뒤에 한다. 옛 주소의 색인은 지우지 않고 이동·canonical로 자연 정리한다.

## 등록 현황 (OWNER 보고 2026-12-02 12:00 KST경, SEO-VERIFY-1·2: 수동 작업 모두 완료)
등록·제출과 실제 색인 완료는 다른 상태다. 아래 "색인"은 모두 미확인이며, Search Console·Bing·네이버 리포트로 확인되기 전에는 완료로 적지 않는다.

| 대상 | 소유권 인증 | 사이트맵 제출 | 색인 |
|---|---|---|---|
| Google Search Console | 완료(홈 메타태그 2종 유지) | 완료, 홈페이지 색인 생성 요청 완료 | 미확인 |
| Bing Webmaster Tools | 완료 | 완료(발견 URL 10개, 오류·경고 0, 처리 중). IndexNow 제출 202 승인(422는 이전 호스트 URL 제외로 해결) | 미확인 |
| 네이버 서치어드바이저 | 완료(메타태그 방식, 홈 태그 유지) | 완료, 홈페이지 수집 요청 완료 | 미확인 |

홈 `<head>`에는 Google 태그 2개(옛·새)와 네이버 태그가 모두 있어야 한다(삭제 금지).

네이버는 HTML 파일이 아닌 메타태그로 인증했으므로 `scripts/seo/indexnow.json`의 `hostRootChecks`는 빈 채로 둔다(복원 대상 없음). IndexNow·SEO 자동화·옛 주소 신호 이전(canonical, 이동 빌드)은 유지한다. 색인·검색 노출은 각 도구 리포트로 관측된 뒤에만 기록한다.
