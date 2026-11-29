import { createServer, type Server } from "node:http";
import { b64url } from "../../worker/src/oidc";

/**
 * A FAKE OpenID Connect provider on 127.0.0.1 for local end-to-end tests (browser sign-in included):
 * `/auth` redirects straight back with a code for the next queued subject, `/token` returns a signed
 * ID token, `/jwks` the public key. The Worker accepts it only when APP_URL is a loopback http address
 * (`TEST_OIDC_ISSUER`, worker/src/accounts-api.ts) — never in a deployed Worker.
 */
/**
 * Like Google (D-351): the ID token carries `auth_time` ONLY when the authorization request's `claims` parameter
 * asks for it. `staleAuth(true)` makes the next logins answer from an old session (auth_time one hour ago).
 */
export type FakeIdp = { issuer: string; next(sub: string): void; close(): void; lastAuth(): { prompt: string | null; maxAge: string | null; claims: string | null }; staleAuth(on: boolean): void };

export async function startFakeIdp(clientId = "test-client"): Promise<FakeIdp> {
  const keys = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", keys.publicKey)) as JsonWebKey;
  const codes = new Map<string, { sub: string; nonce: string; authTime: number | null }>();
  let stale = false;
  const queue: string[] = [];
  let n = 0;
  let issuer = "";
  let lastAuth: { prompt: string | null; maxAge: string | null; claims: string | null } = { prompt: null, maxAge: null, claims: null };
  const sign = async (claims: Record<string, unknown>) => {
    const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
    const head = enc({ alg: "RS256", kid: "k1", typ: "JWT" }) + "." + enc(claims);
    const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(head)));
    return head + "." + b64url(sig);
  };
  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/jwks") return res.end(JSON.stringify({ keys: [{ ...jwk, kid: "k1", alg: "RS256", use: "sig" }] }));
    if (url.pathname === "/auth") {
      const code = "code-" + ++n + "-" + Math.random().toString(36).slice(2);
      const claimsParam = url.searchParams.get("claims");
      let wantsAuthTime = false;
      try { wantsAuthTime = !!JSON.parse(claimsParam ?? "null")?.id_token?.auth_time; } catch { wantsAuthTime = false; }
      const authTime = Math.floor(Date.now() / 1000) - (stale ? 3600 : 0);
      codes.set(code, { sub: queue.shift() ?? "user" + n, nonce: url.searchParams.get("nonce") ?? "", authTime: wantsAuthTime ? authTime : null });
      lastAuth = { prompt: url.searchParams.get("prompt"), maxAge: url.searchParams.get("max_age"), claims: claimsParam };
      const back = new URL(url.searchParams.get("redirect_uri")!);
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state") ?? "");
      res.statusCode = 302;
      res.setHeader("location", back.toString());
      return res.end();
    }
    if (url.pathname === "/token") {
      let body = "";
      for await (const c of req) body += c;
      const who = codes.get(new URLSearchParams(body).get("code") ?? "");
      if (!who) {
        res.statusCode = 400;
        return res.end("{}");
      }
      const now = Math.floor(Date.now() / 1000);
      // auth_time only when requested through `claims` (Google's documented behaviour)
      return res.end(JSON.stringify({ id_token: await sign({ iss: issuer, aud: clientId, sub: who.sub, iat: now, exp: now + 300, nonce: who.nonce, ...(who.authTime !== null ? { auth_time: who.authTime } : {}) }) }));
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  issuer = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return { issuer, next: (sub) => void queue.push(sub), close: () => void server.close(), lastAuth: () => lastAuth, staleAuth: (on) => void (stale = on) };
}

/** Sign in through the fake provider with the same server flow as Google; returns the session. */
export async function fakeLogin(workerUrl: string, idp: FakeIdp, sub: string, origin: string, clientIp?: string): Promise<string> {
  idp.next(sub);
  const cs = "client-state-" + sub.padEnd(30, "x");
  const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cs))).toString("base64url");
  // `clientIp`: another client for the per-client sign-in rate limit (local runtime only)
  const start = await fetch(workerUrl + "/auth/google/start?cs=" + hash, { redirect: "manual", headers: clientIp ? { "CF-Connecting-IP": clientIp } : {} });
  const cookie = start.headers.get("set-cookie")!.split(";")[0];
  const auth = await fetch(start.headers.get("location")!, { redirect: "manual" });
  const back = await fetch(auth.headers.get("location")!, { redirect: "manual", headers: { cookie } });
  const code = decodeURIComponent(new URL(back.headers.get("location")!).hash.slice("#login=".length));
  const ex = await (await fetch(workerUrl + "/api/auth/exchange", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ code, clientState: cs }) })).json();
  return ex.session as string;
}

/**
 * ADMIN-1: the admin re-authentication redirect (purpose=admin → select_account, max_age=0, claims → auth_time
 * checked) → `#admin-reauth=<ticket>` → POST /api/admin/session. Returns the HTTP result.
 */
export async function fakeAdminReauth(workerUrl: string, idp: FakeIdp, sub: string, member: string, origin: string, clientIp?: string) {
  idp.next(sub);
  const cs = "admin-state-" + sub.padEnd(30, "y");
  const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cs))).toString("base64url");
  const start = await fetch(workerUrl + "/auth/google/start?purpose=admin&cs=" + hash, { redirect: "manual", headers: clientIp ? { "CF-Connecting-IP": clientIp } : {} });
  const cookie = start.headers.get("set-cookie")!.split(";")[0];
  const auth = await fetch(start.headers.get("location")!, { redirect: "manual" });
  const back = await fetch(auth.headers.get("location")!, { redirect: "manual", headers: { cookie } });
  const fragment = new URL(back.headers.get("location")!).hash;
  if (!fragment.startsWith("#admin-reauth=")) return { status: 0, fragment, body: null as any };
  const res = await fetch(workerUrl + "/api/admin/session", { method: "POST", headers: { origin, "content-type": "application/json", authorization: "Bearer " + member }, body: JSON.stringify({ reauth: decodeURIComponent(fragment.slice("#admin-reauth=".length)), clientState: cs }) });
  return { status: res.status, fragment, body: (await res.json()) as any };
}
