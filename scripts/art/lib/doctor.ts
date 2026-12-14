import type { Fetch } from "./providers";

/**
 * ART-PIPELINE-1: `doctor` checks the setup step by step and says in one line what is missing, so the OWNER never has to read an API error.
 * It never prints a secret. The live step (--live) makes ONE tiny generation (a few dozen neurons) to confirm the quota and the answer format.
 */
export type DoctorLine = { id: string; ok: boolean; text: string; fix?: string };

const mask = (s: string, token?: string) => (token ? s.split(token).join("***") : s);

export async function doctor(env: Record<string, string | undefined>, f: Fetch, live: { generate: () => Promise<{ bytes: number; neurons: number }> } | null): Promise<DoctorLine[]> {
  const out: DoctorLine[] = [];
  const account = env.CLOUDFLARE_ACCOUNT_ID, token = env.CLOUDFLARE_API_TOKEN;
  out.push(account
    ? { id: "account", ok: true, text: "CLOUDFLARE_ACCOUNT_ID is set" }
    : { id: "account", ok: false, text: "CLOUDFLARE_ACCOUNT_ID is missing", fix: "Set it in the cloud environment (it is not a secret; the repository variable CF_ACCOUNT_ID holds the same value)." });
  // No token variable is fine in a Claude cloud session: a Network secret for api.cloudflare.com is added to the request by the proxy. The verify call below tells.
  if (token) out.push({ id: "token", ok: true, text: "CLOUDFLARE_API_TOKEN is set" });

  try {
    const r = await f("https://api.cloudflare.com/client/v4/ips");
    out.push(r.ok ? { id: "network", ok: true, text: `api.cloudflare.com is reachable (${r.status})` } : { id: "network", ok: false, text: `api.cloudflare.com answered ${r.status}`, fix: "Allow the host api.cloudflare.com in the environment's network settings." });
  } catch (e) {
    out.push({ id: "network", ok: false, text: `api.cloudflare.com is not reachable: ${mask((e as Error).message, token)}`, fix: "Allow the host api.cloudflare.com in the environment's network settings." });
  }
  const network = out[out.length - 1].ok;

  if (network) {
    // an account-owned token verifies under the account, a user token under /user; try both so either kind works
    const urls = [account ? `https://api.cloudflare.com/client/v4/accounts/${account}/tokens/verify` : "", "https://api.cloudflare.com/client/v4/user/tokens/verify"].filter(Boolean);
    let verified = false, last = "";
    for (const u of urls) {
      try {
        const r = await f(u, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
        const j = (await r.json().catch(() => ({}))) as { success?: boolean; result?: { status?: string } };
        if (r.ok && j.success && j.result?.status === "active") { verified = true; break; }
        last = `HTTP ${r.status}${j.result?.status ? `, status ${j.result.status}` : ""}`;
      } catch (e) { last = mask((e as Error).message, token); }
    }
    out.push(verified ? { id: "verify", ok: true, text: token ? "the token is active" : "the token (a Network secret of the environment) is active" } : { id: "verify", ok: false, text: `${token ? "the token was not accepted" : "no token was added to the request"} (${last})`, fix: token ? "Check that the token is not expired and was copied whole; create a new one if needed." : "Save an API token with only Account > Workers AI > Read and Edit as a Network secret of this environment for the host api.cloudflare.com (new sessions pick it up), or set CLOUDFLARE_API_TOKEN." });
  }

  if (live) {
    const ready = out.every((l) => l.ok);
    if (!ready) out.push({ id: "live", ok: false, text: "live generation skipped until the lines above are fixed" });
    else {
      try {
        const r = await live.generate();
        out.push({ id: "live", ok: r.bytes > 1000, text: `one test picture made: ${r.bytes} bytes, about ${Math.round(r.neurons)} neurons`, fix: r.bytes > 1000 ? undefined : "The picture is too small to be real; check the model name." });
      } catch (e) { out.push({ id: "live", ok: false, text: `live generation failed: ${mask((e as Error).message, token)}`, fix: /403|permission|auth/i.test((e as Error).message) ? "The token needs the Workers AI Read and Edit permission for this account." : /429|quota|limit|allocation/i.test((e as Error).message) ? "The free allocation is used up. `cli auto` asks again later by itself; the provider's reset time is not exactly 00:00 UTC (see docs §10)." : undefined }); }
    }
  }
  return out;
}
