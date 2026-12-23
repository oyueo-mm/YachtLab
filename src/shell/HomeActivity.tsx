import { useEffect, useState, type ReactNode } from "react";
import { Award, CalendarCheck, Eye, ListChecks, Puzzle } from "lucide-react";
import { EconomyError, rewards, type RewardsView, type Snapshot } from "../identity/economy-client";
import { ACHIEVEMENTS } from "../economy/live/config";
import type { Features } from "../online/client";
import type { Route } from "../routes";
import type { Entry } from "./entries";
import { tr } from "../i18n/tm";

type Go = (route: Route) => void;

/**
 * Home activity row (D-244, design E): attendance, 오늘의 요트, quests, achievements and spectating, one short status
 * each. Every number is the server's:
 *  - 출석: GET /api/me/rewards, only when the 출석·보상 entry is visible (RETENTION on + signed in). A
 *    server that answers RETENTION_OFF / NOT_FOUND / ECONOMY_OFF hides the tile (no "준비 중" on home).
 *    Rewards waiting in the inbox are folded into the same tile ("보상 N개").
 *  - 퀘스트·업적: the economy snapshot the app already loads for the header (member or guest wallet).
 *    No snapshot (economy off, signed out without a guest wallet, load failed) → no tiles.
 *  - 관전방: the server's publicSpectate flag; opens the online screen on the 관전방 tab.
 *  - 오늘의 요트: the existing UI-1 entry rule (route + DAILY flag).
 * Nothing renders when no tile is available. No quest list or dashboard on home.
 */
export function HomeActivity({ server, features, entries, snapshot, navigate, watch = null }: { server: string | null; features: Features | null; entries: Entry[]; snapshot: Snapshot | null; navigate: Go; watch?: (() => void) | null }) {
  const rewardsOn = entries.some((e) => e.id === "rewards");
  const dailyOn = entries.some((e) => e.id === "daily");
  const view = useRewardsSummary(server, rewardsOn);
  const economyOn = features?.economy !== false && !!snapshot;

  const tiles: Tile[] = [];
  if (rewardsOn && view !== "off") {
    const loaded = view && view !== "error" ? view : null;
    const attendance = loaded?.status.attendance;
    const waiting = loaded?.inbox.length ?? 0;
    const parts = [!attendance ? tr("확인하기") : attendance.claimedToday ? tr("출석 완료") : tr("출석 전"), waiting ? tr("보상 {waiting}개", { waiting }) : ""].filter(Boolean);
    tiles.push({ id: "attendance", go: () => navigate("rewards"), icon: <CalendarCheck size={18} />, title: tr("출석"), status: parts.join(" · "), due: (!!attendance && !attendance.claimedToday) || waiting > 0 });
  }
  if (dailyOn) tiles.push({ id: "daily", go: () => navigate("daily"), icon: <Puzzle size={18} />, title: tr("오늘의 요트"), status: tr("오늘의 퍼즐") });
  if (economyOn) {
    const daily = snapshot.state.daily ?? [];
    const done = daily.filter((q) => q.done).length;
    tiles.push({
      id: "quests", go: () => navigate("quests"), icon: <ListChecks size={18} />, title: tr("퀘스트"),
      status: daily.length === 0 ? tr("확인하기") : done === daily.length ? tr("모두 완료") : tr("일일 {done}/{p1}", { done, p1: daily.length }),
      progress: daily.length ? done / daily.length : undefined,
    });
    const got = new Set(snapshot.state.achievements ?? []).size;
    tiles.push({ id: "achievements", go: () => navigate("achievements"), icon: <Award size={18} />, title: tr("업적"), status: `${got}/${ACHIEVEMENTS.length}` });
  }
  if (server && watch) tiles.push({ id: "watch", go: watch, icon: <Eye size={18} />, title: tr("관전방"), status: tr("공개 경기") });
  if (tiles.length === 0) return null;
  return (
    <nav className="lobby-today home-activity" aria-label={tr("오늘")}>
      <ul className={"home-activity-list n" + tiles.length}>
        {tiles.map((t) => (
          <li key={t.id}>
            <button type="button" className={"home-tile home-tile-" + t.id + (t.due ? " due" : "")} onClick={t.go}>
              <span className="home-tile-icon" aria-hidden="true">{t.icon}{t.due && <span className="home-tile-dot" />}</span>
              <span className="home-tile-text">
                <strong>{t.title}</strong>
                <span>{t.status}</span>
                {t.progress !== undefined && (
                  <span className="home-tile-bar" aria-hidden="true"><i style={{ width: `${Math.round(t.progress * 100)}%` }} /></span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

type Tile = { id: string; go: () => void; icon: ReactNode; title: string; status: string; due?: boolean; progress?: number };

/** null while loading, "off" when the server says the feature is off, "error" for any other failure. */
function useRewardsSummary(server: string | null, on: boolean) {
  const [view, setView] = useState<RewardsView | "off" | "error" | null>(null);
  useEffect(() => {
    if (!server || !on) return setView(null);
    let live = true;
    rewards(server).then(
      (v) => live && setView(v),
      (e) => live && setView(e instanceof EconomyError && ["RETENTION_OFF", "NOT_FOUND", "ECONOMY_OFF"].includes(e.code) ? "off" : "error"),
    );
    return () => {
      live = false;
    };
  }, [server, on]);
  return view;
}
