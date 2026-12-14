// 実行中のビルドの ID（git short SHA）を返す。開きっぱなしのタブが古い JS のまま動き続ける（Server Action の ID が
// 合わずに失敗する）のを見つけるため、src/components/BuildWatcher.tsx が初回・5 分ごと・タブの復帰のときに呼ぶ。
// 値はビルド時の定数だが、CDN やブラウザに古い値を返されないよう動的にして no-store を付ける。
// ログインなしで返す（src/proxy.ts の PUBLIC_PATHS に /api/version を入れてある）。
import { NextResponse } from "next/server";
import { currentBuildId } from "@/lib/build-id";

export const dynamic = "force-dynamic";

export function GET(): NextResponse {
  return NextResponse.json({ buildId: currentBuildId() }, { headers: { "cache-control": "no-store, max-age=0" } });
}
