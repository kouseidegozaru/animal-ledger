-- 0004: Stripe サブスクリプション状態。書き込みは Webhook（service role）のみ。
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  status text, -- Stripe の生の status（trialing / active / past_due / canceled / incomplete / unpaid など）
  trial_end timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

alter table public.subscriptions enable row level security;
-- メンバー（owner / staff）は状態を閲覧できる。INSERT/UPDATE/DELETE のポリシーは作らない（service role は RLS をバイパス）
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (public.has_business_access(business_id));
