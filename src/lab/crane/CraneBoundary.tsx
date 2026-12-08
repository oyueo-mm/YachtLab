import { Component, type ReactNode } from "react";

/** What the lab shows in place of the machine when it cannot start (no WebGL, lost device, a chunk that failed to load). */
export function CraneFail({ message, onRetry }: { message?: string; onRetry: () => void }) {
  return (
    <div className="crane-fail" role="alert" data-testid="crane-fail">
      <strong>뽑기 기계를 시작하지 못했어요</strong>
      <p>그래픽(WebGL)을 켤 수 없거나 불러오던 중 문제가 생겼어요. 연구실의 다른 패널은 그대로 쓸 수 있어요.</p>
      {message ? <code>{message}</code> : null}
      <button type="button" onClick={onRetry}>다시 시도</button>
    </div>
  );
}

/** Keeps a failure inside the crane panel (render errors and lazy chunk load errors) so the rest of the app stays up. */
export default class CraneBoundary extends Component<{ children: ReactNode }, { error: Error | null; tries: number }> {
  state = { error: null as Error | null, tries: 0 };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error("[crane-lab]", error); }
  render() {
    if (this.state.error) return <CraneFail message={this.state.error.message} onRetry={() => this.setState((s) => ({ error: null, tries: s.tries + 1 }))} />;
    return <div key={this.state.tries} style={{ display: "contents" }}>{this.props.children}</div>;
  }
}
