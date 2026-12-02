import { LAB_DB_ROOT, labPrefix, labSlot, type LabSlot } from "./mode";

/**
 * TEST-LAB-1: storage isolation of a seat page. Runs before the app's first import (src/main.tsx), so nothing of the real
 * user's browser data is read or written by a lab seat:
 *   localStorage / sessionStorage → the same Storage API over prefixed keys of the real storage
 *   indexedDB                      → database names get a prefix (saved games and reviews of a lab match stay in the lab)
 *   BroadcastChannel               → channel names get the prefix (a seat page never talks to the real tabs)
 * It fails closed: when the browser does not let the storage object be replaced, the seat page reports the failure to the
 * console and the app is NOT started (src/main.tsx), so a lab match can never mix into the real user's data.
 */

export function prefixed(real: Storage, prefix: string): Storage {
  const own = () => {
    const keys: string[] = [];
    for (let i = 0; i < real.length; i++) {
      const k = real.key(i);
      if (k !== null && k.startsWith(prefix)) keys.push(k.slice(prefix.length));
    }
    return keys;
  };
  const api = {
    get length() {
      return own().length;
    },
    key: (index: number) => own()[index] ?? null,
    getItem: (key: string) => real.getItem(prefix + String(key)),
    setItem: (key: string, value: string) => real.setItem(prefix + String(key), String(value)),
    removeItem: (key: string) => real.removeItem(prefix + String(key)),
    clear: () => own().forEach((k) => real.removeItem(prefix + k)),
  };
  return new Proxy(api, {
    get: (target, prop) => (prop in target ? (target as never)[prop] : typeof prop === "string" ? real.getItem(prefix + prop) ?? undefined : undefined),
    set: (_t, prop, value) => (typeof prop === "string" ? (real.setItem(prefix + prop, String(value)), true) : false),
    deleteProperty: (_t, prop) => (typeof prop === "string" ? (real.removeItem(prefix + prop), true) : false),
    has: (target, prop) => prop in target || (typeof prop === "string" && real.getItem(prefix + prop) !== null),
    ownKeys: () => own(),
    getOwnPropertyDescriptor: (_t, prop) => (typeof prop === "string" && real.getItem(prefix + prop) !== null ? { value: real.getItem(prefix + prop), enumerable: true, configurable: true, writable: true } : undefined),
  }) as unknown as Storage;
}

function replace(name: "localStorage" | "sessionStorage", value: Storage) {
  Object.defineProperty(window, name, { configurable: true, get: () => value });
  return window[name] === value;
}

/** Installs the isolation. Returns null when everything is isolated, else the reason it is not. */
export function installLabIsolation(slot: LabSlot): string | null {
  const prefix = labPrefix(slot.lab, slot.slot);
  try {
    const realLocal = window.localStorage;
    const realSession = window.sessionStorage;
    if (!replace("localStorage", prefixed(realLocal, prefix))) return "localStorage";
    if (!replace("sessionStorage", prefixed(realSession, prefix))) return "sessionStorage";
    // Saved games / reviews live in IndexedDB databases; a lab seat gets its own set of names.
    if (typeof indexedDB !== "undefined") {
      const real = indexedDB;
      const dbName = (name: string) => `${LAB_DB_ROOT}${slot.lab}-${slot.slot}-${name}`;
      const proxy = new Proxy(real, {
        get(target, prop) {
          if (prop === "open") return (name: string, version?: number) => target.open(dbName(name), version);
          if (prop === "deleteDatabase") return (name: string) => target.deleteDatabase(dbName(name));
          if (prop === "databases") return () => target.databases().then((list) => list.filter((d) => d.name?.startsWith(dbName(""))).map((d) => ({ ...d, name: d.name!.slice(dbName("").length) })));
          const v = (target as never)[prop];
          return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
        },
      });
      Object.defineProperty(window, "indexedDB", { configurable: true, get: () => proxy });
      if (window.indexedDB !== proxy) return "indexedDB";
    }
    if (typeof BroadcastChannel !== "undefined") {
      const Real = BroadcastChannel;
      Object.defineProperty(window, "BroadcastChannel", { configurable: true, writable: true, value: class extends Real { constructor(name: string) { super(prefix + name); } } });
    }
  } catch {
    return "storage";
  }
  return null;
}

/** For tests and the console: is this window an isolated seat page? */
export const isLabSeatPage = () => labSlot() !== null;
