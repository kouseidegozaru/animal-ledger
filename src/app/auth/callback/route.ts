import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// 確認メールのリンクから戻ってきたとき、コードをセッションに交換する
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const origin = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    const next = request.nextUrl.searchParams.get("next");
    const dest = next && /^\/invite\/[0-9a-fA-F-]{36}$/.test(next) ? next : "/settings?setup=1";
    if (!error) return NextResponse.redirect(new URL(dest, origin));
  }
  return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent("確認リンクが無効か、有効期限が切れています。もう一度ログインしてください"), origin));
}
