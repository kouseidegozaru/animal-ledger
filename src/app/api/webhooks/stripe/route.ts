import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { compactRow, rowFromCheckoutSession, rowFromSubscription, type SubscriptionRowInput } from "@/lib/billing/webhook";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!secret || !key) return NextResponse.json({ error: "webhook not configured" }, { status: 503 });
  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "missing signature" }, { status: 400 });

  const raw = await req.text(); // 署名検証には生のボディが必要
  let event: Stripe.Event;
  try {
    event = new Stripe(key).webhooks.constructEvent(raw, sig, secret);
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  let row: SubscriptionRowInput | null = null;
  switch (event.type) {
    case "checkout.session.completed":
      row = rowFromCheckoutSession(event.data.object as unknown as Parameters<typeof rowFromCheckoutSession>[0]);
      break;
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      row = rowFromSubscription(event.data.object as unknown as Parameters<typeof rowFromSubscription>[0]);
      break;
    default:
      return NextResponse.json({ received: true, ignored: true });
  }
  if (!row) return NextResponse.json({ received: true, ignored: true }); // business_id が無いイベントは対象外（再送不要）

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "service role not configured" }, { status: 503 });
  const { error } = await admin.from("subscriptions").upsert(compactRow(row), { onConflict: "business_id" });
  if (error) return NextResponse.json({ error: "db error" }, { status: 500 }); // 500 なら Stripe が再送する
  return NextResponse.json({ received: true });
}
