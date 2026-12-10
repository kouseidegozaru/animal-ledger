// エージェントのストア・ポートの Supabase 実装（RLS が効くユーザーセッションのクライアントを渡す）
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuditEntry, AuditStore } from "../agents/audit";
import type { ReportStore } from "../agents/report";

export function supabaseAuditStore(supabase: SupabaseClient): AuditStore {
  return {
    async latestHash(businessId) {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("entry_hash")
        .eq("business_id", businessId)
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`監査ログを読み取れませんでした：${error.message}`);
      return data?.entry_hash ?? null;
    },
    async append(entry: AuditEntry) {
      const { error } = await supabase.from("audit_logs").insert(entry);
      if (error?.code === "23505") return { conflict: true }; // (business_id, prev_hash) の一意制約違反
      if (error) throw new Error(`監査ログに追記できませんでした：${error.message}`);
      return { conflict: false };
    },
  };
}

/** 'submitted' への遷移は DB 関数 submit_report_confirmed のみ（RLS で直接 UPDATE はできない） */
export function supabaseReportStore(supabase: SupabaseClient): ReportStore {
  return {
    async submitConfirmed({ businessId, fiscalYear, summary, digest }) {
      const { error } = await supabase.rpc("submit_report_confirmed", {
        p_business_id: businessId,
        p_fiscal_year: fiscalYear,
        p_summary: summary,
        p_digest: digest,
      });
      if (error) throw new Error(`定期報告を提出済みにできませんでした：${error.message}`);
    },
  };
}
