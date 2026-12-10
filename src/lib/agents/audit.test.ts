import { describe, expect, it } from "vitest";
import { AuditAgent, GENESIS_HASH, computeEntryHash, stableStringify, verifyChain } from "./audit";
import type { AuditEntry, AuditStore } from "./audit";

function memoryStore(opts: { conflictsFirst?: number } = {}) {
  const entries: AuditEntry[] = [];
  let conflicts = opts.conflictsFirst ?? 0;
  const store: AuditStore = {
    latestHash: async () => entries.at(-1)?.entry_hash ?? null,
    append: async (e) => {
      if (conflicts-- > 0) return { conflict: true };
      entries.push(e);
      return { conflict: false };
    },
  };
  return { store, entries };
}
const ev = (n: number) => ({ businessId: "b", actorId: "u", action: "create" as const, entityType: "animal", entityId: String(n), payload: { n, name: "ポチ" } });

describe("Audit: ハッシュ連鎖", () => {
  it("先頭は GENESIS から始まり、各エントリが直前の entry_hash を指す", async () => {
    const { store, entries } = memoryStore();
    const agent = new AuditAgent(store);
    for (let i = 0; i < 3; i++) await agent.record(ev(i));
    expect(entries[0].prev_hash).toBe(GENESIS_HASH);
    expect(entries[1].prev_hash).toBe(entries[0].entry_hash);
    expect(entries[2].prev_hash).toBe(entries[1].entry_hash);
    expect(verifyChain(entries, true)).toMatchObject({ ok: true, checked: 3 });
  });
  it("内容の改ざんを検知する", async () => {
    const { store, entries } = memoryStore();
    const agent = new AuditAgent(store);
    for (let i = 0; i < 3; i++) await agent.record(ev(i));
    const tampered = structuredClone(entries);
    tampered[1].payload = { n: 99 };
    expect(verifyChain(tampered, true)).toMatchObject({ ok: false, brokenAt: entries[1].entry_hash });
  });
  it("エントリの欠落・先頭の削除を検知する", async () => {
    const { store, entries } = memoryStore();
    const agent = new AuditAgent(store);
    for (let i = 0; i < 3; i++) await agent.record(ev(i));
    expect(verifyChain([entries[0], entries[2]]).ok).toBe(false);
    expect(verifyChain(entries.slice(1), true).ok).toBe(false);
    expect(verifyChain(entries.slice(1)).ok).toBe(true); // 窓の検証（先頭は起点として扱う）
  });
  it("jsonb でキー順が変わって戻ってもハッシュは一致する", async () => {
    const { store, entries } = memoryStore();
    await new AuditAgent(store).record(ev(1));
    const roundTrip = { ...entries[0], payload: { name: "ポチ", n: 1 }, created_at: entries[0].created_at.replace("Z", "+00:00") };
    expect(verifyChain([roundTrip], true).ok).toBe(true);
  });
  it("連鎖競合時は再試行し、上限を超えたら失敗する", async () => {
    const a = memoryStore({ conflictsFirst: 2 });
    await new AuditAgent(a.store).record(ev(1));
    expect(a.entries).toHaveLength(1);
    const b = memoryStore({ conflictsFirst: 99 });
    await expect(new AuditAgent(b.store, () => new Date(), 3).record(ev(1))).rejects.toThrow();
  });
  it("追記専用: ストアのインターフェースに更新・削除が無い", () => {
    const { store } = memoryStore();
    expect(Object.keys(store).sort()).toEqual(["append", "latestHash"]);
  });
  it("stableStringify はキー順に依存しない", () => {
    expect(stableStringify({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(stableStringify({ a: [2, { c: 2, d: 1 }], b: 1 }));
    expect(computeEntryHash("x", { business_id: "b", actor_id: "u", action: "create", entity_type: "t", entity_id: "1", payload: {}, created_at: "2026-01-01T00:00:00.000Z" })).toMatch(/^[0-9a-f]{64}$/);
  });
});
