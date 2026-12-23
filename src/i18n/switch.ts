import { loadLocale } from "./boot";
import { getLocale, localeSwitch, setLocale } from "./locale";

/**
 * LANG-LIVE-1: switches the language of a running app. The catalogues load first (the old language stays on screen
 * meanwhile); the shared data modules (item names, achievements, ...) are put back to their Korean source and translated
 * again; then the language flips and every subscriber re-renders in place.
 */
localeSwitch.apply = async (next) => {
  if (next === getLocale()) return;
  await loadLocale(next);
  const data = await import("./localize-data");
  setLocale(next);
  data.relocalizeData();
};
