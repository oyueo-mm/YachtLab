/**
 * LAB-UX-2: what 꾸미기 미리보기 holds, one entry per screen. The lab shows one of them at a time; to add a screen, add a line here and an
 * <Item id="…"> in CosmeticsLab. `?labitem=<id>` opens one directly.
 */
export type LabGroup = "new" | "live" | "tool" | "past";
export const LAB_GROUPS: { id: LabGroup; name: string }[] = [
  { id: "new", name: "새 후보 비교" },
  { id: "live", name: "현재 꾸미기" },
  { id: "tool", name: "제작·점검" },
  { id: "past", name: "지난 자료" },
];
export const LAB_ITEMS = [
  { id: "board", name: "보드판", group: "new" },
  { id: "hell-space", name: "천국·지옥 3D 공간", group: "new" },
  { id: "graphics", name: "주사위·이모티콘·장식", group: "new" },
  { id: "crane", name: "뽑기 기계", group: "new" },
  { id: "design", name: "화면 디자인", group: "new" },
  { id: "chat", name: "채팅·말풍선", group: "live" },
  { id: "dock", name: "채팅 보내기 창", group: "live" },
  { id: "quick", name: "빠른 반응", group: "live" },
  { id: "emote", name: "이모티콘", group: "live" },
  { id: "name", name: "닉네임·칭호·프레임", group: "live" },
  { id: "bonus", name: "상단 보너스", group: "live" },
  { id: "fx", name: "특수 효과", group: "live" },
  { id: "upgrade", name: "강화 단계", group: "live" },
  { id: "artpack", name: "아트 팩", group: "tool" },
  { id: "viewport", name: "화면 크기", group: "tool" },
  { id: "board-past", name: "보드판 지난 시안", group: "past" },
  { id: "gacha", name: "이전 뽑기 연출", group: "past" },
] as const satisfies readonly { id: string; name: string; group: LabGroup }[];
export type LabItemId = (typeof LAB_ITEMS)[number]["id"];

const isItem = (id: string | null): id is LabItemId => LAB_ITEMS.some((i) => i.id === id);
export const itemFromUrl = (search: string): LabItemId => {
  const id = new URLSearchParams(search).get("labitem");
  return isItem(id) ? id : "board";
};
