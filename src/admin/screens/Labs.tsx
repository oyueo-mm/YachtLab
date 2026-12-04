import { useState } from "react";
import { AdminError, adminApi } from "../admin-client";
import type { Ctx } from "../core";
import { Button, Callout, Card, Grid, PageHeader, Stack } from "../ui/components";

/**
 * LAB-ADMIN-1 (OWNER 12-04): the research labs and the tutorial test, opened from here only. The labs themselves are the existing
 * game-site screens; this page asks the Worker for a 60 s ticket (permission lab.use, audited) and opens the lab with
 * it in the link fragment. The game site exchanges the ticket for a lab token that the Worker re-checks against the
 * administrator list (worker/src/admin/lab-gate.ts). Nothing is stored here.
 */
export const GAME_SITE = "https://yachtdicelab.app/";
export const LABS: { id: string; title: string; text: string }[] = [
  { id: "watch", title: "AI 대전 관전", text: "두 AI 알고리즘의 대국을 한 수씩 재생하고 판단 근거를 확인해요." },
  { id: "tournament", title: "AI 토너먼트", text: "여러 알고리즘을 같은 시드로 겨루게 해 승률과 점수를 비교해요." },
  { id: "analysis", title: "전략 분석실", text: "특정 상황에서 전략별 기대 점수를 DP로 비교해요." },
  { id: "dice-lab", title: "주사위 실험실", text: "3D 물리 주사위 프로토타입을 기존 연출과 비교하고 검증해요." },
  { id: "economy-lab", title: "경제 연구실", text: "코인·보석 경제 후보 모델을 게임 데이터 기반 시뮬레이션으로 비교해요(실제 재화 없음)." },
  { id: "cosmetics-lab", title: "꾸미기 미리보기", text: "채팅·말풍선·이모티콘·닉네임·칭호·프레임·특수 효과를 실제 게임과 같은 컴포넌트로 재생해요(저장·전송 없음)." },
  { id: "test-lab", title: "온라인 다인전 테스트 연구실", text: "혼자서 2~4명의 참가자·관전자를 조작해 실제 온라인 대전을 시험해요(분리된 연구실 서버, 보상·전적 없음)." },
  { id: "tutorial-lab", title: "튜토리얼 테스트", text: "모든 튜토리얼·안내를 하나씩 실행하고, 완료·건너뜀 상태를 초기화하거나 최초 방문 환경을 재현해요(이 브라우저에만 적용, 서버 기록 없음)." },
];
export const labLink = (route: string, ticket: string) => `${GAME_SITE}#lab-ticket=${route}~${ticket}`;

export function Labs({ ctx }: { ctx: Ctx }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const open = async (id: string) => {
    setError("");
    setBusy(id);
    // opened inside the click so a popup blocker allows it; the address is set once the ticket arrives
    const win = window.open("", "_blank");
    try {
      const r = await adminApi<{ ticket: string }>(ctx.server, "/api/admin/lab/ticket", { route: id });
      if (!win) throw new AdminError("POPUP", "새 창이 막혔어요. 이 사이트의 팝업을 허용해 주세요.", 0);
      win.opener = null;
      win.location.href = labLink(id, r.ticket);
    } catch (e) {
      win?.close();
      setError(e instanceof AdminError ? e.message : "연구실을 열지 못했어요.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Stack gap={4}>
      <PageHeader title="연구실" description="AI·전략·주사위·경제·꾸미기 연구 도구와 온라인 다인전 테스트 연구실이에요. 일반 이용자 화면에는 없고 이곳에서만 열려요." />
      {error && <Callout tone="danger" title="열지 못했어요">{error}</Callout>}
      <Grid min={280}>
        {LABS.map((l) => (
          <Card key={l.id} title={l.title} description={l.text} actions={<Button variant="primary" iconRight="chevronRight" loading={busy === l.id} onClick={() => void open(l.id)}>열기</Button>} />
        ))}
      </Grid>
      <Callout tone="info" title="열리는 방식">게임 사이트의 새 창에서 열려요. 창마다 4시간 동안 쓰이고, 관리자 권한이 사라지면 다음 화면 전환부터 열리지 않아요.</Callout>
    </Stack>
  );
}
