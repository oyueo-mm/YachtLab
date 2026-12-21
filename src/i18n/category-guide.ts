import { tr } from "./tm";

/** CATEGORY-HELP-2: labels of the 족보 guide button and panel. Client-only (CategoryHelp), so it uses the translation memory. */
export const categoryGuideText = {
  get button() { return tr("족보"); },
  get buttonLabel() { return tr("족보 도움말 전체 보기"); },
  get panel() { return tr("족보 도움말"); },
  get close() { return tr("닫기"); },
  points: (n: number) => tr("{n}점", { n }),
  exampleDice: (values: readonly number[]) => tr("예시 주사위 {list}", { list: values.join(", ") }),
};
