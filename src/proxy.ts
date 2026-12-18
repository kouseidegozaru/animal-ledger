// 未ログイン時は（公開パス以外）/login へリダイレクトする（Next.js 16 では middleware が proxy に改名されている）。
// ここでは Better Auth のセッション Cookie の有無だけを見る（DB に問い合わせない）。
// 実際のセッション検証は各画面（requireUser / requireLedger）が行い、無効なら /login へ戻す。
import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// 未ログインでも見られるパス。"/" は完全一致のみ（前方一致にすると全ページが公開になる）
// "/api/webhooks" は外部サービスからの署名付きコールバック（Stripe Webhook）用。認証は各ハンドラの署名検証で行う
// "/api/version" は新ビルド検出（src/components/BuildWatcher.tsx）用。ビルド ID だけを返す
// "/api/auth" "/forgot-password" "/reset-password" は Better Auth の確認・再設定リンク用
const PUBLIC_PATHS = ["/login", "/signup", "/legal", "/invite", "/help", "/llms.txt", "/sitemap.xml", "/robots.txt", "/opengraph-image", "/api/webhooks", "/api/version", "/api/auth", "/forgot-password", "/reset-password"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = pathname === "/" || PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!isPublic && !getSessionCookie(request)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  // ログイン済みでの /login・/signup → /dashboard は各画面で（Cookie が古い場合のリダイレクトの往復を避けるため）
  return NextResponse.next({ request });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
