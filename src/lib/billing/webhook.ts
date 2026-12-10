// Stripe イベント → subscriptions 行への変換（純粋関数）。Stripe SDK の型に依存しない最小の構造型で受ける。

export interface SubscriptionRowInput {
  business_id: string;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  status?: string | null;
  trial_end?: string | null;
  current_period_end?: string | null;
}

/** Stripe は秒単位の UNIX 時刻 */
export function unixToIso(v: unknown): string | null {
  return typeof v === "number" && Number.isFinite(v) ? new Date(v * 1000).toISOString() : null;
}

const idOf = (v: unknown): string | null =>
  typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" ? (v as { id: string }).id : null;

const metaBusinessId = (o: { metadata?: Record<string, string> | null } | null | undefined): string | null => {
  const v = o?.metadata?.business_id;
  return typeof v === "string" && v ? v : null;
};

export interface CheckoutSessionLike {
  customer?: unknown;
  subscription?: unknown;
  client_reference_id?: string | null;
  metadata?: Record<string, string> | null;
}

/** checkout.session.completed: business_id が無ければ null（処理対象外） */
export function rowFromCheckoutSession(s: CheckoutSessionLike): SubscriptionRowInput | null {
  const business_id = metaBusinessId(s) ?? s.client_reference_id ?? null;
  if (!business_id) return null;
  return {
    business_id,
    stripe_customer_id: idOf(s.customer),
    stripe_subscription_id: idOf(s.subscription),
  };
}

export interface SubscriptionLike {
  id: string;
  customer?: unknown;
  status: string;
  trial_end?: number | null;
  /** 旧 API バージョン: サブスク直下 */
  current_period_end?: number | null;
  /** 新 API バージョン: 明細ごと */
  items?: { data?: { current_period_end?: number | null }[] } | null;
  metadata?: Record<string, string> | null;
}

/** customer.subscription.created / updated / deleted。business_id が無ければ null */
export function rowFromSubscription(sub: SubscriptionLike): SubscriptionRowInput | null {
  const business_id = metaBusinessId(sub);
  if (!business_id) return null;
  const itemEnds = (sub.items?.data ?? []).map((i) => i.current_period_end).filter((n): n is number => typeof n === "number");
  const periodEnd = sub.current_period_end ?? (itemEnds.length ? Math.max(...itemEnds) : null);
  return {
    business_id,
    stripe_customer_id: idOf(sub.customer),
    stripe_subscription_id: sub.id,
    status: sub.status,
    trial_end: unixToIso(sub.trial_end),
    current_period_end: unixToIso(periodEnd),
  };
}

/** upsert 用: undefined/null の項目は既存値を上書きしない（checkout 完了時に status を消さないため） */
export function compactRow(row: SubscriptionRowInput): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([k, v]) => k === "business_id" || (v !== undefined && v !== null)));
}

export const HANDLED_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
] as const;
