import type { Locale } from "./locale";

export type Params = Record<string, string | number | boolean | null | undefined>;
/** Key catalogues (`t("area.key")`) and translation memories (`tr("원문")`) of the loaded locales; Korean is the source and is not stored. */
export const keyStore: Partial<Record<Locale, Record<string, string>>> = {};
export const tmStore: Partial<Record<Locale, Record<string, string>>> = {};

export function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}
