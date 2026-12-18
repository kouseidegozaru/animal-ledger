// Better Auth の HTTP エンドポイント（確認メールのリンク /api/auth/verify-email、再設定リンク /api/auth/reset-password/<token> など）。
import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth/server";
import { MAINTENANCE_MESSAGE, authEndpointAllowedInMaintenance, isMaintenanceReadOnly } from "@/lib/maintenance";

async function handle(req: Request): Promise<Response> {
  // 読み取り専用モード: ログイン・ログアウト・セッション確認・メール確認以外（登録・再設定など）は止める
  if (isMaintenanceReadOnly() && !authEndpointAllowedInMaintenance(new URL(req.url).pathname)) {
    return NextResponse.json({ code: "MAINTENANCE", message: MAINTENANCE_MESSAGE }, { status: 503, headers: { "retry-after": "600" } });
  }
  const auth = await getAuth();
  return auth.handler(req);
}

export const GET = handle;
export const POST = handle;
