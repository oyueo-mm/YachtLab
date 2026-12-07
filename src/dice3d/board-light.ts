/**
 * Board light (GRAPHICS §12): a themed board casts a faint coloured bounce / edge light on the dice — a lava table warms
 * them from below, deep water tints them cool. It is only a colour on lights the table already has (no extra light,
 * no extra pass), read from the board's own CSS theme class so every screen shows the same dice-on-board look.
 */
export type BoardLight = { color: number; power: number };

const LIGHTS: Record<string, BoardLight> = {
  "bd-volcano": { color: 0xff6a1a, power: 0.5 },
  "bd-sakura": { color: 0xffb3c6, power: 0.4 },
  "bd-deepsea": { color: 0x3fe0d0, power: 0.4 },
  "bd-ocean": { color: 0x5fb8ff, power: 0.3 },
  "bd-space": { color: 0x7b6bff, power: 0.4 },
  "bd-aurora": { color: 0x46e6b4, power: 0.4 },
  "bd-neon": { color: 0xff4fcf, power: 0.45 },
  "bd-gold": { color: 0xffd75e, power: 0.4 },
  "bd-storm": { color: 0x8fb4ff, power: 0.35 },
  "bd-forest": { color: 0x7ddc6a, power: 0.3 },
  "bd-ice": { color: 0xbfe9ff, power: 0.3 },
  "bd-desert": { color: 0xffc27a, power: 0.3 },
};

/** The light of the board theme in a class list (`bd-volcano bd-lv2 …`), or null for a plain table. */
export function boardLightOf(className: string): BoardLight | null {
  for (const c of className.split(/\s+/)) if (LIGHTS[c]) return LIGHTS[c];
  return null;
}
