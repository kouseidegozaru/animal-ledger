// Better Auth の HTTP エンドポイント（確認メールのリンク /api/auth/verify-email、再設定リンク /api/auth/reset-password/<token> など）。
// APP_BACKEND=supabase（旧）の間は存在しない扱い（404）にする。
import { NextResponse } from "next/server";
import { isPlanetScale } from "@/lib/backend";
import { getAuth } from "@/lib/auth/server";

async function handle(req: Request): Promise<Response> {
  if (!isPlanetScale()) return NextResponse.json({ error: "not found" }, { status: 404 });
  const auth = await getAuth();
  return auth.handler(req);
}

export const GET = handle;
export const POST = handle;
