"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/ledger/context";
import { getStripe, stripeEnv } from "@/lib/billing/stripe";
import { shouldGrantCheckoutTrial, INITIAL_FREE_DAYS } from "@/lib/billing/access";

const BACK = "/settings/billing";
const fail = (msg: string): never => redirect(`${BACK}?error=${encodeURIComponent(msg)}`);

async function origin(): Promise<string> {
  const h = await headers();
  return process.env.NEXT_PUBLIC_SITE_URL || h.get("origin") || `https://${h.get("host")}`;
}

/** プランを開始する: Stripe Checkout へ（owner のみ） */
export async function startCheckout() {
  const ctx = await requireOwner("members:manage", BACK);
  const stripe = getStripe();
  const env = stripeEnv();
  if (!stripe || !env) return fail("現在準備中です");
  const { business, subscription, user } = ctx;
  if (subscription?.status === "active" || subscription?.status === "trialing") return fail("すでにプランが有効です");

  const base = await origin();
  const trial = shouldGrantCheckoutTrial(business.created_at, new Date());
  let url: string | null = null;
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: env.priceId, quantity: 1 }],
      success_url: `${base}${BACK}?checkout=success`,
      cancel_url: `${base}${BACK}`,
      client_reference_id: business.id,
      metadata: { business_id: business.id },
      subscription_data: {
        metadata: { business_id: business.id },
        // 事業所作成から30日を過ぎている場合のみトライアルを付ける（二重の無料期間を防ぐ）
        ...(trial ? { trial_period_days: INITIAL_FREE_DAYS } : {}),
      },
      ...(subscription?.stripe_customer_id
        ? { customer: subscription.stripe_customer_id }
        : { customer_creation: "always" as const, customer_email: user.email ?? undefined }),
    });
    url = session.url;
  } catch {
    return fail("決済ページを開けませんでした。しばらくしてからもう一度お試しください");
  }
  if (!url) return fail("決済ページを開けませんでした。しばらくしてからもう一度お試しください");
  redirect(url);
}

/** お支払い方法の変更・解約: Stripe Customer Portal へ（owner のみ） */
export async function openPortal() {
  const ctx = await requireOwner("members:manage", BACK);
  const stripe = getStripe();
  if (!stripe) return fail("現在準備中です");
  const customer = ctx.subscription?.stripe_customer_id;
  if (!customer) return fail("契約情報が見つかりません");
  let url: string | null = null;
  try {
    const session = await stripe.billingPortal.sessions.create({ customer, return_url: `${await origin()}${BACK}` });
    url = session.url;
  } catch {
    return fail("管理ページを開けませんでした。しばらくしてからもう一度お試しください");
  }
  redirect(url);
}
