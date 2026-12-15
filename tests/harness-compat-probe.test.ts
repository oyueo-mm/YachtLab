import { describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error plain ESM scripts without types
import { contractProblems, featureProblems, preflightProblems, probeServer, verdictOf, waitForBuild, readContract, loadConfig, CONTRACT_FILE } from "../scripts/ci/compat-probe.mjs";

/** HARNESS-ENGINEERING-1 follow-up (incident H-016): the 12-14 outage — a new client against the old Worker — must be a failed check, not an outage. */
const ORIGIN = "https://yachtdicelab.app";
const goodPreflight = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-allow-methods": "GET, POST, PUT", "access-control-allow-headers": "content-type, authorization" };
const features = { signIn: true, quickMatch: true, ads: false, economy: true };

/** A fake server: `cors` are the headers of every answer, `body` is /api/features. */
const fake = (opts: { cors?: Record<string, string>; features?: unknown; status?: Record<string, number>; throwOn?: string[] } = {}) =>
  (async (url: string, init: any = {}) => {
    const path = new URL(url).pathname;
    if (opts.throwOn?.includes(path)) throw Object.assign(new Error("fetch failed"), { cause: { code: "ECONNRESET" } });
    const c = opts.cors ?? goodPreflight;
    const headers = new Headers(init.method === "OPTIONS" ? { ...c } : { "access-control-allow-origin": c["access-control-allow-origin"] ?? "", "access-control-allow-credentials": c["access-control-allow-credentials"] ?? "" });
    for (const k of [...headers.keys()]) if (!headers.get(k)) headers.delete(k);
    const status = opts.status?.[path] ?? (init.method === "OPTIONS" ? 204 : 200);
    const body = path === "/healthz" ? { ok: true } : path === "/api/features" ? (opts.features ?? features) : {};
    return new Response(init.method === "OPTIONS" ? null : JSON.stringify(body), { status, headers });
  }) as any;

const probe = (contract: any, opts: Parameters<typeof fake>[0] = {}, expectation: any = { signIn: true, ads: false }) =>
  probeServer({ fetchImpl: fake(opts), server: "https://api.example.test", origin: ORIGIN, contract, expect: expectation });

describe("contract shape", () => {
  it("the shipped contract is valid and well formed", () => {
    expect(contractProblems(JSON.parse(readFileSync("public/client-contract.json", "utf8")))).toEqual([]);
  });
  it("rejects unknown tokens, wrong schema and a non-commit build", () => {
    expect(contractProblems({ schema: 2, requires: ["x"], build: "nope" })).toHaveLength(3);
    expect(contractProblems({ schema: 1, requires: ["credentialedCors", "feature:daily"], build: "abc1234" })).toEqual([]);
  });
  it("a missing or broken file in the build is reported", () => {
    const dir = mkdtempSync(join(tmpdir(), "cc-"));
    expect(readContract(dir).problems[0]).toMatch(/missing/);
    writeFileSync(join(dir, CONTRACT_FILE), "{");
    expect(readContract(dir).problems[0]).toMatch(/not valid JSON/);
  });
  it("TIE TO THE SOURCE: the client sends credentialed requests only to a server that has answered one (D-1485), or the contract must require credentialed CORS", () => {
    const src = readFileSync("src/identity/session-mode.ts", "utf8");
    const contract = JSON.parse(readFileSync("public/client-contract.json", "utf8"));
    const staticallyOn = /let cookieSessionsLive = true\b/.test(src);
    // the probe design: credentials are attached only where cookieSessionCapable (eligible AND live) holds, and `live` comes
    // from a credentialed GET /healthz that succeeded (or a test override), never from a default
    const gated = /credentialsFor = \(server[^)]*\)[^=]*=> \(cookieSessionCapable\(server\)/.test(src);
    const liveFromProbe = /liveServers\.add\(key\)/.test(src) && /const isLive = \(server: string\) => \(forced !== null \? forced : liveServers\.has/.test(src);
    expect(src).toContain("export async function probeCookieSupport");
    if (staticallyOn || !(gated && liveFromProbe)) expect(contract.requires).toContain("credentialedCors");
    expect(gated && liveFromProbe).toBe(true);
  });
  it("the shipped config names https hosts only", () => {
    expect(loadConfig("harness/server-compat.json").servers.length).toBeGreaterThan(0);
  });
});

describe("the outage reproduced: new client (credentialed requests) against the OLD Worker", () => {
  const needsCookies = { schema: 1, requires: ["credentialedCors"] };
  it("old Worker (no Access-Control-Allow-Credentials) → incompatible, deploy blocked", async () => {
    const { "access-control-allow-credentials": _drop, ...old } = goodPreflight;
    const r = await probe(needsCookies, { cors: old });
    expect(verdictOf([r])).toBe("incompatible");
    expect(r.problems.some((p: string) => /Allow-Credentials/.test(p))).toBe(true);
  });
  it("the same client against the new Worker → compatible", async () => {
    expect(verdictOf([await probe(needsCookies)])).toBe("compatible");
  });
  it("a client that does not need credentials passes against the old Worker too (backward compatible)", async () => {
    const { "access-control-allow-credentials": _drop, ...old } = goodPreflight;
    expect(verdictOf([await probe({ schema: 1, requires: [] }, { cors: old })])).toBe("compatible");
  });
});

describe("baseline checks that every deploy must keep (login, online play, shop depend on them)", () => {
  const none = { schema: 1, requires: [] };
  it("origin not allowed → incompatible (the site could not call the API at all)", async () => {
    expect(verdictOf([await probe(none, { cors: { ...goodPreflight, "access-control-allow-origin": "https://other.example" } })])).toBe("incompatible");
  });
  it("preflight must allow POST and the authorization header (sign-in token, JSON bodies)", () => {
    expect(preflightProblems({ status: 204, headers: { ...goodPreflight, "access-control-allow-headers": "content-type" } }, ORIGIN, false)).toEqual(["Access-Control-Allow-Headers lacks authorization"]);
    expect(preflightProblems({ status: 204, headers: { ...goodPreflight, "access-control-allow-methods": "GET" } }, ORIGIN, false)).toEqual(["Access-Control-Allow-Methods lacks POST"]);
    expect(preflightProblems({ status: 403, headers: {} }, ORIGIN, false)).toEqual(["preflight answered 403"]);
  });
  it("sign-in switched off or ads switched on on the server → incompatible with the expectation", async () => {
    expect(verdictOf([await probe(none, { features: { ...features, signIn: false } })])).toBe("incompatible");
    expect(verdictOf([await probe(none, { features: { ...features, ads: true } })])).toBe("incompatible");
  });
  it("a feature token the server does not offer → incompatible; offered → compatible", async () => {
    expect(featureProblems({ daily: false }, {}, ["feature:daily"])).toHaveLength(1);
    expect(verdictOf([await probe({ schema: 1, requires: ["feature:economy"] })])).toBe("compatible");
    expect(verdictOf([await probe({ schema: 1, requires: ["feature:retention"] })])).toBe("incompatible");
  });
});

describe("inconclusive is never an incompatibility", () => {
  const none = { schema: 1, requires: [] };
  it("network error and 5xx cannot block a deploy or trigger a rollback", async () => {
    const down = await probe(none, { throwOn: ["/healthz", "/api/features"], status: { "/api/rooms": 503 } });
    expect(down.problems).toEqual([]);
    expect(down.inconclusive.length).toBe(3);
    expect(verdictOf([down])).toBe("inconclusive");
  });
  it("one definite problem on any server wins over inconclusive on another", async () => {
    const a = await probe(none, { throwOn: ["/healthz"] });
    const b = await probe(none, { features: { ...features, signIn: false } });
    expect(verdictOf([a, b])).toBe("incompatible");
  });
});

describe("version verification: the live site serves this build before it is judged", () => {
  const live = (builds: string[]) => {
    let i = 0;
    return (async () => new Response(JSON.stringify({ schema: 1, requires: [], build: builds[Math.min(i++, builds.length - 1)] }), { status: 200 })) as any;
  };
  it("waits through a stale CDN answer, then returns the live contract", async () => {
    const r = await waitForBuild({ fetchImpl: live(["aaaaaaa", "aaaaaaa", "bbbbbbb"]), site: "https://x.test/", build: "bbbbbbb", tries: 5, delayMs: 0, sleep: async () => {} });
    expect(r.contract?.build).toBe("bbbbbbb");
  });
  it("gives up with a problem (not an incompatibility) when the build never shows", async () => {
    const r = await waitForBuild({ fetchImpl: live(["aaaaaaa"]), site: "https://x.test/", build: "bbbbbbb", tries: 3, delayMs: 0, sleep: async () => {} });
    expect(r.problems?.[0]).toMatch(/did not serve build bbbbbbb/);
  });
});

describe("deploy.yml wiring (the gate really sits in front of the deploy)", () => {
  const yml = readFileSync(".github/workflows/deploy.yml", "utf8");
  const job = yml.slice(yml.indexOf("\n  deploy:\n"));
  const at = (needle: string) => job.indexOf(needle);
  it("order: unpack → gate → deploy → verify → rollback", () => {
    const order = ["Unpack the build to judge", "compat-probe.mjs gate", "uses: actions/deploy-pages@v5", "compat-probe.mjs verify", "Rollback - find the last verified build", "artifact_name: github-pages-rollback"].map(at);
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it("the build stamps the contract before the Pages artifact is uploaded", () => {
    expect(yml.indexOf("compat-probe.mjs stamp")).toBeGreaterThan(0);
    expect(yml.indexOf("compat-probe.mjs stamp")).toBeLessThan(yml.indexOf("actions/upload-pages-artifact@v5"));
  });
  it("adds no new write permission: only read access beside the existing pages/id-token", () => {
    const perms = job.slice(job.indexOf("permissions:"), job.indexOf("environment:"));
    expect([...perms.matchAll(/^\s+([a-z-]+): (read|write)$/gm)].map((m) => `${m[1]}:${m[2]}`).sort()).toEqual(["actions:read", "contents:read", "id-token:write", "pages:write"]);
  });
  it("a failed probe never rolls back on 'inconclusive' (exit 0) and the run still ends red after a rollback", () => {
    expect(job).toContain("steps.verify.outcome == 'failure'");
    expect(job).toMatch(/exit 1\s*$/);
  });
  it("every step that pipes the probe sets pipefail first (a run step has no pipefail by default: tee would hide exit 1)", () => {
    const lines = job.split("\n");
    const piped = lines.map((l, i) => (/compat-probe\.mjs (gate|verify)/.test(l) && /\|\s*tee/.test(l) ? i : -1)).filter((i) => i >= 0);
    expect(piped.length).toBe(2);
    for (const i of piped) {
      const stepStart = lines.slice(0, i).map((l, k) => (/^\s+- (name|uses):/.test(l) ? k : -1)).filter((k) => k >= 0).pop() as number;
      expect(lines.slice(stepStart, i).join("\n")).toContain("set -o pipefail");
    }
  });
  it("the checkout does not keep the token", () => {
    expect(job.slice(at("actions/checkout@v7"), at("actions/checkout@v7") + 120)).toContain("persist-credentials: false");
  });
});

describe("the official domain's deploy path (deploy-site.yml) has the same gate, verify and restore", () => {
  const yml = readFileSync(".github/workflows/deploy-site.yml", "utf8");
  const release = yml.slice(yml.indexOf("\n  release:\n"));
  const at = (needle: string) => release.indexOf(needle);
  it("the build stamps the contract before the archive is packed (the hash covers it)", () => {
    expect(yml.indexOf("compat-probe.mjs stamp --dir dist-site --from-version")).toBeGreaterThan(0);
    expect(yml.indexOf("compat-probe.mjs stamp")).toBeLessThan(yml.indexOf("- name: Pack"));
  });
  it("order: verify archive → gate → wrangler deploy → public check → verify → last good → rollback", () => {
    const order = ["Verify and unpack the archive", "compat-probe.mjs gate --dir dist-site", "npx wrangler deploy --config site/wrangler.toml --name yachtdicelab-site --message \"site git", "- name: Public check", "compat-probe.mjs verify --dir dist-site", "name: site-last-good", "Rollback - find the last verified build", "Rollback - publish the last verified build"].map(at);
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it("the gate step carries no Cloudflare credential", () => {
    const gate = release.slice(at("Gate - the new client"), at("- name: Deploy (static assets only)"));
    expect(gate).not.toMatch(/CLOUDFLARE|secrets\./);
    expect(gate).toContain("set -o pipefail");
  });
  it("only read access is added to the credentialed job; the rollback reuses the same secrets and deploy command", () => {
    const perms = release.slice(release.indexOf("permissions:"), release.indexOf("steps:"));
    expect([...perms.matchAll(/^\s+([a-z-]+): (read|write)$/gm)].map((m) => `${m[1]}:${m[2]}`).sort()).toEqual(["actions:read", "contents:read"]);
    expect(release).toContain("secrets.WORKER_PRODUCTION_API_TOKEN");
    expect(release).toMatch(/exit 1\s*$/);
  });
  it("last-good artifacts are taken only from this repository's main (a PR workflow cannot plant one)", () => {
    for (const text of [yml, readFileSync(".github/workflows/deploy.yml", "utf8")]) expect(text).toContain('.workflow_run.head_branch == \\"main\\" and .workflow_run.head_repository_id == .workflow_run.repository_id');
  });
  it("the Pages job verifies the address it publishes to, not the official domain", () => {
    expect(readFileSync(".github/workflows/deploy.yml", "utf8")).toContain("--site https://oyueo-mm.github.io/YachtLab/");
  });
});

describe("build ids", () => {
  it("accepts a commit sha and the official site's '<sha7>-<time>' id, nothing else", () => {
    expect(contractProblems({ schema: 1, requires: [], build: "346e907-mxnlbufj" })).toEqual([]);
    expect(contractProblems({ schema: 1, requires: [], build: "main" })).toHaveLength(1);
    expect(contractProblems({ schema: 1, requires: [], build: "346e907; rm -rf /" })).toHaveLength(1);
  });
});
