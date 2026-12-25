import { useEffect, useRef } from "react";
import { trackAbandon, trackStart, type PlayInfo } from "./play-stats";

/**
 * ANALYTICS-2: game start / abandon counters for a game screen (no-op while statistics are off).
 * Start = the first action of a game (inProgress rises); abandon = a started game that stops being in progress
 * without finishing (restart mid-game, leaving the screen). Finishing is counted by the screen with trackFinish.
 * A resumed game (RESUME-1) was counted when it started, and leaving a game that is kept for later is not abandoning it.
 */
export function usePlayStats(info: PlayInfo, inProgress: boolean, done: boolean, resume?: { resumed: boolean; kept: () => boolean }) {
  const latest = useRef({ info, done, resume });
  latest.current = { info, done, resume };
  const started = useRef(!!resume?.resumed);
  useEffect(() => {
    if (inProgress && !started.current) trackStart(latest.current.info);
    else if (!inProgress && started.current && !latest.current.done) trackAbandon(latest.current.info);
    started.current = inProgress;
  }, [inProgress]);
  useEffect(
    () => () => {
      if (started.current && !latest.current.done && !latest.current.resume?.kept()) trackAbandon(latest.current.info);
      started.current = !!latest.current.resume?.resumed; // StrictMode remounts
    },
    [],
  );
}
