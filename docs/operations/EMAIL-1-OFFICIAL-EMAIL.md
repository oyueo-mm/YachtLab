# EMAIL-1 — 공식 이메일(yachtdicelab.app) 설정 절차서

작성 2026-12-01. 대상: OWNER가 Cloudflare 대시보드에서 하는 조작만 정리. 개인 연락처는 적지 않는다. 비용 0원(무료만 사용).

## 구조

| 방향 | 방식 | 비용 |
|---|---|---|
| 수신 | Cloudflare Email Routing: support@ · privacy@ · security@ · contact@ → yachtdicelab@gmail.com 전달 | 무료 |
| 발신 | 당분간 공식 Gmail에서 직접 답장. 무료 장기 대안은 아래 C단계(Email Routing은 수신 전용) | 무료 |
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
| TXT (SPF) | `@` | A단계 자동 생성값 유지: `v=spf1 include:_spf.mx.cloudflare.net ~all` (Google include는 보류) |
| TXT (DMARC) | `_dmarc` | `v=DMARC1; p=none; rua=mailto:yachtdicelab@gmail.com; adkim=r; aspf=r` |

- DKIM: Email Routing은 수신만 하므로 자체 DKIM이 없다. 개인 Gmail의 Gmail-SMTP 발신은 gmail.com 키로 서명된다(도메인 정렬 DKIM은 불가). 그래서 DMARC는 **p=none(관찰)** 으로 시작한다. 정렬 DKIM이 필요하면 아래 "발신 2단계".
- 한 달 정도 DMARC 리포트(rua)를 보고 문제가 없으면 `p=quarantine` 검토. 지금 올리지 않는다.

## C. 발신 — 현재 결정(OWNER 2026-12-01)

- **확정 전까지 고객 문의는 공식 Gmail(yachtdicelab@gmail.com)에서 직접 답장한다.** 답장은 gmail 주소로 나가며, 본문에 "문의는 support@yachtdicelab.app로 받습니다"를 덧붙여도 된다.
- Gmail 앱 비밀번호 + "다른 주소에서 메일 보내기"와 SPF의 `include:_spf.google.com`은 **보류**한다. Google이 2027-01에 개인 Gmail의 외부 주소 Send as를 종료한다고 공지했고, 그 전에도 신규 설정이 제한될 수 있다(스마트 SMTP 직접 사용 가능 여부는 2차 자료로는 확인되지 않음).
- Cloudflare Email Sending 무료는 인증된 목적지로만 발신 가능(대시보드 확인) → 고객 회신에 쓸 수 없다.
- 따라서 SPF는 Cloudflare 기본값(`v=spf1 include:_spf.mx.cloudflare.net ~all`)을 유지한다.

### 무료 장기 발신 대안 비교(2026-12-01 조사)

| 후보 | 도메인 정렬(SPF·DKIM) | 무료 한도 | 수동 회신 UX | 평가 |
|---|---|---|---|---|
| Resend 무료 + SMTP | DKIM·SPF 정렬 가능(도메인 인증) | 월 약 3,000건·일 약 100건(공식 요금 페이지로 재확인 필요, 조사에서 2차 자료는 수치를 못 줌) | 웹 메일함 없음 → Thunderbird 등 메일 앱의 SMTP로 사용 | **추천안** |
| Brevo 무료 SMTP | 가능 | 일 300건 | 같음(메일 앱 필요) | 무료 요금제는 발신 메일에 "Sent with Brevo" 스티커가 붙는다고 공식 FAQ에 있음(고객 회신에 부적합할 수 있음) |
| Zoho Mail Forever Free | 정렬됨(Zoho가 서명) | 5명·1도메인·5GB | 웹메일·앱(IMAP/SMTP 미포함) | 일부 데이터센터 지역만 제공. MX를 Zoho로 옮겨야 해서 Email Routing과 충돌 → 보류 |
| Gmail Send as / smtp.gmail.com | 정렬 안 됨(gmail.com 서명) | 일 500건 | Gmail 웹 | 2027-01 종료 공지로 보류 |

### 추천안: Resend 무료 SMTP + 메일 앱
1. Resend 무료 가입(OWNER, 카드 불필요 확인), 도메인 yachtdicelab.app 추가 → Resend가 안내하는 DKIM·SPF(서브도메인 `send` 등) DNS 레코드를 Cloudflare에 추가. 기존 루트 SPF는 건드리지 않는다.
2. API 키(발송 전용 권한) 생성. 키는 대화·저장소에 붙이지 않는다.
3. 메일 앱(Thunderbird 또는 휴대폰 메일 앱)에 계정 추가: 수신은 yachtdicelab@gmail.com의 IMAP, 발신은 Resend SMTP, 보내는 주소 support@yachtdicelab.app.
4. DMARC `p=none`을 추가하고, 테스트 발송으로 SPF·DKIM 정렬(pass)을 확인한 뒤 `quarantine`을 검토.
- 위험: Resend 한도·정책·SMTP 제공 여부는 가입 전에 공식 요금 페이지에서 확인한다(이 문서의 수치는 2차 자료·기억 기반). 새 외부 서비스 계정 가입은 OWNER 확인 후 진행한다. 하루 발송량이 한도에 가까워지면 Cloudflare 유료 발신이 아니라 한도 내 운영을 유지한다.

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

## 현재 상태(2026-12-01)

- 수신: 완료(OWNER 8/8, 2차 전부 받은편지함).
- DNS(Actions 조회): NS Cloudflare, DNSSEC DS 상위 존재, MX 3개, 루트 SPF TXT 1개(`include:_spf.mx.cloudflare.net ~all`), `_dmarc` = `v=DMARC1; p=none;`(rua 없음), Cloudflare DKIM·Resend DKIM(`resend._domainkey`)과 `send` 서브도메인 SPF·MX 존재.
- 발신: Resend 도메인 인증·API 키 완료. 메일 앱 SMTP 연결과 정렬 검증은 **OWNER 조작 대기**. 그때까지 고객 답장은 공식 Gmail.
- 선택: `_dmarc`에 `rua=mailto:yachtdicelab@gmail.com`을 더하면 집계 리포트를 받는다(필수 아님).
