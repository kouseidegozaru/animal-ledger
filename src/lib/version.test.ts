// 新ビルド検出（/api/version・BuildWatcher）のテスト。
// - /api/version はビルド時に埋め込まれた ID を no-store で返し、未ログインでも通る
// - resolveBuildId の優先順位（next.config.ts がビルド時に呼ぶ）
// - 判定（createVersionTracker・shouldReloadOnNavigation）は純粋関数
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveBuildId, UNKNOWN_BUILD_ID } from "./build-id";
import { createVersionTracker, shouldReloadOnNavigation } from "./version-tracker";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/version", () => {
  it("ビルド時に埋め込まれた NEXT_PUBLIC_BUILD_ID を buildId として no-store で返す", async () => {
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "abc1234");
    const { GET } = await import("@/app/api/version/route");
    const res = GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ buildId: "abc1234" });
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("埋め込まれていなければ unknown を返す", async () => {
    vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "");
    const { GET } = await import("@/app/api/version/route");
    expect(await GET().json()).toEqual({ buildId: UNKNOWN_BUILD_ID });
  });

  it("未ログインでも /login へ飛ばされない（proxy の公開パス）", async () => {
    vi.stubEnv("APP_BACKEND", "planetscale");
    const { proxy } = await import("@/proxy");
    const res = await proxy(new NextRequest("https://animal-ledger.app/api/version"));
    expect(res.headers.get("location")).toBeNull();
    // 比較用: 非公開パスはリダイレクトされる
    const other = await proxy(new NextRequest("https://animal-ledger.app/api/versions"));
    expect(other.headers.get("location")).toContain("/login");
  });
});

describe("resolveBuildId（next.config.ts がビルド時に呼ぶ）", () => {
  const git = (sha: string | null) => () => sha;

  it("明示の NEXT_PUBLIC_BUILD_ID > git の short SHA > ホスティングのコミット SHA（先頭 7 文字）> unknown", () => {
    expect(resolveBuildId({ NEXT_PUBLIC_BUILD_ID: "ci-1" }, git("abc1234"))).toBe("ci-1");
    expect(resolveBuildId({}, git("abc1234\n"))).toBe("abc1234");
    expect(resolveBuildId({ WORKERS_CI_COMMIT_SHA: "fedcba9876543210" }, git(null))).toBe("fedcba9");
    expect(resolveBuildId({ CF_PAGES_COMMIT_SHA: "1111111222" }, git(""))).toBe("1111111");
    expect(resolveBuildId({ VERCEL_GIT_COMMIT_SHA: "0123456789abcdef" }, git(null))).toBe("0123456");
    expect(resolveBuildId({ NEXT_PUBLIC_BUILD_ID: "  " }, git(null))).toBe(UNKNOWN_BUILD_ID);
  });
});

describe("createVersionTracker（BuildWatcher の判定）", () => {
  it("最初の値を基準にし、違う値を見たら stale。以後は戻らない", () => {
    const t = createVersionTracker();
    expect(t.observe("aaa1111")).toBe(false);
    expect(t.baseline).toBe("aaa1111");
    expect(t.observe("aaa1111")).toBe(false);
    expect(t.observe("bbb2222")).toBe(true);
    expect(t.observe("aaa1111")).toBe(true);
    expect(t.stale).toBe(true);
  });

  it("埋め込まれた ID を基準にすると、初回の確認で違えばすぐ stale", () => {
    const t = createVersionTracker("aaa1111");
    expect(t.baseline).toBe("aaa1111");
    expect(t.observe("bbb2222")).toBe(true);
  });

  it("埋め込まれた ID が unknown なら、初回の /api/version を基準にする", () => {
    const t = createVersionTracker(UNKNOWN_BUILD_ID);
    expect(t.baseline).toBeNull();
    expect(t.observe("bbb2222")).toBe(false);
    expect(t.baseline).toBe("bbb2222");
  });

  it("取得の失敗・unknown・空・文字列でない値は基準にも比較にも使わない", () => {
    const t = createVersionTracker();
    for (const v of [undefined, null, "", UNKNOWN_BUILD_ID, 123]) expect(t.observe(v)).toBe(false);
    expect(t.baseline).toBeNull();
    t.observe("aaa1111");
    for (const v of [undefined, null, "", UNKNOWN_BUILD_ID, 123]) expect(t.observe(v)).toBe(false);
    expect(t.stale).toBe(false);
  });
});

describe("shouldReloadOnNavigation（入力中のフォームを壊さない）", () => {
  it("stale でも、遷移していなければ（初回描画・同じ pathname）読み直さない", () => {
    expect(shouldReloadOnNavigation("/records", "/records", true)).toBe(false);
  });
  it("stale で pathname が変わったら読み直す", () => {
    expect(shouldReloadOnNavigation("/records", "/dashboard", true)).toBe(true);
  });
  it("stale でなければ遷移しても読み直さない", () => {
    expect(shouldReloadOnNavigation("/records", "/dashboard", false)).toBe(false);
  });
});
