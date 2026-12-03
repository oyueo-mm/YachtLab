import { t, type MessageKey, type Params } from "../i18n";

/** A catalogue message whose `**x**` parts are bold (no HTML from the catalogue is ever interpreted). */
export function Rich({ k, params }: { k: MessageKey; params?: Params }) {
  return <>{t(k, params).split("**").map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</>;
}
