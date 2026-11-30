/**
 * ADMIN-4 screen contract (D-495): the context every screen gets, the read loader and the write runner.
 *
 * useAdminAction — the ONE way a screen performs an admin write (D-496, OWNER 2026-11-30 03:18Z):
 *  - one request at a time per runner (double clicks and Enter repeats are dropped while busy);
 *  - the request body is captured when the button is pressed and is what gets sent, before and after re-auth;
 *  - if the SERVER answers that a fresh passkey is needed (REAUTH_REQUIRED, REAUTH_AFTER_DRAFT), the passkey prompt
 *    opens at once; after a successful check the same request is sent again — once — unless the screen's `snapshot`
 *    (inputs, selected targets, typed confirmations) changed meanwhile, in which case nothing runs and the operator is
 *    asked to check and press again;
 *  - a failed, cancelled or expired passkey check runs nothing and leaves every input as it was;
 *  - the client never decides that re-auth is needed or skips a server check: freshness window, "re-check after
 *    draft", permissions, approval rules, typed total issuance and audit logging all stay on the server.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AdminError, adminApi, adminPasskeySignIn, adminSession, type AdminSession } from "./admin-client";
import { useToast } from "./ui/components";

export type Ctx = {
  server: string;
  admin: AdminSession;
  /** Passkey check now (manual "패스키 재인증" and the automatic step-up). Throws on failure/cancel. */
  reauth(): Promise<AdminSession>;
  /** Legacy wrapper: re-auth, reporting a failure as a notice instead of throwing. */
  refreshSession(): Promise<void>;
  lost(): void;
  /** Navigate to another screen (optionally with a parameter, e.g. a member id). */
  go(menu: string, param?: string): void;
  /** Ask the shell to refresh its badge counts (after an action changed a queue). */
  bump(): void;
  /** Queue counts the shell loaded (first page of each list; `more` = page was full). */
  counts: Partial<Record<"actions" | "reports" | "appeals" | "suggestions", { n: number; more: boolean } | null>>;
  /** Whether this administrator sees a screen (same rule as the sidebar). */
  can(menu: string): boolean;
  /**
   * Shows (or clears with null) the console-wide "continue after passkey" notice. Used when the automatic prompt could
   * not finish (cancelled, or a browser such as Safari refused a prompt that was not opened by a click): the operator
   * can press 계속 — a real click, so the passkey prompt opens — and the SAME frozen request is sent once, unless the
   * inputs changed or the screen was left. Nothing is sent without that click.
   */
  setStepUp(p: StepUpPending | null): void;
};
export type StepUpPending = { id: number; message: string; resume(): Promise<void>; cancel(): void };
export const CtxContext = createContext<Ctx | null>(null);
export function useCtx(): Ctx {
  const c = useContext(CtxContext);
  if (!c) throw new Error("admin screen outside the console");
  return c;
}

/** Server codes that mean "prove the passkey again, then the same request may succeed". */
export const STEP_UP_CODES = new Set(["REAUTH_REQUIRED", "REAUTH_AFTER_DRAFT"]);
/** How long a "패스키 확인 후 계속" notice stays usable. */
export const STEP_UP_RESUME_MS = 10 * 60_000;

export type Load<T> = { data: T | null; error: string; loading: boolean; at: number | null; reload(): void };
/** GET loader: no polling; reload() on demand. Keeps the last data while reloading (no flash). */
export function useLoad<T>(ctx: Ctx, path: string | null): Load<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!!path);
  const [at, setAt] = useState<number | null>(null);
  const [n, setN] = useState(0);
  const { server, lost } = ctx;
  useEffect(() => {
    if (!path) { setLoading(false); return; }
    let live = true;
    setError("");
    setLoading(true);
    adminApi<T>(server, path)
      .then((d) => { if (live) { setData(d); setAt(Date.now()); } })
      .catch((e: AdminError) => {
        if (!live) return;
        if (e.status === 404 && !adminSession()) lost();
        setError(e.message);
      })
      .finally(() => live && setLoading(false));
    return () => void (live = false);
  }, [server, lost, path, n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  return { data, error, loading, at, reload };
}

export type ActionResult<R> = { ok: true; data: R } | { ok: false; code: string; message: string };

/**
 * The step-up rule as a pure function (unit-tested in tests/admin4-stepup.test.ts):
 * send → if the server answers a STEP_UP code: reauth → if `changed()` → stop, else send the SAME request once more.
 * Anything else (other errors, a failed/cancelled passkey, a second refusal) ends without running anything again.
 */
export async function stepUpRun<R>(io: { send(): Promise<R>; reauth(): Promise<unknown>; changed(): boolean; onPrompt?(on: boolean): void }): Promise<ActionResult<R>> {
  const err = (e: unknown) => ({ ok: false as const, code: (e as AdminError)?.code ?? "SERVER", message: (e as Error)?.message ?? "요청을 처리하지 못했어요." });
  try {
    return { ok: true, data: await io.send() };
  } catch (e) {
    if (!STEP_UP_CODES.has((e as AdminError)?.code)) return err(e);
  }
  io.onPrompt?.(true);
  try {
    await io.reauth();
  } catch (pe) {
    return { ok: false, code: "REAUTH_FAILED", message: `패스키 확인이 완료되지 않아 실행하지 않았어요. 입력한 내용은 그대로예요. (${(pe as Error)?.message ?? "취소"})` };
  } finally {
    io.onPrompt?.(false);
  }
  if (io.changed()) return { ok: false, code: "CHANGED", message: "패스키 확인 중에 작업 내용이 바뀌어 실행하지 않았어요. 내용을 확인하고 다시 눌러 주세요." };
  try {
    return { ok: true, data: await io.send() };
  } catch (e) {
    return err(e);
  }
}

/** The second half of stepUpRun, started by a click (after an automatic prompt could not finish): check, then send once. */
export async function resumeRun<R>(io: { send(): Promise<R>; reauth(): Promise<unknown>; changed(): boolean; onPrompt?(on: boolean): void }): Promise<ActionResult<R>> {
  return stepUpRun<R>({ ...io, send: once(io.send) });
}
/** First call answers "REAUTH_REQUIRED" without sending; later calls send. Lets resumeRun reuse stepUpRun's rule. */
function once<R>(send: () => Promise<R>) {
  let first = true;
  return () => {
    if (first) { first = false; return Promise.reject(Object.assign(new Error("step-up"), { code: "REAUTH_REQUIRED" })); }
    return send();
  };
}

type RunOpts<R> = {
  /** Shown as a success toast (string or from the response). Omit for silent success. */
  success?: string | ((r: R) => string);
  /** Called after success (reload lists etc.). */
  done?: (r: R) => void;
  /** Show errors as a toast (default true). */
  toastError?: boolean;
};
/**
 * `watch` is the screen state the request is built from (inputs, selected targets, typed confirmations). The hook keeps
 * the LATEST value in a ref, so a change made while the passkey prompt is open is seen and stops the automatic resend.
 */
export function useAdminAction(watch?: unknown) {
  const ctx = useCtx();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [step, setStep] = useState<"" | "passkey">("");
  const lock = useRef(false);
  const mounted = useRef(true);
  const latest = useRef(watch);
  latest.current = watch;
  const pendingId = useRef(0);
  const { setStepUp } = ctx;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // leaving the screen abandons a waiting step-up: nothing is sent later on its behalf
      if (pendingId.current) { setStepUp(null); pendingId.current = 0; }
    };
  }, [setStepUp]);

  const run = useCallback(async <R = any>(path: string, body: unknown, opts: RunOpts<R> = {}): Promise<ActionResult<R>> => {
    if (lock.current) return { ok: false, code: "BUSY", message: "이전 요청을 처리하는 중이에요." };
    lock.current = true;
    setBusy(true);
    setMsg("");
    if (pendingId.current) { setStepUp(null); pendingId.current = 0; }
    const frozen = JSON.stringify(body ?? {});
    const before = JSON.stringify(latest.current ?? null);
    // unmounted (screen left, 목록 pressed) counts as changed: the frozen request is never sent on a screen that is gone
    const changed = () => !mounted.current || JSON.stringify(latest.current ?? null) !== before;
    const send = () => adminApi<R>(ctx.server, path, JSON.parse(frozen));
    const finish = (r: ActionResult<R>): ActionResult<R> => {
      if (!r.ok) {
        if (mounted.current) setMsg("⚠ " + r.message);
        if (opts.toastError !== false && r.code !== "REAUTH_FAILED") toast({ tone: "danger", title: "작업을 완료하지 못했어요", body: r.message });
        return r;
      }
      const text = typeof opts.success === "function" ? opts.success(r.data) : opts.success;
      if (mounted.current && text) setMsg(text);
      if (text) toast({ tone: "ok", title: text });
      opts.done?.(r.data);
      ctx.bump();
      return r;
    };
    try {
      const r = await stepUpRun<R>({ send, reauth: () => ctx.reauth(), changed, onPrompt: (on) => mounted.current && setStep(on ? "passkey" : "") });
      if (!r.ok && r.code === "REAUTH_FAILED" && mounted.current) {
        const id = Date.now();
        pendingId.current = id;
        const clear = () => { if (pendingId.current === id) { pendingId.current = 0; setStepUp(null); } };
        const pending: StepUpPending = {
          id,
          message: r.message,
          cancel: clear,
          // runs from the operator's click on 계속: one passkey check, then the same request once (or nothing)
          resume: async () => {
            if (pendingId.current !== id || lock.current) return;
            // same limit as the console's timer, checked here too (a sleeping tab can wake before the timer fires)
            if (Date.now() - id > STEP_UP_RESUME_MS) { clear(); if (mounted.current) setMsg("⚠ 패스키 확인 안내가 만료되어 실행하지 않았어요. 작업 버튼을 다시 눌러 주세요."); return; }
            lock.current = true;
            if (mounted.current) { setBusy(true); setMsg(""); }
            try {
              const again = await resumeRun<R>({ send, reauth: () => ctx.reauth(), changed, onPrompt: (on) => mounted.current && setStep(on ? "passkey" : "") });
              if (again.ok || again.code !== "REAUTH_FAILED") clear();
              else if (pendingId.current === id) setStepUp({ ...pending, message: again.message });
              finish(again);
            } finally {
              lock.current = false;
              if (mounted.current) setBusy(false);
            }
          },
        };
        setStepUp(pending);
      }
      return finish(r);
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [ctx, toast, setStepUp]);
  return { run, busy, msg, setMsg, step };
}

/** Wraps a non-API passkey operation (add/revoke) the same way: a REAUTH_REQUIRED answer → check, then retry once. */
export async function withStepUp<T>(ctx: Ctx, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (!STEP_UP_CODES.has((e as AdminError).code)) throw e;
    await ctx.reauth();
    return fn();
  }
}
export const drafted = (r: { actionId?: string }) => `초안을 만들었어요(작업 ${r.actionId}). '승인 대기'에서 승인하면 실행돼요.`;
export { adminPasskeySignIn };
