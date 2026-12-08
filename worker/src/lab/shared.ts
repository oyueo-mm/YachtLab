/**
 * TEST-LAB shared constants. Kept out of the Worker entry on purpose: workerd treats every export
 * of the entry module as an entrypoint, so only the Durable Object classes and the default handler may be exported there.
 */
/** Seats per lab room (the console offers 2–4; the lab server allows a little more for spectator-heavy tests). */
export const LAB_MAX_SEATS = 6;
export const MAX_BODY = 4096;
/** Faces a lab room can hold in its scripted-dice queue (TEST-LAB-2 ②, D-947). */
export const LAB_DICE_MAX = 60;
/** Seats of a lab room are synthetic guests named like this; never an account id. */
export const GUEST_PREFIX = "lab_";

export const encoder = new TextEncoder();
