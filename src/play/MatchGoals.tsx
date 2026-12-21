import { useEffect, useRef, useState } from "react";
import { Flag, Target } from "lucide-react";
import { matchGoals, resignFacts, type GoalPlayer, type GoalProfile } from "./match-goals";
import { tr } from "../i18n/tm";

/**
 * MULTI-ENGAGEMENT: one small chip on the board ("목표 · 2위까지 7점") that opens a short list of what the player
 * can still reach in this match. Hidden when nothing reachable is left, for spectators and after the match.
 * Reward-looking lines live only in the resign summary (and only while the player is eligible).
 */
export function GoalChip({ me, players, profile, active }: { me: string; players: GoalPlayer[]; profile: GoalProfile | null; active: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const goals = active ? matchGoals({ me, players, profile }) : [];
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  if (!goals.length) return null;
  const first = goals[0];
  return (
    <div className="goal-chip" ref={ref} data-goal-chip>
      <button type="button" {...(goals.length > 1 ? { "aria-expanded": open } : {})} aria-label={goals.length > 1 ? tr("내 목표 {p0}개 보기", { p0: goals.length }) : tr("내 목표: {label}", { label: first.label })} onClick={() => goals.length > 1 && setOpen((v) => !v)}>
        <Target size={13} aria-hidden="true" /> <span>{first.label}</span>
        {goals.length > 1 && <em className="goal-more">+{goals.length - 1}</em>}
      </button>
      {open && goals.length > 1 && (
        <ul role="list" aria-label={tr("이번 경기 내 목표")}>
          {goals.map((g) => (
            <li key={g.id}>{g.label}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Body of the resign confirmation: progress, what finishing could still add (estimates) and reachable goals. */
export function ResignDetails({ me, players, profile, ai }: { me: string; players: GoalPlayer[]; profile: GoalProfile | null; ai?: boolean }) {
  const facts = resignFacts({ me, players, profile, ...(ai ? { ai } : {}) });
  if (facts.left <= 0) return null;
  return (
    <div className="resign-details" data-resign-details>
      <p className="resign-progress">
        <Flag size={13} aria-hidden="true" /> {facts.filled}{tr("/12 라운드 진행 · 남은")} {facts.left}{tr("라운드")}
      </p>
      {(facts.lines.length > 0 || facts.goals.length > 0) && (
        <ul role="list">
          {facts.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
          {facts.goals.map((g) => (
            <li key={g.id}>{g.label}</li>
          ))}
        </ul>
      )}
      {facts.note && <p className="resign-note">{facts.note}</p>}
    </div>
  );
}
