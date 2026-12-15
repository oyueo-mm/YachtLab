import type { Messages } from "../messages";
import { enCore } from "./core";
import { enGuide } from "./guide";
import { enSocial } from "./social";
import { enShellChrome } from "./shell-chrome";

/** LANG-EN-1: the English catalogue. Loaded lazily (dynamic import) so Korean players never download it. */
export const en: Messages = { ...enCore, ...enGuide, ...enSocial, ...enShellChrome };
export default en;
