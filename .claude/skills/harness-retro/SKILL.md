---
name: harness-retro
description: 불필요한 OWNER 승인·수동 작업, Chrome 우선 누락, 중복 작업, 반복 CI 실패, 검증 안 된 완료 보고 등 자동화 실수가 생겼을 때 기록하고 재발 방지책을 만든다.
---

# 하네스 회고 (자체 개선 루프)

사건이 생기면 같은 턴에 처리한다. 반복되기를 기다리지 않는다.

1. 분류: 카테고리(`harness/policy.json`의 `incidentCategories`)와 원인(`prompt`·`tooling`·`permission`·`policy`·`test`·`context`·`platform`)을 고른다. 플랫폼 필수 확인은 `platform_confirmation`으로 기록만 하고 우회하지 않는다.
2. 기록: `node scripts/harness/incident.mjs add --track <작업 ID> --category … --cause … --summary "…" [--owner-minutes N] [--preventable false]`. 공개 저장소이므로 비밀 값·개인정보는 쓰지 않는다. 모르는 값(분 단위 시간)은 비워 둔다(미측정).
3. 재발 방지책 만들기, 강한 순서대로: ① 시험·CI 검사 ② 스크립트·엔진 규칙(`harness/policy.json`) ③ Hook·skill ④ 문서·지침. 말로만 하는 다짐은 방지책이 아니다.
4. 방지책을 넣으면 사건을 `mitigated`(조치함) 또는 `structural`(기계가 막음)로 갱신하는 후속 기록을 남긴다.
5. 자체 개선은 권한을 넓히거나 규칙을 약화하지 않는다. 그런 변경은 `permission-expansion`·`policy-weakening`·`new-cost` 게이트이고, OWNER 승인 표식(`YACHTLAB-OWNER-APPROVAL`) 없이는 병합되지 않는다. 정책을 고친 같은 스레드가 스스로 승인하지 않는다.
6. 월간이 아니라 사건마다: `node scripts/harness/incident.mjs report`로 반복되는 카테고리를 확인하고, 두 번 이상 반복된 것은 ①②로 올린다.
