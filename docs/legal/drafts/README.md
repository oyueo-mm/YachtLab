# 정책 문서 초안 (LEGAL-1, 2026-11-30)

**공개하지 않는다.** 운영자 정보 확정과 공개는 OWNER 승인 사항이다([LEGAL-1-REQUIREMENTS](../LEGAL-1-REQUIREMENTS.md) §3 P1~P4). 법률 자문이 아니며, `[[확인 필요: …]]`가 남아 있는 동안은 확정본이 아니다.

| 파일 | 원본 | 바뀐 점 |
|---|---|---|
| [privacy.md](./privacy.md) | #126 `src/legal/content/privacy.md` | 현재 운영 기능(게스트 지갑, 보상함·공지, 교환 코드, 관리자 제재·이의제기·신고·감사 기록, 회원 색인, 제안 게시판·비회원 제보, SOCIAL_V2) 항목과 보존 기간(NEXT-1 R1~R22), 탈퇴 후 잔존 정보, 만 14세 미만 추천안 A |
| [terms.md](./terms.md) | #126 `terms.md` | 재가입 후 제재 유지, 회수·교환 코드·게스트 지갑 조항, 제재 수단·이의제기 확정, 게시물 조항 신설, 면책 범위 좁힘 |
| [policy.md](./policy.md) | #126 `policy.md` | 게시판 기준, 신고·이의제기 경로, 게스트 보상, 뽑기 일일 한도 삭제 반영 |
| [contact.md](./contact.md) | #126 `contact.md` | 앱 안 경로(접속 상태 숨김, 게시판 신고, 이의제기, 제보) 추가 |

- 자리표시: `{{operator.operatorName}}`, `{{operator.privacyOfficer}}`, `{{operator.effectiveDate}}` — #126의 `src/legal/release.ts` `OPERATOR` 값과 같은 이름.
- 확정된 운영자 값:

| 값 | 내용 | 근거 |
|---|---|---|
| 문의·개인정보 연락처(`contactEmail`) | yachtdicelab@gmail.com (초안 본문에 반영) | OWNER 2026-12-01 05:22Z 신규 공식 이메일. 이전 yachtlab.support@gmail.com은 당분간 유지하되 처리방침·약관 본문에는 쓰지 않는다. 도메인 메일(support@·privacy@·security@·contact@yachtdicelab.app)은 EMAIL 스레드의 Cloudflare Email Routing 설정과 실제 송수신 검증 뒤에 본문에 추가 |
| 만 14세 미만 | 가입 제한 + 비회원 플레이 허용 | OWNER 2026-11-30 07:07Z |
| 보호책임자 표기 | 미정: ① 실명 또는 ② 직책(질의 Q1 회신 후) | LEGAL-1 §8-1 |
- 공개 절차: P1~P4 결정 → #126 정책 화면 코드를 main 기준으로 다시 만들고 이 초안을 `src/legal/content/`로 옮김 → 값 채움 → 독립 검증 → `LEGAL_RELEASED = true` → 홈·로그인·설정·OAuth 동의 화면 링크.
- 기능을 새로 켜거나 개인정보 항목이 늘면 이 초안부터 고친다.
