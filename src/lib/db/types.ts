// データアクセスの境界。旧（Supabase: PostgREST + RLS）と新（PlanetScale: SQL + アプリ層の認可）の2実装がある。
//  - src/lib/db/supabase.ts … 移行前と同じクエリ（RLS が認可を担う）
//  - src/lib/db/pg.ts       … すべての SQL に「事業所 ID の一致」と「呼び出しユーザーがその事業所のメンバーか（owner 操作は owner か）」
//                             の述語を付ける。RLS のポリシーと同じ規則をアプリ層で実装したもの
// 画面・Server Action はこのインターフェースだけを使い、どちらの実装かを意識しない。
import type { AuditStore } from "../agents/audit";
import type { BusinessRow, BreedingRow, ReportSubmissionRow } from "../types";
import type { Role } from "../permissions";
import type { SubscriptionRow } from "../billing/queries";
import type { SubscriptionRowInput } from "../billing/webhook";

export interface AppUser {
  id: string;
  email: string | null;
}

export type LedgerTable = "animals" | "care_records" | "daily_logs" | "breeding_records";
/** 事業所スコープで一覧取得できるテーブル */
export type ListTable = LedgerTable | "audit_logs";

export type FilterOp = "eq" | "gt" | "gte" | "lte";
export interface Filter {
  col: string;
  op: FilterOp;
  value: string | number | boolean;
}
export interface Order {
  col: string;
  ascending: boolean;
  nullsFirst?: boolean;
}
export interface ListSpec {
  /** 省略時は全列 */
  columns?: string[];
  where?: Filter[];
  order?: Order[];
  limit?: number;
}

export interface MemberRow {
  id: string;
  user_id: string;
  role: Role;
  invited_email: string | null;
  created_at: string;
}
export interface InviteRow {
  id: string;
  email: string;
  role: Role;
  token: string;
  expires_at: string;
}

/** 事業所設定の入力（intakeBusiness の出力。name は検証で必須を確認済み） */
export type BusinessInput = Omit<Pick<BusinessRow, "name" | "registration_number" | "prefecture" | "business_types" | "handler_name">, "name"> & {
  name: string | null;
};

/** 1つの事業所に限定したデータアクセス。どのメソッドも他の事業所の行を返さず、変更もしない */
export interface ScopedDb {
  readonly businessId: string;
  list<T>(table: ListTable, spec?: ListSpec): Promise<T[]>;
  get<T>(table: LedgerTable, id: string): Promise<T | null>;
  countDrafts(table: LedgerTable): Promise<number>;
  /** 新規作成して id を返す */
  insertRecord(table: LedgerTable, row: Record<string, unknown>): Promise<string>;
  updateRecord(table: LedgerTable, id: string, row: Record<string, unknown>): Promise<void>;
  /** 立入出力: 交配日または出産日が期間内の繁殖記録 */
  breedingInPeriod(from: string, to: string): Promise<BreedingRow[]>;
  getSubmission(fiscalYear: number): Promise<ReportSubmissionRow | null>;
  /** 'submitted' への遷移（owner のみ）。旧: DB 関数 submit_report_confirmed */
  submitReport(args: { fiscalYear: number; summary: unknown; digest: string }): Promise<void>;
  loadSubscription(): Promise<SubscriptionRow | null>;
  /** owner のみ */
  updateBusiness(data: BusinessInput): Promise<void>;
  listMembers(): Promise<MemberRow[]>;
  /** owner のみ（staff には空配列） */
  listPendingInvites(nowIso: string): Promise<InviteRow[]>;
  createInvite(args: { email: string; role: Role }): Promise<string>;
  revokeInvite(id: string): Promise<void>;
  getMember(id: string): Promise<Pick<MemberRow, "user_id" | "role"> | null>;
  deleteMember(id: string): Promise<void>;
  audit: AuditStore;
}

/** ログイン中ユーザーに紐づくデータアクセス（事業所を跨ぐもの） */
export interface AccountDb {
  readonly user: AppUser;
  /** 自分が登録 owner の事業所を優先し、無ければ参加先の事業所（作成日順の先頭） */
  resolveBusiness(): Promise<{ business: BusinessRow | null; role: Role | null }>;
  /** 事業所の新規作成（owner_id = 自分）。id を返す */
  createBusiness(data: BusinessInput): Promise<string>;
  /** 招待の受諾。成功なら参加先の事業所 ID、失敗なら利用者向けメッセージ */
  acceptInvite(token: string): Promise<{ businessId: string } | { error: string }>;
  scope(businessId: string): ScopedDb;
}

/** Webhook（署名検証済み）からだけ使う、ユーザーに依らない書き込み */
export interface SystemDb {
  upsertSubscription(row: SubscriptionRowInput): Promise<void>;
}
