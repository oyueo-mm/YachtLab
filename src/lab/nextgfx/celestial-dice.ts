import type { DiceLook } from "../../dice3d/dice-look";

/**
 * CELESTIAL-INFERNAL-2 (admin lab only): looks of the four prototype dice that go with the heaven and hell boards. They are not catalogue items:
 * no id, no price, no grade fixed (legendary / mythic is the initial proposal, D-1420). The lab hands them to the preview table as `diceLook`.
 * `aff` is the collection the board reacts to (1 heaven dice, 2 hell dice).
 */
export type ProtoDice = { key: string; label: string; note: string; aff: 1 | 2; look: DiceLook };
export const PROTO_DICE: ProtoDice[] = [
  {
    key: "heaven-a", label: "천사 (대리석 날개)", aff: 1,
    note: "상아빛 대리석에 금 테두리와 월계수 모서리, 눈 뒤로 깃털 날개 부조. 눈은 금 상감",
    look: { face: "#f3eee0", pip: "#3a2f10", edge: "#d9c38a", finish: "gloss", pattern: "celestial", accent: "#c9a23c" },
  },
  {
    key: "heaven-b", label: "천사 (성광, 연구실)", aff: 1,
    note: "같은 대리석에 빛살이 퍼지고 은은히 반짝이는 상위 안. 눈은 금 상감",
    look: { face: "#fff6dc", pip: "#3a2f10", edge: "#f0d27a", finish: "gloss", pattern: "celestial", accent: "#e3b341", glow: "#ffe9a0", anim: "shimmer" },
  },
  {
    key: "hell-a", label: "악마 (흑요석 봉인, 연구실)", aff: 2,
    note: "흑요석에 불씨 균열과 새긴 봉인 고리. 눈은 어두운 홈 속의 불씨",
    look: { face: "#17121f", pip: "#ffb25a", edge: "#3a2c4c", finish: "gloss", pattern: "infernal", accent: "#ff4a1c" },
  },
  {
    key: "hell-b", label: "악마 (심연의 불씨)", aff: 2,
    note: "균열이 더 많고 안쪽에서 달아오르는 상위 안. 눈은 불씨",
    look: { face: "#0d0912", pip: "#ffb25a", edge: "#5a1a22", finish: "gloss", pattern: "infernal", accent: "#ff6a2a", glow: "#ff5a2a", anim: "pulse" },
  },
];
