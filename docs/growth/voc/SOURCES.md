# VOC 출처 사다리 (읽기 전용·승인 없음 우선)
막히면 기록하고 다음 칸으로 간다. 승인 대기로 멈추지 않는다(읽기 전용 조회 원칙: 하네스 스레드 PR #737).

| 단계 | 경로 | 상태(12-16) |
|---|---|---|
| 1 | WebSearch로 후보·링크 찾기 | 동작, 링크만 반환 |
| 2 | WebFetch: 앱스토어 상품 페이지, 리뷰 미러(justuseapp 등), Best Buy·Trustpilot·Influenster·itch.io·GitHub issues·평론 사이트 | 동작(시간당 100회 한도, 하위 에이전트와 공유) |
| 3 | 막힘(클라우드 네트워크·robots): Apple 리뷰 RSS·검색 API, Steam appreviews API, Google Play, Reddit, HN, YouTube API | 차단. 읽기 전용 호스트 허용 요청 초안은 `node scripts/harness/permission-request.mjs` 양식으로 OWNER 승인 시에만 |
| 4 | 기기 브라우저(Claude in Chrome·내장 브라우저) | 사이트별 승인 프롬프트가 뜨면 **건너뜀**, 승인된 사이트가 있을 때만 사용 |
| 5 | OWNER가 직접 준 자료 | 선택 |

수집 시 규칙: 작성자 식별 정보 미수집, 원문 전체 복사 금지(의역 한 줄), 플랫폼 이용약관·robots 준수, 개인정보 없음, 비용 0, 외부 게시 없음.
