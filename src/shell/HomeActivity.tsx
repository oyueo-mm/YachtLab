import { useEffect, useState, type ReactNode } from "react";
import { Award, CalendarCheck, ChevronRight, Gift, ListChecks, Puzzle } from "lucide-react";
import { EconomyError, rewards, type RewardsView, type Snapshot } from "../identity/economy-client";
import { ACHIEVEMENTS } from "../economy/live/config";
import type { Features } from "../online/client";
import type { Route } from "../routes";
import type { Entry } from "./entries";

type Go = (route: Route) => void;

/**
 * MOBILE-HOME (D-244): today's activity at a glance under the mode cards — attendance, daily quests,
 * achievements and the reward inbox. Every number is the server's:
 *  - 출석·보상함: GET /api/me/rewards, only when the 출석·보상 entry is visible (RETENTION on + signed in).
 *    A server that answers RETENTION_OFF / NOT_FOUND / ECONOMY_OFF hides both tiles (no "준비 중" on home).
 *  - 퀘스트·업적: the economy snapshot the app already loads for the header (member or guest wallet).
 *    No snapshot (economy off, signed out without a guest wallet, load failed) → no tiles.
 *  - 오늘의 요트: the existing UI-1 entry rule (route + DAILY flag).
 * Nothing renders when no tile is available, so the production state with features off looks like before.
 */
export function HomeActivity({ server, features, entries, snapshot, navigate }: { server: string | null; features: Features | null; entries: Entry[]; snapshot: Snapshot | null; navigate: Go }) {
  const rewardsOn = entries.some((e) => e.id === "rewards");
  const dailyOn = entries.some((e) => e.id === "daily");
  const view = useRewardsSummary(server, rewardsOn);
  const economyOn = features?.economy !== false && !!snapshot;

  const tiles: Tile[] = [];
  if (dailyOn) tiles.push({ id: "daily", route: "daily", icon: <Puzzle size={18} />, title: "오늘의 요트", status: "오늘의 퍼즐" });
  if (rewardsOn && view !== "off") {
    const attendance = view && view !== "error" ? view.status.attendance : null;
    tiles.push({
      id: "attendance", route: "rewards", icon: <CalendarCheck size={18} />, title: "출석",
      status: !attendance ? "확인하기" : attendance.claimedToday ? "오늘 출석 완료" : "오늘 출석 전",
      due: !!attendance && !attendance.claimedToday,
    });
  }
  if (economyOn) {
    const daily = snapshot.state.daily ?? [];
    const done = daily.filter((q) => q.done).length;
    tiles.push({
      id: "quests", route: "quests", icon: <ListChecks size={18} />, title: "퀘스트",
      status: daily.length === 0 ? "확인하기" : done === daily.length ? "오늘 모두 완료" : `일일 ${done}/${daily.length}`,
      progress: daily.length ? done / daily.length : undefined,
    });
  }
  if (rewardsOn && view !== "off") {
    const waiting = view && view !== "error" ? view.inbox.length : null;
    tiles.push({
      id: "inbox", route: "rewards", icon: <Gift size={18} />, title: "보상함",
      status: waiting === null ? "확인하기" : waiting > 0 ? `새 보상 ${waiting}개` : "새 보상 없음",
      due: !!waiting,
    });
  }
  if (economyOn) {
    const got = new Set(snapshot.state.achievements ?? []).size;
    tiles.push({ id: "achievements", route: "achievements", icon: <Award size={18} />, title: "업적", status: `${got}/${ACHIEVEMENTS.length} 달성` });
  }
  if (tiles.length === 0) return null;
  return (
    <nav className="lobby-today home-activity" aria-label="오늘">
      <ul className={"home-activity-list n" + tiles.length}>
        {tiles.map((t) => (
          <li key={t.id}>
            <button type="button" className={"home-tile" + (t.due ? " due" : "")} onClick={() => navigate(t.route)}>
              <span className="home-tile-icon" aria-hidden="true">{t.icon}</span>
              <span className="home-tile-text">
                <strong>{t.title}</strong>
                <span>{t.status}</span>
                {t.progress !== undefined && (
                  <span className="home-tile-bar" aria-hidden="true"><i style={{ width: `${Math.round(t.progress * 100)}%` }} /></span>
                )}
              </span>
              {t.due ? <span className="home-tile-dot" aria-hidden="true" /> : <ChevronRight className="home-tile-arrow" size={16} aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

type Tile = { id: string; route: Route; icon: ReactNode; title: string; status: string; due?: boolean; progress?: number };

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
