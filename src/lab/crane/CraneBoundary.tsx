import { Component, type ReactNode } from "react";

/** What the lab shows in place of the machine when it cannot start (no WebGL, lost device, a chunk that failed to load). */
export function CraneFail({ message, onRetry, title = "뽑기 기계를 시작하지 못했어요" }: { message?: string; title?: string; onRetry: () => void }) {
  return (
    <div className="crane-fail" role="alert" data-testid="crane-fail">
      <strong>{title}</strong>
      <p>그래픽(WebGL)을 켤 수 없거나 불러오던 중 문제가 생겼어요. 연구실의 다른 패널은 그대로 쓸 수 있어요.</p>
      {message ? <code>{message}</code> : null}
      <button type="button" onClick={onRetry}>다시 시도</button>
    </div>
  );
}

const RELOAD_KEY = "yachtlab.crane.chunk-reload.v1";
export const isChunkError = (e: unknown) => /dynamically imported module|importing a module script failed|loading chunk|loading css chunk|error loading dynamically/i.test(e instanceof Error ? `${e.name} ${e.message}` : String(e));

/** Keeps a failure inside the crane panel (render errors and lazy chunk load errors) so the rest of the app stays up. */
export default class CraneBoundary extends Component<{ children: ReactNode }, { error: Error | null; tries: number }> {
  state = { error: null as Error | null, tries: 0 };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) {
    console.error("[crane-lab]", error);
    // A new deploy removes the old hashed chunks; a tab (or service worker) that still holds the old page then fails to import them.
    // One reload fetches the current page; if it fails again the panel shows the error and a retry instead of looping.
    if (isChunkError(error)) {
      try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
        if (Date.now() - last > 60_000) { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); location.reload(); }
      } catch { /* storage blocked: the panel's retry is enough */ }
    }
  }
  render() {
    if (this.state.error) return <CraneFail message={this.state.error.message} onRetry={() => isChunkError(this.state.error) ? location.reload() : this.setState((s) => ({ error: null, tries: s.tries + 1 }))} />;
    return <div key={this.state.tries} style={{ display: "contents" }}>{this.props.children}</div>;
  }
}
