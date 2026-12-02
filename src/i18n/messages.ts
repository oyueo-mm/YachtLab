import { DEFAULT_LOCALE, getLocale, type Locale } from "./locale";
import { socialKo } from "./social-ko";
import { quickKo } from "./quick";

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
  "err.TRY_LATER": "잠시 후 다시 시도해 주세요.",
  "err.ALREADY_CLAIMED": "오늘 출석 보상은 이미 받았어요.",
  "err.RETENTION_OFF": "출석 보상은 아직 준비 중이에요.",
  "err.EMPTY": "연결할 게스트 재화가 없어요.",
  "common.balance.coins": "코인 {n}",
  "social.send.wait": "{n}초 뒤에 보낼 수 있어요.",
  "social.send.tooFast": "너무 빨라요. {n}초 뒤에 다시 보내 주세요.",
  "social.send.refused": "보낼 수 없는 메시지예요.",
  "social.send.offline": "연결이 끊겨 보내지 못했어요. 다시 연결되면 보내 주세요.",
  "social.send.lost": "보내지 못했어요. 연결을 확인하고 다시 보내 주세요.",
  "social.send.reconnected": "연결이 바뀌어 보내지 못한 메시지가 있어요.",
  ...socialKo,
  "profile.login.unreachable": "로그인 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요. 게임은 그대로 할 수 있어요.",
  "profile.login.retry": "다시 시도",
} as const;

export type MessageKey = keyof typeof ko;
export type Messages = Partial<Record<MessageKey, string>>;
export type Params = Record<string, string | number>;

const catalogues: Record<Locale, Messages> = { ko, en: {}, ja: {} };

/** Registers (or replaces) the messages of a locale; used by lazily loaded dictionaries. */
export function registerMessages(locale: Locale, messages: Messages): void {
  catalogues[locale] = messages;
}

function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

/** Translates `key` in the active locale (fallback: Korean). Unknown params are left as `{name}`. */
export function t(key: MessageKey, params?: Params, locale: Locale = getLocale()): string {
  const text = catalogues[locale][key] ?? catalogues[DEFAULT_LOCALE][key] ?? key;
  return interpolate(text, params);
}

/**
 * Message for a server `{ ok:false, code, message }` reply: the catalogue entry `err.<code>` when it
 * exists, otherwise the server-provided (Korean) `message`, otherwise the code.
 */
export function errorText(reply: { code?: string; message?: string }, locale: Locale = getLocale()): string {
  const key = ("err." + (reply.code ?? "")) as MessageKey;
  if (reply.code && (catalogues[locale][key] ?? catalogues[DEFAULT_LOCALE][key])) return t(key, undefined, locale);
  return reply.message ?? reply.code ?? "";
}
