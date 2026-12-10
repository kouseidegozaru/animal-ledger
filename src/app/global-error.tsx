"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// ルートレイアウトでの描画エラー用。Sentry が有効なら送信する（無効なら no-op）
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="ja">
      <body>
        <main style={{ padding: "2rem" }}>
          <h1>問題が発生しました</h1>
          <p>しばらくしてからもう一度お試しください。解決しない場合は support@animal-ledger.app までご連絡ください。</p>
        </main>
      </body>
    </html>
  );
}
