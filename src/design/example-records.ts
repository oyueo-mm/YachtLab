import { categories, score, total, type Card } from "../engine";
import { RULES_ID, type MatchRecord } from "../identity/records";

/** Fourteen finished matches of the example member, the same on every load: records, profile and history are compared with something in them. */
export function exampleRecords(now = Date.now()): MatchRecord[] {
  let seed = 20261222;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >>> 8) / 0x800000;
  const die = () => 1 + Math.floor(rnd() * 6);
  const card = (): Card => {
    const sheet: Card = {};
    // Sixty throws stand for three rolls with a plan: the best of them is written down.
    for (const c of categories) sheet[c] = Math.max(...Array.from({ length: 60 }, () => score([die(), die(), die(), die(), die()], c)));
    return sheet;
  };
  const rivals = ["Marina", "Harbor", "Skipper", "Marina", "Beacon"];
  return Array.from({ length: 14 }, (_, n) => {
    const mine = card(), points = total(mine), rival = Math.max(60, points + Math.round((rnd() - 0.58) * 90));
    const ai = n % 5 === 4, endedAt = now - (n * 19 + 3) * 3_600_000;
    return {
      recordId: `design-${n}`, mode: "online", rules: RULES_ID, source: "server", verification: "server-verified", startedAt: endedAt - 540_000, endedAt,
      name: "Captain", score: points, card: mine, outcome: points > rival ? "win" : points < rival ? "loss" : "draw", endReason: "completed",
      opponent: { name: ai ? "AI" : rivals[n % rivals.length], kind: ai ? "ai" : "member", score: rival }, kind: ai ? "ai" : n % 3 === 0 ? "friend" : "random",
    } satisfies MatchRecord;
  });
}
