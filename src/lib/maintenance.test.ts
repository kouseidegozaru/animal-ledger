// 読み取り専用モード（MAINTENANCE_READONLY）のテスト。
// - 既定（未設定）では何も止めない
// - オンのとき、書き込み系の Server Action は DB・認証に触れる前に案内付きで戻す。ログイン・ログアウトは止めない
// - Stripe Webhook は署名検証後に 503（再送させる）。無署名は従来どおり 400
// - "use server" の全エクスポートがガードを持つ（新しいアクションを足したときの取りこぼし防止）
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAINTENANCE_MESSAGE, MaintenanceReadOnlyError, assertWritable, authEndpointAllowedInMaintenance, isMaintenanceReadOnly, withQuery,
} from "./maintenance";

// DB・認証・Stripe に触れたら失敗させる（ガードはそれより前で止める必要がある）
const touched = vi.fn();
const forbid = (name: string) => async () => {
  touched(name);
  throw new Error(`ここで ${name} が呼ばれた`);
};
vi.mock("@/lib/ledger/context", () => ({
  requireLedger: vi.fn(forbid("requireLedger")),
  requireOwner: vi.fn(forbid("requireOwner")),
  requireUser: vi.fn(forbid("requireUser")),
}));
vi.mock("@/lib/auth/server", () => ({
  getAccountDb: vi.fn(forbid("getAccountDb")),
  getSystemDb: vi.fn(forbid("getSystemDb")),
  getSessionUser: vi.fn(async () => null),
  signInWithPassword: vi.fn(async () => ({ ok: false, reason: "invalid" })),
  signUpWithPassword: vi.fn(forbid("signUpWithPassword")),
  signOutCurrent: vi.fn(async () => undefined),
  requestPasswordReset: vi.fn(forbid("requestPasswordReset")),
  resetPassword: vi.fn(forbid("resetPassword")),
  getAuth: vi.fn(forbid("getAuth")),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "example.test" }),
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }),
}));

/** next/navigation の redirect が投げる例外から行き先を取り出す */
async function redirectTarget(p: Promise<unknown> | unknown): Promise<string> {
  try {
    await p;
  } catch (e) {
    const digest = (e as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return decodeURIComponent(digest.split(";")[2] ?? "");
    throw e;
  }
  throw new Error("redirect されなかった");
}

const ENV_KEYS = ["MAINTENANCE_READONLY", "APP_BACKEND", "STRIPE_WEBHOOK_SECRET", "STRIPE_SECRET_KEY"] as const;
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  touched.mockClear();
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function fd(entries: Record<string, string> = {}): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

describe("isMaintenanceReadOnly", () => {
  it("未設定・空・不明な値はオフ（既定は本番の挙動を変えない）", () => {
    expect(isMaintenanceReadOnly({})).toBe(false);
    for (const v of ["", "0", "false", "off", "no", "readonly", " "]) expect(isMaintenanceReadOnly({ MAINTENANCE_READONLY: v })).toBe(false);
  });
  it("1 / true / on / yes（大文字・前後空白も可）でオン", () => {
    for (const v of ["1", "true", "TRUE", " on ", "Yes"]) expect(isMaintenanceReadOnly({ MAINTENANCE_READONLY: v })).toBe(true);
  });
  it("実行時の process.env を読む", () => {
    delete process.env.MAINTENANCE_READONLY;
    expect(isMaintenanceReadOnly()).toBe(false);
    process.env.MAINTENANCE_READONLY = "1";
    expect(isMaintenanceReadOnly()).toBe(true);
  });
});

describe("assertWritable / withQuery", () => {
  it("オンのとき MaintenanceReadOnlyError、オフなら何もしない", () => {
    delete process.env.MAINTENANCE_READONLY;
    expect(() => assertWritable()).not.toThrow();
    process.env.MAINTENANCE_READONLY = "1";
    expect(() => assertWritable()).toThrow(MaintenanceReadOnlyError);
  });
  it("既存のクエリがあれば & でつなぐ", () => {
    expect(withQuery("/a", "error", "x y")).toBe("/a?error=x%20y");
    expect(withQuery("/a?next=1", "error", "x")).toBe("/a?next=1&error=x");
  });
});

describe("authEndpointAllowedInMaintenance", () => {
  it("ログイン・ログアウト・セッション確認・メール確認は通す", () => {
    for (const p of ["/api/auth/sign-in/email", "/api/auth/sign-out", "/api/auth/get-session", "/api/auth/verify-email", "/api/auth/sign-out/"]) {
      expect(authEndpointAllowedInMaintenance(p)).toBe(true);
    }
  });
  it("登録・再設定・ユーザー更新などは止める", () => {
    for (const p of ["/api/auth/sign-up/email", "/api/auth/request-password-reset", "/api/auth/reset-password", "/api/auth/reset-password/tok",
      "/api/auth/change-password", "/api/auth/update-user", "/api/auth/delete-user", "/api/auth/change-email", "/api/auth/send-verification-email"]) {
      expect(authEndpointAllowedInMaintenance(p)).toBe(false);
    }
  });
});

describe("saveLedgerRecord（書き込みの最下層）", () => {
  it("オンのとき DB に触れずに止める。saveOrRedirect は一覧へ案内付きで戻す", async () => {
    process.env.MAINTENANCE_READONLY = "1";
    const { saveLedgerRecord, saveOrRedirect } = await import("./ledger/write");
    const db = new Proxy({}, { get: (_t, k) => forbid(`db.${String(k)}`) });
    const ctx = { db, access: { level: "full" } } as never;
    const args = { table: "animals", entityType: "animal", draft: { data: {} }, result: { status: "draft", issues: [] } } as never;
    await expect(saveLedgerRecord(ctx, args)).rejects.toBeInstanceOf(MaintenanceReadOnlyError);
    expect(await redirectTarget(saveOrRedirect(ctx, "/animals", args))).toBe(`/animals?error=${MAINTENANCE_MESSAGE}`);
    expect(touched).not.toHaveBeenCalled();
  });
});

describe("Server Action（オン）", () => {
  const uuid = "11111111-2222-4333-8444-555555555555";
  const cases: [string, () => Promise<unknown>, string][] = [
    ["個体の保存", async () => (await import("@/app/(app)/animals/actions")).saveAnimal(fd({ name: "x" })), "/animals"],
    ["取引・保管の保存", async () => (await import("@/app/(app)/care-records/actions")).saveCareRecord(fd()), "/care-records"],
    ["繁殖記録の保存", async () => (await import("@/app/(app)/breeding/actions")).saveBreeding(fd()), "/breeding"],
    ["日次記録の保存", async () => (await import("@/app/(app)/daily-logs/actions")).saveDailyLog(fd()), "/daily-logs"],
    ["事業所設定", async () => (await import("@/app/(app)/settings/actions")).saveBusiness(fd()), "/settings"],
    ["メンバー招待", async () => (await import("@/app/(app)/settings/member-actions")).inviteMember(fd({ email: "a@example.test", role: "staff" })), "/settings"],
    ["招待の取り消し", async () => (await import("@/app/(app)/settings/member-actions")).revokeInvite(fd({ id: uuid })), "/settings"],
    ["メンバー削除", async () => (await import("@/app/(app)/settings/member-actions")).removeMember(fd({ id: uuid })), "/settings"],
    ["プラン開始（Checkout）", async () => (await import("@/app/(app)/settings/billing/actions")).startCheckout(), "/settings/billing"],
    ["支払い管理（Portal）", async () => (await import("@/app/(app)/settings/billing/actions")).openPortal(), "/settings/billing"],
    ["定期報告の提出", async () => (await import("@/app/(app)/reports/actions")).submitReport(fd({ year: "2026" })), "/reports"],
    ["招待の承諾", async () => (await import("@/app/invite/[token]/actions")).acceptInvite(fd({ token: uuid })), `/invite/${uuid}`],
    ["新規登録", async () => (await import("@/app/(auth)/actions")).signup(fd({ email: "a@example.test", password: "password123", agree: "on" })), "/signup"],
  ];
  for (const [name, run, back] of cases) {
    it(`${name}: DB・認証に触れずに ${back} へ案内付きで戻す`, async () => {
      process.env.MAINTENANCE_READONLY = "1";
      expect(await redirectTarget(run())).toBe(`${back}?error=${MAINTENANCE_MESSAGE}`);
      expect(touched).not.toHaveBeenCalled();
    });
  }

  it("新規登録: 招待リンクからの next を保つ", async () => {
    process.env.MAINTENANCE_READONLY = "1";
    const { signup } = await import("@/app/(auth)/actions");
    const next = `/invite/${uuid}`;
    expect(await redirectTarget(signup(fd({ next })))).toBe(`/signup?next=${next}&error=${MAINTENANCE_MESSAGE}`);
  });

  it("パスワード再設定（新バックエンド）: 申請も変更も止める", async () => {
    process.env.MAINTENANCE_READONLY = "1";
    process.env.APP_BACKEND = "planetscale";
    const { forgotPassword, resetPasswordAction } = await import("@/app/(auth)/actions");
    expect(await redirectTarget(forgotPassword(fd({ email: "a@example.test" })))).toBe(`/forgot-password?error=${MAINTENANCE_MESSAGE}`);
    expect(await redirectTarget(resetPasswordAction(fd({ token: "t", password: "password123", password_confirm: "password123" })))).toBe(`/login?error=${MAINTENANCE_MESSAGE}`);
    expect(touched).not.toHaveBeenCalled();
  });

  it("CSV 取り込み: プレビュー（保存しない）は可、取り込みは案内を返して保存しない", async () => {
    process.env.MAINTENANCE_READONLY = "1";
    const ctxMod = await import("@/lib/ledger/context");
    const db = new Proxy({}, { get: (_t, k) => forbid(`db.${String(k)}`) });
    vi.mocked(ctxMod.requireLedger).mockResolvedValue({ db, access: { level: "full" } } as never);
    const { importAction } = await import("@/app/(app)/import/actions");
    const csv = "name,species\nポチ,犬\n";
    const done = await importAction({ stage: "idle" }, fd({ kind: "animals", mode: "import", csv }));
    expect(done).toEqual({ stage: "error", kind: "animals", message: MAINTENANCE_MESSAGE });
    const preview = await importAction({ stage: "idle" }, fd({ kind: "animals", mode: "preview", csv }));
    expect(preview.stage).toBe("preview");
    expect(touched).not.toHaveBeenCalled();
    vi.mocked(ctxMod.requireLedger).mockImplementation(forbid("requireLedger"));
  });

  it("ログイン・ログアウトは止めない", async () => {
    process.env.MAINTENANCE_READONLY = "1";
    const auth = await import("@/lib/auth/server");
    const { login } = await import("@/app/(auth)/actions");
    const { logout } = await import("@/app/(app)/actions");
    expect(await redirectTarget(login(fd({ email: "a@example.test", password: "x" })))).toMatch(/^\/login\?error=ログインできませんでした/);
    expect(vi.mocked(auth.signInWithPassword)).toHaveBeenCalled();
    expect(await redirectTarget(logout())).toBe("/login");
    expect(vi.mocked(auth.signOutCurrent)).toHaveBeenCalled();
  });
});

describe("Server Action（オフ＝既定）", () => {
  it("ガードは素通りし、従来どおりの処理（ここではモックした requireLedger）に進む", async () => {
    delete process.env.MAINTENANCE_READONLY;
    const { saveAnimal } = await import("@/app/(app)/animals/actions");
    await expect(saveAnimal(fd())).rejects.toThrow("requireLedger");
    expect(touched).toHaveBeenCalledWith("requireLedger");
  });
});

describe("Stripe Webhook", () => {
  const secret = "whsec_test_maintenance";
  const payload = JSON.stringify({
    id: "evt_1", object: "event", type: "customer.subscription.updated",
    data: { object: { id: "sub_1", customer: "cus_1", status: "active", metadata: { business_id: "b1" } } },
  });
  const signed = () => new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload, secret });
  const post = async (headers: Record<string, string>) => {
    const { POST } = await import("@/app/api/webhooks/stripe/route");
    return POST(new Request("https://example.test/api/webhooks/stripe", { method: "POST", headers, body: payload }));
  };
  beforeEach(() => {
    process.env.STRIPE_WEBHOOK_SECRET = secret;
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
  });

  it("オン: 署名が正しいイベントは保存せず 503（Stripe に再送させる）", async () => {
    process.env.MAINTENANCE_READONLY = "1";
    const res = await post({ "stripe-signature": signed() });
    expect(res.status).toBe(503);
    expect(touched).not.toHaveBeenCalled();
  });
  it("オンでも無署名・不正署名は従来どおり 400", async () => {
    process.env.MAINTENANCE_READONLY = "1";
    expect((await post({})).status).toBe(400);
    expect((await post({ "stripe-signature": "t=1,v1=bad" })).status).toBe(400);
  });
  it("オフ: 従来どおり保存処理に進む", async () => {
    delete process.env.MAINTENANCE_READONLY;
    await post({ "stripe-signature": signed() });
    expect(touched).toHaveBeenCalledWith("getSystemDb");
  });
});

describe("/api/auth（新バックエンド）", () => {
  const call = async (path: string, method = "POST") => {
    const { POST, GET } = await import("@/app/api/auth/[...all]/route");
    return (method === "GET" ? GET : POST)(new Request(`https://example.test${path}`, { method }));
  };
  it("オン: 登録・再設定は 503、ログインは Better Auth に渡す", async () => {
    process.env.MAINTENANCE_READONLY = "1";
    process.env.APP_BACKEND = "planetscale";
    for (const p of ["/api/auth/sign-up/email", "/api/auth/request-password-reset", "/api/auth/reset-password"]) {
      const res = await call(p);
      expect(res.status).toBe(503);
      expect(((await res.json()) as { code: string }).code).toBe("MAINTENANCE");
    }
    expect(touched).not.toHaveBeenCalled();
    await expect(call("/api/auth/sign-in/email")).rejects.toThrow("getAuth");
  });
  it("旧バックエンドでは従来どおり 404", async () => {
    process.env.MAINTENANCE_READONLY = "1";
    delete process.env.APP_BACKEND;
    expect((await call("/api/auth/sign-up/email")).status).toBe(404);
  });
});

describe("ガードの網羅（\"use server\" の全エクスポート）", () => {
  // ガード不要と判断したもの（書き込みを伴わない、またはメンテナンス中も必要な操作）
  const ALLOWED = new Set(["src/app/(auth)/actions.ts#login", "src/app/(app)/actions.ts#logout"]);
  const GUARD = /blockWritesInMaintenance\(|isMaintenanceReadOnly\(/;

  function* walk(dir: string): Generator<string> {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) yield* walk(p);
      else if (/\.tsx?$/.test(name) && !name.endsWith(".test.ts")) yield p;
    }
  }

  it("すべての Server Action が先頭付近でガードを呼ぶ（例外は ALLOWED のみ）", () => {
    const root = new URL("../..", import.meta.url).pathname;
    const missing: string[] = [];
    let count = 0;
    for (const file of walk(join(root, "src/app"))) {
      const src = readFileSync(file, "utf8");
      if (!/^\s*["']use server["']/.test(src)) continue;
      const rel = file.slice(root.length);
      const fns = [...src.matchAll(/export async function (\w+)\s*\(/g)];
      fns.forEach((m, i) => {
        count++;
        const body = src.slice(m.index, fns[i + 1]?.index ?? src.length);
        if (!GUARD.test(body) && !ALLOWED.has(`${rel}#${m[1]}`)) missing.push(`${rel}#${m[1]}`);
      });
    }
    expect(count).toBeGreaterThanOrEqual(17);
    expect(missing).toEqual([]);
  });
});
