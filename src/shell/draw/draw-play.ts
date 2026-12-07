import { playSfx } from "../../sound";
import type { DrawCue } from "./draw-show";

/** Plays a cue plan through the game's own sound bus (mute / volume apply). */
export const play = (cues: readonly DrawCue[]) => cues.forEach((c) => playSfx(c.sfx, { delay: c.delay, intensity: c.intensity }));
