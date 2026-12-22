import { Suspense, lazy, useState } from "react";
import { Copy, Eye, LogOut, MessageCircle } from "lucide-react";
import { tr } from "../i18n/tm";
import { t } from "../i18n";
import { DEFAULT_LOADOUT, publicLook } from "../economy/live/catalog";
import { PlayerTag } from "../play/Looks";
import { LobbyPanel } from "../play/OnlineMulti";
import type { LobbyState } from "../online/wire";
import type { PlayerView } from "../online/server-engine";
import { designOn } from "./variant";
import "../online.css";
import "../social/quick-bar.css";

type ViewPlayer = PlayerView["players"][number];
const look = publicLook(DEFAULT_LOADOUT, new Map());
const player = (playerId: string, name: string, seat: number) => ({ playerId, name, seat, card: {}, total: 0, status: "active" }) as unknown as ViewPlayer;
const PLAYERS = [player("p1", "Captain", 0), player("p2", "Marina", 1)];

const RoomC = designOn("c-room") ? lazy(() => import("./c/RoomC")) : null;

/** `?scene=room`: the friend waiting room with an example guest. The roster and settings are the real panel; no room exists behind it. */
export default function RoomScene() {
  return RoomC ? <Suspense fallback={null}><RoomC /></Suspense> : <Room />;
}

function Room() {
  const [seats, setSeats] = useState(4);
  const [settings, setSettings] = useState<LobbyState["settings"]>({ mode: "turns", timeoutMs: 120_000 });
  const [intent, setIntent] = useState<"ready" | "watch" | "idle">("idle");
  const lobby: LobbyState = { hostId: "p1", ready: {}, settings, maxPlayers: 4, minPlayers: 2, readyFree: true, capacity: { min: 2, max: 4 }, intent: { p1: intent, p2: "idle" } };
  const none = () => undefined;
  return (
    <div className="app-shell">
      <main className="main page-online-room">
        <section className="online-lobby" aria-labelledby="online-lobby-title">
          <h1 id="online-lobby-title">{tr("대기실")}</h1>
          <div className="online-room-code">
            <span>{tr("초대 코드")}</span>
            <strong aria-label={tr("초대 코드")}>YDL247</strong>
            <div className="online-invite-actions">
              <button type="button" className="primary"><Copy size={15} /> {tr("초대 링크 복사")}</button>
              <button type="button" className="secondary"><Copy size={15} /> {tr("초대 코드 복사")}</button>
            </div>
          </div>
          <div className="online-lobby-tools"><button type="button" className="text-button"><Eye size={15} /> {tr("관전")}</button></div>
          <LobbyPanel lobby={lobby} seats={seats} players={PLAYERS} me="p1" online={["p1", "p2"]} disabled={false}
            renderTag={(p) => <strong><PlayerTag name={p.name} look={look} me={p.playerId === "p1"} /></strong>}
            onReady={none} onTransfer={none} onStart={none} onIntent={setIntent} onSeats={setSeats}
            onSettings={(mode, timeoutMs, team) => setSettings({ mode, timeoutMs, team })} />
          <div className="lobby-chat"><div className="quick-dock"><div className="quick-bar"><button type="button" className="quick-more quick-bubble"><MessageCircle size={17} aria-hidden="true" /> {t("quick.bar")}</button></div></div></div>
          <button type="button" className="text-button online-leave"><LogOut size={15} /> {tr("방 나가기")}</button>
        </section>
      </main>
    </div>
  );
}
