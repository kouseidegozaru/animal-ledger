import { describe, expect, it } from "vitest";
import { resendMailer, resetPasswordMail, verificationMail } from "./mail";

describe("認証メールの送信（Resend）", () => {
  it("Resend の API に送る（鍵は Authorization ヘッダのみ、本文はテキスト）", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response("{}", { status: 200 }); }) as unknown as typeof fetch;
    await resendMailer({ RESEND_API_KEY: "re_test", MAIL_FROM: "どうぶつ台帳 <no-reply@example.test>" }, fake)(verificationMail("a@example.test", "https://x.test/api/auth/verify-email?token=t"));
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer re_test");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toMatchObject({ to: ["a@example.test"], from: "どうぶつ台帳 <no-reply@example.test>", reply_to: "animalledger@gmail.com" });
    expect(body.text).toContain("https://x.test/api/auth/verify-email?token=t");
    expect(JSON.stringify(body)).not.toContain("re_test");
  });
  it("未設定なら送らずにエラー（黙って捨てない）。送信失敗もエラー", async () => {
    await expect(resendMailer({})(resetPasswordMail("a@example.test", "https://x"))).rejects.toThrow(/設定されていません/);
    const fail = (async () => new Response("no", { status: 422 })) as unknown as typeof fetch;
    await expect(resendMailer({ RESEND_API_KEY: "k", MAIL_FROM: "f@x" }, fail)(resetPasswordMail("a@example.test", "https://x"))).rejects.toThrow(/422/);
  });
});
