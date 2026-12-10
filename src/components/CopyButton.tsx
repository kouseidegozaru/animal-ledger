"use client";

import { useState } from "react";

/** 相対パスを現在のオリジン付きの URL にしてクリップボードへコピーする */
export default function CopyButton({ path, label = "リンクをコピー" }: { path: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(`${window.location.origin}${path}`);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {
          window.prompt("こちらをコピーしてください", `${window.location.origin}${path}`);
        }
      }}
    >
      {done ? "コピーしました" : label}
    </button>
  );
}
