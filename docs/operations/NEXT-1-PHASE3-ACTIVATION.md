# NEXT-1 Phase 3 — 신규 기능 활성화 상태 (2026-11-28)

PR #162 기준. 결정: D-200(보안), D-205(RETENTION), D-206(SOCIAL_V2), 승인 원칙 D-149. 모든 Worker 변경은 잠금 해제 수동 배포 1회에 묶는다(D-145).

| 기능 | 스위치 | 상태 | 남은 조건 | OWNER 조작 |
|---|---|---|---|---|
| 소셜 v2(접속 상태·숨김·친구 대전·보낸 초대·대표 업적) | `SOCIAL_V2` | **켬**(다음 배포) | RA-SO-1~3 수정·시험 완료 | 없음 |
| 출석·연속 활동·주간 연승(C5-CORE) | `RETENTION` | **켬**(다음 배포) | 금액 불변, RA-DE-1 선행 수정 | 없음(2026-11-28 승인) |
| 오늘의 요트·전략 퍼즐(비경쟁, 보상 없음) | `DAILY` | 꺼짐 | Worker 시크릿 `DAILY_SECRET`(32자 이상) 등록. 참가 상한 500 유지(보상 없음 → 다계정 독점 이득 없음, 상한 도달 시 모두에게 같은 규칙) | 시크릿 등록 1회 |
| 관리자(단일 운영자) | `ADMIN_ACCOUNTS`(시크릿), `ADMIN_APPROVAL`, `ADMIN_WRITES` | 꺼짐 | 실제 Google 재인증 검증(ADM-1 절차), RA-ADM-1~3·ADM-2·INT-6 수정 완료 | 시크릿 등록 + Google 재인증 시험 |
| 공지 | `NOTICES` | 꺼짐 | 관리자가 써야 하므로 관리자 활성화 뒤 | 없음(관리자 뒤 자동) |
| 알림함 | `MAILBOX` | 꺼짐 | 관리자 발송 메시지 → 관리자 뒤 | 없음 |
| 건의 게시판 | `FEEDBACK_BOARD` | 꺼짐 | 사용자 글 = 신고 처리·관리 필요 → 관리자 뒤. 채택 보상은 지급 출처 승인 필요 | 채택 보상 금액 결정(신규 정책) |
| 교환 코드 | (관리자 생성) | 꺼짐 | RA-DE-1 수정 완료, `redeem-code` 지급 출처 미승인 | 코드 지급 정책(신규 정책) |

## 판단 근거
- 공지·알림함·게시판은 관리자 없이 독립 출시해도 쓸 내용이 없거나(공지·알림함) 관리 수단이 없다(게시판). 관리자 기능이 켜지면 공지·알림함은 기존 정책 범위라 총괄이 바로 켠다.
- 관리자 쓰기 스위치(`ADMIN_WRITES`)와 `ADMIN_APPROVAL` 변경은 수동 배포 대상(D-143)이다.
- 보존 기간(감사 로그·회원 색인·탈퇴 정보)은 [보존 정책 검토](./NEXT-1-RETENTION-POLICY.md)의 OWNER 결정 뒤 구현한다.

## 롤백 확인 (로컬 실제 Worker)
- `YL_ROLLBACK_BASE=d775ecb`: `rollback-worker`·`rollback-social-worker` 통과, `YL_UPGRADE_BASE=d775ecb`: `account-upgrade-worker` 통과.
- `YL_ROLLBACK_BASE=303ced3`(현재 운영 코드): `rollback-worker` 통과. `rollback-social-worker`는 main에서도 같은 단언에서 실패(시험이 INT-1 이전 기준을 가정) → 회귀 아님.
