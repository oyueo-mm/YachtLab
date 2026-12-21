# 번역 메모리(TM) 워크플로 (LANG-EN-1, D-1561)

한 번 추출하고, 언어마다 **빠진 문구만** 번역한다. 언어별 중복 코드 탐색은 없다.

## 구조
- 화면 문구는 코드에서 `tr("한국어 원문")`, `tr("{n}점", { n })`로 부른다(`src/i18n/tm.ts`). 한국어 원문이 키다. 한국어 사용자는 원문이 그대로 나온다.
- 구조화된 키(`t("shell.menu")`)는 `src/i18n/*.ts`(한국어)와 `src/i18n/en/*.ts`(영어)에 있다. 다른 언어는 `src/i18n/tm/<언어>.keys.json`.
- 번역 메모리: `src/i18n/tm/<언어>.json` = `{ "원문": "번역" }`(키 정렬, 언어별 파일 분리 → 병합 충돌 없음). 언어 코드: en, ja, zh-Hans, zh-Hant, es, pt, de, fr.
- 부팅(`src/i18n/boot.ts`, top-level await)이 언어를 정하고 해당 언어와 영어(대체용) 파일만 내려받는다. 한국어는 아무것도 기다리지 않는다. 번역이 없으면 영어, 그것도 없으면 한국어 원문이 나온다.
- Worker·서버 번들과 공유하는 파일(`node scripts/i18n/shared-files.mjs`)에는 `tr()`을 쓰지 않는다. 그 데이터는 화면에 보이는 자리에서 `tr(데이터.이름)`로 번역한다.

## 명령
| 명령 | 용도 |
|---|---|
| `node scripts/i18n/rewrite.mjs --write` | 새로 생긴 한글 리터럴을 `tr()`로 자동 치환(멱등). 충돌 때는 병합 뒤 다시 실행 |
| `node scripts/i18n/tm.mjs missing <언어> [--keys] [--shard i/n] --out f.json` | 그 언어에 없는 원문(또는 `t()` 키) 목록 |
| `node scripts/i18n/tm.mjs merge <언어> f.json [--keys]` | `{원문: 번역}`을 검증(변수 `{x}` 일치·한글 잔존·빈 값)하고 병합 |
| `node scripts/i18n/tm.mjs check <언어> [--keys] [--complete]` | 누락·낡은 항목·오류 점검, 오류면 실패 |
| `node scripts/i18n/tm.mjs coverage` | 언어별 커버리지 |
| `node scripts/i18n/check-hardcoded-hangul.mjs` | 아직 `tr()`/`t()` 밖에 있는 한글 리터럴이 늘어나면 실패(기준선) |

## 번역 규칙
- 용어는 [GLOSSARY](GLOSSARY.md)를 따른다. 직역이 아니라 그 언어 게임에서 쓰는 표현을 쓴다. `{변수}`는 그대로 두고, 어순에 맞게 자리만 옮긴다.
- 조각난 문장(`<strong>{name}</strong>(으)로 참가해요`처럼 요소 사이에 낀 문구)은 후속으로 `<Trans>` 형태로 합친다. 현재는 조각 단위로 번역된다.
- 공개 조건: 해당 언어가 `check --complete` 통과(원문·키 모두), 자동 화면 검증(잘림·줄바꿈), 샘플 읽기 검토를 마치면 `SELECTABLE_LOCALES`에 추가. 원어민 검수 비용과 법률 문서 번역 공개는 OWNER 승인 전까지 보류.
