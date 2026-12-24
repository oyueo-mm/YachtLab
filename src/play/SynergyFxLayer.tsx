import { useEffect, useRef } from "react";
import { crossSynergyOf, synergyOf } from "../economy/live/collections";
import { fxBudget, useSettings } from "../settings";
import { SynergyLayer } from "./board-synergy";
import { NextSynergyLayer, synergySheet } from "./next-synergy/layer";
import { attachToTray } from "./tray-attach";

/** The new things on the board (D-1716). localStorage `yachtlab.nextlooks` = "off" goes back to the earlier strokes in this browser. */
const nextOn = () => { try { return localStorage.getItem("yachtlab.nextlooks") !== "off"; } catch { return true; } };

/** Mounts the theme synergy canvas inside the tray (lazy chunk; see SynergyFx in BoardFx.tsx). */
export default function SynergyFxLayer({ dice, board, level, host, sound = true }: { dice?: string; board?: string; level: number; host: React.RefObject<HTMLElement | null>; sound?: boolean }) {
  const settings = useSettings();
  const collection = synergyOf(dice, board);
  // CELESTIAL-INFERNAL-3: a heaven die on the hell board (and the other way round) runs its own collection's synergy in the cross form
  const cross = collection ? null : crossSynergyOf(dice, board);
  const budget = collection || cross ? fxBudget(settings) : 0;
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const kind = collection?.kind ?? cross?.dice;
  const crossed = !!cross;
  const tone = dice === "dice.marble_black" ? "dark" : "light";
  useEffect(() => {
    const section = host.current;
    if (!kind || budget <= 0 || !section) return;
    section.dataset.synergy = crossed ? `${kind}-cross` : kind;
    // Level 1 → a lighter synergy, both items at Lv.3 → the full one.
    const power = 0.65 + 0.175 * (Math.min(3, Math.max(1, level)) - 1), hears = () => soundRef.current;
    let detach = () => {}, gone = false;
    const attach = (create: (tray: HTMLElement) => { dispose(): void }) => { if (!gone) detach = attachToTray(section, create); };
    const earlier = () => attach((tray) => new SynergyLayer(tray, kind, power, budget, hears, tone, crossed));
    if (!nextOn()) earlier();
    else synergySheet(kind).then((img) => attach((tray) => new NextSynergyLayer(tray, kind, power, budget, hears, crossed, img)), earlier);
    return () => {
      gone = true;
      detach();
      delete section.dataset.synergy;
    };
  }, [kind, level, budget, host, tone, crossed]);
  return null;
}
