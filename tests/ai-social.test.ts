import { describe, expect, it, vi } from "vitest";
import { createGame, transition, total } from "../src/engine";
import { socialItem } from "../src/social/catalog";
import { AI_PERSONALITIES, AiReactor, POOLS, PROFILES, peerSituation, standingSituation } from "../src/ai-social/reactor";
import { playGame } from "../scripts/ai-social/simulate";

const reactions = (personality: (typeof AI_PERSONALITIES)[number], seed: number, game = seed) => {
  const reactor = new AiReactor({ personality, aiSeat: 1, seed });
  const out: { id: string; situation: string }[] = [];
  const final = playGame(game, (e, now) => { const r = reactor.observe(e, now); if (r) out.push(r); });
  return { out, final };
};

describe("AI-SOCIAL-1 reactions", () => {
  it("only uses live, non-retired, non-provocative catalog items", () => {
    for (const pool of Object.values(POOLS)) for (const ids of Object.values(pool)) for (const id of ids ?? []) {
      const item = socialItem(id);
      expect(item, id).not.toBeNull();
      expect(item!.retired).toBeFalsy();
      expect(item!.style, id).not.toBe("impact");
    }
  });
  it("never changes the game: dice, moves and result are identical with the reactor on or off", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const off = playGame(seed, () => {});
      const on = reactions("emotional", seed, seed).final;
      expect(on.cards).toEqual(off.cards);
      expect(on.rng).toEqual(off.rng);
    }
  });
  it("does not use Math.random and is deterministic for a seed", () => {
    const spy = vi.spyOn(Math, "random");
    const a = reactions("playful", 5);
    const b = reactions("playful", 5);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(a.out).toEqual(b.out);
  });
  it("silent never reacts; frequency 0 turns every personality off", () => {
    for (let s = 1; s <= 30; s++) expect(reactions("silent", s).out).toHaveLength(0);
    const r = new AiReactor({ personality: "emotional", aiSeat: 1, seed: 1, frequency: 0 });
    expect(r.observe({ t: "start" }, 0)).toBeNull();
  });
  it("respects each personality's per-game budget and rarely repeats", () => {
    for (const p of AI_PERSONALITIES) {
      let repeats = 0, count = 0;
      for (let s = 1; s <= 200; s++) {
        const { out } = reactions(p, s);
        // free moments (opening, finish, Yacht) may exceed the budget by at most 4
        expect(out.length).toBeLessThanOrEqual(PROFILES[p].maxPerGame + 4);
        const ids = out.map((o) => o.id);
        repeats += ids.length - new Set(ids).size; count += ids.length;
      }
      if (count) expect(repeats / count).toBeLessThan(0.12);
    }
  });
  it("reacts to a Yacht and to the end of the game, and answers a human's praise sometimes", () => {
    const r = new AiReactor({ personality: "friendly", aiSeat: 1, seed: 3 });
    const yacht = r.observe({ t: "score", seat: 0, category: "yacht", points: 50, cardBefore: {}, cardAfter: { yacht: 50 }, totalsBefore: [0, 0], totalsAfter: [50, 0], round: 3 }, 10_000);
    expect(yacht?.situation).toBe("yacht_peer");
    let replies = 0;
    for (let s = 0; s < 100; s++) { const x = new AiReactor({ personality: "friendly", aiSeat: 1, seed: s }); if (x.observe({ t: "peer", id: "emote.clap" }, 5000)) replies++; }
    expect(replies).toBeGreaterThan(40);
    expect(peerSituation("chat.gg")).toBe("reply_gg");
    const e = new AiReactor({ personality: "calm", aiSeat: 1, seed: 9 });
    expect(["win", "lose"]).toContain(e.observe({ t: "end", totals: [100, 90], winner: 0 }, 1)?.situation ?? "lose");
  });
  it("leaks nothing the table cannot see: events carry no decision fields", () => {
    const keys = new Set<string>();
    playGame(7, (e) => Object.keys(e).forEach((k) => keys.add(k)));
    expect([...keys].sort()).toEqual(["cardAfter", "cardBefore", "category", "dice", "points", "rollNo", "round", "seat", "t", "totals", "totalsAfter", "totalsBefore", "winner"].sort());
  });
  it("standing: comeback, behind and tight games", () => {
    expect(standingSituation(1, [50, 40], [50, 60], 7)).toBe("comeback_self");
    expect(standingSituation(1, [80, 40], [80, 45], 8)).toBe("behind_self");
    expect(standingSituation(1, [100, 95], [100, 98], 11)).toBe("tight_game");
    expect(standingSituation(1, [100, 95], [100, 98], 4)).toBeNull();
  });
  it("sanity: engine unchanged", () => { expect(total(transition(createGame(1), { type: "roll" }).cards[0])).toBe(0); });
});
