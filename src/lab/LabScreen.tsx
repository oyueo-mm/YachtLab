import { lazy, Suspense } from "react";
import { Bot, Box, Coins, FlaskConical, GraduationCap, Sparkles, Trophy, Users, type LucideIcon } from "lucide-react";
import DiceLab from "./DiceLab";
import HomeDemo from "../HomeDemo";
import type { Match } from "../match";
import type { Replay } from "../replay";
import type { AnalysisSource } from "../ReplayViewer";
import { routes, type Route } from "../routes";
import { Analysis, Spectator, Tournament } from "./LabPages";

// The economy study (simulator + results) is its own lazily loaded chunk.
const EconomyLab = lazy(() => import("./EconomyLab"));
const CosmeticsLab = lazy(() => import("./CosmeticsLab"));
const TutorialLab = lazy(() => import("./TutorialLab"));
const TestLab = lazy(() => import("../testlab/TestLab"));

/**
 * Research lab entry (lazy-loaded chunk). Everything here is an advanced/research tool,
 * structurally separated from the regular game modes. Opened from the admin console only (LabGuard).
 */
export default function LabScreen({
  route,
  navigate,
  replay,
  clearReplay,
  openReplay,
  arenaSource,
  analysisSource,
  onBranch,
  onAnalyze,
}: {
  route: Route;
  navigate: (r: Route) => void;
  replay: Match | null;
  clearReplay: () => void;
  openReplay: (m: Match) => void;
  arenaSource: { replay: Replay; index: number } | null;
  analysisSource: AnalysisSource | null;
  onBranch: (r: Replay, index: number) => void;
  onAnalyze: (s: AnalysisSource) => void;
}) {
  if (route === "watch") return <Spectator initial={replay} source={arenaSource} onBranch={onBranch} onAnalyze={onAnalyze} clearInitial={clearReplay} />;
  if (route === "tournament") return <Tournament openReplay={openReplay} />;
  if (route === "analysis") return <Analysis initial={analysisSource} />;
  if (route === "dice-lab") return <DiceLab />;
  if (route === "cosmetics-lab")
    return (
      <Suspense fallback={<p className="lab-loading" role="status">미리보기를 불러오는 중…</p>}>
        <CosmeticsLab />
      </Suspense>
    );
  if (route === "tutorial-lab")
    return (
      <Suspense fallback={<p className="lab-loading" role="status">튜토리얼 테스트를 불러오는 중…</p>}>
        <TutorialLab navigate={navigate} />
      </Suspense>
    );
  if (route === "test-lab")
    return (
      <Suspense fallback={<p className="lab-loading" role="status">테스트 연구실을 불러오는 중…</p>}>
        <TestLab onExit={() => navigate("lab")} />
      </Suspense>
    );
  if (route === "economy-lab")
    return (
      <Suspense fallback={<p className="lab-loading" role="status">경제 연구실을 불러오는 중…</p>}>
        <EconomyLab />
      </Suspense>
    );
  const tools: { id: Route; icon: LucideIcon; text: string }[] = [
    { id: "watch", icon: Bot, text: "두 AI 알고리즘의 대국을 한 수씩 재생하고 판단 근거를 확인해요." },
    { id: "tournament", icon: Trophy, text: "여러 알고리즘을 같은 시드로 겨루게 해 승률과 점수를 비교해요." },
    { id: "analysis", icon: FlaskConical, text: "특정 상황에서 전략별 기대 점수를 DP로 비교해요." },
    { id: "dice-lab", icon: Box, text: "3D 물리 주사위 프로토타입을 기존 2.5D 연출과 비교하고 검증해요." },
    { id: "cosmetics-lab", icon: Sparkles, text: "채팅 38종·말풍선·이모티콘·닉네임·칭호·프레임·특수 효과를 실제 게임과 같은 컴포넌트로 재생해 봐요(저장·전송 없음)." },
    { id: "economy-lab", icon: Coins, text: "코인·보석 경제 후보 모델을 게임 데이터 기반 시뮬레이션으로 비교해요(연구용, 실제 재화 없음)." },
    { id: "test-lab", icon: Users, text: "혼자서 2~4명의 참가자·관전자를 직접 조작해 실제 온라인 대전을 시험해요(분리된 연구실 서버, 보상·전적 없음)." },
    { id: "tutorial-lab", icon: GraduationCap, text: "모든 튜토리얼·안내를 하나씩 실행하고 완료·건너뜀 상태를 초기화하거나 최초 방문을 재현해요(이 브라우저에만 적용)." },
  ];
  return (
    <section className="lab-hub" aria-labelledby="lab-title">
      <div className="lab-hub-heading">
        <h1 id="lab-title">연구실</h1>
        <p>AI 알고리즘을 관전·비교·분석하는 연구용 고급 기능이에요. 일반 게임 모드와 별도로 제공돼요.</p>
      </div>
      <div className="lab-tools">
        {tools.map(({ id, icon: Icon, text }) => (
          <button type="button" key={id} className="lab-tool" onClick={() => navigate(id)}>
            <Icon size={22} aria-hidden="true" />
            <strong>{routes[id].title}</strong>
            <span>{text}</span>
          </button>
        ))}
      </div>
      <div className="lab-demo">
        <h2>AI 시연</h2>
        <p>실제 AI 기록에서 고른 한 턴을 반복 재생해요.</p>
        <HomeDemo />
      </div>
    </section>
  );
}
