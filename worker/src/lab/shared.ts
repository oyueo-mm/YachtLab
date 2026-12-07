/**
 * TEST-LAB shared constants and the key comparison. Kept out of the Worker entry on purpose: workerd treats every export
 * of the entry module as an entrypoint, so only the Durable Object classes and the default handler may be exported there.
 */
export const LAB_KEY_HEADER = "x-lab-key";
export const LAB_KEY_MIN = 24;
/** Seats per lab room (the console offers 2–4; the lab server allows a little more for spectator-heavy tests). */
export const LAB_MAX_SEATS = 6;
export const MAX_BODY = 4096;
/** Faces a lab room can hold in its scripted-dice queue (TEST-LAB-2 ②, D-947). */
export const LAB_DICE_MAX = 60;
/** Seats of a lab room are synthetic guests named like this; never an account id. */
export const GUEST_PREFIX = "lab_";

export const encoder = new TextEncoder();
/** Constant-time comparison: both sides are hashed first so the length never leaks and the compare loop is fixed. */
export async function sameKey(given: string, wanted: string): Promise<boolean> {
  const [a, b] = await Promise.all([given, wanted].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(s)))));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
