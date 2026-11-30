import { useEffect, useRef } from "react";
import { trackAbandon, trackStart, type PlayInfo } from "./play-stats";

/**
 * ANALYTICS-2: game start / abandon counters for a game screen (no-op while statistics are off).
 * Start = the first action of a game (inProgress rises); abandon = a started game that stops being in progress
 * without finishing (restart mid-game, leaving the screen). Finishing is counted by the screen with trackFinish.
 */
export function usePlayStats(info: PlayInfo, inProgress: boolean, done: boolean) {
  const latest = useRef({ info, done });
  latest.current = { info, done };
  const started = useRef(false);
  useEffect(() => {
    if (inProgress && !started.current) trackStart(latest.current.info);
    else if (!inProgress && started.current && !latest.current.done) trackAbandon(latest.current.info);
    started.current = inProgress;
  }, [inProgress]);
  useEffect(
    () => () => {
      if (started.current && !latest.current.done) trackAbandon(latest.current.info);
      started.current = false;
    },
    [],
  );
}
