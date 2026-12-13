/**
 * Lab-only design proposals for a board's big moments (TRACK-D, OWNER 12-12 §4.4 / ART-RESET-1 §6): the admin lab picks a variant per board, production never does,
 * so every board stays at variant 0 (the current look) until the OWNER chooses a proposal. A scene reads it per frame as the `uVar` draw uniform.
 */
export type MomentVariant = { id: number; name: string; note: string };
export const MOMENT_VARIANTS: Record<string, MomentVariant[]> = {
  "board.marble": [
    { id: 0, name: "현재", note: "넓은 빛 띠가 지나가고, 고리·폭발이 가운데에서 퍼지는 지금의 큰 순간" },
    { id: 1, name: "A 금맥 따라 번지는 빛", note: "빛이 넓게 퍼지지 않고 대리석 결(금맥)만 따라 번져요. 스트레이트는 결을 타고 지나가고, 풀하우스는 결 종류별로 차례로 금빛이 채워지고, 요트·승리는 석재 세 곳에서 금빛이 결을 따라 터져 나가요" },
    { id: 2, name: "B 광택 반사·반짝임", note: "돌 표면이 반사하는 가는 빛줄기와 금맥의 반짝임. 스트레이트는 가는 반사선이 지나가고, 풀하우스는 금맥이 반짝이고, 요트·승리는 반사선 세 줄과 전체 반짝임" },
  ],
};
const chosen = new Map<string, number>();
/** The variant in force for a board (0 = current look). */
export const momentVariant = (id: string) => chosen.get(id) ?? 0;
export function setMomentVariant(id: string, v: number) {
  if (v === 0) chosen.delete(id); else chosen.set(id, v);
}
