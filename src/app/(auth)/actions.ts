"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect(withNext("/login", next, "error=" + encodeURIComponent("ログインできませんでした。メールアドレスとパスワードをご確認ください")));
  redirect(next ?? "/dashboard");
}

export async function signup(fd: FormData) {
  const next = safeNext(fd);
  const email = field(fd, "email");
  const password = typeof fd.get("password") === "string" ? (fd.get("password") as string) : "";
  if (!email || password.length < 8) redirect(withNext("/signup", next, "error=" + encodeURIComponent("メールアドレスと8文字以上のパスワードを入力してください")));
  if (fd.get("agree") !== "on") redirect(withNext("/signup", next, "error=" + encodeURIComponent("利用規約とプライバシーポリシーへの同意にチェックを入れてください")));
  const supabase = await createClient();
  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || h.get("origin") || `https://${h.get("host")}`;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}` },
  });
  if (error) redirect(withNext("/signup", next, "error=" + encodeURIComponent("登録できませんでした：" + error.message)));
  if (data.session) redirect(next ?? "/settings?setup=1"); // メール確認が不要な設定ならそのままログイン済み
  redirect(withNext("/login", next, "info=" + encodeURIComponent("確認メールを送信しました。メール内のリンクを開いてからログインしてください")));
}
