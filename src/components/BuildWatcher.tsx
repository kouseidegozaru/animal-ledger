"use client";

/**
 * 新ビルド検出（ルートレイアウトに常駐する。何も描かない）。
 *
 * 古い JS から Server Action を呼ぶと新しいビルドの Action ID と合わずに失敗し、入力中のフォームは自分では戻らない。
 * 開きっぱなしのタブが古い JS で動き続けないよう、新しいビルドが出たら次の画面遷移で読み直す。
 *
 * - 基準はこのバンドルに埋め込まれたビルド ID（なければ初回の /api/version の値）。src/lib/version-tracker.ts
 * - 初回・5 分ごと・タブが前に戻ったときに /api/version を取り、基準と違えば「新ビルドあり」にする
 * - 「新ビルドあり」でもすぐには読み直さない（入力中のフォームを壊さない）。次のルーターの遷移（pathname の変化）で
 *   location.reload() する。遷移先の URL のまま、新しい JS で読み直される
 */
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { createVersionTracker, shouldReloadOnNavigation } from "@/lib/version-tracker";

/** 定期の確認の間隔 */
export const VERSION_POLL_INTERVAL_MS = 5 * 60 * 1000;

export function BuildWatcher(): null {
  const pathname = usePathname();
  const staleRef = useRef(false);
  const lastPathname = useRef(pathname);

  useEffect(() => {
    const tracker = createVersionTracker(process.env.NEXT_PUBLIC_BUILD_ID);
    let cancelled = false;
    let inFlight = false;

    async function check() {
      if (cancelled || inFlight || tracker.stale) return;
      inFlight = true;
      try {
        const res = await fetch("/api/version", { cache: "no-store", credentials: "same-origin" });
        if (!res.ok) return;
        const data = (await res.json()) as { buildId?: unknown };
        if (!cancelled && tracker.observe(data.buildId)) staleRef.current = true;
      } catch {
        // 通信できなければ次の回に
      } finally {
        inFlight = false;
      }
    }

    void check();
    const interval = window.setInterval(() => void check(), VERSION_POLL_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // ルーターの遷移（pathname の変化）のときだけ読み直す。初めて描いたときは遷移ではないので読み直さない
  useEffect(() => {
    const prev = lastPathname.current;
    lastPathname.current = pathname;
    if (shouldReloadOnNavigation(prev, pathname, staleRef.current)) window.location.reload();
  }, [pathname]);

  return null;
}
