# 캠페인·소재 코드 등록부 (GROWTH-ANALYTICS-2)

홍보 링크의 `utm_campaign`·`utm_content`에는 **이 표의 불투명 코드만** 쓴다. 자유 문구는 집계에서 `other`가 된다(개인정보·오타 방지, `play-stats-contract.ts`의 `CAMPAIGN_ID`·`CREATIVE_ID`). 코드는 한 번 쓰면 의미를 바꾸지 않고 새 번호를 추가한다. 이 표는 공개 저장소에 있으므로 내부 메모·비공개 계획·개인 이름을 적지 않는다.

- 링크 형식: `https://yachtdicelab.app/?utm_source=<채널>&utm_medium=<매체>&utm_campaign=c001&utm_content=k001`
- `utm_source`·`utm_medium`은 `UTM_SOURCES`·`UTM_MEDIUMS` 목록에서만(없는 채널은 먼저 목록에 추가).
- 게시마다 코드를 새로 받는 것이 아니라 **캠페인(c) = 한 번의 홍보 묶음, 소재(k) = 그 안의 글·영상·이미지 한 건**.

| 코드 | 종류 | 의미 | 채널 | 상태 |
|---|---|---|---|---|
| c001 | 캠페인 | (예시) 첫 커뮤니티 공유 | — | 예약, 사용 시 이 행을 채운다 |
| k001 | 소재 | (예시) 첫 게시글 | — | 예약 |
