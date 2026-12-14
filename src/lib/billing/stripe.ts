// Stripe クライアント（サーバ専用）。環境変数が無ければ null を返し、課金機能は「準備中」表示になる。
import Stripe from "stripe";

export function stripeEnv(): { secretKey: string; priceId: string } | null {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const priceId = process.env.STRIPE_PRICE_ID;
  return secretKey && priceId ? { secretKey, priceId } : null;
}

export function getStripe(): Stripe | null {
  const env = stripeEnv();
  // Workers では Stripe SDK 既定の Node http クライアントがハングするため、
  // fetch ベースのクライアントを明示する（MinHub の PR #133 と同じ問題）。
  return env
    ? new Stripe(env.secretKey, { httpClient: Stripe.createFetchHttpClient() })
    : null;
}
