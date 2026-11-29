/**
 * Inventory autosave (NEXT-1 1-D, 2026-11-29). Equipping or unequipping saves on its own — there is no
 * "장착 저장" button any more. The server still decides: `/api/me/loadout` re-checks ownership, categories,
 * slot caps and unlocked levels (`validateLoadout`) on every save, exactly as before.
 *
 * Rules this scheduler keeps:
 * - Rapid changes are coalesced (short debounce); only the newest draft is sent.
 * - At most one save is in flight. A change made while one is in flight is sent right after it, so the
 *   server always ends with the player's last intent (requests reach it in order).
 * - A failure is reported only when no newer draft is waiting; otherwise the newer draft is simply sent
 *   (it supersedes the failed one). A lost connection is retried once with the same draft.
 * - `flush()` sends a waiting draft at once (page hidden, leaving the inventory, unmount).
 *
 * Framework-free so it can be unit tested; InventoryPage wires it to React state.
 */
export type AutosaveStatus = "idle" | "waiting" | "saving" | "saved" | "failed";

export type AutosaveOptions<T, R> = {
  save: (value: T) => Promise<R>;
  /** Every accepted save, in order. `settled` is true when nothing newer is waiting or in flight. */
  onSaved: (result: R, sent: T, settled: boolean) => void;
  /** The last intent could not be saved (nothing newer is waiting). */
  onFailed: (error: unknown, attempted: T) => void;
  onStatus?: (status: AutosaveStatus) => void;
  /** Errors worth one silent retry with the same value (e.g. a dropped connection). */
  retryable?: (error: unknown) => boolean;
  delayMs?: number;
  retryDelayMs?: number;
};

export type Autosaver<T> = {
  /** A new draft from the player. Replaces any draft still waiting. */
  set: (value: T) => void;
  /** Send a waiting draft now instead of after the debounce. */
  flush: () => void;
  /** Forget a waiting (unsent) draft, e.g. when the server state is reloaded underneath it. */
  cancel: () => void;
  /** True while a draft is waiting or a save is in flight. */
  busy: () => boolean;
  /** Stop timers; a waiting draft is flushed first so the last change is not lost. */
  dispose: () => void;
};

export function createAutosaver<T, R>(options: AutosaveOptions<T, R>): Autosaver<T> {
  const delay = options.delayMs ?? 350;
  const retryDelay = options.retryDelayMs ?? 800;
  let pending: { value: T } | null = null;
  let inflight = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  const status = (s: AutosaveStatus) => options.onStatus?.(s);
  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const send = async (value: T) => {
    inflight = true;
    status("saving");
    let result: R;
    try {
      try {
        result = await options.save(value);
      } catch (error) {
        // one quiet retry of the same value — only if nothing newer replaced it meanwhile
        if (!pending && options.retryable?.(error)) {
          await new Promise((r) => setTimeout(r, retryDelay));
          if (pending) throw error;
          result = await options.save(value);
        } else throw error;
      }
    } catch (error) {
      inflight = false;
      if (pending) return next(); // a newer intent supersedes the failed one
      status("failed");
      options.onFailed(error, value);
      return;
    }
    inflight = false;
    const settled = !pending;
    options.onSaved(result, value, settled);
    if (settled) status("saved");
    else next();
  };

  /** Send the waiting draft now if the line is free (else it goes right after the save in flight). */
  const next = () => {
    clearTimer();
    if (inflight || !pending) return;
    const { value } = pending;
    pending = null;
    void send(value);
  };

  return {
    set(value) {
      pending = { value };
      if (disposed) return next();
      status(inflight ? "saving" : "waiting");
      clearTimer();
      timer = setTimeout(next, delay);
    },
    flush: next,
    cancel() {
      clearTimer();
      pending = null;
      if (!inflight) status("idle");
    },
    busy: () => inflight || !!pending,
    dispose() {
      disposed = true;
      next();
    },
  };
}
