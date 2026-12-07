import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { t } from "../i18n";
import * as api from "./client";
import { dailyStreak } from "./calendar";
import "./daily.css";

/** Reference average of the DP Expert on the same kind of dice; shown next to the player's average. */
export const AI_REFERENCE_SCORE = 192;

/** 오늘의 요트 personal stats: the five stat tiles, with the past official records when `detailed`. Same numbers the daily main screen used to show. */
export function DailyStatsPanel({ history, detailed = false }: { history: api.History; detailed?: boolean }) {
  const h = history.history;
  const streak = useMemo(() => dailyStreak(h.records.map((r) => r.date), history.today), [h.records, history.today]);
  return (
    <>
      <ul className="daily-stats">
        <li><span>{t("daily.stats.best")}</span><strong>{h.best ? t("daily.stats.score", { n: h.best.score }) : "—"}</strong>{h.best && <small>{h.best.date}</small>}</li>
        <li><span>{t("daily.stats.played")}</span><strong>{t("daily.stats.days", { n: h.played })}</strong><small>{t("daily.stats.completed", { n: h.completed })}</small></li>
        <li><span>{t("daily.stats.average")}</span><strong>{h.average === null ? "—" : h.average.toFixed(1)}</strong><small>{t("daily.stats.aiRef", { n: AI_REFERENCE_SCORE })}</small></li>
        <li><span>{t("daily.stats.streak")}</span><strong>{t("daily.stats.days", { n: streak })}</strong></li>
        <li><span>{t("daily.stats.puzzle")}</span><strong>{h.puzzles.correct}/{h.puzzles.answered}</strong><small>{t("daily.stats.puzzleSub")}</small></li>
      </ul>
      {detailed && h.records.length > 0 && (
        <ol className="daily-history">
          {h.records.slice(0, 14).map((r) => <li key={r.date}><span>{r.date}</span><span>{r.status === "finished" ? t("daily.stats.score", { n: r.score ?? 0 }) : r.status === "playing" ? t("daily.stats.playing") : t("daily.stats.expired")}</span></li>)}
        </ol>
      )}
    </>
  );
}

/** Profile section: the best score by default, everything else behind 자세히. Members only (the history is an account record). */
export function DailyProfileSection({ server }: { server: string | null }) {
  const member = api.signedIn();
  const [history, setHistory] = useState<api.History | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!server || !member) return;
    let live = true;
    api.history(server).then((h) => live && setHistory(h)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [server, member]);
  if (!server || !member || !history) return null;
  const best = history.history.best;
  return (
    <section className="daily-profile" aria-labelledby="daily-profile-title">
      <h2 id="daily-profile-title">{t("daily.stats.title")}</h2>
      <div className="daily-profile-best">
        <span>{t("daily.stats.best")}</span>
        <strong>{best ? t("daily.stats.score", { n: best.score }) : "—"}</strong>
        {best && <small>{best.date}</small>}
        <button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t("daily.stats.more")} {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
      </div>
      {open && <DailyStatsPanel history={history} detailed />}
    </section>
  );
}
