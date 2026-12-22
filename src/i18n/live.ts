import { getLocaleVersion } from "./locale";

/**
 * LANG-LIVE-1: a table or list that is built from `tr()` / `t()` at module level would keep the language it was built
 * in. `live(() => table)` rebuilds it lazily, once per language change, and behaves like the table itself for reading
 * (property access, iteration, `Object.keys`, spread, `Array.isArray`). Use it for module-level label tables, never for
 * data that is written to or sent through `structuredClone` / `postMessage`. Scalars: use a function instead.
 */
export function live<T extends object>(build: () => T): T {
  let built = -1;
  let value!: T;
  const cur = (): T => {
    const v = getLocaleVersion();
    if (v !== built) {
      value = build();
      built = v;
    }
    return value;
  };
  const target = (Array.isArray(cur()) ? [] : {}) as T;
  return new Proxy(target, {
    get: (_t, key) => Reflect.get(cur(), key),
    has: (_t, key) => Reflect.has(cur(), key),
    ownKeys: () => Reflect.ownKeys(cur()),
    getOwnPropertyDescriptor: (t, key) => {
      const d = Reflect.getOwnPropertyDescriptor(cur(), key);
      if (d && Reflect.getOwnPropertyDescriptor(t, key)?.configurable === false) return d;
      return d ? { ...d, configurable: true } : undefined;
    },
    getPrototypeOf: () => Reflect.getPrototypeOf(cur()),
    set: (_t, key, v) => Reflect.set(cur(), key, v),
  });
}
