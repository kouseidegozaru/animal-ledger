import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isPlanetScale } from "@/lib/backend";

// 確認メールのリンクから戻ってきたとき、コードをセッションに交換する（旧: Supabase Auth）
export async function GET(request: NextRequest) {
  const origin = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
  if (isPlanetScale()) {
    // 切替前に Supabase から送られた確認リンクは無効。ログインを試みると確認メールが再送される（Better Auth の sendOnSignIn）
    const next = request.nextUrl.searchParams.get("next");
    const keep = next && /^\/invite\/[0-9a-fA-F-]{36}$/.test(next) ? `&next=${encodeURIComponent(next)}` : "";
    return NextResponse.redirect(new URL("/login?info=" + encodeURIComponent("システム更新のため、この確認リンクは使えなくなりました。メールアドレスとパスワードでログインすると、新しい確認メールをお送りします") + keep, origin));
  }
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    const next = request.nextUrl.searchParams.get("next");
    const dest = next && /^\/invite\/[0-9a-fA-F-]{36}$/.test(next) ? next : "/settings?setup=1";
    if (!error) return NextResponse.redirect(new URL(dest, origin));
  }
  return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent("確認リンクが無効か、有効期限が切れています。もう一度ログインしてください"), origin));
}
