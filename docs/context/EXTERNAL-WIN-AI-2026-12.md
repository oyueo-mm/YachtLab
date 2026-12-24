# 외부 승률 최대화 AI와의 직접 대결 (2026-12-24)

**결론:** v5-R·v6-P·v7-I1RO는 이번에 찾은 공개 12칸 요트다이스 AI 중 가장 강해 보이는 `Gemini-25/yacht`와 **사실상 동급**이다. 각 10,000판의 95% 신뢰구간 전체가 미리 정한 동급 범위(49.5~50.5%) 안에 있다. 이겼다고 할 근거는 없다.

## 결과

| 우리 AI | 판수 | 승리점수율 | 95% CI | 승 / 무 / 패 | 평균 점수(우리 / 상대) | 판정 |
|---|---:|---:|---|---|---|---|
| v5-R | 10,000 | 50.155% | 49.890–50.420% | 4,982 / 67 / 4,951 | 189.04 / 189.32 | 동급 |
| v6-P | 10,000 | 50.005% | 49.768–50.242% | 4,969 / 63 / 4,968 | 189.16 / 189.23 | 동급 |
| v7-I1RO | 10,000 | 49.955% | 49.691–50.219% | 4,962 / 67 / 4,971 | 189.11 / 189.30 | 동급 |

승리점수율은 승 1, 무 0.5, 패 0이다. 같은 시드에서 선후공을 바꾼 두 판을 관측치 하나로 본다. 선공 / 후공별 승리점수율은 v5-R 49.21 / 51.10%, v6-P 49.16 / 50.85%, v7-I1RO 49.06 / 50.85%다. 세 행은 같은 주사위와 같은 상대를 쓰므로 서로 독립인 증거가 아니다.

**v4-D(사이트 "매우 어려움")는 미완료다.** 10,000판을 계획했으나 OWNER 요청으로 2,176판에서 멈췄다. 50.414%(95% CI 49.207–51.621%)로 동급 여부도 판정할 수 없다. 내부 대결에서는 v5-R이 v4-D를 50.5~51.0%로 이긴다([RESULTS](./RESULTS.md)).

## 상대와 조건

- 상대: [Gemini-25/yacht](https://github.com/Gemini-25/yacht) 커밋 `bc6d1253b8b2e8d061b9a2a804443b244f5a911d`. 상대 점수 분포에 대해 1:1 승률을 최대화하는 Kotlin 엔진이다. 원본 엔진 소스를 수정 없이 컴파일해 `Advisor.planTurn`을 호출했다(이식·대역 아님).
- 상대 설정: 무승부 0.5승(그 저장소 결승 1위 `win-tie`와 같은 목적), 연산 예산 3e8(엔진 기본값 `DEFAULT_BUDGET`. 실제 앱은 시간 제한으로 탐색한다). 대결 표(`duel`)는 끔. 그 저장소의 측정으로는 켜도 차이가 확인되지 않았다.
- 우리 AI: YachtLab 커밋 `e014dd4fd42d`의 `scripts/research-v5/agents.ts` 구성.
- 규칙: 상대의 기본 규칙은 같은 눈 다섯 개를 풀하우스로 인정하지만 YachtLab은 인정하지 않는다. 상대 엔진의 `fullHouseAcceptsYacht = false`로 표를 다시 계산해 **YachtLab 규칙**으로 겨뤘다.
- 주사위: SHA-256(시드, 좌석, 턴, 굴림, 순번). 시드 `s10000`~`s14999`. 시범 시드(0~2000)와 겹치지 않는다. 어느 AI에도 시드를 주지 않는다.
- 판정 기준과 v5~v7의 판수는 대결 전에 정했다(작업 메모이며 커밋 기록은 없다). 진행 중 OWNER 질문으로 중간값을 한 번 확인했으나 판수는 바꾸지 않았다.
- 턴당 평균 시간: v5-R 0.4 ms, v6-P 0.9 ms, v7-I1RO 9.8 ms, 상대 23.3 ms(국면 캐시 포함). 계산 예산을 맞춘 비교는 아니다.

## 함께 확인한 것: 최적 기대점수

같은 외부 엔진이 닌텐도식 풀하우스에서는 **191.7744**, YachtLab 규칙에서는 **191.7609**를 냈다. YachtLab DP Expert의 191.76과 일치한다. 인터넷의 191.774와 생기는 차이는 이 규칙 하나로 설명된다.

## 표현 범위와 한계

- 쓸 수 있는 표현: "공개된 12칸 요트다이스 AI 중 최고 수준". 근거는 v5~v7의 결과다. 처음에는 사이트의 v4-D도 신뢰구간 하한이 49.5% 이상일 때만 이 표현을 쓰기로 했지만, v4-D는 하한 49.207%에서 중단돼 **그 조건을 충족하지 못했다**. OWNER가 이론상 최고 모델을 기준으로 써도 된다고 정해 v5~v7 기준으로 바꿨다. 따라서 사이트 기본 "매우 어려움"이 동급이라는 뜻은 아니다. "세계 최강", "공개된 AI 중 가장 강함"은 쓰지 않는다.
- 상대는 웹·GitHub 검색으로 찾은 범위에서 골랐다. 찾지 못했거나 공개되지 않은 AI는 포함하지 않는다.
- YachtLab 규칙에서만 겨뤘다. 상대의 기본 규칙(같은 눈 다섯 개도 풀하우스)에서는 대결하지 않았다.
- 이전 외부 비교(이식·대역 포함, Win DP v2 기준)는 [EXTERNAL-CHAMPIONSHIP](./_generated/EXTERNAL-CHAMPIONSHIP-LATEST.md)에 있다. [V6-APEX-RESEARCH](./V6-APEX-RESEARCH.md) §11의 "같은 규칙으로 실행 가능한 외부 AI를 찾지 못했다"는 작성 당시 기준이다.

## 재현

원자료: `training/results/external/gemini25-main-s10000-14999.csv.gz`(열: AI, 시드, 1국 우리·상대, 2국 우리·상대 점수). 상대 저장소에서 라이선스 파일을 찾지 못해 그 코드는 복사하지 않았다. 아래에서 직접 받아 컴파일한다. Kotlin 2.0.21, Java 21, 메모리 약 8 GB가 필요하다.

```bash
git clone https://github.com/Gemini-25/yacht ../gemini-yacht && git -C ../gemini-yacht checkout bc6d1253b8b2e8d061b9a2a804443b244f5a911d
kotlinc $(find ../gemini-yacht/engine/src/main/kotlin/yacht/engine -maxdepth 1 -name '*.kt') scripts/research-external/Bridge.kt -include-runtime -d bridge.jar
npx tsx scripts/research-v6/banks.ts build -0.08 -0.04 -0.02 0 0.02 0.04 0.08
BRIDGE_JAR=bridge.jar JV=4 npx tsx scripts/research-external/match.mts v5-R,v6-P,v7-I1RO 10000 15000 lab 3e8 0.5 0 out.csv 6900
python3 scripts/research-external/stat.py out.csv
```
