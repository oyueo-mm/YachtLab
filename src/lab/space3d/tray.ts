/** Die size (px) on a tray of this size, as the game chooses it (PhysicalDice): about 6.2 dice across on a phone, 4.3 dice deep on a computer. */
export const trayDie = (w: number, h: number) => Math.max(Math.min(34, Math.max(22, Math.floor(h / 4.45))), Math.round(Math.min(112, w / 6.2, h / (w <= 520 ? 3.9 : 4.3))));
