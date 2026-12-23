/** Die size in CSS pixels for a tray, the same rule as the game's tray. */
export const trayDie = (w: number, h: number) => Math.floor(Math.max(Math.min(34, Math.max(22, Math.floor(h / 4.45))), Math.min(112, w / 6.2, h / ((w <= 520 ? 3.9 : 4.3) + 1.45))));
