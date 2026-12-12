// Supabase 実装（APP_BACKEND=supabase、既定）。移行前の画面・Server Action が直接書いていたクエリをそのまま移したもの。
// 認可は RLS（ユーザーセッションのクライアント）が担う。business_id の一致条件も従来どおり付ける。
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAuditStore, supabaseReportStore } from "../ledger/stores";
import type { BreedingRow, BusinessRow, ReportSubmissionRow } from "../types";
import type { ReportSummary } from "../agents/report";
import { resolveRole, type Role } from "../permissions";
import { loadSubscription, type SubscriptionRow } from "../billing/queries";
import { compactRow, type SubscriptionRowInput } from "../billing/webhook";
import type {
  AccountDb, AppUser, BusinessInput, InviteRow, LedgerTable, ListSpec, ListTable, MemberRow, ScopedDb, SystemDb,
} from "./types";

export class SupabaseScopedDb implements ScopedDb {
  readonly businessId: string;
  readonly audit;
  private readonly supabase: SupabaseClient;
  private readonly userId: string;

  constructor(supabase: SupabaseClient, userId: string, businessId: string) {
    this.supabase = supabase;
    this.userId = userId;
    this.businessId = businessId;
    this.audit = supabaseAuditStore(supabase);
  }

  async list<T>(table: ListTable, spec: ListSpec = {}): Promise<T[]> {
    let query = this.supabase.from(table).select(spec.columns?.length ? spec.columns.join(",") : "*").eq("business_id", this.businessId);
    for (const f of spec.where ?? []) {
      if (f.op === "eq") query = query.eq(f.col, f.value);
      else if (f.op === "gt") query = query.gt(f.col, f.value);
      else if (f.op === "gte") query = query.gte(f.col, f.value);
      else query = query.lte(f.col, f.value);
    }
    for (const o of spec.order ?? []) {
      query = query.order(o.col, o.nullsFirst === undefined ? { ascending: o.ascending } : { ascending: o.ascending, nullsFirst: o.nullsFirst });
    }
    if (spec.limit !== undefined) query = query.limit(spec.limit);
    const { data } = await query;
    return (data ?? []) as T[];
  }

  async get<T>(table: LedgerTable, id: string): Promise<T | null> {
    const { data } = await this.supabase.from(table).select("*").eq("id", id).eq("business_id", this.businessId).maybeSingle();
    return (data as T | null) ?? null;
  }

  async countDrafts(table: LedgerTable): Promise<number> {
    const { count } = await this.supabase.from(table).select("id", { count: "exact", head: true }).eq("business_id", this.businessId).eq("status", "draft");
    return count ?? 0;
  }

  async insertRecord(table: LedgerTable, row: Record<string, unknown>): Promise<string> {
    const { data, error } = await this.supabase.from(table).insert({ ...row, business_id: this.businessId }).select("id").single();
    if (error || !data) throw new Error(`保存できませんでした：${error?.message ?? "不明なエラー"}`);
    return data.id as string;
  }

  async updateRecord(table: LedgerTable, id: string, row: Record<string, unknown>): Promise<void> {
    const { error } = await this.supabase.from(table).update(row).eq("id", id).eq("business_id", this.businessId);
    if (error) throw new Error(`保存できませんでした：${error.message}`);
  }

  async breedingInPeriod(from: string, to: string): Promise<BreedingRow[]> {
    const { data } = await this.supabase.from("breeding_records").select("*").eq("business_id", this.businessId)
      .or(`and(mating_date.gte.${from},mating_date.lte.${to}),and(birth_date.gte.${from},birth_date.lte.${to})`).order("mating_date");
    return (data ?? []) as BreedingRow[];
  }

  async getSubmission(fiscalYear: number): Promise<ReportSubmissionRow | null> {
    const { data } = await this.supabase.from("report_submissions").select("*").eq("business_id", this.businessId).eq("fiscal_year", fiscalYear).maybeSingle();
    return (data as ReportSubmissionRow | null) ?? null;
  }

  async submitReport(args: { fiscalYear: number; summary: unknown; digest: string }): Promise<void> {
    await supabaseReportStore(this.supabase).submitConfirmed({
      businessId: this.businessId, fiscalYear: args.fiscalYear, summary: args.summary as ReportSummary, digest: args.digest,
    });
  }

  loadSubscription(): Promise<SubscriptionRow | null> {
    return loadSubscription(this.supabase, this.businessId);
  }

  async updateBusiness(data: BusinessInput): Promise<void> {
    const { error } = await this.supabase.from("businesses").update(data).eq("id", this.businessId);
    if (error) throw new Error(error.message);
  }

  async listMembers(): Promise<MemberRow[]> {
    const { data } = await this.supabase.from("business_members").select("id,user_id,role,invited_email,created_at").eq("business_id", this.businessId).order("created_at");
    return (data ?? []) as MemberRow[];
  }

  async listPendingInvites(nowIso: string): Promise<InviteRow[]> {
    const { data } = await this.supabase.from("business_invites").select("id,email,role,token,expires_at").eq("business_id", this.businessId)
      .eq("status", "pending").gt("expires_at", nowIso).order("created_at");
    return (data ?? []) as InviteRow[];
  }

  async createInvite(args: { email: string; role: Role }): Promise<string> {
    const { data, error } = await this.supabase
      .from("business_invites")
      .insert({ business_id: this.businessId, email: args.email, role: args.role, created_by: this.userId })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "");
    return data.id as string;
  }

  async revokeInvite(id: string): Promise<void> {
    const { error } = await this.supabase
      .from("business_invites")
      .update({ status: "revoked" })
      .eq("id", id).eq("business_id", this.businessId).eq("status", "pending");
    if (error) throw new Error(error.message);
  }

  async getMember(id: string): Promise<Pick<MemberRow, "user_id" | "role"> | null> {
    const { data } = await this.supabase.from("business_members").select("user_id,role").eq("id", id).eq("business_id", this.businessId).maybeSingle();
    return (data as Pick<MemberRow, "user_id" | "role"> | null) ?? null;
  }

  async deleteMember(id: string): Promise<void> {
    const { error } = await this.supabase.from("business_members").delete().eq("id", id).eq("business_id", this.businessId);
    if (error) throw new Error(error.message);
  }
}

export class SupabaseAccountDb implements AccountDb {
  readonly user: AppUser;
  private readonly supabase: SupabaseClient;

  constructor(supabase: SupabaseClient, user: AppUser) {
    this.supabase = supabase;
    this.user = user;
  }

  scope(businessId: string): ScopedDb {
    return new SupabaseScopedDb(this.supabase, this.user.id, businessId);
  }

  async resolveBusiness(): Promise<{ business: BusinessRow | null; role: Role | null }> {
    // RLS によりアクセスできる事業所のみ返る。自分が登録 owner の事業所を優先し、無ければ参加先の事業所
    const { data: list } = await this.supabase.from("businesses").select("*").order("created_at");
    const rows = (list as BusinessRow[] | null) ?? [];
    const business = rows.find((b) => b.owner_id === this.user.id) ?? rows[0] ?? null;
    let role: Role | null = null;
    if (business) {
      const { data: m } = await this.supabase
        .from("business_members")
        .select("role")
        .eq("business_id", business.id)
        .eq("user_id", this.user.id)
        .maybeSingle();
      role = resolveRole({ userId: this.user.id, ownerId: business.owner_id, memberRole: m?.role });
    }
    return { business, role };
  }

  async createBusiness(data: BusinessInput): Promise<string> {
    const { data: row, error } = await this.supabase.from("businesses").insert({ ...data, owner_id: this.user.id }).select("id").single();
    if (error || !row) throw new Error(error?.message ?? "");
    return row.id as string;
  }

  async acceptInvite(token: string): Promise<{ businessId: string } | { error: string }> {
    const { data, error } = await this.supabase.rpc("accept_business_invite", { p_token: token });
    if (error || !data) return { error: error?.message ?? "参加できませんでした。時間をおいてもう一度お試しください" };
    return { businessId: data as string };
  }
}

/** service role クライアント（RLS をバイパス）での Webhook 書き込み */
export class SupabaseSystemDb implements SystemDb {
  private readonly admin: SupabaseClient;
  constructor(admin: SupabaseClient) {
    this.admin = admin;
  }
  async upsertSubscription(row: SubscriptionRowInput): Promise<void> {
    const { error } = await this.admin.from("subscriptions").upsert(compactRow(row), { onConflict: "business_id" });
    if (error) throw new Error(error.message);
  }
}
