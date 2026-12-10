"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function field(fd: FormData, k: string) {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
}

export async function login(fd: FormData) {
  const email = field(fd, "email");
  const password = typeof fd.get("password") === "string" ? (fd.get("password") as string) : "";
  if (!email || !password) redirect("/login?error=" + encodeURIComponent("メールアドレスとパスワードを入力してください"));
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect("/login?error=" + encodeURIComponent("ログインできませんでした。メールアドレスとパスワードをご確認ください"));
  redirect("/dashboard");
}

export async function signup(fd: FormData) {
  const email = field(fd, "email");
  const password = typeof fd.get("password") === "string" ? (fd.get("password") as string) : "";
  if (!email || password.length < 8) redirect("/signup?error=" + encodeURIComponent("メールアドレスと8文字以上のパスワードを入力してください"));
  if (fd.get("agree") !== "on") redirect("/signup?error=" + encodeURIComponent("利用規約とプライバシーポリシーへの同意が必要です"));
  const supabase = await createClient();
  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || h.get("origin") || `https://${h.get("host")}`;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) redirect("/signup?error=" + encodeURIComponent("登録できませんでした: " + error.message));
  if (data.session) redirect("/settings?setup=1"); // メール確認が不要な設定ならそのままログイン済み
  redirect("/login?info=" + encodeURIComponent("確認メールを送信しました。メール内のリンクを開いてからログインしてください"));
}
