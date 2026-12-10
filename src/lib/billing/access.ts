// 利用可否の判定（純粋関数）。料金モデル: 登録日から30日間は無料（カード不要）→ 以降はサブスク（trialing/active）がなければ閲覧のみ。

export const INITIAL_FREE_DAYS = 30;
const DAY_MS = 86_400_000;

export type AccessLevel = "full" | "readonly";
export type AccessReason = "subscription" | "initial_free" | "expired";

export interface SubscriptionState {
  status: string | null;
  currentPeriodEnd: string | null;
}

export interface AccessResult {
  level: AccessLevel;
  reason: AccessReason;
  /** 初回無料期間の残り日数（0以上。終了後は 0） */
  freeDaysLeft: number;
}

export const FULL_STATUSES: readonly string[] = ["trialing", "active"];

/** 初回無料期間の終了時刻（事業所作成から30日。この時刻ちょうどまでは無料期間内） */
export function freeEnd(businessCreatedAt: string | Date): number {
  return new Date(businessCreatedAt).getTime() + INITIAL_FREE_DAYS * DAY_MS;
}

export function inInitialFree(businessCreatedAt: string | Date, now: Date): boolean {
  return now.getTime() <= freeEnd(businessCreatedAt);
}

export function freeDaysLeft(businessCreatedAt: string | Date, now: Date): number {
  return Math.max(0, Math.ceil((freeEnd(businessCreatedAt) - now.getTime()) / DAY_MS));
}

export function accessLevel(args: {
  businessCreatedAt: string | Date;
  subscription: SubscriptionState | null;
  now: Date;
}): AccessResult {
  const left = freeDaysLeft(args.businessCreatedAt, args.now);
  const status = args.subscription?.status ?? null;
  if (status && FULL_STATUSES.includes(status)) return { level: "full", reason: "subscription", freeDaysLeft: left };
  // 解約（cancel_at_period_end）済みでも status は期間末まで active のままなので、上の判定で次の課金日前日まで利用できる
  if (inInitialFree(args.businessCreatedAt, args.now)) return { level: "full", reason: "initial_free", freeDaysLeft: left };
  return { level: "readonly", reason: "expired", freeDaysLeft: 0 };
}

/**
 * Checkout に付けるトライアル日数。
 * - 初回無料期間中: 残り日数（無料期間の終了日に初回課金が来るようにする。「登録日から30日間は無料」の約束どおり、期間中にカードを登録しても即時課金しない）。
 * - 無料期間の終了後: 0（登録した日に初回課金。特商法表記の支払時期と一致）。
 */
export function checkoutTrialDays(businessCreatedAt: string | Date, now: Date): number {
  if (!inInitialFree(businessCreatedAt, now)) return 0;
  return Math.max(1, Math.ceil((freeEnd(businessCreatedAt) - now.getTime()) / DAY_MS));
}

export const READONLY_MESSAGE =
  "無料期間が終了しました。設定の「料金・お支払い」からプランを開始すると、再び記録できるようになります（閲覧と出力は引き続き可能です）。";

export class ReadOnlyError extends Error {
  constructor() {
    super(READONLY_MESSAGE);
    this.name = "ReadOnlyError";
  }
}
