// 未ログイン時は（公開パス以外）/login へリダイレクトし、Supabase のセッション cookie を更新する。
// （Next.js 16 では middleware が proxy に改名されている）
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "./lib/supabase/env";

// 未ログインでも見られるパス。"/" は完全一致のみ（前方一致にすると全ページが公開になる）
// "/api/webhooks" は外部サービスからの署名付きコールバック（Stripe Webhook）用。認証は各ハンドラの署名検証で行う
const PUBLIC_PATHS = ["/login", "/signup", "/auth", "/legal", "/invite", "/help", "/llms.txt", "/sitemap.xml", "/robots.txt", "/opengraph-image", "/api/webhooks"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = pathname === "/" || PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const env = supabaseEnv();

  let response = NextResponse.next({ request });
  let signedIn = false;

  if (env) {
    const supabase = createServerClient(env.url, env.anonKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    });
    try {
      const { data } = await supabase.auth.getUser();
      signedIn = !!data.user;
    } catch {
      signedIn = false; // 接続できない場合は未ログイン扱い（保守的）
    }
  }

  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (signedIn && (pathname === "/login" || pathname === "/signup")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
