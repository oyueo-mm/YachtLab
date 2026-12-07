import { labFaults, labServerUrl, type LabFaults } from "./mode";

/**
 * TEST-LAB-2 (§5.2, D-946): network faults of a lab seat page. Installed by boot.ts in a seat page only (never in a normal
 * page), it wraps `WebSocket` and `fetch` so that traffic with the LAB server (and nothing else) is delayed, lost,
 * refused or doubled as the console's per-seat settings say (read on every call, so a change applies at once). The app
 * code is not touched: it sees what a bad connection looks like — the same close codes, rejected requests and late frames.
 *
 * Also exposes `window.__ylLabFaultControl` for one-shot actions the console triggers on the seat page: drop the open
 * sockets (a reconnect) and move the page to the background and back.
 */
export type FaultControl = {
  /** Close every open lab socket as a network drop would (the app reconnects). Returns how many were closed. */
  dropSockets(): number;
  sockets(): number;
  /** Connections to the lab server this page has started so far (a rise after a drop = it reconnected). */
  created(): number;
  /** Pretend the tab went to the background (true) or came back (false): `visibilitychange` + `document.hidden`. */
  setHidden(hidden: boolean): void;
};
declare global {
  interface Window {
    __ylLabFaultControl?: FaultControl;
  }
}

const delayOf = (f: LabFaults | undefined) => Math.max(0, (f?.latencyMs ?? 0) + Math.random() * Math.max(0, f?.jitterMs ?? 0));
const isLab = (url: string) => {
  const server = labServerUrl();
  if (!server) return false;
  try {
    // A socket address is ws(s)://, the server's is http(s)://: compare host and port.
    return new URL(url, location.href).host === new URL(server).host;
  } catch {
    return false;
  }
};

/** Runs `fn` after the fault delay, never earlier than the previous one of the same queue (frames keep their order). */
function orderedQueue() {
  let last = 0;
  return (delay: number, fn: () => void) => {
    const at = Math.max(last, Date.now() + delay);
    last = at;
    const wait = at - Date.now();
    if (wait <= 0) fn();
    else setTimeout(fn, wait);
  };
}

export function installFaults(): void {
  const NativeSocket = window.WebSocket;
  const nativeFetch = window.fetch.bind(window);
  const open = new Set<WebSocket>();
  let created = 0;

  class FaultSocket extends NativeSocket {
    private readonly inbound = orderedQueue();
    private readonly outbound = orderedQueue();
    private handler: ((this: WebSocket, ev: MessageEvent) => unknown) | null = null;
    private readonly listeners = new Set<EventListenerOrEventListenerObject>();
    private lab: boolean;

    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      this.lab = isLab(String(url));
      if (!this.lab) return;
      open.add(this);
      created++;
      this.addEventListener("close", () => open.delete(this));
      // Refused connection: a socket closed while connecting ends with error + close 1006, like a real failed connect.
      if (labFaults()?.blocked) super.close();
      // The one native listener that feeds the delayed delivery (the app's own handlers are held back in this class).
      NativeSocket.prototype.addEventListener.call(this, "message", (ev: Event) => {
        const f = labFaults();
        if (f?.blocked) return; // black hole
        this.inbound(delayOf(f), () => {
          this.handler?.call(this, ev as MessageEvent);
          this.listeners.forEach((l) => (typeof l === "function" ? l.call(this, ev) : l.handleEvent(ev)));
        });
      });
    }

    override set onmessage(fn: ((this: WebSocket, ev: MessageEvent) => unknown) | null) {
      if (this.lab) this.handler = fn;
      else super.onmessage = fn;
    }
    override get onmessage() {
      return this.lab ? this.handler : super.onmessage;
    }
    override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
      if (this.lab && type === "message" && listener) this.listeners.add(listener);
      else super.addEventListener(type, listener as EventListenerOrEventListenerObject, options);
    }
    override send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
      if (!this.lab) return super.send(data);
      const f = labFaults();
      if (f?.blocked) return; // black hole
      const go = () => {
        if (this.readyState !== NativeSocket.OPEN) return;
        super.send(data);
        if (f?.duplicate) super.send(data);
      };
      this.outbound(delayOf(f), go);
    }
  }
  window.WebSocket = FaultSocket as unknown as typeof WebSocket;

  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!isLab(url)) return nativeFetch(input, init);
    const f = labFaults();
    if (f?.blocked) throw new TypeError("Failed to fetch");
    const wait = delayOf(f);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const post = (init?.method ?? "GET").toUpperCase() === "POST";
    if (f?.duplicate && post) {
      const first = nativeFetch(input, init);
      void nativeFetch(input, init).catch(() => undefined);
      return first;
    }
    return nativeFetch(input, init);
  }) as typeof fetch;

  let hidden = false;
  const define = (name: "hidden" | "visibilityState", get: () => unknown) => {
    try {
      Object.defineProperty(document, name, { configurable: true, get });
    } catch {
      /* not overridable in this browser */
    }
  };
  window.__ylLabFaultControl = {
    dropSockets: () => {
      let n = 0;
      open.forEach((ws) => {
        if (ws.readyState === NativeSocket.OPEN || ws.readyState === NativeSocket.CONNECTING) {
          // 4999 is no code the server uses for "gone": the app treats it as a lost connection and reconnects.
          try {
            ws.close(4999);
            n++;
          } catch {
            /* already closing */
          }
        }
      });
      return n;
    },
    sockets: () => open.size,
    created: () => created,
    setHidden: (value) => {
      if (hidden === value) return;
      hidden = value;
      define("hidden", () => hidden);
      define("visibilityState", () => (hidden ? "hidden" : "visible"));
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event(hidden ? "blur" : "focus"));
    },
  };
}
