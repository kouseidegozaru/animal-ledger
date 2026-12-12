"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requestPasswordReset, resetPassword, signInWithPassword, signUpWithPassword } from "@/lib/auth/server";
import { isPlanetScale } from "@/lib/backend";
import { MAX_PASSWORD_LENGTH } from "@/lib/auth/password";
import { blockWritesInMaintenance } from "@/lib/maintenance";

// Better Auth 1.7 は確認・再設定メールの送信エラーを内部で握りつぶす（ログに出すだけ）ため、
// 新バックエンドの案内は「送信しました」と言い切らず、届かない場合の手順を添える（S4 リハーサル §8.4-1）
const NOT_ARRIVED = "数分たっても届かない場合は、迷惑メールフォルダをご確認ください";

function field(fd: FormData, k: string) {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
}

/** ログイン後の戻り先。サイト内の /invite/<token> のみ許可（オープンリダイレクト対策） */
function safeNext(fd: FormData): string | null {
  const v = fd.get("next");
  return typeof v === "string" && /^\/invite\/[0-9a-fA-F-]{36}$/.test(v) ? v : null;
}
function withNext(path: string, next: string | null, extra: string) {
  return `${path}?${extra}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
}

export async function login(fd: FormData) {
  const next = safeNext(fd);
  const email = field(fd, "email");
  const password = typeof fd.get("password") === "string" ? (fd.get("password") as string) : "";
  if (!email || !password) redirect(withNext("/login", next, "error=" + encodeURIComponent("メールアドレスとパスワードを入力してください")));
  const r = await signInWithPassword(email, password);
  if (!r.ok) {
    if (r.reason === "unverified") {
      redirect(withNext("/login", next, "info=" + encodeURIComponent(`メールアドレスの確認が済んでいません。確認メールをお送りしますので、メール内のリンクを開いてからログインしてください。${NOT_ARRIVED}。それでも届かない場合は、時間をおいてもう一度ログインすると再送します`)));
    }
    if (r.reason === "rate_limited") {
      redirect(withNext("/login", next, "error=" + encodeURIComponent("ログインの試行が続いたため、一時的に制限しています。しばらく待ってからお試しください")));
    }
    redirect(withNext("/login", next, "error=" + encodeURIComponent("ログインできませんでした。メールアドレスとパスワードをご確認ください")));
  }
  redirect(next ?? "/dashboard");
}

export async function signup(fd: FormData) {
  const next = safeNext(fd);
  blockWritesInMaintenance(next ? `/signup?next=${encodeURIComponent(next)}` : "/signup");
  const email = field(fd, "email");
  const password = typeof fd.get("password") === "string" ? (fd.get("password") as string) : "";
  if (!email || password.length < 8) redirect(withNext("/signup", next, "error=" + encodeURIComponent("メールアドレスと8文字以上のパスワードを入力してください")));
  if (fd.get("agree") !== "on") redirect(withNext("/signup", next, "error=" + encodeURIComponent("利用規約とプライバシーポリシーへの同意にチェックを入れてください")));
  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || h.get("origin") || `https://${h.get("host")}`;
  const r = await signUpWithPassword(email, password, origin, next ?? "/settings?setup=1");
  if (!r.ok) redirect(withNext("/signup", next, "error=" + encodeURIComponent("登録できませんでした：" + r.message)));
  if (r.signedIn) redirect(next ?? "/settings?setup=1"); // メール確認が不要な設定ならそのままログイン済み
  const sent = isPlanetScale()
    ? `確認メールをお送りします。メール内のリンクを開いてからログインしてください。${NOT_ARRIVED}。それでも届かない場合は、登録したメールアドレスとパスワードでログインすると再送します`
    : "確認メールを送信しました。メール内のリンクを開いてからログインしてください"; // 旧（Supabase）は送信失敗をエラーで返すため従来どおり
  redirect(withNext("/login", next, "info=" + encodeURIComponent(sent)));
}

// ---------------------------------------------------------------- パスワード再設定（新バックエンドのみ。旧系は画面を出さない）

export async function forgotPassword(fd: FormData) {
  if (!isPlanetScale()) redirect("/login");
  blockWritesInMaintenance("/forgot-password");
  const email = field(fd, "email");
  if (!email) redirect("/forgot-password?error=" + encodeURIComponent("メールアドレスを入力してください"));
  const r = await requestPasswordReset(email);
  if (r.rateLimited) redirect("/forgot-password?error=" + encodeURIComponent("短時間に操作が集中しています。しばらく待ってからお試しください"));
  // 登録の有無は伝えない（アカウントの列挙対策）
  redirect("/login?info=" + encodeURIComponent(`ご登録のメールアドレスであれば、パスワード再設定のメールをお送りします。メール内のリンクから新しいパスワードを設定してください。${NOT_ARRIVED}`));
}

export async function resetPasswordAction(fd: FormData) {
  if (!isPlanetScale()) redirect("/login");
  blockWritesInMaintenance("/login");
  const token = field(fd, "token");
  const password = typeof fd.get("password") === "string" ? (fd.get("password") as string) : "";
  const back = (m: string) => `/reset-password?token=${encodeURIComponent(token)}&error=${encodeURIComponent(m)}`;
  if (!token) redirect("/forgot-password?error=" + encodeURIComponent("再設定のリンクが正しくありません。もう一度お手続きください"));
  if (password.length < 8 || password.length > MAX_PASSWORD_LENGTH) redirect(back(`パスワードは8〜${MAX_PASSWORD_LENGTH}文字で入力してください`));
  if (password !== fd.get("password_confirm")) redirect(back("確認用のパスワードが一致しません"));
  const r = await resetPassword(token, password);
  if (!r.ok) redirect("/forgot-password?error=" + encodeURIComponent("再設定のリンクが無効か、有効期限が切れています。もう一度お手続きください"));
  redirect("/login?info=" + encodeURIComponent("パスワードを変更しました。新しいパスワードでログインしてください"));
}
