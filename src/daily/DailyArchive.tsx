import { ChevronLeft } from "lucide-react";
import { t } from "../i18n";
import { archiveDates, kstDate } from "./calendar";
import { archiveResults } from "./archive";
import "./daily.css";

/** 지난 도전: its own screen (not a list on the main screen). Replay a closed day's dice or open that day's puzzles; practice only, no official record or reward. */
export function DailyArchive({ now, onBack, onPlay, onPuzzles }: { now: number; onBack: () => void; onPlay: (date: string) => void; onPuzzles: (date: string) => void }) {
  const dates = archiveDates(now, 30);
  const local = archiveResults();
  return (
    <section className="econ-page daily-page daily-archive" aria-labelledby="daily-archive-title">
      <button type="button" className="text-button daily-back" onClick={onBack}><ChevronLeft size={15} aria-hidden="true" /> {t("daily.home.back")}</button>
      <h1 id="daily-archive-title">{t("daily.home.past")}</h1>
      {!dates.length ? <p className="econ-note">{t("daily.archive.none")}</p> : (
        <ul>
          {dates.map((d) => {
            const best = local.filter((r) => r.date === d).reduce<number | null>((b, r) => (b === null || r.score > b ? r.score : b), null);
            return (
              <li key={d}>
                <span>{d}{d === kstDate(now) ? ` ${t("daily.archive.today")}` : ""}</span>
                {best !== null && <small>{t("daily.archive.best", { n: best })}</small>}
                <button className="secondary" onClick={() => onPlay(d)}>{t("daily.archive.replay")}</button>
                <button className="secondary" onClick={() => onPuzzles(d)}>{t("daily.archive.puzzles")}</button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="daily-rank-note">{t("daily.archive.note")}</p>
    </section>
  );
}
