import type { SocialItem, SocialTier } from "../social/catalog";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * A2 (2026-11-27): the confirmed 38 preset lines as a TEST FIXTURE. The tier split is a proposal; it is
 * not the live catalog and is never sent to the server. The live catalog (src/social/catalog.ts, owned
 * by C5) is unchanged. Ids carry the `fixture.` prefix so they can never collide with a permanent id.
 * Used by the preview page (연구실 > 꾸미기 미리보기) and by tests.
 */
export type FixtureLine = SocialItem & { proposedTier: SocialTier };

const T = { common: "common", rare: "rare", epic: "epic", legendary: "legendary", mythic: "mythic" } as const;
const GROUPS: [SocialTier, string[]][] = live(() => ([
  [T.common, [tr("수고했어요!"), tr("잠시만요"), tr("축하해요!"), tr("재밌네요!"), tr("그러네요"), tr("그렇군요"), tr("아깝네요"), tr("아쉽네요"), tr("좋은 선택이에요!")]],
  [T.rare, [tr("와!"), tr("대단해요!"), tr("아..."), tr("어렵네요"), tr("멋지네요!"), tr("잘하시네요!"), tr("나이스!"), tr("고민되네요.")]],
  [T.epic, ["?", "!", tr("어라?"), tr("정말요?"), tr("설마요?"), tr("훌륭해요!"), tr("안타깝네요."), tr("저런…"), tr("이런…")]],
  [T.legendary, [tr("놀랍네요!"), tr("대박!"), tr("안 돼요!"), tr("한 번만!"), tr("아니…"), tr("쉽지 않죠?"), tr("고민 중…")]],
  [T.mythic, [tr("이럴 수가!"), tr("말도 안 돼요!"), tr("이게 무슨…"), tr("요트!"), tr("요트 한 번만!")]],
]));
/** Proposed free default set (6). "대단해요!" moves to the paid list, so it is not duplicated. */
export const FIXTURE_FREE = live(() => ([tr("안녕하세요!"), tr("화이팅!"), tr("좋아요!"), tr("감사합니다!"), tr("좋은 경기였어요!"), tr("잘 부탁해요!")] as const));

const make = (text: string, tier: SocialTier, free: boolean, n: number): FixtureLine => ({
  id: `fixture.chat.${free ? "free" : tier}.${String(n).padStart(2, "0")}`,
  kind: "chat",
  text,
  label: text,
  tier: free ? "basic" : tier,
  proposedTier: free ? "basic" : tier,
  acquisition: free ? "default" : "shop",
  style: "default",
});

export const FIXTURE_CHATS: readonly FixtureLine[] = [
  ...FIXTURE_FREE.map((t, i) => make(t, "basic", true, i + 1)),
  ...GROUPS.flatMap(([tier, lines]) => lines.map((t, i) => make(t, tier, false, i + 1))),
];
/** Only the 38 paid-candidate lines. */
export const FIXTURE_PAID = FIXTURE_CHATS.filter((l) => l.acquisition === "shop");
export const fixtureLine = (id: string) => FIXTURE_CHATS.find((l) => l.id === id) ?? null;
