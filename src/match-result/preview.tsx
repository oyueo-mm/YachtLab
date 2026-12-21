/**
 * A3 개발용 미리보기 (dev 서버 전용: /YachtLab/match-result-preview.html).
 * 운영 빌드 입력(index.html)에 포함되지 않으며, 예시 데이터는 실제 경기 기록이 아니다.
 */
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { categories, names, type Card, type Category } from "../engine";
import { installAudioUnlock } from "../sound";
import type { MotionLevel } from "../settings";
import { SCENARIOS } from "./fixtures";
import type { ReviewStats } from "./result-review";
import { MatchResultPanel } from "./MatchResultPanel";
import { ZeroScoreToast } from "./ZeroScoreToast";
import { zeroScoreNotice, type ZeroScoreNotice } from "./zero-score";
import "../styles.css";
import "../shell.css";
import { tr } from "../i18n/tm";

installAudioUnlock();

const SAMPLE_CARD: Card = { aces: 3, deuces: 6, threes: 9, choice: 22 };

/** Example numbers for the card layout (not from a real analysis). `?stats=ready|pending|none` picks the state. */
function sampleStats(state: string | null, seats: number, solo: boolean): ReviewStats | undefined {
  if (state === "pending") return { state: "pending", seats: [], unit: "%p" };
  if (state === "none") return { state: "none", seats: [], unit: "%p" };
  if (state !== "ready") return undefined;
  const values = [{ accuracy: 92.4, luck: 12.5 }, { accuracy: 78.1, luck: -50 }, { accuracy: 100, luck: 0 }, { accuracy: 64.9, luck: -3.21 }];
  return { state: "ready", unit: solo ? "pt" : "%p", seats: Array.from({ length: seats }, (_, i) => values[i % values.length]) };
}

function Preview() {
  const [id, setId] = useState(() => new URLSearchParams(location.search).get("s") ?? SCENARIOS[0].id);
  const [motion, setMotion] = useState<MotionLevel | "auto">("auto");
  const [run, setRun] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const [zero, setZero] = useState<ZeroScoreNotice | null>(null);
  const [friendSent, setFriendSent] = useState(false);
  const scenario = SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
  const note = (text: string) => setLog((l) => [text, ...l].slice(0, 5));
  const fireZero = (category: Category) => {
    const after: Card = { ...SAMPLE_CARD, [category]: 0 };
    setZero(zeroScoreNotice(category, after, `${category}-${Date.now()}`));
  };
  return (
    <main style={{ padding: 16, maxWidth: 900, margin: "0 auto", display: "grid", gap: 12 }}>
      <h1 style={{ fontSize: 20, margin: 0 }}>{tr("A3 경기 결과 미리보기")} <small style={{ fontWeight: 400, color: "#6b6b6b" }}>{tr("개발용 · 예시 데이터")}</small></h1>
      <label>{tr("장면")}{" "}
        <select aria-label={tr("장면")} value={id} onChange={(e) => { setId(e.target.value); setRun((n) => n + 1); setFriendSent(false); }}>
          {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <label>{tr("동작")}{" "}
        <select aria-label={tr("동작")} value={motion} onChange={(e) => { setMotion(e.target.value as MotionLevel | "auto"); setRun((n) => n + 1); }}>
          <option value="auto">{tr("설정 따름")}</option><option value="full">{tr("전체")}</option><option value="lite">{tr("가볍게")}</option><option value="none">{tr("동작 줄이기")}</option>
        </select>
      </label>
      <button type="button" className="secondary" onClick={() => setRun((n) => n + 1)}>{tr("결과 창 다시 띄우기")}</button>
      <section aria-label={tr("0점 기록 미리보기")} style={{ position: "relative", minHeight: 120, border: "1px dashed #ccc", borderRadius: 12, padding: 10 }}>
        <p style={{ margin: "0 0 6px" }}>{tr("0점 기록 팝업 (예시 카드: 에이스 3 · 듀스 6 · 트리플 9 · 초이스 22)")}</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {categories.filter((c) => SAMPLE_CARD[c] === undefined).map((c) => <button key={c} type="button" className="secondary" onClick={() => fireZero(c)}>{names[c]} {tr("0점")}</button>)}
        </div>
        <ZeroScoreToast notice={zero} onDone={() => setZero(null)} sound motion={motion === "auto" ? undefined : motion} />
      </section>
      <ul aria-label={tr("동작 기록")}>{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
      <MatchResultPanel key={`${id}-${run}`} input={scenario.input} reviewStats={sampleStats(new URLSearchParams(location.search).get("stats"), scenario.input.seats.length, scenario.input.mode === "solo")} sound="full" motion={motion === "auto" ? undefined : motion}
        actions={{
          onRematch: scenario.input.seats.length > 1 ? () => note(tr("재대결")) : undefined,
          rematchLabel: scenario.input.mode === "solo" ? tr("다시 하기") : undefined,
          onReview: scenario.input.seats.length === 2 || scenario.input.mode === "solo" ? () => note(tr("게임 리뷰")) : undefined,
          addFriend: scenario.friend ? { name: scenario.input.seats.find((s) => !s.you)!.name, sent: friendSent, onClick: () => { setFriendSent(true); note(tr("친구 요청")); } } : undefined,
          onShare: () => note(tr("공유")),
          onHome: () => note(tr("홈으로")),
        }} />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Preview /></StrictMode>);
