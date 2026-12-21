import { useState } from "react";
import { Home } from "lucide-react";
import { setRoomInUrl } from "../online/client";
import OnlineGame from "./OnlineGame";
import { tr } from "../i18n/tm";

/**
 * Spectator screen (read-only). SPECTATE-2: this is the players' own match screen (`OnlineGame` → 1:1 table
 * or `MultiTable`) opened with a watch key, so seats, names, titles, frames, the current turn, chat bubbles,
 * emotes, the equipped board / dice / effects, record moments and sounds are the very same components the
 * players see. Watch mode only removes the match controls (roll, hold, score, chat dock, resign, rematch,
 * room settings); the server ignores any game message from a spectator socket anyway (room.ts → SPECTATOR).
 * This wrapper only keeps the "관전 종료" screen for a watch that the server ended (link revoked, room gone).
 */
export default function OnlineWatch({ server, code, watchKey, onLeave }: { server: string; code: string; watchKey: string; onLeave: (message?: string) => void }) {
  const [fatal, setFatal] = useState("");
  const leave = () => {
    setRoomInUrl(null);
    const url = new URL(location.href);
    url.searchParams.delete("watch");
    url.searchParams.delete("k");
    history.replaceState(history.state, "", url.toString());
    onLeave();
  };
  if (fatal)
    return (
      <section className="setup online-entry" aria-labelledby="watch-title">
        <div className="setup-head">
          <h1 id="watch-title">{tr("관전")}</h1>
        </div>
        <div className="setup-body">
          <p className="online-invite-blocked" role="alert">
            {fatal}
          </p>
          <button type="button" className="primary" onClick={leave}>
            <Home size={15} /> {tr("홈으로")}
          </button>
        </div>
      </section>
    );
  return <OnlineGame server={server} code={code} watchKey={watchKey} onLeave={(message) => (message ? setFatal(message) : onLeave())} />;
}
