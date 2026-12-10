/**
 * Audit（監査）エージェント
 *
 * Contract:
 *  - 責任: 台帳の作成・変更・確定・削除を audit_logs へ「追記」する。ハッシュ連鎖で改ざんを検知可能にする。
 *  - 入力: AuditEvent（誰が・何に・何をしたか）。
 *  - 出力: 追記された AuditEntry。entry_hash = sha256(prev_hash + 正規化した本文)。
 *  - 追記専用: ストア・ポート（AuditStore）には latest と append しか無い。更新・削除の手段を持たない
 *    （DB 側も RLS にポリシーが無く、トリガで UPDATE/DELETE/TRUNCATE を拒否する）。
 *  - 競合: (business_id, prev_hash) は DB で一意。同時書き込みで枝分かれしそうなら再試行する。
 *  - 依存: node:crypto のみ（scripts/seed.mjs から直接読み込めるよう、型以外の import を持たない）。
 */
import { createHash } from "node:crypto";
import type { AuditRow } from "../types";

export const GENESIS_HASH = "0".repeat(64);

export interface AuditEvent {
  businessId: string;
  actorId: string;
  action: AuditRow["action"];
  entityType: string;
  entityId: string;
  payload?: Record<string, unknown>;
}

export type AuditEntry = Pick<
  AuditRow,
  "business_id" | "actor_id" | "action" | "entity_type" | "entity_id" | "payload" | "created_at" | "prev_hash" | "entry_hash"
>;

/** 追記専用ストア。更新・削除メソッドは意図的に存在しない */
export interface AuditStore {
  latestHash(businessId: string): Promise<string | null>;
  /** prev_hash の一意制約に違反（他者が先に追記）した場合は { conflict: true } を返す */
  append(entry: AuditEntry): Promise<{ conflict: boolean }>;
}

/** キー順を固定した JSON（jsonb の並び替え・往復でもハッシュが変わらないようにする） */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

type HashBody = Omit<AuditEntry, "prev_hash" | "entry_hash">;

export function computeEntryHash(prevHash: string, body: HashBody): string {
  const canonical = stableStringify({
    business_id: body.business_id,
    actor_id: body.actor_id,
    action: body.action,
    entity_type: body.entity_type,
    entity_id: body.entity_id,
    payload: body.payload,
    created_at: new Date(body.created_at).toISOString(),
  });
  return createHash("sha256").update(prevHash).update("\n").update(canonical).digest("hex");
}

export interface ChainVerification {
  ok: boolean;
  checked: number;
  /** 最初に不整合が見つかった entry_hash（無ければ null） */
  brokenAt: string | null;
  reason: string | null;
}

/**
 * 古い順に並べたエントリの連鎖を検証する。
 * anchored=true なら先頭が GENESIS から始まることも要求する（全件を渡す場合）。
 */
export function verifyChain(entries: AuditEntry[], anchored = false): ChainVerification {
  let prev: string | null = anchored ? GENESIS_HASH : (entries[0]?.prev_hash ?? null);
  for (const [i, e] of entries.entries()) {
    if (e.prev_hash !== prev) {
      return { ok: false, checked: i, brokenAt: e.entry_hash, reason: "直前の記録とのつながりが一致しません" };
    }
    if (computeEntryHash(e.prev_hash, e) !== e.entry_hash) {
      return { ok: false, checked: i, brokenAt: e.entry_hash, reason: "内容が記録時のハッシュと一致しません（改ざんされている可能性があります）" };
    }
    prev = e.entry_hash;
  }
  return { ok: true, checked: entries.length, brokenAt: null, reason: null };
}

export class AuditAgent {
  private readonly store: AuditStore;
  private readonly now: () => Date;
  private readonly maxAttempts: number;

  // Node の型ストリップ（scripts/seed.mjs から直接読み込む）で動くよう、parameter property は使わない
  constructor(store: AuditStore, now: () => Date = () => new Date(), maxAttempts = 10) {
    this.store = store;
    this.now = now;
    this.maxAttempts = maxAttempts;
  }

  async record(event: AuditEvent): Promise<AuditEntry> {
    for (let attempt = 0; attempt < this.maxAttempts; attempt++) {
      const prev = (await this.store.latestHash(event.businessId)) ?? GENESIS_HASH;
      const body: HashBody = {
        business_id: event.businessId,
        actor_id: event.actorId,
        action: event.action,
        entity_type: event.entityType,
        entity_id: event.entityId,
        payload: JSON.parse(JSON.stringify(event.payload ?? {})) as Record<string, unknown>,
        created_at: this.now().toISOString(),
      };
      const entry: AuditEntry = { ...body, prev_hash: prev, entry_hash: computeEntryHash(prev, body) };
      const { conflict } = await this.store.append(entry);
      if (!conflict) return entry;
      // 他の書き込みが先に連鎖を伸ばした: 少し待って最新の prev_hash から作り直す
      await new Promise((r) => setTimeout(r, Math.random() * 15 * (attempt + 1)));
    }
    throw new Error("記録が重なったため、監査ログへの追記が完了しませんでした");
  }
}
