export interface SubscriptionRow {
  business_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  status: string | null;
  trial_end: string | null;
  current_period_end: string | null;
}
