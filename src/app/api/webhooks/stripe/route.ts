import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getSystemDb } from "@/lib/auth/server";
import { isMaintenanceReadOnly } from "@/lib/maintenance";
import { rowFromCheckoutSession, rowFromSubscription, type SubscriptionRowInput } from "@/lib/billing/webhook";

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

  // メンテナンス（読み取り専用）中は保存せず 503 を返し、Stripe の自動再送（最大3日間）で解除後に受け取る。
  // 2xx を返すと再送されず取りこぼすため。署名検証は先に行う（無署名・不正署名は従来どおり 400）
  if (isMaintenanceReadOnly()) return NextResponse.json({ error: "maintenance" }, { status: 503, headers: { "retry-after": "600" } });
  const db = await getSystemDb().catch(() => null);
  if (!db) return NextResponse.json({ error: "service role not configured" }, { status: 503 });
  try {
    await db.upsertSubscription(row);
  } catch {
    return NextResponse.json({ error: "db error" }, { status: 500 }); // 500 なら Stripe が再送する
  }
  return NextResponse.json({ received: true });
}
