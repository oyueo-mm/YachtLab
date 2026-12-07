# EMAIL-1 — 공식 이메일(yachtdicelab.app) 설정 절차서

작성 2026-12-01. 대상: OWNER가 Cloudflare 대시보드에서 하는 조작만 정리. 개인 연락처는 적지 않는다. 비용 0원(무료만 사용).

> **완료(OWNER 2026-12-02 확인):** 12-01에 privacy@·support@·security@·contact@ 수신 전달을 모두 설정하고 테스트까지 마쳤다. 아래 A절은 기록용이며 다시 요청하지 않는다.

## 구조

| 방향 | 방식 | 비용 |
|---|---|---|
| 수신 | Cloudflare Email Routing: support@ · privacy@ · security@ · contact@ → yachtdicelab@gmail.com 전달 | 무료 |
| 발신 | Gmail "다른 주소에서 메일 보내기"(Gmail SMTP). Email Routing은 수신 전용이라 SMTP가 없다 | 무료 |
| 기존 | yachtlab.support@gmail.com 수신함 유지(법률 문서 표기는 #320에서 공식 Gmail로 교체됨) | 무료 |

수신 규칙은 4개 주소만 만들고 catch-all은 끈다(스팸 방지). 별칭 주소는 하나의 Gmail로 모이므로, 어느 주소로 왔는지는 Gmail의 "받는사람" 헤더로 구분한다.

## A. 수신 설정(OWNER, 약 5분)

1. Cloudflare 대시보드 → yachtdicelab.app → **Email → Email Routing → Get started**.
2. **Destination addresses**에 `yachtdicelab@gmail.com` 추가 → Gmail로 온 인증 메일의 링크 클릭(인증 전에는 전달 안 됨).
3. **Routing rules → Create address**로 4개 생성, 동작은 모두 *Send to an email* → 위 주소.
   - support@yachtdicelab.app
   - privacy@yachtdicelab.app
   - security@yachtdicelab.app
   - contact@yachtdicelab.app
4. 안내에 따라 **Add records and enable**(MX 3개 `route1~3.mx.cloudflare.net`와 SPF TXT가 자동 추가됨). 이미 있는 MX·SPF가 있으면 충돌 경고가 뜨니 기존 것을 지우라는 안내만 따른다(새 도메인이라 보통 없음).
5. Catch-all은 **Disabled** 유지.

## B. 인증 DNS(OWNER, DNS → Records)

| 종류 | 이름 | 값 |
|---|---|---|
| TXT (SPF, A단계 자동 생성분을 아래로 **수정**; SPF는 TXT 1개만 허용) | `@` | `v=spf1 include:_spf.mx.cloudflare.net include:_spf.google.com ~all` |
| TXT (DMARC) | `_dmarc` | `v=DMARC1; p=none; rua=mailto:yachtdicelab@gmail.com; adkim=r; aspf=r` |

- DKIM: Email Routing은 수신만 하므로 자체 DKIM이 없다. 개인 Gmail의 Gmail-SMTP 발신은 gmail.com 키로 서명된다(도메인 정렬 DKIM은 불가). 그래서 DMARC는 **p=none(관찰)** 으로 시작한다. 정렬 DKIM이 필요하면 아래 "발신 2단계".
- 한 달 정도 DMARC 리포트(rua)를 보고 문제가 없으면 `p=quarantine` 검토. 지금 올리지 않는다.

## C. 발신 설정(OWNER, Gmail에서)

1. Google 계정(yachtdicelab@gmail.com) → 보안 → **2단계 인증 켜기**(앱 비밀번호의 전제).
2. 같은 곳에서 **앱 비밀번호** 생성(이름 예: "send-as"). 16자리는 대화·저장소에 붙이지 않는다.
3. Gmail → 설정 → **계정 및 가져오기 → 다른 주소에서 메일 보내기 → 다른 이메일 주소 추가**.
   - 이름: `YachtDiceLab`, 주소: `support@yachtdicelab.app`, "별칭으로 처리" 체크.
   - SMTP 서버 `smtp.gmail.com`, 포트 `587`(TLS), 사용자 `yachtdicelab@gmail.com`, 비밀번호는 위 앱 비밀번호.
4. support@로 확인 코드 메일이 가는데, A단계 전달 덕분에 같은 Gmail 받은편지함에 도착한다. 코드를 입력.
5. 같은 방법으로 privacy@·security@·contact@도 추가(선택). 답장 시 "받은 주소로 답장"을 켜 두면 자동으로 해당 주소로 나간다.

### 발신 2단계(선택, 무료): 도메인 정렬 DKIM
Gmail-SMTP 대신 무료 SMTP 서비스(예: Resend 무료 요금제 월 3,000건·일 100건, Brevo 무료 일 300건)를 3번의 SMTP로 쓰면 yachtdicelab.app 키로 서명된다. 새 외부 서비스 계정 가입이라 OWNER 확인 후에만 진행하고, 그 서비스의 SPF include·DKIM CNAME을 DNS에 추가한다. 발신량이 적은 지금은 불필요하다(권장: 보류).

## D. 검증(OWNER 조작 후 총괄이 확인 요청)

수신 확인
1. 다른 계정(예: 기존 yachtlab.support@gmail.com)에서 support@·privacy@·security@·contact@로 각각 테스트 메일을 보낸다.
2. yachtdicelab@gmail.com 받은편지함 도착과 "받는사람" 주소를 확인한다(스팸함도 확인).

발신 확인
3. yachtdicelab@gmail.com에서 From을 support@yachtdicelab.app으로 골라 기존 주소로 발송.
4. 수신 쪽에서 "원본 보기"의 `SPF: PASS`, `DKIM: PASS`(gmail.com 서명), `DMARC`(p=none이면 정렬 실패 표시 가능, 정상)를 확인.
5. 답장이 다시 별칭으로 들어오는지(왕복) 확인.

DNS 확인(총괄이 대신 조회 가능하나 이 컨테이너는 DNS가 막혀 있어 OWNER 화면 캡처 또는 PR 워크플로 사용): MX 3개, SPF TXT 1개, `_dmarc` TXT 1개.

## E. 저장소 쪽 반영

- 이 PR: `public/.well-known/security.txt`(Contact는 공식 Gmail, 별칭 안정 후 security@로 교체). Expires는 2027-12-01이므로 만료 전 갱신.
- 법률 문서(#320)는 문의·개인정보 연락처를 공식 Gmail(yachtdicelab@gmail.com)로 교체했다. 별칭(support@·privacy@)로의 추가 교체는 수신·발신 검증 뒤 LEGAL 트랙에서 한다. 검증 전에는 받지 못할 수 있는 별칭을 공개 문서에 쓰지 않는다. 기존 yachtlab.support@gmail.com은 수신함 유지.
- 도메인 서빙 전까지 `/.well-known/security.txt`는 GitHub Pages 주소에서 제공된다. RFC 9116상 정식 위치는 신규 도메인 루트(`https://yachtdicelab.app/.well-known/security.txt`)이므로 DOMAIN 트랙 이전 때 함께 이동하고, 이동 시 `Canonical:` 줄을 추가한다.

## 한계·확인 필요

- Email Routing은 전달만 한다. 전달 메일의 SPF가 원 발신자 도메인 기준으로 Gmail에서 실패 표시될 수 있으나, Cloudflare가 ARC 서명을 붙여 대부분 통과한다.
- Cloudflare 자체 발신 기능(Email Service/Workers 발신)은 유료 요금제 전제로 보여 사용하지 않는다(요금 확인 전 도입 금지).
- Gmail 앱 비밀번호 방식은 Google 정책 변경으로 막힐 수 있다. 그 경우 발신 2단계로 전환.
- 이 문서의 Cloudflare·Gmail UI 명칭은 문서 조사 기준이며 실제 화면과 다를 수 있다.
