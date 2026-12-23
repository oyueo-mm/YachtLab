import { useSyncExternalStore, type ReactNode } from "react";
import "./switch"; // client only: registers the live switch (the Worker bundle must not pull in the data localizer)
import { getLocaleVersion, subscribeLocale } from "./locale";

/**
 * LANG-LIVE-1: re-renders the whole app tree when the language changes, without remounting it (screen, game and form
 * state stay). `render` builds fresh elements on every call, so no component keeps text of the old language.
 */
export default function LiveLocale({ render }: { render: () => ReactNode }) {
  useSyncExternalStore(subscribeLocale, getLocaleVersion);
  return <>{render()}</>;
}
