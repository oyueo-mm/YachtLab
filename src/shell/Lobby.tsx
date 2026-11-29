import { ArrowRight, BookOpen, Bot, Dices, Globe, Shuffle, Smartphone, Trophy, UsersRound } from "lucide-react";
import type { MatchController } from "../online/useBackgroundMatch";
import { useNickname } from "../identity/display-name";
import type { Snapshot } from "../identity/economy-client";
import type { Route } from "../routes";
import { useServerFeatures, visibleEntries } from "./entries";
import { HomeActivity } from "./HomeActivity";

type Go = (route: Route) => void;

/**
 * MOBILE-HOME (D-243): a compact start screen. The intro paragraph stays in the DOM right after the h1 (the
 * static entry in index.html carries the same text for search), only its visual weight shrinks. Quick match
 * lives inside the online card next to the full online menu, and the daily activity summary (D-244) sits
 * under the two mode cards. Phones in landscape get two columns (D-245, lobby-home.css).
 */
export function Lobby({ navigate, server = null, signedIn = false, match, snapshot = null }: { navigate: Go; server?: string | null; signedIn?: boolean; match?: MatchController; snapshot?: Snapshot | null }) {
  const features = useServerFeatures(server);
  const entries = visibleEntries(features, signedIn);
  const quick = !!match && !!features?.quickMatch;
  return (
    <section className="lobby lobby-v3 lobby-v4" aria-labelledby="lobby-title">
      <header className="lobby-hero">
        <h1 id="lobby-title">온라인 요트다이스</h1>
        <p>야추 다이스로도 불리는 12칸 요트다이스를 PC와 모바일에서 무료로 즐기세요. 친구를 링크로 초대해 온라인 멀티플레이를 하거나, 다섯 난이도의 AI와 1:1로 대전할 수 있어요.</p>
      </header>
      <div className="lobby-modes">
        {/* A group, not one big button: it holds two actions. The "온라인 대전하기" button stretches over the
            whole card (::after) so a tap anywhere outside the quick-match button still opens the online menu. */}
        <div className={"mode-card mode-online mode-primary mode-main lobby-online" + (quick ? " has-quick" : "")} role="group" aria-labelledby="lobby-online-title">
          <span className="mode-icon" aria-hidden="true">
            <Globe size={26} />
          </span>
          <span className="mode-text">
            <strong id="lobby-online-title">온라인 대전</strong>
            <span>빠른 대전 · 친구 대전 · 관전방</span>
          </span>
          <span className="lobby-online-actions">
            {quick && <HomeQuickMatch match={match} />}
            <button type="button" className="mode-cta lobby-online-open" onClick={() => navigate("online")}>
              온라인 대전하기 <ArrowRight size={16} aria-hidden="true" />
            </button>
          </span>
        </div>
        <button type="button" className="mode-card mode-offline mode-sub" onClick={() => navigate("offline")}>
          <span className="mode-icon" aria-hidden="true">
            <Dices size={22} />
          </span>
          <span className="mode-text">
            <strong>오프라인 대전</strong>
            <span>1인 플레이 · AI 대전 · 한 기기에서 함께</span>
          </span>
          <ArrowRight className="mode-arrow" size={20} aria-hidden="true" />
        </button>
      </div>
      <HomeActivity server={server} features={features} entries={entries} snapshot={snapshot} navigate={navigate} />
      {/* The static entry and hydrated lobby link to the same help pages. */}
      <nav className="lobby-links" aria-label="도구와 안내">
        <a className="lobby-guide" href={`${import.meta.env.BASE_URL}guide/`}> <BookOpen size={17} aria-hidden="true" /> 규칙</a>
        <a href={`${import.meta.env.BASE_URL}faq/`}>자주 묻는 질문</a>
      </nav>
    </section>
  );
}

/**
 * NEXT-1 1-F: start a quick match from home without leaving it. Only the floating match popup opens; the
 * page stays. While a wait (or a pairing) is running the same button shows it instead of starting another.
 */
function HomeQuickMatch({ match }: { match: MatchController }) {
  const name = useNickname();
  const phase = match.state.phase;
  // A network drop keeps the ticket (the popup offers "매칭 다시 확인"), same as the online screen.
  const running = phase !== "idle" && !(match.state.phase === "error" && match.state.code !== "NETWORK");
  return running ? (
    <button type="button" className="lobby-quick-button active" onClick={() => match.setDisplay("expanded")}>
      <Shuffle size={18} aria-hidden="true" /> 매칭 중 · 상태 보기
    </button>
  ) : (
    <button type="button" className="lobby-quick-button" onClick={() => match.start(name)}>
      <Shuffle size={18} aria-hidden="true" /> 빠른 대전 시작
    </button>
  );
}

export function OfflineSelect({ navigate, startSolo }: { navigate: Go; startSolo: () => void }) {
  return (
    <section className="mode-select" aria-labelledby="offline-title">
      <h1 id="offline-title" className="lobby-title">
        오프라인 대전
      </h1>
      <div className="lobby-modes">
        <button type="button" className="mode-card mode-solo" onClick={startSolo}>
          <span className="mode-icon" aria-hidden="true">
            <Trophy size={26} />
          </span>
          <span className="mode-text">
            <strong>1인 플레이</strong>
            <span>12라운드 혼자 최고 점수 도전</span>
          </span>
          <ArrowRight className="mode-arrow" size={22} aria-hidden="true" />
        </button>
        <button type="button" className="mode-card mode-ai" onClick={() => navigate("play-setup")}>
          <span className="mode-icon" aria-hidden="true">
            <Bot size={26} />
          </span>
          <span className="mode-text">
            <strong>사람 vs AI</strong>
            <span>5단계 난이도의 AI와 1:1 대결</span>
          </span>
          <ArrowRight className="mode-arrow" size={22} aria-hidden="true" />
        </button>
        <button type="button" className="mode-card mode-local" onClick={() => navigate("pvp-setup")}>
          <span className="mode-icon" aria-hidden="true">
            <UsersRound size={26} />
          </span>
          <span className="mode-text">
            <strong>사람 vs 사람</strong>
            <span>한 기기에서 2~50명이 번갈아 플레이</span>
          </span>
          <ArrowRight className="mode-arrow" size={22} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

/** Only for a build without an online server address (local preview): nothing here pretends to matchmake. */
export function OnlineSoon({ navigate }: { navigate: Go }) {
  return (
    <section className="online-soon" aria-labelledby="online-title">
      <span className="online-soon-icon" aria-hidden="true">
        <Smartphone size={30} />
      </span>
      <h1 id="online-title">온라인 서버에 연결되어 있지 않아요</h1>
      <p>이 화면에는 온라인 대전 서버 주소가 설정되어 있지 않아 다른 플레이어와 대전할 수 없어요. 오프라인 대전을 이용해 주세요.</p>
      <div className="online-soon-actions">
        <button type="button" className="primary" onClick={() => navigate("offline")}>
          오프라인 대전 하기 <ArrowRight size={16} />
        </button>
        <button type="button" className="secondary" onClick={() => navigate("home")}>
          홈으로
        </button>
      </div>
    </section>
  );
}
