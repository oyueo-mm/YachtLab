import { Component, type ReactNode } from "react";

/**
 * The machine's code chunk can fail to load (a tab left open across a deploy: the old chunk name is gone). That must never take the draw screen down,
 * and after the server has charged it must still show the result: the failure goes to `onFail`, which hands the same receipts to the earlier result screen.
 */
export default class LoadBoundary extends Component<{ onFail: (e?: unknown) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { this.props.onFail(e); }
  render() { return this.state.failed ? null : this.props.children; }
}
