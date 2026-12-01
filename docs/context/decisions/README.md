# 결정 파일 (D-679~)

새 결정은 이 폴더에 `D-<번호>.md` 한 파일로 쓴다. 이력(D-678까지)은 [DECISIONS.md](../DECISIONS.md)에 그대로 있고, 거기에는 더 덧붙이지 않는다(병렬 PR이 같은 끝줄에 덧붙이다 충돌하던 문제, D-679).

- 번호: [POLICIES §3](../POLICIES.md#3-결정-번호-규칙-d-148)의 트랙 범위. 첫 줄은 `## D-<번호>. <결정 한 문단>`, 빈 줄, `**상태: …**`.
- 확인: `node scripts/context/decisions.mjs check`(번호 중복·형식, 단위 시험이 CI에서 같은 검사를 한다). 읽기: `list`, `show D-679`, `bundle`.
- 바뀐 정책은 이전과 같이 새 결정 + [POLICIES](../POLICIES.md) §2 갱신. 남의 결정 파일은 고치지 않는다.
