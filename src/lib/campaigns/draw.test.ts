import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildDrawPool,
  drawRanked,
  drawWinner,
  eligiblePoolIds,
  poolHash,
  publicName,
  rankFromIndices,
  resolvePlaces,
  winnerAnnouncement,
} from "./draw";

const entries = [
  { id: "c", status: "completed", metadata: {} },
  { id: "a", status: "completed", metadata: null },
  { id: "t", status: "completed", metadata: { test: true } },
  { id: "d", status: "duplicate", metadata: {} },
  { id: "p", status: "in_progress", metadata: {} },
  { id: "b", status: "completed" },
];

describe("winner draw", () => {
  it("draws only from Completed, non-test entries, in a stable order", () => {
    expect(eligiblePoolIds(entries)).toEqual(["a", "b", "c"]);
  });

  it("records the pool, its hash and the index it picked", () => {
    const result = drawWinner(entries, () => 1);
    expect(result).toEqual({
      pool_entry_ids: ["a", "b", "c"],
      pool_size: 3,
      pool_hash: createHash("sha256").update("a,b,c").digest("hex"),
      random_index: 1,
      winner_entry_id: "b",
    });
    expect(poolHash(["a", "b", "c"])).toBe(result!.pool_hash);
  });

  it("returns null when nobody is eligible, and rejects an out-of-range index", () => {
    expect(drawWinner([{ id: "x", status: "in_progress" }])).toBeNull();
    expect(() => drawWinner(entries, () => 3)).toThrow(/out of range/);
  });

  it("uses a secure random index by default, always inside the pool", () => {
    for (let i = 0; i < 50; i++) {
      const r = drawWinner(entries)!;
      expect(r.pool_entry_ids).toContain(r.winner_entry_id);
      expect(r.random_index).toBeGreaterThanOrEqual(0);
      expect(r.random_index).toBeLessThan(3);
    }
  });
});

describe("draw rules", () => {
  const ans = (v: string) => ({ answer: { label: "Answer", value: v } });
  const people = [
    { id: "e1", status: "completed", contact_id: "k1", created_at: "2026-01-01", answers: ans("Paris") },
    // Same person again, later: still one ticket.
    { id: "e2", status: "completed", contact_id: "k1", created_at: "2026-01-05", answers: ans("Paris") },
    { id: "e3", status: "completed", contact_id: "k2", created_at: "2026-01-02", answers: ans("London") },
    { id: "e4", status: "completed", contact_id: "k3", created_at: "2026-01-03", answers: {} },
    { id: "e5", status: "in_progress", contact_id: "k4", created_at: "2026-01-03", answers: ans("Paris") },
    { id: "e6", status: "completed", contact_id: "k5", created_at: "2026-01-04", answers: ans("paris"), metadata: { test: true } },
  ];

  it("keeps out unfinished, test, unanswered and repeat entries, and counts why", () => {
    const pool = buildDrawPool(people, { requiredFieldKeys: ["answer"] });
    expect(pool.ids).toEqual(["e1", "e3"]);
    expect(pool.excluded).toEqual({
      not_completed: 1,
      test: 1,
      missing_answers: 1,
      wrong_answer: 0,
      repeat_entry: 1,
    });
  });

  it("can require the correct answer", () => {
    const pool = buildDrawPool(people, {
      requiredFieldKeys: ["answer"],
      correctAnswer: { field_key: "answer", value: "Paris" },
    });
    expect(pool.ids).toEqual(["e1"]);
    expect(pool.excluded.wrong_answer).toBe(1);
  });

  it("gives a person their first qualifying entry, whatever order rows arrive in", () => {
    const pool = buildDrawPool([...people].reverse(), { requiredFieldKeys: ["answer"] });
    expect(pool.ids).toEqual(["e1", "e3"]);
  });
});

describe("ranked draw with backups", () => {
  const many = Array.from({ length: 10 }, (_, i) => ({
    id: `id${i}`,
    status: "completed",
    contact_id: `k${i}`,
  }));

  it("ranks winners then backups, without repeats, and the indices replay the ranking", () => {
    const r = drawRanked(many, { winners: 3, backups: 2 }, () => 0)!;
    expect(r.ranked_entry_ids).toEqual(["id0", "id1", "id2", "id3", "id4"]);
    expect(r.winners_count).toBe(3);
    expect(r.backups_count).toBe(2);
    expect(r.random_indices).toEqual([0, 0, 0, 0, 0]);
    expect(rankFromIndices(r.pool_entry_ids, r.random_indices)).toEqual(r.ranked_entry_ids);
    expect(r.winner_entry_id).toBe("id0");
  });

  it("is random and never repeats an entry", () => {
    for (let i = 0; i < 50; i++) {
      const r = drawRanked(many, { winners: 3, backups: 2 })!;
      expect(new Set(r.ranked_entry_ids).size).toBe(5);
      expect(rankFromIndices(r.pool_entry_ids, r.random_indices)).toEqual(r.ranked_entry_ids);
    }
  });

  it("ranks everyone when the pool is smaller than the places", () => {
    const r = drawRanked(many.slice(0, 4), { winners: 3, backups: 2 }, () => 0)!;
    expect(r.ranked_entry_ids).toHaveLength(4);
    expect(r.winners_count).toBe(3);
    expect(r.backups_count).toBe(1);
  });

  it("defaults to 2 backups", () => {
    const r = drawRanked(many, { winners: 3 }, () => 0)!;
    expect(r.ranked_entry_ids).toHaveLength(5);
  });

  it("moves the next backup up when a winner is disqualified", () => {
    const places = resolvePlaces(["a", "b", "c", "d", "e"], 3, ["b"]);
    expect(places.map((p) => [p.entry_id, p.role, p.promoted])).toEqual([
      ["a", "winner", false],
      ["b", "disqualified", false],
      ["c", "winner", false],
      ["d", "winner", true],
      ["e", "backup", false],
    ]);
  });
});

describe("public display", () => {
  it("shows first name and initial, and masks the number", () => {
    expect(publicName("Thabo Nkosi")).toBe("Thabo N.");
    expect(publicName("  ")).toBeNull();
    const text = winnerAnnouncement("Share a Coke", [{ name: "Thabo Nkosi", phone: "27821234567" }], "https://x/draw/t");
    expect(text).toContain("1. Thabo N. (+27 82 *** 4567)");
    expect(text).toContain("https://x/draw/t");
    expect(text).not.toContain("1234567");
  });
});
