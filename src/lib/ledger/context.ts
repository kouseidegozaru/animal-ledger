import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "../supabase/server";
import { AuditAgent } from "../agents/audit";
import { supabaseAuditStore } from "./stores";
import type { BusinessRow } from "../types";

export interface LedgerContext {
  supabase: SupabaseClient;
  user: User;
  business: BusinessRow;
  audit: AuditAgent;
}

const getBase = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  const { data: business } = await supabase.from("businesses").select("*").eq("owner_id", data.user.id).maybeSingle();
  return { supabase, user: data.user, business: (business as BusinessRow | null) ?? null };
});

/** ログイン必須（事業所は未作成でも可。/settings 用） */
export async function requireUser() {
  return getBase();
}

/** ログイン + 事業所必須。事業所が無ければ設定画面へ誘導 */
export async function requireLedger(): Promise<LedgerContext> {
  const { supabase, user, business } = await getBase();
  if (!business) redirect("/settings?setup=1");
  return { supabase, user, business, audit: new AuditAgent(supabaseAuditStore(supabase)) };
}
