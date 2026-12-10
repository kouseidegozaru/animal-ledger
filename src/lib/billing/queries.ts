import type { SupabaseClient } from "@supabase/supabase-js";

export interface SubscriptionRow {
  business_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  status: string | null;
  trial_end: string | null;
  current_period_end: string | null;
}

/** RLS により事業所メンバーのみ読める。テーブル未作成（マイグレーション未適用）でも落とさず null */
export async function loadSubscription(supabase: SupabaseClient, businessId: string): Promise<SubscriptionRow | null> {
  const { data } = await supabase
    .from("subscriptions")
    .select("business_id,stripe_customer_id,stripe_subscription_id,status,trial_end,current_period_end")
    .eq("business_id", businessId)
    .maybeSingle();
  return (data as SubscriptionRow | null) ?? null;
}
