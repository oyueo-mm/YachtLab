export function forEachBit(mask: number, f: (i: number) => void) {
  for (let i = 0; mask >> i; i++) if (mask & (1 << i)) f(i);
}

/** Korean particle choice by final sound: josa("5·5 고정", "은", "는"). */
const BATCHIM_DIGITS = new Set(["0", "1", "3", "6", "7", "8"]);
export function hasBatchim(text: string): boolean {
  const s = text.replace(/[)\]」”"'\s.]+$/g, "");
  const ch = s[s.length - 1] ?? "";
  if (/[0-9]/.test(ch)) return BATCHIM_DIGITS.has(ch);
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  return false;
}
export const josa = (text: string, withBatchim: string, without: string) => text + (hasBatchim(text) ? withBatchim : without);

export const particle = (text: string, withBatchim: string, without: string) => (hasBatchim(text) ? withBatchim : without);

/** Last syllable's final consonant is ㄹ (so "으로" becomes "로"). */
const endsWithRieul = (text: string) => {
  const s = text.replace(/[)\]」”"'\s.]+$/g, ""), ch = s[s.length - 1] ?? "", code = ch.charCodeAt(0);
  if (/[0-9]/.test(ch)) return ch === "1" || ch === "7" || ch === "8";
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 === 8;
};
/** (으)로 */
export const ro = (text: string) => (hasBatchim(text) && !endsWithRieul(text) ? "으로" : "로");
/** 이에요 / 예요 */
export const eyo = (text: string) => (hasBatchim(text) ? "이에요" : "예요");
