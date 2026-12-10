import type { Metadata } from "next";
import { requireLedger } from "@/lib/ledger/context";
import { can } from "@/lib/permissions";
import { stripeEnv } from "@/lib/billing/stripe";
import { PageHeader } from "@/components/ui";
import { PRICE_LABEL } from "@/lib/site";
import { openPortal, startCheckout } from "./actions";

export const metadata: Metadata = { title: "料金・お支払い" };

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "—");

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string; error?: string }> }) {
  const ctx = await requireLedger();
  const sp = await searchParams;
  const { access, subscription: sub } = ctx;
  const isOwner = can(ctx.role, "members:manage");
  const configured = !!stripeEnv();
  const active = sub?.status === "active" || sub?.status === "trialing";

  let label: string;
  let detail: string;
  if (access.reason === "subscription") {
    label = sub?.status === "trialing" ? "トライアル中" : "契約中";
    detail = sub?.status === "trialing"
      ? `トライアルは ${day(sub.trial_end)} までです。その後は自動で課金が始まります（${PRICE_LABEL}）。`
      : `次回の更新日: ${day(sub?.current_period_end ?? null)}。解約しても、次の課金日の前日まではご利用いただけます。`;
  } else if (access.reason === "initial_free") {
    label = `無料期間中（残り${access.freeDaysLeft}日）`;
    detail = "この期間は、カードを登録しなくてもすべての機能をご利用いただけます。無料期間が終わるまで課金されません。";
  } else {
    label = "閲覧のみ";
    detail = "無料期間が終了しました。プランを開始すると、また記録できるようになります（閲覧・CSV出力・印刷は引き続きできます）。";
  }

  return (
    <>
      <PageHeader title="料金・お支払い" desc={`${PRICE_LABEL}。登録日から30日間は無料です。`} />
      {sp.checkout === "success" && <div className="notice ok">お手続きありがとうございます。反映までに数十秒かかることがあります。表示が変わらないときは、ページを再読み込みしてください。</div>}
      {sp.error && <div className="notice danger">{sp.error}</div>}
      <div className={`card ${access.level === "readonly" ? "warn" : "ok"}`}>
        <h2>現在の状態</h2>
        <div className="big">{label}</div>
        <p className="muted">{detail}</p>
      </div>
      <div className="card stack">
        {!configured ? (
          <p>ただいま準備中です。</p>
        ) : !isOwner ? (
          <p className="muted">プランの開始・変更・解約ができるのは、責任者（owner）だけです。</p>
        ) : active ? (
          <form action={openPortal}>
            <button className="btn" type="submit">お支払い方法の変更・解約（Stripeのページへ）</button>
            <p className="muted">解約はいつでもできます。解約後も次の課金日の前日までご利用いただけます。</p>
          </form>
        ) : sub?.stripe_customer_id ? (
          <>
            <form action={startCheckout}>
              <button className="btn" type="submit">プランを開始する</button>
            </form>
            <form action={openPortal}>
              <button className="btn secondary" type="submit">お支払い方法の確認（Stripeのページへ）</button>
            </form>
          </>
        ) : (
          <form action={startCheckout}>
            <button className="btn" type="submit">プランを開始する</button>
            <p className="muted">
              {access.freeDaysLeft > 0
                ? "初回の無料期間中は、カードを登録しなくても全機能をご利用いただけます。今プランを開始しても、初回のお支払いは無料期間の終了日（登録日から30日後）です。それまでは課金されません。"
                : "プランを開始すると、その日から月額980円（税込）の課金が始まります（1か月ごとの自動更新）。"}
            </p>
          </form>
        )}
      </div>
    </>
  );
}
