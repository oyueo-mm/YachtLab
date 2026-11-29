/**
 * REVIEW-2 §8 용어 도움말 (REV-EDU, D-294). 정의는 기존 분석 엔진의 실제 계산을 그대로 옮긴 것이다
 * (quality.ts decisionAccuracy·grade, report.ts 굴림 운, model.ts 제품 리뷰 모델). REV-MATH 검증 결과
 * (docs/review/REVIEW2-METRICS.md)와 다르면 이 파일을 고친다. 수치·임계값은 여기서 정하지 않는다.
 *
 * 1인 플레이: 기대 최종점수(점) 기준. 대전: 승리점수율(승 1·무 0.5·패 0, %p) 기준.
 * 내부 모델 이름(DP Expert, v5-R 등)은 쓰지 않는다. 상세 분석의 기술 정보에서만 보인다.
 */
import { grades } from "../quality";

const line = (symbols: (keyof typeof grades)[]) => symbols.map((s) => `${s} ${grades[s].label}`).join(" · ");

export type Term = "accuracy" | "luck" | "loss" | "expected" | "winCredit" | "estimate" | "exact" | "grades" | "modelGap";

export type TermText = { title: string; body: string[] };

export function termText(term: Term, solo: boolean): TermText {
  const base = solo ? "기대 최종점수" : "승리점수율";
  const unit = solo ? "점" : "%p";
  switch (term) {
    case "accuracy":
      return {
        title: "판단 정확도",
        body: [
          `장면마다 AI가 가장 유리하다고 평가한 선택과 내 선택의 ${base} 차이로 0~100을 매기고, 평가된 장면만 평균한 값이에요. 차이가 아주 작으면 100이에요.`,
          "정답을 맞힌 비율이나 승률이 아니에요. 주사위가 나빠도 당시 상황에서 좋은 선택을 했다면 높게 나와요.",
          "자동으로 정해진 장면, 고를 수 있는 선택이 사실상 하나뿐인 장면, 분석하지 못한 장면은 빼고 계산해요.",
        ],
      };
    case "luck":
      return {
        title: "주사위 운",
        body: [
          `굴리기 직전에 예상한 ${base}와 실제로 나온 주사위로 얻은 ${base}의 차이를 모두 더한 값이에요. 단위는 ${unit}예요.`,
          "0이면 평균, +면 평균보다 유리, −면 평균보다 불리했다는 뜻이에요. 판단 정확도와는 따로 계산해요.",
          "0~100점으로 바꾸지 않은 실제 가치 차이예요.",
        ],
      };
    case "loss":
      return {
        title: "판단 손실",
        body: [
          `추천 선택의 ${base}에서 내 선택의 ${base}를 뺀 값이에요. 단위는 ${unit}예요.`,
          "0이면 추천과 같은 평가이고, 클수록 아쉬운 선택이었다는 뜻이에요. 누적 판단 손실은 경기 전체의 합이에요.",
        ],
      };
    case "expected":
      return {
        title: "기대 최종점수",
        body: [
          "지금부터 남은 차례를 최선으로 둔다고 할 때 평균적으로 예상되는 최종 점수예요.",
          "실제 최종 점수는 주사위 운만큼 이 값과 달라질 수 있어요.",
        ],
      };
    case "winCredit":
      return {
        title: "승리점수율",
        body: [
          "승리 1, 무승부 0.5, 패배 0으로 계산한 기대값이에요. 50%보다 높으면 유리해요.",
          "무승부를 0.5승으로 치기 때문에 순수한 승리 확률과는 달라요.",
          "이번 차례의 선택은 승리점수율 기준으로 계산하고, 그 뒤로는 양측이 평균적으로 좋은 플레이를 한다고 가정한 추정값이에요.",
        ],
      };
    case "estimate":
      return {
        title: "모델 추정",
        body: [
          "승리점수율 모델로 근사한 값이에요. 정확 계산이 어려운 대전의 대부분 장면이 여기에 해당하고, 실제 값과 조금 다를 수 있어요.",
        ],
      };
    case "exact":
      return solo
        ? { title: "정확 계산", body: ["1인 플레이의 기대 최종점수는 모든 장면을 근사 없이 정확히 계산해요."] }
        : {
            title: "정확 계산",
            body: [
              "내 남은 칸이 1개이고 상대 남은 칸이 1개 이하인 마지막 차례는 양측의 최선 응수까지 근사 없이 정확히 계산해요.",
              "그 밖의 대전 장면은 모델 추정이에요.",
            ],
          };
    case "modelGap":
      return {
        title: "모델 차이",
        body: [
          "AI 분석 모델이 차례가 바뀔 때 상황을 조금 다르게 평가해 생긴 차이예요. 판단 손실이나 주사위 운에 넣지 않고 따로 보여줘요.",
        ],
      };
    case "grades":
      return {
        title: "평가 기호",
        body: [
          line(["!!", "!", "★", "✓"]),
          line(["?!", "?", "??"]),
          `추천 선택 대비 ${base} 차이로 정해요.`,
        ],
      };
  }
}
