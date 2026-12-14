import { useEffect, useRef } from "react";
import { crossSynergyOf, synergyOf } from "../economy/live/collections";
import { fxBudget, useSettings } from "../settings";
import { SynergyLayer } from "./board-synergy";
import { attachToTray } from "./tray-attach";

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
    const detach = attachToTray(section, (tray) => new SynergyLayer(tray, kind, 0.65 + 0.175 * (Math.min(3, Math.max(1, level)) - 1), budget, () => soundRef.current, tone, crossed));
    return () => {
      detach();
      delete section.dataset.synergy;
    };
  }, [kind, level, budget, host, tone, crossed]);
  return null;
}
