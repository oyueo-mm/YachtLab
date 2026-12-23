import { useState } from "react";
import { HELP_GUIDES } from "../ui/help-guides";
import { requestGuide } from "../ui/Coach";
import { OPEN_SERVICE_INTRO_EVENT } from "../play/service-intro-event";
import { t } from "../i18n";
import { LESSON_DESIGN_KEY, lessonDesign } from "../play/lesson-design";
import type { Route } from "../routes";
import { readTutorialState, reproduceFirstVisit, resetTutorialMarkers, type TutorialSnapshot } from "./tutorial-lab-state";

/**
 * ADMIN-TEST-CENTER-1 (OWNER 12-04): every tutorial in one place — list, run one on its own, see whether this
 * browser has finished or skipped it, reset that state and reproduce a first visit. It reuses the real tutorials
 * and guides (nothing is copied), and it only changes this browser's own markers: no server call, no account,
 * no record, no reward. Opened from the admin console's 연구실 menu only.
 */
type Entry = { id: string; title: string; text: string; run: () => void; marker: (s: TutorialSnapshot) => string };
const RESET_WARNING = "이 브라우저의 로그인·방 정보·기록을 지우고 처음 방문한 상태로 만들어요. 계속할까요?";
const done = (v: unknown) => (v ? "본 기록 있음" : "아직 안 봄");

export default function TutorialLab({ navigate }: { navigate: (r: Route) => void }) {
  const [snap, setSnap] = useState(readTutorialState);
  const [notice, setNotice] = useState("");
  const refresh = () => setSnap(readTutorialState());
  const guideRun = (id: string, route: Route) => () => { requestGuide(id); navigate(route); };

  const entries: Entry[] = [
    { id: "welcome", title: "첫 방문 환영", text: "처음 온 브라우저에 홈에서 뜨는 환영과 규칙 안내예요. 실행하면 방문 상태를 처음으로 돌리고 홈을 열어요.", run: () => { if (!confirm(RESET_WARNING)) return; reproduceFirstVisit(); location.hash = ""; location.reload(); },
      marker: (s) => (s.welcomeWouldShow ? "지금 홈에서 뜸" : "지금은 안 뜸") + (s.outcome ? ` · 결과 ${s.outcome}` : "") },
    { id: "first-game", title: "첫 게임 튜토리얼", text: "주사위 굴리기·고정·족보 선택을 실제 화면에서 익혀요.", run: () => navigate("tutorial"), marker: (s) => s.outcome ? `결과 ${s.outcome}` : s.auto ? "시작함" : "아직 안 봄" },
    { id: "lesson", title: "규칙 레슨", text: "규칙 페이지에서 다시 여는 6쪽 레슨이에요.", run: () => navigate("learn"), marker: (s) => (s.lessonStep ? `${s.lessonStep}쪽에서 멈춤` : "—") },
    ...(["a", "b", "c"] as const).map((d) => ({
      id: `lesson-design-${d}`, title: d === "a" ? "규칙 레슨 · A안 (운영 디자인)" : d === "b" ? "규칙 레슨 · B안 (현재 개선 디자인)" : "규칙 레슨 · C안 (과감한 재설계)",
      text: d === "a" ? "지금 운영 중인 레슨 화면으로 열어요." : d === "c" ? "레슨 전체를 어두운 게임 테이블 위에 올리고, 주사위를 크게, 설명은 종이 카드로, 정오답은 큰 배너로 바꾼 화면이에요. 이 브라우저에서만 보여요." : "세로 휴대폰 주사위 확대·트레이·정오답 표시, 1단계 테이블 장면을 적용한 화면으로 열어요. 이 브라우저에서만 보여요.",
      run: () => { if (d === "a") localStorage.removeItem(LESSON_DESIGN_KEY); else localStorage.setItem(LESSON_DESIGN_KEY, d); navigate("learn"); },
      marker: () => (lessonDesign() === d ? "선택됨" : "—"),
    })),
    { id: "service-intro", title: "서비스 소개", text: "설정 도움말에서 여는 네 가지 서비스 소개예요.", run: () => { navigate("home"); window.setTimeout(() => window.dispatchEvent(new Event(OPEN_SERVICE_INTRO_EVENT)), 400); }, marker: () => "—" },
    ...HELP_GUIDES.map((g) => ({
      id: g.id, title: t(g.title), text: `${t(g.title)}을 처음 열었을 때처럼 다시 보여 줘요. 화면이 안내 대상이 있어야 열려요(보관함은 로그인 필요).`, run: guideRun(g.id, g.route), marker: (s: TutorialSnapshot) => done(s.coach[g.id]),
    })),
    { id: "rewards", title: "보상함 안내", text: "보상 화면의 안내예요.", run: guideRun("rewards", "rewards"), marker: (s) => done(s.coach.rewards) },
    { id: "review", title: "복기 투어", text: "게임 복기 화면에서 처음 한 번 뜨는 안내예요. 여기서는 본 기록만 초기화할 수 있어요(복기는 끝난 게임에서 열어요).", run: () => navigate("records"), marker: (s) => [s.reviewTour.solo && `혼자 ${s.reviewTour.solo}`, s.reviewTour.match && `대전 ${s.reviewTour.match}`].filter(Boolean).join(" · ") || "아직 안 봄" },
  ];
  const act = (message: string, fn: () => void) => { fn(); setNotice(message); refresh(); };

  return (
    <section className="lab-hub" aria-labelledby="tutorial-lab-title">
      <div className="lab-hub-heading">
        <h1 id="tutorial-lab-title">튜토리얼 테스트</h1>
        <p>튜토리얼과 안내를 하나씩 실행하고, 이 브라우저의 완료·건너뜀 상태를 바꿔 볼 수 있어요. 서버와 계정에는 아무것도 쓰지 않아요.</p>
      </div>
      <div className="lab-demo">
        <h2>상태 초기화</h2>
        <div className="lab-actions">
          <button type="button" className="secondary" onClick={() => act("튜토리얼·안내를 본 기록을 지웠어요.", resetTutorialMarkers)}>완료·건너뜀 기록 초기화</button>
          <button
            type="button"
            className="secondary"
            onClick={() => { if (!confirm(RESET_WARNING)) return; const removed = reproduceFirstVisit(); act(`최초 방문 상태로 만들었어요(지운 항목 ${removed.length}개). 홈을 열면 환영이 떠요.`, () => {}); }}
          >최초 방문 환경 재현</button>
          <button type="button" className="secondary" onClick={() => { location.hash = ""; location.reload(); }}>홈 열기</button>
        </div>
        {notice && <p role="status">{notice}</p>}
        <p className="lab-hint">현재: 방문 표시 {snap.visit ?? "없음"} · 첫 튜토리얼 {snap.outcome ?? snap.auto ?? "없음"} · 안내 본 기록 {Object.keys(snap.coach).length}개</p>
      </div>
      <div className="lab-tools">
        {entries.map((e) => (
          <button type="button" key={e.id} className="lab-tool" onClick={() => { e.run(); window.setTimeout(refresh, 0); }}>
            <strong>{e.title}</strong>
            <span>{e.text}</span>
            <small>{e.marker(snap)}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
