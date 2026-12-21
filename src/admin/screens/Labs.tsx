import { useEffect, useRef, useState } from "react";
import { AdminError, adminApi } from "../admin-client";
import type { Ctx } from "../core";
import { Button, Callout, Card, Grid, PageHeader, Stack } from "../ui/components";

/**
 * LAB-ADMIN-1 (OWNER 12-04): the research labs and the tutorial test, opened from here only. The labs themselves are the existing
 * game-site screens; this page asks the Worker for a 60 s ticket (permission lab.use, audited) and opens the lab with
 * it in the link fragment. The game site exchanges the ticket for a lab token that the Worker re-checks against the
 * administrator list (worker/src/admin/lab-gate.ts). Nothing is stored here.
 *
 * LAB-INTEGRATED-1 (OWNER 12-22 §10): the labs now run INSIDE this page, in an iframe of the game site, with full-screen and
 * new-window options. Why a cross-origin iframe and not an admin route (docs/admin/LAB-INTEGRATED-1.md):
 *  - the lab code (three.js, WebAssembly AI, the test-lab sockets) stays off the admin origin, so the console's own surface
 *    (D-451: its session and passkeys) does not grow, and the admin bundle compiled into the Worker stays small;
 *  - the frame is another origin: it cannot read this page and this page cannot read it; it is sandboxed without
 *    top-navigation, so it cannot move the console away;
 *  - inside the frame the game site turns itself into a lab-only, signed-out, wallet-free, counter-free page
 *    (src/lab/lab-frame.ts), and the browser gives it separate (partitioned) storage, so nothing touches a real account,
 *    coins, records or matchmaking.
 * The ticket → token flow, the 4 h expiry and the per-screen administrator re-check are unchanged. Closing the panel,
 * switching labs or leaving this screen removes the frame, which ends its WebGL contexts, workers and sockets.
 */
export const GAME_SITE = "https://yachtdicelab.app/";
export const LABS: { id: string; title: string; text: string; route?: string }[] = [
  { id: "watch", title: "AI 대전 관전", text: "두 AI 알고리즘의 대국을 한 수씩 재생하고 판단 근거를 확인해요." },
  { id: "tournament", title: "AI 토너먼트", text: "여러 알고리즘을 같은 시드로 겨루게 해 승률과 점수를 비교해요." },
  { id: "analysis", title: "전략 분석실", text: "특정 상황에서 전략별 기대 점수를 DP로 비교해요." },
  { id: "dice-lab", title: "주사위 실험실", text: "3D 물리 주사위 프로토타입을 기존 연출과 비교하고 검증해요." },
  { id: "economy-lab", title: "경제 연구실", text: "코인·보석 경제 후보 모델을 게임 데이터 기반 시뮬레이션으로 비교해요(실제 재화 없음)." },
  { id: "cosmetics-lab", title: "꾸미기 미리보기", text: "채팅·말풍선·이모티콘·닉네임·칭호·프레임·특수 효과를 실제 게임과 같은 컴포넌트로 재생해요(저장·전송 없음)." },
  { id: "test-lab", title: "온라인 다인전·팀전 테스트", text: "혼자서 2~4명의 참가자·관전자를 조작해 실제 온라인 대전을 시험해요(분리된 연구실 서버, 보상·전적 없음)." },
  { id: "tutorial-lab", title: "튜토리얼 테스트", text: "모든 튜토리얼·안내를 하나씩 실행하고 최초 방문 환경을 재현해요. 콘솔 안에서는 별도 저장 공간이라 이 브라우저의 기록은 그대로예요." },
  { id: "art-center", route: "cosmetics-lab", title: "아트 제작 센터", text: "꾸미기 미리보기 안의 아트 팩 연구실이에요. 생성된 후보를 보드에 올려 비교해요(운영 보드판은 그대로)." },
];
export const labLink = (route: string, ticket: string) => `${GAME_SITE}#lab-ticket=${route}~${ticket}`;
/** The frame's sandbox: scripts and its own origin (storage, the lab API), downloads, dialogs and pop-ups; never top navigation. */
export const LAB_FRAME_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-downloads allow-modals allow-popups allow-popups-to-escape-sandbox";

type Open = { id: string; src: string; key: number };

export function Labs({ ctx }: { ctx: Ctx }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Open | null>(null);
  const seq = useRef(0);
  const panel = useRef<HTMLDivElement>(null);
  const ticket = (id: string) => adminApi<{ ticket: string }>(ctx.server, "/api/admin/lab/ticket", { route: LABS.find((l) => l.id === id)?.route ?? id });
  const fail = (e: unknown) => setError(e instanceof AdminError ? e.message : "연구실을 열지 못했어요.");

  const openHere = async (id: string) => {
    setError("");
    setBusy(id);
    try {
      const r = await ticket(id);
      const route = LABS.find((l) => l.id === id)?.route ?? id;
      setOpen({ id, src: labLink(route, r.ticket), key: ++seq.current });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const openWindow = async (id: string) => {
    setError("");
    setBusy(id + ":win");
    // opened inside the click so a popup blocker allows it; the address is set once the ticket arrives
    const win = window.open("", "_blank");
    try {
      const r = await ticket(id);
      if (!win) throw new AdminError("POPUP", "새 창이 막혔어요. 이 사이트의 팝업을 허용해 주세요.", 0);
      win.opener = null;
      win.location.href = labLink(LABS.find((l) => l.id === id)?.route ?? id, r.ticket);
    } catch (e) {
      win?.close();
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const fullscreen = () => {
    const el = panel.current;
    if (el?.requestFullscreen) void el.requestFullscreen().catch(() => setError("전체화면을 열지 못했어요."));
  };
  // Esc leaves full screen by itself; closing the panel also leaves it.
  const close = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setOpen(null);
  };
  useEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  const current = open ? LABS.find((l) => l.id === open.id) : null;

  return (
    <Stack gap={4}>
      <PageHeader title="연구실" description="연구·테스트 도구를 이 화면 안에서 바로 실행해요. 실제 계정·재화·전적·매칭과 분리돼 있어요." />
      {error && <Callout tone="danger" title="열지 못했어요">{error}</Callout>}
      {open && current && (
        <div ref={panel} className="adm-labframe" data-testid="lab-frame-panel">
          <div className="adm-labframe-bar">
            <strong>{current.title}</strong>
            <span className="adm-labframe-actions">
              <Button size="sm" onClick={() => void openHere(open.id)} loading={busy === open.id}>다시 열기</Button>
              <Button size="sm" onClick={fullscreen}>전체화면</Button>
              <Button size="sm" onClick={() => void openWindow(open.id)} loading={busy === open.id + ":win"}>새 창</Button>
              <Button size="sm" variant="ghost" icon="x" onClick={close}>닫기</Button>
            </span>
          </div>
          <iframe
            key={open.key}
            className="adm-labframe-view"
            title={current.title}
            src={open.src}
            sandbox={LAB_FRAME_SANDBOX}
            allow="fullscreen"
            referrerPolicy="no-referrer"
            data-testid="lab-frame"
          />
        </div>
      )}
      <Grid min={240}>
        {LABS.map((l) => (
          <Card
            key={l.id}
            title={l.title}
            description={l.text}
            actions={
              <>
                <Button variant={open?.id === l.id ? "secondary" : "primary"} iconRight="chevronRight" loading={busy === l.id} onClick={() => void openHere(l.id)}>{open?.id === l.id ? "실행 중" : "실행"}</Button>
                <Button variant="ghost" loading={busy === l.id + ":win"} onClick={() => void openWindow(l.id)} aria-label={`${l.title} 새 창으로 열기`}>새 창</Button>
              </>
            }
          />
        ))}
      </Grid>
      <Callout tone="info" title="실행 환경">콘솔 안에서는 로그인·지갑·통계가 꺼진 별도 저장 공간에서 실행되고 온라인 대전·상점 화면은 열리지 않아요. 열 때마다 관리자 권한을 다시 확인하며, 권한이 사라지면 다음 화면 전환부터 열리지 않아요.</Callout>
    </Stack>
  );
}
