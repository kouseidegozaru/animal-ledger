"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { blockWritesInMaintenance } from "@/lib/maintenance";
import { requireOwner } from "@/lib/ledger/context";
import { getStripe, stripeEnv } from "@/lib/billing/stripe";
import { checkoutTrialDays } from "@/lib/billing/access";

const BACK = "/settings/billing";
const fail = (msg: string): never => redirect(`${BACK}?error=${encodeURIComponent(msg)}`);

async function origin(): Promise<string> {
  const h = await headers();
  return process.env.NEXT_PUBLIC_SITE_URL || h.get("origin") || `https://${h.get("host")}`;
}

/** プランを開始する: Stripe Checkout へ（owner のみ） */
export async function startCheckout() {
  blockWritesInMaintenance(BACK);
  const ctx = await requireOwner("members:manage", BACK);
  const stripe = getStripe();
  const env = stripeEnv();
  if (!stripe || !env) return fail("ただいま準備中です");
  const { business, subscription, user } = ctx;
  if (subscription?.status === "active" || subscription?.status === "trialing") return fail("すでにプランに加入しています");

  const base = await origin();
  const trialDays = checkoutTrialDays(business.created_at, new Date());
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
        // 無料期間中は残り日数をトライアルにして、初回課金が無料期間の終了日に来るようにする
        ...(trialDays > 0 ? { trial_period_days: trialDays } : {}),
      },
      ...(subscription?.stripe_customer_id
        ? { customer: subscription.stripe_customer_id }
        // subscription モードでは顧客は自動で作られるため customer_creation は使えない
        // （指定すると `customer_creation can only be used in payment mode` で失敗する）。
        : { customer_email: user.email ?? undefined }),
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
  blockWritesInMaintenance(BACK);
  const ctx = await requireOwner("members:manage", BACK);
  const stripe = getStripe();
  if (!stripe) return fail("ただいま準備中です");
  const customer = ctx.subscription?.stripe_customer_id;
  if (!customer) return fail("ご契約の情報が見つかりませんでした");
  let url: string | null = null;
  try {
    const session = await stripe.billingPortal.sessions.create({ customer, return_url: `${await origin()}${BACK}` });
    url = session.url;
  } catch {
    return fail("管理ページを開けませんでした。しばらくしてからもう一度お試しください");
  }
  redirect(url);
}
