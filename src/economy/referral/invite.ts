import { claimReferral } from "../../identity/economy-client";
import { session } from "../../identity/account-client";

const KEY = "yachtlab.referral-invite.v1";
const KEEP_MS = 14 * 86_400_000;
const CODE = /^r1\.u_[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{22}$/;

/** Remember an invite code from `?inv=` (a visitor signs in later); the code stays on this device for at most 14 days. */
export function captureInvite(search: string, now = Date.now()): void {
  try {
    const code = new URLSearchParams(search).get("inv");
    if (code && CODE.test(code)) localStorage.setItem(KEY, JSON.stringify({ code, at: now }));
  } catch {
    /* storage unavailable: no invite */
  }
}

/** Attach the signed-in account to the remembered inviter, once; the stored code is dropped whatever the answer (the server decides). */
export async function claimStoredInvite(server: string, now = Date.now()): Promise<void> {
  try {
    if (!session()) return;
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const { code, at } = JSON.parse(raw) as { code: string; at: number };
    if (!CODE.test(code) || now - at > KEEP_MS) {
      localStorage.removeItem(KEY);
      return;
    }
    await claimReferral(server, code);
    localStorage.removeItem(KEY);
  } catch (e) {
    // a refusal (off, not new, already linked, own code) is final; only a network failure keeps the code for the next sign-in
    if (e instanceof Error && /fetch|network|failed|503/i.test(e.message)) return;
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }
}
