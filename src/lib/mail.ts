// 認証メール（確認・パスワード再設定）の送信。APP_BACKEND=planetscale のときだけ使う（旧系は Supabase が送る）。
// 送信経路は Resend の HTTP API（計画書 §3.4）。必要な環境変数: RESEND_API_KEY（secret）、MAIL_FROM（例: どうぶつ台帳 <no-reply@…>）。
// ローカル開発では MAIL_DEV_LOG=1 でコンソールに出すだけにできる（本番では使わない）。

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}
export type Mailer = (m: MailMessage) => Promise<void>;

export function resendMailer(env: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch): Mailer {
  return async (m) => {
    if (env.MAIL_DEV_LOG === "1" && !env.RESEND_API_KEY) {
      console.info(`[mail:dev] to=${m.to} subject=${m.subject}\n${m.text}`);
      return;
    }
    const key = env.RESEND_API_KEY;
    const from = env.MAIL_FROM;
    if (!key || !from) throw new Error("メール送信が設定されていません（RESEND_API_KEY / MAIL_FROM）");
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, reply_to: "animalledger@gmail.com" }),
    });
    if (!res.ok) throw new Error(`メールを送信できませんでした（${res.status}）`);
  };
}

export function verificationMail(to: string, url: string): MailMessage {
  return {
    to,
    subject: "【どうぶつ台帳】メールアドレスの確認",
    text: [
      "どうぶつ台帳へのご登録ありがとうございます。",
      "下のリンクを開いて、メールアドレスの確認を完了してください（有効期限: 24時間）。",
      "",
      url,
      "",
      "このメールに心当たりがない場合は、破棄してください。",
    ].join("\n"),
  };
}

export function resetPasswordMail(to: string, url: string): MailMessage {
  return {
    to,
    subject: "【どうぶつ台帳】パスワードの再設定",
    text: [
      "パスワード再設定のご依頼を受け付けました。",
      "下のリンクを開いて、新しいパスワードを設定してください（有効期限: 1時間）。",
      "",
      url,
      "",
      "ご依頼に心当たりがない場合は、このメールを破棄してください。パスワードは変更されません。",
    ].join("\n"),
  };
}
