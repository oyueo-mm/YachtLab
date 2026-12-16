# 처리방침 공개(LEGAL_RELEASE) 전 남은 항목 (COMMERCIALIZATION-1 트랙 C, 2026-12-14)

공개 PR은 **실명·연락처 같은 실제 값을 저장소에 넣지 않는다**(Actions 변수로만 주입, D-1013). 이 문서는 무엇이 남았는지만 적는다. 광고 실활성화의 첫 게이트가 "처리방침 공개"이므로 광고 트랙([ADS-ACTIVATION-GATES](../commercialization/ADS-ACTIVATION-GATES.md))이 이 목록을 따른다.

## 1. 빌드가 강제하는 조건 (`vite.config.ts`)
`LEGAL_RELEASE=1`이면 다음이 하나라도 비어 있을 때 빌드를 거부한다: `LEGAL_OPERATOR_NAME`, `LEGAL_PRIVACY_OFFICER`, `LEGAL_CONTACT_EMAIL`, `LEGAL_EFFECTIVE_DATE`, 그리고 `src/legal/content`에 남은 `[[확인 필요]]` 마커. 변수는 `deploy.yml`·`deploy-site.yml`이 읽는다. 마커를 일괄 삭제하거나 우회하지 않는다(LEGAL-3 원칙).

## 2. OWNER 몫 (값·확인)
| # | 항목 | 비고 |
|---|---|---|
| 1 | Actions 변수 `LEGAL_OPERATOR_NAME`(실명), `LEGAL_PRIVACY_OFFICER`(실명+"서비스 운영자"), `LEGAL_CONTACT_EMAIL`(`privacy@yachtdicelab.app`) | OWNER 12-05 동의. 에이전트의 `gh`는 Actions 변수 경로가 막혀 있고 Chrome이 연결되면 Chrome으로 직접 등록 가능 |
| 2 | `LEGAL_EFFECTIVE_DATE` = 실제 공개일 | 소급 금지. 공개 PR 병합 당일 |
| 3 | `privacy@yachtdicelab.app` 실제 수신 | Cloudflare Email Routing 규칙과 시험 메일. 에이전트는 이 토큰으로 영역 조회가 안 됨 |
| 4 | 게스트 통계 수집 vs 만 14세 미만 근거 없으면 미수집 | 추천: 이용 통계 동의 카드 문구에 "만 14세 이상" 확인 포함. PLAY_STATS 활성화 PR에서 함께 처리 |

## 3. 해소해야 할 법률 마커 (근거 확보 항목만 해소)
| 위치 | 내용 | 해소 조건 |
|---|---|---|
| privacy.md 탈퇴 일시 30일 보관 | 근거 조문 원문 대조 | 조문 원문 확인(법령 사이트 접근 필요) 또는 보관 기간 단축 결정 |
| privacy.md 이용 통계 처리 근거 | 처리 근거 문구 | 개인정보위 회신(12-22 예정) |
| privacy.md 웹 분석(Cloudflare) | 처리 근거·고지 방식. Cloudflare 설명(기기 저장 정보 없음)을 직접 검증하지 못함 | 개인정보위 회신 또는 비콘 동작 직접 확인(쿠키·저장소·요청 내용) |
| privacy.md 오늘의 요트 공식 기록 전체 공개 | 모든 이용자에게 공개하는 처리 근거(계약 이행인지 동의 필요인지), 시작 전 안내만으로 충분한지 | 개인정보위 회신 또는 법률 검토(D-1488, 질의 문구는 결정 문서) |
| privacy.md 순위표 기록 개별 삭제·비공개 요청 | 계정 삭제 외에 공개 기록만 지우는 절차 | 제품 결정(요청 처리 수동 절차 또는 기능) |
| privacy.md 운영자 기록 보관 | 접속기록 보관 조항 적용 여부 | 안전성 확보조치 기준 안내서 확인 |
| privacy.md 14세 미만 | 법정대리인 동의 의무 적용 여부 | 문체부 질의 Q2 회신 |
| privacy.md 보호책임자 | 이메일만으로 연락처 요건 충족? | 개인정보위 작성지침 확인 또는 회신 |
| terms.md 가입 연령 | Q2 회신 뒤 기준 연령 확정 | 위와 같음 |
| terms.md 면책 범위 | 약관규제법 제7조 검토 | 법률 검토 |
| policy.md 신고 화면 | 신고 화면 연결 여부 | 화면 연결 또는 문구 정리(제품 결정) |

회신이 늦어도 OWNER가 "위험을 감수하고 현재 문구로 공개"를 결정할 수 있다. 그 결정은 OWNER의 명시 표현이 있어야 하며, 마커별로 "확인하지 못했다"는 사실을 문구에 남기는 방식으로만 해소한다(준수 완료로 쓰지 않는다).

## 4. 광고와 함께 고칠 곳 (광고 활성화 PR)
[DATA-FLOW-INVENTORY §5](DATA-FLOW-INVENTORY-2026-12.md)의 1~7. 광고 동의 UI(D-1483)는 구현됨(기능 꺼짐). 공급자가 확정되면 방침 2·3·7·8항, 약관 제4조, CSP 허용 호스트를 같은 PR에서 고친다.

## 5. 공개 PR 순서
1. 위 2·3 해소(또는 OWNER의 명시 결정) → 2. 변수 등록 → 3. 마커 해소 PR(근거 확보분만) → 4. `LEGAL_RELEASE` 변수를 1로(배포 승인 흐름은 기존 그대로) → 4-1. **정적 페이지(guide·faq 등) 공통 푸터의 처리방침·약관·문의 링크 켜기**(`scripts/seo/legal-links.json`의 `enabled`(기본 false, SEO PR #696)를 `LEGAL_RELEASE` 1 공개 PR에서 true로 바꾸고 `node scripts/seo/build-pages.mjs`로 public/ 정적 페이지를 다시 만들어 함께 커밋; 링크는 앱의 `#privacy`·`#terms`·`#contact`) → 5. 공개 사이트에서 방침·약관·문의 페이지와 설정의 링크 기술 확인 → 6. PLAY_STATS 활성화 PR(동의 방식 opt-in 전환 포함).

광고 도입 전 방침·약관 개정(문구·순서·보류 목록)은 [AD-POLICY-REVISION-DRAFT-2026-12.md](AD-POLICY-REVISION-DRAFT-2026-12.md) (D-1487).

PLAY_STATS 활성화 조건 점검표와 방침 문구 전환("수집하지 않음"→"수집 중") 단계는 [PLAY-STATS-GATE-REVIEW-2026-12.md](PLAY-STATS-GATE-REVIEW-2026-12.md) (D-1489). 방침 공개는 PLAY_STATS와 무관하게 먼저 할 수 있다.
