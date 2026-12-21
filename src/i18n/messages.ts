import { DEFAULT_LOCALE, getLocale, type Locale } from "./locale";
import { interpolate, keyStore, type Params } from "./store";
import { dailyKo } from "./daily";
import { reviewSummaryKo } from "./review-summary";
import { reviewMultiKo } from "./review-multi";
import { socialKo } from "./social-ko";
import { quickKo } from "./quick";
import { sendKo } from "./send-ko";
import { socialShopKo } from "./social-shop";
import { drawKo } from "./draw";
import { adsKo } from "./ads";
import { shareKo } from "./share";
import { loginKo } from "./login";
import { boardSplitKo } from "./board-split";
import { onboardingKo } from "./onboarding";
import { shopExperienceKo } from "./shop-experience";
import { questsKo } from "./quests";
import { shellChromeKo } from "./shell-chrome";

/**
 * Message catalogue. Korean is the source of truth: its keys define `MessageKey`, and every other
 * locale must be `Partial<Record<MessageKey, string>>` (missing keys fall back to Korean at run time;
 * the full-coverage check is done per locale when that locale ships).
 *
 * Keys are `area.topic.detail`, never the Korean text. Server error codes use `err.<CODE>`.
 * Only a few seed entries exist; existing screens are NOT migrated yet (docs/research/LANG-1.md §6).
 */
export const ko = {
  ...quickKo,
  ...socialShopKo,
  ...dailyKo,
  ...reviewSummaryKo,
  ...reviewMultiKo,
  ...drawKo,
  ...adsKo,
  ...shareKo,
  ...loginKo,
  ...boardSplitKo,
  ...onboardingKo,
  ...shopExperienceKo,
  ...questsKo,
  ...shellChromeKo,
  "screen.load.failed": "화면을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.",
  "screen.load.retry": "다시 불러오기",
  "err.TRY_LATER": "잠시 후 다시 시도해 주세요.",
  "err.ALREADY_CLAIMED": "오늘 출석 보상은 이미 받았어요.",
  "err.RETENTION_OFF": "출석 보상은 아직 준비 중이에요.",
  "err.EMPTY": "연결할 게스트 재화가 없어요.",
  "common.balance.coins": "코인 {n}",
  "nav.group.shop": "상점",
  "nav.shop": "상점",
  "stats.consent.title": "이용 통계 보내기",
  "stats.consent.body": "경기 수·화면 이용 같은 합계 숫자를 서비스 개선에 써요. 이름·기기 식별자는 통계에 붙이지 않고, 합계는 90일 보관해요. 동의하지 않아도 게임은 그대로 즐길 수 있고, 만 14세 이상만 동의할 수 있어요. 설정에서 언제든 끌 수 있어요.",
  "stats.consent.accept": "14세 이상이며 동의",
  "stats.consent.decline": "동의 안 함",
  "stats.consent.more": "개인정보 처리방침",
  "settings.language.title": "언어",
  "settings.language.note": "화면 언어를 바꿔요. 바꾸면 화면을 다시 불러와요",
  "settings.aiReactions.title": "AI 반응",
  "settings.aiReactions.note": "AI 상대가 경기 중 짧은 이모티콘·인사를 보여요. 주사위·AI 수·결과에는 영향이 없어요",
  "settings.aiReactions.off": "끔",
  "settings.aiReactions.few": "적게",
  "settings.aiReactions.normal": "보통",
  "nav.inventory": "인벤토리",
  ...socialKo,
  "profile.login.unreachable": "로그인 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요. 게임은 그대로 할 수 있어요.",
  "profile.login.retry": "다시 시도",
  ...sendKo,
} as const;

export type MessageKey = keyof typeof ko;
export type Messages = Partial<Record<MessageKey, string>>;
export type { Params } from "./store";

/** Registers (or replaces) the messages of a locale; used by lazily loaded dictionaries (see boot.ts). */
export function registerMessages(locale: Locale, messages: Messages): void {
  keyStore[locale] = messages as Record<string, string>;
}

function lookup(key: string, locale: Locale): string | undefined {
  if (locale === DEFAULT_LOCALE) return (ko as Record<string, string>)[key];
  return keyStore[locale]?.[key] ?? keyStore.en?.[key] ?? (ko as Record<string, string>)[key];
}

/** Translates `key` in the active locale (fallback: Korean). Unknown params are left as `{name}`. */
export function t(key: MessageKey, params?: Params, locale: Locale = getLocale()): string {
  const text = lookup(key, locale) ?? key;
  return interpolate(text, params);
}

/**
 * Message for a server `{ ok:false, code, message }` reply: the catalogue entry `err.<code>` when it
 * exists, otherwise the server-provided (Korean) `message`, otherwise the code.
 */
export function errorText(reply: { code?: string; message?: string }, locale: Locale = getLocale()): string {
  const key = ("err." + (reply.code ?? "")) as MessageKey;
  if (reply.code && lookup(key, locale)) return t(key, undefined, locale);
  return reply.message ?? reply.code ?? "";
}
